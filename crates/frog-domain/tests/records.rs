mod common;
use frog_domain::records::live::check_set_for_pr;
use frog_domain::records::records::*;
use frog_domain::records::types::*;
use serde_json::{json, Map, Value};

fn de<T: serde::de::DeserializeOwned>(v: &Value) -> T { serde_json::from_value(v.clone()).unwrap() }
fn obj(c: Vec<(PrType, f64)>) -> Value {
    let mut m = Map::new();
    for (t, v) in c { m.insert(serde_json::to_value(t).unwrap().as_str().unwrap().to_string(), json!(v)); }
    Value::Object(m)
}
fn by_exercise(r: &RecordsResult) -> Value {
    let a: Vec<Value> = r.by_exercise.iter().map(|e| {
        let mut v = serde_json::to_value(e).unwrap();
        v["setRecords"] = Value::Array(e.set_records.iter().map(|(k, rec)| json!([k, rec])).collect());
        v
    }).collect();
    json!({"byExercise": a, "events": r.events})
}

#[test]
fn parity() {
    let fx = common::load("records");
    common::check(&fx, "setPrCandidates", |a| obj(set_pr_candidates(a[0].as_str().unwrap(), &de(&a[1]))));
    common::check(&fx, "topRecordValue", |a| json!(top_record_value(a[0].as_str().unwrap(), &de(&a[1]))));
    common::check(&fx, "computeRecords", |a| by_exercise(&compute_records(&de::<Vec<RecordsSessionInput>>(&a[0]), de(&a[1]))));
    common::check(&fx, "checkSetForPR", |a| {
        let snap: Option<ExerciseRecords> = if a[0].is_null() { None } else {
            let mut v = a[0].clone();
            v["setRecords"] = Value::Array(vec![]);
            Some(de(&v))
        };
        serde_json::to_value(check_set_for_pr(snap.as_ref(), a[1].as_str().unwrap(), &de(&a[2]))).unwrap()
    });
}
