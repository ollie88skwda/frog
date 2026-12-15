//! WP3 sync engine: snapshot/pull/push between the local store and Convex
//! (`convex/sync.ts`). Pure Rust, no dependency on the WP1 schema: everything
//! the engine needs from the store goes through [`store::SyncStore`] (the
//! assumptions list is in that file's header). `memstore::MemStore` is the
//! reference implementation used by tests; WP1 implements the same trait over
//! SQLite. HTTP goes through [`transport::HttpTransport`] (Swift URLSession in
//! the app, [`stdhttp::StdHttp`] in tests).
pub mod backoff;
pub mod convex;
pub mod engine;
pub mod jwt;
pub mod memstore;
pub mod merge;
pub mod sqlite_store;
pub mod status;
pub mod stdhttp;
pub mod store;
pub mod transport;
pub mod widget;

pub use engine::{EngineConfig, RunReport, SyncEngine, TokenSource};
pub use status::{SyncError, SyncState, SyncStatus};
pub use store::{OpKind, OutboxOp, Settle, StoreError, SyncStore};
pub use transport::{HttpResponse, HttpTransport, TransportError};
