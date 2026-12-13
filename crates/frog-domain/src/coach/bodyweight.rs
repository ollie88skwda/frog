//! Port of coach/bodyweight.ts (C17 display inputs).
//! `Date.parse("YYYY-MM-DDT00:00:00Z")` is reimplemented for strict `YYYY-MM-DD` (day 1-31,
//! rolling over past month end like Bun/JSC; anything else -> NaN, which fails every window test).
use super::types::{BodyweightEntry, BodyweightSummary};

const MIN_ENTRIES: usize = 4;

fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y.rem_euclid(400);
    let mp = (m + 9) % 12;
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

/// `Math.floor(Date.parse(`${iso}T00:00:00Z`) / 86_400_000)`; NaN on a non-ISO date.
pub fn day_num(iso: &str) -> f64 {
    let b = iso.as_bytes();
    let digits = |r: std::ops::Range<usize>| -> Option<i64> {
        let s = b.get(r)?;
        if s.iter().all(|c| c.is_ascii_digit()) {
            s.iter().try_fold(0i64, |a, c| Some(a * 10 + i64::from(c - b'0')))
        } else {
            None
        }
    };
    if b.len() != 10 || b.get(4) != Some(&b'-') || b.get(7) != Some(&b'-') {
        return f64::NAN;
    }
    match (digits(0..4), digits(5..7), digits(8..10)) {
        (Some(y), Some(m), Some(d)) if (1..=12).contains(&m) && (1..=31).contains(&d) => days_from_civil(y, m, d) as f64,
        _ => f64::NAN,
    }
}

pub fn seven_day_average(entries: &[BodyweightEntry], end_day: f64) -> (Option<f64>, usize) {
    let w: Vec<&BodyweightEntry> = entries
        .iter()
        .filter(|e| {
            let d = day_num(&e.measured_on);
            d > end_day - 7.0 && d <= end_day
        })
        .collect();
    if w.len() < MIN_ENTRIES {
        return (None, w.len());
    }
    let sum = w.iter().fold(0.0, |a, e| a + e.kg);
    (Some(sum / w.len() as f64), w.len())
}

pub fn bodyweight_summary(entries: Option<&[BodyweightEntry]>, as_of_day: f64) -> BodyweightSummary {
    let entries = match entries {
        Some(e) if !e.is_empty() => e,
        _ => return BodyweightSummary { avg7: None, weekly_rate_pct: None, n: 0.0 },
    };
    let cur = seven_day_average(entries, as_of_day);
    let prev = seven_day_average(entries, as_of_day - 7.0);
    let rate = match (cur.0, prev.0) {
        (Some(c), Some(p)) => Some(((c - p) / p) * 100.0),
        _ => None,
    };
    BodyweightSummary { avg7: cur.0, weekly_rate_pct: rate, n: cur.1 as f64 }
}
