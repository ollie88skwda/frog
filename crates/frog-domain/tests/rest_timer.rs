mod common;
use serde_json::Value;
fn ser<T: serde::Serialize>(t: T) -> Value { serde_json::to_value(t).unwrap() }
fn n(v: &Value) -> f64 { v.as_f64().unwrap_or(f64::NAN) }
fn on(v: &Value) -> Option<f64> { v.as_f64() }
fn de<T: serde::de::DeserializeOwned>(v: &Value) -> T { serde_json::from_value(v.clone()).unwrap() }
fn os(v: &Value) -> Option<&str> { v.as_str() }

use frog_domain::domain::rest_timer::*;
#[test]
fn parity() {
    let fx = common::load("rest_timer");
    common::check(&fx, "startRest", |i| ser(start_rest(n(i))));
    common::check(&fx, "shouldStartRest", |i| ser(should_start_rest(os(&i[0]), os(&i[1]), de(&i[2]))));
}
