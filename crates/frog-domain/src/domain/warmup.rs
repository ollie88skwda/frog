//! Port of domain/warmup.ts (percentage-based warm-up sets).
use crate::jsmath;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct WarmupStep {
    pub pct: f64,
    pub reps: f64,
}

pub fn default_warmup_method() -> Vec<WarmupStep> {
    vec![WarmupStep { pct: 0.4, reps: 6.0 }, WarmupStep { pct: 0.8, reps: 3.0 }]
}
pub fn later_lift_warmup_method() -> Vec<WarmupStep> {
    vec![WarmupStep { pct: 0.65, reps: 4.0 }]
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WarmupRole {
    FirstHeavy,
    LaterMain,
    Isolation,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WarmupRounding {
    pub barbell_step_kg: f64,
    pub dumbbell_step_kg: f64,
}

pub const DEFAULT_WARMUP_ROUNDING: WarmupRounding = WarmupRounding { barbell_step_kg: 2.5, dumbbell_step_kg: 2.0 };

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WarmupSet {
    pub weight_kg: f64,
    pub reps: f64,
}

/// `method`/`rounding` None = TS defaults.
pub fn warmup_sets(working_weight_kg: f64, method: Option<&[WarmupStep]>, rounding: Option<&WarmupRounding>, equipment: Option<&str>) -> Vec<WarmupSet> {
    if !(working_weight_kg > 0.0) {
        return vec![];
    }
    let default_method;
    let method = match method {
        Some(m) => m,
        None => {
            default_method = default_warmup_method();
            &default_method
        }
    };
    let rounding = rounding.unwrap_or(&DEFAULT_WARMUP_ROUNDING);
    let step = if equipment == Some("dumbbell") { rounding.dumbbell_step_kg } else { rounding.barbell_step_kg };
    method
        .iter()
        .map(|m| WarmupSet {
            weight_kg: f64::max(step, jsmath::round((working_weight_kg * m.pct) / step) * step),
            reps: m.reps,
        })
        .collect()
}

pub fn warmup_plan(working_weight_kg: f64, role: WarmupRole, method: Option<&[WarmupStep]>, rounding: Option<&WarmupRounding>, equipment: Option<&str>) -> Vec<WarmupSet> {
    match role {
        WarmupRole::Isolation => vec![],
        WarmupRole::FirstHeavy => warmup_sets(working_weight_kg, method, rounding, equipment),
        WarmupRole::LaterMain => warmup_sets(working_weight_kg, Some(&later_lift_warmup_method()), rounding, equipment),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn ws(w: f64, r: f64) -> WarmupSet { WarmupSet { weight_kg: w, reps: r } }
    #[test]
    fn ported_ts_cases() {
        assert_eq!(default_warmup_method(), vec![WarmupStep { pct: 0.4, reps: 6.0 }, WarmupStep { pct: 0.8, reps: 3.0 }]);
        assert_eq!(warmup_sets(100.0, None, None, None), vec![ws(40.0, 6.0), ws(80.0, 3.0)]);
        assert_eq!(warmup_plan(100.0, WarmupRole::FirstHeavy, None, None, None).len(), 2);
        let later = warmup_plan(100.0, WarmupRole::LaterMain, None, None, None);
        assert_eq!(later.len(), 1);
        assert!(later[0].weight_kg >= 60.0 && later[0].weight_kg <= 70.0);
        assert!(warmup_plan(100.0, WarmupRole::Isolation, None, None, None).is_empty());
        assert_eq!(warmup_plan(100.0, WarmupRole::FirstHeavy, Some(&[WarmupStep { pct: 0.5, reps: 5.0 }]), None, None), vec![ws(50.0, 5.0)]);
        assert!(warmup_sets(0.0, None, None, None).is_empty());
        assert_eq!(warmup_sets(30.0, Some(&[WarmupStep { pct: 0.5, reps: 5.0 }]), Some(&DEFAULT_WARMUP_ROUNDING), Some("dumbbell")), vec![ws(16.0, 5.0)]);
        assert_eq!(warmup_sets(4.0, Some(&[WarmupStep { pct: 0.4, reps: 8.0 }]), None, None)[0].weight_kg, 2.5);
    }
}
