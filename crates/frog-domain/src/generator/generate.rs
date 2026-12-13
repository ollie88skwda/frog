//! Port of generator/generate.ts (deterministic questionnaire -> program).
use super::types::*;
use crate::domain::anatomy::{tier_rank, Tier};
use crate::locale::locale_cmp;
use crate::program::types::{RoutineExerciseInput, RoutineSetInput};
use serde::{Deserialize, Serialize};
use std::cmp::Ordering;
use std::collections::{HashMap, HashSet};

#[derive(Clone, Copy, PartialEq, Eq)]
enum Kind {
    Compound,
    Isolation,
}
use Kind::{Compound as C, Isolation as I};

#[derive(Clone, Copy)]
struct Slot {
    muscle: &'static str,
    kind: Kind,
}
struct DayTemplate {
    name: &'static str,
    slots: &'static [Slot],
}
const fn s(muscle: &'static str, kind: Kind) -> Slot {
    Slot { muscle, kind }
}

const PUSH: DayTemplate = DayTemplate { name: "Push", slots: &[s("pecs", C), s("front-delts", C), s("upper-pecs", C), s("side-delts", I), s("triceps", I), s("pecs", I)] };
const PULL: DayTemplate = DayTemplate { name: "Pull", slots: &[s("lats", C), s("mid-traps-rhomboids", C), s("lats", I), s("rear-delts", I), s("biceps", I), s("forearms", I)] };
const LEGS: DayTemplate = DayTemplate { name: "Legs", slots: &[s("quads", C), s("hamstrings", C), s("glutes", C), s("quads", I), s("calves", I), s("abs", I)] };
const UPPER: DayTemplate = DayTemplate { name: "Upper", slots: &[s("pecs", C), s("lats", C), s("front-delts", C), s("mid-traps-rhomboids", C), s("biceps", I), s("triceps", I)] };
const LOWER: DayTemplate = DayTemplate { name: "Lower", slots: &[s("quads", C), s("hamstrings", C), s("glutes", C), s("calves", I), s("erectors", C), s("abs", I)] };
const FULL_BODY: DayTemplate = DayTemplate { name: "Full body", slots: &[s("quads", C), s("pecs", C), s("lats", C), s("hamstrings", C), s("front-delts", C), s("abs", I)] };

fn split_for(days: u8) -> Option<Vec<&'static DayTemplate>> {
    Some(match days {
        2 => vec![&FULL_BODY, &FULL_BODY],
        3 => vec![&FULL_BODY, &FULL_BODY, &FULL_BODY],
        4 => vec![&UPPER, &LOWER, &UPPER, &LOWER],
        5 => vec![&PUSH, &PULL, &LEGS, &UPPER, &LOWER],
        6 => vec![&PUSH, &PULL, &LEGS, &PUSH, &PULL, &LEGS],
        _ => return None,
    })
}

fn exercises_per_day(minutes: f64) -> usize {
    if minutes <= 30.0 { 3 } else if minutes <= 45.0 { 4 } else if minutes <= 60.0 { 5 } else if minutes <= 75.0 { 6 } else { 7 }
}

struct Rx {
    sets: usize,
    reps_min: f64,
    reps_max: f64,
    rest_sec: f64,
}
fn prescription(config: &GeneratorConfig, kind: Kind) -> Rx {
    let hard = config.experience == GeneratorExperience::Advanced;
    if config.goal == GeneratorGoal::Strength && kind == C {
        return Rx { sets: if hard { 5 } else { 4 }, reps_min: 4.0, reps_max: 6.0, rest_sec: 180.0 };
    }
    if kind == C {
        return Rx { sets: if hard { 4 } else { 3 }, reps_min: 8.0, reps_max: 12.0, rest_sec: 120.0 };
    }
    let st = config.goal == GeneratorGoal::Strength;
    Rx { sets: 3, reps_min: if st { 8.0 } else { 10.0 }, reps_max: if st { 12.0 } else { 15.0 }, rest_sec: 90.0 }
}

fn is_compound(e: &SelectableExercise) -> bool {
    // TS `if (e.mechanic)`: empty string is falsy.
    match e.mechanic.as_deref() {
        Some(m) if !m.is_empty() => m == "compound",
        _ => e.muscle_targets.as_ref().map_or(0, |t| t.len()) >= 2,
    }
}

fn tier_of(e: &SelectableExercise) -> Option<Tier> {
    match e.muscle_targets.as_ref().and_then(|t| t.first()).and_then(|t| t.tier.as_deref()) {
        Some("S") => Some(Tier::S),
        Some("A") => Some(Tier::A),
        Some("B") => Some(Tier::B),
        Some("C") => Some(Tier::C),
        _ => None,
    }
}

#[derive(Debug, Clone, Default)]
pub struct GenerateOptions {
    pub excluded_ids: HashSet<String>,
    pub starting_weights_kg: HashMap<String, f64>,
}

/// Wire shape for parity/bridge: `{excludedIds?: string[], startingWeightsKg?: [[id, kg], ...]}`.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct GenerateOptionsWire {
    pub excluded_ids: Vec<String>,
    pub starting_weights_kg: Vec<(String, f64)>,
}
impl From<GenerateOptionsWire> for GenerateOptions {
    fn from(w: GenerateOptionsWire) -> Self {
        GenerateOptions { excluded_ids: w.excluded_ids.into_iter().collect(), starting_weights_kg: w.starting_weights_kg.into_iter().collect() }
    }
}

/// `None` only for an unsupported `days_per_week` (TS would throw on `slots[0]` of undefined / return undefined days).
pub fn generate_program(config: &GeneratorConfig, library: &[SelectableExercise], opts: &GenerateOptions) -> Option<GeneratedProgram> {
    let equipment: HashSet<&str> = config.equipment.iter().map(|s| s.as_str()).collect();
    let pool: Vec<&SelectableExercise> = library
        .iter()
        .filter(|e| {
            !opts.excluded_ids.contains(&e.id)
                && match e.equipment.as_deref() {
                    None | Some("bodyweight") | Some("other") => true,
                    Some(q) => equipment.contains(q),
                }
                && matches!(e.exercise_type.as_str(), "weight_reps" | "bodyweight_reps" | "weighted_bodyweight")
        })
        .collect();
    let days = split_for(config.days_per_week)?;
    let per_day = exercises_per_day(config.minutes_per_workout);

    let mut routines = Vec::new();
    for (di, day) in days.iter().enumerate() {
        let mut used: HashSet<String> = HashSet::new();
        if let Some(focus) = config.focus_muscle.as_deref().filter(|f| !f.is_empty()) {
            let mut v: Vec<(String, Kind)> = day.slots.iter().map(|s| (s.muscle.to_string(), s.kind)).collect();
            v.insert(1, (focus.to_string(), I));
            let chosen = choose(&v, &pool, &mut used, per_day);
            routines.push(build(&days, di, day, chosen, config, opts));
            continue;
        }
        let v: Vec<(String, Kind)> = day.slots.iter().map(|s| (s.muscle.to_string(), s.kind)).collect();
        let chosen = choose(&v, &pool, &mut used, per_day);
        routines.push(build(&days, di, day, chosen, config, opts));
    }
    let goal_label = match config.goal {
        GeneratorGoal::Muscle => "Hypertrophy",
        GeneratorGoal::Strength => "Strength",
        GeneratorGoal::General => "General fitness",
    };
    Some(GeneratedProgram { name: format!("{} · {}×/week", goal_label, config.days_per_week), routines })
}

fn choose<'a>(slots: &[(String, Kind)], pool: &[&'a SelectableExercise], used: &mut HashSet<String>, per_day: usize) -> Vec<(&'a SelectableExercise, Kind)> {
    let mut chosen = Vec::new();
    for (m, k) in slots {
        if chosen.len() >= per_day {
            break;
        }
        let slot_cmp = OwnedSlot { muscle: m, kind: *k };
        let Some(pick) = pick_owned(&slot_cmp, pool, used) else { continue };
        used.insert(pick.id.clone());
        chosen.push((pick, *k));
    }
    chosen
}

struct OwnedSlot<'a> {
    muscle: &'a str,
    kind: Kind,
}
fn pick_owned<'a>(slot: &OwnedSlot, pool: &[&'a SelectableExercise], used: &HashSet<String>) -> Option<&'a SelectableExercise> {
    let mut cands: Vec<&SelectableExercise> = pool
        .iter()
        .copied()
        .filter(|e| !used.contains(&e.id) && e.muscle_targets.as_ref().and_then(|t| t.first()).map(|t| t.muscle.as_str()) == Some(slot.muscle))
        .collect();
    cands.sort_by(|a, b| {
        let td = tier_rank(tier_of(a)) - tier_rank(tier_of(b));
        if td != 0 {
            return td.cmp(&0);
        }
        let ka = (if is_compound(a) { C } else { I }) == slot.kind;
        let kb = (if is_compound(b) { C } else { I }) == slot.kind;
        if ka != kb {
            return if ka { Ordering::Less } else { Ordering::Greater };
        }
        if a.is_custom != b.is_custom {
            return if a.is_custom { Ordering::Greater } else { Ordering::Less };
        }
        locale_cmp(&a.name, &b.name)
    });
    cands.first().copied()
}

fn build(days: &[&DayTemplate], di: usize, day: &DayTemplate, chosen: Vec<(&SelectableExercise, Kind)>, config: &GeneratorConfig, opts: &GenerateOptions) -> GeneratedRoutine {
    let same_name = days.iter().filter(|d| d.name == day.name).count();
    let nth = days[..di].iter().filter(|d| d.name == day.name).count();
    let name = if same_name > 1 { format!("{} {}", day.name, "ABC".chars().nth(nth).map_or_else(|| (nth + 1).to_string(), |c| c.to_string())) } else { day.name.to_string() };
    let exercises = chosen
        .into_iter()
        .enumerate()
        .map(|(i, (e, kind))| {
            let p = prescription(config, kind);
            let start_kg = opts.starting_weights_kg.get(&e.id).copied();
            let sets = (0..p.sets)
                .map(|si| RoutineSetInput {
                    set_no: si as f64,
                    set_type: Some("normal".to_string()),
                    target_weight_kg: start_kg,
                    target_reps: Some(p.reps_min),
                    target_reps_max: Some(p.reps_max),
                    ..Default::default()
                })
                .collect();
            RoutineExerciseInput { exercise_id: e.id.clone(), order_index: i as f64, superset_group: None, rest_sec: Some(p.rest_sec), note: None, sets }
        })
        .collect();
    GeneratedRoutine { name, exercises }
}
