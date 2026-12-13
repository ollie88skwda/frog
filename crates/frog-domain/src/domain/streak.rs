//! Port of domain/streak.ts (weekly streak + rest-day counter).
//! TS uses the runtime's local timezone (fixtures run with TZ=UTC). Ported with an explicit fixed
//! `tz_offset_min` (minutes east of UTC; 0 = UTC); DST transitions are NOT modelled (fixed offset).
use serde::{Deserialize, Serialize};
use std::collections::HashSet;

const DAY: i64 = 86_400_000;
const WEEK_MS: i64 = 7 * DAY;

fn local(ms: i64, tz: i64) -> i64 {
    ms + tz * 60_000
}

/// (year, month 1-12, day 1-31) from days since 1970-01-01 (civil-from-days).
fn civil(days: i64) -> (i64, i64, i64) {
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    (if m <= 2 { y + 1 } else { y }, m, d)
}

/// Local YYYY-MM-DD for a ms epoch.
pub fn local_date_key(ms: i64, tz_offset_min: i64) -> String {
    let (y, m, d) = civil(local(ms, tz_offset_min).div_euclid(DAY));
    format!("{y}-{m:02}-{d:02}")
}

/// Start-of-week (local midnight) for a ms epoch. first_weekday: 0=Sun..6=Sat.
pub fn week_start(ms: i64, first_weekday: i64, tz_offset_min: i64) -> i64 {
    let days = local(ms, tz_offset_min).div_euclid(DAY);
    let dow = (days + 4).rem_euclid(7); // 1970-01-01 was a Thursday
    let diff = (dow - first_weekday + 7).rem_euclid(7);
    (days - diff) * DAY - tz_offset_min * 60_000
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StreakResult {
    pub weeks: i64,
    pub current_week_pending: bool,
    pub rest_days: Option<i64>,
}

pub fn compute_streak(session_starts: &[i64], first_weekday: i64, now: i64, tz_offset_min: i64) -> StreakResult {
    let empty = StreakResult { weeks: 0, current_week_pending: true, rest_days: None };
    if session_starts.is_empty() {
        return empty;
    }
    let mut weeks_with_work: HashSet<i64> = HashSet::new();
    let mut last_start: Option<i64> = None;
    for &t in session_starts {
        if t > now {
            continue;
        }
        weeks_with_work.insert(week_start(t, first_weekday, tz_offset_min));
        if last_start.map_or(true, |l| t > l) {
            last_start = Some(t);
        }
    }
    let last_start = match last_start {
        Some(l) => l,
        None => return empty,
    };
    let current_week = week_start(now, first_weekday, tz_offset_min);
    let current_week_pending = !weeks_with_work.contains(&current_week);

    let mut cursor = if current_week_pending { current_week - WEEK_MS } else { current_week };
    let mut weeks = 0;
    cursor = week_start(cursor + WEEK_MS / 2, first_weekday, tz_offset_min);
    while weeks_with_work.contains(&cursor) {
        weeks += 1;
        cursor = week_start(cursor - WEEK_MS / 2, first_weekday, tz_offset_min);
    }

    let today = local(now, tz_offset_min).div_euclid(DAY) * DAY;
    let last_day = local(last_start, tz_offset_min).div_euclid(DAY) * DAY;
    // Math.round on an exact multiple of DAY / DAY: integral.
    let rest_days = ((today - last_day) / DAY).max(0);
    StreakResult { weeks, current_week_pending, rest_days: Some(rest_days) }
}

#[cfg(test)]
mod tests {
    use super::*;
    // Mon 2026-07-13 12:00 UTC
    const MON: i64 = 1_783_944_000_000;
    #[test]
    fn mon_constant() {
        assert_eq!(local_date_key(MON, 0), "2026-07-13");
    }
    #[test]
    fn week_start_cases() {
        assert_eq!(week_start(MON, 1, 0), MON - 12 * 3_600_000);
        assert_eq!(week_start(MON, 0, 0), MON - 12 * 3_600_000 - DAY);
    }
    #[test]
    fn empty_history() {
        assert_eq!(compute_streak(&[], 1, MON, 0), StreakResult { weeks: 0, current_week_pending: true, rest_days: None });
    }
    #[test]
    fn consecutive_weeks() {
        let r = compute_streak(&[MON, MON - 7 * DAY, MON - 14 * DAY], 1, MON, 0);
        assert_eq!((r.weeks, r.current_week_pending, r.rest_days), (3, false, Some(0)));
    }
    #[test]
    fn pending_keeps_prior() {
        let r = compute_streak(&[MON - 7 * DAY, MON - 14 * DAY], 1, MON, 0);
        assert_eq!((r.weeks, r.current_week_pending, r.rest_days), (2, true, Some(7)));
    }
    #[test]
    fn missed_week_breaks_and_backdate_repairs() {
        assert_eq!(compute_streak(&[MON, MON - 14 * DAY], 1, MON, 0).weeks, 1);
        assert_eq!(compute_streak(&[MON, MON - 14 * DAY, MON - 7 * DAY], 1, MON, 0).weeks, 3);
    }
    #[test]
    fn future_ignored() {
        let r = compute_streak(&[MON + 30 * DAY], 1, MON, 0);
        assert_eq!((r.weeks, r.rest_days), (0, None));
    }
    #[test]
    fn date_key() {
        assert_eq!(local_date_key(1_767_340_800_000, 0), "2026-01-02");
    }
}
