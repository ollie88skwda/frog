mod common;
use frog_domain::snapshot::build::*;
use frog_domain::snapshot::programs::*;
use frog_domain::snapshot::update_values::*;
use serde_json::{json, Value};

fn de<T: serde::de::DeserializeOwned>(v: &Value) -> T { serde_json::from_value(v.clone()).unwrap() }
fn ser<T: serde::Serialize>(t: T) -> Value { serde_json::to_value(t).unwrap() }

#[test]
fn parity() {
    let fx = common::load("snapshot");
    common::check(&fx, "buildSnapshot", |a| ser(build_snapshot(&de::<Vec<SnapshotSetInput>>(&a[0]), a[1].as_object())));
    common::check(&fx, "updateValues", |a| ser(plan_update_values(&de::<Vec<RoutineExerciseRows>>(&a[0]), &de::<Vec<PerformedBlock>>(&a[1]))));
    common::check(&fx, "activeProgram", |a| { let rows: Vec<Value> = de(a); json!(active_program(&rows)) });
    common::check(&fx, "programsToDeactivate", |a| { let rows: Vec<Value> = de(a); json!(programs_to_deactivate(&rows)) });
}
