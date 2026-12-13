//! Port of records/records.ts (PR taxonomy + full recompute). Rules: first-ever log never PRs, ties never PR.
use super::types::*;
use crate::domain::e1rm::{e1rm_set, Effort, RirInput};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// PR types applicable to an exercise type (TS `PR_TYPES_BY_EXERCISE_TYPE`), in TS order.
pub fn pr_types_for(exercise_type: &str) -> &'static [PrType] {
    use PrType::*;
    match exercise_type {
        "weight_reps" => &[HeaviestWeight, BestE1rm, BestSetVolume, BestSessionVolume],
        "bodyweight_reps" => &[BestSetReps, BestSessionReps],
        "weighted_bodyweight" => &[HeaviestWeight, BestSetVolume],
        "assisted_bodyweight" => &[BestSetReps, BestSessionReps],
        "duration" => &[BestTime],
        "weight_duration" => &[HeaviestWeight, BestTime],
        "distance_duration" => &[LongestDistance, BestTime, BestPace],
        "weight_distance" => &[HeaviestWeight, LongestDistance],
        _ => &[],
    }
}

pub fn has_set_records(exercise_type: &str) -> bool {
    exercise_type == "weight_reps" || exercise_type == "weighted_bodyweight"
}

pub fn top_record_pr_type(exercise_type: &str) -> Option<PrType> {
    match exercise_type {
        "bodyweight_reps" | "assisted_bodyweight" => Some(PrType::BestSetReps),
        "duration" | "weight_duration" => Some(PrType::BestTime),
        "distance_duration" | "weight_distance" => Some(PrType::LongestDistance),
        _ => None,
    }
}

pub const TOP_RECORDS_MAX: usize = 4;

pub fn top_record_value(exercise_type: &str, set: &RecordsSetInput) -> Option<f64> {
    let t = top_record_pr_type(exercise_type)?;
    set_pr_candidates(exercise_type, set).into_iter().find(|(k, _)| *k == t).map(|(_, v)| v)
}

fn pos(x: Option<f64>) -> Option<f64> {
    x.filter(|v| *v > 0.0)
}

/// Per-SET candidate values (insertion-ordered like the TS object) for each applicable set-scoped PR type.
pub fn set_pr_candidates(exercise_type: &str, set: &RecordsSetInput) -> Vec<(PrType, f64)> {
    let mut out: Vec<(PrType, f64)> = Vec::new();
    let w = pos(set.weight_kg);
    let reps = set.reps.filter(|r| *r >= 1.0);
    for t in pr_types_for(exercise_type) {
        match t {
            PrType::HeaviestWeight => {
                if let Some(w) = w {
                    out.push((*t, w));
                }
            }
            PrType::BestE1rm => {
                if let (Some(w), Some(r)) = (w, reps) {
                    if set.set_type == "warmup" {
                        continue;
                    }
                    let eff = Effort::Input(RirInput { rir: set.rir, rir_min: set.rir_min, rir_max: set.rir_max, rpe: set.rpe });
                    if let Some(e) = e1rm_set(Some(w), Some(r), Some(&eff)).value {
                        out.push((*t, e));
                    }
                }
            }
            PrType::BestSetVolume => {
                if let (Some(w), Some(r)) = (w, reps) {
                    out.push((*t, w * r));
                }
            }
            PrType::BestSetReps => {
                if let Some(r) = reps {
                    out.push((*t, r));
                }
            }
            PrType::BestTime => {
                if let Some(d) = pos(set.duration_sec) {
                    out.push((*t, d));
                }
            }
            PrType::LongestDistance => {
                if let Some(d) = pos(set.distance_m) {
                    out.push((*t, d));
                }
            }
            PrType::BestPace => {
                if let (Some(d), Some(s)) = (pos(set.distance_m), pos(set.duration_sec)) {
                    out.push((*t, d / s));
                }
            }
            PrType::BestSessionVolume | PrType::BestSessionReps => {}
        }
    }
    out
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordsOptions {
    pub include_warmups: bool,
}
impl Default for RecordsOptions {
    fn default() -> Self {
        RecordsOptions { include_warmups: false }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct RecordsResult {
    /// JS Map insertion order (first appearance after chronological sort).
    #[serde(rename = "byExercise")]
    pub by_exercise: Vec<ExerciseRecords>,
    pub events: Vec<PrEvent>,
}

fn counts_for_records(s: &RecordsSetInput, opts: RecordsOptions) -> bool {
    opts.include_warmups || s.set_type != "warmup"
}

fn set_best(v: &mut Vec<(PrType, f64)>, t: PrType, val: f64) {
    match v.iter_mut().find(|(k, _)| *k == t) {
        Some(e) => {
            if val > e.1 {
                e.1 = val;
            }
        }
        None => v.push((t, val)),
    }
}

/// Full recompute over history (any order; sorted by startedAt internally, stable).
pub fn compute_records(history: &[RecordsSessionInput], opts: RecordsOptions) -> RecordsResult {
    let mut sorted: Vec<&RecordsSessionInput> = history.iter().collect();
    sorted.sort_by_key(|s| s.started_at);
    let mut recs: Vec<ExerciseRecords> = Vec::new();
    let mut index: BTreeMap<String, usize> = BTreeMap::new();
    let mut events: Vec<PrEvent> = Vec::new();

    for session in sorted {
        for block in &session.exercises {
            let first_ever = !index.contains_key(&block.exercise_id);
            let idx = *index.entry(block.exercise_id.clone()).or_insert_with(|| {
                recs.push(ExerciseRecords { exercise_id: block.exercise_id.clone(), bests: BTreeMap::new(), set_records: vec![], top_records: vec![] });
                recs.len() - 1
            });
            let Some(rec) = recs.get_mut(idx) else { continue };
            let sets: Vec<&RecordsSetInput> = block.sets.iter().filter(|s| counts_for_records(s, opts)).collect();
            let mut session_best: Vec<(PrType, f64)> = Vec::new();
            for s in &sets {
                let cand = set_pr_candidates(&block.exercise_type, s);
                for (t, v) in &cand {
                    set_best(&mut session_best, *t, *v);
                }
                let wr = s.weight_kg.filter(|w| *w > 0.0).zip(s.reps.filter(|r| *r >= 1.0));
                if has_set_records(&block.exercise_type) && wr.is_some() {
                    if let Some((w, r)) = wr {
                        let better = rec.set_records.iter().find(|(k, _)| *k == r).map_or(true, |(_, p)| w > p.weight_kg);
                        if better {
                            let entry = SetRecord { weight_kg: w, session_id: session.session_id.clone(), at: session.started_at };
                            match rec.set_records.iter_mut().find(|(k, _)| *k == r) {
                                Some(slot) => slot.1 = entry,
                                None => rec.set_records.push((r, entry)),
                            }
                        }
                    }
                } else if !has_set_records(&block.exercise_type) {
                    let v = top_record_pr_type(&block.exercise_type).and_then(|pt| cand.iter().find(|(k, _)| *k == pt).map(|(_, v)| *v));
                    if let Some(v) = v {
                        if !rec.top_records.iter().any(|t| t.value == v) {
                            rec.top_records.push(TopRecord { value: v, session_id: session.session_id.clone(), at: session.started_at });
                            rec.top_records.sort_by(|a, b| b.value.partial_cmp(&a.value).unwrap_or(std::cmp::Ordering::Equal));
                            rec.top_records.truncate(TOP_RECORDS_MAX);
                        }
                    }
                }
            }

            let types = pr_types_for(&block.exercise_type);
            if types.contains(&PrType::BestSessionVolume) {
                let vol = sets.iter().fold(0.0, |acc, s| acc + match (s.weight_kg, s.reps) { (Some(w), Some(r)) => w * r, _ => 0.0 });
                if vol > 0.0 {
                    set_best_replace(&mut session_best, PrType::BestSessionVolume, vol);
                }
            }
            if types.contains(&PrType::BestSessionReps) {
                let reps = sets.iter().fold(0.0, |acc, s| acc + s.reps.unwrap_or(0.0));
                if reps > 0.0 {
                    set_best_replace(&mut session_best, PrType::BestSessionReps, reps);
                }
            }

            for (t, v) in session_best {
                let prev = rec.bests.get(&t).map(|p| p.value);
                if prev.map_or(true, |p| v > p) {
                    let entry = RecordEntry { pr_type: t, value: v, session_id: session.session_id.clone(), at: session.started_at };
                    if !first_ever {
                        events.push(PrEvent { pr_type: t, value: v, session_id: entry.session_id.clone(), at: entry.at, exercise_id: block.exercise_id.clone(), previous: prev });
                    }
                    rec.bests.insert(t, entry);
                }
            }
        }
    }
    RecordsResult { by_exercise: recs, events }
}

/// TS `sessionBest.x = v` (plain assignment; key keeps first-insertion position).
fn set_best_replace(v: &mut Vec<(PrType, f64)>, t: PrType, val: f64) {
    match v.iter_mut().find(|(k, _)| *k == t) {
        Some(e) => e.1 = val,
        None => v.push((t, val)),
    }
}
