mod common;
use serde_json::Value;
fn ser<T: serde::Serialize>(t: T) -> Value { serde_json::to_value(t).unwrap() }
fn n(v: &Value) -> f64 { v.as_f64().unwrap_or(f64::NAN) }
fn on(v: &Value) -> Option<f64> { v.as_f64() }
fn de<T: serde::de::DeserializeOwned>(v: &Value) -> T { serde_json::from_value(v.clone()).unwrap() }
fn os(v: &Value) -> Option<&str> { v.as_str() }

use frog_domain::domain::conditions::*;
#[test]
fn parity() {
    let fx = common::load("conditions");
    common::check(&fx, "isConditionTracked", |i| {
        let p: Vec<TrackPref> = de(&i[1]);
        let d: Option<Vec<String>> = de(&i[2]);
        ser(is_condition_tracked(i[0].as_str().unwrap_or(""), &p, d.as_deref()))
    });
    common::check(&fx, "DEFAULT_TRACKED_CONDITIONS", |_| ser(DEFAULT_TRACKED_CONDITIONS));
}
