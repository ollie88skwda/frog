//! Review of 1.1 (21), F3: swapping a lift never relabels the sets already logged.
mod engine_support;
use engine_support::{tmp, USER};
use frog_core::store::db::{OpenOpts, Store};
use serde_json::{json, Value};
use std::sync::atomic::{AtomicI64, Ordering};
use std::sync::Arc;


fn boot(name: &str) -> Arc<Store> {
    let t = AtomicI64::new(1_790_000_000_000);
    let st = Arc::new(Store::open(&tmp(&format!("r22-{name}")), OpenOpts { clock: Arc::new(move || t.fetch_add(60_000, Ordering::SeqCst)), ..Default::default() }).unwrap());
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
fn lift(st: &Store, name: &str) -> String {
    sid(&c(st, "exercise.create", json!({"input": {"name": name, "exerciseType": "weight_reps", "equipment": "barbell", "muscleTargets": [{"muscle": "chest", "tier": null, "role": "primary"}]}})))
}
fn blocks(st: &Store, s: &str) -> Vec<Value> {
    c(st, "session.get", json!({"sessionId": s}))["blocks"].as_array().unwrap().clone()
}
fn log(st: &Store, b: &Value, no: i64, kg: f64, extra: Value) {
    let mut set = json!({"weightKg": kg, "reps": 5, "rir": 1});
    set.as_object_mut().unwrap().extend(extra.as_object().unwrap().clone());
    static N: AtomicI64 = AtomicI64::new(1);
    c(st, "set.log", json!({"id": format!("aaaaaaaa-aaaa-4aaa-8aaa-{:012}", N.fetch_add(1, Ordering::SeqCst)), "sessionExerciseId": b["id"], "setNo": no, "set": set}));
}
fn finish(st: &Store, s: &str, remember: bool) {
    c(st, "session.finish", json!({"sessionId": s, "input": {"title": null, "notes": null, "updateRoutineValues": remember}}));
}
fn start(st: &Store, r: &str) -> String {
    sid(&c(st, "session.startFromRoutine", json!({"routineId": r})))
}
fn swap(st: &Store, b: &Value, to: &str) -> Value {
    c(st, "session.swapExercise", json!({"sessionExerciseId": b["id"], "exerciseId": to}))
}
/// (name, weights logged)
fn shape(st: &Store, s: &str) -> Vec<(String, Vec<f64>)> {
    blocks(st, s).iter().map(|b| (b["exercise"]["name"].as_str().unwrap().to_string(), b["sets"].as_array().unwrap().iter().map(|x| x["weightKg"].as_f64().unwrap()).collect())).collect()
}
struct Gym { st: Arc<Store>, bench: String, db: String, routine: String }
/// Bench 4 x 5 at 100 kg (with a warm-up) and a row in one superset.
fn gym(name: &str) -> Gym {
    let st = boot(name);
    let (bench, db, row) = (lift(&st, "Bench Press"), lift(&st, "Dumbbell Press"), lift(&st, "Row"));
    let t = |n: i64, ty: &str, kg: f64| json!({"setNo": n, "setType": ty, "targetWeightKg": kg, "targetReps": 5});
    let routine = sid(&c(&st, "routine.create", json!({"input": {"name": "A", "exercises": [
        {"exerciseId": bench, "orderIndex": 0, "supersetGroup": 1, "restSec": 120, "sets": [t(0, "warmup", 40.0), t(1, "normal", 100.0), t(2, "normal", 100.0), t(3, "normal", 100.0), t(4, "normal", 100.0)]},
        {"exerciseId": row, "orderIndex": 1, "supersetGroup": 1, "sets": [t(0, "normal", 70.0)]}]}})));
    Gym { st, bench, db, routine }
}

#[test]
fn logged_sets_stay_under_the_old_lift_and_the_new_one_does_the_rest() {
    let g = gym("kept");
    let s = start(&g.st, &g.routine);
    let b = blocks(&g.st, &s)[0].clone();
    log(&g.st, &b, 0, 40.0, json!({"setType": "warmup"}));
    for n in 1..4 {
        log(&g.st, &b, n, 100.0, json!({}));
    }
    let r = swap(&g.st, &b, &g.db);
    assert_eq!((&r["keptSets"], &r["keptWarmups"]), (&json!(3), &json!(1)));
    assert_eq!(shape(&g.st, &s), vec![("Bench Press".into(), vec![40.0, 100.0, 100.0, 100.0]), ("Dumbbell Press".into(), vec![]), ("Row".into(), vec![])]);
    let v = c(&g.st, "session.get", json!({"sessionId": s}));
    let new = &v["blocks"][1];
    assert_eq!(new["id"], r["sessionExerciseId"]);
    assert_eq!(new["prefill"]["weightKg"], Value::Null, "nothing done before: no weight, never the old lift's");
    assert_eq!((&new["prefill"]["of"], &new["prefill"]["reps"], new["planned"].as_array().unwrap().len()), (&json!(1), &json!(5.0), 1));
    assert_eq!(new["planned"][0]["weightKg"], Value::Null);
    assert_eq!(new["snapshot"]["plannedLoadKg"], Value::Null);
    assert!(!new["prescription"].to_string().contains("100"), "{}", new["prescription"]);
    assert_eq!((&new["supersetGroup"], &new["restSec"]), (&json!(1), &json!(120.0)));
    assert_eq!((&v["blocks"][0]["snapshot"]["plannedSets"], &new["snapshot"]["plannedSets"]), (&json!(3.0), &json!(1.0)));
    assert_eq!(v["resumeBlockIndex"], 1, "the workout opens on the new lift");

    // next time: each lift has its own last time, the routine keeps its lift and its own numbers
    log(&g.st, new, 0, 30.0, json!({}));
    finish(&g.st, &s, true);
    let s2 = start(&g.st, &g.routine);
    let b2 = blocks(&g.st, &s2)[0].clone();
    assert_eq!((&b2["exercise"]["id"], &b2["ghost"][0]["weightKg"], b2["ghost"].as_array().unwrap().len()), (&json!(g.bench), &json!(100.0), 3));
    assert_eq!(b2["planned"].as_array().unwrap().iter().map(|p| p["weightKg"].as_f64().unwrap()).collect::<Vec<_>>()[1..], [100.0; 4], "30 kg is not a bench target");
    swap(&g.st, &b2, &g.db);
    let n = &blocks(&g.st, &s2)[0];
    assert_eq!((&n["exercise"]["id"], &n["prefill"]["weightKg"], &n["prefill"]["source"]), (&json!(g.db), &json!(30.0), &json!("ghost")));
}

#[test]
fn remembering_a_swapped_lift_does_not_touch_the_old_lifts_plan() {
    let g = gym("remember");
    let s = start(&g.st, &g.routine);
    swap(&g.st, &blocks(&g.st, &s)[0], &g.db);
    let b = blocks(&g.st, &s)[0].clone();
    assert_eq!(b["prefill"]["weightKg"], Value::Null);
    assert_eq!(blocks(&g.st, &s).len(), 2, "nothing logged: the same block, as before");
    log(&g.st, &b, 0, 30.0, json!({}));
    finish(&g.st, &s, true);
    let d = c(&g.st, "routine.detail", json!({"routineId": g.routine}));
    assert_eq!(d["exercises"][0]["sets"].as_array().unwrap().iter().map(|x| x["targetWeightKg"].as_f64().unwrap()).collect::<Vec<_>>(), [40.0, 100.0, 100.0, 100.0, 100.0]);
}

#[test]
fn one_side_logged_counts_as_one_kept_set() {
    let g = gym("sides");
    c(&g.st, "exercise.update", json!({"id": g.bench, "patch": {"laterality": "unilateral"}}));
    let s = start(&g.st, &g.routine);
    let b = blocks(&g.st, &s)[0].clone();
    log(&g.st, &b, 1, 50.0, json!({"side": "left"}));
    log(&g.st, &b, 1, 50.0, json!({"side": "right"}));
    log(&g.st, &b, 2, 50.0, json!({"side": "left"}));
    let r = swap(&g.st, &b, &g.db);
    assert_eq!(r["keptSets"], 2);
    assert_eq!(blocks(&g.st, &s)[0]["sets"].as_array().unwrap().iter().map(|x| x["side"].as_str().unwrap()).collect::<Vec<_>>(), ["left", "right", "left"]);
    assert_eq!(blocks(&g.st, &s)[1]["snapshot"]["plannedSets"], 2.0);
}

#[test]
fn undo_joins_the_two_again() {
    let g = gym("undo");
    let s = start(&g.st, &g.routine);
    let b = blocks(&g.st, &s)[0].clone();
    log(&g.st, &b, 1, 100.0, json!({}));
    let before = blocks(&g.st, &s);
    let r = swap(&g.st, &b, &g.db);
    let back = c(&g.st, "session.swapExercise", json!({"sessionExerciseId": r["sessionExerciseId"], "exerciseId": g.bench, "into": b["id"]}));
    assert_eq!(back["sessionExerciseId"], b["id"]);
    let strip = |mut v: Vec<Value>| { v.iter_mut().for_each(|x| { x["orderIndex"] = Value::Null; }); v };
    assert_eq!(strip(blocks(&g.st, &s)), strip(before));
}

#[test]
fn a_workout_without_a_routine_and_a_warm_up_only_swap() {
    let g = gym("free");
    let s = sid(&c(&g.st, "session.start", json!({"title": "Free"})));
    c(&g.st, "session.addExercise", json!({"sessionId": s, "exerciseId": g.bench}));
    let b = blocks(&g.st, &s)[0].clone();
    log(&g.st, &b, 0, 40.0, json!({"setType": "warmup"}));
    let r = swap(&g.st, &b, &g.db);
    assert_eq!((&r["keptSets"], &r["keptWarmups"]), (&json!(0), &json!(1)));
    assert_eq!(shape(&g.st, &s), vec![("Bench Press".into(), vec![40.0]), ("Dumbbell Press".into(), vec![])]);
    let v = c(&g.st, "session.get", json!({"sessionId": s}));
    assert_eq!((&v["resumeBlockIndex"], &v["blocks"][0]["prescription"], &v["blocks"][1]["prefill"]["weightKg"]), (&json!(1), &Value::Null, &Value::Null));
    c(&g.st, "session.swapExercise", json!({"sessionExerciseId": r["sessionExerciseId"], "exerciseId": g.bench, "into": b["id"]}));
    assert_eq!(shape(&g.st, &s), vec![("Bench Press".into(), vec![40.0])]);
}

#[test] // the call builds up to 21 made
fn the_old_call_cannot_relabel_logged_sets_any_more() {
    let g = gym("old-call");
    let s = start(&g.st, &g.routine);
    let b = blocks(&g.st, &s)[0].clone();
    log(&g.st, &b, 1, 100.0, json!({}));
    let _ = g.st.call("session.updateBlock", &json!({"sessionExerciseId": b["id"], "patch": {"exerciseId": g.db}}));
    assert_eq!(shape(&g.st, &s)[0], ("Bench Press".into(), vec![100.0]));
}
