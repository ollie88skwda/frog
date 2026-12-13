//! Port of domain/progression.ts (MAD outlier rejection + robust linear trend).
use crate::domain::stall::NOISE_BAND;
use crate::jsmath;
use serde::{Deserialize, Serialize};
use std::cmp::Ordering;

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct SessionTop {
    pub day: f64,
    pub e1rm: f64,
}

fn sum(xs: &[f64]) -> f64 {
    xs.iter().fold(0.0, |a, b| a + b)
}

fn mean(xs: &[f64]) -> f64 {
    sum(xs) / xs.len() as f64
}

/// Local TS `median` (no empty guard: empty -> NaN like `s[-1]` undefined math).
fn median(xs: &[f64]) -> f64 {
    let mut s = xs.to_vec();
    s.sort_by(|a, b| (a - b).partial_cmp(&0.0).unwrap_or(Ordering::Equal));
    let m = s.len() / 2;
    if s.len() % 2 == 1 {
        s.get(m).copied().unwrap_or(f64::NAN)
    } else {
        match (m.checked_sub(1).and_then(|k| s.get(k)), s.get(m)) {
            (Some(a), Some(b)) => (a + b) / 2.0,
            _ => f64::NAN,
        }
    }
}

pub const DEFAULT_MAD_THRESHOLD: f64 = 5.0;

pub fn is_outlier(values: &[f64], value: f64, mad_threshold: f64) -> bool {
    if values.len() < 5 {
        return false;
    }
    let med = median(values);
    let devs: Vec<f64> = values.iter().map(|v| (v - med).abs()).collect();
    let m = median(&devs);
    let mad = if m == 0.0 || m.is_nan() { 1.0 } else { m };
    (value - med).abs() / (1.4826 * mad) > mad_threshold
}

fn linreg_slope(xs: &[f64], ys: &[f64]) -> f64 {
    let n = xs.len();
    let mx = mean(xs);
    let my = mean(ys);
    let (mut sxx, mut sxy) = (0.0f64, 0.0f64);
    for i in 0..n {
        let (x, y) = (xs[i], ys.get(i).copied().unwrap_or(f64::NAN));
        sxx += (x - mx) * (x - mx);
        sxy += (x - mx) * (y - my);
    }
    if sxx == 0.0 { 0.0 } else { sxy / sxx }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum RobustVerdict {
    Insufficient,
    Progressing,
    Plateau,
    Regressing,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RobustTrend {
    pub verdict: RobustVerdict,
    pub pct_change: f64,
    pub per_month: f64,
    pub n: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub span_days: Option<f64>,
}

/// Default band is `NOISE_BAND * 100`.
pub fn robust_trend_default(points: &[SessionTop]) -> RobustTrend {
    robust_trend(points, NOISE_BAND * 100.0)
}

pub fn robust_trend(points: &[SessionTop], band_pct: f64) -> RobustTrend {
    let n0 = points.len();
    if n0 < 2 {
        return RobustTrend { verdict: RobustVerdict::Insufficient, pct_change: 0.0, per_month: 0.0, n: n0 as i64, span_days: None };
    }
    let e1: Vec<f64> = points.iter().map(|p| p.e1rm).collect();
    let kept: Vec<SessionTop> = points.iter().filter(|p| !is_outlier(&e1, p.e1rm, DEFAULT_MAD_THRESHOLD)).copied().collect();
    let pts: &[SessionTop] = if kept.len() >= 5 { &kept } else { points };
    let xs: Vec<f64> = pts.iter().map(|p| p.day).collect();
    let ys: Vec<f64> = pts.iter().map(|p| p.e1rm).collect();
    let slope = linreg_slope(&xs, &ys);
    let mx = mean(&xs);
    let my = mean(&ys);
    let span = xs.last().copied().unwrap_or(f64::NAN) - xs.first().copied().unwrap_or(f64::NAN);
    let fitted_start = my + slope * (xs.first().copied().unwrap_or(f64::NAN) - mx);
    // JS truthiness: 0 and NaN are falsy
    let pct_change = if fitted_start != 0.0 && !fitted_start.is_nan() { ((slope * span) / fitted_start) * 100.0 } else { 0.0 };
    let per_month = slope * 30.0;
    let verdict = if pct_change >= band_pct && slope > 0.0 {
        RobustVerdict::Progressing
    } else if pct_change <= -band_pct {
        RobustVerdict::Regressing
    } else {
        RobustVerdict::Plateau
    };
    let r = jsmath::round(span);
    // Math.max(1, NaN) = NaN
    let span_days = if r.is_nan() { f64::NAN } else if r > 1.0 { r } else { 1.0 };
    RobustTrend { verdict, pct_change, per_month, n: pts.len() as i64, span_days: Some(span_days) }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn pt(d: f64, e: f64) -> SessionTop { SessionTop { day: d, e1rm: e } }
    fn series(f: impl Fn(usize) -> f64) -> Vec<SessionTop> {
        [0.0, 7.0, 14.0, 21.0, 28.0, 35.0].iter().enumerate().map(|(i, d)| pt(*d, f(i))).collect()
    }
    #[test]
    fn ported_ts_cases() {
        assert_eq!(robust_trend_default(&[pt(0.0, 100.0)]).verdict, RobustVerdict::Insufficient);
        let r = robust_trend_default(&[pt(0.0, 100.0), pt(7.0, 110.0)]);
        assert_eq!((r.verdict, r.n), (RobustVerdict::Progressing, 2));
        assert_eq!(robust_trend_default(&series(|i| 100.0 + i as f64 * 5.0)).verdict, RobustVerdict::Progressing);
        assert_eq!(robust_trend_default(&series(|i| 200.0 - i as f64 * 8.0)).verdict, RobustVerdict::Regressing);
        let spike = [pt(0.0, 100.0), pt(7.0, 104.0), pt(14.0, 1000.0), pt(21.0, 108.0), pt(28.0, 112.0), pt(35.0, 116.0)];
        assert_eq!(robust_trend_default(&spike).verdict, RobustVerdict::Progressing);
        assert_eq!(robust_trend_default(&series(|i| 100.0 + i as f64 * 1.2)).verdict, RobustVerdict::Plateau);
        assert!(is_outlier(&[20.0, 21.0, 19.0, 22.0, 20.0, 158.0], 158.0, 5.0));
        assert!(!is_outlier(&[20.0, 21.0, 19.0, 22.0, 20.0], 21.0, 5.0));
    }
}
