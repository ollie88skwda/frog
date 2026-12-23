//! The sync engine: snapshot, incremental pull, push, dirty-merge, backoff.
//!
//! Locking rule (M9): every store call is a short `store.tx(..)`/getter and
//! nothing inside one waits on the network or on the [`TokenSource`]. The
//! engine never holds a lock across `http.post` or `tokens.token()`.
use super::backoff::Backoff;
use super::convex::{CallError, ConvexClient, Kind};
use super::jwt;
use super::merge::merge_with_pending;
use super::status::*;
use super::store::*;
use super::transport::HttpTransport;
use serde_json::{json, Value};
use std::sync::{Arc, Mutex};

/// Tables mirrored per user, parents first (snapshot order = priority P1 list, then bulk).
pub const OWN_TABLES: &[&str] = &[
    "user_prefs", "tracked_conditions", "exercise_favorites", "exercise_prefs", "metrics", "machines", "exercises",
    "routine_folders", "routines", "routine_exercises", "routine_sets", "programs", "measurements", "coach_events",
    "sessions", "session_exercises", "set_logs", "session_media",
];
pub const GLOBAL_TABLES: &[&str] = &["exercises", "metrics", "machine_catalog"];
/// Natural-key tables: server-unique per owner (contract §2.5, convex/tables.ts UNIQUES).
pub const NATURAL_KEYS: &[(&str, &[&str])] = &[
    ("tracked_conditions", &["metricId"]),
    ("exercise_favorites", &["exerciseId"]),
    ("exercise_prefs", &["exerciseId"]),
    ("measurements", &["measuredOn"]),
    ("user_prefs", &[]),
];
const DEAD_AFTER_ATTEMPTS: u32 = 5;

#[derive(Debug, Clone)]
pub enum TokenError {
    /// Clerk reports no session.
    SignedOut,
    Unavailable(String),
}

/// Supplies a fresh Clerk JWT (template "convex"). Never persisted by Rust.
pub trait TokenSource: Send + Sync {
    fn token(&self) -> Result<String, TokenError>;
}
/// One already-minted token that cannot refresh (syncRun(jwt) without a callback).
pub struct FixedToken(pub String);
impl TokenSource for FixedToken {
    fn token(&self) -> Result<String, TokenError> {
        Ok(self.0.clone())
    }
}

#[derive(Clone)]
pub struct EngineConfig {
    pub base_url: String,
    pub page_size: usize,
    pub max_batch: usize,
    pub timeout_ms: u64,
    /// Tables fetched concurrently during the bulk snapshot (M14).
    pub parallel_tables: usize,
    /// Sessions fetched newest-first in the priority phase.
    pub priority_sessions: usize,
    pub now_ms: fn() -> i64,
}
impl EngineConfig {
    pub fn new(base_url: &str) -> Self {
        Self { base_url: base_url.into(), page_size: 300, max_batch: 100, timeout_ms: 30_000, parallel_tables: 3, priority_sessions: 20, now_ms: sys_now }
    }
}
fn sys_now() -> i64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)
}

#[derive(Debug, Clone, Default)]
pub struct RunReport {
    pub pushed_ok: u32,
    pub pushed_dropped: u32,
    pub pushed_retry: u32,
    pub pushed_dead: u32,
    pub pulled_rows: u32,
    pub snapshot_rows: u32,
    pub token_refreshes: u32,
    pub http_calls: u32,
    /// Set when a transient failure backs the engine off; `run(.., force=false)` is a no-op until then.
    pub retry_in_ms: Option<u64>,
    /// Tables whose local rows changed (for onChange source "sync").
    pub changed_tables: Vec<String>,
    pub skipped: bool,
}

type ChangeCb = Box<dyn Fn(&[String]) + Send + Sync>;
type StatusCb = Box<dyn Fn(&SyncStatus) + Send + Sync>;

struct Shared {
    status: SyncStatus,
    backoff: Backoff,
    next_allowed_at: i64,
    batch: usize,
}

pub struct SyncEngine {
    store: Arc<dyn SyncStore>,
    http: Arc<dyn HttpTransport>,
    cfg: EngineConfig,
    shared: Mutex<Shared>,
    run_lock: Mutex<()>,
    on_change: Mutex<Option<ChangeCb>>,
    on_status: Mutex<Option<StatusCb>>,
}

/// Per-run auth + counters, shared by snapshot worker threads.
struct Session<'a> {
    tokens: &'a dyn TokenSource,
    user: String,
    jwt: Mutex<String>,
    refreshes: Mutex<u32>,
    calls: Mutex<u32>,
    changed: Mutex<Vec<String>>,
}

/// Why a run stopped early.
enum Stop {
    Offline(String),
    Auth(SyncError, SyncState),
    Transient(String),
    Store(String),
}
impl From<StoreError> for Stop {
    fn from(e: StoreError) -> Self {
        Stop::Store(e.0)
    }
}
type R<T> = Result<T, Stop>;

fn err(code: &str, op: &str, msg: String, kind: &str, retry_safe: bool, next: &str) -> SyncError {
    SyncError { code: code.into(), op: op.into(), message: msg, kind: kind.into(), retry_safe, detail: None, next: Some(next.into()) }
}

impl SyncEngine {
    pub fn new(store: Arc<dyn SyncStore>, http: Arc<dyn HttpTransport>, cfg: EngineConfig) -> Self {
        let batch = cfg.max_batch;
        // The first download may have finished in an earlier launch: never report it as pending again.
        let mut status = SyncStatus::initial();
        status.snapshot.done = store.meta_get("snapshotDone").ok().flatten().as_deref() == Some("1");
        Self {
            store,
            http,
            cfg,
            shared: Mutex::new(Shared { status, backoff: Backoff::new(0x5EED_F409), next_allowed_at: 0, batch }),
            run_lock: Mutex::new(()),
            on_change: Mutex::new(None),
            on_status: Mutex::new(None),
        }
    }
    pub fn set_change_listener(&self, f: ChangeCb) {
        *self.on_change.lock().unwrap() = Some(f);
    }
    pub fn set_status_listener(&self, f: StatusCb) {
        *self.on_status.lock().unwrap() = Some(f);
    }
    pub fn status(&self) -> SyncStatus {
        let mut s = self.shared.lock().unwrap().status.clone();
        if let Ok(c) = self.store.counts() {
            s.pending_ops = c.pending;
            s.dead_ops = c.dead;
        }
        s
    }
    fn update(&self, f: impl FnOnce(&mut SyncStatus)) {
        let snap = {
            let mut g = self.shared.lock().unwrap();
            f(&mut g.status);
            if let Ok(c) = self.store.counts() {
                g.status.pending_ops = c.pending;
                g.status.dead_ops = c.dead;
            }
            g.status.clone()
        };
        if let Some(cb) = self.on_status.lock().unwrap().as_ref() {
            cb(&snap);
        }
    }

    // ───────────── auth helpers (B1, M9) ─────────────
    /// B1: refuse to proceed when the token's `sub` is not the stored owner.
    fn check_sub(&self, jwt_s: &str, user: &str) -> R<()> {
        match jwt::subject(jwt_s) {
            Some(s) if s == user => Ok(()),
            other => Err(Stop::Auth(
                err("USER_MISMATCH", "sync.run", format!("token subject {:?} != stored owner {user:?}; nothing was sent", other), "human", true, "run auth.check then auth.signIn({sub}) (wipes local data) and sync again"),
                SyncState::AuthRequired,
            )),
        }
    }

    fn call(&self, s: &Session, kind: Kind, path: &str, args: Value) -> R<Value> {
        let client = ConvexClient { base: &self.cfg.base_url, http: &*self.http, timeout_ms: self.cfg.timeout_ms };
        let mut retried = false;
        loop {
            let jwt_now = s.jwt.lock().unwrap().clone();
            *s.calls.lock().unwrap() += 1;
            match client.call(kind, path, args.clone(), &jwt_now) {
                Ok(v) => return Ok(v),
                Err(CallError::Auth(m)) => {
                    if retried {
                        return Err(self.auth_failed(s, m));
                    }
                    retried = true;
                    // M9: token fetch happens with no store lock held (we are not inside any tx here).
                    let fresh = {
                        let cur = s.jwt.lock().unwrap().clone();
                        if cur != jwt_now {
                            Ok(cur) // another worker already refreshed
                        } else {
                            drop(cur);
                            let t = s.tokens.token();
                            if let Ok(t) = &t {
                                *s.refreshes.lock().unwrap() += 1;
                                *s.jwt.lock().unwrap() = t.clone();
                            }
                            t
                        }
                    };
                    match fresh {
                        Ok(t) => self.check_sub(&t, &s.user)?,
                        Err(TokenError::SignedOut) => return Err(Stop::Auth(err("AUTH_REQUIRED", path, "server rejected the token and Clerk reports no session".into(), "human", true, "sign in again; outbox is intact"), SyncState::SignedOut)),
                        Err(TokenError::Unavailable(m)) => return Err(Stop::Auth(err("AUTH_REQUIRED", path, format!("could not mint a fresh token: {m}"), "transient", true, "retry when Clerk is reachable; outbox is intact"), SyncState::AuthRequired)),
                    }
                }
                Err(CallError::Offline(m)) => return Err(Stop::Offline(m)),
                Err(CallError::Transient { http, message }) => return Err(Stop::Transient(format!("{path}: http {http}: {message}"))),
                Err(CallError::Function { message, data }) => return Err(Stop::Store(format!("{path}: server function error: {}", data.unwrap_or(message)))),
                Err(CallError::Protocol(m)) => return Err(Stop::Transient(format!("{path}: protocol: {m}"))),
            }
        }
    }
    fn auth_failed(&self, s: &Session, m: String) -> Stop {
        let state = match s.tokens.token() {
            Err(TokenError::SignedOut) => SyncState::SignedOut,
            _ => SyncState::AuthRequired,
        };
        Stop::Auth(err("AUTH_REQUIRED", "sync.run", format!("server rejected a freshly minted token twice: {m}"), "human", true, "sign in again; outbox is intact (nothing dropped)"), state)
    }

    // ───────────── apply rows (dirty-merge) ─────────────
    /// Idempotent upsert of server rows; rows with unpushed local ops are merged, never clobbered.
    fn apply_rows(&self, s: &Session, table: &str, rows: &[Value], extra: &mut dyn FnMut(&mut dyn SyncTx) -> StoreResult<()>) -> R<()> {
        self.store.tx(&mut |tx| {
            for r in rows {
                let id = match r.get("id").and_then(|x| x.as_str()) {
                    Some(i) => i.to_string(),
                    None => continue,
                };
                let pend = tx.pending_ops(table, &id)?;
                if pend.is_empty() {
                    tx.upsert_row(table, r)?;
                } else {
                    tx.upsert_row(table, &merge_with_pending(r, &pend))?;
                }
            }
            extra(tx)
        })?;
        if !rows.is_empty() {
            let mut c = s.changed.lock().unwrap();
            if !c.iter().any(|t| t == table) {
                c.push(table.to_string());
            }
        }
        Ok(())
    }

    fn paginate(&self, cursor: &Option<String>) -> Value {
        json!({"numItems": self.cfg.page_size, "cursor": cursor})
    }

    // ───────────── snapshot (M14) ─────────────
    fn mkey(prefix: &str, t: &str, global: bool) -> String {
        format!("snap.{prefix}.{}{t}", if global { "g:" } else { "" })
    }

    fn snapshot_table(&self, s: &Session, table: &str, global: bool, published: bool, rows_out: &mut u32) -> R<()> {
        let tag = if published { format!("{table}:pub") } else { table.to_string() };
        let done_k = Self::mkey("done", &tag, global);
        let cur_k = Self::mkey("cur", &tag, global);
        if self.store.meta_get(&done_k)?.as_deref() == Some("1") {
            return Ok(());
        }
        let mut cursor: Option<String> = self.store.meta_get(&cur_k)?.filter(|c| !c.is_empty());
        loop {
            let mut args = json!({"table": table, "paginationOpts": self.paginate(&cursor)});
            if global {
                args["global"] = json!(true);
            }
            if published {
                args["published"] = json!(true);
            }
            let v = self.call(s, Kind::Query, "sync:snapshotPage", args)?;
            let page: Vec<Value> = v.get("page").and_then(|p| p.as_array()).cloned().unwrap_or_default();
            let is_done = v.get("isDone").and_then(|d| d.as_bool()).unwrap_or(true);
            let next = v.get("continueCursor").and_then(|c| c.as_str()).unwrap_or("").to_string();
            *rows_out += page.len() as u32;
            let (dk, ck, nx, done) = (done_k.clone(), cur_k.clone(), next.clone(), is_done);
            self.apply_rows(s, table, &page, &mut |tx| {
                tx.meta_set(&ck, &nx)?;
                if done {
                    tx.meta_set(&dk, "1")?;
                }
                Ok(())
            })?;
            if is_done {
                return Ok(());
            }
            cursor = Some(next);
        }
    }

    fn set_progress(&self, p: f64, label: &str) {
        self.update(|st| {
            st.state = SyncState::Snapshot;
            st.snapshot = SnapshotProgress { done: false, progress: p.min(0.99), label: label.into() };
        });
    }

    fn snapshot(&self, s: &Session, rep: &mut RunReport) -> R<()> {
        // 1. t0 = server clock BEFORE reading anything (contract §2.2).
        if self.store.meta_get("snapT0")?.is_none() {
            let h = self.call(s, Kind::Query, "sync:head", json!({}))?;
            let t0 = h.get("ts").and_then(|t| t.as_f64()).ok_or_else(|| Stop::Store("sync:head returned no ts".into()))? as i64;
            self.store.meta_set("snapT0", &t0.to_string())?;
        }
        let t0 = self.store.meta_get("snapT0")?.unwrap();
        // 2. Priority phase (M14): prefs/routines/exercises first, then active + recent sessions.
        if self.store.meta_get("snap.priorityDone")?.as_deref() != Some("1") {
            self.set_progress(0.02, "Loading your settings and routines");
            for (i, t) in ["user_prefs", "tracked_conditions", "exercise_favorites", "exercise_prefs", "metrics", "machines", "routine_folders", "routines", "routine_exercises", "routine_sets", "programs"].iter().enumerate() {
                self.snapshot_table(s, t, false, false, &mut rep.snapshot_rows)?;
                self.set_progress(0.02 + 0.03 * (i as f64 / 11.0), "Loading your settings and routines");
            }
            self.snapshot_table(s, "exercises", false, false, &mut rep.snapshot_rows)?;
            self.snapshot_table(s, "exercises", false, true, &mut rep.snapshot_rows)?; // M5: own published exercises
            if self.store.meta_get("globalSince")?.is_none() {
                for t in GLOBAL_TABLES {
                    self.snapshot_table(s, t, true, false, &mut rep.snapshot_rows)?;
                }
                self.store.meta_set("globalSince", &t0)?;
            }
            self.set_progress(0.06, "Loading your latest workouts");
            self.priority_sessions(s, rep)?;
            self.store.tx(&mut |tx| {
                tx.meta_set("snap.priorityDone", "1")?;
                tx.meta_set("hasLocalData", "1")
            })?;
        }
        // 3. Bulk: everything else, a few tables at a time, resumable per table.
        let todo: Vec<&str> = ["set_logs", "session_exercises", "sessions", "coach_events", "measurements", "session_media"]
            .into_iter()
            .filter(|t| self.store.meta_get(&Self::mkey("done", t, false)).ok().flatten().as_deref() != Some("1"))
            .collect();
        let total = 6.0;
        let done_ct = Mutex::new(6 - todo.len());
        let queue = Mutex::new(todo.clone());
        let rows_total = Mutex::new(0u32);
        let first_err: Mutex<Option<Stop>> = Mutex::new(None);
        std::thread::scope(|sc| {
            for _ in 0..self.cfg.parallel_tables.max(1).min(todo.len().max(1)) {
                sc.spawn(|| loop {
                    if first_err.lock().unwrap().is_some() {
                        return;
                    }
                    let t = match queue.lock().unwrap().pop() {
                        Some(t) => t,
                        None => return,
                    };
                    let mut n = 0;
                    match self.snapshot_table(s, t, false, false, &mut n) {
                        Ok(()) => {
                            *rows_total.lock().unwrap() += n;
                            let mut d = done_ct.lock().unwrap();
                            *d += 1;
                            self.set_progress(0.1 + 0.85 * (*d as f64 / total), &format!("Loading history ({} of 6)", *d));
                        }
                        Err(e) => {
                            *first_err.lock().unwrap() = Some(e);
                            return;
                        }
                    }
                });
            }
        });
        rep.snapshot_rows += *rows_total.lock().unwrap();
        if let Some(e) = first_err.into_inner().unwrap() {
            return Err(e);
        }
        // 4. Done: pull continues from t0.
        self.store.tx(&mut |tx| {
            tx.meta_set("pullSince", &t0)?;
            if tx.meta_get("globalSince")?.is_none() {
                tx.meta_set("globalSince", &t0)?;
            }
            tx.meta_set("snapshotDone", "1")
        })?;
        self.update(|st| st.snapshot = SnapshotProgress { done: true, progress: 1.0, label: String::new() });
        Ok(())
    }

    /// Active session + newest sessions with their blocks and sets (rows:find by parent id list).
    fn priority_sessions(&self, s: &Session, rep: &mut RunReport) -> R<()> {
        let mut sessions: Vec<Value> = vec![];
        let a = self.call(s, Kind::Query, "sessions:active", json!({}))?;
        if a.is_object() {
            sessions.push(a);
        }
        let l = self.call(s, Kind::Query, "sessions:list", json!({"limit": self.cfg.priority_sessions, "offset": 0}))?;
        for r in l.as_array().cloned().unwrap_or_default() {
            if !sessions.iter().any(|x| x["id"] == r["id"]) {
                sessions.push(r);
            }
        }
        rep.snapshot_rows += sessions.len() as u32;
        self.apply_rows(s, "sessions", &sessions, &mut |_| Ok(()))?;
        let ids: Vec<String> = sessions.iter().filter_map(|r| r["id"].as_str().map(|x| x.to_string())).collect();
        for chunk in ids.chunks(10) {
            let blocks = self.call(s, Kind::Query, "rows:find", json!({"table": "session_exercises", "where": {"sessionId": chunk}}))?;
            let blocks: Vec<Value> = blocks.as_array().cloned().unwrap_or_default();
            rep.snapshot_rows += blocks.len() as u32;
            self.apply_rows(s, "session_exercises", &blocks, &mut |_| Ok(()))?;
            let bids: Vec<String> = blocks.iter().filter_map(|r| r["id"].as_str().map(|x| x.to_string())).collect();
            if !bids.is_empty() {
                let sets = self.call(s, Kind::Query, "rows:find", json!({"table": "set_logs", "where": {"sessionExerciseId": bids}}))?;
                let sets: Vec<Value> = sets.as_array().cloned().unwrap_or_default();
                rep.snapshot_rows += sets.len() as u32;
                self.apply_rows(s, "set_logs", &sets, &mut |_| Ok(()))?;
            }
        }
        Ok(())
    }

    // ───────────── incremental pull ─────────────
    fn pull_scope(&self, s: &Session, global: bool, rep: &mut RunReport) -> R<()> {
        let key = if global { "globalSince" } else { "pullSince" };
        let since: i64 = self.store.meta_get(key)?.and_then(|v| v.parse().ok()).unwrap_or(0);
        let head = self.call(s, Kind::Query, "sync:head", json!({}))?.get("ts").and_then(|t| t.as_f64()).unwrap_or(since as f64) as i64;
        let mut cursor: Option<String> = None;
        let mut max_ts = 0i64;
        loop {
            let v = self.call(s, Kind::Query, "sync:pull", json!({"since": since, "global": global, "paginationOpts": self.paginate(&cursor)}))?;
            let changes: Vec<Value> = v.get("changes").and_then(|c| c.as_array()).cloned().unwrap_or_default();
            let is_done = v.get("isDone").and_then(|d| d.as_bool()).unwrap_or(true);
            let next = v.get("continueCursor").and_then(|c| c.as_str()).unwrap_or("").to_string();
            rep.pulled_rows += changes.len() as u32;
            for c in &changes {
                max_ts = max_ts.max(c.get("ts").and_then(|t| t.as_f64()).unwrap_or(0.0) as i64);
            }
            let mut touched: Vec<String> = vec![];
            self.store.tx(&mut |tx| {
                touched.clear();
                for c in &changes {
                    let (Some(t), Some(id)) = (c["table"].as_str(), c["id"].as_str()) else { continue };
                    touched.push(t.to_string());
                    if c["op"] == "gone" {
                        tx.delete_row(t, id)?;
                        continue;
                    }
                    let row = &c["row"];
                    let pend = tx.pending_ops(t, id)?;
                    if pend.is_empty() {
                        tx.upsert_row(t, row)?;
                    } else {
                        tx.upsert_row(t, &merge_with_pending(row, &pend))?;
                    }
                }
                Ok(())
            })?;
            {
                let mut ch = s.changed.lock().unwrap();
                for t in touched {
                    if !ch.contains(&t) {
                        ch.push(t);
                    }
                }
            }
            if is_done {
                break;
            }
            cursor = Some(next);
        }
        // Overlap re-delivery makes any value <= head safe (server re-reads 60 s behind the cursor).
        let new_since = if max_ts > 0 { max_ts.max(since) } else { head.max(since) };
        self.store.meta_set(key, &new_since.to_string())?;
        Ok(())
    }

    // ───────────── push ─────────────
    fn op_json(o: &OutboxOp) -> Value {
        let mut v = json!({"opId": o.op_id, "kind": o.kind.as_str(), "table": o.table, "id": o.row_id, "ts": o.ts, "userId": o.user_id});
        if let Some(r) = &o.row {
            v["row"] = r.clone();
        }
        if let Some(p) = &o.patch {
            v["patch"] = p.clone();
        }
        v
    }

    fn push(&self, s: &Session, rep: &mut RunReport) -> R<()> {
        self.push_inner(s, rep, false)
    }

    fn push_inner(&self, s: &Session, rep: &mut RunReport, nested: bool) -> R<()> {
        let mut after = 0i64;
        let mut conflicts: Vec<OutboxOp> = vec![];
        let mut refetch: Vec<(String, String)> = vec![];
        loop {
            let batch_n = self.shared.lock().unwrap().batch.max(1);
            let ops = self.store.next_ops(after, batch_n)?;
            if ops.is_empty() {
                break;
            }
            // B1: every op must belong to the token's account; otherwise send nothing.
            if let Some(bad) = ops.iter().find(|o| o.user_id != s.user) {
                return Err(Stop::Auth(
                    err("USER_MISMATCH", "sync.push", format!("outbox op {} was queued by another account; nothing was sent", bad.op_id), "human", true, "auth.check then auth.signIn wipes the queue; export first if it matters"),
                    SyncState::AuthRequired,
                ));
            }
            let body = json!({"ops": ops.iter().map(Self::op_json).collect::<Vec<_>>(), "userId": s.user});
            let res = match self.call(s, Kind::Mutation, "sync:push", body) {
                Ok(v) => v,
                Err(Stop::Transient(m)) => {
                    // M8: adaptive batch size, halve on timeout/5xx.
                    let mut g = self.shared.lock().unwrap();
                    g.batch = (g.batch / 2).max(1);
                    return Err(Stop::Transient(m));
                }
                Err(e) => return Err(e),
            };
            let results: Vec<Value> = res.as_array().cloned().unwrap_or_default();
            let mut settles: Vec<(i64, Settle)> = vec![];
            let mut mismatch = false;
            for o in &ops {
                let r = results.iter().find(|r| r["opId"] == o.op_id.as_str());
                let status = r.and_then(|r| r["status"].as_str()).unwrap_or("missing");
                let code = r.and_then(|r| r["code"].as_str()).map(|c| c.to_string());
                let msg = r.and_then(|r| r["message"].as_str()).unwrap_or("").to_string();
                let retry_or_dead = |code: &str, message: String| {
                    if o.attempts + 1 >= DEAD_AFTER_ATTEMPTS {
                        Settle::Dead { code: code.into(), message }
                    } else {
                        Settle::Retry { code: code.into(), message }
                    }
                };
                let st = match (status, code.as_deref()) {
                    ("ok", _) => Settle::Done,
                    ("noop", _) => Settle::Drop { status: "noop".into(), code },
                    ("stale", _) | ("tombstoned", _) => {
                        refetch.push((o.table.clone(), o.row_id.clone()));
                        Settle::Drop { status: status.into(), code }
                    }
                    ("rejected", Some("PARENT_MISSING")) => retry_or_dead("PARENT_MISSING", msg),
                    ("rejected", Some("UNIQUE_CONFLICT")) => {
                        conflicts.push(o.clone());
                        Settle::Retry { code: "UNIQUE_CONFLICT".into(), message: msg }
                    }
                    ("rejected", Some("USER_MISMATCH")) => {
                        mismatch = true;
                        Settle::Retry { code: "USER_MISMATCH".into(), message: msg }
                    }
                    ("rejected", Some("BATCH_TOO_LARGE")) => {
                        self.shared.lock().unwrap().batch = (batch_n / 2).max(1);
                        Settle::Retry { code: "BATCH_TOO_LARGE".into(), message: msg }
                    }
                    ("rejected", c) => Settle::Dead { code: c.unwrap_or("REJECTED").into(), message: msg },
                    (_, _) => retry_or_dead("MISSING_RESULT", "server returned no result for this op".into()),
                };
                match &st {
                    Settle::Done => rep.pushed_ok += 1,
                    Settle::Drop { .. } => rep.pushed_dropped += 1,
                    Settle::Retry { .. } => rep.pushed_retry += 1,
                    Settle::Dead { .. } => rep.pushed_dead += 1,
                }
                settles.push((o.seq, st));
            }
            self.store.settle(&settles)?;
            after = ops.iter().map(|o| o.seq).max().unwrap_or(after);
            if mismatch {
                return Err(Stop::Auth(err("USER_MISMATCH", "sync:push", "server rejected ops queued under another account".into(), "human", true, "auth.signIn wipes and restarts"), SyncState::AuthRequired));
            }
            if ops.len() < batch_n {
                break;
            }
        }
        // Stale/tombstoned: the server row is newer than our dropped op; fetch it (log ts may be < pullSince).
        refetch.sort();
        refetch.dedup();
        for (t, id) in refetch {
            let row = self.call(s, Kind::Query, "rows:get", json!({"table": t, "id": id}))?;
            if row.is_object() {
                self.apply_rows(s, &t, &[row], &mut |_| Ok(()))?;
            }
        }
        if !conflicts.is_empty() {
            self.resolve_conflicts(s, &conflicts)?;
            // The adoption patches are new ops: flush them now (no further conflicts are expected).
            let ops = self.store.next_ops(0, self.cfg.max_batch)?;
            if ops.iter().any(|o| o.op_id.ends_with("-adopt")) && !nested {
                return self.push_inner(s, rep, true);
            }
        }
        Ok(())
    }

    /// UNIQUE_CONFLICT on a natural-key put: adopt the server's row id locally, re-queue our
    /// values as a patch on it, drop the clashing put (contract §2.5). If the server row is not
    /// local yet the put stays queued and is resolved after a later pull.
    fn resolve_conflicts(&self, s: &Session, conflicts: &[OutboxOp]) -> R<()> {
        for op in conflicts {
            let Some((_, fields)) = NATURAL_KEYS.iter().find(|(t, _)| *t == op.table) else {
                self.store.settle(&[(op.seq, Settle::Dead { code: "UNIQUE_CONFLICT".into(), message: "not a natural-key table".into() })])?;
                continue;
            };
            let Some(Value::Object(mine)) = &op.row else { continue };
            // Server row may not be local yet: fetch it by natural key (user_prefs: all own rows).
            let mut wh = serde_json::Map::new();
            for f in fields.iter() {
                wh.insert((*f).to_string(), mine.get(*f).cloned().unwrap_or(Value::Null));
            }
            let fetched = self.call(s, Kind::Query, "rows:find", json!({"table": op.table, "where": Value::Object(wh)}))?;
            let fetched: Vec<Value> = fetched.as_array().cloned().unwrap_or_default().into_iter().filter(|r| r["id"] != op.row_id.as_str()).collect();
            self.apply_rows(s, &op.table, &fetched, &mut |_| Ok(()))?;
            let mut adopted = false;
            let mut seq_done = false;
            self.store.tx(&mut |tx| {
                let cands = if let Some(f) = fields.first() {
                    tx.find_rows(&op.table, f, mine.get(*f).unwrap_or(&Value::Null))?
                } else {
                    tx.find_rows(&op.table, "deletedAt", &Value::Null)?
                };
                let server = cands.into_iter().find(|r| {
                    r["id"] != op.row_id.as_str() && fields.iter().all(|f| r.get(*f) == mine.get(*f)) && tx.pending_ops(&op.table, r["id"].as_str().unwrap_or("")).map(|p| p.is_empty()).unwrap_or(false)
                });
                let Some(server) = server else { return Ok(()) };
                let sid = server["id"].as_str().unwrap_or("").to_string();
                let mut patch = serde_json::Map::new();
                for (k, v) in mine {
                    if !["id", "createdAt", "updatedAt", "ownerId", "deletedAt"].contains(&k.as_str()) && !fields.contains(&k.as_str()) {
                        patch.insert(k.clone(), v.clone());
                    }
                }
                let ts = mine.get("updatedAt").and_then(|x| x.as_f64()).map(|x| x as i64).unwrap_or(op.ts);
                tx.enqueue(&OutboxOp { seq: 0, op_id: format!("{}-adopt", op.op_id), user_id: op.user_id.clone(), kind: OpKind::Patch, table: op.table.clone(), row_id: sid.clone(), row: None, patch: Some(Value::Object(patch.clone())), ts, attempts: 0, last_error: None, dead: false })?;
                let mut merged = server.clone();
                for (k, v) in patch {
                    merged[&k] = v;
                }
                tx.upsert_row(&op.table, &merged)?;
                tx.delete_row(&op.table, &op.row_id)?; // the orphan local row with our own id
                adopted = true;
                seq_done = true;
                Ok(())
            })?;
            if seq_done {
                self.store.settle(&[(op.seq, Settle::Drop { status: "rejected".into(), code: Some("UNIQUE_CONFLICT".into()) })])?;
            }
            if adopted {
                let mut c = s.changed.lock().unwrap();
                if !c.contains(&op.table) {
                    c.push(op.table.clone());
                }
            }
        }
        Ok(())
    }

    // ───────────── run ─────────────
    /// One push+pull cycle (snapshot first when needed). `force` ignores the backoff timer
    /// (use on foreground/reconnect/after a local write burst); the 60 s ticker passes false.
    pub fn run(&self, tokens: &dyn TokenSource, force: bool) -> RunReport {
        let _g = self.run_lock.lock().unwrap();
        let mut rep = RunReport::default();
        let now = (self.cfg.now_ms)();
        {
            let g = self.shared.lock().unwrap();
            if !force && now < g.next_allowed_at {
                rep.skipped = true;
                rep.retry_in_ms = Some((g.next_allowed_at - now) as u64);
                return rep;
            }
        }
        let user = match self.store.meta_get("userId") {
            Ok(Some(u)) if !u.is_empty() => u,
            Ok(_) => {
                self.update(|st| {
                    st.state = SyncState::SignedOut;
                    st.last_error = Some(err("NO_USER", "sync.run", "no signed-in user in sync_meta".into(), "human", true, "call auth.signIn({sub}) first"));
                });
                return rep;
            }
            Err(e) => {
                self.fail(Stop::Store(e.0), &mut rep);
                return rep;
            }
        };
        self.update(|st| {
            st.state = if st.snapshot.done { SyncState::Syncing } else { SyncState::Snapshot };
            st.last_error = None;
        });
        let first = match tokens.token() {
            Ok(t) => t,
            Err(TokenError::SignedOut) => {
                self.fail(Stop::Auth(err("AUTH_REQUIRED", "sync.run", "Clerk reports no session".into(), "human", true, "sign in; outbox is intact"), SyncState::SignedOut), &mut rep);
                return rep;
            }
            Err(TokenError::Unavailable(m)) => {
                self.fail(Stop::Auth(err("AUTH_REQUIRED", "sync.run", format!("no token: {m}"), "transient", true, "retry when Clerk is reachable"), SyncState::AuthRequired), &mut rep);
                return rep;
            }
        };
        let s = Session { tokens, user: user.clone(), jwt: Mutex::new(first.clone()), refreshes: Mutex::new(0), calls: Mutex::new(0), changed: Mutex::new(vec![]) };
        let result: R<()> = (|| {
            self.check_sub(&first, &user)?; // B1: before any network call
            if self.store.meta_get("snapshotDone")?.as_deref() != Some("1") {
                self.snapshot(&s, &mut rep)?; // do NOT push before the snapshot completes (contract §2.2)
            }
            self.push(&s, &mut rep)?;
            self.update(|st| st.last_push_at = Some((self.cfg.now_ms)()));
            self.pull_scope(&s, false, &mut rep)?;
            self.pull_scope(&s, true, &mut rep)?;
            // Anything the pull settled for a pending natural-key conflict.
            self.update(|st| st.last_pull_at = Some((self.cfg.now_ms)()));
            Ok(())
        })();
        rep.token_refreshes = *s.refreshes.lock().unwrap();
        rep.http_calls = *s.calls.lock().unwrap();
        rep.changed_tables = s.changed.lock().unwrap().clone();
        match result {
            Ok(()) => {
                {
                    let mut g = self.shared.lock().unwrap();
                    g.backoff.reset();
                    g.next_allowed_at = 0;
                    g.batch = self.cfg.max_batch;
                }
                self.update(|st| {
                    st.state = SyncState::Idle;
                    st.last_error = None;
                    st.snapshot.done = true;
                });
            }
            Err(e) => self.fail(e, &mut rep),
        }
        if !rep.changed_tables.is_empty() {
            if let Some(cb) = self.on_change.lock().unwrap().as_ref() {
                cb(&rep.changed_tables);
            }
        }
        rep
    }

    fn fail(&self, e: Stop, rep: &mut RunReport) {
        let (state, error, backoff) = match e {
            Stop::Offline(m) => (SyncState::Offline, err("NETWORK", "sync.run", m, "transient", true, "retries automatically with backoff; outbox is intact"), true),
            Stop::Transient(m) => (SyncState::Error, err("NETWORK", "sync.run", m, "transient", true, "retries automatically with backoff"), true),
            Stop::Auth(e, st) => (st, e, false),
            Stop::Store(m) => (SyncState::Error, err("DB_ERROR", "sync.run", m, "unknown", false, "inspect the store/server error, then run again"), false),
        };
        if backoff {
            let d = {
                let mut g = self.shared.lock().unwrap();
                let d = g.backoff.next_delay_ms();
                g.next_allowed_at = (self.cfg.now_ms)() + d as i64;
                d
            };
            rep.retry_in_ms = Some(d);
        }
        self.update(|st| {
            st.state = state;
            st.last_error = Some(error);
        });
    }

    // ───────────── auth / user change (contract §2.7, API.md §3) ─────────────
    /// `auth.check({sub})`: mismatch + how many unsent or rejected ops a wipe would destroy.
    pub fn auth_check(&self, sub: &str) -> Result<(bool, Option<String>, u32), StoreError> {
        let stored = self.store.meta_get("userId")?.filter(|s| !s.is_empty());
        let mismatch = stored.as_deref().map(|s| s != sub).unwrap_or(false);
        let c = self.store.counts()?;
        Ok((mismatch, stored, c.pending + c.dead))
    }
    /// `auth.signIn({sub})`: wipes on user change, then records the owner.
    pub fn sign_in(&self, sub: &str) -> Result<bool, StoreError> {
        let (mismatch, _, _) = self.auth_check(sub)?;
        if mismatch {
            self.store.wipe()?;
            self.shared.lock().unwrap().status = SyncStatus::initial();
        }
        self.store.meta_set("userId", sub)?;
        Ok(mismatch)
    }
    /// `auth.signOut({force})`: refuses while unpushed or rejected ops exist unless forced; wipes everything.
    pub fn sign_out(&self, force: bool) -> Result<(), SyncError> {
        let c = self.store.counts().map_err(|e| err("DB_ERROR", "auth.signOut", e.0, "unknown", false, "retry"))?;
        let n = c.pending + c.dead; // rejected changes exist only on this phone too
        if n > 0 && !force {
            let mut e = err("INVALID_ARGS", "auth.signOut", format!("{n} changes not synced"), "human", true, "run sync, or sign out with force:true to discard them");
            e.detail = Some(json!({"unpushedOps": n}));
            return Err(e);
        }
        self.store.wipe().map_err(|e| err("DB_ERROR", "auth.signOut", e.0, "unknown", false, "retry"))?;
        let mut g = self.shared.lock().unwrap();
        g.status = SyncStatus::initial();
        g.status.state = SyncState::SignedOut;
        g.backoff.reset();
        g.next_allowed_at = 0;
        Ok(())
    }
}
