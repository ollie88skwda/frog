//! Port of domain/stall.ts (comparable sessions, single-session drop, stall, liftStatus).
use crate::domain::e1rm::round_e1rm_display;
use serde::{Deserialize, Serialize};
use std::cmp::Ordering;

pub const STALL_MIN_SESSIONS: usize = 7;
pub const STALL_WINDOW: usize = 6;
pub const NOISE_BAND: f64 = 0.1;
pub const BREAK_RESET_DAYS: f64 = 14.0;
pub const DROP_MIN_PRIOR: usize = 3;
pub const DROP_MEDIAN_WINDOW: usize = 6;

const DAY_MS: f64 = 86_400_000.0;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ComparableSession {
    pub session_id: String,
    /// ms epoch (kept f64: TS number).
    pub at: f64,
    pub e1rm: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub effort_ok: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rep_range_key: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub equipment_key: Option<String>,
}

/// `(a, b) => a - b` comparator semantics (NaN compares equal).
fn cmp_sub(a: f64, b: f64) -> Ordering {
    (a - b).partial_cmp(&0.0).unwrap_or(Ordering::Equal)
}

/// Median; None for an empty list.
pub fn median(xs: &[f64]) -> Option<f64> {
    if xs.is_empty() {
        return None;
    }
    let mut s = xs.to_vec();
    s.sort_by(|a, b| cmp_sub(*a, *b));
    let m = s.len() / 2;
    if s.len() % 2 == 1 {
        s.get(m).copied()
    } else {
        Some((s.get(m.checked_sub(1)?).copied()? + s.get(m).copied()?) / 2.0)
    }
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct EffortSet {
    pub rir_mid: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PlannedRir {
    pub rir_min: Option<f64>,
    pub rir_max: Option<f64>,
}

pub fn effort_check(sets: &[EffortSet], planned: Option<&PlannedRir>) -> bool {
    let p = match planned {
        Some(p) if p.rir_min.is_some() || p.rir_max.is_some() => p,
        _ => return true,
    };
    let (lo, hi) = match (p.rir_min.or(p.rir_max), p.rir_max.or(p.rir_min)) {
        (Some(l), Some(h)) => (l, h),
        _ => return true,
    };
    for s in sets {
        let Some(m) = s.rir_mid else { continue };
        if m < lo - 1.0 || m > hi + 1.0 {
            return false;
        }
    }
    true
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ResetKind {
    None,
    Break,
    TargetChange,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WindowAfterBreak {
    pub window: Vec<ComparableSession>,
    pub reset: ResetKind,
}

pub fn window_after_break(sessions: &[ComparableSession]) -> WindowAfterBreak {
    let mut sorted: Vec<ComparableSession> = sessions.to_vec();
    sorted.sort_by(|a, b| cmp_sub(a.at, b.at));
    let mut start = 0usize;
    let mut reset = ResetKind::None;
    for i in 1..sorted.len() {
        let (prev, cur) = (&sorted[i - 1], &sorted[i]);
        if cur.at - prev.at >= BREAK_RESET_DAYS * DAY_MS {
            start = i;
            reset = ResetKind::Break;
        } else if differs(&cur.rep_range_key, &prev.rep_range_key) || differs(&cur.equipment_key, &prev.equipment_key) {
            start = i;
            reset = ResetKind::TargetChange;
        }
    }
    let window: Vec<ComparableSession> =
        sorted.into_iter().skip(start).filter(|s| s.effort_ok != Some(false)).collect();
    WindowAfterBreak { window, reset: if start > 0 { reset } else { ResetKind::None } }
}

fn differs(a: &Option<String>, b: &Option<String>) -> bool {
    matches!((a, b), (Some(x), Some(y)) if x != y)
}

pub fn comparable_sessions(sessions: &[ComparableSession]) -> Vec<ComparableSession> {
    window_after_break(sessions).window
}

/// Median e1RM of up to `n` sessions before `up_to_index` (exclusive).
pub fn median_prev(sessions: &[ComparableSession], up_to_index: usize, n: usize) -> Option<f64> {
    let end = up_to_index.min(sessions.len());
    let start = up_to_index.saturating_sub(n).min(end);
    let xs: Vec<f64> = sessions[start..end].iter().map(|s| s.e1rm).collect();
    median(&xs)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DropKind {
    None,
    BadDay,
    Drop,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DropResult {
    pub kind: DropKind,
    pub pct_vs_median: Option<f64>,
    pub baseline_median: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub needed: Option<i64>,
}

pub fn single_session_drop(window: &[ComparableSession]) -> DropResult {
    let Some(last) = window.last() else {
        return DropResult { kind: DropKind::None, pct_vs_median: None, baseline_median: None, needed: None };
    };
    let idx = window.len() - 1;
    if idx < DROP_MIN_PRIOR {
        return DropResult {
            kind: DropKind::None,
            pct_vs_median: None,
            baseline_median: None,
            needed: Some((DROP_MIN_PRIOR - idx) as i64),
        };
    }
    let base = median_prev(window, idx, DROP_MEDIAN_WINDOW).unwrap_or(f64::NAN);
    let latest = last.e1rm;
    // JS truthiness: 0 and NaN are falsy
    let pct = if base != 0.0 && !base.is_nan() { ((latest - base) / base) * 100.0 } else { 0.0 };
    let kind = if latest * 10.0 < base * 9.0 {
        DropKind::Drop
    } else if latest < base {
        DropKind::BadDay
    } else {
        DropKind::None
    };
    DropResult { kind, pct_vs_median: Some(pct), baseline_median: Some(base), needed: None }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum StallStatusKind {
    NotEvaluated,
    Progressing,
    Stalled,
    Pending,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StallResult {
    pub status: StallStatusKind,
    pub sessions_counted: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sessions_needed: Option<i64>,
    pub prior_best: Option<f64>,
    pub window_best: Option<f64>,
}

fn r(x: f64) -> f64 {
    round_e1rm_display(x)
}

pub fn stall_status(window: &[ComparableSession]) -> StallResult {
    let n = window.len();
    if n < STALL_MIN_SESSIONS {
        return StallResult {
            status: StallStatusKind::NotEvaluated,
            sessions_counted: n as i64,
            sessions_needed: Some((STALL_MIN_SESSIONS - n) as i64),
            prior_best: None,
            window_best: None,
        };
    }
    let recent_start = n - STALL_WINDOW;
    // Math.max(...): NaN propagates, empty -> -Infinity
    let mut prior_best = f64::NEG_INFINITY;
    for s in &window[..recent_start] {
        let v = r(s.e1rm);
        if v.is_nan() || prior_best.is_nan() {
            prior_best = f64::NAN;
        } else if v > prior_best {
            prior_best = v;
        }
    }
    let mut confirmed: Option<f64> = None;
    let mut pending = false;
    for i in recent_start..n {
        let v = r(window[i].e1rm);
        if v <= prior_best {
            continue;
        }
        if i == n - 1 {
            pending = true;
            continue;
        }
        let matched = window[i + 1..].iter().any(|s| r(s.e1rm) >= v);
        if matched && confirmed.map_or(true, |c| v > c) {
            confirmed = Some(v);
        }
    }
    let (status, window_best) = if confirmed.is_some() {
        (StallStatusKind::Progressing, confirmed)
    } else if pending {
        (StallStatusKind::Pending, None)
    } else {
        (StallStatusKind::Stalled, None)
    };
    StallResult { status, sessions_counted: n as i64, sessions_needed: None, prior_best: Some(prior_best), window_best }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LiftState {
    Insufficient,
    Progressing,
    Holding,
    Stalled,
    Dropped,
    Restart,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LiftStatus {
    pub state: LiftState,
    pub n: i64,
    pub needed: i64,
    pub baseline_median: Option<f64>,
    pub delta_pct: Option<f64>,
    pub within_noise: bool,
    pub beta: bool,
    pub stall: StallResult,
    pub drop: DropResult,
}

pub fn lift_status(history: &[ComparableSession]) -> LiftStatus {
    let WindowAfterBreak { window, reset } = window_after_break(history);
    let drop = single_session_drop(&window);
    let stall = stall_status(&window);
    let n = window.len();
    let delta_pct = drop.pct_vs_median;
    let within_noise = match delta_pct {
        None => true,
        Some(d) => d.abs() <= NOISE_BAND * 100.0,
    };
    let state = if reset != ResetKind::None && n < DROP_MIN_PRIOR + 1 {
        LiftState::Restart
    } else if stall.status == StallStatusKind::Stalled {
        LiftState::Stalled
    } else if drop.kind == DropKind::Drop {
        LiftState::Dropped
    } else if stall.status == StallStatusKind::NotEvaluated {
        LiftState::Insufficient
    } else if stall.status == StallStatusKind::Progressing {
        LiftState::Progressing
    } else {
        LiftState::Holding
    };
    LiftStatus {
        state,
        n: n as i64,
        needed: STALL_MIN_SESSIONS as i64,
        baseline_median: drop.baseline_median,
        delta_pct,
        within_noise,
        beta: true,
        stall,
        drop,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::e1rm::{e1rm_set, Effort};

    const DAY: f64 = 86_400_000.0;
    const T0: f64 = 1_788_739_200_000.0; // Date.UTC(2026, 8, 7)
    fn mk(vals: &[f64], gap: f64) -> Vec<ComparableSession> {
        vals.iter()
            .enumerate()
            .map(|(i, e)| ComparableSession {
                session_id: format!("s{i}"),
                at: T0 + i as f64 * gap * DAY,
                e1rm: *e,
                effort_ok: None,
                rep_range_key: None,
                equipment_key: None,
            })
            .collect()
    }
    fn top(kg: f64, reps: f64) -> f64 {
        e1rm_set(Some(kg), Some(reps), Some(&Effort::Rir(2.0))).value.unwrap()
    }
    fn st(v: &[f64]) -> StallStatusKind {
        stall_status(&mk(v, 3.0)).status
    }

    #[test]
    fn stall_cases() {
        let r = stall_status(&mk(&[100.0; 6], 3.0));
        assert_eq!(r.status, StallStatusKind::NotEvaluated);
        assert_eq!(r.sessions_needed, Some(1));
        let six = [top(100.0, 6.0), top(100.0, 5.0), top(102.5, 5.0), top(100.0, 6.0), top(100.0, 5.0), top(102.5, 5.0)];
        assert_eq!(st(&six), StallStatusKind::NotEvaluated);
        let mut seven = six.to_vec();
        seven.push(top(100.0, 5.0));
        assert_eq!(st(&seven), StallStatusKind::Stalled);
        let steady: Vec<f64> = [100.0, 100.0, 102.0, 102.0, 104.0, 104.0, 106.0, 106.0].iter().map(|k| top(*k, 5.0)).collect();
        assert_eq!(st(&steady), StallStatusKind::Progressing);
        assert_eq!(st(&[100.0, 100.0, 100.0, 100.0, 100.6, 100.6, 100.6]), StallStatusKind::Progressing);
        let spike = [120.0, 120.0, 120.0, 120.0, top(100.0, 6.0), 120.0, 120.0, 120.0];
        assert_eq!(st(&spike), StallStatusKind::Stalled);
        assert_eq!(st(&[100.0, 100.0, 100.0, 110.0, 100.0, 110.0, 100.0]), StallStatusKind::Progressing);
        assert_eq!(st(&[100.0, 100.0, 100.0, 100.0, 100.0, 100.0, 105.0]), StallStatusKind::Pending);
        assert_eq!(st(&[100.2, 100.0, 100.0, 100.0, 100.0, 100.4, 100.0]), StallStatusKind::Stalled);
        let s = lift_status(&mk(&[124.14, 124.14, 120.0, 120.0, 124.14, 124.14, 108.0], 3.0));
        assert_eq!(s.stall.status, StallStatusKind::Stalled);
        assert_eq!(s.drop.kind, DropKind::Drop);
        assert_eq!(s.state, LiftState::Stalled);
        assert!((s.drop.pct_vs_median.unwrap() + 13.0).abs() < 0.5);
    }

    #[test]
    fn drop_cases() {
        let r = single_session_drop(&mk(&[120.0, 123.0, 124.14, top(100.0, 4.0)], 3.0));
        assert_eq!(r.kind, DropKind::BadDay);
        assert!((r.pct_vs_median.unwrap() + 5.6).abs() < 0.05);
        let k = |v: &[f64]| single_session_drop(&mk(v, 3.0)).kind;
        assert_eq!(k(&[100.0, 100.0, 100.0, 100.0, 100.0, 100.0, 100.0, 89.0]), DropKind::Drop);
        assert_eq!(k(&[100.0, 100.0, 100.0, 95.0]), DropKind::BadDay);
        assert_eq!(k(&[100.0, 100.0, 100.0, 90.0]), DropKind::BadDay);
        assert_eq!(k(&[100.0, 100.0, 100.0, 89.9]), DropKind::Drop);
        let r = single_session_drop(&mk(&[100.0, 100.0, 80.0], 3.0));
        assert_eq!((r.kind, r.needed), (DropKind::None, Some(1)));
        let r = single_session_drop(&mk(&[50.0, 50.0, 50.0, 100.0, 100.0, 100.0, 100.0, 100.0, 100.0, 85.0], 3.0));
        assert_eq!(r.baseline_median, Some(100.0));
        assert_eq!(r.kind, DropKind::Drop);
    }

    #[test]
    fn reset_cases() {
        let a = mk(&[100.0; 3], 3.0);
        let b: Vec<_> = mk(&[100.0; 4], 3.0)
            .into_iter()
            .enumerate()
            .map(|(i, s)| ComparableSession { session_id: format!("b{i}"), at: a[2].at + 15.0 * DAY + i as f64 * 3.0 * DAY, ..s })
            .collect();
        let all: Vec<_> = a.iter().chain(b.iter()).cloned().collect();
        let w = window_after_break(&all);
        assert_eq!(w.reset, ResetKind::Break);
        assert_eq!(w.window.len(), 4);
        assert_eq!(w.window[0].session_id, "b0");
        assert_eq!(lift_status(&all).stall.status, StallStatusKind::NotEvaluated);

        let old = mk(&[120.0; 6], 3.5);
        let back = ComparableSession { session_id: "back".into(), at: old[5].at + 21.0 * DAY, e1rm: top(85.0, 6.0), effort_ok: None, rep_range_key: None, equipment_key: None };
        let mut h = old.clone();
        h.push(back);
        let s = lift_status(&h);
        assert_eq!(s.state, LiftState::Restart);
        assert_eq!(s.drop.kind, DropKind::None);

        let base = mk(&[100.0; 4], 3.0);
        let last = base[3].clone();
        let with = |days: f64| {
            let mut v = base.clone();
            v.push(ComparableSession { session_id: "x".into(), at: last.at + days * DAY, ..last.clone() });
            window_after_break(&v).window.len()
        };
        assert_eq!(with(14.0), 1);
        assert_eq!(with(13.0), 5);

        let a: Vec<_> = mk(&[100.0; 3], 3.0).into_iter().map(|s| ComparableSession { rep_range_key: Some("5-8".into()), ..s }).collect();
        let b: Vec<_> = mk(&[100.0; 2], 3.0)
            .into_iter()
            .enumerate()
            .map(|(i, s)| ComparableSession { session_id: format!("n{i}"), at: a[2].at + (i as f64 + 1.0) * 3.0 * DAY, rep_range_key: Some("4-6".into()), ..s })
            .collect();
        let all: Vec<_> = a.into_iter().chain(b).collect();
        let r = window_after_break(&all);
        assert_eq!(r.reset, ResetKind::TargetChange);
        assert_eq!(r.window.len(), 2);

        let mut s = mk(&[100.0; 8], 3.0);
        s[3].effort_ok = Some(false);
        assert_eq!(comparable_sessions(&s).len(), 7);
        assert_eq!(lift_status(&s).stall.status, StallStatusKind::Stalled);
    }

    #[test]
    fn effort_cases() {
        let e = |m: f64| EffortSet { rir_mid: Some(m) };
        let p = |a: f64, b: f64| PlannedRir { rir_min: Some(a), rir_max: Some(b) };
        assert!(effort_check(&[e(2.0)], Some(&p(0.0, 1.0))));
        assert!(!effort_check(&[e(3.0)], Some(&p(0.0, 1.0))));
        assert!(effort_check(&[e(2.0), e(2.0)], Some(&p(2.0, 2.0))));
        assert!(!effort_check(&[e(4.0)], Some(&p(2.0, 2.0))));
        assert!(effort_check(&[e(5.0)], None));
        assert!(effort_check(&[EffortSet { rir_mid: None }], Some(&p(2.0, 2.0))));
    }

    #[test]
    fn lift_cases() {
        assert_eq!(lift_status(&mk(&[100.0; 3], 3.0)).state, LiftState::Insufficient);
        let s = lift_status(&mk(&[100.0, 100.0, 100.0, 95.0], 3.0));
        assert!(s.within_noise && s.beta);
        assert_eq!(lift_status(&mk(&[100.0, 100.0, 100.0, 80.0], 3.0)).state, LiftState::Dropped);
        assert_eq!(median(&[]), None);
        assert_eq!(median(&[3.0, 1.0, 2.0, 4.0]), Some(2.5));
    }
}
