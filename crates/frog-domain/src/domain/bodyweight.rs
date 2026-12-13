//! Port of domain/bodyweight.ts (7-day body-weight averages, C17).
use crate::jsmath;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct BwEntry {
    pub at: f64,
    pub kg: f64,
}

pub const BW_AVG_DAYS: f64 = 7.0;
pub const BW_AVG_MIN_ENTRIES: usize = 4;
const DAY_MS: f64 = 86_400_000.0;

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct BwAverage {
    pub kg: Option<f64>,
    pub n: usize,
}

/// Mean of entries in the half-open window (asOf - 7d, asOf]. None kg under 4.
pub fn bodyweight_average_7d(entries: &[BwEntry], as_of: f64) -> BwAverage {
    let from = as_of - BW_AVG_DAYS * DAY_MS;
    let mut n = 0usize;
    let mut sum = 0.0;
    for e in entries.iter().filter(|e| e.at > from && e.at <= as_of) {
        n += 1;
        sum += e.kg;
    }
    if n < BW_AVG_MIN_ENTRIES {
        return BwAverage { kg: None, n };
    }
    BwAverage { kg: Some(sum / n as f64), n }
}

pub fn weekly_bodyweight_rate_pct(entries: &[BwEntry], as_of: f64) -> Option<f64> {
    let cur = bodyweight_average_7d(entries, as_of).kg;
    let prev = bodyweight_average_7d(entries, as_of - BW_AVG_DAYS * DAY_MS).kg;
    match (cur, prev) {
        (Some(c), Some(p)) if p != 0.0 => Some(((c - p) / p) * 100.0),
        _ => None,
    }
}

/// Display rounding for body weight: 0.1 kg.
pub fn round_bodyweight_display(kg: f64) -> f64 {
    jsmath::round(kg * 10.0) / 10.0
}

#[cfg(test)]
mod tests {
    use super::*;
    const DAY: f64 = 86_400_000.0;
    const NOW: f64 = 1_794_484_800_000.0; // 2026-11-12T12:00Z
    fn e(days_ago: f64, kg: f64) -> BwEntry { BwEntry { at: NOW - days_ago * DAY, kg } }
    fn week(start: f64, kg: f64) -> Vec<BwEntry> { (0..4).map(|i| e(start + i as f64, kg)).collect() }
    #[test]
    fn ported_ts_cases() {
        let r = bodyweight_average_7d(&[e(0.0, 80.0), e(1.0, 80.4), e(3.0, 79.6), e(5.0, 80.0)], NOW);
        assert!((r.kg.unwrap() - 80.0).abs() < 1e-6 && r.n == 4);
        assert!(bodyweight_average_7d(&[e(0.0, 80.0), e(1.0, 80.0), e(2.0, 80.0)], NOW).kg.is_none());
        let r = bodyweight_average_7d(&[e(7.0, 100.0), e(0.0, 80.0), e(1.0, 80.0), e(2.0, 80.0), e(3.0, 80.0)], NOW);
        assert_eq!((r.n, r.kg), (4, Some(80.0)));
        let both: Vec<BwEntry> = week(0.0, 79.2).into_iter().chain(week(7.5, 80.0)).collect();
        assert!((weekly_bodyweight_rate_pct(&both, NOW).unwrap() + 1.0).abs() < 1e-6);
        assert!(weekly_bodyweight_rate_pct(&week(0.0, 80.0), NOW).is_none());
        let short: Vec<BwEntry> = week(0.0, 79.0).into_iter().chain(week(7.5, 80.0).into_iter().take(3)).collect();
        assert!(weekly_bodyweight_rate_pct(&short, NOW).is_none());
        assert_eq!(round_bodyweight_display(80.04), 80.0);
    }
}
