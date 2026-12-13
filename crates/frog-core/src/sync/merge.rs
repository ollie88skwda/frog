//! Dirty-merge: a pulled/snapshot server row must not clobber local unpushed
//! edits (contract §2.3, plan-review M14). Take the server row, then re-apply
//! the still-queued ops on top, using the same rules the server applies on push.
use super::store::{OpKind, OutboxOp};
use serde_json::{Map, Value};

fn upd(v: &Value) -> i64 {
    v.get("updatedAt").and_then(|x| x.as_f64()).unwrap_or(0.0) as i64
}

pub fn merge_with_pending(server: &Value, pending: &[OutboxOp]) -> Value {
    let mut m: Map<String, Value> = server.as_object().cloned().unwrap_or_default();
    let server_upd = upd(server);
    for op in pending {
        match op.kind {
            OpKind::Put => {
                if let Some(Value::Object(r)) = &op.row {
                    let inc = r.get("updatedAt").and_then(|x| x.as_f64()).map(|x| x as i64).unwrap_or(op.ts);
                    // Server answers `stale` to an older put: do not show it locally.
                    if inc >= server_upd {
                        for (k, v) in r {
                            m.insert(k.clone(), v.clone());
                        }
                    }
                }
            }
            OpKind::Patch => {
                if op.ts >= server_upd {
                    if let Some(Value::Object(p)) = &op.patch {
                        for (k, v) in p {
                            m.insert(k.clone(), v.clone());
                        }
                        let cur = m.get("updatedAt").and_then(|x| x.as_f64()).unwrap_or(0.0) as i64;
                        m.insert("updatedAt".into(), Value::from(cur.max(op.ts)));
                    }
                }
            }
            OpKind::Delete => {
                m.insert("deletedAt".into(), Value::from(op.ts));
                m.insert("updatedAt".into(), Value::from(op.ts.max(server_upd)));
            }
        }
    }
    Value::Object(m)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    fn op(kind: OpKind, patch: Option<Value>, ts: i64) -> OutboxOp {
        OutboxOp { seq: 1, op_id: "o".into(), user_id: "u".into(), kind, table: "sessions".into(), row_id: "r".into(), row: None, patch, ts, attempts: 0, last_error: None, dead: false }
    }
    #[test]
    fn reapplies_newer_patch_and_skips_older() {
        let s = json!({"id":"r","title":"web","notes":"n","updatedAt":100});
        let m = merge_with_pending(&s, &[op(OpKind::Patch, Some(json!({"title":"phone"})), 200)]);
        assert_eq!(m["title"], "phone");
        assert_eq!(m["notes"], "n");
        let m2 = merge_with_pending(&s, &[op(OpKind::Patch, Some(json!({"title":"old"})), 50)]);
        assert_eq!(m2["title"], "web");
    }
    #[test]
    fn delete_wins() {
        let s = json!({"id":"r","updatedAt":100});
        let m = merge_with_pending(&s, &[op(OpKind::Delete, None, 150)]);
        assert_eq!(m["deletedAt"], 150);
    }
}
