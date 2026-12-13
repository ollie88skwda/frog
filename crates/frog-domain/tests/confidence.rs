mod common;
use frog_domain::domain::confidence::*;
use frog_domain::domain::stall::{ComparableSession, LiftState};
use serde_json::Value;
fn ser<T: serde::Serialize>(t: T) -> Value { serde_json::to_value(t).unwrap() }
fn n(v: &Value) -> f64 { v.as_f64().unwrap_or(f64::NAN) }
fn ses(v: &Value) -> Vec<ComparableSession> { serde_json::from_value(v.clone()).unwrap() }
fn pts(v: &Value) -> Vec<TrendPoint> { serde_json::from_value(v.clone()).unwrap() }
fn claim(v: &Value) -> ClaimDirection { serde_json::from_value(v.clone()).unwrap() }
fn state(v: &Value) -> LiftState { serde_json::from_value(v.clone()).unwrap() }

#[test]
fn parity() {
    let fx = common::load("confidence");
    common::check(&fx, "normalCdf", |i| ser(normal_cdf(n(i))));
    common::check(&fx, "tCdf", |i| ser(t_cdf(n(&i[0]), n(&i[1]))));
    common::check(&fx, "confidenceLevel", |i| ser(confidence_level(n(i))));
    common::check(&fx, "trendConfidence", |i| ser(trend_confidence(&pts(&i[0]), claim(&i[1]))));
    common::check(&fx, "sessionsTrendConfidence", |i| ser(sessions_trend_confidence(&ses(&i[0]), claim(&i[1]))));
    common::check(&fx, "dropConfidence", |i| ser(drop_confidence(&ses(i))));
    common::check(&fx, "cohensDSe", |i| ser(cohens_d_se(n(&i[0]), n(&i[1]), n(&i[2]))));
    common::check(&fx, "conditionConfidence", |i| {
        let o: ConditionConfidenceOpts = serde_json::from_value(i.clone()).unwrap();
        ser(condition_confidence(&o))
    });
    common::check(&fx, "volumeConfidence", |i| {
        let w: Vec<f64> = serde_json::from_value(i[0].clone()).unwrap();
        let b: [f64; 2] = if i[1].is_null() { DEFAULT_VOLUME_BAND } else { serde_json::from_value(i[1].clone()).unwrap() };
        ser(volume_confidence(&w, b))
    });
    common::check(&fx, "averageConfidence", |i| {
        let s: Vec<Value> = serde_json::from_value(i.clone()).unwrap();
        let scores: Vec<ConfidenceScore> = s.iter().map(|v| ConfidenceScore {
            kind: ConfidenceKind::Trend, pct: n(&v["pct"]), level: ConfidenceLevel::Low, n: 0,
            formula: String::new(), basis: String::new(), raise: String::new(),
        }).collect();
        ser(average_confidence(&scores))
    });
    common::check(&fx, "liftClaim", |i| ser(lift_claim(&ses(&i[0]), state(&i[1]))));
    common::check(&fx, "liftConfidence", |i| ser(lift_confidence(&ses(&i[0]), state(&i[1]))));
}
