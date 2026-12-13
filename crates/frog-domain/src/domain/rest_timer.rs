//! Port of domain/rest-timer.ts (rest-stopwatch pure state math).
use crate::domain::exercise_types::{supports_effort, ExerciseType};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RestTimerState {
    /// ms epoch
    pub started_at: f64,
}

pub fn start_rest(now: f64) -> RestTimerState {
    RestTimerState { started_at: now }
}

/// Suppressed when the next set is a drop set, the completed set was a warm-up, or the type isn't rep-based.
pub fn should_start_rest(next_set_type: Option<&str>, committed_set_type: Option<&str>, exercise_type: ExerciseType) -> bool {
    if committed_set_type == Some("warmup") {
        return false;
    }
    if !supports_effort(exercise_type) {
        return false;
    }
    next_set_type != Some("drop")
}

#[cfg(test)]
mod tests {
    use super::*;
    use ExerciseType::*;
    #[test]
    fn ported_ts_cases() {
        assert_eq!(start_rest(1_000_000.0), RestTimerState { started_at: 1_000_000.0 });
        assert!(!should_start_rest(Some("drop"), Some("normal"), WeightReps));
        assert!(should_start_rest(Some("normal"), Some("normal"), WeightReps));
        assert!(should_start_rest(None, Some("normal"), WeightReps));
        assert!(!should_start_rest(Some("normal"), Some("warmup"), WeightReps));
        for t in [Duration, DistanceDuration, WeightDistance, WeightDuration] {
            assert!(!should_start_rest(Some("normal"), Some("normal"), t));
        }
        assert!(should_start_rest(Some("normal"), Some("normal"), BodyweightReps));
    }
}
