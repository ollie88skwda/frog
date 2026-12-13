//! Port of coach/history.ts: per-exercise history math. Pure.
//! `topSet` is TS object identity (`sets.indexOf(topSet)`); Rust keeps a clone plus `top_idx`.
use super::constants::*;
use super::e1rm::{brzycki, median, round05};
use super::types::{CoachSession, CoachSet, PlannedTarget, RirRange};
use crate::domain::rir::rir_range;
use crate::domain::volume::group_sets_by_set_no;
use crate::jsmath;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RowKg {
    pub weight_kg: f64,
    pub reps: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkSet {
    pub set_no: f64,
    pub weight_kg: f64,
    pub reps: f64,
    pub rir: Option<RirRange>,
    pub rows: Vec<RowKg>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExSession {
    pub session_id: String,
    pub started_at: f64,
    pub sleep_h: Option<f64>,
    pub stress: Option<f64>,
    pub carbs_g: Option<f64>,
    pub caffeine_mg: Option<f64>,
    pub planned: Option<PlannedTarget>,
    pub inferred: bool,
    pub sets: Vec<WorkSet>,
    pub top_set: WorkSet,
    #[serde(skip)]
    pub top_idx: usize,
    pub heaviest_kg: f64,
    pub e1rm: Option<f64>,
    pub flagged: bool,
    pub skipped_no_rir: f64,
    pub effort_ok: Option<bool>,
    pub is_deload: bool,
    pub baseline: Option<f64>,
}

pub fn planned_key(p: Option<&PlannedTarget>) -> Option<String> {
    use crate::jsmath::num_to_string as n;
    p.map(|p| format!("{}-{}|{}-{}", n(p.reps_min), n(p.reps_max), n(p.rir_min), n(p.rir_max)))
}

pub fn is_working_set(s: &CoachSet) -> bool {
    s.set_type != "warmup" && s.completed && s.weight_kg.unwrap_or(0.0) > 0.0 && s.reps.unwrap_or(0.0) > 0.0
}

pub fn work_sets_of(sets: &[CoachSet]) -> Vec<WorkSet> {
    let working: Vec<CoachSet> = sets.iter().filter(|s| is_working_set(s)).cloned().collect();
    let groups = group_sets_by_set_no(&working, |s| s.set_no, |s| s.side.is_none());
    let mut out: Vec<WorkSet> = groups
        .iter()
        .filter_map(|g| {
            let t = g.iter().find(|r| r.side == Some(super::types::Side::Left)).or_else(|| g.first())?;
            Some(WorkSet {
                set_no: t.set_no,
                weight_kg: t.weight_kg.unwrap_or(f64::NAN),
                reps: t.reps.unwrap_or(f64::NAN),
                rir: rir_range(None, t.rir_min, t.rir_max).map(|r| RirRange { min: r.min, max: r.max }),
                rows: g.iter().map(|r| RowKg { weight_kg: r.weight_kg.unwrap_or(f64::NAN), reps: r.reps.unwrap_or(f64::NAN) }).collect(),
            })
        })
        .collect();
    out.sort_by(|a, b| a.set_no.partial_cmp(&b.set_no).unwrap_or(std::cmp::Ordering::Equal));
    out
}

fn rir_for_e1rm(s: &WorkSet) -> Option<f64> {
    s.rir.as_ref().map(|r| r.min)
}

pub fn planned_rir_at(p: &PlannedTarget, i: usize) -> RirRange {
    p.per_set_rir
        .as_ref()
        .and_then(|v| v.get(i))
        .cloned()
        .unwrap_or(RirRange { min: p.rir_min, max: p.rir_max })
}

pub fn within_one_of_target(logged: &RirRange, planned: &RirRange) -> bool {
    logged.max >= planned.min - 1.0 && logged.min <= planned.max + 1.0
}

fn session_e1rm(sets: &[WorkSet], baseline: Option<f64>) -> (Option<f64>, bool, f64) {
    let mut best: Option<f64> = None;
    let mut flagged = false;
    let mut skipped = 0.0;
    for s in sets {
        let rir = match rir_for_e1rm(s) {
            Some(r) => r,
            None => {
                skipped += 1.0;
                continue;
            }
        };
        if let Some(b) = baseline {
            if s.weight_kg <= LIGHT_LOAD_FRACTION * b {
                continue;
            }
        }
        let e = match brzycki(s.weight_kg, s.reps, rir) {
            Some(e) => e,
            None => continue,
        };
        if e.flagged {
            flagged = true;
            continue;
        }
        if best.map_or(true, |b| e.value > b) {
            best = Some(e.value);
        }
    }
    (best, flagged, skipped)
}

pub fn effort_check(sets: &[WorkSet], planned: Option<&PlannedTarget>) -> Option<bool> {
    let planned = planned?;
    let mut judged = 0;
    for (i, s) in sets.iter().enumerate() {
        let r = match &s.rir {
            Some(r) => r,
            None => continue,
        };
        judged += 1;
        if !within_one_of_target(r, &planned_rir_at(planned, i)) {
            return Some(false);
        }
    }
    if judged > 0 { Some(true) } else { None }
}

pub fn build_ex_history(exercise_id: &str, sessions: &[CoachSession], plan_slot: Option<&PlannedTarget>) -> Vec<ExSession> {
    let mut out: Vec<ExSession> = Vec::new();
    for s in sessions {
        let blocks: Vec<_> = s.exercises.iter().filter(|e| e.exercise_id == exercise_id).collect();
        if blocks.is_empty() {
            continue;
        }
        let all_sets: Vec<CoachSet> = blocks.iter().flat_map(|b| b.sets.iter().cloned()).collect();
        let sets = work_sets_of(&all_sets);
        if sets.is_empty() {
            continue;
        }
        let snap = blocks.iter().find_map(|b| b.planned.as_ref());
        let planned: Option<PlannedTarget> = snap.cloned().or_else(|| plan_slot.cloned());
        // topSet: first heaviest (strictly-greater reduce).
        let mut top_idx = 0usize;
        for (i, w) in sets.iter().enumerate() {
            if w.weight_kg > sets[top_idx].weight_kg {
                top_idx = i;
            }
        }
        let top_set = sets[top_idx].clone();
        let earlier: Vec<f64> = out.iter().filter(|e| !e.is_deload && e.e1rm.is_some() && e.effort_ok != Some(false)).filter_map(|e| e.e1rm).collect();
        let earlier = &earlier[earlier.len().saturating_sub(BASELINE_SESSIONS)..];
        let baseline = if earlier.len() as f64 >= MIN_DROP_PRIOR { Some(median(earlier)) } else { None };
        let (e1rm, flagged, skipped) = session_e1rm(&sets, baseline);
        let mut effort_ok = effort_check(&sets, planned.as_ref());
        if snap.is_none() {
            if let (Some(p), Some(true)) = (&planned, effort_ok) {
                let reps = top_set.reps;
                if reps < p.reps_min || reps > p.reps_max + 2.0 {
                    effort_ok = Some(false);
                }
            }
        }
        let is_deload = planned.as_ref().and_then(|p| p.is_deload) == Some(true);
        out.push(ExSession {
            session_id: s.id.clone(),
            started_at: s.started_at,
            sleep_h: s.sleep_h,
            stress: s.stress,
            carbs_g: s.carbs_g,
            caffeine_mg: s.caffeine_mg,
            planned,
            inferred: snap.is_none(),
            heaviest_kg: top_set.weight_kg,
            sets,
            top_set,
            top_idx,
            e1rm,
            flagged,
            skipped_no_rir: skipped,
            effort_ok,
            is_deload,
            baseline,
        });
    }
    out
}

/// Comparable window ending at `end_idx`. Chronological order.
pub fn window_for(hist: &[ExSession], end_idx: usize, target_key: Option<&str>, require_e1rm: bool) -> Vec<ExSession> {
    let mut picked: Vec<ExSession> = Vec::new();
    let mut j = end_idx as isize;
    while j >= 0 {
        let ju = j as usize;
        let s = match hist.get(ju) {
            Some(s) => s,
            None => {
                j -= 1;
                continue;
            }
        };
        if ju < end_idx {
            if let Some(nx) = hist.get(ju + 1) {
                if nx.started_at - s.started_at >= BREAK_DAYS * DAY_MS {
                    break;
                }
            }
        }
        j -= 1;
        if s.is_deload {
            continue;
        }
        let key = planned_key(s.planned.as_ref());
        if let (Some(t), Some(k)) = (target_key, key.as_deref()) {
            if k != t {
                break;
            }
        }
        if require_e1rm && s.e1rm.is_none() {
            continue;
        }
        if s.effort_ok == Some(false) {
            continue;
        }
        picked.push(s.clone());
    }
    picked.reverse();
    picked
}

pub fn stall_window(win: &[ExSession]) -> Vec<ExSession> {
    win.iter()
        .enumerate()
        .filter(|(i, s)| {
            let i = *i;
            let sleep = match s.sleep_h {
                Some(h) if i >= 1 && h < SHORT_SLEEP_H => h,
                _ => return true,
            };
            let _ = sleep;
            let prev = &win[i - 1];
            match prev.sleep_h {
                Some(h) if h < SHORT_SLEEP_H => {}
                _ => return true,
            }
            match baseline_of(win, i) {
                None => true,
                Some(base) => s.e1rm.unwrap_or(f64::NAN) >= base,
            }
        })
        .map(|(_, s)| s.clone())
        .collect()
}

pub fn baseline_of(win: &[ExSession], i: usize) -> Option<f64> {
    let from = i.saturating_sub(BASELINE_SESSIONS);
    let prior: Vec<f64> = win.get(from..i.min(win.len()))?.iter().map(|s| s.e1rm.unwrap_or(f64::NAN)).collect();
    if prior.len() as f64 >= MIN_DROP_PRIOR { Some(median(&prior)) } else { None }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StallInfo {
    pub evaluable: bool,
    pub stalled: bool,
    pub pending: bool,
    pub prior_best: Option<f64>,
    pub confirmed_best: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Analysis {
    pub n: usize,
    pub e1rms: Vec<f64>,
    pub baseline_median: Option<f64>,
    pub drop_pct: Option<f64>,
    pub is_drop: bool,
    pub stall: StallInfo,
}

pub fn analyze(win: &[ExSession]) -> Analysis {
    let n = win.len();
    let e: Vec<f64> = win.iter().map(|s| s.e1rm.unwrap_or(f64::NAN)).collect();
    let base = if n > 0 { baseline_of(win, n - 1) } else { None };
    let drop_pct = match (base, n) {
        (Some(b), n) if n > 0 => Some((b - e[n - 1]) / b),
        _ => None,
    };
    let is_drop = drop_pct.is_some_and(|d| d > NOISE_BAND + 1e-9);
    let mut stall = StallInfo { evaluable: n as f64 >= MIN_STALL_SESSIONS, stalled: false, pending: false, prior_best: None, confirmed_best: None };
    if stall.evaluable {
        let start = n - STALL_WINDOW as usize;
        let prior_best = e[..start].iter().copied().fold(f64::NEG_INFINITY, f64::max);
        let mut confirmed = f64::NEG_INFINITY;
        for i in start..n - 1 {
            let matched = e[i + 1..].iter().any(|x| round05(*x) >= round05(e[i]));
            if matched && e[i] > confirmed {
                confirmed = e[i];
            }
        }
        let newest = e[n - 1];
        stall.prior_best = Some(prior_best);
        stall.confirmed_best = if confirmed.is_finite() { Some(confirmed) } else { None };
        let confirmed_new = round05(confirmed) > round05(prior_best);
        stall.pending = !confirmed_new && round05(newest) > round05(prior_best);
        stall.stalled = !confirmed_new && !stall.pending;
    }
    Analysis { n, e1rms: e, baseline_median: base, drop_pct, is_drop, stall }
}

pub fn top_reached(s: &ExSession) -> bool {
    let p = match &s.planned {
        Some(p) => p,
        None => return false,
    };
    s.sets.iter().enumerate().all(|(i, set)| match &set.rir {
        None => false,
        Some(r) => within_one_of_target(r, &planned_rir_at(p, i)) && set.rows.iter().all(|r| r.reps >= p.reps_max),
    })
}

pub fn overshot(s: &ExSession) -> bool {
    let p = match &s.planned {
        Some(p) => p,
        None => return false,
    };
    let rir = match &s.top_set.rir {
        Some(r) => r,
        None => return false,
    };
    s.top_set.rows.iter().all(|r| r.reps >= p.reps_max + 2.0) && within_one_of_target(rir, &planned_rir_at(p, s.top_idx))
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AddLoadKind {
    Overshoot,
    TwoSession,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddLoadTrigger {
    pub kind: AddLoadKind,
    pub from_idx: usize,
    pub from_session_id: String,
    pub at_kg: f64,
    pub reps: f64,
    pub overridden: bool,
}

pub fn pending_add_load(win: &[ExSession], hist: &[ExSession]) -> Option<AddLoadTrigger> {
    for t in (0..win.len()).rev() {
        let s = &win[t];
        let kind = if overshot(s) {
            Some(AddLoadKind::Overshoot)
        } else if t >= 1 && top_reached(s) && top_reached(&win[t - 1]) && win[t - 1].heaviest_kg == s.heaviest_kg {
            Some(AddLoadKind::TwoSession)
        } else {
            None
        };
        let kind = match kind {
            Some(k) => k,
            None => continue,
        };
        if hist.iter().any(|x| x.started_at > s.started_at && x.heaviest_kg > s.heaviest_kg) {
            return None;
        }
        let overridden = hist.iter().any(|x| {
            x.started_at > s.started_at && x.sleep_h.map_or(true, |h| h >= SHORT_SLEEP_H) && x.heaviest_kg <= s.heaviest_kg
        });
        return Some(AddLoadTrigger { kind, from_idx: t, from_session_id: s.session_id.clone(), at_kg: s.heaviest_kg, reps: s.top_set.reps, overridden });
    }
    None
}

pub fn rir_coverage(hist: &[ExSession]) -> Option<f64> {
    let from = hist.len().saturating_sub(6);
    let sets: Vec<&WorkSet> = hist[from..].iter().flat_map(|s| s.sets.iter()).collect();
    if sets.is_empty() {
        return None;
    }
    Some(sets.iter().filter(|s| s.rir.is_some()).count() as f64 / sets.len() as f64)
}

#[allow(dead_code)]
fn _use(_: f64) -> f64 {
    jsmath::round(0.0)
}
