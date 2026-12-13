mod common;
use serde_json::Value;
fn ser<T: serde::Serialize>(t: T) -> Value { serde_json::to_value(t).unwrap() }
fn n(v: &Value) -> f64 { v.as_f64().unwrap_or(f64::NAN) }
fn on(v: &Value) -> Option<f64> { v.as_f64() }
fn de<T: serde::de::DeserializeOwned>(v: &Value) -> T { serde_json::from_value(v.clone()).unwrap() }
fn os(v: &Value) -> Option<&str> { v.as_str() }

use frog_domain::domain::warmup::*;
#[test]
fn parity() {
    let fx = common::load("warmup");
    common::check(&fx, "constants", |_| ser((default_warmup_method(), later_lift_warmup_method(), DEFAULT_WARMUP_ROUNDING)));
    common::check(&fx, "warmupSets", |i| {
        let (m, r): (Option<Vec<WarmupStep>>, Option<WarmupRounding>) = (de(&i[1]), de(&i[2]));
        ser(warmup_sets(n(&i[0]), m.as_deref(), r.as_ref(), os(&i[3])))
    });
    common::check(&fx, "warmupPlan", |i| {
        let (m, r): (Option<Vec<WarmupStep>>, Option<WarmupRounding>) = (de(&i[2]), de(&i[3]));
        ser(warmup_plan(n(&i[0]), de(&i[1]), m.as_deref(), r.as_ref(), os(&i[4])))
    });
}
