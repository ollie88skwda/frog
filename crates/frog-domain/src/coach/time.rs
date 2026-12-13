//! Port of coach/time.ts, generalised from a fixed offset to `Tz` (fixed offset or IANA zone, DST-correct).
use super::constants::DAY_MS;
use crate::tz::Tz;

/// Local calendar day index (days since 1970-01-01 in the user's zone).
pub fn local_day_index(ms: f64, tz: &Tz) -> f64 {
    if !ms.is_finite() {
        return f64::NAN;
    }
    tz.local_day(ms.floor() as i64) as f64
}

/// Minutes after local midnight.
pub fn local_minute_of_day(ms: f64, tz: &Tz) -> f64 {
    if !ms.is_finite() {
        return f64::NAN;
    }
    tz.minute_of_day(ms.floor() as i64) as f64
}

/// Local day index of the week's first day (0=Sun, 1=Mon).
pub fn week_key(ms: f64, tz: &Tz, week_start: f64) -> f64 {
    let d = local_day_index(ms, tz);
    let dow = (((d + 4.0) % 7.0) + 7.0) % 7.0;
    d - ((dow - week_start + 7.0) % 7.0)
}

/// UTC ms of local midnight of local day index `day`.
pub fn local_day_start(day: f64, tz: &Tz) -> f64 {
    if !day.is_finite() {
        return f64::NAN;
    }
    tz.start_of_day(day as i64) as f64
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn weeks_are_monday_sunday() {
        let tz = Tz::utc();
        let sun = 1_794_139_200_000.0; // 2026-11-08T12:00Z
        let mon = sun + DAY_MS;
        let tue = mon + DAY_MS;
        assert_eq!(week_key(mon, &tz, 1.0), week_key(tue, &tz, 1.0));
        assert_eq!(week_key(mon, &tz, 1.0) - week_key(sun, &tz, 1.0), 7.0);
    }
}
