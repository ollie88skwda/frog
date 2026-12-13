//! Port of coach/constants.ts.
pub const COACH_WEEK_START: f64 = 1.0;
pub const NOISE_BAND: f64 = 0.1;
pub const MIN_STALL_SESSIONS: f64 = 7.0;
pub const STALL_WINDOW: f64 = 6.0;
pub const MIN_DROP_PRIOR: f64 = 3.0;
pub const BASELINE_SESSIONS: usize = 6;
pub const BREAK_DAYS: f64 = 14.0;
pub const SHORT_SLEEP_H: f64 = 6.0;
pub const HIGH_STRESS: f64 = 8.0;
pub const C14_DECLINE: f64 = 0.025;
pub const C10_SHARE: f64 = 0.5;
pub const C10_WINDOW_DAYS: f64 = 14.0;
pub const C9B_BEFORE_MINUTE: f64 = 10.0 * 60.0;
pub const LIGHT_LOAD_FRACTION: f64 = 0.25;
pub const MAX_E1RM_TOTAL_REPS: f64 = 10.0;

pub struct RestartPct {
    pub low: f64,
    pub default: f64,
    pub high: f64,
}
pub const RESTART_PCT: RestartPct = RestartPct { low: 0.8, default: 0.85, high: 0.9 };

pub struct IncrementPct {
    pub compound: f64,
    pub isolation: f64,
}
pub const INCREMENT_PCT: IncrementPct = IncrementPct { compound: 0.025, isolation: 0.05 };
pub const MAX_STEP_FRACTION: f64 = 0.1;

pub struct Band {
    pub min: f64,
    pub max: f64,
}
pub const COMPOUND_BAND: Band = Band { min: 3.0, max: 9.0 };
pub const ISOLATION_BAND: Band = Band { min: 10.0, max: 15.0 };
pub const MAX_DIRECT_SETS_PER_SESSION: f64 = 5.0;

pub struct VolumeBandT {
    pub low: f64,
    pub high: f64,
}
pub const VOLUME_BAND: VolumeBandT = VolumeBandT { low: 10.0, high: 20.0 };
pub const HARD_SET_RIR_MAX: f64 = 4.0;
pub const INDIRECT_CREDIT: f64 = 0.5;
pub const DRIFT_MIN_SETS: usize = 6;
pub const DRIFT_SHARE: f64 = 0.8;
pub const DRIFT_WINDOW_DAYS: f64 = 7.0;

pub struct RirClampBand {
    pub min: f64,
    pub max: f64,
}
pub struct RirClampT {
    pub compound: RirClampBand,
    pub isolation: RirClampBand,
}
pub const RIR_CLAMP: RirClampT = RirClampT {
    compound: RirClampBand { min: 1.0, max: 3.0 },
    isolation: RirClampBand { min: 0.0, max: 3.0 },
};
pub const DELOAD_RIR: [f64; 2] = [3.0, 4.0];
pub const C19_MIN_PATTERN: usize = 3;
pub const MIN_RIR_COVERAGE: f64 = 0.5;
pub const DISMISS_EXERCISE_DAYS: f64 = 28.0;
pub const NUDGES_PER_EXERCISE: usize = 1;
pub const NUDGES_PER_SESSION: usize = 3;
pub const DAY_MS: f64 = 86_400_000.0;
