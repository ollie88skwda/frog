//! Port of coach/e1rm.ts (coach's own Brzycki on reps + RIR, median, round05).
use super::constants::MAX_E1RM_TOTAL_REPS;
use crate::jsmath;

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Brzycki {
    pub value: f64,
    pub flagged: bool,
}

pub fn brzycki(load_kg: f64, reps: f64, rir: f64) -> Option<Brzycki> {
    let total = reps + f64::max(0.0, rir);
    if !(load_kg > 0.0) || !(reps > 0.0) || total >= 37.0 {
        return None;
    }
    Some(Brzycki { value: (load_kg * 36.0) / (37.0 - total), flagged: total > MAX_E1RM_TOTAL_REPS })
}

pub fn round05(x: f64) -> f64 {
    jsmath::round(x * 2.0) / 2.0
}

/// TS median; empty input -> NaN (JS reads `s[-1] + s[0]`).
pub fn median(xs: &[f64]) -> f64 {
    let mut s: Vec<f64> = xs.to_vec();
    s.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    let m = s.len() >> 1;
    if s.is_empty() {
        return f64::NAN;
    }
    if s.len() % 2 == 1 {
        s.get(m).copied().unwrap_or(f64::NAN)
    } else {
        (s.get(m - 1).copied().unwrap_or(f64::NAN) + s.get(m).copied().unwrap_or(f64::NAN)) / 2.0
    }
}

pub fn declined_more_than(prev: f64, cur: f64, frac: f64) -> bool {
    prev - cur > frac * prev + 1e-9
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn ported_ts_cases() {
        let b = brzycki(100.0, 8.0, 2.0).unwrap();
        assert!((b.value - 133.33).abs() < 0.005 && !b.flagged);
        assert!(brzycki(80.0, 10.0, 2.0).unwrap().flagged);
        assert!(!brzycki(100.0, 6.0, 2.0).unwrap().flagged);
        assert!(!declined_more_than(120.0, 117.0, 0.025));
        assert!(declined_more_than(120.0, 116.9, 0.025));
        assert!(declined_more_than(124.14, 120.0, 0.025));
        assert!(median(&[]).is_nan());
        assert_eq!(median(&[3.0, 1.0, 2.0, 10.0]), 2.5);
    }
}
