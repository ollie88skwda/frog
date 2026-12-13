//! Port of coach/dormant.ts.
use super::types::{FeatureMap, NotEvaluated, NotEvaluatedReason};

pub struct DormantRule {
    pub rule_id: &'static str,
    pub needs: &'static [&'static str],
    pub note: &'static str,
}

pub const DORMANT_RULES: [DormantRule; 12] = [
    DormantRule { rule_id: "C9", needs: &["caffeineTime"], note: "caffeine timing; mg-only dose display is not advice" },
    DormantRule { rule_id: "C9c", needs: &["caffeineTime", "bedtime"], note: "late caffeine" },
    DormantRule { rule_id: "C16", needs: &["proteinG"], note: "protein ~1.6 g/kg" },
    DormantRule { rule_id: "C17", needs: &["goal"], note: "cut/bulk weekly rate flags" },
    DormantRule { rule_id: "C20", needs: &["pain"], note: "red-flag screen; clinical wording review required" },
    DormantRule { rule_id: "C21", needs: &["pain"], note: "tendon niggles" },
    DormantRule { rule_id: "C22", needs: &["pain"], note: "cross-education" },
    DormantRule { rule_id: "C23", needs: &["pain"], note: "low-load option" },
    DormantRule { rule_id: "C24", needs: &["pain"], note: "boundary text" },
    DormantRule { rule_id: "C25", needs: &["cardioTimes"], note: "cardio spacing" },
    DormantRule { rule_id: "C26", needs: &["runningMode"], note: "running vs lower-body stalls" },
    DormantRule { rule_id: "C2b", needs: &["repSpeed"], note: "velocity as effort gauge" },
];

pub fn dormant_not_evaluated(features: &FeatureMap) -> Vec<NotEvaluated> {
    DORMANT_RULES
        .iter()
        .map(|r| {
            let missing: Vec<&str> = r.needs.iter().copied().filter(|f| !features.get(*f).copied().unwrap_or(false)).collect();
            NotEvaluated {
                rule_id: r.rule_id.to_string(),
                exercise_id: None,
                reason: NotEvaluatedReason::Dormant,
                detail: if missing.is_empty() {
                    format!("fields present but rule not implemented yet ({})", r.note)
                } else {
                    format!("waiting for: {} ({})", missing.join(", "), r.note)
                },
            }
        })
        .collect()
}
