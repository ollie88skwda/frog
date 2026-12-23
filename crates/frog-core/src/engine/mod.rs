//! Engine facade (WP15): one process-wide engine = store + sync engine + listener + transport + server URL.
//! The uniffi surface in `crate::ffi` is a thin shell over this module; everything here is plain Rust so tests
//! can drive it with a `memory`/ureq transport without the Swift side.
pub mod views;
pub mod plan;
mod share;
mod online;
use crate::store::db::OpenOpts;
use crate::store::{EngineError, Store};
use crate::sync::engine::{EngineConfig, FixedToken, SyncEngine};
use crate::sync::sqlite_store::SqliteSyncStore;
use crate::sync::transport::{HttpResponse, HttpTransport, TransportError, TransportErrorKind};
use crate::sync::widget;
use serde_json::{json, Value};
use std::path::Path;
use std::sync::{Arc, Mutex, OnceLock};

/// Placeholder base URL baked into the sync engine; `ServerUrlTransport` swaps it for the live server URL so
/// `engineSetServerUrl` may arrive before or after boot (and the sync engine keeps its backoff state).
pub(crate) const BASE: &str = "http://frog-server.invalid";

pub type EventSink = Arc<dyn Fn(&str, &str) + Send + Sync>;

/// Process-wide settings that Swift sets before/after boot.
#[derive(Default)]
pub struct Wiring {
    pub transport: Mutex<Option<Arc<dyn HttpTransport>>>,
    pub sink: Mutex<Option<EventSink>>,
    pub server_url: Mutex<Option<String>>,
}

pub fn wiring() -> &'static Wiring {
    static W: OnceLock<Wiring> = OnceLock::new();
    W.get_or_init(Wiring::default)
}

pub(crate) struct ServerUrlTransport;
impl HttpTransport for ServerUrlTransport {
    fn post(&self, url: &str, bearer: &str, body: &str, timeout_ms: u64) -> Result<HttpResponse, TransportError> {
        let w = wiring();
        let t = w.transport.lock().unwrap().clone().ok_or_else(|| TransportError { kind: TransportErrorKind::Other, message: "no transport set (engineSetTransport)".into() })?;
        let base = w.server_url.lock().unwrap().clone().filter(|u| !u.is_empty()).ok_or_else(|| TransportError { kind: TransportErrorKind::Other, message: "no server url set (engineSetServerUrl / Info.plist FrogConvexURL)".into() })?;
        let real = url.replacen(BASE, base.trim_end_matches('/'), 1);
        t.post(&real, bearer, body, timeout_ms)
    }
    fn send_file(&self, req: &crate::sync::transport::FileRequest) -> Result<HttpResponse, TransportError> {
        let t = wiring().transport.lock().unwrap().clone().ok_or_else(|| TransportError { kind: TransportErrorKind::Other, message: "no transport set (engineSetTransport)".into() })?;
        let mut r = req.clone();
        if r.url.starts_with(BASE) {
            // `GET <site>/files/<id>` lives on the .convex.site HTTP origin, not .convex.cloud.
            let base = wiring().server_url.lock().unwrap().clone().filter(|u| !u.is_empty()).ok_or_else(|| TransportError { kind: TransportErrorKind::Other, message: "no server url set".into() })?;
            r.url = r.url.replacen(BASE, &base.trim_end_matches('/').replace(".convex.cloud", ".convex.site"), 1);
        }
        t.send_file(&r)
    }
}

pub struct Engine {
    pub store: Arc<Store>,
    pub sync: Arc<SyncEngine>,
    pub sync_store: Arc<SqliteSyncStore>,
}

fn emit(event: &str, payload: &Value) {
    let s = wiring().sink.lock().unwrap().clone();
    if let Some(s) = s {
        s(event, &payload.to_string());
    }
}

/// THE single registration point for read view models (WP4). The integrator adds
/// `crate::views::register(store)` here; it must call `store.register("today.get", handler)` etc.
/// Until then those methods answer UNKNOWN_METHOD.
pub fn register_views(store: &Arc<Store>) {
    views::register(store);
}

fn sync_err_to_engine(e: crate::sync::SyncError) -> EngineError {
    let mut x = EngineError::new(&e.code, e.message);
    x.kind = e.kind;
    x.retry_safe = e.retry_safe;
    x.detail = e.detail;
    x.next = e.next;
    x.op = e.op;
    x
}

fn ee(e: crate::sync::StoreError) -> EngineError {
    let mut x = EngineError::new("DB_ERROR", "local database error");
    x.cause = Some(e.0);
    x
}

impl Engine {
    pub fn open(dir: &Path) -> Result<Engine, EngineError> {
        let store = Arc::new(Store::open(dir, OpenOpts::default())?);
        let sync_store = Arc::new(SqliteSyncStore::new(store.clone()));
        let sync = Arc::new(SyncEngine::new(sync_store.clone(), Arc::new(ServerUrlTransport), EngineConfig::new(BASE)));
        store.on_change(Arc::new(|ev| emit("onChange", &json!({"seq": ev.seq, "tables": ev.tables, "source": ev.source}))));
        let st = store.clone();
        sync.set_change_listener(Box::new(move |tables| st.emit(tables.to_vec(), "sync")));
        sync.set_status_listener(Box::new(|s| emit("onSyncStatus", &serde_json::to_value(s).unwrap_or(Value::Null))));
        let e = Engine { store: store.clone(), sync: sync.clone(), sync_store };
        e.register_engine_methods();
        register_views(&store);
        Ok(e)
    }

    fn register_engine_methods(&self) {
        let sync = self.sync.clone();
        let s2 = sync.clone();
        self.store.register("sync.status", Arc::new(move |_, _| Ok(serde_json::to_value(s2.status()).unwrap_or(Value::Null))));
        // Override the store's auth handlers so the sync engine's in-memory status/backoff resets with the wipe.
        let s3 = sync.clone();
        self.store.register(
            "auth.signIn",
            Arc::new(move |_, a| {
                let sub = a.get("sub").and_then(Value::as_str).filter(|x| !x.is_empty()).ok_or_else(|| EngineError::invalid("sub (string) is required"))?;
                let wiped = s3.sign_in(sub).map_err(ee)?;
                Ok(json!({"userId": sub, "wiped": wiped}))
            }),
        );
        let s4 = sync;
        self.store.register(
            "auth.signOut",
            Arc::new(move |st, a| {
                let force = a.get("force").and_then(Value::as_bool).unwrap_or(false);
                let n = st.unpushed_ops()?;
                s4.sign_out(force).map_err(sync_err_to_engine)?;
                Ok(json!({"wiped": true, "droppedOps": n}))
            }),
        );
    }

    /// Import the legacy widget queue (`frog.widget.pending`). Returns the JSON the caller must write back.
    pub fn import_widget_pending(&self, pending_json: &str) -> Result<Value, EngineError> {
        let r = widget::import_pending(&*self.sync_store, pending_json).map_err(ee)?;
        if r.imported > 0 {
            self.store.emit(vec!["set_logs".into()], "widget");
        }
        Ok(json!({"imported": r.imported, "already": r.already, "orphaned": r.orphaned, "deferred": r.deferred, "remainingJson": r.remaining_json}))
    }

    pub fn sync_run(&self, jwt: &str) -> Value {
        self.sync.run(&FixedToken(jwt.to_string()), true);
        let s = self.sync.status();
        serde_json::to_value(s).unwrap_or(Value::Null)
    }
}

static ENGINE: OnceLock<Engine> = OnceLock::new();
static BOOT: Mutex<()> = Mutex::new(());

pub fn get() -> Option<&'static Engine> {
    ENGINE.get()
}

pub fn envelope_err(e: EngineError, op: &str) -> String {
    json!({"ok": false, "error": e.with_op(op)}).to_string()
}
pub fn envelope_ok(v: Value) -> String {
    json!({"ok": true, "value": v}).to_string()
}

/// Idempotent; the first call opens the store, later calls return the current BootInfo.
pub fn boot(args_json: &str) -> String {
    let t0 = std::time::Instant::now();
    let a: Value = serde_json::from_str(if args_json.is_empty() { "{}" } else { args_json }).unwrap_or(Value::Null);
    let _g = BOOT.lock().unwrap();
    if ENGINE.get().is_none() {
        let Some(dir) = a.get("dbDir").and_then(Value::as_str).filter(|d| !d.is_empty()) else {
            return envelope_err(EngineError::invalid("dbDir (string) is required").with_detail(json!({"arg": "dbDir"})), "boot");
        };
        match Engine::open(Path::new(dir)) {
            Ok(e) => {
                let _ = ENGINE.set(e);
            }
            Err(e) => return envelope_err(e, "boot"),
        }
    }
    let e = ENGINE.get().unwrap();
    if let Some(tz) = a.get("timeZone").and_then(Value::as_str) {
        let _ = e.store.set_locale(tz, a.get("firstWeekday").and_then(Value::as_i64).unwrap_or(1));
    }
    // Widget queue: deferred until the first snapshot has landed; the Swift host re-offers it after each sync.
    match e.store.boot_info() {
        Ok(mut info) => {
            info["warmupMs"] = json!(t0.elapsed().as_secs_f64() * 1000.0);
            envelope_ok(info)
        }
        Err(err) => envelope_err(err, "boot"),
    }
}

pub fn call(method: &str, args_json: &str) -> String {
    match get() {
        Some(e) => e.store.call_json(method, args_json),
        None => envelope_err(EngineError::new("NOT_BOOTED", "engine not booted"), method),
    }
}
pub fn call_widget(method: &str, args_json: &str) -> String {
    match get() {
        Some(e) => {
            let r = serde_json::from_str::<Value>(if args_json.is_empty() { "{}" } else { args_json }).map_err(EngineError::from).and_then(|a| e.store.call_widget(method, &a));
            match r {
                Ok(v) => envelope_ok(v),
                Err(x) => envelope_err(x, method),
            }
        }
        None => envelope_err(EngineError::new("NOT_BOOTED", "engine not booted"), method),
    }
}
/// Online-only methods (media.put, token.*, exercise.publish, account.delete): see `online.rs`. Blocking; Swift runs it
/// off the JS thread.
pub fn call_async(method: &str, args_json: &str) -> String {
    let Some(e) = get() else {
        return envelope_err(EngineError::new("NOT_BOOTED", "engine not booted"), method);
    };
    let r = serde_json::from_str::<Value>(if args_json.is_empty() { "{}" } else { args_json }).map_err(EngineError::from).and_then(|a| online::call(&e.store, method, &a));
    match r {
        Ok(v) => envelope_ok(v),
        Err(x) => envelope_err(x, method),
    }
}
pub fn sync_run(jwt: &str) -> String {
    online::remember_jwt(jwt);
    if let Some(e) = get() {
        let _ = online::drain_uploads(&e.store, jwt);
    }
    match get() {
        Some(e) => envelope_ok(e.sync_run(jwt)),
        None => envelope_err(EngineError::new("NOT_BOOTED", "engine not booted"), "sync.run"),
    }
}
pub fn import_widget_pending(pending_json: &str) -> String {
    match get() {
        Some(e) => match e.import_widget_pending(pending_json) {
            Ok(v) => envelope_ok(v),
            Err(x) => envelope_err(x, "widget.importPending"),
        },
        None => envelope_err(EngineError::new("NOT_BOOTED", "engine not booted"), "widget.importPending"),
    }
}
