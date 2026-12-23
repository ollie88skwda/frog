//! Regressions from the independent review of 1.1 (18), one per finding (A1, A2, A3, A5, B1).
mod engine_support;
use engine_support::{tmp, USER};
use frog_core::store::db::{OpenOpts, Store};
use frog_core::store::outbox;
use frog_core::store::read::{RowQuery, RowSource};
use serde_json::{json, Value};
use std::sync::atomic::{AtomicI64, Ordering};
use std::sync::Arc;

/// A signed-in store with the bundled exercises, views registered, and a clock that moves a minute per read.
fn boot(name: &str) -> Arc<Store> {
    let t = AtomicI64::new(1_790_000_000_000);
    let st = Arc::new(Store::open(&tmp(&format!("r19-{name}")), OpenOpts { clock: Arc::new(move || t.fetch_add(60_000, Ordering::SeqCst)), ..Default::default() }).unwrap());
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

#[test] // A1: the reviewer's steps, plus a second routine, history, records, Progress and the library
fn sides_on_a_built_in_stays_one_lift_everywhere() {
    let st = boot("a1");
    let ex = bench(&st);
    let (ra, rb) = (routine(&st, "Upper A", &ex), routine(&st, "Upper B", &ex));
    let (s1, b1) = start(&st, &ra);
    log(&st, &b1, 0, Value::Null, 100.0);
    finish(&st, &s1);

    let (s2, b2) = start(&st, &ra);
    assert_eq!(b2["ghost"][0]["weightKg"], 100.0);
    let copy = sid(&c(&st, "exercise.fork", json!({"id": b2["exercise"]["id"], "patch": {"laterality": "unilateral"}, "sessionExerciseId": b2["id"]})));
    log(&st, &b2, 0, json!("left"), 120.0);
    log(&st, &b2, 0, json!("right"), 120.0);
    finish(&st, &s2);

    for rid in [&ra, &rb] {
        let (s, b) = start(&st, rid);
        assert_eq!(b["ghost"][0]["weightKg"], 120.0, "last time is the newest workout of the lift");
        assert_eq!(b["ghost"][0]["otherSide"]["weightKg"], 120.0);
        assert_eq!(b["exercise"]["laterality"], "unilateral", "the change holds in every routine");
        assert_eq!(b["pr"]["bestWeightKg"], 120.0);
        c(&st, "session.delete", json!({"sessionId": s}));
    }
    for id in [&ex, &copy] {
        let d = c(&st, "exercise.detail", json!({"id": id}));
        assert_eq!(d["history"].as_array().unwrap().len(), 2, "one history, whichever id opens it");
        assert_eq!(d["exercise"]["id"], copy.as_str());
        assert_eq!(c(&st, "exercise.get", json!({"id": id}))["id"], copy.as_str());
    }
    let rec = c(&st, "records.get", json!({}));
    let ids: std::collections::HashSet<&str> = rec["recent"].as_array().unwrap().iter().filter_map(|r| r["exerciseId"].as_str()).collect();
    assert_eq!(ids.into_iter().collect::<Vec<_>>(), [copy.as_str()]);
    let name = c(&st, "exercise.get", json!({"id": copy}))["name"].clone();
    assert_eq!(c(&st, "exercise.list", json!({"filter": {}})).as_array().unwrap().iter().filter(|e| e["name"] == name).count(), 1, "listed once");

    // stored rows are exactly as written: nothing was repointed or merged
    let row = |t: &str, id: &str| st.get(t, id).unwrap().unwrap();
    assert_eq!(row("session_exercises", b1["id"].as_str().unwrap())["exerciseId"], ex.as_str());
    let re = st.find(&RowQuery::table("routine_exercises").eq("routineId", rb.as_str())).unwrap();
    assert_eq!(re[0]["exerciseId"], ex.as_str());

    // deleting the copy gives its workouts back to the built-in
    c(&st, "exercise.delete", json!({"id": copy}));
    let d = c(&st, "exercise.detail", json!({"id": ex}));
    assert_eq!((&d["exercise"]["id"], d["history"].as_array().unwrap().len()), (&json!(ex), 2));
}

#[test] // A1: setup notes and a machine copy the lift the same way
fn setup_notes_and_a_machine_keep_the_lift_whole() {
    let st = boot("a1b");
    let ex = bench(&st);
    let (ra, rb) = (routine(&st, "A", &ex), routine(&st, "B", &ex));
    let (s1, b1) = start(&st, &ra);
    log(&st, &b1, 0, Value::Null, 80.0);
    c(&st, "exercise.fork", json!({"id": ex, "patch": {"notes": "Seat 4"}, "sessionExerciseId": b1["id"]}));
    finish(&st, &s1);
    let (s2, b2) = start(&st, &rb);
    assert_eq!(b2["ghost"][0]["weightKg"], 80.0);
    let cur = b2["exercise"]["id"].as_str().unwrap();
    assert_eq!(c(&st, "exercise.get", json!({"id": cur}))["notes"], "Seat 4");
    let m = sid(&c(&st, "machine.create", json!({"input": {"name": "Rack"}})));
    c(&st, "exercise.update", json!({"id": cur, "patch": {"machineId": m}})); // his copy now, so no second one
    c(&st, "session.delete", json!({"sessionId": s2}));
    let (_, b3) = start(&st, &ra);
    assert_eq!((&b3["machine"]["name"], &b3["ghost"][0]["weightKg"]), (&json!("Rack"), &json!(80.0)));
}

#[test] // A1: copies made before this build, two of them, plus a favourite on the original
fn copies_already_in_the_data_are_read_as_one_lift() {
    let st = boot("a1c");
    let ex = bench(&st);
    c(&st, "exercise.setFavorite", json!({"exerciseId": ex, "favorite": true}));
    let old = sid(&c(&st, "exercise.fork", json!({"id": ex, "patch": {"notes": "old"}})));
    let new = sid(&c(&st, "exercise.fork", json!({"id": ex, "patch": {"notes": "new"}})));
    for (e, kg) in [(&ex, 50.0), (&old, 60.0), (&new, 70.0)] {
        let s = sid(&c(&st, "session.start", json!({})));
        let b = c(&st, "session.addExercise", json!({"sessionId": s, "exerciseId": e}));
        log(&st, &json!({"id": b}), 0, Value::Null, kg);
        finish(&st, &s);
    }
    let d = c(&st, "exercise.detail", json!({"id": old}));
    assert_eq!((d["history"].as_array().unwrap().len(), &d["exercise"]["notes"], &d["lite"]["favorite"]), (3, &json!("new"), &json!(true)));
    // a renamed copy is a different lift
    let dup = sid(&c(&st, "exercise.fork", json!({"id": ex, "patch": {"name": "Mine (copy)"}})));
    assert_eq!(c(&st, "exercise.detail", json!({"id": dup}))["history"].as_array().unwrap().len(), 0);
}

#[test] // A2
fn sign_out_stops_for_rejected_changes_and_keeps_them() {
    let st = boot("a2");
    c(&st, "session.start", json!({}));
    st.with_writer(|c| Ok(c.execute("UPDATE outbox SET status='dead'", [])?)).unwrap();
    let e = st.call("auth.signOut", &json!({})).unwrap_err();
    assert_eq!((e.code.as_str(), &e.detail.unwrap()["unpushedOps"]), ("INVALID_ARGS", &json!(1)));
    assert_eq!(c(&st, "auth.check", json!({"sub": "someone-else"}))["unpushedOps"], 1);
    assert_eq!(c(&st, "sync.deadOps", json!({})).as_array().unwrap().len(), 1, "cancelling keeps the change");
    assert_eq!(st.count(&RowQuery::table("sessions")).unwrap(), 1);
    c(&st, "auth.signOut", json!({"force": true}));
    assert_eq!(st.count(&RowQuery::table("sessions")).unwrap(), 0);
}

#[test] // A3
fn undoing_a_deleted_set_restores_every_field_and_sends_it() {
    let st = boot("a3");
    let ex = bench(&st);
    let (_, b) = start(&st, &routine(&st, "A", &ex));
    let set = json!({"weightKg": 82.5, "reps": 5, "rir": 1, "rirMin": 1, "rirMax": 2, "rpe": 8.5, "note": "slow", "restSec": 95, "metricValues": {"m": 3}, "setType": "normal", "side": "left", "plannedRirMin": 1, "plannedRirMax": 2});
    let id = "bbbbbbbb-0000-4000-8000-000000000001";
    c(&st, "set.log", json!({"id": id, "sessionExerciseId": b["id"], "setNo": 0, "set": set}));
    let before = st.get("set_logs", id).unwrap().unwrap();
    c(&st, "set.delete", json!({"setId": id}));
    assert_eq!(c(&st, "session.spotlight", json!({"sessionExerciseId": b["id"]}))["block"]["sets"].as_array().unwrap().len(), 0);
    c(&st, "set.restore", json!({"setId": id}));
    let mut after = st.get("set_logs", id).unwrap().unwrap();
    after.insert("updatedAt".into(), before["updatedAt"].clone());
    assert_eq!(after, before);
    assert_eq!(c(&st, "session.spotlight", json!({"sessionExerciseId": b["id"]}))["block"]["sets"][0]["weightKg"], 82.5);
    // the server keeps a tombstone unless the write says deletedAt: null
    let last = st.with_reader(|c| outbox::list(c, "pending", 1000)).unwrap().pop().unwrap();
    assert_eq!((last.kind.as_str(), last.row_id.as_str()), ("patch", id));
    assert!(last.body.get("deletedAt").is_some_and(Value::is_null), "{:?}", last.body);
}

#[test] // A5
fn last_time_comes_before_the_routines_own_weight() {
    let st = boot("a5");
    c(&st, "prefs.update", json!({"patch": {"weightUnit": "kg"}}));
    let ex = bench(&st);
    let rid = routine(&st, "A", &ex);
    let row = |st: &Store| c(st, "today.get", json!({}))["suggestion"]["rows"][0]["loadKg"].clone();
    assert_eq!(row(&st), 60.0, "no history: his own target");
    let (s, b) = start(&st, &rid);
    assert!(b["prescription"].as_str().unwrap().ends_with("60 kg"), "{}", b["prescription"]);
    log(&st, &b, 0, Value::Null, 90.0);
    log(&st, &b, 1, Value::Null, 85.0);
    finish(&st, &s);
    assert_eq!(row(&st), 90.0);
    let (_, b) = start(&st, &rid);
    assert!(b["prescription"].as_str().unwrap().ends_with("last time 90 kg"), "{}", b["prescription"]);
    log(&st, &b, 0, Value::Null, 90.0);
    let p = c(&st, "session.spotlight", json!({"sessionExerciseId": b["id"]}))["block"]["prescription"].clone();
    assert!(p.as_str().unwrap().ends_with("last time 85 kg"), "the matching set: {p}");
}
