mod common;
use serde_json::Value;
fn ser<T: serde::Serialize>(t: T) -> Value { serde_json::to_value(t).unwrap() }
fn n(v: &Value) -> f64 { v.as_f64().unwrap_or(f64::NAN) }
fn on(v: &Value) -> Option<f64> { v.as_f64() }
fn de<T: serde::de::DeserializeOwned>(v: &Value) -> T { serde_json::from_value(v.clone()).unwrap() }
fn os(v: &Value) -> Option<&str> { v.as_str() }

use frog_domain::domain::plates::*;
#[test]
fn parity() {
    let fx = common::load("plates");
    common::check(&fx, "platesFor", |i| { let p: Vec<f64> = de(&i[2]); ser(plates_for(n(&i[0]), n(&i[1]), &p)) });
}
