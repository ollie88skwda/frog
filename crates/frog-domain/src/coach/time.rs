//! Port of coach/time.ts.
use super::constants::DAY_MS;

/// Local calendar day index (days since 1970-01-01 in the user's zone).
pub fn local_day_index(ms: f64, tz_offset_min: f64) -> f64 {
    ((ms + tz_offset_min * 60_000.0) / DAY_MS).floor()
}

/// Minutes after local midnight.
pub fn local_minute_of_day(ms: f64, tz_offset_min: f64) -> f64 {
    let l = ms + tz_offset_min * 60_000.0;
    ((((l % DAY_MS) + DAY_MS) % DAY_MS) / 60_000.0).floor()
}

/// Local day index of the week's first day (0=Sun, 1=Mon).
pub fn week_key(ms: f64, tz_offset_min: f64, week_start: f64) -> f64 {
    let d = local_day_index(ms, tz_offset_min);
    let dow = (((d + 4.0) % 7.0) + 7.0) % 7.0;
    d - ((dow - week_start + 7.0) % 7.0)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn weeks_are_monday_sunday() {
        let sun = 1_794_139_200_000.0; // 2026-11-08T12:00Z
        let mon = sun + DAY_MS;
        let tue = mon + DAY_MS;
        assert_eq!(week_key(mon, 0.0, 1.0), week_key(tue, 0.0, 1.0));
        assert_eq!(week_key(mon, 0.0, 1.0) - week_key(sun, 0.0, 1.0), 7.0);
    }
}
