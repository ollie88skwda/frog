//! Regressions from the recheck of 1.1 (19): N1 (only real copies are joined, saves keep stored ids) and N3.
mod engine_support;
use engine_support::{tmp, USER};
use frog_core::store::db::{OpenOpts, Store};
use frog_core::store::read::{RowQuery, RowSource};
use serde_json::{json, Value};
use std::sync::atomic::{AtomicI64, Ordering};
use std::sync::Arc;

/// A signed-in store with the bundled exercises, views registered, and a clock that moves a minute per read.
fn boot(name: &str) -> Arc<Store> {
    let t = AtomicI64::new(1_790_000_000_000);
    let st = Arc::new(Store::open(&tmp(&format!("r20-{name}")), OpenOpts { clock: Arc::new(move || t.fetch_add(60_000, Ordering::SeqCst)), ..Default::default() }).unwrap());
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
/// A built-in with weight × reps, and a routine per name holding only it (target 60 kg).
fn bench(st: &Store) -> String {
    let e = st.find(&RowQuery::table("exercises")).unwrap().into_iter().find(|e| e["ownerId"].is_null() && e["exerciseType"] == "weight_reps" && e["laterality"] != "unilateral").unwrap();
    e["id"].as_str().unwrap().to_string()
}
fn routine(st: &Store, name: &str, ex: &str) -> String {
    let set = |n: i64| json!({"setNo": n, "setType": "normal", "targetWeightKg": 60, "targetReps": 5});
    sid(&c(st, "routine.create", json!({"input": {"name": name, "exercises": [{"exerciseId": ex, "orderIndex": 0, "sets": [set(0), set(1)]}]}})))
}
fn start(st: &Store, rid: &str) -> (String, Value) {
    let s = sid(&c(st, "session.startFromRoutine", json!({"routineId": rid})));
    let b = c(st, "session.get", json!({"sessionId": s}))["blocks"][0].clone();
    (s, b)
}
fn log(st: &Store, block: &Value, n: i64, side: Value, kg: f64) -> Value {
    c(st, "set.log", json!({"id": st.new_id_for_test(), "sessionExerciseId": block["id"], "setNo": n, "set": {"weightKg": kg, "reps": 5, "rir": 1, "side": side}}))
}
trait NewId {
    fn new_id_for_test(&self) -> String;
}
impl NewId for Store {
    fn new_id_for_test(&self) -> String {
        static N: AtomicI64 = AtomicI64::new(1);
        format!("aaaaaaaa-aaaa-4aaa-8aaa-{:012}", N.fetch_add(1, Ordering::SeqCst))
    }
}
fn finish(st: &Store, s: &str) {
    c(st, "session.finish", json!({"sessionId": s, "input": {"updateRoutineValues": false}}));
}

/// A lift typed by hand with the built-in's name.
fn by_hand(st: &Store, ex: &str, extra: Value) -> String {
    let e = st.get("exercises", ex).unwrap().unwrap();
    let mut input = json!({"name": e["name"], "exerciseType": e["exerciseType"], "equipment": e["equipment"], "muscleTargets": e["muscleTargets"], "laterality": "bilateral"});
    input.as_object_mut().unwrap().extend(extra.as_object().unwrap().clone());
    sid(&c(st, "exercise.create", json!({"input": input})))
}
fn work(st: &Store, ex: &str, kg: f64) {
    let s = sid(&c(st, "session.start", json!({})));
    let b = c(st, "session.addExercise", json!({"sessionId": s, "exerciseId": ex}));
    log(st, &json!({"id": b}), 0, Value::Null, kg);
    finish(st, &s);
}
fn history(st: &Store, ex: &str) -> usize {
    c(st, "exercise.detail", json!({"id": ex}))["history"].as_array().unwrap().len()
}
/// (exerciseId per live routine exercise, in order)
fn stored(st: &Store, rid: &str) -> Vec<String> {
    st.find(&RowQuery::table("routine_exercises").eq("routineId", rid).asc("orderIndex")).unwrap().iter().map(|r| r["exerciseId"].as_str().unwrap().to_string()).collect()
}
/// What the editor does when nothing is edited: read the routine, send it back.
fn save_unedited(st: &Store, rid: &str) {
    let d = c(st, "routine.detail", json!({"routineId": rid}));
    c(st, "routine.update", json!({"routineId": rid, "input": {"name": d["routine"]["name"], "exercises": d["exercises"]}}));
}

#[test] // N1: live and deleted, other equipment and same equipment
fn a_lift_made_by_hand_is_never_joined_with_a_built_in() {
    for (name, extra) in [("other", json!({"equipment": "kettlebells"})), ("same", json!({}))] {
        let st = boot(&format!("n1-{name}"));
        let ex = bench(&st);
        let rid = routine(&st, "Upper A", &ex);
        work(&st, &ex, 100.0);
        let mine = by_hand(&st, &ex, extra);
        assert_eq!(history(&st, &mine), 0, "{name}: starts empty");
        work(&st, &mine, 20.0);
        assert_eq!((history(&st, &ex), history(&st, &mine)), (1, 1), "{name}");
        let (s, b) = start(&st, &rid);
        assert_eq!((&b["exercise"]["id"], &b["ghost"][0]["weightKg"]), (&json!(ex), &json!(100.0)), "{name}");
        c(&st, "session.delete", json!({"sessionId": s}));
        let title = c(&st, "exercise.get", json!({"id": ex}))["name"].clone();
        assert_eq!(c(&st, "exercise.list", json!({"filter": {}})).as_array().unwrap().iter().filter(|e| e["name"] == title).count(), 2, "{name}: both listed");
        save_unedited(&st, &rid);
        assert_eq!(stored(&st, &rid), [ex.clone()], "{name}");
        c(&st, "exercise.delete", json!({"id": mine}));
        assert_eq!(history(&st, &ex), 1, "{name}: a deleted one stays separate too");
    }
}

#[test] // N1: a save hands back the copy's id; the stored one stays
fn an_unedited_save_changes_no_exercise_id() {
    let st = boot("n1-save");
    let ex = bench(&st);
    let rid = routine(&st, "A", &ex);
    let copy = sid(&c(&st, "exercise.fork", json!({"id": ex, "patch": {"laterality": "unilateral"}})));
    let both = sid(&c(&st, "routine.create", json!({"input": {"name": "B", "exercises": [{"exerciseId": ex, "orderIndex": 0, "sets": []}, {"exerciseId": copy, "orderIndex": 1, "sets": []}]}})));
    assert_eq!(c(&st, "routine.detail", json!({"routineId": rid}))["exercises"][0]["exerciseId"], copy.as_str());
    for (r, want) in [(&rid, vec![ex.clone()]), (&both, vec![ex.clone(), copy.clone()])] {
        save_unedited(&st, r);
        assert_eq!(stored(&st, r), want);
    }
    // a workout starts from the stored id, and choosing the same lift again in it changes nothing
    let (_, b) = start(&st, &rid);
    let id = b["id"].as_str().unwrap();
    assert_eq!(st.get("session_exercises", id).unwrap().unwrap()["exerciseId"], ex.as_str());
    c(&st, "session.updateBlock", json!({"sessionExerciseId": id, "patch": {"exerciseId": copy}}));
    assert_eq!(st.get("session_exercises", id).unwrap().unwrap()["exerciseId"], ex.as_str());
    // a favourite set from the screen gets its own row, the old one is untouched
    let fav = |e: &str| st.find(&RowQuery::table("exercise_favorites").eq("exerciseId", e)).unwrap();
    c(&st, "exercise.setFavorite", json!({"exerciseId": ex, "favorite": true}));
    c(&st, "exercise.setFavorite", json!({"exerciseId": copy, "favorite": false}));
    assert_eq!((&fav(&ex)[0]["favorite"], &fav(&copy)[0]["favorite"]), (&json!(true), &json!(false)));
    assert_eq!(c(&st, "exercise.detail", json!({"id": ex}))["lite"]["favorite"], false);
    // choosing another lift does change it
    let mine = by_hand(&st, &ex, json!({"equipment": "kettlebells"}));
    c(&st, "routine.update", json!({"routineId": rid, "input": {"name": "A", "exercises": [{"exerciseId": mine, "orderIndex": 0, "sets": []}]}}));
    assert_eq!(stored(&st, &rid), [mine]);
}

#[test] // N1: every copy Sides, setup notes or a machine can make still counts, for every built-in with weight and reps
fn a_copy_matches_after_a_sync_round_trip() {
    let st = boot("n1-sync");
    let all: Vec<_> = st.find(&RowQuery::table("exercises")).unwrap().into_iter().filter(|e| e["ownerId"].is_null()).collect();
    assert!(all.len() > 700);
    for e in &all {
        c(&st, "exercise.fork", json!({"id": e["id"], "patch": {"laterality": "unilateral", "notes": "Seat 4"}}));
    }
    // the server keeps numbers as floats and drops nothing; empty lists may come back as null
    st.with_writer(|c| Ok(c.execute("UPDATE exercises SET instructions=NULL WHERE instructions='[]'", [])? + c.execute("UPDATE exercises SET muscleTargets=replace(muscleTargets,'\"weight\":1}','\"weight\":1.0}') WHERE isCustom=1", [])?)).unwrap();
    let n = c(&st, "exercise.list", json!({"filter": {}})).as_array().unwrap().len();
    assert_eq!(n, all.len(), "each built-in and its copy are one lift");
}

#[test] // N3
fn the_newest_note_and_machine_of_several_copies_show() {
    let st = boot("n3");
    let ex = bench(&st);
    let rid = routine(&st, "A", &ex);
    let m = sid(&c(&st, "machine.create", json!({"input": {"name": "Rack"}})));
    let old = sid(&c(&st, "exercise.fork", json!({"id": ex, "patch": {"notes": "SEAT 4", "machineId": m}})));
    let new = sid(&c(&st, "exercise.fork", json!({"id": ex, "patch": {"laterality": "unilateral"}})));
    let (_, b) = start(&st, &rid);
    assert_eq!((&b["exercise"]["id"], &b["machine"]["name"], &b["exercise"]["laterality"]), (&json!(new), &json!("Rack"), &json!("unilateral")));
    assert_eq!(c(&st, "exercise.get", json!({"id": ex}))["notes"], "SEAT 4");
    assert_eq!(st.get("exercises", &new).unwrap().unwrap()["notes"], Value::Null, "shown, not written");
    // clearing it means gone, not "show an older one"
    c(&st, "exercise.update", json!({"id": new, "patch": {"notes": null}}));
    assert_eq!(c(&st, "exercise.get", json!({"id": ex}))["notes"], Value::Null);
    assert_eq!(st.get("exercises", &old).unwrap().unwrap()["machineId"], m.as_str(), "only the note was cleared");
}
