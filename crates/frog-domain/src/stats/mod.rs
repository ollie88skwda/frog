//! Port of packages/core/src/stats (Progress aggregates, monthly report, year in review).
pub mod aggregate;
pub mod monthly_report;
pub mod year_review;

/// Days since 1970-01-01 of civil date (y, m 1-12, d).
pub(crate) fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y.rem_euclid(400);
    let mp = (m + 9) % 12;
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

/// JS `new Date(year, month0, 1).getTime()` for any (possibly out-of-range) 0-based month.
pub(crate) fn month_start(year: i64, month0: i64, tz: &crate::tz::Tz) -> i64 {
    let y = year + month0.div_euclid(12);
    let m = month0.rem_euclid(12);
    tz.start_of_day(days_from_civil(y, m + 1, 1))
}
