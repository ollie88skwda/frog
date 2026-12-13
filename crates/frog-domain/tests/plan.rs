mod common;
use serde_json::Value;
fn ser<T: serde::Serialize>(t: T) -> Value { serde_json::to_value(t).unwrap() }
fn n(v: &Value) -> f64 { v.as_f64().unwrap_or(f64::NAN) }
fn on(v: &Value) -> Option<f64> { v.as_f64() }
fn de<T: serde::de::DeserializeOwned>(v: &Value) -> T { serde_json::from_value(v.clone()).unwrap() }
fn os(v: &Value) -> Option<&str> { v.as_str() }

use frog_domain::domain::plan::*;
use std::collections::HashMap;
#[test]
fn parity() {
    let fx = common::load("plan");
    common::check(&fx, "lastPerformedByRoutine", |i| { let h: Vec<PlanHistoryEntry> = de(i); ser(last_performed_by_routine(&h)) });
    common::check(&fx, "suggestRoutineId", |i| {
        let r: Vec<PlanRoutine> = de(&i[0]);
        let l: HashMap<String, f64> = de(&i[1]);
        ser(suggest_routine_id(&r, &l, os(&i[2])))
    });
}
