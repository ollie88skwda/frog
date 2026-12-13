//! Port of `routines:updateValues` (convex/routines.ts): performed -> routine set target patches ("Update routine values" at finish).
//! Pure planner: the store applies each `SetPatch` (routine_sets row + outbox op, `updatedAt = now`). Rep-range sets are skipped.
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RoutineSetRow {
    pub id: String,
    pub set_no: f64,
    #[serde(default)]
    pub target_reps_max: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RoutineExerciseRows {
    pub id: String,
    pub sets: Vec<RoutineSetRow>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PerformedValue {
    pub set_no: f64,
    pub weight_kg: Option<f64>,
    pub reps: Option<f64>,
    pub duration_sec: Option<f64>,
    pub distance_m: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PerformedBlock {
    pub routine_exercise_id: String,
    pub sets: Vec<PerformedValue>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SetPatch {
    /// routine_sets.id to patch
    pub id: String,
    pub target_weight_kg: Option<f64>,
    pub target_reps: Option<f64>,
    pub target_duration_sec: Option<f64>,
    pub target_distance_m: Option<f64>,
}

/// `exercises` = the routine's live blocks with their live sets sorted by setNo (as `routineDetail` returns them).
pub fn plan_update_values(exercises: &[RoutineExerciseRows], performed: &[PerformedBlock]) -> Vec<SetPatch> {
    let mut out = Vec::new();
    for block in performed {
        let Some(re) = exercises.iter().find(|e| e.id == block.routine_exercise_id) else { continue };
        for s in &block.sets {
            let Some(target) = re.sets.iter().find(|t| t.set_no == s.set_no) else { continue };
            if target.target_reps_max.is_some() {
                continue;
            }
            out.push(SetPatch { id: target.id.clone(), target_weight_kg: s.weight_kg, target_reps: s.reps, target_duration_sec: s.duration_sec, target_distance_m: s.distance_m });
        }
    }
    out
}
