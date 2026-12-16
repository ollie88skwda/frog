//! Local store (WP1). SQLite in WAL mode: one writer connection, one separate read-only connection.
//! Layout: `schema` (migrations + column metadata), `db` (Store, Tx, change events), `outbox`
//! (ops with in-place collapse), `meta` (boot/auth/wipe), `seed` (bundled global seed), `read` (RowSource),
//! `ops_*` (write methods of API.md), `dispatch` (`Store::call`), `apply` (server rows -> local, for WP3).
//! `spike` is the old WP0 spike store (`FrogStore`, uniffi) kept until WP5 replaces the bridge.
pub mod spike;
pub mod error;
pub mod rowconv;
pub mod schema;
pub mod db;
pub mod outbox;
pub mod read;
pub mod meta;
pub mod seed;
pub mod apply;
pub mod view_source;
pub(crate) mod ops_session;
mod ops_library;
pub(crate) mod ops_routine;
mod ops_misc;
pub mod dispatch;

pub use spike::*;
pub use db::{ChangeEvent, Store, Tx};
pub use error::EngineError;
pub use read::{RowQuery, RowSource};
pub use rowconv::Row;

#[cfg(test)]
mod tests;
