mod common;
use frog_domain::domain::exercise_types::*;
use serde_json::{json, Value};
fn ser<T: serde::Serialize>(t: T) -> Value { serde_json::to_value(t).unwrap() }
fn ty(v: &Value) -> ExerciseType { serde_json::from_value(v.clone()).unwrap() }

#[test]
fn parity() {
    let fx = common::load("exercise_types");
    common::check(&fx, "typeFields", |i| ser(type_fields(ty(i))));
    common::check(&fx, "supportsEffort", |i| ser(supports_effort(ty(i))));
    common::check(&fx, "isDurationType", |i| ser(is_duration_type(ty(i))));
    common::check(&fx, "weightLabel", |i| ser(weight_label(ty(&i[0]), i[1].as_str().unwrap())));
    common::check(&fx, "isWeightRequired", |i| ser(is_weight_required(ty(&i[0]), i[1].as_str())));
    common::check(&fx, "isBarLoaded", |i| ser(is_bar_loaded(i.as_str())));
    common::check(&fx, "isCompletableSet", |i| {
        let s: CompletableSet = serde_json::from_value(i[1].clone()).unwrap();
        ser(is_completable_set(ty(&i[0]), &s))
    });
    // vocab tables vs TS dump
    common::check(&fx, "tables", |_| {
        let lab = |keys: Vec<Value>, f: &dyn Fn(&Value) -> String| -> Value {
            Value::Object(keys.iter().map(|k| (k.as_str().unwrap().to_string(), json!(f(k)))).collect())
        };
        let et: Vec<Value> = EXERCISE_TYPES.iter().map(|t| ser(t)).collect();
        let mp: Vec<Value> = MOVEMENT_PATTERNS.iter().map(|t| ser(t)).collect();
        let me: Vec<Value> = MECHANICS.iter().map(|t| ser(t)).collect();
        let la: Vec<Value> = LATERALITY.iter().map(|t| ser(t)).collect();
        let st: Vec<Value> = SET_TYPES.iter().map(|t| ser(t)).collect();
        let eq: Value = Value::Object(EQUIPMENT_LABELS.iter().map(|(k, l)| (k.to_string(), json!(l))).collect());
        json!({
            "EXERCISE_TYPES": et,
            "EXERCISE_TYPE_LABELS": lab(et.clone(), &|k| exercise_type_label(ty(k)).to_string()),
            "EQUIPMENT_KINDS": EQUIPMENT_KINDS,
            "EQUIPMENT_LABELS": eq,
            "MECHANICS": me,
            "MECHANIC_LABELS": lab(me.clone(), &|k| mechanic_label(serde_json::from_value(k.clone()).unwrap()).to_string()),
            "MOVEMENT_PATTERNS": mp,
            "MOVEMENT_PATTERN_LABELS": lab(mp.clone(), &|k| movement_pattern_label(serde_json::from_value(k.clone()).unwrap()).to_string()),
            "LATERALITY": la,
            "LATERALITY_LABELS": lab(la.clone(), &|k| laterality_label(serde_json::from_value(k.clone()).unwrap()).to_string()),
            "LATERALITY_EXPLAINERS": lab(la.clone(), &|k| laterality_explainer(serde_json::from_value(k.clone()).unwrap()).to_string()),
            "SET_TYPES": st,
            "SET_TYPE_MARKERS": lab(st.clone(), &|k| set_type_marker(serde_json::from_value(k.clone()).unwrap()).to_string()),
            "SET_TYPE_LABELS": lab(st.clone(), &|k| set_type_label(serde_json::from_value(k.clone()).unwrap()).to_string()),
        })
    });
}
