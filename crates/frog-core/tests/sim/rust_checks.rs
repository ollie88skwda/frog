//! Rust halves of the WP13 sim checks, against the REAL engine (SQLite store + sync engine) and a LOCAL Convex backend.
//! Run: `. <(bash tests/sim/backend.sh env); cargo test -p frog-core --features ureq-transport --test sim rust_ -- --test-threads=1`
//! tests/sim/run.ts runs this and reports each test under its sim id (S-RUST-OFF, ...).
#![cfg(feature = "ureq-transport")]
use frog_core::engine::{wiring, Engine};
use frog_core::store::{RowQuery, RowSource};
use frog_core::sync::convex::{ConvexClient, Kind};
use frog_core::sync::engine::{FixedToken, TokenError, TokenSource};
use frog_core::sync::stdhttp::StdHttp;
use frog_core::sync::transport::*;
use frog_core::sync::{SyncState, SyncStore};
use serde_json::{json, Value};
use std::process::Command;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::Arc;

static OFFLINE: AtomicBool = AtomicBool::new(false);
static CALLS: AtomicU32 = AtomicU32::new(0);
struct Net;
impl HttpTransport for Net {
    fn post(&self, u: &str, b: &str, body: &str, t: u64) -> Result<HttpResponse, TransportError> {
        CALLS.fetch_add(1, Ordering::SeqCst);
        if OFFLINE.load(Ordering::SeqCst) {
            return Err(TransportError { kind: TransportErrorKind::Offline, message: "airplane mode".into() });
        }
        StdHttp.post(u, b, body, t)
    }
}

fn url() -> String {
    std::env::var("CONVEX_URL").expect("CONVEX_URL (local backend): eval \"$(bash tests/sim/backend.sh env)\"")
}
fn root() -> std::path::PathBuf {
    std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../..")
}
fn mint(sub: &str, off: i64) -> String {
    let o = Command::new("bun").args(["crates/frog-core/tests/sync_support/helper.ts", "mint", sub, &off.to_string()]).current_dir(root()).output().unwrap();
    assert!(o.status.success(), "{}", String::from_utf8_lossy(&o.stderr));
    String::from_utf8(o.stdout).unwrap()
}
fn sub() -> String {
    format!("e2e-wp15-{}", &uuid()[..8])
}
fn uuid() -> String {
    frog_core::sync::memstore::uuid()
}
fn dir() -> std::path::PathBuf {
    std::env::temp_dir().join(format!("fm-wp15-sim-{}", uuid()))
}
fn wire() {
    OFFLINE.store(false, Ordering::SeqCst);
    *wiring().transport.lock().unwrap() = Some(Arc::new(Net));
    *wiring().server_url.lock().unwrap() = Some(url());
}
/// Opens a fresh engine for `sub`, signs in, runs the first sync (snapshot).
fn device(sub: &str) -> (Engine, std::path::PathBuf) {
    wire();
    let d = dir();
    let e = Engine::open(&d).unwrap();
    e.store.call("auth.signIn", &json!({"sub": sub})).unwrap();
    let st = e.sync_run(&mint(sub, 3600));
    assert_eq!(st["state"], "idle", "first sync: {st}");
    (e, d)
}
fn global_exercise(e: &Engine) -> String {
    e.store.find(&RowQuery::table("exercises").limit(1)).unwrap()[0]["id"].as_str().unwrap().to_string()
}
fn pending(e: &Engine) -> usize {
    e.store.unpushed_ops().unwrap() as usize
}
fn server(sub: &str, kind: Kind, path: &str, args: Value) -> Value {
    ConvexClient { base: &url(), http: &StdHttp, timeout_ms: 30_000 }.call(kind, path, args, &mint(sub, 3600)).unwrap_or_else(|e| panic!("{path}: {e}"))
}
fn server_rows(sub: &str, table: &str) -> Vec<Value> {
    server(sub, Kind::Query, "rows:find", json!({"table": table})).as_array().cloned().unwrap_or_default()
}
/// 1 session, 1 block, 3 sets through the real write methods.
fn log_workout(e: &Engine, ex: &str) -> (String, String) {
    let s = e.store.call("session.start", &json!({"title": "rust-sim"})).unwrap()["id"].as_str().unwrap().to_string();
    let b = e.store.call("session.addExercise", &json!({"sessionId": s, "exerciseId": ex})).unwrap().as_str().unwrap().to_string();
    for i in 1..=3 {
        e.store.call("set.log", &json!({"id": uuid(), "sessionExerciseId": b, "setNo": i, "set": {"weightKg": 100, "reps": 5}})).unwrap();
    }
    (s, b)
}

// ───────── S-RUST-OFF (row 1 Rust half) ─────────
#[test]
fn rust_s_rust_off() {
    let me = sub();
    let (e, d) = device(&me);
    let ex = global_exercise(&e);
    OFFLINE.store(true, Ordering::SeqCst);
    log_workout(&e, &ex);
    assert_eq!(pending(&e), 5, "session + block + 3 sets queued");
    let st = e.sync_run(&mint(&me, 3600));
    assert_eq!(st["state"], "offline");
    assert_eq!(pending(&e), 5, "offline sync keeps the outbox");
    OFFLINE.store(false, Ordering::SeqCst);
    e.sync_run(&mint(&me, 3600));
    assert_eq!(pending(&e), 0, "reconnect drains");
    assert_eq!((server_rows(&me, "sessions").len(), server_rows(&me, "session_exercises").len(), server_rows(&me, "set_logs").len()), (1, 1, 3));
    let _ = std::fs::remove_dir_all(d);
}

// ───────── S-RUST-TOKEN (row 8 Rust half): exactly one refresh + one retry ─────────
#[test]
fn rust_s_rust_token() {
    struct Once(String, String, AtomicU32);
    impl TokenSource for Once {
        fn token(&self) -> Result<String, TokenError> {
            Ok(if self.2.fetch_add(1, Ordering::SeqCst) == 0 { self.0.clone() } else { self.1.clone() })
        }
    }
    let me = sub();
    let (e, d) = device(&me);
    log_workout(&e, &global_exercise(&e));
    let t = Once(mint(&me, -100), mint(&me, 3600), AtomicU32::new(0));
    let r = e.sync.run(&t, true);
    assert_eq!((r.token_refreshes, t.2.load(Ordering::SeqCst)), (1, 2), "one refresh, token asked exactly twice");
    assert_eq!(pending(&e), 0);
    // FFI path: syncRun(jwt) cannot refresh (FixedToken): expired -> auth_required, outbox untouched
    log_workout(&e, &global_exercise(&e));
    let n = pending(&e);
    let st = e.sync_run(&mint(&me, -100));
    assert_eq!(st["state"], "auth_required");
    assert_eq!(pending(&e), n);
    let _ = std::fs::remove_dir_all(d);
}

// ───────── C-S3-RUST: sub != userId sends nothing ─────────
#[test]
fn rust_c_s3_rust() {
    let (a, b) = (sub(), sub());
    let (e, d) = device(&a);
    log_workout(&e, &global_exercise(&e));
    let n = pending(&e);
    let calls = CALLS.load(Ordering::SeqCst);
    let st = e.sync_run(&mint(&b, 3600));
    assert_eq!(st["state"], "auth_required");
    assert_eq!(st["lastError"]["code"], "USER_MISMATCH");
    assert_eq!(CALLS.load(Ordering::SeqCst), calls, "no network call");
    assert_eq!(pending(&e), n);
    assert_eq!(server_rows(&b, "sessions").len(), 0);
    let _ = std::fs::remove_dir_all(d);
}

// ───────── S-RUST-WIPE (row 11) ─────────
#[test]
fn rust_s_rust_wipe() {
    let me = sub();
    let (e, d) = device(&me);
    log_workout(&e, &global_exercise(&e));
    let err = e.store.call("auth.signOut", &json!({})).unwrap_err();
    assert_eq!((err.code.as_str(), err.kind.as_str()), ("INVALID_ARGS", "human"));
    assert_eq!(err.detail.unwrap()["unpushedOps"], 5);
    e.sync_run(&mint(&me, 3600));
    e.store.call("auth.signOut", &json!({})).unwrap();
    let own = |t: &str| e.store.find(&RowQuery::table(t).with_deleted()).unwrap().into_iter().filter(|r| !r["ownerId"].is_null()).count();
    assert!(own("sessions") + own("session_exercises") + own("set_logs") + own("exercises") == 0 && pending(&e) == 0);
    assert!(e.store.user_id().unwrap().is_none());
    assert_eq!(e.sync.status().state, SyncState::SignedOut);
    // next user sees none of it
    let other = sub();
    e.store.call("auth.signIn", &json!({"sub": other})).unwrap();
    assert_eq!(e.store.find(&RowQuery::table("sessions")).unwrap().len(), 0);
    let _ = std::fs::remove_dir_all(d);
}

// ───────── S-RUST-ORDER (M4): collapse keeps seq ─────────
#[test]
fn rust_s_rust_order() {
    let me = sub();
    let (e, d) = device(&me);
    let s = e.store.call("session.start", &json!({"title": "a"})).unwrap()["id"].as_str().unwrap().to_string();
    e.store.call("session.addExercise", &json!({"sessionId": s, "exerciseId": global_exercise(&e)})).unwrap();
    e.store.call("session.update", &json!({"sessionId": s, "patch": {"title": "renamed"}})).unwrap();
    let ops = e.sync_store.next_ops(0, 100).unwrap();
    assert_eq!(ops.len(), 2, "rename collapsed into the pending session put");
    assert!(ops[0].table == "sessions" && ops[0].seq < ops[1].seq, "parent put still ahead of its child");
    e.sync_run(&mint(&me, 3600));
    assert_eq!(pending(&e), 0, "no PARENT_MISSING / dead ops");
    assert_eq!(server_rows(&me, "sessions")[0]["title"], "renamed");
    let _ = std::fs::remove_dir_all(d);
}

// ───────── C-S4: offline start-from-routine snapshot == server startFromRoutine ─────────
#[test]
fn rust_c_s4() {
    let me = sub();
    let (e, d) = device(&me);
    let ex = global_exercise(&e);
    let rid = uuid();
    e.store
        .call(
            "routine.create",
            &json!({"input": {"id": rid, "name": "C-S4", "exercises": [{"exerciseId": ex, "orderIndex": 0, "sets": [
                {"setNo": 1, "setType": "normal", "targetWeightKg": 80, "targetReps": 6, "targetRepsMax": 8, "targetRirMin": 2, "targetRirMax": 3},
                {"setNo": 2, "setType": "normal", "targetWeightKg": 80, "targetReps": 6}]}]}}),
        )
        .unwrap();
    let local = e.store.call("session.startFromRoutine", &json!({"routineId": rid})).unwrap();
    e.sync_run(&mint(&me, 3600)); // routine graph + local session reach the server
    let sid = uuid();
    server(&me, Kind::Mutation, "sessions:startFromRoutine", json!({"id": sid, "routineId": rid}));
    let lsid = local["id"].as_str().unwrap();
    let pick = |r: &Value| {
        let mut m = serde_json::Map::new();
        for k in ["exerciseId", "orderIndex", "plannedSets", "plannedLoadKg", "plannedRepsMin", "plannedRepsMax", "plannedRirMin", "plannedRirMax", "plannedIsDeload", "snapshotSource"] {
            m.insert(k.into(), match r.get(k) { Some(Value::Number(n)) => json!(n.as_f64()), Some(v) => v.clone(), None => Value::Null });
        }
        Value::Object(m)
    };
    let srv: Vec<Value> = server_rows(&me, "session_exercises").iter().filter(|b| b["sessionId"] == sid.as_str()).map(pick).collect();
    let loc: Vec<Value> = e.store.find(&RowQuery::table("session_exercises").eq("sessionId", lsid)).unwrap().into_iter().map(|r| pick(&Value::Object(r))).collect();
    assert_eq!(srv.len(), 1);
    assert_eq!(loc, srv, "local snapshot == server snapshot");
    let _ = std::fs::remove_dir_all(d);
}

// ───────── C-M2: schema v1 -> v2 keeps data and outbox (real store, real sync reads after migrating) ─────────
#[test]
fn rust_c_m2() {
    use frog_core::store::db::OpenOpts;
    use frog_core::store::schema::Migration;
    use frog_core::store::Store;
    static V2: &[Migration] = &[Migration { version: 1, sql: include_str!("../../migrations/0001_init.sql") }, Migration { version: 2, sql: "ALTER TABLE sessions ADD COLUMN extra TEXT;" }];
    wire();
    let d = dir();
    let id = {
        let s = Store::open(&d, OpenOpts::default()).unwrap();
        s.call("auth.signIn", &json!({"sub": "e2e-wp15-mig"})).unwrap();
        s.call("session.start", &json!({"title": "keep"})).unwrap()["id"].as_str().unwrap().to_string()
    };
    let s = Arc::new(Store::open(&d, OpenOpts { migrations: V2, ..OpenOpts::default() }).unwrap());
    assert_eq!(s.get("sessions", &id).unwrap().unwrap()["title"], "keep");
    assert_eq!(s.unpushed_ops().unwrap(), 1, "outbox kept");
    assert!(s.schema().table("sessions").unwrap().has("extra"));
    let _ = std::fs::remove_dir_all(d);
}

// ───────── C-M1 (Rust half): widget queue imports once, lb -> kg ─────────
#[test]
fn rust_c_m1() {
    let me = sub();
    let (e, d) = device(&me);
    let (_, b) = log_workout(&e, &global_exercise(&e));
    e.sync_run(&mint(&me, 3600));
    let w = uuid();
    let q = json!([{"id": w, "sessionId": "x", "seId": b, "setNo": 9, "weight": 100.0, "reps": 5, "unit": "lb", "setType": "normal", "loggedAt": 1_700_000_000_000i64 as f64}]).to_string();
    let r1 = e.import_widget_pending(&q).unwrap();
    assert_eq!((r1["imported"].as_u64(), r1["remainingJson"].as_str()), (Some(1), Some("[]")));
    let r2 = e.import_widget_pending(&q).unwrap();
    assert_eq!((r2["imported"].as_u64(), r2["already"].as_u64()), (Some(0), Some(1)), "once");
    let row = e.store.get("set_logs", &w).unwrap().unwrap();
    assert!((row["weightKg"].as_f64().unwrap() - 100.0 * 0.45359237).abs() < 1e-9);
    e.sync_run(&mint(&me, 3600));
    assert_eq!(pending(&e), 0);
    assert_eq!(server_rows(&me, "set_logs").iter().filter(|r| r["id"] == w.as_str()).count(), 1);
    let _ = FixedToken("".into());
    let _ = std::fs::remove_dir_all(d);
}

/// Cold boot (fresh dir: migrations + seed import + warm-up) and warm boot (existing DB), engine facade only.
#[test]
#[ignore]
fn rust_boot_ms() {
    let d = dir();
    let t = std::time::Instant::now();
    let e = Engine::open(&d).unwrap();
    let cold = t.elapsed().as_secs_f64() * 1000.0;
    drop(e);
    let t = std::time::Instant::now();
    let _e = Engine::open(&d).unwrap();
    println!("BOOT_MS cold(first-ever) {cold:.1} warm {:.1}", t.elapsed().as_secs_f64() * 1000.0);
    let _ = std::fs::remove_dir_all(d);
}
