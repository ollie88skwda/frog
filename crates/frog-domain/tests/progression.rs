mod common;
use frog_domain::domain::progression::*;
use serde_json::Value;
fn ser<T: serde::Serialize>(t: T) -> Value { serde_json::to_value(t).unwrap() }

#[test]
fn parity() {
    let fx = common::load("progression");
    common::check(&fx, "isOutlier", |i| {
        let vals: Vec<f64> = serde_json::from_value(i[0].clone()).unwrap();
        ser(is_outlier(&vals, i[1].as_f64().unwrap(), i[2].as_f64().unwrap_or(DEFAULT_MAD_THRESHOLD)))
    });
    common::check(&fx, "robustTrend", |i| {
        let p: Vec<SessionTop> = serde_json::from_value(i[0].clone()).unwrap();
        ser(match i[1].as_f64() { Some(b) => robust_trend(&p, b), None => robust_trend_default(&p) })
    });
}
