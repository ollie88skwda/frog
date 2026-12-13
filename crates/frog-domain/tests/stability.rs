mod common;
use serde_json::Value;
fn ser<T: serde::Serialize>(t: T) -> Value { serde_json::to_value(t).unwrap() }
fn n(v: &Value) -> f64 { v.as_f64().unwrap_or(f64::NAN) }
fn on(v: &Value) -> Option<f64> { v.as_f64() }
fn de<T: serde::de::DeserializeOwned>(v: &Value) -> T { serde_json::from_value(v.clone()).unwrap() }
fn os(v: &Value) -> Option<&str> { v.as_str() }

use frog_domain::domain::stability::*;
#[test]
fn parity() {
    let fx = common::load("stability");
    common::check(&fx, "stabilityRank", |i| ser(stability_rank(os(i))));
    common::check(&fx, "compareByStability", |i| { let (a, b): (StabilityItem, StabilityItem) = (de(&i[0]), de(&i[1])); ser(compare_by_stability(&a, &b)) });
}
