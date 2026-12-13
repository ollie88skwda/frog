//! Status/error shapes mirroring `apps/mobile/src/engine/types.ts` (SyncStatus, EngineError).
use serde::Serialize;
use serde_json::Value;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum SyncState {
    Idle,
    Syncing,
    Snapshot,
    Offline,
    AuthRequired,
    Error,
    SignedOut,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotProgress {
    pub done: bool,
    pub progress: f64,
    pub label: String,
}

/// Matches the TS `EngineError` (subset the sync engine produces).
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SyncError {
    pub code: String, // NETWORK | AUTH_REQUIRED | USER_MISMATCH | NO_USER | SERVER_REJECTED | DB_ERROR | INTERNAL
    pub op: String,
    pub message: String,
    pub kind: String, // transient | invalid | human | unknown
    pub retry_safe: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub next: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SyncStatus {
    pub state: SyncState,
    pub pending_ops: u32,
    pub dead_ops: u32,
    pub last_push_at: Option<i64>,
    pub last_pull_at: Option<i64>,
    pub snapshot: SnapshotProgress,
    pub last_error: Option<SyncError>,
}

impl SyncStatus {
    pub fn initial() -> Self {
        Self {
            state: SyncState::Idle,
            pending_ops: 0,
            dead_ops: 0,
            last_push_at: None,
            last_pull_at: None,
            snapshot: SnapshotProgress { done: false, progress: 0.0, label: String::new() },
            last_error: None,
        }
    }
}
