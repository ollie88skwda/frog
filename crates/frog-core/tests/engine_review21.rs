//! M1 from the recheck of 1.1 (20): a copy of a shared lift stays one lift with it, a hand-made lift does not.
mod engine_support;
use engine_support::{tmp, USER};
use frog_core::store::db::{OpenOpts, Store};
use serde_json::{json, Value};
use std::sync::atomic::{AtomicI64, Ordering};
use std::sync::Arc;

fn boot(name: &str) -> Arc<Store> {
    let t = AtomicI64::new(1_790_000_000_000);
    let st = Arc::new(Store::open(&tmp(&format!("r21-{name}")), OpenOpts { clock: Arc::new(move || t.fetch_add(60_000, Ordering::SeqCst)), ..Default::default() }).unwrap());
    st.call("auth.signIn", &json!({"sub": USER})).unwrap();
    st.set_locale("UTC", 0).unwrap();
    frog_core::engine::views::register(&st);
    st
}
fn c(st: &Store, m: &str, a: Value) -> Value {
    st.call(m, &a).unwrap_or_else(|e| panic!("{m}: {e:?}"))
}
fn sid(v: &Value) -> String {
    v["id"].as_str().unwrap().to_string()
}
const FORM: &str = r#"{"name":"Kneeling Landmine Press","exerciseType":"weight_reps","equipment":"barbell","muscleTargets":[{"muscle":"front_delts","tier":null,"role":"primary"}]}"#;

/// What `exercises:publish` stores: no owner, no pictures, nothing a hand-made lift could not have.
fn shared(st: &Store) -> String {
    let e = sid(&c(st, "exercise.create", json!({"input": serde_json::from_str::<Value>(FORM).unwrap()})));
    st.with_writer(|w| Ok(w.execute("UPDATE exercises SET ownerId=NULL, isCustom=1, createdBy='someone' WHERE id=?1", [&e])?)).unwrap();
    e
}
fn routine(st: &Store, ex: &str) -> String {
    sid(&c(st, "routine.create", json!({"input": {"name": "A", "exercises": [{"exerciseId": ex, "orderIndex": 0, "sets": [{"setNo": 0, "setType": "normal", "targetWeightKg": 60, "targetReps": 5}]}]}})))
}
fn start(st: &Store, rid: &str) -> (String, Value) {
    let s = sid(&c(st, "session.startFromRoutine", json!({"routineId": rid})));
    let b = c(st, "session.get", json!({"sessionId": s}))["blocks"][0].clone();
    (s, b)
}
fn listed(st: &Store) -> usize {
    c(st, "exercise.list", json!({"filter": {}})).as_array().unwrap().iter().filter(|e| e["name"] == "Kneeling Landmine Press").count()
}

#[test]
fn sides_and_a_note_on_a_shared_lift_keep_one_history() {
    let st = boot("m1");
    let ex = shared(&st);
    let rid = routine(&st, &ex);
    let (s, b) = start(&st, &rid);
    let f = c(&st, "exercise.fork", json!({"id": ex, "patch": {"laterality": "unilateral"}, "sessionExerciseId": b["id"]}));
    for (n, side) in ["left", "right"].iter().enumerate() {
        c(&st, "set.log", json!({"id": format!("aaaaaaaa-aaaa-4aaa-8aaa-00000000000{n}"), "sessionExerciseId": b["id"], "setNo": 0, "set": {"weightKg": 100, "reps": 5, "rir": 1, "side": side}}));
    }
    c(&st, "session.finish", json!({"sessionId": s, "input": {"title": null, "notes": null, "updateRoutineValues": false}}));
    let (_, b) = start(&st, &rid);
    assert_eq!((&b["exercise"]["id"], &b["exercise"]["laterality"], &b["ghost"][0]["weightKg"]), (&f["id"], &json!("unilateral"), &json!(100.0)));
    assert_eq!(listed(&st), 1);
    c(&st, "exercise.update", json!({"id": f["id"], "patch": {"notes": "SEAT 6"}}));
    assert_eq!(c(&st, "exercise.get", json!({"id": ex}))["notes"], "SEAT 6");
}

#[test] // N1 stays fixed: same name, type, equipment and muscles, typed by hand
fn a_hand_made_lift_equal_to_a_shared_one_stays_separate() {
    let st = boot("m1-hand");
    let ex = shared(&st);
    let mine = sid(&c(&st, "exercise.create", json!({"input": serde_json::from_str::<Value>(FORM).unwrap()})));
    assert_eq!(listed(&st), 2);
    // also while a real copy exists, and after that copy is deleted
    let f = sid(&c(&st, "exercise.fork", json!({"id": ex, "patch": {"notes": "SEAT 6"}})));
    assert_eq!(listed(&st), 2);
    assert_eq!(c(&st, "exercise.get", json!({"id": mine}))["notes"], Value::Null);
    c(&st, "exercise.delete", json!({"id": f}));
    let again = sid(&c(&st, "exercise.fork", json!({"id": ex, "patch": {"laterality": "unilateral"}})));
    assert_ne!(again, f, "a deleted row's id is not reused");
    assert_eq!(listed(&st), 2);
}

#[test]
fn a_copy_changed_into_another_lift_or_duplicated_is_its_own() {
    let st = boot("m1-edit");
    let ex = shared(&st);
    let f = sid(&c(&st, "exercise.fork", json!({"id": ex, "patch": {"laterality": "unilateral"}})));
    c(&st, "exercise.update", json!({"id": f, "patch": {"equipment": "dumbbell"}}));
    assert_eq!(listed(&st), 2);
    c(&st, "exercise.update", json!({"id": f, "patch": {"equipment": "barbell"}}));
    assert_eq!(listed(&st), 1);
    c(&st, "exercise.fork", json!({"id": ex, "patch": {"name": "Kneeling Landmine Press (copy)"}}));
    assert_eq!(listed(&st), 1);
}

#[test] // the id is stored on servers and other phones: this must never change
fn the_copy_id_is_fixed() {
    use frog_core::views::source::copy_id;
    let id = copy_id("user_1", "00000000-0000-4000-8000-000000000009", 0);
    assert_eq!(id, "af2a5b2c-88dc-8382-a2f3-ba4c92761be5");
    assert_ne!(id, copy_id("user_2", "00000000-0000-4000-8000-000000000009", 0));
}
