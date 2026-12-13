mod common;
use serde_json::Value;
fn ser<T: serde::Serialize>(t: T) -> Value { serde_json::to_value(t).unwrap() }
fn n(v: &Value) -> f64 { v.as_f64().unwrap_or(f64::NAN) }
fn on(v: &Value) -> Option<f64> { v.as_f64() }
fn de<T: serde::de::DeserializeOwned>(v: &Value) -> T { serde_json::from_value(v.clone()).unwrap() }
fn os(v: &Value) -> Option<&str> { v.as_str() }

use frog_domain::domain::numeric::*;
#[test]
fn parity() {
    let fx = common::load("numeric");
    common::check(&fx, "sanitizeNumeric", |i| {
        let o: Option<NumericOpts> = de(&i[1]);
        ser(sanitize_numeric(i[0].as_str().unwrap_or(""), &o.unwrap_or_default()))
    });
    common::check(&fx, "numericInputMode", |i| ser(numeric_input_mode(i.as_bool().unwrap_or(false))));
}
