mod common;
use serde_json::Value;
fn ser<T: serde::Serialize>(t: T) -> Value { serde_json::to_value(t).unwrap() }
fn n(v: &Value) -> f64 { v.as_f64().unwrap_or(f64::NAN) }
fn on(v: &Value) -> Option<f64> { v.as_f64() }
fn de<T: serde::de::DeserializeOwned>(v: &Value) -> T { serde_json::from_value(v.clone()).unwrap() }
fn os(v: &Value) -> Option<&str> { v.as_str() }

use frog_domain::domain::bodyweight::*;
#[test]
fn parity() {
    let fx = common::load("bodyweight");
    common::check(&fx, "bodyweightAverage7d", |i| { let e: Vec<BwEntry> = de(&i[0]); ser(bodyweight_average_7d(&e, n(&i[1]))) });
    common::check(&fx, "weeklyBodyweightRatePct", |i| { let e: Vec<BwEntry> = de(&i[0]); ser(weekly_bodyweight_rate_pct(&e, n(&i[1]))) });
    common::check(&fx, "roundBodyweightDisplay", |i| ser(round_bodyweight_display(n(i))));
}
