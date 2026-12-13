//! Port of convex/snapshot.ts `buildSnapshot` (target snapshot written once per session block at start).
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

/// The routine_sets columns the snapshot reads.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SnapshotSetInput {
    pub set_no: f64,
    pub set_type: String,
    pub target_weight_kg: Option<f64>,
    pub target_reps: Option<f64>,
    pub target_reps_max: Option<f64>,
    pub target_rir_min: Option<f64>,
    pub target_rir_max: Option<f64>,
    pub deleted_at: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TargetSnapshot {
    pub planned_reps_min: Option<f64>,
    pub planned_reps_max: Option<f64>,
    pub planned_rir_min: Option<f64>,
    pub planned_rir_max: Option<f64>,
    pub planned_sets: Option<f64>,
    pub planned_load_kg: Option<f64>,
    pub planned_first_set_max: Option<bool>,
    pub planned_is_deload: Option<bool>,
    pub prescription_rule_id: Option<String>,
    pub snapshot_source: &'static str,
}

fn num(o: Option<&Map<String, Value>>, k: &str, fallback: Option<f64>) -> Option<f64> {
    match o.and_then(|m| m.get(k)) {
        Some(v) => v.as_f64(), // key present (incl. explicit null) wins over the routine's value, like TS `!== undefined`
        None => fallback,
    }
}

/// `override` is the coach/deload overlay as a JSON object (key present, even `null`, overrides; absent falls back).
pub fn build_snapshot(sets: &[SnapshotSetInput], over: Option<&Map<String, Value>>) -> TargetSnapshot {
    let mut working: Vec<&SnapshotSetInput> = sets.iter().filter(|s| s.deleted_at.is_none() && s.set_type != "warmup").collect();
    working.sort_by(|a, b| a.set_no.partial_cmp(&b.set_no).unwrap_or(std::cmp::Ordering::Equal)); // stable
    let first = working.first().copied();
    let reps_min = first.and_then(|f| f.target_reps);
    let rir_min = first.and_then(|f| f.target_rir_min.or(f.target_rir_max));
    TargetSnapshot {
        planned_reps_min: num(over, "plannedRepsMin", reps_min),
        planned_reps_max: num(over, "plannedRepsMax", first.and_then(|f| f.target_reps_max).or(reps_min)),
        planned_rir_min: num(over, "plannedRirMin", rir_min),
        planned_rir_max: num(over, "plannedRirMax", first.and_then(|f| f.target_rir_max).or(rir_min)),
        planned_sets: num(over, "plannedSets", if working.is_empty() { None } else { Some(working.len() as f64) }),
        planned_load_kg: num(over, "plannedLoadKg", first.and_then(|f| f.target_weight_kg)),
        planned_first_set_max: match over.and_then(|m| m.get("plannedFirstSetMax")) { Some(v) => v.as_bool(), None => None },
        planned_is_deload: match over.and_then(|m| m.get("plannedIsDeload")) { Some(v) => v.as_bool(), None => Some(false) },
        prescription_rule_id: match over.and_then(|m| m.get("prescriptionRuleId")) { Some(v) => v.as_str().map(String::from), None => None },
        snapshot_source: "start",
    }
}
