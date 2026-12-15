//! Applies server rows to the local mirror (WP3 calls these inside its own pull/snapshot loop).
//! Idempotent upsert by id (overlap re-delivery is harmless). Dirty-merge (contract 2.3): when the local row has
//! unpushed ops and the server row is newer, take the server row and re-apply the still-queued ops on top, per field.
use super::db::{get_row, Store};
use super::error::R;
use super::outbox;
use super::rowconv::{to_sql, Row};
use rusqlite::params_from_iter;
use serde_json::Value;

impl Store {
    /// Upserts `rows` of `table` in one transaction. Returns how many rows changed locally. Emits one event (source `sync`).
    pub fn apply_server_rows(&self, table: &str, rows: &[Row]) -> R<usize> {
        let m = self.schema.table(table)?;
        let mut rec = super::db::Rec::default();
        let n = self.with_writer(|c| {
            let tx = c.transaction()?;
            let mut n = 0;
            let cols = m.cols.iter().map(|c| format!("\"{}\"", c.name)).collect::<Vec<_>>().join(",");
            let ph = vec!["?"; m.cols.len()].join(",");
            let upd = m.cols.iter().filter(|c| c.name != "id").map(|c| format!("\"{0}\"=excluded.\"{0}\"", c.name)).collect::<Vec<_>>().join(",");
            let sql = format!("INSERT INTO \"{table}\" ({cols}, _dirty) VALUES ({ph}, ?) ON CONFLICT(id) DO UPDATE SET {upd}, _dirty=excluded._dirty");
            for srv in rows {
                let Some(id) = srv.get("id").and_then(Value::as_str) else { continue };
                let local = get_row(&tx, m, id)?;
                let dirty: bool = tx.query_row("SELECT count(*) FROM outbox WHERE tbl=?1 AND rowId=?2", [table, id], |r| r.get::<_, i64>(0))? > 0;
                let mut merged: Row = srv.clone();
                if dirty {
                    let su = srv.get("updatedAt").and_then(Value::as_f64).unwrap_or(0.0);
                    let lu = local.as_ref().and_then(|l| l.get("updatedAt")).and_then(Value::as_f64).unwrap_or(0.0);
                    if su < lu {
                        continue; // our pending edit is newer; push will win
                    }
                    for op in outbox::list_for_row(&tx, table, id)? {
                        if let Some(b) = op.body.as_object() {
                            for (k, v) in b {
                                if m.has(k) && k != "id" && k != "ownerId" {
                                    merged.insert(k.clone(), v.clone());
                                }
                            }
                        }
                    }
                }
                let mut args: Vec<rusqlite::types::Value> = m.cols.iter().map(|c| to_sql(c.kind, merged.get(&c.name).unwrap_or(&Value::Null))).collect();
                args.push(rusqlite::types::Value::Integer(dirty as i64));
                tx.prepare_cached(&sql)?.execute(params_from_iter(args))?;
                n += 1;
                rec.note(&tx, &self.schema, table, id, local.as_ref(), Some(&merged));
            }
            tx.commit()?;
            Ok(n)
        })?;
        if n > 0 {
            self.emit_rows(vec![table.to_string()], "sync", rec);
        }
        Ok(n)
    }

    /// `op:"gone"`: the server no longer has/exposes the row; drop it locally (and any queued ops for it).
    pub fn apply_gone(&self, table: &str, id: &str) -> R<()> {
        self.schema.table(table)?;
        let mut rec = super::db::Rec::default();
        self.with_writer(|c| {
            let m = self.schema.table(table)?;
            let before = get_row(c, m, id)?;
            if let Some(b) = &before {
                rec.note(c, &self.schema, table, id, Some(b), None);
            }
            c.execute(&format!("DELETE FROM \"{table}\" WHERE id=?1"), [id])?;
            c.execute("DELETE FROM outbox WHERE tbl=?1 AND rowId=?2", [table, id])?;
            Ok(())
        })?;
        self.emit_rows(vec![table.to_string()], "sync", rec);
        Ok(())
    }
}
