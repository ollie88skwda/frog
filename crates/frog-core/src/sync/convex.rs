//! Convex HTTP JSON client (contract §4): `POST {base}/api/{query|mutation}`,
//! body `{"path","format":"json","args"}`, `Authorization: Bearer <jwt>`.
//! Branch on body `status` first, then HTTP code (contract §2.6).
use super::transport::{HttpTransport, TransportErrorKind};
use serde_json::{json, Value};

#[derive(Debug, Clone, PartialEq)]
pub enum CallError {
    /// No connectivity. Retry with backoff, outbox untouched.
    Offline(String),
    /// HTTP 401 or "Not signed in": fetch a fresh token and retry once.
    Auth(String),
    /// 5xx / 429 / 503 (incl. OCC): transient, backoff.
    Transient { http: u16, message: String },
    /// The function itself failed (HTTP 200/560 with status:"error").
    Function { message: String, data: Option<String> },
    /// Unparseable response.
    Protocol(String),
}

impl std::fmt::Display for CallError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{self:?}")
    }
}

#[derive(Clone, Copy)]
pub enum Kind {
    Query,
    Mutation,
}

pub struct ConvexClient<'a> {
    pub base: &'a str,
    pub http: &'a dyn HttpTransport,
    pub timeout_ms: u64,
}

impl<'a> ConvexClient<'a> {
    pub fn call(&self, kind: Kind, path: &str, args: Value, jwt: &str) -> Result<Value, CallError> {
        let ep = match kind {
            Kind::Query => "query",
            Kind::Mutation => "mutation",
        };
        let url = format!("{}/api/{ep}", self.base.trim_end_matches('/'));
        let body = json!({"path": path, "format": "json", "args": args}).to_string();
        let resp = self.http.post(&url, jwt, &body, self.timeout_ms).map_err(|e| match e.kind {
            TransportErrorKind::Offline => CallError::Offline(e.message),
            TransportErrorKind::Other => CallError::Protocol(e.message),
        })?;
        let parsed: Option<Value> = serde_json::from_str(&resp.body).ok();
        if let Some(v) = &parsed {
            match v.get("status").and_then(|s| s.as_str()) {
                Some("success") => return Ok(v.get("value").cloned().unwrap_or(Value::Null)),
                Some("error") => {
                    let msg = v.get("errorMessage").and_then(|x| x.as_str()).unwrap_or("").to_string();
                    let data = v.get("errorData").and_then(|x| x.as_str()).map(|s| s.to_string());
                    if msg.contains("Not signed in") || data.as_deref() == Some("Not signed in") {
                        return Err(CallError::Auth(msg));
                    }
                    return Err(CallError::Function { message: msg, data });
                }
                _ => {}
            }
        }
        match resp.status {
            401 | 403 => Err(CallError::Auth(resp.body.chars().take(200).collect())),
            429 | 500..=599 if resp.status != 560 => Err(CallError::Transient { http: resp.status, message: resp.body.chars().take(200).collect() }),
            s => Err(CallError::Protocol(format!("http {s}: {}", resp.body.chars().take(200).collect::<String>()))),
        }
    }
}
