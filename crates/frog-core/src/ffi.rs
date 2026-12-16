//! The uniffi surface of FFI.md (names are what FrogEngineHost.swift / FrogCoreModule.swift call).
//! Thin: everything is in `crate::engine`.
use crate::engine::{self, wiring};
use crate::sync::transport::{HttpResponse as SyncResponse, HttpTransport as SyncTransport, TransportError as SyncError, TransportErrorKind};
use std::sync::Arc;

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
    /// Upload this local file as the raw request body (instead of `body`).
    pub body_file: Option<String>,
    /// Write the response body to this local file (response `body` is then empty).
    pub save_to: Option<String>,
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

/// Implemented in Swift with URLSession. Rust calls it from its sync thread, never while holding the DB lock (M9).
#[uniffi::export(with_foreign)]
pub trait HttpTransport: Send + Sync {
    fn send(&self, req: HttpRequest) -> Result<HttpResponse, TransportError>;
}

/// `onChange` | `onSyncStatus` with a JSON payload.
#[uniffi::export(with_foreign)]
pub trait EngineListener: Send + Sync {
    fn on_event(&self, event: String, payload_json: String);
}

struct Adapter(Arc<dyn HttpTransport>);
impl SyncTransport for Adapter {
    fn send_file(&self, r: &crate::sync::transport::FileRequest) -> Result<SyncResponse, SyncError> {
        let mut headers = vec![];
        if !r.content_type.is_empty() {
            headers.push(HttpHeader { name: "Content-Type".into(), value: r.content_type.clone() });
        }
        if !r.bearer.is_empty() {
            headers.push(HttpHeader { name: "Authorization".into(), value: format!("Bearer {}", r.bearer) });
        }
        let req = HttpRequest { method: r.method.clone(), url: r.url.clone(), headers, body: None, timeout_ms: r.timeout_ms.min(u32::MAX as u64) as u32, body_file: r.upload_file.clone(), save_to: r.save_to.clone() };
        match self.0.send(req) {
            Ok(x) => Ok(SyncResponse { status: x.status, body: x.body }),
            Err(TransportError::Offline { msg }) | Err(TransportError::Timeout { msg }) => Err(SyncError { kind: TransportErrorKind::Offline, message: msg }),
            Err(TransportError::Failed { msg }) => Err(SyncError { kind: TransportErrorKind::Other, message: msg }),
        }
    }
    fn post(&self, url: &str, bearer: &str, body: &str, timeout_ms: u64) -> Result<SyncResponse, SyncError> {
        let mut headers = vec![HttpHeader { name: "Content-Type".into(), value: "application/json".into() }];
        if !bearer.is_empty() {
            headers.push(HttpHeader { name: "Authorization".into(), value: format!("Bearer {bearer}") });
        }
        let req = HttpRequest { method: "POST".into(), url: url.into(), headers, body: Some(body.into()), timeout_ms: timeout_ms.min(u32::MAX as u64) as u32, body_file: None, save_to: None };
        match self.0.send(req) {
            Ok(r) => Ok(SyncResponse { status: r.status, body: r.body }),
            Err(TransportError::Offline { msg }) | Err(TransportError::Timeout { msg }) => Err(SyncError { kind: TransportErrorKind::Offline, message: msg }),
            Err(TransportError::Failed { msg }) => Err(SyncError { kind: TransportErrorKind::Other, message: msg }),
        }
    }
}

#[uniffi::export]
pub fn engine_set_transport(t: Arc<dyn HttpTransport>) {
    *wiring().transport.lock().unwrap() = Some(Arc::new(Adapter(t)));
}
#[uniffi::export]
pub fn engine_set_listener(l: Arc<dyn EngineListener>) {
    *wiring().sink.lock().unwrap() = Some(Arc::new(move |ev: &str, json: &str| l.on_event(ev.to_string(), json.to_string())));
}
#[uniffi::export]
pub fn engine_set_server_url(url: String) {
    *wiring().server_url.lock().unwrap() = Some(url);
}
#[uniffi::export]
pub fn engine_version() -> String {
    format!("frog-core-{}", env!("CARGO_PKG_VERSION"))
}
#[uniffi::export]
pub fn engine_boot(args_json: String) -> String {
    engine::boot(&args_json)
}
#[uniffi::export]
pub fn engine_call(method: String, args_json: String) -> String {
    engine::call(&method, &args_json)
}
/// Same path as `engine_call`, change events tagged `widget` (App Intents / widget writes).
#[uniffi::export]
pub fn engine_call_widget(method: String, args_json: String) -> String {
    engine::call_widget(&method, &args_json)
}
#[uniffi::export]
pub fn engine_call_async(method: String, args_json: String) -> String {
    engine::call_async(&method, &args_json)
}
#[uniffi::export]
pub fn engine_sync_run(jwt: String) -> String {
    engine::sync_run(&jwt)
}
/// Legacy widget queue import (`frog.widget.pending`). Swift reads the App Group key, calls this, writes `remainingJson` back.
#[uniffi::export]
pub fn engine_import_widget_pending(pending_json: String) -> String {
    engine::import_widget_pending(&pending_json)
}
