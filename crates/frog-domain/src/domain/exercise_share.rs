//! Port of domain/exercise-share.ts (publish-vs-private rule for exercise creates).
use serde::{Deserialize, Serialize};

/// config.COMMUNITY_SHARING.
pub const COMMUNITY_SHARING: bool = true;

/// The slice of `NewExerciseOpts` this rule reads.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ExerciseShareOpts {
    pub share: Option<bool>,
    pub machine_id: Option<String>,
}

pub fn resolve_exercise_share(opts: Option<&ExerciseShareOpts>) -> bool {
    if let Some(o) = opts {
        if o.share == Some(false) {
            return false;
        }
        // TS truthiness: "" is falsy.
        if o.machine_id.as_deref().map_or(false, |m| !m.is_empty()) {
            return false;
        }
    }
    COMMUNITY_SHARING
}

#[cfg(test)]
mod tests {
    use super::*;
    fn o(share: Option<bool>, m: Option<&str>) -> ExerciseShareOpts { ExerciseShareOpts { share, machine_id: m.map(String::from) } }
    #[test]
    fn ported_ts_cases() {
        assert_eq!(resolve_exercise_share(None), COMMUNITY_SHARING);
        assert_eq!(resolve_exercise_share(Some(&o(None, None))), COMMUNITY_SHARING);
        assert!(!resolve_exercise_share(Some(&o(Some(false), None))));
        assert!(!resolve_exercise_share(Some(&o(Some(false), Some("m1")))));
        assert!(!resolve_exercise_share(Some(&o(None, Some("m1")))));
        assert!(!resolve_exercise_share(Some(&o(Some(true), Some("m1")))));
        assert!(resolve_exercise_share(Some(&o(None, Some("")))));
    }
}
