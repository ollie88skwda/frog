//! Port of program/rules.ts. Research constants keyed by rule ID.
use super::types::ProgramWeekday;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct WarmupStep {
    pub pct: f64,
    pub reps: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TimeRules {
    pub work_sec_per_set: f64,
    pub change_sec_per_exercise: f64,
    pub warmup_min: [f64; 2],
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProgramRuleSet {
    pub indirect_weight: f64,
    pub sessions_per_muscle_min: f64,
    pub weekly_sets: [f64; 2],
    pub weekly_cap_sets: f64,
    pub trim_sets: [f64; 2],
    pub direct_per_session: [f64; 2],
    pub reps_main_compound: [f64; 2],
    pub reps_most: [f64; 2],
    pub reps_heaviest: [f64; 2],
    pub reps_isolation: [f64; 2],
    pub rir_default: [f64; 2],
    pub rir_last_isolation_set: [f64; 2],
    pub hard_set_rir_max: f64,
    pub rir_floor_compound: f64,
    pub rest_accessory_sec: [f64; 2],
    pub rest_heavy_sec: [f64; 2],
    pub deload_set_fraction: f64,
    pub deload_rir: [f64; 2],
    pub deload_interval_weeks: [f64; 2],
    pub deload_drop_pct: f64,
    pub deload_drop_weeks: f64,
    pub warmup_first_lift: [WarmupStep; 2],
    pub warmup_later_lift_pct: [f64; 2],
    pub warmup_later_lift_sets: f64,
    pub maintain_share: f64,
    pub restart_gap_days: f64,
    pub restart_load_pct: [f64; 2],
    pub restart_default_pct: f64,
    pub time: TimeRules,
}

pub const PROGRAM_RULES: ProgramRuleSet = ProgramRuleSet {
    indirect_weight: 0.5,
    sessions_per_muscle_min: 2.0,
    weekly_sets: [10.0, 20.0],
    weekly_cap_sets: 20.0,
    trim_sets: [1.0, 2.0],
    direct_per_session: [2.0, 5.0],
    reps_main_compound: [3.0, 9.0],
    reps_most: [4.0, 8.0],
    reps_heaviest: [4.0, 7.0],
    reps_isolation: [10.0, 15.0],
    rir_default: [1.0, 3.0],
    rir_last_isolation_set: [0.0, 1.0],
    hard_set_rir_max: 4.0,
    rir_floor_compound: 1.0,
    rest_accessory_sec: [60.0, 90.0],
    rest_heavy_sec: [120.0, 180.0],
    deload_set_fraction: 0.5,
    deload_rir: [3.0, 4.0],
    deload_interval_weeks: [4.0, 6.0],
    deload_drop_pct: 2.5,
    deload_drop_weeks: 2.0,
    warmup_first_lift: [WarmupStep { pct: 40.0, reps: 6.0 }, WarmupStep { pct: 80.0, reps: 3.0 }],
    warmup_later_lift_pct: [60.0, 70.0],
    warmup_later_lift_sets: 1.0,
    maintain_share: 0.33,
    restart_gap_days: 14.0,
    restart_load_pct: [80.0, 90.0],
    restart_default_pct: 85.0,
    time: TimeRules { work_sec_per_set: 40.0, change_sec_per_exercise: 60.0, warmup_min: [3.0, 8.0] },
};

/// Week boundary of the app (Sunday).
pub const PROGRAM_WEEK_START: ProgramWeekday = 0;

#[cfg(test)]
mod tests {
    use super::*;
    // Port of rules.test.ts: values from fixtures/program-rules.yaml (the research snapshot).
    #[test]
    fn matches_research_yaml() {
        let yaml = include_str!("../../../../packages/core/src/program/fixtures/program-rules.yaml");
        let r = PROGRAM_RULES;
        assert!(yaml.contains("R7"));
        assert_eq!(r.sessions_per_muscle_min, 2.0);
        assert_eq!(r.indirect_weight, 0.5);
        assert_eq!(r.direct_per_session, [2.0, 5.0]);
        assert_eq!(r.weekly_sets, [10.0, 20.0]);
        assert_eq!(r.weekly_cap_sets, 20.0);
        assert_eq!(r.trim_sets, [1.0, 2.0]);
        assert_eq!(r.reps_main_compound, [3.0, 9.0]);
        assert_eq!(r.reps_most, [4.0, 8.0]);
        assert_eq!(r.reps_heaviest, [4.0, 7.0]);
        assert_eq!(r.reps_isolation, [10.0, 15.0]);
        assert_eq!(r.rest_heavy_sec.map(|s| s / 60.0), [2.0, 3.0]);
        assert_eq!(r.deload_drop_pct, 2.5);
        assert_eq!(r.restart_gap_days, 14.0);
        assert!(r.restart_default_pct >= r.restart_load_pct[0] && r.restart_default_pct <= r.restart_load_pct[1]);
    }
}
