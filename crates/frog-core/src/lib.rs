//! Frog on-device core (spike). Domain logic comes from the frog-domain crate
//! (the TS unit tests are the parity oracle) plus an offline-first SQLite store
//! with an outbox the sync engine drains to Convex.
uniffi::setup_scaffolding!();

pub mod engine;
pub mod ffi;
pub mod ffi_domain;
pub mod store;
pub mod sync;
pub mod views;

pub use ffi_domain::*;
pub use store::*;

/// Smallest possible FFI call, used to measure bridge round-trip cost.
#[uniffi::export]
pub fn ping(x: u32) -> u32 {
    x.wrapping_add(1)
}

#[uniffi::export]
pub fn core_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}
