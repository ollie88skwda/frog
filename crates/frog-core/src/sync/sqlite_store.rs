//! `SyncStore`/`SyncTx` over WP1's SQLite [`Store`]. Uses the store's own outbox (`store::outbox`), schema metadata,
//! row conversion, `wipe` and `sync_meta` helpers; the sync engine's merge rules stay in `sync::merge`.
//! Locking (M9): `tx` holds the writer connection only while its closure runs; every other method is one short
//! statement. The engine never calls any of them while waiting on the network or the token provider.
use super::store::*;
use crate::store::db::{get_row, meta_get, meta_set};
use crate::store::error::EngineError;
use crate::store::outbox;
use crate::store::rowconv::{to_sql, Row};
use crate::store::{RowQuery, Store};
use rusqlite::{params_from_iter, Connection};
use serde_json::Value;
use std::sync::Arc;

pub struct SqliteSyncStore {
    store: Arc<Store>,
}

impl SqliteSyncStore {
    pub fn new(store: Arc<Store>) -> Self {
        Self { store }
    }
    pub fn store(&self) -> &Arc<Store> {
        &self.store
    }
}

fn se(e: impl std::fmt::Display) -> StoreError {
    StoreError(e.to_string())
}
fn se_eng(e: EngineError) -> StoreError {
    StoreError(format!("{}: {}{}", e.code, e.message, e.cause.map(|c| format!(" ({c})")).unwrap_or_default()))
}

fn op_from(c: &Connection, o: outbox::Op) -> OutboxOp {
    let last_error: Option<String> = c.query_row("SELECT lastError FROM outbox WHERE seq=?1", [o.seq], |r| r.get(0)).ok().flatten();
    let kind = match o.kind.as_str() {
        "put" => OpKind::Put,
        "delete" => OpKind::Delete,
        _ => OpKind::Patch,
    };
    let (row, patch) = match kind {
        OpKind::Put => (Some(o.body), None),
        OpKind::Patch => (None, Some(o.body)),
        OpKind::Delete => (None, None),
    };
    OutboxOp { seq: o.seq, op_id: o.op_id, user_id: o.user_id, kind, table: o.table, row_id: o.row_id, row, patch, ts: o.ts, attempts: o.attempts as u32, last_error, dead: o.status == "dead" }
}

struct SqlTx<'a> {
    c: &'a Connection,
    store: &'a Store,
}

impl SqlTx<'_> {
    fn live_ops(&self, table: &str, id: &str) -> Result<Vec<outbox::Op>, StoreError> {
        Ok(outbox::list_for_row(self.c, table, id).map_err(se_eng)?.into_iter().filter(|o| o.status != "dead").collect())
    }
}

impl SyncTx for SqlTx<'_> {
    fn get_row(&mut self, table: &str, id: &str) -> StoreResult<Option<Value>> {
        let m = self.store.schema().table(table).map_err(se_eng)?;
        Ok(get_row(self.c, m, id).map_err(se_eng)?.map(Value::Object))
    }
    fn upsert_row(&mut self, table: &str, row: &Value) -> StoreResult<()> {
        let m = self.store.schema().table(table).map_err(se_eng)?;
        let obj = row.as_object().ok_or_else(|| StoreError("row is not an object".into()))?;
        let id = obj.get("id").and_then(Value::as_str).ok_or_else(|| StoreError("row without id".into()))?;
        let mut r: Row = obj.clone();
        if m.has("ownerId") && !r.contains_key("ownerId") {
            if let Some(u) = meta_get(self.c, "userId").map_err(se_eng)? {
                r.insert("ownerId".into(), Value::String(u)); // widget-imported own rows
            }
        }
        let before = get_row(self.c, m, id).map_err(se_eng)?;
        let dirty = !self.live_ops(table, id)?.is_empty();
        let cols = m.cols.iter().map(|c| format!("\"{}\"", c.name)).collect::<Vec<_>>().join(",");
        let ph = vec!["?"; m.cols.len()].join(",");
        let upd = m.cols.iter().filter(|c| c.name != "id").map(|c| format!("\"{0}\"=excluded.\"{0}\"", c.name)).collect::<Vec<_>>().join(",");
        let sql = format!("INSERT INTO \"{table}\" ({cols}, _dirty) VALUES ({ph}, ?) ON CONFLICT(id) DO UPDATE SET {upd}, _dirty=excluded._dirty");
        let mut args: Vec<rusqlite::types::Value> = m.cols.iter().map(|c| to_sql(c.kind, r.get(&c.name).unwrap_or(&Value::Null))).collect();
        args.push(rusqlite::types::Value::Integer(dirty as i64));
        self.c.prepare_cached(&sql).and_then(|mut s| s.execute(params_from_iter(args))).map_err(se)?;
        self.store.record_row(self.c, table, id, before.as_ref(), Some(&r));
        Ok(())
    }
    fn delete_row(&mut self, table: &str, id: &str) -> StoreResult<()> {
        let m = self.store.schema().table(table).map_err(se_eng)?;
        let before = get_row(self.c, m, id).map_err(se_eng)?;
        self.c.execute(&format!("DELETE FROM \"{table}\" WHERE id=?1"), [id]).map_err(se)?;
        if let Some(b) = &before {
            self.store.record_row(self.c, table, id, Some(b), None);
        }
        Ok(())
    }
    fn find_rows(&mut self, table: &str, field: &str, value: &Value) -> StoreResult<Vec<Value>> {
        let q = RowQuery::table(table).eq(field, value.clone()).with_deleted();
        Ok(crate::store::db::find_rows(self.c, self.store.schema(), &q).map_err(se_eng)?.into_iter().map(Value::Object).collect())
    }
    fn pending_ops(&mut self, table: &str, id: &str) -> StoreResult<Vec<OutboxOp>> {
        Ok(self.live_ops(table, id)?.into_iter().map(|o| op_from(self.c, o)).collect())
    }
    fn enqueue(&mut self, op: &OutboxOp) -> StoreResult<i64> {
        let body = match op.kind {
            OpKind::Put => op.row.clone(),
            OpKind::Patch => op.patch.clone(),
            OpKind::Delete => None,
        }
        .unwrap_or(Value::Null);
        self.c
            .prepare_cached("INSERT INTO outbox(opId,userId,kind,tbl,rowId,body,ts) VALUES(?1,?2,?3,?4,?5,?6,?7)")
            .and_then(|mut s| s.execute(rusqlite::params![op.op_id, op.user_id, op.kind.as_str(), op.table, op.row_id, body.to_string(), op.ts as f64]))
            .map_err(se)?;
        let seq = self.c.last_insert_rowid();
        let _ = self.c.execute(&format!("UPDATE \"{}\" SET _dirty=1 WHERE id=?1", op.table), [&op.row_id]);
        Ok(seq)
    }
    fn meta_get(&mut self, key: &str) -> StoreResult<Option<String>> {
        meta_get(self.c, key).map_err(se_eng)
    }
    fn meta_set(&mut self, key: &str, value: &str) -> StoreResult<()> {
        meta_set(self.c, key, value).map_err(se_eng)
    }
}

impl SyncStore for SqliteSyncStore {
    fn tx(&self, f: &mut dyn FnMut(&mut dyn SyncTx) -> StoreResult<()>) -> StoreResult<()> {
        let st = &*self.store;
        st.with_writer(|c| {
            let t = c.transaction()?;
            let r = {
                let mut tx = SqlTx { c: &t, store: st };
                f(&mut tx)
            };
            match r {
                Ok(()) => {
                    t.commit()?;
                    Ok(Ok(()))
                }
                Err(e) => Ok(Err(e)), // dropping `t` rolls back
            }
        })
        .map_err(se_eng)?
    }
    fn next_ops(&self, after_seq: i64, limit: usize) -> StoreResult<Vec<OutboxOp>> {
        self.store
            .with_reader(|c| {
                let mut st = c.prepare_cached("SELECT seq,opId,userId,kind,tbl,rowId,body,ts,attempts,status FROM outbox WHERE status!='dead' AND seq>?1 AND COALESCE(body,'') NOT LIKE '%ath\":\"local:%' ORDER BY seq LIMIT ?2")?;
                let ops = st
                    .query_map(rusqlite::params![after_seq, limit as i64], |r| {
                        Ok(outbox::Op {
                            seq: r.get(0)?,
                            op_id: r.get(1)?,
                            user_id: r.get(2)?,
                            kind: r.get(3)?,
                            table: r.get(4)?,
                            row_id: r.get(5)?,
                            body: serde_json::from_str(&r.get::<_, Option<String>>(6)?.unwrap_or_default()).unwrap_or(Value::Null),
                            ts: r.get::<_, f64>(7)? as i64,
                            attempts: r.get(8)?,
                            status: r.get(9)?,
                        })
                    })?
                    .collect::<Result<Vec<_>, _>>()?;
                Ok(ops.into_iter().map(|o| op_from(c, o)).collect())
            })
            .map_err(se_eng)
    }
    fn settle(&self, results: &[(i64, Settle)]) -> StoreResult<()> {
        self.store
            .with_writer(|c| {
                let t = c.transaction()?;
                let done: Vec<i64> = results.iter().filter(|(_, s)| matches!(s, Settle::Done | Settle::Drop { .. })).map(|(q, _)| *q).collect();
                outbox::ack(&t, &done)?;
                for (seq, s) in results {
                    match s {
                        Settle::Retry { message, .. } => {
                            t.execute("UPDATE outbox SET attempts=attempts+1, lastError=?2 WHERE seq=?1", rusqlite::params![seq, message])?;
                        }
                        Settle::Dead { message, .. } => {
                            t.execute("UPDATE outbox SET attempts=attempts+1, lastError=?2, status='dead' WHERE seq=?1", rusqlite::params![seq, message])?;
                        }
                        _ => {}
                    }
                }
                t.commit()?;
                Ok(())
            })
            .map_err(se_eng)
    }
    fn counts(&self) -> StoreResult<OutboxCounts> {
        self.store
            .with_reader(|c| {
                let p: i64 = c.query_row("SELECT count(*) FROM outbox WHERE status!='dead'", [], |r| r.get(0))?;
                let d: i64 = c.query_row("SELECT count(*) FROM outbox WHERE status='dead'", [], |r| r.get(0))?;
                Ok(OutboxCounts { pending: p as u32, dead: d as u32 })
            })
            .map_err(se_eng)
    }
    fn meta_get(&self, key: &str) -> StoreResult<Option<String>> {
        self.store.with_reader(|c| meta_get(c, key)).map_err(se_eng)
    }
    fn meta_set(&self, key: &str, value: &str) -> StoreResult<()> {
        self.store.with_writer(|c| meta_set(c, key, value)).map_err(se_eng)
    }
    fn wipe(&self) -> StoreResult<()> {
        self.store.wipe().map_err(se_eng)
    }
}
