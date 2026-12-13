//! Port of generator/routine-view.ts (saved routines -> flat `ProgramView`).
use crate::domain::anatomy::{primary_muscles, secondary_muscles, MuscleTarget};
use crate::program::rules::PROGRAM_RULES;
use crate::program::types::*;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct RoutineViewSet {
    pub set_type: Option<String>,
    pub target_reps: Option<f64>,
    pub target_reps_max: Option<f64>,
    pub target_rir_min: Option<f64>,
    pub target_rir_max: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RoutineViewExercise {
    pub exercise_id: String,
    #[serde(default)]
    pub rest_sec: Option<f64>,
    pub sets: Vec<RoutineViewSet>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RoutineViewInput {
    pub id: String,
    pub name: String,
    pub exercises: Vec<RoutineViewExercise>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ViewExercise {
    pub mechanic: Option<String>,
    pub muscle_targets: Option<Vec<MuscleTarget>>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct RoutineViewOpts {
    pub schedule: Option<ProgramSchedule>,
    pub max_minutes: Option<f64>,
    pub goal: Option<ProgramGoal>,
}

fn is_working(s: &RoutineViewSet) -> bool {
    !matches!(s.set_type.as_deref(), Some("warmup") | Some("warm-up"))
}

fn slot_for(ex: &RoutineViewExercise, lookup: &HashMap<String, ViewExercise>, index: usize) -> Option<ViewSlot> {
    let working: Vec<&RoutineViewSet> = ex.sets.iter().filter(|s| is_working(s)).collect();
    let first = working.first()?;
    let meta = lookup.get(&ex.exercise_id);
    let targets = meta.and_then(|m| m.muscle_targets.as_deref());
    let r = PROGRAM_RULES;
    let reps = match first.target_reps {
        Some(t) => [t, first.target_reps_max.unwrap_or(t)],
        None => [r.reps_most[0], r.reps_most[1]],
    };
    let rir = match first.target_rir_min {
        Some(t) => [t, first.target_rir_max.unwrap_or(t)],
        None => [r.rir_default[0], r.rir_default[1]],
    };
    let rest = ex.rest_sec.unwrap_or(r.rest_heavy_sec[0]);
    let role = match meta.and_then(|m| m.mechanic.as_deref()) {
        Some("isolation") => SlotRole::Isolation,
        Some("compound") => SlotRole::Compound,
        _ => if targets.map_or(0, |t| t.len()) >= 2 { SlotRole::Compound } else { SlotRole::Isolation },
    };
    Some(ViewSlot {
        slot: format!("{}", index + 1),
        role,
        credits: Credits { direct: primary_muscles(targets), indirect: secondary_muscles(targets) },
        region: None,
        rx: SlotPrescription { sets: working.len() as f64, reps, rir, rest_sec: [rest, rest], warmup: Warmup::None },
        first_set_max: None,
        rules: None,
    })
}

pub fn view_from_routines(routines: &[RoutineViewInput], lookup: &HashMap<String, ViewExercise>, opts: &RoutineViewOpts) -> ProgramView {
    let sessions = routines
        .iter()
        .map(|r| ViewSession { id: r.id.clone(), name: r.name.clone(), slots: r.exercises.iter().enumerate().filter_map(|(i, ex)| slot_for(ex, lookup, i)).collect() })
        .collect();
    ProgramView {
        schedule: opts.schedule.clone().unwrap_or(ProgramSchedule::Interval { every_days: 2.0 }),
        rotation: if routines.len() > 1 { Rotation::Cycle } else { Rotation::Same },
        sessions,
        block: None,
        goal: opts.goal.unwrap_or(ProgramGoal::Muscle),
        philosophy: None,
        max_minutes: opts.max_minutes,
    }
}
