//! WP3 end-to-end checks against a LOCAL Convex backend running convex/sync.ts with TEST_JWKS.
//! Run: see crates/frog-core/tests/sync_support/README.md
//!   . /tmp/<be>/env.sh && cargo test -p frog-core --features ureq-transport --test sync_e2e -- --test-threads=1
use frog_core::sync::convex::{ConvexClient, Kind};
use frog_core::sync::engine::*;
use frog_core::sync::memstore::uuid;
#[path = "sync_support/sqlstore.rs"]
mod sqlstore;
use sqlstore::TStore as MemStore; // WP15: the same checks, run against the SQLite-backed SyncStore
use frog_core::sync::stdhttp::StdHttp;
use frog_core::sync::store::*;
use frog_core::sync::transport::*;
use frog_core::sync::{SyncState, widget};
use serde_json::{json, Value};
use std::process::Command;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::{Arc, Mutex};

fn url() -> String {
    std::env::var("CONVEX_URL").expect("CONVEX_URL (local backend) required, see sync_support/README.md")
}
fn root() -> std::path::PathBuf {
    std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../..")
}
fn helper(args: &[&str]) -> String {
    let o = Command::new("bun").arg("crates/frog-core/tests/sync_support/helper.ts").args(args).current_dir(root()).output().unwrap();
    assert!(o.status.success(), "helper {args:?}: {}", String::from_utf8_lossy(&o.stderr));
    String::from_utf8(o.stdout).unwrap()
}
fn sub() -> String {
    format!("e2e-wp3-{}", &uuid()[..8])
}
fn mint(sub: &str, off: i64) -> String {
    helper(&["mint", sub, &off.to_string()])
}
fn counts(sub: &str) -> Value {
    serde_json::from_str(&helper(&["counts", sub])).unwrap()
}

/// Transport wrapper: offline switch, call log, optional hook before a call.
struct Net {
    inner: StdHttp,
    offline: AtomicBool,
    log: Mutex<Vec<String>>, // "path[:table]"
    hook: Mutex<Option<Box<dyn FnMut(&str) + Send>>>,
    calls: AtomicU32,
}
impl Net {
    fn new() -> Arc<Self> {
        Arc::new(Self { inner: StdHttp, offline: AtomicBool::new(false), log: Mutex::new(vec![]), hook: Mutex::new(None), calls: AtomicU32::new(0) })
    }
}
impl HttpTransport for Net {
    fn post(&self, u: &str, b: &str, body: &str, t: u64) -> Result<HttpResponse, TransportError> {
        self.calls.fetch_add(1, Ordering::SeqCst);
        if self.offline.load(Ordering::SeqCst) {
            return Err(TransportError { kind: TransportErrorKind::Offline, message: "airplane mode".into() });
        }
        let v: Value = serde_json::from_str(body).unwrap();
        let path = v["path"].as_str().unwrap_or("").to_string();
        let tag = match v["args"]["table"].as_str() {
            Some(t) => format!("{path}:{t}{}", if v["args"]["global"] == true { ":g" } else { "" }),
            None => path.clone(),
        };
        self.log.lock().unwrap().push(tag.clone());
        if let Some(h) = self.hook.lock().unwrap().as_mut() {
            h(&tag);
        }
        self.inner.post(u, b, body, t)
    }
}

struct Tok<F: Fn() -> Result<String, TokenError> + Send + Sync>(F);
impl<F: Fn() -> Result<String, TokenError> + Send + Sync> TokenSource for Tok<F> {
    fn token(&self) -> Result<String, TokenError> {
        (self.0)()
    }
}
fn fixed(sub: &str) -> Tok<impl Fn() -> Result<String, TokenError> + Send + Sync> {
    let t = mint(sub, 3600);
    Tok(move || Ok(t.clone()))
}

fn engine(store: Arc<MemStore>, net: Arc<Net>) -> SyncEngine {
    SyncEngine::new(store, net, EngineConfig::new(&url()))
}
fn server(sub: &str, kind: Kind, path: &str, args: Value) -> Value {
    let http = StdHttp;
    ConvexClient { base: &url(), http: &http, timeout_ms: 30_000 }.call(kind, path, args, &mint(sub, 3600)).unwrap_or_else(|e| panic!("{path}: {e}"))
}
fn server_rows(sub: &str, table: &str) -> Vec<Value> {
    server(sub, Kind::Query, "rows:find", json!({"table": table})).as_array().cloned().unwrap_or_default()
}
fn now() -> i64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_millis() as i64
}
fn first_exercise(store: &MemStore) -> String {
    store.all_rows("exercises").into_iter().find(|r| r["ownerId"].is_null() || r.get("ownerId").is_none()).expect("global exercises pulled")["id"].as_str().unwrap().to_string()
}
fn mk_session(store: &MemStore, ex: &str, nsets: usize) -> (String, String, Vec<String>) {
    let (s, b) = (uuid(), uuid());
    let t = now();
    store.local_put("sessions", json!({"id": s, "title": "e2e", "startedAt": t, "createdAt": t, "updatedAt": t, "deletedAt": null}), t);
    store.local_put("session_exercises", json!({"id": b, "sessionId": s, "exerciseId": ex, "orderIndex": 0, "createdAt": t, "updatedAt": t, "deletedAt": null}), t);
    let mut sets = vec![];
    for i in 0..nsets {
        let id = uuid();
        store.local_put("set_logs", json!({"id": id, "sessionExerciseId": b, "setNo": i + 1, "setType": "normal", "weightKg": 100.0, "reps": 5, "completed": true, "createdAt": t + i as i64, "updatedAt": t + i as i64, "deletedAt": null}), t + i as i64);
        sets.push(id);
    }
    (s, b, sets)
}

// ───────── §5 row 1 + C-S… : offline log, reconnect, no dupes ─────────
#[test]
fn row1_offline_then_reconnect_and_replay_idempotent() {
    let me = sub();
    let (store, net) = (Arc::new(MemStore::new(Some(&me))), Net::new());
    let eng = engine(store.clone(), net.clone());
    let tok = fixed(&me);
    let r = eng.run(&tok, true);
    assert_eq!(eng.status().state, SyncState::Idle, "{:?}", eng.status().last_error);
    assert!(store.all_rows("exercises").len() >= 889, "global seed pulled: {}", r.snapshot_rows);
    let ex = first_exercise(&store);
    net.offline.store(true, Ordering::SeqCst);
    let (_s, _b, sets) = mk_session(&store, &ex, 3);
    assert_eq!(store.outbox().len(), 5);
    let r = eng.run(&tok, true);
    assert_eq!(eng.status().state, SyncState::Offline);
    assert!(r.retry_in_ms.unwrap() >= 1000);
    assert_eq!(store.outbox().len(), 5, "outbox untouched offline");
    // backoff: a non-forced run inside the window makes no call
    let calls = net.calls.load(Ordering::SeqCst);
    assert!(eng.run(&tok, false).skipped);
    assert_eq!(net.calls.load(Ordering::SeqCst), calls);
    net.offline.store(false, Ordering::SeqCst);
    eng.run(&tok, true);
    assert_eq!(store.outbox().len(), 0, "outbox drained");
    let c = counts(&me);
    assert_eq!((c["sessions"].as_i64(), c["session_exercises"].as_i64(), c["set_logs"].as_i64()), (Some(1), Some(1), Some(3)), "{c}");
    // lost-response replay: re-enqueue the same ops, push again, still 3 sets
    for id in &sets {
        let row = store.row("set_logs", id).unwrap();
        store.local_put("set_logs", row, now());
    }
    eng.run(&tok, true);
    assert_eq!(counts(&me)["set_logs"].as_i64(), Some(3), "no duplicates");
}

// ───────── §5 row 8: token expiry ─────────
#[test]
fn row8_expired_token_one_refresh_one_retry_outbox_intact() {
    let me = sub();
    let (store, net) = (Arc::new(MemStore::new(Some(&me))), Net::new());
    let eng = engine(store.clone(), net.clone());
    eng.run(&fixed(&me), true); // snapshot
    let ex = first_exercise(&store);
    mk_session(&store, &ex, 1);
    let (expired, fresh) = (mint(&me, -100), mint(&me, 3600));
    let n = Arc::new(AtomicU32::new(0));
    let (n2, f2) = (n.clone(), fresh.clone());
    let tok = Tok(move || if n2.fetch_add(1, Ordering::SeqCst) == 0 { Ok(mint_clone(&expired)) } else { Ok(f2.clone()) });
    let r = eng.run(&tok, true);
    assert_eq!(r.token_refreshes, 1, "exactly one refresh");
    assert_eq!(store.outbox().len(), 0);
    assert_eq!(eng.status().state, SyncState::Idle);
    // always-expired source: pauses, outbox intact, no op dropped
    mk_session(&store, &ex, 1);
    let expired2 = mint(&me, -100);
    let tok2 = Tok(move || Ok(expired2.clone()));
    let before = store.outbox().len();
    let r = eng.run(&tok2, true);
    assert_eq!(r.token_refreshes, 1);
    assert_eq!(eng.status().state, SyncState::AuthRequired);
    assert_eq!(store.outbox().len(), before, "never drop ops on auth failure");
    // Clerk says no session -> signed_out
    let expired3 = mint(&me, -100);
    let calls = Arc::new(AtomicU32::new(0));
    let c2 = calls.clone();
    let tok3 = Tok(move || if c2.fetch_add(1, Ordering::SeqCst) == 0 { Ok(expired3.clone()) } else { Err(TokenError::SignedOut) });
    eng.run(&tok3, true);
    assert_eq!(eng.status().state, SyncState::SignedOut);
    assert_eq!(store.outbox().len(), before);
}
fn mint_clone(s: &str) -> String {
    s.to_string()
}

// ───────── M9: token callback runs with no store lock held ─────────
#[test]
fn m9_no_store_lock_while_waiting_for_token() {
    let me = sub();
    let (store, net) = (Arc::new(MemStore::new(Some(&me))), Net::new());
    let eng = engine(store.clone(), net);
    eng.run(&fixed(&me), true);
    let ex = first_exercise(&store);
    mk_session(&store, &ex, 1);
    let (expired, fresh) = (mint(&me, -100), mint(&me, 3600));
    let st = store.clone();
    let n = Arc::new(AtomicU32::new(0));
    let tok = Tok(move || {
        // JS thread doing a synchronous store call while Rust waits on the token: must not block.
        let (tx, rx) = std::sync::mpsc::channel();
        let s2 = st.clone();
        std::thread::spawn(move || {
            let _ = tx.send(s2.counts().is_ok() && s2.meta_get("userId").is_ok());
        });
        assert_eq!(rx.recv_timeout(std::time::Duration::from_secs(3)), Ok(true), "store was locked during token fetch (M9)");
        Ok(if n.fetch_add(1, Ordering::SeqCst) == 0 { expired.clone() } else { fresh.clone() })
    });
    let r = eng.run(&tok, true);
    assert_eq!(r.token_refreshes, 1);
    assert_eq!(store.outbox().len(), 0);
}

// ───────── C-S3 / B1: account switch with non-empty outbox ─────────
#[test]
fn cs3_account_switch_sends_nothing_to_b() {
    let (a, b) = (sub(), sub());
    let (store, net) = (Arc::new(MemStore::new(Some(&a))), Net::new());
    let eng = engine(store.clone(), net.clone());
    eng.run(&fixed(&a), true);
    let ex = first_exercise(&store);
    mk_session(&store, &ex, 2);
    let n0 = store.outbox().len();
    let calls = net.calls.load(Ordering::SeqCst);
    eng.run(&fixed(&b), true); // B's token while the store belongs to A
    assert_eq!(eng.status().state, SyncState::AuthRequired);
    assert_eq!(eng.status().last_error.unwrap().code, "USER_MISMATCH");
    assert_eq!(net.calls.load(Ordering::SeqCst), calls, "no network call at all");
    assert_eq!(store.outbox().len(), n0);
    assert_eq!(counts(&b)["sessions"].as_i64(), Some(0));
    // op queued under A while store was re-stamped to B (the in-flight race): still blocked
    store.meta_set("userId", &b).unwrap();
    eng.run(&fixed(&b), true);
    assert_eq!(eng.status().last_error.unwrap().code, "USER_MISMATCH");
    assert_eq!(counts(&b)["sessions"].as_i64(), Some(0), "zero rows landed in account B");
    // proper flow: auth.check -> warn, sign_in wipes, outbox gone
    let (mismatch, stored, unpushed) = eng.auth_check(&a).unwrap();
    assert!(mismatch && stored.as_deref() == Some(&b) && unpushed as usize == n0);
    assert!(eng.sign_in(&a).unwrap());
    assert_eq!(store.outbox().len(), 0);
}

// ───────── §5 row 10: initial pull of a prod-shaped account + edit on web ─────────
#[test]
fn row10_snapshot_matches_server_priority_order_and_dirty_merge() {
    let me = sub();
    helper(&["seed", &me, "12"]); // admin path: NO sync_log entries
    let want = counts(&me);
    let (store, net) = (Arc::new(MemStore::new(Some(&me))), Net::new());
    let eng = engine(store.clone(), net.clone());
    // rows written during the snapshot: after the first bulk page call, edit a priority-loaded session + add a set
    let st = store.clone();
    let done = Arc::new(AtomicBool::new(false));
    let d2 = done.clone();
    let patched = Arc::new(Mutex::new(String::new()));
    let p2 = patched.clone();
    *net.hook.lock().unwrap() = Some(Box::new(move |tag| {
        if tag.starts_with("sync:snapshotPage:set_logs") && !d2.swap(true, Ordering::SeqCst) {
            let sess = st.all_rows("sessions");
            let s = &sess[0];
            let sid = s["id"].as_str().unwrap().to_string();
            st.local_patch("sessions", &sid, json!({"title": "edited-during-snapshot"}), now() + 5_000);
            *p2.lock().unwrap() = sid;
        }
    }));
    let r = eng.run(&fixed(&me), true);
    assert_eq!(eng.status().state, SyncState::Idle, "{:?}", eng.status().last_error);
    assert!(done.load(Ordering::SeqCst), "hook fired mid-snapshot");
    // per-table counts == admin counts (own tables)
    for t in ["sessions", "session_exercises", "set_logs", "routines", "routine_exercises", "routine_sets", "measurements", "user_prefs", "tracked_conditions", "exercise_favorites", "programs", "routine_folders"] {
        let got = store.all_rows(t).len() as i64;
        assert_eq!(Some(got), want[t].as_i64(), "table {t}");
    }
    // priority order (M14): prefs/routines + active/recent sessions before the set_logs bulk
    let log = net.log.lock().unwrap().clone();
    let pos = |p: &str| log.iter().position(|l| l.starts_with(p)).unwrap_or_else(|| panic!("{p} missing in {log:?}"));
    assert!(pos("sync:head") < pos("sync:snapshotPage:user_prefs"));
    assert!(pos("sync:snapshotPage:user_prefs") < pos("sync:snapshotPage:routines"));
    assert!(pos("sync:snapshotPage:routines") < pos("sessions:active"));
    assert!(pos("sessions:active") < pos("sync:snapshotPage:set_logs"));
    // dirty-merge: edit made mid-snapshot survived the later page and was pushed
    let sid = patched.lock().unwrap().clone();
    assert_eq!(store.row("sessions", &sid).unwrap()["title"], "edited-during-snapshot");
    assert_eq!(store.outbox().len(), 0, "pushed after snapshot");
    let srv = server(&me, Kind::Query, "rows:get", json!({"table": "sessions", "id": sid}));
    assert_eq!(srv["title"], "edited-during-snapshot");
    assert!(r.snapshot_rows > 900);
    // edit on web -> next run delivers it (pull from t0)
    let sets = store.all_rows("set_logs");
    let blk = sets[0]["sessionExerciseId"].as_str().unwrap().to_string();
    let new_id = uuid();
    server(&me, Kind::Mutation, "sessions:logSet", json!({"row": {"id": new_id, "sessionExerciseId": blk, "setNo": 99, "weightKg": 61.0, "reps": 3}}));
    eng.run(&fixed(&me), true);
    assert_eq!(store.row("set_logs", &new_id).unwrap()["weightKg"], 61.0);
    // web delete cascade arrives as tombstones
    server(&me, Kind::Mutation, "sessions:remove", json!({"id": sid}));
    eng.run(&fixed(&me), true);
    assert!(!store.row("sessions", &sid).unwrap()["deletedAt"].is_null());
}

// ───────── M13a widget queue import ─────────
#[test]
fn m13a_widget_queue_import_converts_lb_waits_for_snapshot_idempotent() {
    let me = sub();
    let (store, net) = (Arc::new(MemStore::new(Some(&me))), Net::new());
    let eng = engine(store.clone(), net);
    let pend = |id: &str, se: &str, unit: &str, w: f64| json!({"id": id, "sessionId": "x", "seId": se, "setNo": 0, "weight": w, "reps": 5, "unit": unit, "setType": "normal", "loggedAt": 1_700_000_000_000i64 as f64});
    let q = |v: Vec<Value>| serde_json::to_string(&v).unwrap();
    // before snapshot: deferred, nothing consumed
    let r = widget::import_pending(&*store, &q(vec![pend(&uuid(), "nope", "lb", 100.0)])).unwrap();
    assert!(r.deferred && store.outbox().is_empty());
    eng.run(&fixed(&me), true);
    let ex = first_exercise(&store);
    let (_s, b, _) = mk_session(&store, &ex, 0);
    eng.run(&fixed(&me), true);
    let (w1, w2, orphan) = (uuid(), uuid(), uuid());
    let json_q = q(vec![pend(&w1, &b, "lb", 100.0), pend(&w2, &b, "kg", 60.0), pend(&orphan, "missing-block", "kg", 1.0)]);
    let r = widget::import_pending(&*store, &json_q).unwrap();
    assert_eq!((r.imported, r.orphaned), (2, 1));
    assert_eq!(store.row("set_logs", &w1).unwrap()["weightKg"].as_f64().unwrap(), 100.0 * 0.45359237);
    // replay of the same key content: idempotent
    let r2 = widget::import_pending(&*store, &json_q).unwrap();
    assert_eq!((r2.imported, r2.already, r2.orphaned), (0, 2, 1));
    assert_eq!(serde_json::from_str::<Vec<Value>>(&r.remaining_json).unwrap().len(), 1, "only the orphan stays in the key");
    eng.run(&fixed(&me), true);
    let srv = server_rows(&me, "set_logs");
    let got = srv.iter().find(|r| r["id"] == w1.as_str()).expect("pushed");
    assert!((got["weightKg"].as_f64().unwrap() - 45.359237).abs() < 1e-9);
    assert_eq!(srv.len(), 2);
}

// ───────── C-S5 + M2 + natural-key adoption (m1) ─────────
#[test]
fn cs5_older_patch_loses_and_natural_key_conflict_adopts_server_row() {
    let me = sub();
    let (store, net) = (Arc::new(MemStore::new(Some(&me))), Net::new());
    let eng = engine(store.clone(), net);
    eng.run(&fixed(&me), true);
    let ex = first_exercise(&store);
    let (s, _, _) = mk_session(&store, &ex, 0);
    eng.run(&fixed(&me), true);
    // web edit at a newer ts, then an older offline phone patch
    let newer = now() + 20_000;
    server(&me, Kind::Mutation, "sync:push", json!({"ops": [{"opId": uuid(), "kind": "patch", "table": "sessions", "id": s, "patch": {"title": "web edit", "notes": "keep"}, "ts": newer}]}));
    store.local_patch("sessions", &s, json!({"title": "old offline edit"}), newer - 10_000);
    eng.run(&fixed(&me), true);
    let row = store.row("sessions", &s).unwrap();
    assert_eq!((row["title"].as_str(), row["notes"].as_str()), (Some("web edit"), Some("keep")), "stale patch dropped, local converged to server");
    assert_eq!(store.outbox().len(), 0);
    // C-S2: whole-row put without `notes` never nulls the server's field
    store.local_put("sessions", json!({"id": s, "title": "renamed by put", "startedAt": row["startedAt"], "updatedAt": newer + 5_000}), newer + 5_000);
    eng.run(&fixed(&me), true);
    let srv = server(&me, Kind::Query, "rows:get", json!({"table": "sessions", "id": s}));
    assert_eq!((srv["title"].as_str(), srv["notes"].as_str()), (Some("renamed by put"), Some("keep")));
    // natural key: another device already created this measurement; this phone mints a different id
    let day = "2026-12-01";
    server(&me, Kind::Mutation, "user:upsertMeasurement", json!({"measuredOn": day, "patch": {"bodyweightKg": 80.0}}));
    let mid = uuid();
    store.local_put("measurements", json!({"id": mid, "measuredOn": day, "bodyweightKg": 81.5, "createdAt": now(), "updatedAt": now(), "deletedAt": null}), now());
    eng.run(&fixed(&me), true); // UNIQUE_CONFLICT; pull adopts; second run settles
    eng.run(&fixed(&me), true);
    let rows = server_rows(&me, "measurements");
    assert_eq!(rows.iter().filter(|r| r["measuredOn"] == day).count(), 1, "one row per natural key");
    assert_eq!(rows.iter().find(|r| r["measuredOn"] == day).unwrap()["bodyweightKg"], 81.5, "phone's value re-applied on the server's id");
    assert_eq!(store.all_rows("measurements").iter().filter(|r| r["measuredOn"] == day).count(), 1);
    assert_eq!(store.outbox().len(), 0);
}

// ───────── C-S1: convergence under random interleavings ─────────
#[test]
fn cs1_two_phones_plus_web_converge() {
    let me = sub();
    let mk = || {
        let st = Arc::new(MemStore::new(Some(&me)));
        let net = Net::new();
        (st.clone(), engine(st, net))
    };
    let (a, ea) = mk();
    let (b, eb) = mk();
    let tok = fixed(&me);
    ea.run(&tok, true);
    eb.run(&tok, true);
    let ex = first_exercise(&a);
    let (sess, blk, sets) = mk_session(&a, &ex, 4);
    ea.run(&tok, true);
    eb.run(&tok, true);
    assert_eq!(b.all_rows("set_logs").len(), 4);
    let mut rng: u64 = 0xC0FFEE;
    let mut rnd = |n: u64| {
        rng ^= rng << 13;
        rng ^= rng >> 7;
        rng ^= rng << 17;
        rng % n
    };
    let mut known: Vec<String> = sets.clone();
    for step in 0..60 {
        let who = if rnd(2) == 0 { &a } else { &b };
        let ts = now() + step; // distinct, increasing
        match rnd(7) {
            0 | 1 => {
                let id = uuid();
                who.local_put("set_logs", json!({"id": id, "sessionExerciseId": blk, "setNo": 10 + step, "setType": "normal", "weightKg": 50.0, "reps": 5, "completed": true, "createdAt": ts, "updatedAt": ts, "deletedAt": null}), ts);
                known.push(id);
            }
            2 | 3 => {
                let id = &known[rnd(known.len() as u64) as usize];
                if who.row("set_logs", id).is_some() {
                    who.local_patch("set_logs", id, json!({"weightKg": 60.0 + step as f64}), ts);
                }
            }
            4 => {
                let id = &known[rnd(known.len() as u64) as usize];
                if who.row("set_logs", id).map_or(false, |r| r["deletedAt"].is_null()) {
                    who.local_delete("set_logs", id, ts);
                }
            }
            5 => {
                let id = uuid();
                server(&me, Kind::Mutation, "sessions:logSet", json!({"row": {"id": id, "sessionExerciseId": blk, "setNo": 200 + step, "weightKg": 70.0, "reps": 2}}));
                known.push(id);
            }
            _ => {
                if rnd(2) == 0 { ea.run(&tok, true); } else { eb.run(&tok, true); }
            }
        }
    }
    for _ in 0..3 {
        ea.run(&tok, true);
        eb.run(&tok, true);
    }
    let view = |s: &MemStore| -> Vec<(String, Option<i64>, bool)> {
        s.all_rows("set_logs").iter().map(|r| (r["id"].as_str().unwrap().to_string(), r["weightKg"].as_f64().map(|x| (x * 100.0) as i64), !r["deletedAt"].is_null())).collect()
    };
    let srv: Vec<(String, Option<i64>, bool)> = {
        let mut v: Vec<_> = server_rows(&me, "set_logs").iter().map(|r| (r["id"].as_str().unwrap().to_string(), r["weightKg"].as_f64().map(|x| (x * 100.0) as i64), !r["deletedAt"].is_null())).collect();
        v.sort();
        v
    };
    let (va, vb) = (view(&a), view(&b));
    assert_eq!(a.outbox().len() + b.outbox().len(), 0, "queues empty");
    assert_eq!(va, srv, "phone A == server");
    assert_eq!(vb, srv, "phone B == server");
    let _ = sess;
    assert_eq!(srv.len(), known.len(), "no lost or duplicate rows");
}

// ───────── §5 rows 11, 12 ─────────
#[test]
fn row11_sign_out_wipes_and_warns_first() {
    let me = sub();
    let (store, net) = (Arc::new(MemStore::new(Some(&me))), Net::new());
    let eng = engine(store.clone(), net);
    eng.run(&fixed(&me), true);
    let ex = first_exercise(&store);
    mk_session(&store, &ex, 1);
    let e = eng.sign_out(false).unwrap_err();
    assert_eq!((e.code.as_str(), e.kind.as_str()), ("INVALID_ARGS", "human"));
    assert_eq!(e.detail.unwrap()["unpushedOps"], 3);
    assert!(!store.all_rows("exercises").is_empty(), "nothing wiped on warn");
    eng.run(&fixed(&me), true); // try one push first, as the contract says
    eng.sign_out(false).unwrap();
    // SQLite store: the wipe re-imports the bundled GLOBAL seed (contract 2.7), so only own rows must be gone.
    let own = |t: &str| store.all_rows(t).into_iter().filter(|r| !r["ownerId"].is_null()).count();
    assert!(store.all_rows("sessions").is_empty() && own("exercises") == 0 && store.outbox().is_empty());
    assert_eq!(store.meta_get("userId").unwrap(), None);
    assert_eq!(eng.status().state, SyncState::SignedOut);
    // force path with unpushed ops
    let other = sub();
    eng.sign_in(&other).unwrap();
    eng.run(&fixed(&other), true);
    mk_session(&store, &first_exercise(&store), 1);
    eng.sign_out(true).unwrap();
    assert!(store.outbox().is_empty() && store.all_rows("sessions").is_empty());
}

#[test]
fn row12_account_delete_other_device_401_then_wipe_and_sync_log_gone() {
    let me = sub();
    let (sa, na) = (Arc::new(MemStore::new(Some(&me))), Net::new());
    let (sb, nb) = (Arc::new(MemStore::new(Some(&me))), Net::new());
    let (ea, eb) = (engine(sa.clone(), na), engine(sb.clone(), nb));
    ea.run(&fixed(&me), true);
    mk_session(&sa, &first_exercise(&sa), 2);
    ea.run(&fixed(&me), true);
    eb.run(&fixed(&me), true);
    assert_eq!(sb.all_rows("set_logs").len(), 2);
    helper(&["erase", &me]); // A's account:eraseBatch loop (Clerk delete is the only skipped step)
    // sync_log gone: a from-zero pull returns nothing
    let v = server(&me, Kind::Query, "sync:pull", json!({"since": 0, "paginationOpts": {"numItems": 100, "cursor": null}}));
    assert_eq!(v["changes"].as_array().unwrap().len(), 0, "sync_log rows for the owner are erased");
    // B: Clerk can no longer mint -> the server-side 401 (stand-in: an invalid token) then SignedOut
    let n = Arc::new(AtomicU32::new(0));
    let bad = mint(&me, -100);
    let n2 = n.clone();
    let tok = Tok(move || if n2.fetch_add(1, Ordering::SeqCst) == 0 { Ok(bad.clone()) } else { Err(TokenError::SignedOut) });
    mk_session(&sb, &first_exercise(&sb), 1);
    eb.run(&tok, true);
    assert_eq!(eb.status().state, SyncState::SignedOut);
    eb.sign_out(true).unwrap();
    assert!(sb.all_rows("sessions").is_empty() && sb.outbox().is_empty());
}
