//! Test adapter: the `MemStore` test helper API (all_rows/row/outbox/local_*) over the real SQLite store,
//! so sync_e2e runs unchanged against `SqliteSyncStore`. Local writes use WP1's own outbox (`store::outbox::enqueue`,
//! in-place collapse) in one writer transaction with the row write.
use frog_core::store::db::OpenOpts;
use frog_core::store::{outbox, RowQuery, RowSource, Store};
use frog_core::sync::sqlite_store::SqliteSyncStore;
use frog_core::sync::store::*;
use serde_json::Value;
use std::sync::Arc;

pub struct TStore {
    pub inner: SqliteSyncStore,
    dir: std::path::PathBuf,
}
impl Drop for TStore {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

impl TStore {
    pub fn new(user_id: Option<&str>) -> Self {
        let dir = std::env::temp_dir().join(format!("fm-wp15-e2e-{}", frog_core::sync::memstore::uuid()));
        let st = Arc::new(Store::open(&dir, OpenOpts::default()).unwrap());
        let s = Self { inner: SqliteSyncStore::new(st), dir };
        if let Some(u) = user_id {
            SyncStore::meta_set(&s.inner, "userId", u).unwrap();
        }
        s
    }
    fn st(&self) -> &Store {
        self.inner.store()
    }
    pub fn all_rows(&self, table: &str) -> Vec<Value> {
        self.st().find(&RowQuery::table(table).with_deleted().asc("id")).unwrap().into_iter().map(Value::Object).collect()
    }
    pub fn row(&self, table: &str, id: &str) -> Option<Value> {
        self.st().get(table, id).unwrap().map(Value::Object)
    }
    pub fn outbox(&self) -> Vec<OutboxOp> {
        let mut v = self.inner.next_ops(0, 1_000_000).unwrap();
        let dead = self.st().with_reader(|c| outbox::list(c, "dead", 100000)).unwrap();
        v.extend(dead.into_iter().map(|o| OutboxOp { seq: o.seq, op_id: o.op_id, user_id: o.user_id, kind: OpKind::Patch, table: o.table, row_id: o.row_id, row: None, patch: None, ts: o.ts, attempts: o.attempts as u32, last_error: None, dead: true }));
        v
    }
    fn write(&self, table: &str, kind: &str, id: &str, row_after: Value, body: Value, ts: i64) {
        let user = SyncStore::meta_get(&self.inner, "userId").unwrap().unwrap_or_default();
        let mut rows = vec![row_after];
        let (t, k, i) = (table.to_string(), kind.to_string(), id.to_string());
        self.inner
            .tx(&mut |tx| {
                tx.upsert_row(&t, &rows.pop().unwrap_or(Value::Null).clone())?;
                Ok(())
            })
            .ok();
        self.st().with_writer(|c| outbox::enqueue(c, &user, ts, &k, &t, &i, &body)).unwrap();
        let _ = self.st().with_writer(|c| Ok(c.execute(&format!("UPDATE \"{t}\" SET _dirty=1 WHERE id=?1"), [&i])?));
    }
    pub fn local_put(&self, table: &str, mut row: Value, ts: i64) {
        let user = SyncStore::meta_get(&self.inner, "userId").unwrap().unwrap_or_default();
        row["ownerId"] = Value::String(user);
        let id = row["id"].as_str().unwrap().to_string();
        self.write(table, "put", &id, row.clone(), row, ts);
    }
    pub fn local_patch(&self, table: &str, id: &str, patch: Value, ts: i64) {
        let mut row = self.row(table, id).expect("row");
        for (k, v) in patch.as_object().unwrap() {
            row[k] = v.clone();
        }
        row["updatedAt"] = Value::from(ts);
        self.write(table, "patch", id, row, patch, ts);
    }
    pub fn local_delete(&self, table: &str, id: &str, ts: i64) {
        let mut row = self.row(table, id).expect("row");
        row["deletedAt"] = Value::from(ts);
        row["updatedAt"] = Value::from(ts);
        self.write(table, "delete", id, row, serde_json::json!({"deletedAt": ts, "updatedAt": ts}), ts);
    }
}

impl SyncStore for TStore {
    fn tx(&self, f: &mut dyn FnMut(&mut dyn SyncTx) -> StoreResult<()>) -> StoreResult<()> {
        self.inner.tx(f)
    }
    fn next_ops(&self, a: i64, l: usize) -> StoreResult<Vec<OutboxOp>> {
        self.inner.next_ops(a, l)
    }
    fn settle(&self, r: &[(i64, Settle)]) -> StoreResult<()> {
        self.inner.settle(r)
    }
    fn counts(&self) -> StoreResult<OutboxCounts> {
        self.inner.counts()
    }
    fn meta_get(&self, k: &str) -> StoreResult<Option<String>> {
        SyncStore::meta_get(&self.inner, k)
    }
    fn meta_set(&self, k: &str, v: &str) -> StoreResult<()> {
        SyncStore::meta_set(&self.inner, k, v)
    }
    fn wipe(&self) -> StoreResult<()> {
        self.inner.wipe()
    }
}
