//! Port of generator/swap.ts (smart swap ranking).
use crate::domain::anatomy::{primary_muscles, MuscleTarget};
use crate::domain::stability::stability_rank;
use crate::locale::locale_cmp;
use serde::{Deserialize, Serialize};
use std::cmp::Ordering;
use std::collections::HashSet;

/// `SelectableExercise & { jointActions? }`; muscle targets use the anatomy shape (tier + role).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SwapCandidate {
    pub id: String,
    pub name: String,
    pub is_custom: bool,
    pub equipment: Option<String>,
    pub exercise_type: String,
    pub muscle_targets: Option<Vec<MuscleTarget>>,
    #[serde(default)]
    pub mechanic: Option<String>,
    #[serde(default)]
    pub joint_actions: Option<Vec<String>>,
}

#[derive(Clone, Default)]
pub struct SwapContext<'a> {
    /// Region cell key per exercise id (TS callback; the caller supplies a lookup closure).
    pub region_of: Option<&'a dyn Fn(&str) -> Option<String>>,
    pub current_region: Option<String>,
    pub exclude_ids: Option<HashSet<String>>,
    pub limit: Option<usize>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RankedSwap {
    pub exercise: SwapCandidate,
    pub same_region: bool,
    pub shared_actions: Vec<String>,
    pub stability: i64,
}

pub fn rank_swaps(current: &SwapCandidate, library: &[SwapCandidate], ctx: &SwapContext) -> Vec<RankedSwap> {
    let primary: HashSet<String> = primary_muscles(current.muscle_targets.as_deref()).into_iter().collect();
    let actions: HashSet<&String> = current.joint_actions.iter().flatten().collect();
    let mut out: Vec<RankedSwap> = Vec::new();
    for e in library {
        if e.id == current.id || ctx.exclude_ids.as_ref().map_or(false, |s| s.contains(&e.id)) {
            continue;
        }
        if !["weight_reps", "bodyweight_reps", "weighted_bodyweight"].contains(&e.exercise_type.as_str()) {
            continue;
        }
        let mine = primary_muscles(e.muscle_targets.as_deref());
        if primary.is_empty() || !mine.iter().any(|m| primary.contains(m)) {
            continue;
        }
        let region = ctx.region_of.and_then(|f| f(&e.id));
        out.push(RankedSwap {
            exercise: e.clone(),
            same_region: matches!((&ctx.current_region, &region), (Some(c), Some(r)) if c == r),
            shared_actions: e.joint_actions.iter().flatten().filter(|a| actions.contains(a)).cloned().collect(),
            stability: stability_rank(e.equipment.as_deref()),
        });
    }
    out.sort_by(|a, b| {
        (b.same_region as i64)
            .cmp(&(a.same_region as i64))
            .then((!b.shared_actions.is_empty() as i64).cmp(&(!a.shared_actions.is_empty() as i64)))
            .then(b.stability.cmp(&a.stability))
            .then((a.exercise.is_custom as i64).cmp(&(b.exercise.is_custom as i64)))
            .then_with(|| locale_cmp(&a.exercise.name, &b.exercise.name))
    });
    match ctx.limit {
        Some(n) if n > 0 => out.truncate(n),
        _ => {}
    }
    let _ = Ordering::Equal;
    out
}
