//! Port of findings/stats.ts (deterministic stats: Cohen's d, permutation p, detrend, BH).
use serde::{Deserialize, Serialize};
use std::cmp::Ordering;

pub fn mean(xs: &[f64]) -> f64 {
    xs.iter().fold(0.0, |a, b| a + b) / xs.len() as f64
}

fn variance(xs: &[f64]) -> f64 {
    let m = mean(xs);
    xs.iter().fold(0.0, |a, b| a + (b - m) * (b - m)) / (xs.len() as f64 - 1.0)
}

/// Cohen's d with pooled SD (a - b). None when n < 2 or the pooled SD is 0.
pub fn cohens_d(a: &[f64], b: &[f64]) -> Option<f64> {
    if a.len() < 2 || b.len() < 2 {
        return None;
    }
    let (la, lb) = (a.len() as f64, b.len() as f64);
    let pooled = (((la - 1.0) * variance(a) + (lb - 1.0) * variance(b)) / (la + lb - 2.0)).sqrt();
    if !(pooled > 0.0) {
        return None;
    }
    Some((mean(a) - mean(b)) / pooled)
}

/// mulberry32 (matches JS Math.imul / >>> semantics via u32 wrapping math).
fn prng(seed: u32) -> impl FnMut() -> f64 {
    let mut t = seed;
    move || {
        t = t.wrapping_add(0x6d2b79f5);
        let mut x = t;
        x = (x ^ (x >> 15)).wrapping_mul(x | 1);
        x ^= x.wrapping_add((x ^ (x >> 7)).wrapping_mul(x | 61));
        (x ^ (x >> 14)) as f64 / 4294967296.0
    }
}

pub const DEFAULT_PERMUTATION_ITERS: usize = 2000;
pub const DEFAULT_PERMUTATION_SEED: u32 = 1;

/// Two-sided permutation p-value for a difference of means ((hits+1)/(iters+1)).
pub fn permutation_p(a: &[f64], b: &[f64], iters: usize, seed: u32) -> f64 {
    let obs = (mean(a) - mean(b)).abs();
    let mut all: Vec<f64> = a.iter().chain(b.iter()).copied().collect();
    let total = all.iter().fold(0.0, |x, y| x + y);
    let na = a.len();
    let (naf, nbf) = (a.len() as f64, b.len() as f64);
    let mut rand = prng(seed);
    let mut hits = 0u64;
    for _ in 0..iters {
        for i in (1..all.len()).rev() {
            let j = (rand() * (i as f64 + 1.0)).floor() as usize;
            all.swap(i, j.min(i));
        }
        let mut sa = 0.0f64;
        for v in all.iter().take(na) {
            sa += v;
        }
        let d = (sa / naf - (total - sa) / nbf).abs();
        if d >= obs - 1e-12 {
            hits += 1;
        }
    }
    (hits as f64 + 1.0) / (iters as f64 + 1.0)
}

thread_local! {
    static PERM_MEMO: std::cell::RefCell<std::collections::HashMap<(Vec<u64>, Vec<u64>), f64>> = Default::default();
}

/// Default-parameter permutation p, memoised on the exact bit patterns of both groups (the function is pure and
/// deterministic: fixed seed). A re-run of the condition findings after a write only recomputes the (metric, exercise)
/// pairs whose residuals actually changed, instead of 2000 shuffles for every pair.
pub fn permutation_p_default(a: &[f64], b: &[f64]) -> f64 {
    let key = (a.iter().map(|x| x.to_bits()).collect::<Vec<_>>(), b.iter().map(|x| x.to_bits()).collect::<Vec<_>>());
    if let Some(p) = PERM_MEMO.with(|m| m.borrow().get(&key).copied()) {
        return p;
    }
    let p = permutation_p(a, b, DEFAULT_PERMUTATION_ITERS, DEFAULT_PERMUTATION_SEED);
    PERM_MEMO.with(|m| {
        let mut m = m.borrow_mut();
        if m.len() >= 8192 {
            m.clear();
        }
        m.insert(key, p);
    });
    p
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct DetrendInput {
    pub day: f64,
    pub value: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct DetrendOut {
    pub day: f64,
    pub resid: f64,
}

/// Subtract the OLS line.
pub fn detrend(points: &[DetrendInput]) -> Vec<DetrendOut> {
    if points.len() < 2 {
        return points.iter().map(|p| DetrendOut { day: p.day, resid: 0.0 }).collect();
    }
    let mx = mean(&points.iter().map(|p| p.day).collect::<Vec<_>>());
    let my = mean(&points.iter().map(|p| p.value).collect::<Vec<_>>());
    let (mut sxx, mut sxy) = (0.0f64, 0.0f64);
    for p in points {
        sxx += (p.day - mx) * (p.day - mx);
        sxy += (p.day - mx) * (p.value - my);
    }
    let slope = if sxx == 0.0 { 0.0 } else { sxy / sxx };
    points.iter().map(|p| DetrendOut { day: p.day, resid: p.value - (my + slope * (p.day - mx)) }).collect()
}

/// Benjamini-Hochberg adjusted p-values, same order as input.
pub fn bh_adjust(ps: &[f64]) -> Vec<f64> {
    let m = ps.len();
    let mut order: Vec<(f64, usize)> = ps.iter().copied().enumerate().map(|(i, p)| (p, i)).collect();
    order.sort_by(|a, b| (a.0 - b.0).partial_cmp(&0.0).unwrap_or(Ordering::Equal));
    let mut out = vec![0.0; m];
    let mut running = 1.0f64;
    for k in (0..m).rev() {
        let (p, i) = order[k];
        let v = (p * m as f64) / (k as f64 + 1.0);
        // Math.min: NaN propagates
        running = if running.is_nan() || v.is_nan() { f64::NAN } else if v < running { v } else { running };
        out[i] = running;
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn ported_ts_cases() {
        assert_eq!(cohens_d(&[10.0, 11.0, 12.0], &[10.0, 11.0, 12.0]), Some(0.0));
        assert!((cohens_d(&[1.0, 2.0, 3.0, 4.0, 5.0], &[3.0, 4.0, 5.0, 6.0, 7.0]).unwrap() + 1.265).abs() < 1e-3);
        assert!(cohens_d(&[1.0], &[1.0, 2.0]).is_none());
        assert!(cohens_d(&[2.0, 2.0], &[2.0, 2.0]).is_none());
        let six = [1.0, 2.0, 3.0, 4.0, 5.0, 6.0];
        assert!(permutation_p_default(&six, &six) > 0.9);
        assert!(permutation_p_default(&six, &[20.0, 21.0, 22.0, 23.0, 24.0, 25.0]) < 0.02);
        assert_eq!(permutation_p_default(&[1.0, 2.0, 3.0], &[4.0, 5.0, 9.0]), permutation_p_default(&[1.0, 2.0, 3.0], &[4.0, 5.0, 9.0]));
        let q = bh_adjust(&[0.01, 0.04, 0.03]);
        assert!((q[0] - 0.03).abs() < 1e-6 && (q[1] - 0.04).abs() < 1e-6 && (q[2] - 0.04).abs() < 1e-6);
        let pts: Vec<DetrendInput> = (0..5).map(|d| DetrendInput { day: d as f64, value: 100.0 + 2.0 * d as f64 }).collect();
        for p in detrend(&pts) {
            assert!(p.resid.abs() < 1e-9);
        }
    }
}
