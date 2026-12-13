//! Port of program/deload.ts. Deload overlay (R17/R25/C14).
use super::rules::PROGRAM_RULES;
use super::types::{DeloadRule, RoutineExerciseInput, RoutineSetInput};
use serde::{Deserialize, Serialize};

pub fn default_deload_rule() -> DeloadRule {
    DeloadRule {
        every_weeks: 6.0,
        set_fraction: PROGRAM_RULES.deload_set_fraction,
        rir: [PROGRAM_RULES.deload_rir[0], PROGRAM_RULES.deload_rir[1]],
        e1rm_drop_pct: PROGRAM_RULES.deload_drop_pct,
        consecutive_weeks: PROGRAM_RULES.deload_drop_weeks,
    }
}

/// TS `Pick<DeloadRule, "setFraction" | "rir">`.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeloadSetRule {
    pub set_fraction: f64,
    pub rir: [f64; 2],
}

/// TS `Pick<DeloadRule, "e1rmDropPct" | "consecutiveWeeks">`.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeloadTriggerRule {
    pub e1rm_drop_pct: f64,
    pub consecutive_weeks: f64,
}

pub fn default_set_rule() -> DeloadSetRule {
    let d = default_deload_rule();
    DeloadSetRule { set_fraction: d.set_fraction, rir: d.rir }
}

pub fn default_trigger_rule() -> DeloadTriggerRule {
    let d = default_deload_rule();
    DeloadTriggerRule { e1rm_drop_pct: d.e1rm_drop_pct, consecutive_weeks: d.consecutive_weeks }
}

/// R17/C14: half the sets, rounded down, at least 1. `fraction` defaults to `deloadSetFraction` in TS.
pub fn deload_set_count(sets: f64, fraction: f64) -> f64 {
    if sets <= 0.0 {
        return 0.0;
    }
    f64::max(1.0, (sets * fraction).floor())
}

fn is_working(s: &RoutineSetInput) -> bool {
    s.set_type.as_deref() != Some("warmup") && s.set_type.as_deref() != Some("warm-up")
}

pub fn apply_deload(exercises: &[RoutineExerciseInput], rule: &DeloadSetRule) -> Vec<RoutineExerciseInput> {
    exercises
        .iter()
        .map(|ex| {
            let working = ex.sets.iter().filter(|s| is_working(s)).count() as f64;
            let keep = deload_set_count(working, rule.set_fraction);
            let mut kept = 0.0;
            let mut sets: Vec<RoutineSetInput> = Vec::new();
            for s in &ex.sets {
                if !is_working(s) {
                    sets.push(s.clone());
                    continue;
                }
                if kept >= keep {
                    continue;
                }
                kept += 1.0;
                let mut n = s.clone();
                n.target_rir_min = Some(rule.rir[0]);
                n.target_rir_max = Some(rule.rir[1]);
                sets.push(n);
            }
            let mut out = ex.clone();
            out.sets = sets
                .into_iter()
                .enumerate()
                .map(|(i, mut s)| {
                    s.set_no = i as f64;
                    s
                })
                .collect();
            out
        })
        .collect()
}

/// R25/C14 reactive trigger on weekly best e1RM (oldest first).
pub fn deload_triggered(weekly_best_e1rm: &[f64], rule: &DeloadTriggerRule) -> bool {
    let need = rule.consecutive_weeks;
    if (weekly_best_e1rm.len() as f64) < need + 1.0 {
        return false;
    }
    // JS slice(-(need+1)): ToIntegerOrInfinity then clamp.
    let n = need + 1.0;
    let n = if n.is_nan() { 0.0 } else { n.trunc() };
    let len = weekly_best_e1rm.len() as f64;
    let start = if -n < 0.0 { f64::max(len - n, 0.0) } else { f64::min(-n, len) } as usize;
    let tail = &weekly_best_e1rm[start.min(weekly_best_e1rm.len())..];
    for i in 1..tail.len() {
        let prev = tail[i - 1];
        if !(prev > 0.0) {
            return false;
        }
        let drop_pct = ((prev - tail[i]) / prev) * 100.0;
        if !(drop_pct > rule.e1rm_drop_pct) {
            return false;
        }
    }
    true
}

#[cfg(test)]
mod tests {
    use super::*;
    fn set(no: f64, t: &str, kg: Option<f64>) -> RoutineSetInput {
        RoutineSetInput { set_no: no, set_type: Some(t.into()), target_weight_kg: kg, ..Default::default() }
    }
    #[test]
    fn half_rounded_down_min_1() {
        let v: Vec<f64> = (1..=5).map(|n| deload_set_count(n as f64, 0.5)).collect();
        assert_eq!(v, vec![1.0, 1.0, 1.0, 2.0, 2.0]);
    }
    #[test]
    fn keeps_warmups_renumbers() {
        let input = vec![RoutineExerciseInput {
            exercise_id: "x".into(),
            order_index: 0.0,
            superset_group: None,
            rest_sec: None,
            note: None,
            sets: vec![
                set(0.0, "warmup", None),
                set(1.0, "normal", Some(80.0)),
                set(2.0, "normal", Some(80.0)),
                set(3.0, "normal", Some(80.0)),
                set(4.0, "normal", Some(80.0)),
            ],
        }];
        let snap = input.clone();
        let out = apply_deload(&input, &default_set_rule());
        assert_eq!(input, snap);
        let types: Vec<_> = out[0].sets.iter().map(|s| s.set_type.clone().unwrap()).collect();
        assert_eq!(types, vec!["warmup", "normal", "normal"]);
        let nos: Vec<_> = out[0].sets.iter().map(|s| s.set_no).collect();
        assert_eq!(nos, vec![0.0, 1.0, 2.0]);
    }
    #[test]
    fn trigger() {
        let r = default_trigger_rule();
        assert!(deload_triggered(&[100.0, 97.0, 94.0], &r));
        assert!(!deload_triggered(&[100.0, 97.0, 96.0], &r));
        assert!(!deload_triggered(&[100.0, 97.5, 95.0], &r));
        assert!(!deload_triggered(&[100.0, 90.0], &r));
        assert!(!deload_triggered(&[100.0, 97.0, 100.0, 97.0], &r));
    }
}
