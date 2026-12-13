mod common;
use serde_json::Value;
fn ser<T: serde::Serialize>(t: T) -> Value { serde_json::to_value(t).unwrap() }
fn n(v: &Value) -> f64 { v.as_f64().unwrap_or(f64::NAN) }
fn on(v: &Value) -> Option<f64> { v.as_f64() }
fn de<T: serde::de::DeserializeOwned>(v: &Value) -> T { serde_json::from_value(v.clone()).unwrap() }
fn os(v: &Value) -> Option<&str> { v.as_str() }

use frog_domain::domain::previous::*;
use frog_domain::jsmath::num_to_string;
#[test]
fn parity() {
    let fx = common::load("previous");
    let fmt = |kg: f64| num_to_string(kg);
    common::check(&fx, "previousCells", |i| {
        let p: Vec<GhostSet> = de(&i[0]);
        let t: Vec<Value> = de(&i[1]);
        let m = i[2].as_f64().unwrap_or(0.0) as usize;
        ser(previous_cells(&p, &t, m))
    });
    common::check(&fx, "formatPrevious", |i| { let g: GhostSet = de(i); ser(format_previous(&g, &fmt)) });
    common::check(&fx, "formatPreviousSides", |i| { let g: GhostSet = de(i); ser(format_previous_sides(&g, &fmt)) });
}
