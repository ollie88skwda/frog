//! The first-download flag survives a relaunch, so the app never says "Downloading your account" over data it already has.
use frog_core::sync::engine::{EngineConfig, SyncEngine};
use frog_core::sync::memstore::MemStore;
use frog_core::sync::store::SyncStore;
use frog_core::sync::transport::{HttpResponse, HttpTransport, TransportError, TransportErrorKind};
use std::sync::Arc;

struct Offline;
impl HttpTransport for Offline {
    fn post(&self, _: &str, _: &str, _: &str, _: u64) -> Result<HttpResponse, TransportError> {
        Err(TransportError { kind: TransportErrorKind::Offline, message: "airplane mode".into() })
    }
}
fn boot(store: Arc<MemStore>) -> SyncEngine {
    SyncEngine::new(store, Arc::new(Offline), EngineConfig::new("http://127.0.0.1:1"))
}

#[test]
fn downloaded_account_is_not_pending_after_relaunch() {
    let store = Arc::new(MemStore::new(Some("u1")));
    store.meta_set("snapshotDone", "1").unwrap();
    assert!(boot(store).status().snapshot.done);
}
#[test]
fn fresh_account_is_pending() {
    assert!(!boot(Arc::new(MemStore::new(Some("u1")))).status().snapshot.done);
}
#[test]
fn switching_account_is_pending_again() {
    let store = Arc::new(MemStore::new(Some("u1")));
    store.meta_set("snapshotDone", "1").unwrap();
    let e = boot(store);
    assert!(e.sign_in("u2").unwrap());
    assert!(!e.status().snapshot.done);
}
