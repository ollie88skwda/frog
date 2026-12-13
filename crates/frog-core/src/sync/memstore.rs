//! In-memory reference implementation of [`SyncStore`] (tests, and the spec WP1 implements over SQLite).
use super::store::*;
use serde_json::Value;
use std::collections::{BTreeMap, HashMap};
use std::sync::Mutex;

#[derive(Clone, Default)]
struct Inner {
    rows: HashMap<(String, String), Value>,
    outbox: BTreeMap<i64, OutboxOp>,
    meta: HashMap<String, String>,
    next_seq: i64,
}

#[derive(Default)]
pub struct MemStore {
    inner: Mutex<Inner>,
}

impl MemStore {
    pub fn new(user_id: Option<&str>) -> Self {
        let s = Self::default();
        if let Some(u) = user_id {
            s.meta_set("userId", u).unwrap();
        }
        s
    }
    pub fn all_rows(&self, table: &str) -> Vec<Value> {
        let g = self.inner.lock().unwrap();
        let mut v: Vec<Value> = g.rows.iter().filter(|((t, _), _)| t == table).map(|(_, r)| r.clone()).collect();
        v.sort_by_key(|r| r["id"].as_str().unwrap_or("").to_string());
        v
    }
    pub fn row(&self, table: &str, id: &str) -> Option<Value> {
        self.inner.lock().unwrap().rows.get(&(table.into(), id.into())).cloned()
    }
    pub fn put_row(&self, table: &str, row: Value) {
        let id = row["id"].as_str().unwrap().to_string();
        self.inner.lock().unwrap().rows.insert((table.into(), id), row);
    }
    pub fn outbox(&self) -> Vec<OutboxOp> {
        self.inner.lock().unwrap().outbox.values().cloned().collect()
    }
    /// Local write helper: row + outbox op in one transaction (what WP1's writers do).
    pub fn local_put(&self, table: &str, row: Value, ts: i64) {
        let user = self.meta_get("userId").unwrap().unwrap_or_default();
        let id = row["id"].as_str().unwrap().to_string();
        let mut g = self.inner.lock().unwrap();
        // collapse into a pending put of the same row IN PLACE (M4)
        let existing = g.outbox.iter().find(|(_, o)| o.table == table && o.row_id == id && !o.dead && o.kind == OpKind::Put).map(|(s, _)| *s);
        g.rows.insert((table.into(), id.clone()), row.clone());
        if let Some(seq) = existing {
            let o = g.outbox.get_mut(&seq).unwrap();
            o.row = Some(row);
            o.ts = ts;
            return;
        }
        g.next_seq += 1;
        let seq = g.next_seq;
        g.outbox.insert(seq, OutboxOp { seq, op_id: uuid(), user_id: user, kind: OpKind::Put, table: table.into(), row_id: id, row: Some(row), patch: None, ts, attempts: 0, last_error: None, dead: false });
    }
    pub fn local_patch(&self, table: &str, id: &str, patch: Value, ts: i64) {
        let user = self.meta_get("userId").unwrap().unwrap_or_default();
        let mut g = self.inner.lock().unwrap();
        if let Some(Value::Object(r)) = g.rows.get_mut(&(table.into(), id.into())) {
            if let Value::Object(p) = &patch {
                for (k, v) in p {
                    r.insert(k.clone(), v.clone());
                }
            }
            r.insert("updatedAt".into(), Value::from(ts));
        }
        g.next_seq += 1;
        let seq = g.next_seq;
        g.outbox.insert(seq, OutboxOp { seq, op_id: uuid(), user_id: user, kind: OpKind::Patch, table: table.into(), row_id: id.into(), row: None, patch: Some(patch), ts, attempts: 0, last_error: None, dead: false });
    }
    pub fn local_delete(&self, table: &str, id: &str, ts: i64) {
        let user = self.meta_get("userId").unwrap().unwrap_or_default();
        let mut g = self.inner.lock().unwrap();
        if let Some(Value::Object(r)) = g.rows.get_mut(&(table.into(), id.into())) {
            r.insert("deletedAt".into(), Value::from(ts));
            r.insert("updatedAt".into(), Value::from(ts));
        }
        g.next_seq += 1;
        let seq = g.next_seq;
        g.outbox.insert(seq, OutboxOp { seq, op_id: uuid(), user_id: user, kind: OpKind::Delete, table: table.into(), row_id: id.into(), row: None, patch: None, ts, attempts: 0, last_error: None, dead: false });
    }
}

pub fn uuid() -> String {
    use std::sync::atomic::{AtomicU64, Ordering};
    static C: AtomicU64 = AtomicU64::new(0x9E3779B97F4A7C15);
    let mut x = C.fetch_add(0x9E3779B97F4A7C15, Ordering::Relaxed) ^ (std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos() as u64);
    let mut next = || {
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        x
    };
    let (a, b) = (next(), next());
    format!("{:08x}-{:04x}-4{:03x}-a{:03x}-{:012x}", (a >> 32) as u32, (a >> 16) as u16, (a & 0xfff) as u16, (b & 0xfff) as u16, b >> 16 & 0xffff_ffff_ffff)
}

struct Tx<'a>(&'a mut Inner);

impl SyncTx for Tx<'_> {
    fn get_row(&mut self, table: &str, id: &str) -> StoreResult<Option<Value>> {
        Ok(self.0.rows.get(&(table.into(), id.into())).cloned())
    }
    fn upsert_row(&mut self, table: &str, row: &Value) -> StoreResult<()> {
        let id = row["id"].as_str().ok_or_else(|| StoreError("row without id".into()))?.to_string();
        self.0.rows.insert((table.into(), id), row.clone());
        Ok(())
    }
    fn delete_row(&mut self, table: &str, id: &str) -> StoreResult<()> {
        self.0.rows.remove(&(table.into(), id.into()));
        Ok(())
    }
    fn find_rows(&mut self, table: &str, field: &str, value: &Value) -> StoreResult<Vec<Value>> {
        Ok(self.0.rows.iter().filter(|((t, _), r)| t == table && r.get(field).unwrap_or(&Value::Null) == value).map(|(_, r)| r.clone()).collect())
    }
    fn pending_ops(&mut self, table: &str, id: &str) -> StoreResult<Vec<OutboxOp>> {
        Ok(self.0.outbox.values().filter(|o| o.table == table && o.row_id == id && !o.dead).cloned().collect())
    }
    fn enqueue(&mut self, op: &OutboxOp) -> StoreResult<i64> {
        self.0.next_seq += 1;
        let mut o = op.clone();
        o.seq = self.0.next_seq;
        self.0.outbox.insert(o.seq, o);
        Ok(self.0.next_seq)
    }
    fn meta_get(&mut self, key: &str) -> StoreResult<Option<String>> {
        Ok(self.0.meta.get(key).cloned())
    }
    fn meta_set(&mut self, key: &str, value: &str) -> StoreResult<()> {
        self.0.meta.insert(key.into(), value.into());
        Ok(())
    }
}

impl SyncStore for MemStore {
    fn tx(&self, f: &mut dyn FnMut(&mut dyn SyncTx) -> StoreResult<()>) -> StoreResult<()> {
        let mut g = self.inner.lock().unwrap();
        let backup = g.clone();
        let r = f(&mut Tx(&mut g));
        if r.is_err() {
            *g = backup;
        }
        r
    }
    fn next_ops(&self, after_seq: i64, limit: usize) -> StoreResult<Vec<OutboxOp>> {
        Ok(self.inner.lock().unwrap().outbox.values().filter(|o| !o.dead && o.seq > after_seq).take(limit).cloned().collect())
    }
    fn settle(&self, results: &[(i64, Settle)]) -> StoreResult<()> {
        let mut g = self.inner.lock().unwrap();
        for (seq, s) in results {
            match s {
                Settle::Done | Settle::Drop { .. } => {
                    g.outbox.remove(seq);
                }
                Settle::Retry { message, .. } => {
                    if let Some(o) = g.outbox.get_mut(seq) {
                        o.attempts += 1;
                        o.last_error = Some(message.clone());
                    }
                }
                Settle::Dead { message, .. } => {
                    if let Some(o) = g.outbox.get_mut(seq) {
                        o.attempts += 1;
                        o.dead = true;
                        o.last_error = Some(message.clone());
                    }
                }
            }
        }
        Ok(())
    }
    fn counts(&self) -> StoreResult<OutboxCounts> {
        let g = self.inner.lock().unwrap();
        Ok(OutboxCounts { pending: g.outbox.values().filter(|o| !o.dead).count() as u32, dead: g.outbox.values().filter(|o| o.dead).count() as u32 })
    }
    fn meta_get(&self, key: &str) -> StoreResult<Option<String>> {
        Ok(self.inner.lock().unwrap().meta.get(key).cloned())
    }
    fn meta_set(&self, key: &str, value: &str) -> StoreResult<()> {
        self.inner.lock().unwrap().meta.insert(key.into(), value.into());
        Ok(())
    }
    fn wipe(&self) -> StoreResult<()> {
        let mut g = self.inner.lock().unwrap();
        g.rows.clear();
        g.outbox.clear();
        g.meta.clear();
        Ok(())
    }
}
