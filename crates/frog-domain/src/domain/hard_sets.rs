//! Port of domain/hard-sets.ts (hard sets + fractional weekly volume per muscle).
use super::anatomy::{role_at, MuscleRole, MuscleTarget};
use super::e1rm::{rir_midpoint, RirInput};
use super::volume::group_sets_by_set_no;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

pub const HARD_SET_MAX_RIR: f64 = 4.0;
pub const INDIRECT_SET_WEIGHT: f64 = 0.5;
pub const WEEKLY_BAND: [f64; 2] = [10.0, 20.0];
pub const SESSION_DIRECT_BAND: [f64; 2] = [2.0, 5.0];

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct HardSetInput {
    pub set_no: Option<f64>,
    pub side: Option<String>,
    pub set_type: Option<String>,
    pub completed: Option<bool>,
    pub rir: Option<f64>,
    pub rir_min: Option<f64>,
    pub rir_max: Option<f64>,
    pub rpe: Option<f64>,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct HardSetOptions {
    pub rir_max: Option<f64>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HardCheck {
    pub hard: bool,
    pub rir_known: bool,
}

pub fn is_hard_set(s: &HardSetInput, opts: HardSetOptions) -> HardCheck {
    let rir_max = opts.rir_max.unwrap_or(HARD_SET_MAX_RIR);
    if s.completed == Some(false) || s.set_type.as_deref() == Some("warmup") {
        return HardCheck { hard: false, rir_known: false };
    }
    let e = RirInput { rir: s.rir, rir_min: s.rir_min, rir_max: s.rir_max, rpe: s.rpe };
    match rir_midpoint(Some(&e)) {
        None => HardCheck { hard: true, rir_known: false },
        Some(r) => HardCheck { hard: r <= rir_max, rir_known: true },
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HardSetCount {
    pub hard: i64,
    pub rir_unknown: i64,
    pub excluded: i64,
}

pub fn hard_set_count(sets: &[HardSetInput], opts: HardSetOptions) -> HardSetCount {
    let (mut hard, mut rir_unknown, mut excluded) = (0, 0, 0);
    for group in group_sets_by_set_no(sets, |s| s.set_no.unwrap_or(f64::NAN), |s| s.side.is_none()) {
        let checks: Vec<HardCheck> = group.iter().map(|s| is_hard_set(s, opts)).collect();
        if checks.iter().any(|c| c.hard) {
            hard += 1;
            if !checks.iter().any(|c| c.hard && c.rir_known) {
                rir_unknown += 1;
            }
        } else {
            excluded += 1;
        }
    }
    HardSetCount { hard, rir_unknown, excluded }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CreditKind {
    Direct,
    Indirect,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct MuscleCredit {
    pub muscle: String,
    pub credit: f64,
    pub kind: CreditKind,
}

pub fn credits_for(targets: Option<&[MuscleTarget]>) -> Vec<MuscleCredit> {
    let targets = match targets {
        Some(t) if !t.is_empty() => t,
        _ => return vec![],
    };
    targets
        .iter()
        .enumerate()
        .map(|(i, t)| {
            if role_at(targets, i) == Some(MuscleRole::Primary) {
                MuscleCredit { muscle: t.muscle.clone(), credit: 1.0, kind: CreditKind::Direct }
            } else {
                MuscleCredit { muscle: t.muscle.clone(), credit: INDIRECT_SET_WEIGHT, kind: CreditKind::Indirect }
            }
        })
        .collect()
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MuscleHardSets {
    pub muscle: String,
    pub direct: f64,
    pub indirect: f64,
    pub total: f64,
    pub no_rir_count: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FractionalResult {
    /// Sorted by total desc (stable over first-seen order, like JS `Object.values(...).sort`).
    pub muscles: Vec<MuscleHardSets>,
    pub by_muscle: BTreeMap<String, MuscleHardSets>,
    pub unmapped: i64,
    pub hard_sets: i64,
    pub no_rir_sets: i64,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct HardSetBlock {
    #[serde(default)]
    pub targets: Option<Vec<MuscleTarget>>,
    pub sets: Vec<HardSetInput>,
}

pub fn fractional_hard_sets(blocks: &[HardSetBlock], opts: HardSetOptions) -> FractionalResult {
    // insertion-ordered accumulation (muscle keys are never integer-like, so JS order == insertion order)
    let mut order: Vec<MuscleHardSets> = Vec::new();
    let (mut unmapped, mut hard_sets, mut no_rir_sets) = (0, 0, 0);
    for b in blocks {
        let c = hard_set_count(&b.sets, opts);
        hard_sets += c.hard;
        no_rir_sets += c.rir_unknown;
        if c.hard == 0 {
            continue;
        }
        let credits = credits_for(b.targets.as_deref());
        if credits.is_empty() {
            unmapped += c.hard;
            continue;
        }
        for MuscleCredit { muscle, credit, kind } in credits {
            let idx = match order.iter().position(|m| m.muscle == muscle) {
                Some(i) => i,
                None => {
                    order.push(MuscleHardSets { muscle: muscle.clone(), direct: 0.0, indirect: 0.0, total: 0.0, no_rir_count: 0.0 });
                    order.len() - 1
                }
            };
            let v = c.hard as f64 * credit;
            if let Some(m) = order.get_mut(idx) {
                match kind {
                    CreditKind::Direct => m.direct += v,
                    CreditKind::Indirect => m.indirect += v,
                }
                m.total += v;
                m.no_rir_count += c.rir_unknown as f64 * credit;
            }
        }
    }
    let by_muscle: BTreeMap<String, MuscleHardSets> = order.iter().map(|m| (m.muscle.clone(), m.clone())).collect();
    let mut muscles = order;
    muscles.sort_by(|a, b| b.total.partial_cmp(&a.total).unwrap_or(std::cmp::Ordering::Equal));
    FractionalResult { muscles, by_muscle, unmapped, hard_sets, no_rir_sets }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum WeeklyBand {
    Below,
    In,
    Over,
}

pub fn weekly_band(fractional: f64) -> WeeklyBand {
    if fractional < WEEKLY_BAND[0] {
        WeeklyBand::Below
    } else if fractional < WEEKLY_BAND[1] {
        WeeklyBand::In
    } else {
        WeeklyBand::Over
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SessionDirect {
    Low,
    Ok,
    High,
}

pub fn session_direct_check(direct: f64) -> SessionDirect {
    if direct < SESSION_DIRECT_BAND[0] {
        SessionDirect::Low
    } else if direct > SESSION_DIRECT_BAND[1] {
        SessionDirect::High
    } else {
        SessionDirect::Ok
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::anatomy::Tier;
    fn set(n: f64, rir: Option<f64>) -> HardSetInput { HardSetInput { set_no: Some(n), rir, ..Default::default() } }
    fn mt(m: &str, t: Tier, role: Option<MuscleRole>) -> MuscleTarget { MuscleTarget { muscle: m.into(), tier: Some(t), role } }
    fn d() -> HardSetOptions { HardSetOptions::default() }
    fn bench() -> Vec<MuscleTarget> { vec![mt("pecs", Tier::S, None), mt("triceps", Tier::A, None), mt("front-delts", Tier::A, None)] }

    #[test]
    fn is_hard() {
        let r = |rir| HardSetInput { rir: Some(rir), ..Default::default() };
        assert!(is_hard_set(&r(4.0), d()).hard && !is_hard_set(&r(5.0), d()).hard);
        assert_eq!(is_hard_set(&HardSetInput::default(), d()), HardCheck { hard: true, rir_known: false });
        assert!(!is_hard_set(&HardSetInput { set_type: Some("warmup".into()), rir: Some(0.0), ..Default::default() }, d()).hard);
        assert!(!is_hard_set(&HardSetInput { completed: Some(false), rir: Some(0.0), ..Default::default() }, d()).hard);
        let rg = |a, b| HardSetInput { rir_min: Some(a), rir_max: Some(b), ..Default::default() };
        assert!(!is_hard_set(&rg(4.0, 5.0), d()).hard && is_hard_set(&rg(3.0, 4.0), d()).hard);
        assert!(is_hard_set(&r(5.0), HardSetOptions { rir_max: Some(6.0) }).hard);
    }
    #[test]
    fn counts() {
        let side = |n, s: &str, r| HardSetInput { set_no: Some(n), side: Some(s.into()), rir: Some(r), ..Default::default() };
        let c = hard_set_count(&[side(1.0, "left", 1.0), side(1.0, "right", 5.0)], d());
        assert_eq!((c.hard, c.excluded), (1, 0));
        let c = hard_set_count(&[HardSetInput { set_no: Some(1.0), set_type: Some("warmup".into()), ..Default::default() }, set(2.0, Some(2.0)), set(3.0, None), set(4.0, Some(6.0))], d());
        assert_eq!(c, HardSetCount { hard: 2, rir_unknown: 1, excluded: 2 });
    }
    #[test]
    fn fractional() {
        let b = HardSetBlock { targets: Some(bench()), sets: vec![set(1.0, Some(2.0)), set(2.0, Some(2.0)), set(3.0, Some(1.0))] };
        let r = fractional_hard_sets(&[b], d());
        assert_eq!(r.by_muscle["pecs"].total, 3.0);
        assert_eq!(r.by_muscle["triceps"].total, 1.5);
        assert_eq!(r.by_muscle["front-delts"].indirect, 1.5);
        let rdl = vec![mt("hamstrings", Tier::S, Some(MuscleRole::Primary)), mt("glutes", Tier::S, Some(MuscleRole::Primary))];
        assert!(credits_for(Some(&rdl)).iter().all(|c| c.kind == CreditKind::Direct));
        let b = HardSetBlock { targets: Some(vec![mt("quads", Tier::S, None)]), sets: (1..=12).map(|i| set(i as f64, Some(2.0))).collect() };
        let c = HardSetBlock { targets: Some(vec![mt("glutes", Tier::S, None), mt("quads", Tier::A, Some(MuscleRole::Secondary))]), sets: (1..=8).map(|i| set(i as f64, Some(2.0))).collect() };
        let r = fractional_hard_sets(&[b, c], d());
        assert_eq!((r.by_muscle["quads"].total, r.by_muscle["quads"].indirect), (16.0, 4.0));
        let w = HardSetBlock { targets: Some(bench()), sets: vec![HardSetInput { set_no: Some(1.0), set_type: Some("warmup".into()), ..Default::default() }, set(2.0, Some(6.0)), set(3.0, None)] };
        let u = HardSetBlock { targets: None, sets: vec![set(1.0, Some(1.0))] };
        let r = fractional_hard_sets(&[w, u], d());
        assert_eq!((r.by_muscle["pecs"].total, r.by_muscle["pecs"].no_rir_count, r.by_muscle["triceps"].no_rir_count, r.unmapped, r.hard_sets), (1.0, 1.0, 0.5, 1, 2));
    }
    #[test]
    fn bands() {
        assert_eq!((weekly_band(9.5), weekly_band(10.0), weekly_band(19.5), weekly_band(20.0)), (WeeklyBand::Below, WeeklyBand::In, WeeklyBand::In, WeeklyBand::Over));
        assert_eq!((session_direct_check(1.0), session_direct_check(5.0), session_direct_check(6.0)), (SessionDirect::Low, SessionDirect::Ok, SessionDirect::High));
    }
}
