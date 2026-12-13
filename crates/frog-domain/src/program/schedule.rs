//! Port of program/schedule.ts. Schedule + block-week maths.
//! TS `blockWeek` uses local-time weekStart; here an explicit `Tz` (IANA zone, DST-correct, or fixed offset)
//! is the 5th param (fixtures run TZ=UTC; DST cases are generated under real zones).
use super::rules::PROGRAM_RULES;
use super::types::*;
use crate::domain::streak::week_start;
use crate::jsmath;
use serde::{Deserialize, Serialize};

const DAY_MS: f64 = 24.0 * 60.0 * 60.0 * 1000.0;
const WEEK_MS: f64 = 7.0 * DAY_MS;

pub fn sessions_per_week(s: &ProgramSchedule) -> f64 {
    match s {
        ProgramSchedule::Interval { every_days } => 7.0 / every_days,
        ProgramSchedule::Weekdays { days } => days.len() as f64,
    }
}

/// TS takes `Pick<ProgramView, "schedule" | "sessions">`.
pub fn occurrences_per_week(schedule: &ProgramSchedule, sessions: &[ViewSession]) -> f64 {
    let k = f64::max(1.0, sessions.len() as f64);
    sessions_per_week(schedule) / k
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum BlockPhase {
    Train,
    Deload,
    Retest,
    Complete,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BlockState {
    pub week: Option<f64>,
    pub phase: BlockPhase,
    pub is_deload: bool,
    pub is_retest: bool,
    pub rir: Option<[f64; 2]>,
    pub hold_load: bool,
    pub weeks_until_deload: Option<f64>,
    pub total_weeks: Option<f64>,
}

pub fn block_week(schedule: &ProgramSchedule, started_at: f64, now: f64, first_weekday: i64, tz: &crate::tz::Tz) -> f64 {
    if now < started_at {
        return 1.0;
    }
    match schedule {
        ProgramSchedule::Interval { .. } => ((now - started_at) / WEEK_MS).floor() + 1.0,
        ProgramSchedule::Weekdays { .. } => {
            let a = week_start(started_at as i64, first_weekday, tz) as f64;
            let b = week_start(now as i64, first_weekday, tz) as f64;
            jsmath::round((b - a) / WEEK_MS) + 1.0
        }
    }
}

/// TS `fixedBlockWeeks(block)` for the fixed variant.
pub fn fixed_block_weeks(fixed: &FixedBlock) -> f64 {
    let after_training = fixed.deload_week.unwrap_or(fixed.training_weeks);
    if fixed.retest_week {
        after_training + 1.0
    } else {
        after_training
    }
}

pub fn block_state_for_week(block: &BlockPlan, week: Option<f64>) -> BlockState {
    let empty = BlockState {
        week: None,
        phase: BlockPhase::Train,
        is_deload: false,
        is_retest: false,
        rir: None,
        hold_load: false,
        weeks_until_deload: None,
        total_weeks: match block {
            BlockPlan::Fixed { fixed, .. } => Some(fixed_block_weeks(fixed)),
            _ => None,
        },
    };
    let Some(week) = week else { return empty };
    match block {
        BlockPlan::Continuous { deload } => {
            let n = deload.every_weeks;
            let pos = ((week - 1.0) % n) + 1.0;
            let is_deload = pos == n;
            BlockState {
                week: Some(week),
                phase: if is_deload { BlockPhase::Deload } else { BlockPhase::Train },
                is_deload,
                rir: if is_deload { Some(deload.rir) } else { None },
                weeks_until_deload: Some(n - pos),
                ..empty
            }
        }
        BlockPlan::Fixed { fixed, deload } => {
            let total = fixed_block_weeks(fixed);
            if week > total {
                return BlockState { week: Some(week), phase: BlockPhase::Complete, ..empty };
            }
            let is_deload = fixed.deload_week == Some(week);
            let is_retest = fixed.retest_week && fixed.deload_week.map_or(false, |d| week == d + 1.0);
            let rir = if is_deload {
                Some(deload.rir)
            } else {
                fixed.week_rir.as_ref().and_then(|m| m.get(&jsmath::num_to_string(week)).copied())
            };
            BlockState {
                week: Some(week),
                phase: if is_deload {
                    BlockPhase::Deload
                } else if is_retest {
                    BlockPhase::Retest
                } else {
                    BlockPhase::Train
                },
                is_deload,
                is_retest,
                rir,
                hold_load: fixed.hold_load_weeks.as_ref().map_or(false, |w| w.contains(&week)),
                weeks_until_deload: match fixed.deload_week {
                    Some(d) if week <= d => Some(d - week),
                    _ => None,
                },
                ..empty
            }
        }
    }
}

pub fn block_state_at(
    block: &BlockPlan,
    schedule: &ProgramSchedule,
    started_at: Option<f64>,
    now: f64,
    first_weekday: i64,
    tz: &crate::tz::Tz,
) -> BlockState {
    match started_at {
        None => block_state_for_week(block, None),
        Some(s) => block_state_for_week(block, Some(block_week(schedule, s, now, first_weekday, tz))),
    }
}

pub fn needs_restart(days_since_last_session: f64) -> bool {
    days_since_last_session >= PROGRAM_RULES.restart_gap_days
}

/// `pct` defaults to `restartDefaultPct` in TS.
pub fn restart_load_kg(previous_kg: f64, step_kg: f64, pct: f64) -> f64 {
    if !(previous_kg > 0.0) || !(step_kg > 0.0) {
        return 0.0;
    }
    let rounded = jsmath::round((previous_kg * pct) / 100.0 / step_kg) * step_kg;
    let fixed: f64 = jsmath::to_fixed(rounded, 4).parse().unwrap_or(f64::NAN);
    f64::max(step_kg, fixed)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::program::templates::{frog_default::frog_default, research_c::research_c};
    const DAY: f64 = 86_400_000.0;
    // Sun 2026-01-04 12:00 UTC
    const SUN: f64 = 1_767_528_000_000.0;
    fn interval() -> ProgramSchedule {
        ProgramSchedule::Interval { every_days: 2.0 }
    }
    fn wk(days: &[u8]) -> ProgramSchedule {
        ProgramSchedule::Weekdays { days: days.to_vec() }
    }
    #[test]
    fn interval_weeks() {
        let s = interval();
        let start = SUN + 2.0 * DAY;
        assert_eq!(block_week(&s, start, start, 0, &crate::tz::Tz::utc()), 1.0);
        assert_eq!(block_week(&s, start, start + 6.0 * DAY, 0, &crate::tz::Tz::utc()), 1.0);
        assert_eq!(block_week(&s, start, start + 7.0 * DAY, 0, &crate::tz::Tz::utc()), 2.0);
        assert_eq!(block_week(&s, start, start + 15.0 * DAY, 0, &crate::tz::Tz::utc()), 3.0);
        assert_eq!(block_week(&s, SUN, SUN - DAY, 0, &crate::tz::Tz::utc()), 1.0);
    }
    #[test]
    fn weekday_weeks() {
        let s = wk(&[1, 3, 5]);
        let start = SUN + 5.0 * DAY;
        assert_eq!(block_week(&s, start, start, 0, &crate::tz::Tz::utc()), 1.0);
        assert_eq!(block_week(&s, start, SUN + 6.0 * DAY, 0, &crate::tz::Tz::utc()), 1.0);
        assert_eq!(block_week(&s, start, SUN + 7.0 * DAY, 0, &crate::tz::Tz::utc()), 2.0);
        assert_eq!(block_week(&s, start, SUN + 28.0 * DAY, 0, &crate::tz::Tz::utc()), 5.0);
        assert_eq!(sessions_per_week(&interval()), 3.5);
        assert_eq!(sessions_per_week(&wk(&[1, 3, 5])), 3.0);
    }
    #[test]
    fn continuous_state() {
        let b = frog_default().block;
        assert_eq!(block_state_for_week(&b, Some(1.0)).weeks_until_deload, Some(5.0));
        assert_eq!(block_state_for_week(&b, Some(5.0)).weeks_until_deload, Some(1.0));
        let six = block_state_for_week(&b, Some(6.0));
        assert!(six.is_deload);
        assert_eq!(six.rir, Some([3.0, 4.0]));
        assert!(!block_state_for_week(&b, Some(7.0)).is_deload);
        assert!(block_state_for_week(&b, Some(12.0)).is_deload);
    }
    #[test]
    fn program_c_state() {
        let b = research_c().block;
        assert_eq!(block_state_for_week(&b, Some(1.0)).rir, Some([2.0, 3.0]));
        assert_eq!(block_state_for_week(&b, Some(3.0)).rir, None);
        let w5 = block_state_for_week(&b, Some(5.0));
        assert_eq!(w5.rir, Some([1.0, 2.0]));
        assert!(w5.hold_load);
        assert_eq!(block_state_for_week(&b, Some(6.0)).phase, BlockPhase::Deload);
        assert_eq!(block_state_for_week(&b, Some(7.0)).phase, BlockPhase::Retest);
        assert_eq!(block_state_for_week(&b, Some(8.0)).phase, BlockPhase::Complete);
        assert_eq!(block_state_for_week(&b, Some(1.0)).total_weeks, Some(7.0));
    }
    #[test]
    fn not_started() {
        let f = frog_default();
        let st = block_state_at(&f.block, &f.schedule, None, SUN, 0, &crate::tz::Tz::utc());
        assert_eq!(st.week, None);
        assert!(!st.is_deload);
    }
    #[test]
    fn restart() {
        assert!(!needs_restart(13.0));
        assert!(needs_restart(14.0));
        assert_eq!(restart_load_kg(100.0, 2.5, 85.0), 85.0);
        assert_eq!(restart_load_kg(102.5, 2.5, 85.0), 87.5);
        assert_eq!(restart_load_kg(60.0, 2.0, 85.0), 52.0);
        assert_eq!(restart_load_kg(0.0, 2.5, 85.0), 0.0);
    }
}
