//! Outbox. Ops carry `userId` (B1) and are strictly ordered by `seq`. Collapse is **in place** (M4): a later edit of a
//! row whose newest op is still `pending` rewrites that op's body and keeps its `seq`, so a parent put never moves
//! behind its children. A delete, or an edit after an inflight/dead/delete op, appends a new op.
use super::error::R;
use rusqlite::{Connection, OptionalExtension};
use serde_json::{json, Value};

pub fn enqueue(c: &Connection, user: &str, ts: i64, kind: &str, table: &str, row_id: &str, body: &Value) -> R<()> {
    let last: Option<(i64, String, String, String)> = c
        .prepare_cached("SELECT seq, kind, status, body FROM outbox WHERE tbl=?1 AND rowId=?2 ORDER BY seq DESC LIMIT 1")?
        .query_row([table, row_id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get::<_, Option<String>>(3)?.unwrap_or_default())))
        .optional()?;
    if let Some((seq, lk, status, lbody)) = last {
        if status == "pending" {
            let old: Value = serde_json::from_str(&lbody).unwrap_or(Value::Null);
            let merged = match (lk.as_str(), kind) {
                ("put", "put") => Some(body.clone()),
                ("put", "patch") | ("patch", "patch") => {
                    let mut o = old;
                    if let (Some(om), Some(nm)) = (o.as_object_mut(), body.as_object()) {
                        for (k, v) in nm {
                            om.insert(k.clone(), v.clone());
                        }
                    }
                    Some(o)
                }
                _ => None,
            };
            if let Some(m) = merged {
                let k = if lk == "put" { "put" } else { kind };
                c.prepare_cached("UPDATE outbox SET kind=?1, body=?2, ts=?3, userId=?4 WHERE seq=?5")?.execute(rusqlite::params![k, m.to_string(), ts as f64, user, seq])?;
                return Ok(());
            }
        }
    }
    let op_id = super::db::new_uuid(c)?;
    c.prepare_cached("INSERT INTO outbox(opId,userId,kind,tbl,rowId,body,ts) VALUES(?1,?2,?3,?4,?5,?6,?7)")?
        .execute(rusqlite::params![op_id, user, kind, table, row_id, body.to_string(), ts as f64])?;
    Ok(())
}

/// Everything a wipe would lose: waiting changes plus ones the server rejected (`dead`).
pub fn unsynced_count(c: &Connection) -> R<i64> {
    Ok(c.prepare_cached("SELECT count(*) FROM outbox")?.query_row([], |r| r.get(0))?)
}
pub fn pending_count(c: &Connection) -> R<i64> {
    Ok(c.prepare_cached("SELECT count(*) FROM outbox WHERE status!='dead'")?.query_row([], |r| r.get(0))?)
}

#[derive(Debug, Clone, PartialEq)]
pub struct Op {
    pub seq: i64,
    pub op_id: String,
    pub user_id: String,
    pub kind: String,
    pub table: String,
    pub row_id: String,
    pub body: Value,
    pub ts: i64,
    pub attempts: i64,
    pub status: String,
}

/// Oldest-first ops with the given status (WP3 reads batches here; it must not hold a lock while waiting on the network).
pub fn list(c: &Connection, status: &str, limit: usize) -> R<Vec<Op>> {
    let mut st = c.prepare_cached("SELECT seq,opId,userId,kind,tbl,rowId,body,ts,attempts,status FROM outbox WHERE status=?1 ORDER BY seq LIMIT ?2")?;
    let rows = st
        .query_map(rusqlite::params![status, limit as i64], |r| {
            Ok(Op {
                seq: r.get(0)?,
                op_id: r.get(1)?,
                user_id: r.get(2)?,
                kind: r.get(3)?,
                table: r.get(4)?,
                row_id: r.get(5)?,
                body: serde_json::from_str(&r.get::<_, Option<String>>(6)?.unwrap_or_default()).unwrap_or(json!(null)),
                ts: r.get::<_, f64>(7)? as i64,
                attempts: r.get(8)?,
                status: r.get(9)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

/// Removes acked ops; clears `_dirty` on a row when no op for it remains.
pub fn ack(c: &Connection, seqs: &[i64]) -> R<usize> {
    let mut n = 0;
    for s in seqs {
        let hit: Option<(String, String)> = c.query_row("SELECT tbl,rowId FROM outbox WHERE seq=?1", [s], |r| Ok((r.get(0)?, r.get(1)?))).optional()?;
        if let Some((t, id)) = hit {
            n += c.execute("DELETE FROM outbox WHERE seq=?1", [s])?;
            let left: i64 = c.query_row("SELECT count(*) FROM outbox WHERE tbl=?1 AND rowId=?2", [&t, &id], |r| r.get(0))?;
            if left == 0 {
                c.execute(&format!("UPDATE \"{t}\" SET _dirty=0 WHERE id=?1"), [&id])?;
            }
        }
    }
    Ok(n)
}

/// Every queued op of one row, oldest first (dirty-merge reads this).
pub fn list_for_row(c: &Connection, table: &str, row_id: &str) -> R<Vec<Op>> {
    let mut st = c.prepare_cached("SELECT seq,opId,userId,kind,tbl,rowId,body,ts,attempts,status FROM outbox WHERE tbl=?1 AND rowId=?2 ORDER BY seq")?;
    let rows = st
        .query_map([table, row_id], |r| {
            Ok(Op {
                seq: r.get(0)?,
                op_id: r.get(1)?,
                user_id: r.get(2)?,
                kind: r.get(3)?,
                table: r.get(4)?,
                row_id: r.get(5)?,
                body: serde_json::from_str(&r.get::<_, Option<String>>(6)?.unwrap_or_default()).unwrap_or(json!(null)),
                ts: r.get::<_, f64>(7)? as i64,
                attempts: r.get(8)?,
                status: r.get(9)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}
