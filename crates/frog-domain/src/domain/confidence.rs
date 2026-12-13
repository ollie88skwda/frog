//! Port of domain/confidence.ts (confidence percentages for verdicts).
use crate::domain::progression::{is_outlier, robust_trend_default, RobustVerdict, SessionTop, DEFAULT_MAD_THRESHOLD};
use crate::domain::stall::{ComparableSession, LiftState, NOISE_BAND};
use crate::jsmath;
use serde::{Deserialize, Serialize};

const DAY_MS: f64 = 86_400_000.0;

pub const PRIOR_SESSION_SD: f64 = 0.04;
pub const PRIOR_DF: f64 = 3.0;
pub const FEW_POINTS_CAP: f64 = 0.75;
pub const CONFIDENCE_MAX: f64 = 0.99;
pub const CONFIDENCE_MIN: f64 = 0.01;
pub const RAISE_TARGET: f64 = 0.8;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ConfidenceKind {
    Trend,
    Drop,
    Condition,
    Volume,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ConfidenceLevel {
    Low,
    Medium,
    High,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfidenceScore {
    pub kind: ConfidenceKind,
    /// Whole percent, 1..99 (f64 so a NaN input stays NaN like TS).
    pub pct: f64,
    pub level: ConfidenceLevel,
    pub n: i64,
    pub formula: String,
    pub basis: String,
    pub raise: String,
}

pub fn confidence_level(pct: f64) -> ConfidenceLevel {
    if pct < 50.0 {
        ConfidenceLevel::Low
    } else if pct < 80.0 {
        ConfidenceLevel::Medium
    } else {
        ConfidenceLevel::High
    }
}

pub fn confidence_word(l: ConfidenceLevel) -> &'static str {
    match l {
        ConfidenceLevel::Low => "tentative",
        ConfidenceLevel::Medium => "likely",
        ConfidenceLevel::High => "firm",
    }
}

// JS Math.min / Math.max (NaN-propagating).
fn jmin(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() {
        f64::NAN
    } else if b < a {
        b
    } else {
        a
    }
}
fn jmax(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() {
        f64::NAN
    } else if b > a {
        b
    } else {
        a
    }
}

/// JS `toFixed` incl. sign handling and non-finite values.
fn tofixed(x: f64, d: usize) -> String {
    if x.is_nan() {
        return "NaN".into();
    }
    if x.is_infinite() {
        return if x > 0.0 { "Infinity".into() } else { "-Infinity".into() };
    }
    if x < 0.0 {
        let s = jsmath::to_fixed(-x, d);
        // JS: (-0.001).toFixed(1) === "-0.0"; (-0).toFixed(1) === "0.0"
        format!("-{s}")
    } else {
        jsmath::to_fixed(x, d)
    }
}

pub fn normal_cdf(z: f64) -> f64 {
    let x = z.abs() / std::f64::consts::SQRT_2;
    let t = 1.0 / (1.0 + 0.3275911 * x);
    let poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
    let erf = 1.0 - poly * (-x * x).exp();
    if z >= 0.0 {
        0.5 * (1.0 + erf)
    } else {
        0.5 * (1.0 - erf)
    }
}

pub fn t_cdf(t: f64, nu: f64) -> f64 {
    let z = (t * (1.0 - 1.0 / (4.0 * nu))) / (1.0 + (t * t) / (2.0 * nu)).sqrt();
    normal_cdf(z)
}

fn clamp_pct(p: f64) -> f64 {
    jsmath::round(jmin(CONFIDENCE_MAX, jmax(CONFIDENCE_MIN, p)) * 100.0)
}

fn mean(xs: &[f64]) -> f64 {
    xs.iter().fold(0.0, |a, b| a + b) / xs.len() as f64
}

fn blended_sd(sample_sd: f64, df: f64) -> (f64, f64) {
    let v = (PRIOR_DF * (PRIOR_SESSION_SD * PRIOR_SESSION_SD) + df * (sample_sd * sample_sd)) / (PRIOR_DF + df);
    (v.sqrt(), PRIOR_DF + df)
}

fn pct1(x: f64) -> String {
    format!("{}%", tofixed(x * 100.0, 1))
}
fn signed1(x: f64) -> String {
    format!("{}{}%", if x >= 0.0 { "+" } else { "-" }, tofixed(x.abs() * 100.0, 1))
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ClaimDirection {
    Up,
    Down,
    Flat,
}

pub const TREND_FORMULA: &str = "Fit a straight line through your session top-set e1RMs. The change over your logged span has a standard error of noise × span ÷ √(spread of session dates), where noise blends your own scatter around the line with a 4% prior (worth 3 sessions). Confidence = the chance the true change is up (or down), or inside the ±10% normal-swing band for a flat call, using a Student-t curve. Two or three points are capped at 75%. Never 100%.";

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct TrendPoint {
    pub day: f64,
    pub e1rm: f64,
}

struct Fit {
    n: usize,
    change: f64,
    slope_per_day: f64,
    span_days: f64,
    sd: f64,
    nu: f64,
    sxx: f64,
}

fn fit_trend(points: &[TrendPoint]) -> Option<Fit> {
    if points.len() < 2 {
        return None;
    }
    let all: Vec<f64> = points.iter().map(|p| p.e1rm).collect();
    let kept: Vec<TrendPoint> = points.iter().filter(|p| !is_outlier(&all, p.e1rm, DEFAULT_MAD_THRESHOLD)).copied().collect();
    let pts: &[TrendPoint] = if kept.len() >= 5 { &kept } else { points };
    let n = pts.len();
    let my = mean(&pts.iter().map(|p| p.e1rm).collect::<Vec<_>>());
    if !(my > 0.0) {
        return None;
    }
    let xs: Vec<f64> = pts.iter().map(|p| p.day).collect();
    let ys: Vec<f64> = pts.iter().map(|p| p.e1rm / my).collect();
    let mx = mean(&xs);
    let (mut sxx, mut sxy) = (0.0f64, 0.0f64);
    for i in 0..n {
        sxx += (xs[i] - mx) * (xs[i] - mx);
        sxy += (xs[i] - mx) * (ys[i] - 1.0);
    }
    if !(sxx > 0.0) {
        return None;
    }
    let slope = sxy / sxx;
    let mut sse = 0.0f64;
    for i in 0..n {
        let e = ys[i] - (1.0 + slope * (xs[i] - mx));
        sse += e * e;
    }
    let df = f64::max(0.0, n as f64 - 2.0);
    let sample_sd = if df > 0.0 { (sse / df).sqrt() } else { PRIOR_SESSION_SD };
    let (sd, nu) = blended_sd(sample_sd, df);
    let span = xs[n - 1] - xs[0];
    Some(Fit { n, change: slope * span, slope_per_day: slope, span_days: span, sd, nu, sxx })
}

fn claim_prob(claim: ClaimDirection, change: f64, se: f64, nu: f64, band: f64) -> f64 {
    match claim {
        ClaimDirection::Up => t_cdf(change / se, nu),
        ClaimDirection::Down => t_cdf(-change / se, nu),
        ClaimDirection::Flat => t_cdf((band - change) / se, nu) - t_cdf((-band - change) / se, nu),
    }
}

fn sessions_to_target(fit: &Fit, claim: ClaimDirection) -> Option<i64> {
    let h = fit.span_days / (fit.n as f64 - 1.0);
    for m in 1..=60i64 {
        let n2 = fit.n as f64 + m as f64;
        let sxx = (h * h * n2 * (n2 * n2 - 1.0)) / 12.0;
        let span = (n2 - 1.0) * h;
        let se = (fit.sd * span) / sxx.sqrt();
        let nu = PRIOR_DF + n2 - 2.0;
        if claim_prob(claim, fit.slope_per_day * span, se, nu, NOISE_BAND) >= RAISE_TARGET {
            return Some(m);
        }
    }
    None
}

fn claim_word(c: ClaimDirection) -> &'static str {
    match c {
        ClaimDirection::Up => "going up",
        ClaimDirection::Down => "going down",
        ClaimDirection::Flat => "holding steady (inside the 10% normal swing)",
    }
}

fn plural(n: i64) -> &'static str {
    if n == 1 {
        ""
    } else {
        "s"
    }
}

pub fn trend_confidence(points: &[TrendPoint], claim: ClaimDirection) -> Option<ConfidenceScore> {
    let fit = fit_trend(points)?;
    let se = (fit.sd * fit.span_days) / fit.sxx.sqrt();
    let mut p = claim_prob(claim, fit.change, se, fit.nu, NOISE_BAND);
    if fit.n <= 3 {
        p = jmin(p, FEW_POINTS_CAP);
    }
    let pct = clamp_pct(p);
    let m = sessions_to_target(&fit, claim);
    let contradicts = match claim {
        ClaimDirection::Up => fit.change < 0.0,
        ClaimDirection::Down => fit.change > 0.0,
        ClaimDirection::Flat => fit.change.abs() > NOISE_BAND,
    };
    let target = jsmath::num_to_string(RAISE_TARGET * 100.0);
    let raise = if pct >= RAISE_TARGET * 100.0 {
        "Already firm. Keep logging so it stays current.".to_string()
    } else if contradicts {
        "Your fitted trend points the other way from this call, so more sessions like these would lower it, not raise it.".to_string()
    } else if let Some(m) = m {
        format!("Log about {m} more session{} of this lift to reach {target}% if the pattern holds. Log RIR and keep the same rep range so sessions compare.", plural(m))
    } else {
        "The change is small next to your normal session-to-session swing, so more sessions help slowly. Keep the same lift, RIR logged, steady conditions.".to_string()
    };
    Some(ConfidenceScore {
        kind: ConfidenceKind::Trend,
        pct,
        level: confidence_level(pct),
        n: fit.n as i64,
        formula: TREND_FORMULA.to_string(),
        basis: format!("{} sessions, fitted change {} ± {}; claim: {}.", fit.n, signed1(fit.change), pct1(se), claim_word(claim)),
        raise,
    })
}

pub fn sessions_trend_confidence(sessions: &[ComparableSession], claim: ClaimDirection) -> Option<ConfidenceScore> {
    let pts: Vec<TrendPoint> = sessions.iter().map(|s| TrendPoint { day: s.at / DAY_MS, e1rm: s.e1rm }).collect();
    trend_confidence(&pts, claim)
}

pub const DROP_FORMULA: &str = "Compare your latest top-set e1RM with the median of up to 6 sessions before it. Noise is the scatter of those sessions blended with the 4% prior, scaled by √(1 + 1/sessions). Confidence = the chance the dip is real rather than a bad day, using a Student-t curve. Capped at 75% for a single session.";

pub fn drop_confidence(window: &[ComparableSession]) -> Option<ConfidenceScore> {
    if window.len() < 4 {
        return None;
    }
    let idx = window.len() - 1;
    let prior: Vec<f64> = window[idx.saturating_sub(6)..idx].iter().map(|s| s.e1rm).collect();
    let mut sorted = prior.clone();
    sorted.sort_by(|a, b| (a - b).partial_cmp(&0.0).unwrap_or(std::cmp::Ordering::Equal));
    let mid = sorted.len() / 2;
    let base = if sorted.len() % 2 == 1 { *sorted.get(mid)? } else { (*sorted.get(mid.checked_sub(1)?)? + *sorted.get(mid)?) / 2.0 };
    if !(base > 0.0) {
        return None;
    }
    let rel: Vec<f64> = prior.iter().map(|x| x / base).collect();
    let m = rel.len();
    let mu = mean(&rel);
    let sample_sd = (rel.iter().fold(0.0, |a, x| a + (x - mu) * (x - mu)) / (m as f64 - 1.0)).sqrt();
    let (sd, nu) = blended_sd(sample_sd, m as f64 - 1.0);
    let drop = (base - window[idx].e1rm) / base;
    let se = sd * (1.0 + 1.0 / m as f64).sqrt();
    let p = jmin(t_cdf(drop / se, nu), FEW_POINTS_CAP);
    let pct = clamp_pct(p);
    Some(ConfidenceScore {
        kind: ConfidenceKind::Drop,
        pct,
        level: confidence_level(pct),
        n: m as i64 + 1,
        formula: DROP_FORMULA.to_string(),
        basis: format!("Latest session {} vs the median of your previous {}; normal scatter ± {}.", signed1(-drop), m, pct1(se)),
        raise: "One more session at a similar level confirms it. A rebound next time means it was a bad day.".to_string(),
    })
}

pub const CONDITION_FORMULA: &str = "Split sessions at the median of the condition and compare detrended top-set e1RM between the high and low halves. Confidence = the smallest of (a) 1 minus the Benjamini-Hochberg adjusted permutation p-value across every condition × lift tested, (b) the chance the true gap has the sign you see, from Cohen's d and its standard error, and (c) a small-sample cap of 45% + 5% per session on the smaller side (3 sessions: 60%, 6: 75%, 10: 95%). Correlation, not causation. Never 100%.";

pub fn cohens_d_se(n1: f64, n2: f64, d: f64) -> f64 {
    ((n1 + n2) / (n1 * n2) + (d * d) / (2.0 * (n1 + n2))).sqrt()
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConditionConfidenceOpts {
    pub n_high: f64,
    pub n_low: f64,
    pub effect_size: f64,
    pub q: f64,
    pub condition_name: String,
}

pub fn condition_confidence(o: &ConditionConfidenceOpts) -> ConfidenceScore {
    let (n_high, n_low, d, q) = (o.n_high, o.n_low, o.effect_size, o.q);
    let se = cohens_d_se(n_high, n_low, d);
    let nu = n_high + n_low - 2.0;
    let sign = t_cdf(d.abs() / se, nu);
    let small0 = jmin(n_high, n_low);
    let p = jmin(jmin(sign, 1.0 - jmin(1.0, q)), 0.45 + 0.05 * small0);
    let pct = clamp_pct(p);
    let small = jmin(n_high, n_low);
    let mut more: Option<i64> = None;
    let mut k = small + 1.0;
    while k <= small + 60.0 {
        if t_cdf(d.abs() / cohens_d_se(k, k, d), 2.0 * k - 2.0) >= RAISE_TARGET {
            more = Some((k - small) as i64);
            break;
        }
        k += 1.0;
    }
    let raise = if pct >= RAISE_TARGET * 100.0 {
        "Already firm. It is still a correlation, not proof of cause.".to_string()
    } else if let Some(more) = more {
        format!("Log about {more} more session{} per side with {} recorded (about {} in total) if the gap holds.", plural(more), o.condition_name, more * 2)
    } else {
        "The gap is small next to your normal scatter. Keep logging this condition on every session.".to_string()
    };
    ConfidenceScore {
        kind: ConfidenceKind::Condition,
        pct,
        level: confidence_level(pct),
        n: if small.is_finite() { small as i64 } else { 0 },
        formula: CONDITION_FORMULA.to_string(),
        basis: format!(
            "{} high / {} low {} sessions, effect size d = {} (± {}), adjusted p = {}.",
            jsmath::num_to_string(n_high),
            jsmath::num_to_string(n_low),
            o.condition_name,
            tofixed(d, 2),
            tofixed(se, 2),
            tofixed(q, 2)
        ),
        raise,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum VolumeClaim {
    #[serde(rename = "below")]
    Below,
    #[serde(rename = "in-band")]
    InBand,
    #[serde(rename = "high")]
    High,
}

pub const VOLUME_FORMULA: &str = "Take your weekly hard-set totals. The usual weekly level has a standard error of week-to-week scatter ÷ √weeks, where scatter blends yours with a 25% prior (worth 2 weeks). Confidence = the chance your true usual week sits in the band the meter shows (below 10, 10-20, above 20), using a Student-t curve. One week is capped at 60%.";

const VOLUME_PRIOR_CV: f64 = 0.25;
const VOLUME_PRIOR_DF: f64 = 2.0;

pub const DEFAULT_VOLUME_BAND: [f64; 2] = [10.0, 20.0];

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct VolumeConfidence {
    pub claim: VolumeClaim,
    pub score: ConfidenceScore,
}

pub fn volume_confidence(weekly_sets: &[f64], band: [f64; 2]) -> Option<VolumeConfidence> {
    let w = weekly_sets.len();
    if w < 1 {
        return None;
    }
    let m = mean(weekly_sets);
    if !(m > 0.0) {
        return None;
    }
    let claim = if m > band[1] {
        VolumeClaim::High
    } else if m >= band[0] {
        VolumeClaim::InBand
    } else {
        VolumeClaim::Below
    };
    let df = w as f64 - 1.0;
    let sample_sd = if df > 0.0 { (weekly_sets.iter().fold(0.0, |a, x| a + (x - m) * (x - m)) / df).sqrt() } else { 0.0 };
    let prior_sd = VOLUME_PRIOR_CV * m;
    let sd = ((VOLUME_PRIOR_DF * (prior_sd * prior_sd) + df * (sample_sd * sample_sd)) / (VOLUME_PRIOR_DF + df)).sqrt();
    let nu = VOLUME_PRIOR_DF + df;
    let se = sd / (w as f64).sqrt();
    let prob_at = |se2: f64, nu2: f64| match claim {
        VolumeClaim::High => 1.0 - t_cdf((band[1] - m) / se2, nu2),
        VolumeClaim::Below => t_cdf((band[0] - m) / se2, nu2),
        VolumeClaim::InBand => t_cdf((band[1] - m) / se2, nu2) - t_cdf((band[0] - m) / se2, nu2),
    };
    let mut p = prob_at(se, nu);
    if w == 1 {
        p = jmin(p, 0.6);
    }
    let pct = clamp_pct(p);
    let mut more: Option<i64> = None;
    for k in (w + 1)..=(w + 26) {
        if prob_at(sd / (k as f64).sqrt(), VOLUME_PRIOR_DF + k as f64 - 1.0) >= RAISE_TARGET {
            more = Some((k - w) as i64);
            break;
        }
    }
    let word = match claim {
        VolumeClaim::Below => "below the 10-set band",
        VolumeClaim::InBand => "inside the 10-20 set band",
        VolumeClaim::High => "above the 20-set band",
    };
    let target = jsmath::num_to_string(RAISE_TARGET * 100.0);
    let raise = if pct >= RAISE_TARGET * 100.0 {
        "Already firm. Keep logging to keep it current.".to_string()
    } else if let Some(more) = more {
        format!("Train about {more} more week{} like this to reach {target}%.", plural(more))
    } else {
        "Your weeks vary a lot or sit on a band edge. A steadier routine makes this clearer.".to_string()
    };
    Some(VolumeConfidence {
        claim,
        score: ConfidenceScore {
            kind: ConfidenceKind::Volume,
            pct,
            level: confidence_level(pct),
            n: w as i64,
            formula: VOLUME_FORMULA.to_string(),
            basis: format!("{} week{} logged, averaging {} hard sets a week (± {}): {}.", w, plural(w as i64), tofixed(m, 1), tofixed(se, 1), word),
            raise,
        },
    })
}

/// Mean confidence of several scores. None when empty.
pub fn average_confidence(scores: &[ConfidenceScore]) -> Option<f64> {
    if scores.is_empty() {
        return None;
    }
    Some(jsmath::round(mean(&scores.iter().map(|s| s.pct).collect::<Vec<_>>())))
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LiftClaim {
    Up,
    Down,
    Flat,
    Drop,
}

pub fn lift_claim(points: &[ComparableSession], state: LiftState) -> Option<LiftClaim> {
    match state {
        LiftState::Progressing => return Some(LiftClaim::Up),
        LiftState::Dropped => return Some(LiftClaim::Drop),
        LiftState::Holding => return Some(LiftClaim::Flat),
        _ => {}
    }
    let tops: Vec<SessionTop> = points.iter().map(|s| SessionTop { day: s.at / DAY_MS, e1rm: s.e1rm }).collect();
    match robust_trend_default(&tops).verdict {
        RobustVerdict::Insufficient => None,
        RobustVerdict::Regressing => Some(LiftClaim::Down),
        RobustVerdict::Progressing if state != LiftState::Stalled => Some(LiftClaim::Up),
        _ => Some(LiftClaim::Flat),
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct LiftConfidence {
    pub claim: LiftClaim,
    pub score: ConfidenceScore,
}

pub fn lift_confidence(window: &[ComparableSession], state: LiftState) -> Option<LiftConfidence> {
    let claim = lift_claim(window, state)?;
    let score = match claim {
        LiftClaim::Drop => drop_confidence(window),
        LiftClaim::Up => sessions_trend_confidence(window, ClaimDirection::Up),
        LiftClaim::Down => sessions_trend_confidence(window, ClaimDirection::Down),
        LiftClaim::Flat => sessions_trend_confidence(window, ClaimDirection::Flat),
    }?;
    Some(LiftConfidence { claim, score })
}

#[cfg(test)]
mod tests {
    use super::*;
    fn series(n: usize, rise: f64, noise: f64) -> Vec<TrendPoint> {
        (0..n)
            .map(|i| TrendPoint {
                day: i as f64 * 3.0,
                e1rm: (100.0 + rise * i as f64) * (1.0 + noise * if i % 2 == 0 { 1.0 } else { -1.0 }),
            })
            .collect()
    }
    fn pct(p: Option<ConfidenceScore>) -> f64 {
        p.map(|s| s.pct).unwrap_or(0.0)
    }
    fn cmp(pts: &[TrendPoint]) -> Vec<ComparableSession> {
        pts.iter()
            .enumerate()
            .map(|(i, p)| ComparableSession { session_id: format!("s{i}"), at: p.day * DAY_MS, e1rm: p.e1rm, effort_ok: None, rep_range_key: None, equipment_key: None })
            .collect()
    }
    #[test]
    fn cdfs() {
        assert!((normal_cdf(0.0) - 0.5).abs() < 1e-6);
        assert!((normal_cdf(1.96) - 0.975).abs() < 1e-3);
        assert!((normal_cdf(-1.0) - 0.1587).abs() < 1e-3);
        assert!(t_cdf(2.0, 3.0) < t_cdf(2.0, 30.0));
        assert!((t_cdf(2.0, 200.0) - normal_cdf(2.0)).abs() < 0.005);
        assert!((t_cdf(0.0, 5.0) - 0.5).abs() < 1e-6);
    }
    #[test]
    fn trend() {
        assert!(trend_confidence(&series(1, 2.0, 0.0), ClaimDirection::Up).is_none());
        let c = trend_confidence(&series(3, 3.0, 0.0), ClaimDirection::Up).unwrap();
        assert!(c.pct <= 75.0 && c.pct > 50.0);
        let p3 = pct(trend_confidence(&series(3, 1.0, 0.01), ClaimDirection::Up));
        let p7 = pct(trend_confidence(&series(7, 1.0, 0.01), ClaimDirection::Up));
        let p20 = pct(trend_confidence(&series(20, 1.0, 0.01), ClaimDirection::Up));
        assert!(p7 > p3 && p20 >= p7);
        assert_eq!(pct(trend_confidence(&series(20, 5.0, 0.0), ClaimDirection::Up)), 99.0);
        assert!(pct(trend_confidence(&series(7, 1.5, 0.005), ClaimDirection::Up)) > pct(trend_confidence(&series(7, 1.5, 0.06), ClaimDirection::Up)));
        let flat = series(12, 0.0, 0.01);
        assert!(pct(trend_confidence(&flat, ClaimDirection::Flat)) > 80.0);
        assert!(pct(trend_confidence(&flat, ClaimDirection::Up)) < 50.0);
        let t1: Vec<TrendPoint> = [97.0, 97.5, 98.5, 93.0, 93.5, 92.5, 87.0].iter().enumerate().map(|(i, w)| TrendPoint { day: i as f64 * 3.0, e1rm: w * 1.2 }).collect();
        let s = trend_confidence(&t1, ClaimDirection::Up).unwrap();
        assert_eq!(s.level, ConfidenceLevel::Low);
        assert_eq!(s.raise, "Your fitted trend points the other way from this call, so more sessions like these would lower it, not raise it.");
    }
    #[test]
    fn lift() {
        assert!(lift_confidence(&cmp(&series(1, 1.0, 0.0)), LiftState::Insufficient).is_none());
        let r = lift_confidence(&cmp(&series(2, 15.0, 0.0)), LiftState::Insufficient).unwrap();
        assert_eq!(r.claim, LiftClaim::Up);
        assert!(r.score.pct <= 75.0);
        assert_eq!(lift_confidence(&cmp(&series(8, 0.0, 0.01)), LiftState::Stalled).unwrap().claim, LiftClaim::Flat);
        let dec: Vec<TrendPoint> = [100.0, 99.0, 97.0, 95.0, 93.0, 91.0, 89.0, 87.0].iter().enumerate().map(|(i, e)| TrendPoint { day: i as f64 * 3.0, e1rm: *e }).collect();
        let r = lift_confidence(&cmp(&dec), LiftState::Stalled).unwrap();
        assert_eq!(r.claim, LiftClaim::Down);
        assert!(r.score.pct >= 50.0);
        let mut w = series(4, 0.0, 0.01);
        w.push(TrendPoint { day: 12.0, e1rm: 80.0 });
        let w = cmp(&w);
        let r = lift_confidence(&w, LiftState::Dropped).unwrap();
        assert_eq!(r.claim, LiftClaim::Drop);
        assert_eq!(Some(r.score), drop_confidence(&w));
    }
    #[test]
    fn drop_and_condition() {
        assert!(drop_confidence(&cmp(&series(3, 0.0, 0.0))).is_none());
        let base = |latest: f64, noise: f64| {
            let mut s = series(6, 0.0, noise);
            s.push(TrendPoint { day: 18.0, e1rm: latest });
            cmp(&s)
        };
        assert!(pct(drop_confidence(&base(98.5, 0.002))) > pct(drop_confidence(&base(98.5, 0.07))));
        assert!(pct(drop_confidence(&base(100.0, 0.02))) <= 50.0);
        let f = |n: f64| condition_confidence(&ConditionConfidenceOpts { n_high: n, n_low: n, effect_size: 0.9, q: 0.001, condition_name: "Sleep".into() }).pct;
        assert!(f(10.0) > f(3.0));
    }
}
