//! Port of records/live.ts (live PR check for the in-session banner).
use super::records::set_pr_candidates;
use super::types::{ExerciseRecords, PrType, RecordsSetInput};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PrHit {
    pub pr_type: PrType,
    pub value: f64,
    pub previous: f64,
}

/// Which set-scoped PR types this completed set beats. First-ever log (no snapshot) never fires; ties never fire.
pub fn check_set_for_pr(snapshot: Option<&ExerciseRecords>, exercise_type: &str, set: &RecordsSetInput) -> Vec<PrHit> {
    let Some(snap) = snapshot else { return vec![] };
    set_pr_candidates(exercise_type, set)
        .into_iter()
        .filter_map(|(t, v)| {
            let best = snap.bests.get(&t)?;
            (v > best.value).then(|| PrHit { pr_type: t, value: v, previous: best.value })
        })
        .collect()
}
