//! The ONLY thing the sync engine needs from the local database.
//!
//! WP1 (store) implements [`SyncStore`] over SQLite; `memstore::MemStore` is a
//! reference implementation for tests. Schema assumptions the integrator must
//! satisfy (everything else is hidden behind these traits):
//!
//! 1. Rows are exchanged as `serde_json::Value` objects in the SERVER shape
//!    (camelCase, `id`, `createdAt`, `updatedAt`, `deletedAt`; contract §1), one
//!    logical table per name in `sync::engine::MIRRORED_TABLES` plus the three
//!    global tables. The store maps them to its typed columns; unknown
//!    server fields must survive a get/upsert round trip (or be dropped
//!    harmlessly: pushes are patches, M1).
//! 2. "Dirty" == the row has at least one live (non-dead) outbox op. No
//!    `_dirty` column is read by the engine; WP1 may keep one for its own use.
//! 3. Outbox ops carry `userId` (B1), stable `opId`, `seq` (FIFO order; edits
//!    collapse IN PLACE keeping the original seq, M4), `kind`, `table`, `rowId`,
//!    `row` (put) / `patch` (patch), `ts`, `attempts`, `lastError`, `dead`.
//! 4. `tx` runs the closure in one SQLite transaction and holds the DB lock
//!    only for its duration. The engine NEVER calls `tx` (or any method)
//!    while waiting on the network or the token provider (M9).
//! 5. `meta_*` is `sync_meta(key, value)`. Keys used: userId, pullSince,
//!    globalSince, snapshotDone, snapshotT0, hasLocalData, snap.* (resume
//!    cursors). WP1 owns `userId`, `schemaVersion`, `seedVersion`.
//! 6. `delete_row` is a HARD delete (server `gone`, natural-key adoption).
//!    Soft deletes are ordinary upserts with `deletedAt` set.
//! 7. `find_rows(table, field, value)` equality over a top-level JSON field.
use serde_json::Value;

#[derive(Debug, Clone)]
pub struct StoreError(pub String);
impl std::fmt::Display for StoreError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "store: {}", self.0)
    }
}
impl std::error::Error for StoreError {}
pub type StoreResult<T> = Result<T, StoreError>;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OpKind {
    Put,
    Patch,
    Delete,
}
impl OpKind {
    pub fn as_str(&self) -> &'static str {
        match self {
            OpKind::Put => "put",
            OpKind::Patch => "patch",
            OpKind::Delete => "delete",
        }
    }
}

#[derive(Debug, Clone)]
pub struct OutboxOp {
    pub seq: i64,
    pub op_id: String,
    pub user_id: String,
    pub kind: OpKind,
    pub table: String,
    pub row_id: String,
    pub row: Option<Value>,
    pub patch: Option<Value>,
    pub ts: i64,
    pub attempts: u32,
    pub last_error: Option<String>,
    pub dead: bool,
}

/// What the engine decided for an op after a push.
#[derive(Debug, Clone, PartialEq)]
pub enum Settle {
    /// Applied on the server: delete from outbox.
    Done,
    /// Final non-error outcome (noop/stale/tombstoned/UNIQUE_CONFLICT handled): delete from outbox.
    Drop { status: String, code: Option<String> },
    /// Leave in outbox; attempts += 1, lastError set.
    Retry { code: String, message: String },
    /// Mark dead (kept for support export, never retried silently).
    Dead { code: String, message: String },
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct OutboxCounts {
    pub pending: u32,
    pub dead: u32,
}

pub trait SyncTx {
    fn get_row(&mut self, table: &str, id: &str) -> StoreResult<Option<Value>>;
    fn upsert_row(&mut self, table: &str, row: &Value) -> StoreResult<()>;
    fn delete_row(&mut self, table: &str, id: &str) -> StoreResult<()>;
    fn find_rows(&mut self, table: &str, field: &str, value: &Value) -> StoreResult<Vec<Value>>;
    /// Live (non-dead) ops for one row, seq order.
    fn pending_ops(&mut self, table: &str, id: &str) -> StoreResult<Vec<OutboxOp>>;
    /// Append (seq assigned by the store); returns seq.
    fn enqueue(&mut self, op: &OutboxOp) -> StoreResult<i64>;
    fn meta_get(&mut self, key: &str) -> StoreResult<Option<String>>;
    fn meta_set(&mut self, key: &str, value: &str) -> StoreResult<()>;
}

pub trait SyncStore: Send + Sync {
    fn tx(&self, f: &mut dyn FnMut(&mut dyn SyncTx) -> StoreResult<()>) -> StoreResult<()>;
    /// Oldest-first live (non-dead) ops with `seq > after_seq`, at most `limit`.
    fn next_ops(&self, after_seq: i64, limit: usize) -> StoreResult<Vec<OutboxOp>>;
    fn settle(&self, results: &[(i64, Settle)]) -> StoreResult<()>;
    fn counts(&self) -> StoreResult<OutboxCounts>;
    fn meta_get(&self, key: &str) -> StoreResult<Option<String>>;
    fn meta_set(&self, key: &str, value: &str) -> StoreResult<()>;
    /// Sign-out / user change: drop every mirrored row, the outbox and sync_meta
    /// (contract §2.7), then re-import the bundled seed (WP1). One transaction.
    fn wipe(&self) -> StoreResult<()>;
}
