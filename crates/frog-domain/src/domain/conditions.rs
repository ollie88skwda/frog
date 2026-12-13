//! Port of domain/conditions.ts (tracked-condition defaults).
use serde::{Deserialize, Serialize};

/// db/seed-ids SEED_CONDITIONS.sleepH / .stress.
pub const SEED_SLEEP_H: &str = "00000000-0000-4000-8000-0000000000a1";
pub const SEED_STRESS: &str = "00000000-0000-4000-8000-0000000000a5";

/// Sleep + Stress.
pub const DEFAULT_TRACKED_CONDITIONS: [&str; 2] = [SEED_SLEEP_H, SEED_STRESS];

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrackPref {
    pub metric_id: String,
    pub tracked: bool,
}

/// An explicit preference row wins; absent one, tracked iff it is a default.
/// `defaults: None` = DEFAULT_TRACKED_CONDITIONS.
pub fn is_condition_tracked(metric_id: &str, prefs: &[TrackPref], defaults: Option<&[String]>) -> bool {
    if let Some(p) = prefs.iter().find(|p| p.metric_id == metric_id) {
        return p.tracked;
    }
    match defaults {
        Some(d) => d.iter().any(|x| x == metric_id),
        None => DEFAULT_TRACKED_CONDITIONS.contains(&metric_id),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn pref(id: &str, t: bool) -> TrackPref { TrackPref { metric_id: id.into(), tracked: t } }
    #[test]
    fn defaults_and_prefs() {
        assert!(is_condition_tracked(SEED_SLEEP_H, &[], None));
        assert!(is_condition_tracked(SEED_STRESS, &[], None));
        assert!(!is_condition_tracked("other", &[], None));
        assert!(!is_condition_tracked(SEED_SLEEP_H, &[pref(SEED_SLEEP_H, false)], None));
        assert!(is_condition_tracked("other", &[pref("other", true)], None));
        assert!(is_condition_tracked("x", &[], Some(&["x".to_string()])));
    }
}
