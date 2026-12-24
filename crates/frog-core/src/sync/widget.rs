//! M13a: import the old Capacitor widget queue (`frog.widget.pending` in the
//! App Group UserDefaults, JSON array of PendingLog, see
//! archive/web/ios/App/Shared/WorkoutWidgetShared.swift) into set_logs + outbox.
//! The weight is in the DISPLAY unit (`unit`), converted to kg here. Waits for
//! the snapshot (FK parents), idempotent on the row id, never touches rows that exist.
use super::store::*;
use serde::Deserialize;
use serde_json::json;

pub const KG_PER_LB: f64 = 0.45359237;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Pending {
    id: String,
    #[allow(dead_code)]
    session_id: String,
    se_id: String,
    set_no: i64,
    weight: Option<f64>,
    reps: Option<f64>,
    /// Optional (older queues have none): single-value RIR, stored as rir/rirMin/rirMax like the app does.
    #[serde(default)]
    rir: Option<f64>,
    unit: String,
    set_type: String,
    logged_at: f64,
}

#[derive(Debug, Default, PartialEq)]
pub struct ImportReport {
    pub imported: u32,
    /// Row already present locally (replay).
    pub already: u32,
    /// Parent block unknown locally even after the snapshot: kept in `remaining_json`.
    pub orphaned: u32,
    /// Snapshot not finished yet: nothing consumed, keep the whole queue.
    pub deferred: bool,
    /// What the caller must write back to the UserDefaults key (`[]` => remove the key).
    pub remaining_json: String,
}

pub fn import_pending(store: &dyn SyncStore, pending_json: &str) -> Result<ImportReport, StoreError> {
    let mut rep = ImportReport { remaining_json: pending_json.to_string(), ..Default::default() };
    if store.meta_get("snapshotDone")?.as_deref() != Some("1") {
        rep.deferred = true;
        return Ok(rep);
    }
    let raw: Vec<serde_json::Value> = serde_json::from_str(pending_json).map_err(|e| StoreError(format!("widget queue json: {e}")))?;
    let user = store.meta_get("userId")?.ok_or_else(|| StoreError("no signed-in user".into()))?;
    let mut keep: Vec<serde_json::Value> = vec![];
    for v in raw {
        let p: Pending = match serde_json::from_value(v.clone()) {
            Ok(p) => p,
            Err(_) => continue, // malformed entry can never import: drop
        };
        let mut outcome = 0u8; // 1 imported, 2 already, 3 orphaned
        store.tx(&mut |tx| {
            if tx.get_row("set_logs", &p.id)?.is_some() {
                outcome = 2;
                return Ok(());
            }
            match tx.get_row("session_exercises", &p.se_id)? {
                Some(b) if b.get("deletedAt").map_or(true, |d| d.is_null()) => {}
                _ => {
                    outcome = 3;
                    return Ok(());
                }
            }
            let at = p.logged_at as i64;
            let w = p.weight.map(|w| if p.unit == "lb" { w * KG_PER_LB } else { w });
            let row = json!({
                "id": p.id, "sessionExerciseId": p.se_id, "setNo": p.set_no,
                "setType": if p.set_type == "warmup" { "warmup" } else { "normal" },
                "weightKg": w, "reps": p.reps, "rir": p.rir, "rirMin": p.rir, "rirMax": p.rir, "completed": true, "side": null,
                "createdAt": at, "updatedAt": at, "deletedAt": null,
            });
            tx.upsert_row("set_logs", &row)?;
            tx.enqueue(&OutboxOp { seq: 0, op_id: super::memstore::uuid(), user_id: user.clone(), kind: OpKind::Put, table: "set_logs".into(), row_id: p.id.clone(), row: Some(row), patch: None, ts: at, attempts: 0, last_error: None, dead: false })?;
            outcome = 1;
            Ok(())
        })?;
        match outcome {
            1 => rep.imported += 1,
            2 => rep.already += 1,
            _ => {
                rep.orphaned += 1;
                keep.push(v);
            }
        }
    }
    rep.remaining_json = serde_json::to_string(&keep).unwrap();
    Ok(rep)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::sync::memstore::{uuid, MemStore};

    #[test]
    fn import_pending_round_trips_rir_and_accepts_old_entries() {
        let store = MemStore::new(Some("u1"));
        store.meta_set("snapshotDone", "1").unwrap();
        store.meta_set("userId", "u1").unwrap();
        store.put_row("session_exercises", json!({"id": "b1", "deletedAt": null}));
        let (with, without) = (uuid(), uuid());
        let q = json!([
            {"id": with, "sessionId": "s", "seId": "b1", "setNo": 0, "weight": 60.0, "reps": 5, "rir": 2, "unit": "kg", "setType": "normal", "loggedAt": 1_700_000_000_000f64},
            {"id": without, "sessionId": "s", "seId": "b1", "setNo": 1, "weight": 60.0, "reps": 5, "unit": "kg", "setType": "normal", "loggedAt": 1_700_000_000_000f64},
        ]);
        let r = import_pending(&store, &q.to_string()).unwrap();
        assert_eq!((r.imported, r.orphaned), (2, 0));
        let row = store.row("set_logs", &with).unwrap();
        assert_eq!((row["rir"].as_f64(), row["rirMin"].as_f64(), row["rirMax"].as_f64()), (Some(2.0), Some(2.0), Some(2.0)));
        assert!(store.row("set_logs", &without).unwrap()["rir"].is_null());
        let queued = store.outbox().into_iter().find(|o| o.row_id == with).unwrap();
        assert_eq!(queued.row.unwrap()["rir"].as_f64(), Some(2.0));
    }
}
