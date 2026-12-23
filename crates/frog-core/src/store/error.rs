//! `EngineError` (types.ts) as a Rust value: stable code, op, kind, retrySafe, detail, cause, source, next.
use serde::Serialize;
use serde_json::{json, Value};

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct EngineError {
    pub code: String,
    pub op: String,
    pub message: String,
    pub kind: String,
    pub retry_safe: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cause: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub source: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub next: Option<String>,
}

pub type R<T> = Result<T, EngineError>;

impl std::fmt::Display for EngineError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{} {}: {}", self.code, self.op, self.message)
    }
}
impl std::error::Error for EngineError {}

impl EngineError {
    pub fn new(code: &str, message: impl Into<String>) -> Self {
        let (kind, retry_safe, next) = match code {
            "NO_USER" | "AUTH_REQUIRED" | "USER_MISMATCH" => ("human", true, "sign in, then retry"),
            "INVALID_ARGS" | "NOT_FOUND" | "PARENT_MISSING" | "UNIQUE_CONFLICT" | "READONLY_ROW" | "TYPE_LOCKED" | "UNKNOWN_METHOD" => {
                ("invalid", true, "fix the input; the call changed nothing")
            }
            "SESSION_OPEN" => ("invalid", true, "continue or finish the workout in detail.openSessionId; the call changed nothing"),
            "END_REQUIRED" => ("invalid", true, "ask for the end time and pass endedAt; the call changed nothing"),
            "NOT_BOOTED" => ("invalid", true, "call boot() first"),
            "NETWORK" | "OFFLINE_ONLY" => ("transient", true, "retry when online"),
            "DB_ERROR" => ("unknown", false, "inspect local state (get the row by id) before retrying"),
            "MIGRATION_FAILED" => ("human", false, "reinstall or restore the database; do not open the file"),
            _ => ("unknown", false, "inspect before retrying"),
        };
        EngineError { code: code.into(), op: String::new(), message: message.into(), kind: kind.into(), retry_safe, detail: None, cause: None, source: None, next: Some(next.into()) }
    }
    pub fn invalid(message: impl Into<String>) -> Self {
        Self::new("INVALID_ARGS", message)
    }
    pub fn not_found(table: &str, id: &str) -> Self {
        Self::new("NOT_FOUND", format!("{table} {id} not found")).with_detail(json!({"table": table, "rowId": id}))
    }
    pub fn with_detail(mut self, d: Value) -> Self {
        self.detail = Some(d);
        self
    }
    pub fn with_op(mut self, op: &str) -> Self {
        if self.op.is_empty() {
            self.op = op.into();
        }
        self
    }
    pub fn with_next(mut self, n: &str) -> Self {
        self.next = Some(n.into());
        self
    }
}

impl From<rusqlite::Error> for EngineError {
    fn from(e: rusqlite::Error) -> Self {
        let mut out = match &e {
            rusqlite::Error::SqliteFailure(f, msg) if f.code == rusqlite::ErrorCode::ConstraintViolation => {
                let m = msg.clone().unwrap_or_default();
                let code = if m.contains("NOT NULL") { "INVALID_ARGS" } else { "UNIQUE_CONFLICT" };
                let mut x = EngineError::new(code, m);
                x.kind = "invalid".into();
                x.retry_safe = true;
                x
            }
            _ => EngineError::new("DB_ERROR", "local database error"),
        };
        out.cause = Some(e.to_string());
        out
    }
}
impl From<serde_json::Error> for EngineError {
    fn from(e: serde_json::Error) -> Self {
        let mut x = EngineError::invalid(format!("bad JSON: {e}"));
        x.cause = Some(e.to_string());
        x
    }
}
