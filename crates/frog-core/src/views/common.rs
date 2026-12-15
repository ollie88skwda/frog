//! Shared helpers for the view models: units, history assembly (RecordsSessionInput), muscle map, lite builders.
use super::source::*;
use super::types::*;
use frog_domain::domain::anatomy::MuscleTarget as DMuscleTarget;
use frog_domain::records::types::{RecordsBlockInput, RecordsSessionInput, RecordsSetInput};
use frog_domain::stats::aggregate::{MuscleByExercise, MuscleInfo};
use std::collections::HashMap;

pub const DAY: i64 = 86_400_000;

/// R6 default hard-set RIR ceiling (USER_PREF_DEFAULTS.hardSetRirMax).
pub fn hard_set_rir_max(src: &dyn ViewSource) -> f64 {
    src.user_prefs().and_then(|p| p.hard_set_rir_max).unwrap_or(4.0)
}
pub fn include_warmups(src: &dyn ViewSource) -> bool {
    src.user_prefs().and_then(|p| p.include_warmups_in_stats).unwrap_or(false)
}

/// resolveUserPrefs unit defaults: weight "lb" unless set; distance/measurement follow weight system.
pub fn units(src: &dyn ViewSource) -> Units {
    let p = src.user_prefs();
    let w = p.and_then(|p| p.weight_unit.clone()).unwrap_or_else(|| "lb".into());
    let metric = w == "kg";
    Units {
        distance: p.and_then(|p| p.distance_unit.clone()).unwrap_or_else(|| if metric { "km".into() } else { "mi".into() }),
        measurement: p.and_then(|p| p.measurement_unit.clone()).unwrap_or_else(|| if metric { "cm".into() } else { "in".into() }),
        weight: w,
    }
}

pub fn weight_unit_enum(u: &Units) -> frog_domain::domain::units::WeightUnit {
    if u.weight == "kg" { frog_domain::domain::units::WeightUnit::Kg } else { frog_domain::domain::units::WeightUnit::Lb }
}

/// Convert row muscle targets (JSON) to domain MuscleTarget (muscle/tier/role); bad entries skipped.
pub fn domain_targets(e: &Exercise) -> Option<Vec<DMuscleTarget>> {
    let v = e.muscle_targets.as_ref()?;
    Some(v.iter().filter_map(|t| serde_json::from_value::<DMuscleTarget>(t.clone()).ok()).collect())
}

pub fn muscle_map(src: &dyn ViewSource) -> MuscleByExercise {
    let mut m: HashMap<String, MuscleInfo> = HashMap::with_capacity(src.exercises().len());
    for e in src.exercises() {
        m.insert(e.id.clone(), MuscleInfo { targets: domain_targets(e) });
    }
    m
}

pub fn lite_targets(e: &Exercise) -> Vec<MuscleTargetOut> {
    e.muscle_targets
        .as_ref()
        .map(|v| {
            v.iter()
                .enumerate()
                .filter_map(|(i, t)| {
                    let muscle = t.get("muscle")?.as_str()?.to_string();
                    let role = t.get("role").and_then(|r| r.as_str()).map(String::from).unwrap_or_else(|| if i == 0 { "primary".into() } else { "secondary".into() });
                    Some(MuscleTargetOut { muscle, role, weight: t.get("weight").and_then(|w| w.as_f64()) })
                })
                .collect()
        })
        .unwrap_or_default()
}

pub fn exercise_lite(src: &dyn ViewSource, e: &Exercise) -> ExerciseLite {
    let fav = src.favorites().iter().any(|f| f.exercise_id == e.id && f.favorite);
    let unit = src.exercise_prefs().iter().find(|p| p.exercise_id == e.id).and_then(|p| p.weight_unit.clone());
    ExerciseLite {
        id: e.id.clone(),
        name: e.name.clone(),
        exercise_type: e.exercise_type.clone(),
        laterality: e.laterality.clone().unwrap_or_else(|| "bilateral".into()),
        muscle_targets: lite_targets(e),
        machine_id: e.machine_id.clone(),
        is_custom: e.is_custom,
        favorite: fav,
        weight_unit: unit,
        media_path: e.media_path.clone(),
    }
}

pub fn logged_set(s: &SetLog) -> LoggedSet {
    LoggedSet {
        id: s.id.clone(), set_no: s.set_no, set_type: s.set_type.clone(), weight_kg: s.weight_kg, reps: s.reps,
        duration_sec: s.duration_sec, distance_m: s.distance_m, rir: s.rir, rir_min: s.rir_min, rir_max: s.rir_max, rpe: s.rpe,
        note: s.note.clone(), rest_sec: s.rest_sec, side: s.side.clone(), planned_rir_min: s.planned_rir_min, planned_rir_max: s.planned_rir_max,
        metric_values: s.metric_values.clone(), created_at: s.created_at,
    }
}

pub fn session_row(s: &Session) -> SessionRow {
    SessionRow { id: s.id.clone(), created_at: s.created_at, updated_at: s.updated_at, deleted_at: s.deleted_at, title: s.title.clone(), started_at: s.started_at, ended_at: s.ended_at,
        condition_values: s.condition_values.clone(), notes: s.notes.clone(), routine_id: s.routine_id.clone(), paused_ms: s.paused_ms, share_slug: s.share_slug.clone() }
}

pub fn record_set(s: &SetLog) -> RecordsSetInput {
    RecordsSetInput { set_type: s.set_type.clone(), weight_kg: s.weight_kg, reps: s.reps, duration_sec: s.duration_sec, distance_m: s.distance_m,
        rir: s.rir, rir_min: s.rir_min, rir_max: s.rir_max, rpe: s.rpe, set_no: s.set_no as f64, side: s.side.clone() }
}

/// recordsData() equivalent: finished and active sessions (like `sessions:historyPage`), blocks by orderIndex,
/// sets by (setNo, side). Sessions sorted newest first as the server's `by_owner_started` index does not
/// guarantee, so callers that need chronological order must sort.
pub fn records_history(src: &dyn ViewSource) -> Vec<RecordsSessionInput> {
    let mut out = Vec::with_capacity(src.sessions().len());
    for s in src.sessions() {
        let blocks = src.blocks_of_session(&s.id);
        let exercises = blocks
            .iter()
            .map(|b| {
                let ty = src.exercise(&b.exercise_id).map(|e| e.exercise_type.clone()).unwrap_or_else(|| "weight_reps".into());
                RecordsBlockInput { exercise_id: b.exercise_id.clone(), exercise_type: ty, sets: src.sets_of_block(&b.id).into_iter().map(record_set).collect() }
            })
            .collect();
        out.push(RecordsSessionInput { session_id: s.id.clone(), started_at: s.started_at, ended_at: s.ended_at, paused_ms: Some(s.paused_ms), exercises });
    }
    out
}

pub fn latest_bodyweight(src: &dyn ViewSource) -> Option<f64> {
    src.measurements().iter().filter(|m| m.bodyweight_kg.is_some()).max_by(|a, b| a.measured_on.cmp(&b.measured_on)).and_then(|m| m.bodyweight_kg)
}

pub fn metric_name<'a>(src: &'a dyn ViewSource, id: &str) -> Option<&'a Metric> {
    src.metrics().iter().find(|m| m.id == id)
}

pub fn condition_defs(src: &dyn ViewSource, only_tracked: bool) -> Vec<ConditionDef> {
    let mut tc: Vec<&TrackedCondition> = src.tracked_conditions().iter().collect();
    tc.sort_by_key(|t| t.position.unwrap_or(i64::MAX));
    tc.into_iter()
        .filter(|t| !only_tracked || t.tracked)
        .filter_map(|t| {
            let m = metric_name(src, &t.metric_id)?;
            Some(ConditionDef { metric_id: m.id.clone(), name: m.name.clone(), kind: m.kind.clone(), unit: m.unit.clone(), tracked: t.tracked })
        })
        .collect()
}
