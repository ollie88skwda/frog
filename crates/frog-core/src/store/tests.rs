//! WP1 unit checks, one per behavior. Bench lives in `bench` (ignored; run in release).
use super::db::{OpenOpts, Store};
use super::read::{RowQuery, RowSource};
use serde_json::{json, Value};
use std::sync::Arc;

fn tmp(name: &str) -> std::path::PathBuf {
    let d = std::env::temp_dir().join(format!("frog-wp1-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&d);
    d
}
fn open(name: &str) -> Store {
    Store::open(&tmp(name), OpenOpts::default()).unwrap()
}
fn signed(name: &str, user: &str) -> Store {
    let s = open(name);
    s.call("auth.signIn", &json!({"sub": user})).unwrap();
    s
}
fn ex(s: &Store) -> String {
    s.find(&RowQuery::table("exercises").limit(1)).unwrap()[0]["id"].as_str().unwrap().to_string()
}
fn outbox(s: &Store) -> Vec<super::outbox::Op> {
    s.with_reader(|c| super::outbox::list(c, "pending", 1000)).unwrap()
}
const U: &str = "user_A";

/// Test-only helper: seed script `cargo test -p frog-core build_seed_file -- --ignored` regenerates migrations/seed.sqlite.
#[test]
#[ignore]
fn build_seed_file() {
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR"));
    let n = super::seed::build_seed(&root.join("../../scripts/convex/global-seed.json"), &root.join("migrations/seed.sqlite")).unwrap();
    assert_eq!(n, 889 + 7 + 867);
}

#[test]
fn seed_imported_on_first_open_and_survives_reopen() {
    let s = open("seed");
    assert_eq!(s.count(&RowQuery::table("exercises").with_deleted()).unwrap(), 889);
    assert_eq!(s.count(&RowQuery::table("metrics")).unwrap(), 7);
    assert_eq!(s.count(&RowQuery::table("machine_catalog")).unwrap(), 867);
    let dir = s.path().parent().unwrap().to_path_buf();
    drop(s);
    let s2 = Store::open(&dir, OpenOpts::default()).unwrap();
    assert_eq!(s2.count(&RowQuery::table("exercises").with_deleted()).unwrap(), 889, "no duplicate import");
}

#[test]
fn write_without_user_is_no_user() {
    let s = open("nouser");
    let e = s.call("session.start", &json!({})).unwrap_err();
    assert_eq!(e.code, "NO_USER");
    assert_eq!(e.op, "session.start");
}

#[test]
fn set_log_is_idempotent_and_collapses_in_place_m4() {
    let s = signed("m4", U);
    let e = ex(&s);
    let sess = s.call("session.start", &json!({"id": "11111111-1111-4111-8111-111111111111"})).unwrap();
    let sid = sess["id"].as_str().unwrap();
    let be = s.call("session.addExercise", &json!({"sessionId": sid, "exerciseId": e, "id": "22222222-2222-4222-8222-222222222222"})).unwrap();
    let seid = be.as_str().unwrap();
    s.call("set.log", &json!({"id": "33333333-3333-4333-8333-333333333333", "sessionExerciseId": seid, "setNo": 0, "set": {"weightKg": 100, "reps": 5}})).unwrap();
    // rename session AFTER its child ops exist: session put must keep its seq (before block put)
    s.call("session.update", &json!({"sessionId": sid, "patch": {"title": "Push"}})).unwrap();
    // replay same set id with new reps: no duplicate, one pending op for the row
    s.call("set.log", &json!({"id": "33333333-3333-4333-8333-333333333333", "sessionExerciseId": seid, "setNo": 0, "set": {"weightKg": 100, "reps": 6}})).unwrap();
    s.call("session.addExercise", &json!({"sessionId": sid, "exerciseId": e, "id": "22222222-2222-4222-8222-222222222222"})).unwrap();
    assert_eq!(s.count(&RowQuery::table("set_logs")).unwrap(), 1);
    assert_eq!(s.count(&RowQuery::table("session_exercises")).unwrap(), 1);
    let ops = outbox(&s);
    let tbls: Vec<&str> = ops.iter().map(|o| o.table.as_str()).collect();
    assert_eq!(tbls, ["sessions", "session_exercises", "set_logs"], "parent never behind child: {tbls:?}");
    assert_eq!(ops[0].kind, "put");
    assert_eq!(ops[0].body["title"], "Push", "edit merged into the original put");
    assert_eq!(ops[2].body["reps"], 6.0);
    assert!(ops.iter().all(|o| o.user_id == U), "B1: every op stamped");
}

#[test]
fn delete_cascades_and_never_collapses_into_put() {
    let s = signed("del", U);
    let e = ex(&s);
    let sid = s.call("session.start", &json!({})).unwrap()["id"].as_str().unwrap().to_string();
    let seid = s.call("session.addExercise", &json!({"sessionId": sid, "exerciseId": e})).unwrap();
    s.call("set.log", &json!({"id": "44444444-4444-4444-8444-444444444444", "sessionExerciseId": seid, "setNo": 0, "set": {"reps": 3}})).unwrap();
    s.call("session.delete", &json!({"sessionId": sid})).unwrap();
    assert_eq!(s.count(&RowQuery::table("set_logs")).unwrap(), 0);
    assert_eq!(s.count(&RowQuery::table("set_logs").with_deleted()).unwrap(), 1, "tombstone kept for sync");
    let ops = outbox(&s);
    assert_eq!(ops.iter().filter(|o| o.kind == "delete").count(), 3);
}

#[test]
fn missing_parent_is_parent_missing_and_changes_nothing() {
    let s = signed("fk", U);
    let e = s.call("session.addExercise", &json!({"sessionId": "nope", "exerciseId": ex(&s)})).unwrap_err();
    assert_eq!(e.code, "PARENT_MISSING");
    assert_eq!(outbox(&s).len(), 0);
}

#[test]
fn user_change_wipes_everything_and_reseeds_b1() {
    let s = signed("wipe", U);
    s.call("session.start", &json!({})).unwrap();
    assert_eq!(s.call("auth.check", &json!({"sub": "user_B"})).unwrap()["mismatch"], true);
    assert_eq!(s.call("auth.check", &json!({"sub": "user_B"})).unwrap()["unpushedOps"], 1);
    let r = s.call("auth.signIn", &json!({"sub": "user_B"})).unwrap();
    assert_eq!(r["wiped"], true);
    assert_eq!(s.count(&RowQuery::table("sessions")).unwrap(), 0);
    assert_eq!(outbox(&s).len(), 0, "user A ops are gone, can never be pushed as B");
    assert_eq!(s.count(&RowQuery::table("exercises").with_deleted()).unwrap(), 889, "seed re-imported");
    assert_eq!(s.user_id().unwrap().as_deref(), Some("user_B"));
}

#[test]
fn sign_out_refuses_with_unpushed_ops_unless_forced() {
    let s = signed("signout", U);
    s.call("session.start", &json!({})).unwrap();
    let e = s.call("auth.signOut", &json!({})).unwrap_err();
    assert_eq!(e.code, "INVALID_ARGS");
    assert_eq!(e.detail.unwrap()["unpushedOps"], 1);
    let r = s.call("auth.signOut", &json!({"force": true})).unwrap();
    assert_eq!(r["droppedOps"], 1);
    assert!(s.user_id().unwrap().is_none());
}

#[test]
fn reads_use_separate_connection_while_writer_is_busy() {
    let s = Arc::new(signed("rw", U));
    s.call("session.start", &json!({})).unwrap();
    let held = s.writer.lock().unwrap(); // writer connection busy (as during a snapshot page)
    let t = std::time::Instant::now();
    let n = s.count(&RowQuery::table("sessions")).unwrap();
    assert_eq!(n, 1);
    assert!(t.elapsed().as_millis() < 50, "read must not wait for the writer");
    drop(held);
}

#[test]
fn change_event_per_commit_and_widget_source() {
    let s = signed("evt", U);
    let log = Arc::new(std::sync::Mutex::new(vec![]));
    let l2 = log.clone();
    s.on_change(Arc::new(move |e| l2.lock().unwrap().push((e.tables.clone(), e.source))));
    let first = s.call("session.start", &json!({})).unwrap();
    s.call_widget("session.start", &json!({"id": first["id"]})).unwrap(); // a replay writes nothing
    let _ = s.call_widget("session.start", &json!({})); // refused: one open workout
    s.call_widget("session.update", &json!({"sessionId": first["id"], "patch": {"title": "w"}})).unwrap();
    let _ = s.call("session.addExercise", &json!({"sessionId": "nope", "exerciseId": "x"}));
    let v = log.lock().unwrap().clone();
    assert_eq!(v, vec![(vec!["sessions".to_string()], "local"), (vec!["sessions".to_string()], "widget")], "failed write emits nothing");
}

#[test]
fn migration_v1_to_v2_keeps_rows_and_outbox_c_m2() {
    const V2: &[super::schema::Migration] = &[
        super::schema::Migration { version: 1, sql: include_str!("../../migrations/0001_init.sql") },
        super::schema::Migration { version: 2, sql: "ALTER TABLE sessions ADD COLUMN extra TEXT;" },
    ];
    let dir = tmp("mig");
    {
        let s = Store::open(&dir, OpenOpts::default()).unwrap();
        s.call("auth.signIn", &json!({"sub": U})).unwrap();
        s.call("session.start", &json!({"id": "55555555-5555-4555-8555-555555555555", "title": "keep"})).unwrap();
    }
    let s = Store::open(&dir, OpenOpts { migrations: V2, ..OpenOpts::default() }).unwrap();
    let v: i64 = s.with_reader(|c| Ok(c.query_row("PRAGMA user_version", [], |r| r.get(0))?)).unwrap();
    assert_eq!(v, 2);
    assert_eq!(s.get("sessions", "55555555-5555-4555-8555-555555555555").unwrap().unwrap()["title"], "keep");
    assert_eq!(outbox(&s).len(), 1);
    assert_eq!(s.user_id().unwrap().as_deref(), Some(U));
    assert!(s.schema().table("sessions").unwrap().has("extra"));
}

#[test]
fn failed_migration_is_atomic_and_reported() {
    const BAD: &[super::schema::Migration] = &[
        super::schema::Migration { version: 1, sql: include_str!("../../migrations/0001_init.sql") },
        super::schema::Migration { version: 2, sql: "ALTER TABLE sessions ADD COLUMN ok1 TEXT; ALTER TABLE nope ADD COLUMN x TEXT;" },
    ];
    let dir = tmp("badmig");
    drop(Store::open(&dir, OpenOpts::default()).unwrap());
    let e = Store::open(&dir, OpenOpts { migrations: BAD, ..OpenOpts::default() }).err().unwrap();
    assert_eq!(e.code, "MIGRATION_FAILED");
    let s = Store::open(&dir, OpenOpts::default()).unwrap();
    assert!(!s.schema().table("sessions").unwrap().has("ok1"), "rolled back");
}

#[test]
fn dirty_merge_keeps_queued_fields_over_newer_server_row() {
    let s = signed("merge", U);
    let sid = s.call("session.start", &json!({"title": "mine"})).unwrap()["id"].as_str().unwrap().to_string();
    let seqs: Vec<i64> = outbox(&s).iter().map(|o| o.seq).collect();
    s.with_writer(|c| super::outbox::ack(c, &seqs).map(|_| ())).unwrap(); // the put reached the server
    s.call("session.update", &json!({"sessionId": sid, "patch": {"notes": "n"}})).unwrap();
    let local = s.get("sessions", &sid).unwrap().unwrap();
    let mut srv = s.get("sessions", &sid).unwrap().unwrap();
    srv.insert("title".into(), json!("web title"));
    srv.insert("pausedMs".into(), json!(777));
    srv.insert("updatedAt".into(), json!(local["updatedAt"].as_f64().unwrap() + 10_000.0));
    srv.insert("notes".into(), Value::Null);
    s.apply_server_rows("sessions", &[srv]).unwrap();
    let m = s.get("sessions", &sid).unwrap().unwrap();
    assert_eq!(m["pausedMs"], 777, "server field taken");
    assert_eq!(m["notes"], "n", "queued field re-applied");
    assert_eq!(m["title"], "web title", "unqueued field: server wins");
}

#[test]
fn full_write_surface_runs_against_store() {
    let s = signed("surface", U);
    let e = ex(&s);
    // exercise create/update/fork/readonly/type-lock
    let c = s.call("exercise.create", &json!({"input": {"name": "My Curl", "exerciseType": "weight_reps"}})).unwrap();
    assert_eq!(c["isCustom"], true);
    let seed_ex = e.clone();
    assert_eq!(s.call("exercise.update", &json!({"id": seed_ex, "patch": {"notes": "x"}})).unwrap_err().code, "READONLY_ROW");
    let f = s.call("exercise.fork", &json!({"id": seed_ex, "patch": {"name": "Forked"}})).unwrap();
    assert_eq!(f["name"], "Forked");
    // session with block + set, then type lock
    let sid = s.call("session.start", &json!({})).unwrap()["id"].as_str().unwrap().to_string();
    let cid = c["id"].as_str().unwrap();
    let seid = s.call("session.addExercise", &json!({"sessionId": sid, "exerciseId": cid})).unwrap();
    s.call("set.log", &json!({"id": "66666666-6666-4666-8666-666666666666", "sessionExerciseId": seid, "setNo": 0, "set": {"weightKg": 20, "reps": 10}})).unwrap();
    assert_eq!(s.call("exercise.update", &json!({"id": cid, "patch": {"exerciseType": "duration"}})).unwrap_err().code, "TYPE_LOCKED");
    s.call("exercise.update", &json!({"id": cid, "patch": {"laterality": "unilateral"}})).unwrap();
    assert_eq!(s.count(&RowQuery::table("set_logs")).unwrap(), 2, "unilateral conversion adds right twin");
    // routine create -> startFromRoutine builds snapshot blocks -> finish updates routine values
    let r = s.call("routine.create", &json!({"input": {"name": "Pull", "exercises": [{"exerciseId": cid, "orderIndex": 0, "sets": [{"setNo": 0, "targetReps": 8, "targetWeightKg": 20}]}]}})).unwrap();
    s.call("session.finish", &json!({"sessionId": sid})).unwrap();
    let rs = s.call("session.startFromRoutine", &json!({"routineId": r["id"]})).unwrap();
    let b = s.find(&RowQuery::table("session_exercises").eq("sessionId", rs["id"].as_str().unwrap())).unwrap();
    assert_eq!(b.len(), 1);
    assert_eq!(b[0]["plannedRepsMin"], 8);
    assert_eq!(b[0]["plannedSets"], 1);
    s.call("set.log", &json!({"id": "77777777-7777-4777-8777-777777777777", "sessionExerciseId": b[0]["id"], "setNo": 0, "set": {"weightKg": 25, "reps": 8}})).unwrap();
    let fin = s.call("session.finish", &json!({"sessionId": rs["id"], "input": {"title": " Pull day "}})).unwrap();
    assert_eq!(fin["routineUpdated"], true);
    let rset = s.find(&RowQuery::table("routine_sets").eq("setNo", 0.0)).unwrap();
    assert_eq!(rset[0]["targetWeightKg"], 25);
    // folders, move, duplicate, reorder, delete
    let fo = s.call("routine.createFolder", &json!({"name": "A"})).unwrap();
    s.call("routine.move", &json!({"routineId": r["id"], "folderId": fo["id"]})).unwrap();
    let d = s.call("routine.duplicate", &json!({"routineId": r["id"]})).unwrap();
    assert_eq!(d["name"], "Pull (copy)");
    s.call("routine.deleteFolder", &json!({"id": fo["id"]})).unwrap();
    assert!(s.get("routines", r["id"].as_str().unwrap()).unwrap().unwrap()["folderId"].is_null());
    s.call("routine.update", &json!({"routineId": d["id"], "input": {"name": "Dup2", "exercises": []}})).unwrap();
    // prefs, measurement upsert by date, favorites/units natural-key upserts, conditions, programs
    s.call("prefs.update", &json!({"patch": {"weightUnit": "lb"}})).unwrap();
    s.call("prefs.update", &json!({"patch": {"displayName": "Ollie"}})).unwrap();
    assert_eq!(s.count(&RowQuery::table("user_prefs")).unwrap(), 1);
    s.call("measure.upsert", &json!({"measuredOn": "2026-12-01", "patch": {"bodyweightKg": 80}})).unwrap();
    s.call("measure.upsert", &json!({"measuredOn": "2026-12-01", "patch": {"waistCm": 80}})).unwrap();
    assert_eq!(s.count(&RowQuery::table("measurements")).unwrap(), 1);
    s.call("exercise.setFavorite", &json!({"exerciseId": cid, "favorite": true})).unwrap();
    s.call("exercise.setFavorite", &json!({"exerciseId": cid, "favorite": false})).unwrap();
    assert_eq!(s.count(&RowQuery::table("exercise_favorites")).unwrap(), 1);
    s.call("exercise.setUnit", &json!({"exerciseId": cid, "unit": "lb"})).unwrap();
    s.call("exercise.setExcluded", &json!({"exerciseId": cid, "excluded": true})).unwrap();
    assert_eq!(s.count(&RowQuery::table("exercise_prefs")).unwrap(), 1);
    s.call("condition.setTracked", &json!({"metricId": "00000000-0000-4000-8000-0000000000a1", "tracked": false})).unwrap();
    let fid = s.call("routine.createFolder", &json!({"name": "P"})).unwrap()["id"].clone();
    let p1 = s.call("program.create", &json!({"source": "generated", "folderId": fid})).unwrap();
    let p2 = s.call("program.create", &json!({"source": "generated", "folderId": fid})).unwrap();
    assert_eq!(s.find(&RowQuery::table("programs").eq("active", true)).unwrap().len(), 1);
    s.call("program.setActive", &json!({"programId": p1["id"], "active": true})).unwrap();
    assert_eq!(s.find(&RowQuery::table("programs").eq("active", true)).unwrap()[0]["id"], p1["id"]);
    s.call("program.delete", &json!({"programId": p2["id"]})).unwrap();
    // machines + metrics + coach + import + sleep
    let m = s.call("machine.create", &json!({"input": {"name": "Hammer"}})).unwrap();
    s.call("exercise.update", &json!({"id": cid, "patch": {"machineId": m["id"]}})).unwrap();
    s.call("machine.delete", &json!({"id": m["id"]})).unwrap();
    assert!(s.get("exercises", cid).unwrap().unwrap()["machineId"].is_null());
    let mt = s.call("metric.create", &json!({"input": {"name": "Mood", "type": "scale", "scope": "session"}})).unwrap();
    s.call("metric.setExercises", &json!({"metricId": mt["id"], "exerciseIds": [cid]})).unwrap();
    s.call("metric.delete", &json!({"id": mt["id"]})).unwrap();
    let ce = json!({"input": {"suggestionId": "s1", "ruleId": "r1", "state": "accepted"}, "id": "88888888-8888-4888-8888-888888888888"});
    s.call("coach.record", &ce).unwrap();
    s.call("coach.record", &ce).unwrap();
    assert_eq!(s.count(&RowQuery::table("coach_events")).unwrap(), 1);
    let imp = json!({"sessions": [{"title": "old", "startedAt": 1_600_000_000_000.0, "endedAt": null, "exercises": [{"name": "Brand New Lift", "sets": [{"weightKg": 50, "reps": 5, "side": "left", "setNo": 1}, {"weightKg": 50, "reps": 5, "side": "right", "setNo": 1}]}]}]});
    assert_eq!(s.call("import.sessions", &imp).unwrap()["setsImported"], 1);
    assert_eq!(s.call("import.sessions", &imp).unwrap()["sessionsSkipped"], 1, "idempotent by startedAt");
    s.call("session.update", &json!({"sessionId": rs["id"], "patch": {"conditionValues": {}, "startedAt": 1_700_000_000_000.0}})).unwrap();
    s.set_locale("UTC", 1).unwrap();
    assert_eq!(s.call("condition.applySleep", &json!({"sleepHoursByDate": {"2023-11-14": 7.5}})).unwrap(), 1);
    // media + delete block/set + exercise delete
    s.call("media.clear", &json!({"target": "exercise", "id": cid})).unwrap();
    s.call("set.update", &json!({"setId": "66666666-6666-4666-8666-666666666666", "patch": {"reps": 12}})).unwrap();
    s.call("set.delete", &json!({"setId": "66666666-6666-4666-8666-666666666666"})).unwrap();
    s.call("session.deleteBlock", &json!({"sessionExerciseId": seid})).unwrap();
    s.call("exercise.delete", &json!({"id": cid})).unwrap();
    // every op carries the user; unknown method is a clean error
    assert!(outbox(&s).iter().all(|o| o.user_id == U));
    assert_eq!(s.call("nope.x", &json!({})).unwrap_err().code, "UNKNOWN_METHOD");
    let env: Value = serde_json::from_str(&s.call_json("session.start", "{\"title\":\"j\"}")).unwrap();
    assert_eq!(env["ok"], true);
}

#[test]
fn dead_ops_listed_retried_discarded() {
    let s = signed("dead", U);
    s.call("session.start", &json!({})).unwrap();
    s.with_writer(|c| Ok(c.execute("UPDATE outbox SET status='dead'", [])?)).unwrap();
    assert_eq!(s.call("sync.deadOps", &json!({})).unwrap().as_array().unwrap().len(), 1);
    assert_eq!(s.call("sync.retryDead", &json!({})).unwrap()["requeued"], 1);
    s.with_writer(|c| Ok(c.execute("UPDATE outbox SET status='dead'", [])?)).unwrap();
    assert_eq!(s.call("sync.discardDead", &json!({})).unwrap()["discarded"], 1);
}

#[test]
#[ignore]
fn bench_log_set_21k() {
    let s = signed("bench", U);
    let e = ex(&s);
    // synthetic 21k-set history: 1000 sessions x 6 blocks x 3.5 sets, bulk-loaded in one txn
    s.with_writer(|c| {
        let tx = c.transaction()?;
        let mut n = 0usize;
        {
            let mut ss = tx.prepare("INSERT INTO sessions(id,createdAt,updatedAt,ownerId,startedAt,endedAt,pausedMs) VALUES(?1,?2,?2,?3,?2,?2,0)")?;
            let mut sb = tx.prepare("INSERT INTO session_exercises(id,createdAt,updatedAt,ownerId,sessionId,exerciseId,orderIndex) VALUES(?1,?2,?2,?3,?4,?5,?6)")?;
            let mut sl = tx.prepare("INSERT INTO set_logs(id,createdAt,updatedAt,ownerId,sessionExerciseId,setNo,setType,weightKg,reps,completed) VALUES(?1,?2,?2,?3,?4,?5,'normal',80,8,1)")?;
            for i in 0..1000 {
                let t = 1_500_000_000_000f64 + i as f64 * 86_400_000.0;
                ss.execute(rusqlite::params![format!("s{i}"), t, U])?;
                for b in 0..6 {
                    let bid = format!("b{i}-{b}");
                    sb.execute(rusqlite::params![bid, t, U, format!("s{i}"), e, b])?;
                    for k in 0..(if b % 2 == 0 { 4 } else { 3 }) {
                        sl.execute(rusqlite::params![format!("l{n}"), t, U, bid, k])?;
                        n += 1;
                    }
                }
            }
        }
        tx.commit()?;
        eprintln!("synthetic sets: {n}");
        Ok(())
    })
    .unwrap();
    // cold first log: new store handle on the existing file (page cache cold for this process), warm-up included in open, not in the log
    let dir = s.path().parent().unwrap().to_path_buf();
    drop(s);
    let s = Store::open(&dir, OpenOpts::default()).unwrap();
    let sid = s.call("session.start", &json!({})).unwrap()["id"].as_str().unwrap().to_string();
    let seid = s.call("session.addExercise", &json!({"sessionId": sid, "exerciseId": e})).unwrap().as_str().unwrap().to_string();
    let t = std::time::Instant::now();
    s.call("set.log", &json!({"id": "99999999-0000-4000-8000-000000000000", "sessionExerciseId": seid, "setNo": 0, "set": {"weightKg": 100, "reps": 5}})).unwrap();
    let cold = t.elapsed();
    let mut v = vec![];
    for i in 1..=500 {
        let t = std::time::Instant::now();
        s.call("set.log", &json!({"id": format!("99999999-0000-4000-8000-{:012}", i), "sessionExerciseId": seid, "setNo": i, "set": {"weightKg": 100, "reps": 5}})).unwrap();
        v.push(t.elapsed().as_secs_f64() * 1000.0);
    }
    v.sort_by(|a, b| a.partial_cmp(b).unwrap());
    eprintln!("BENCH open_warmup_ms={} cold_first_log_ms={:.3} log_p50_ms={:.3} log_p95_ms={:.3} log_max_ms={:.3}", s.warmup_ms, cold.as_secs_f64() * 1000.0, v[250], v[475], v[499]);
    assert!(cold.as_secs_f64() * 1000.0 < 16.0);
    assert!(v[475] < 4.0);
}

#[test]
fn reorder_blocks_patches_only_changed_rows_and_rejects_foreign_ids() {
    let s = signed("reorder", U);
    let e = ex(&s);
    let sid = s.call("session.start", &json!({})).unwrap()["id"].as_str().unwrap().to_string();
    s.call("session.finish", &json!({"sessionId": sid})).unwrap();
    let other = s.call("session.start", &json!({})).unwrap()["id"].as_str().unwrap().to_string();
    let b: Vec<String> = (0..3).map(|_| s.call("session.addExercise", &json!({"sessionId": sid, "exerciseId": e})).unwrap().as_str().unwrap().to_string()).collect();
    let foreign = s.call("session.addExercise", &json!({"sessionId": other, "exerciseId": e})).unwrap();
    let err = s.call("session.reorderBlocks", &json!({"sessionId": sid, "ids": [foreign]})).unwrap_err();
    assert_eq!(err.code, "INVALID_ARGS");
    // b2 first; b0,b1 unlisted keep relative order after it
    s.call("session.reorderBlocks", &json!({"sessionId": sid, "ids": [b[2]]})).unwrap();
    let order: Vec<String> = s.find(&RowQuery::table("session_exercises").eq("sessionId", sid.as_str()).asc("orderIndex")).unwrap().iter().map(|r| r["id"].as_str().unwrap().to_string()).collect();
    assert_eq!(order, [b[2].clone(), b[0].clone(), b[1].clone()]);
    // all three rows moved; replaying the same order is a no-op (no new outbox rows)
    let n = outbox(&s).len();
    s.call("session.reorderBlocks", &json!({"sessionId": sid, "ids": [b[2], b[0], b[1]]})).unwrap();
    assert_eq!(outbox(&s).len(), n, "unchanged rows enqueue nothing");
}

#[test]
fn set_log_fallback_prefill_mirrors_real_view_fields() {
    let s = signed("pfsrc", U);
    let e = ex(&s);
    let sid = s.call("session.start", &json!({})).unwrap()["id"].as_str().unwrap().to_string();
    let seid = s.call("session.addExercise", &json!({"sessionId": sid, "exerciseId": e})).unwrap();
    let r = s.call("set.log", &json!({"id": "55555555-5555-4555-8555-555555555555", "sessionExerciseId": seid, "setNo": 0, "set": {"durationSec": 30, "rir": 2}})).unwrap();
    let p = &r["block"]["prefill"];
    assert_eq!(p["source"], "last-set", "a set was just logged, so it is the source");
    assert_eq!(p["rirSource"], "session", "rir came from the set logged this session");
    assert_eq!(p["durationSec"], 30.0);
}
