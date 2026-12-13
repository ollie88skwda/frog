//! Port of coach/nudges.ts (F4 in-set nudges). `setsLogged` Map -> HashMap.
use super::constants::{NUDGES_PER_EXERCISE, NUDGES_PER_SESSION};
use super::types::{CoachSuggestion, CoachSurface};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NudgeSession {
    #[serde(default)]
    pub sets_logged: HashMap<String, f64>,
    #[serde(default)]
    pub shown_ids: Option<Vec<String>>,
    #[serde(default)]
    pub dismissed_rules: Option<Vec<String>>,
}

pub fn select_in_set_nudges(suggestions: &[CoachSuggestion], session: &NudgeSession) -> Vec<CoachSuggestion> {
    let shown: HashSet<&str> = session.shown_ids.iter().flatten().map(|s| s.as_str()).collect();
    let mut per_exercise: HashMap<String, usize> = HashMap::new();
    for s in suggestions {
        if let (true, Some(ex)) = (shown.contains(s.id.as_str()), s.exercise_id.as_ref()) {
            *per_exercise.entry(ex.clone()).or_insert(0) += 1;
        }
    }
    let mut out = Vec::new();
    let mut total = shown.len();
    for s in suggestions {
        if total >= NUDGES_PER_SESSION {
            break;
        }
        let ex = match &s.exercise_id {
            Some(e) if s.surfaces.contains(&CoachSurface::InSet) => e,
            _ => continue,
        };
        if shown.contains(s.id.as_str()) {
            continue;
        }
        let rule = serde_json::to_value(s.rule_id).ok().and_then(|v| v.as_str().map(String::from)).unwrap_or_default();
        if session.dismissed_rules.as_ref().is_some_and(|d| d.iter().any(|r| *r == rule)) {
            continue;
        }
        if session.sets_logged.get(ex).copied().unwrap_or(0.0) < 1.0 {
            continue;
        }
        if per_exercise.get(ex).copied().unwrap_or(0) >= NUDGES_PER_EXERCISE {
            continue;
        }
        out.push(s.clone());
        *per_exercise.entry(ex.clone()).or_insert(0) += 1;
        total += 1;
    }
    out
}
