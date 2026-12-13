//! STUB engine: the uniffi surface the real crates/frog-core must export (see ../FFI.md).
//! One SQLite file with `sync_meta`; `today.get` returns a tiny view; other methods answer
//! UNKNOWN_METHOD. Process-wide singleton (OnceLock) so the app and App Intents share it (M7).
use rusqlite::Connection;
use serde_json::{json, Value};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Instant, SystemTime, UNIX_EPOCH};

uniffi::setup_scaffolding!();

#[derive(uniffi::Record)]
pub struct HttpHeader {
    pub name: String,
    pub value: String,
}
#[derive(uniffi::Record)]
pub struct HttpRequest {
    pub method: String,
    pub url: String,
    pub headers: Vec<HttpHeader>,
    pub body: Option<String>,
    pub timeout_ms: u32,
}
#[derive(uniffi::Record)]
pub struct HttpResponse {
    pub status: u16,
    pub body: String,
}
#[derive(Debug, thiserror::Error, uniffi::Error)]
pub enum TransportError {
    #[error("offline: {msg}")]
    Offline { msg: String },
    #[error("timeout: {msg}")]
    Timeout { msg: String },
    #[error("failed: {msg}")]
    Failed { msg: String },
}

/// Implemented in Swift with URLSession (WP5b). Rust calls it from its own sync thread and never
/// while holding the DB lock (M9).
#[uniffi::export(with_foreign)]
pub trait HttpTransport: Send + Sync {
    fn send(&self, req: HttpRequest) -> Result<HttpResponse, TransportError>;
}

/// Events pushed to JS via the module: "onChange" | "onSyncStatus" with a JSON payload.
#[uniffi::export(with_foreign)]
pub trait EngineListener: Send + Sync {
    fn on_event(&self, event: String, payload_json: String);
}

struct Engine {
    conn: Mutex<Connection>,
    seq: Mutex<u64>,
}
static ENGINE: OnceLock<Engine> = OnceLock::new();
static TRANSPORT: Mutex<Option<Arc<dyn HttpTransport>>> = Mutex::new(None);
static LISTENER: Mutex<Option<Arc<dyn EngineListener>>> = Mutex::new(None);
static SERVER_URL: Mutex<Option<String>> = Mutex::new(None);

fn now_ms() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)
}
fn err(code: &str, op: &str, msg: &str, kind: &str) -> String {
    json!({"ok":false,"error":{"code":code,"op":op,"message":msg,"kind":kind,"retrySafe":true}}).to_string()
}
fn ok(v: Value) -> String {
    json!({"ok":true,"value":v}).to_string()
}
fn status(state: &str) -> Value {
    json!({"state":state,"pendingOps":0,"deadOps":0,"lastPushAt":null,"lastPullAt":null,"snapshot":{"done":true,"progress":1,"label":""},"lastError":null})
}
fn emit(ev: &str, p: Value) {
    let l = LISTENER.lock().unwrap().clone();
    if let Some(l) = l {
        l.on_event(ev.to_string(), p.to_string());
    }
}

#[uniffi::export]
pub fn engine_set_transport(t: Arc<dyn HttpTransport>) {
    *TRANSPORT.lock().unwrap() = Some(t);
}
#[uniffi::export]
pub fn engine_set_listener(l: Arc<dyn EngineListener>) {
    *LISTENER.lock().unwrap() = Some(l);
}
#[uniffi::export]
pub fn engine_set_server_url(url: String) {
    *SERVER_URL.lock().unwrap() = Some(url);
}
#[uniffi::export]
pub fn engine_version() -> String {
    "stub-0.1".into()
}

/// Idempotent: the app and intents may both call it; the first wins, later calls return current BootInfo.
#[uniffi::export]
pub fn engine_boot(args_json: String) -> String {
    let t0 = Instant::now();
    let a: Value = serde_json::from_str(&args_json).unwrap_or(Value::Null);
    let dir = a["dbDir"].as_str().unwrap_or(".");
    if ENGINE.get().is_none() {
        let conn = match Connection::open(format!("{dir}/frog.sqlite")) {
            Ok(c) => c,
            Err(e) => return err("DB_ERROR", "boot", &e.to_string(), "unknown"),
        };
        let r = conn.execute_batch(
            "PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;
             CREATE TABLE IF NOT EXISTS sync_meta(k TEXT PRIMARY KEY, v TEXT);
             CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, title TEXT, started_at INTEGER);",
        );
        if let Err(e) = r {
            return err("MIGRATION_FAILED", "boot", &e.to_string(), "unknown");
        }
        let _ = ENGINE.set(Engine { conn: Mutex::new(conn), seq: Mutex::new(0) });
    }
    let e = ENGINE.get().unwrap();
    let c = e.conn.lock().unwrap();
    let uid: Option<String> = c.query_row("SELECT v FROM sync_meta WHERE k='userId'", [], |r| r.get(0)).ok();
    ok(json!({"userId":uid,"hasLocalData":uid.is_some(),"snapshotDone":uid.is_some(),"schemaVersion":1,"seedVersion":"stub",
              "pendingOps":0,"warmupMs":t0.elapsed().as_secs_f64()*1000.0}))
}

#[uniffi::export]
pub fn engine_call(method: String, args_json: String) -> String {
    let Some(e) = ENGINE.get() else { return err("NOT_BOOTED", &method, "call boot() first", "invalid") };
    let a: Value = serde_json::from_str(&args_json).unwrap_or(Value::Null);
    let c = e.conn.lock().unwrap();
    match method.as_str() {
        "meta.version" => ok(json!({"engine":"stub","schema":1,"seed":"stub"})),
        "today.get" => {
            let n: i64 = c.query_row("SELECT count(*) FROM sessions", [], |r| r.get(0)).unwrap_or(0);
            ok(json!({"sessionCount":n,"streakWeeks":0,"routines":[],"coachCards":[],"readiness":[],"weekMuscles":[],
                      "lastSession":null,"activeSession":null,"suggestion":null,"now":now_ms()}))
        }
        "auth.check" => {
            let sub = a["sub"].as_str().unwrap_or("");
            let stored: Option<String> = c.query_row("SELECT v FROM sync_meta WHERE k='userId'", [], |r| r.get(0)).ok();
            ok(json!({"mismatch": stored.as_deref().map_or(false, |s| s != sub), "storedUserId": stored, "unpushedOps": 0}))
        }
        "auth.signIn" => {
            let sub = a["sub"].as_str().unwrap_or("");
            let _ = c.execute("INSERT OR REPLACE INTO sync_meta(k,v) VALUES('userId',?1)", [sub]);
            let _ = c.execute("INSERT OR IGNORE INTO sessions(id,title,started_at) VALUES('stub-1','Stub session',0)", []);
            drop(c);
            let seq = {
                let mut s = e.seq.lock().unwrap();
                *s += 1;
                *s
            };
            emit("onChange", json!({"seq":seq,"tables":["*"],"source":"local"}));
            ok(json!({"userId":sub,"wiped":false}))
        }
        "sync.status" => ok(status("idle")),
        _ => err("UNKNOWN_METHOD", &method, "stub engine: not implemented (WP1/WP4)", "invalid"),
    }
}

/// Online-only methods. Blocking; Swift runs it off the JS thread.
#[uniffi::export]
pub fn engine_call_async(method: String, _args_json: String) -> String {
    err("OFFLINE_ONLY", &method, "stub engine: not implemented", "transient")
}

/// One push+pull cycle. Stub: one `sync:head` query through the Swift transport (proves the URLSession path).
#[uniffi::export]
pub fn engine_sync_run(jwt: String) -> String {
    let t = TRANSPORT.lock().unwrap().clone();
    let Some(t) = t else { return err("NETWORK", "sync.run", "no transport", "invalid") };
    emit("onSyncStatus", status("syncing"));
    let base = SERVER_URL.lock().unwrap().clone().unwrap_or_default();
    let req = HttpRequest {
        method: "POST".into(),
        url: format!("{base}/api/query"),
        headers: vec![
            HttpHeader { name: "Content-Type".into(), value: "application/json".into() },
            HttpHeader { name: "Authorization".into(), value: format!("Bearer {jwt}") },
        ],
        body: Some(r#"{"path":"sync:head","format":"json","args":{}}"#.into()),
        timeout_ms: 15000,
    };
    match t.send(req) {
        Ok(r) => {
            emit("onSyncStatus", status("idle"));
            ok(json!({"state":"idle","http":r.status,"body":r.body}))
        }
        Err(TransportError::Offline { msg }) => {
            emit("onSyncStatus", status("offline"));
            err("NETWORK", "sync.run", &msg, "transient")
        }
        Err(e) => {
            emit("onSyncStatus", status("error"));
            err("NETWORK", "sync.run", &e.to_string(), "transient")
        }
    }
}
