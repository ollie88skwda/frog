//! Behavior: warmup.plan and voice.parse are pure reads over the domain ports.
mod engine_support;
use engine_support::*;
use serde_json::json;

#[test]
fn warmup_plan_wraps_domain_roles() {
    let (store, _) = boot_demo("pure-warmup", "UTC");
    let first = store.call("warmup.plan", &json!({"workingWeightKg": 100})).unwrap();
    assert_eq!(first, json!([{"weightKg": 40.0, "reps": 6.0}, {"weightKg": 80.0, "reps": 3.0}]));
    assert_eq!(store.call("warmup.plan", &json!({"workingWeightKg": 100, "role": "isolation"})).unwrap(), json!([]));
    assert_eq!(store.call("warmup.plan", &json!({"workingWeightKg": 100, "role": "later_main"})).unwrap(), json!([{"weightKg": 65.0, "reps": 4.0}]));
}

#[test]
fn voice_parse_wraps_domain_and_null_on_no_match() {
    let (store, _) = boot_demo("pure-voice", "UTC");
    let r = store.call("voice.parse", &json!({"text": "bench press 100 kg for 5", "defaultUnit": "lb"})).unwrap();
    assert_eq!((r["weightDisplay"].clone(), r["unit"].clone(), r["unitExplicit"].clone(), r["reps"].clone()), (json!(100.0), json!("kg"), json!(true), json!(5.0)));
    assert!(store.call("voice.parse", &json!({"text": "", "defaultUnit": "kg"})).unwrap().is_null());
}
