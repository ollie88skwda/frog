//! Port of program/resolve.ts. Template -> concrete routines (pure; library passed as data).
//! TS `ReadonlySet<string>` / `ReadonlyMap<string, number>` options are JSON arrays / objects here.
//! `Array.from({length: sets})` truncates; the set count is capped at 100_000 to stay panic/alloc-safe.
use super::rules::PROGRAM_RULES as R;
use super::types::*;
use super::view::{view_of, ViewAnswers, ViewOptions};
use super::volume::Ordered;
use crate::domain::match_exercise::same_exercise_name;
use crate::jsmath;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashSet};

fn stability_rank(s: SlotStability) -> u8 {
    match s {
        SlotStability::Stable => 0,
        SlotStability::Moderate => 1,
        SlotStability::Free => 2,
    }
}

/// TS `Pick<BuilderAnswers, "goal"|"minutes"|"equipment"> & Partial<Pick<BuilderAnswers,"schedule">>`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ResolveAnswers {
    pub goal: ProgramGoal,
    pub minutes: f64,
    pub equipment: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub schedule: Option<ProgramSchedule>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ResolveOptions {
    pub philosophy: Option<Philosophy>,
    pub answers: Option<ResolveAnswers>,
    pub overrides: Option<Vec<SlotOverride>>,
    pub excluded_ids: Option<Vec<String>>,
    pub starting_weights_kg: Option<BTreeMap<String, f64>>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct UnresolvedSlot {
    pub session: String,
    pub slot: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ResolvedProgram {
    pub program: GeneratedProgram,
    pub unresolved: Vec<UnresolvedSlot>,
    pub chosen: Ordered<Ordered<MenuEntry>>,
}

fn is_rep_type(t: &str) -> bool {
    matches!(t, "weight_reps" | "bodyweight_reps" | "weighted_bodyweight")
}

/// Equipment + generatorExcluded filter shared by resolve and swap lists.
pub fn exercise_available(e: &SelectableExercise, equipment: Option<&HashSet<String>>, excluded: &HashSet<String>) -> bool {
    if excluded.contains(&e.id) || !is_rep_type(&e.exercise_type) {
        return false;
    }
    let Some(eq) = equipment else { return true };
    match &e.equipment {
        None => true,
        Some(q) => q == "bodyweight" || q == "other" || eq.contains(q),
    }
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct MenuPick {
    pub entry: MenuEntry,
    pub exercise: SelectableExercise,
}

/// Best library exercise for a slot's menu: stable-first, then menu order.
pub fn pick_menu_entry(menu: &[MenuEntry], pool: &[SelectableExercise]) -> Option<MenuPick> {
    let mut ranked: Vec<(usize, &MenuEntry)> = menu.iter().enumerate().collect();
    ranked.sort_by(|a, b| stability_rank(a.1.stability).cmp(&stability_rank(b.1.stability)).then(a.0.cmp(&b.0)));
    for (_, entry) in ranked {
        if let Some(hit) = pool.iter().find(|e| !e.is_custom && same_exercise_name(&e.name, &entry.match_key)) {
            return Some(MenuPick { entry: entry.clone(), exercise: hit.clone() });
        }
    }
    None
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SetTarget {
    pub reps: [f64; 2],
    pub rir_min: f64,
    pub rir_max: f64,
}

/// Set targets for a slot (top-set-first is a method, not a research rule, T5).
pub fn set_targets(rx: &SlotPrescription, first_set_max: Option<bool>, first_set: FirstSet) -> Vec<SetTarget> {
    let (sets, reps, rir) = (rx.sets, rx.reps, rx.rir);
    let top_first = first_set != FirstSet::Off && first_set_max == Some(true) && sets > 1.0;
    let first: [f64; 2] = if first_set == FirstSet::Max { [0.0, 1.0] } else { [R.rir_floor_compound, R.rir_floor_compound] };
    let rest: [f64; 2] = [f64::max(2.0, rir[0]), f64::max(2.0, rir[1])];
    let n = if sets.is_nan() || sets < 1.0 { 0 } else { f64::min(sets.trunc(), 100_000.0) as usize };
    (0..n)
        .map(|i| {
            let [rir_min, rir_max] = if top_first {
                if i == 0 {
                    first
                } else {
                    rest
                }
            } else {
                rir
            };
            SetTarget { reps: [reps[0], reps[1]], rir_min, rir_max }
        })
        .collect()
}

pub fn resolve_template(template: &ProgramTemplate, library: &[SelectableExercise], opts: &ResolveOptions) -> ResolvedProgram {
    let philosophy = opts.philosophy.unwrap_or(template.philosophy);
    let view = view_of(
        template,
        &ViewOptions {
            philosophy: Some(philosophy),
            answers: opts.answers.as_ref().map(|a| ViewAnswers {
                schedule: a.schedule.clone(),
                goal: Some(a.goal),
                minutes: Some(a.minutes),
            }),
            overrides: opts.overrides.clone(),
        },
    );
    let equipment: Option<HashSet<String>> = opts.answers.as_ref().map(|a| a.equipment.iter().cloned().collect());
    let excluded: HashSet<String> = opts.excluded_ids.iter().flatten().cloned().collect();
    let pool: Vec<SelectableExercise> =
        library.iter().filter(|e| exercise_available(e, equipment.as_ref(), &excluded)).cloned().collect();
    let mut unresolved: Vec<UnresolvedSlot> = Vec::new();
    let mut chosen: Ordered<Ordered<MenuEntry>> = Ordered::new();
    let overrides: &[SlotOverride] = opts.overrides.as_deref().unwrap_or(&[]);

    let routines: Vec<GeneratedRoutine> = view
        .sessions
        .iter()
        .map(|vs| {
            let tpl = template.sessions.iter().find(|s| s.id == vs.id);
            let mut used: HashSet<String> = HashSet::new();
            let mut exercises: Vec<RoutineExerciseInput> = Vec::new();
            for slot in &vs.slots {
                let tslot = tpl.and_then(|t| t.slots.iter().find(|x| x.slot == slot.slot));
                let pinned: Option<&String> = overrides
                    .iter()
                    .rev()
                    .find(|o| {
                        o.slot == slot.slot
                            && o.exercise_id.as_deref().map_or(false, |x| !x.is_empty())
                            && o.session.as_ref().map_or(true, |s| *s == vs.id)
                    })
                    .and_then(|o| o.exercise_id.as_ref());
                let mut exercise: Option<SelectableExercise> = None;
                if let Some(p) = pinned {
                    exercise = library.iter().find(|e| e.id == *p).cloned();
                }
                let mut entry: Option<MenuEntry> = None;
                if exercise.is_none() {
                    if let Some(tslot) = tslot {
                        let avail: Vec<SelectableExercise> = pool.iter().filter(|e| !used.contains(&e.id)).cloned().collect();
                        if let Some(hit) = pick_menu_entry(&tslot.menu, &avail) {
                            exercise = Some(hit.exercise);
                            entry = Some(hit.entry);
                        }
                    }
                }
                let Some(exercise) = exercise else {
                    unresolved.push(UnresolvedSlot { session: vs.id.clone(), slot: slot.slot.clone() });
                    continue;
                };
                used.insert(exercise.id.clone());
                if let Some(entry) = entry {
                    let m = chosen.entry_or(&vs.id, Ordered::new());
                    if let Some(existing) = m.get_mut(&slot.slot) {
                        *existing = entry;
                    } else {
                        m.0.push((slot.slot.clone(), entry));
                    }
                }
                let start_kg = opts.starting_weights_kg.as_ref().and_then(|m| m.get(&exercise.id)).copied();
                let targets = set_targets(&slot.rx, slot.first_set_max, philosophy.first_set);
                let sets: Vec<RoutineSetInput> = targets
                    .iter()
                    .enumerate()
                    .map(|(i, t)| RoutineSetInput {
                        set_no: i as f64,
                        set_type: Some("normal".into()),
                        target_weight_kg: start_kg,
                        target_reps: Some(t.reps[0]),
                        target_reps_max: Some(t.reps[1]),
                        target_rir_min: Some(t.rir_min),
                        target_rir_max: Some(t.rir_max),
                        ..Default::default()
                    })
                    .collect();
                exercises.push(RoutineExerciseInput {
                    exercise_id: exercise.id.clone(),
                    order_index: exercises.len() as f64,
                    rest_sec: Some(jsmath::round((slot.rx.rest_sec[0] + slot.rx.rest_sec[1]) / 2.0)),
                    note: None,
                    superset_group: None,
                    sets,
                });
            }
            GeneratedRoutine {
                name: if template.sessions.len() > 1 { format!("{} · {}", template.name, vs.name) } else { template.name.clone() },
                exercises,
            }
        })
        .collect();

    ResolvedProgram { program: GeneratedProgram { name: template.name.clone(), routines }, unresolved, chosen }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::program::config::*;
    use crate::program::recommend::*;
    use crate::program::templates::{frog_default::frog_default, research_a::research_a, research_b::research_b};
    use crate::program::view::view_of;
    use serde_json::{json, Value};

    fn ex(n: &mut u32, name: &str, eq: Option<&str>) -> SelectableExercise {
        *n += 1;
        SelectableExercise {
            id: format!("id-{n}"),
            name: name.into(),
            is_custom: false,
            equipment: eq.map(|s| s.into()),
            exercise_type: "weight_reps".into(),
            muscle_targets: None,
            mechanic: None,
        }
    }
    fn lib() -> Vec<SelectableExercise> {
        let mut n = 0;
        [
            "Leg Press", "Squat", "Leg Extension", "Romanian Deadlift", "Leverage Chest Press", "Bench Press", "Lying T-Bar Row",
            "Lateral Raise", "Incline Dumbbell Curl", "Triceps Overhead Extension with Rope", "Standing Calf Raises", "Seated Leg Curl",
        ]
        .iter()
        .map(|name| ex(&mut n, name, Some(if *name == "Squat" || *name == "Bench Press" { "barbell" } else { "machine" })))
        .collect()
    }
    fn name_of(l: &[SelectableExercise], id: &str) -> String {
        l.iter().find(|x| x.id == id).map(|x| x.name.clone()).unwrap_or_default()
    }

    #[test]
    fn frog_default_stable_first_24_sets() {
        let l = lib();
        let r = resolve_template(&frog_default(), &l, &ResolveOptions::default());
        assert!(r.unresolved.is_empty());
        let exs = &r.program.routines[0].exercises;
        assert_eq!(name_of(&l, &exs[0].exercise_id), "Leg Press");
        assert_eq!(name_of(&l, &exs[3].exercise_id), "Leverage Chest Press");
        assert_eq!(exs.iter().map(|e| e.sets.len()).sum::<usize>(), 24);
    }
    #[test]
    fn equipment_filter_and_excluded() {
        let l = lib();
        let o = ResolveOptions {
            answers: Some(ResolveAnswers { goal: ProgramGoal::Muscle, minutes: 60.0, equipment: vec!["barbell".into()], schedule: None }),
            ..Default::default()
        };
        let r = resolve_template(&frog_default(), &l, &o);
        assert_eq!(name_of(&l, &r.program.routines[0].exercises[0].exercise_id), "Squat");
        assert!(!r.unresolved.is_empty());
        let lp = l.iter().find(|x| x.name == "Leg Press").unwrap();
        let o = ResolveOptions { excluded_ids: Some(vec![lp.id.clone()]), ..Default::default() };
        let r = resolve_template(&frog_default(), &l, &o);
        assert_eq!(name_of(&l, &r.program.routines[0].exercises[0].exercise_id), "Squat");
    }
    #[test]
    fn rep_bias_and_set_targets() {
        let reps = |bias| {
            let t = frog_default();
            let v = view_of(&t, &crate::program::view::ViewOptions { philosophy: Some(Philosophy { rep_bias: bias, ..t.philosophy }), ..Default::default() });
            v.sessions[0].slots.iter().find(|s| s.slot == "1b").unwrap().rx.reps
        };
        assert_eq!(reps(RepBias::Heavy), [4.0, 8.0]);
        assert_eq!(reps(RepBias::Research), [10.0, 15.0]);
        let v = view_of(&frog_default(), &Default::default());
        assert_eq!(v.sessions[0].slots[0].rx.reps, [5.0, 7.0]);
        let slot = &v.sessions[0].slots[0];
        let rir = |m| set_targets(&slot.rx, slot.first_set_max, m).iter().map(|t| (t.rir_min, t.rir_max)).collect::<Vec<_>>();
        assert_eq!(rir(FirstSet::Top), vec![(1.0, 1.0), (2.0, 3.0), (2.0, 3.0)]);
        assert_eq!(rir(FirstSet::Max), vec![(0.0, 1.0), (2.0, 3.0), (2.0, 3.0)]);
        assert_eq!(rir(FirstSet::Off), vec![(1.0, 3.0); 3]);
        let iso = v.sessions[0].slots.iter().find(|s| s.slot == "1b").unwrap();
        assert_eq!(set_targets(&iso.rx, iso.first_set_max, FirstSet::Top).iter().map(|t| (t.rir_min, t.rir_max)).collect::<Vec<_>>(), vec![(1.0, 3.0); 2]);
    }
    #[test]
    fn program_b_three_routines_hip_thrust_wed() {
        let mut l = lib();
        let mut n = 100;
        for (nm, e) in [("Barbell Hip Thrust", "barbell"), ("Incline Dumbbell Press", "dumbbell"), ("Lat Pulldown", "cable"), ("Cable Preacher Curl", "cable")] {
            l.push(ex(&mut n, nm, Some(e)));
        }
        let r = resolve_template(&research_b(), &l, &ResolveOptions::default());
        assert_eq!(r.program.routines.len(), 3);
        let c: Vec<_> = r.program.routines.iter().map(|x| x.exercises.len()).collect();
        assert_eq!(c[1], c[0] + 1);
    }
    #[test]
    fn pinned_override_wins_and_rest_midpoint() {
        let l = lib();
        let squat = l.iter().find(|x| x.name == "Squat").unwrap();
        let o = ResolveOptions {
            overrides: Some(vec![SlotOverride { slot: "1a".into(), exercise_id: Some(squat.id.clone()), ..Default::default() }]),
            ..Default::default()
        };
        let r = resolve_template(&frog_default(), &l, &o);
        assert_eq!(r.program.routines[0].exercises[0].exercise_id, squat.id);
        let r = resolve_template(&research_a(), &l, &ResolveOptions::default());
        let first = &r.program.routines[0].exercises[0];
        assert_eq!(first.rest_sec, Some(150.0));
        assert!(first.sets.iter().all(|s| s.target_rir_min == Some(1.0) && s.target_rir_max == Some(3.0)));
        assert_eq!(first.sets[0].set_type.as_deref(), Some("normal"));
    }
    #[test]
    fn pick_menu_entry_ignores_custom() {
        let mut n = 0;
        let mut c = ex(&mut n, "Leg Press", Some("machine"));
        c.is_custom = true;
        assert!(pick_menu_entry(&frog_default().sessions[0].slots[0].menu, &[c]).is_none());
    }
    #[test]
    fn recommend() {
        assert!(matches!(recommend_template(&default_answers()), ProgramRecommendation::Template { template } if template.id == "frog-default"));
        let w = |d: &[u8]| BuilderAnswers { schedule: ProgramSchedule::Weekdays { days: d.to_vec() }, ..default_answers() };
        assert!(matches!(recommend_template(&w(&[1, 3, 5])), ProgramRecommendation::Template { template } if template.id == "research-b"));
        assert_eq!(recommend_template(&w(&[1, 2, 4, 5, 6])), ProgramRecommendation::Legacy);
    }
    #[test]
    fn saved_config_guard() {
        let cfg = build_saved_config(&frog_default(), &default_answers(), &BuildOpts { started_at: Some(1700000000000.0), ..Default::default() });
        let back = parse_saved_program_config(&serde_json::to_value(&cfg).unwrap());
        assert_eq!(back, Some(cfg));
        assert!(parse_saved_program_config(&json!({"goal": "muscle", "daysPerWeek": 3})).is_none());
        assert!(parse_saved_program_config(&Value::Null).is_none());
        assert!(parse_saved_program_config(&json!("x")).is_none());
        assert!(parse_saved_program_config(&json!({"templateId": "a", "answers": {}})).is_none());
        let mut base = serde_json::to_value(build_saved_config(&frog_default(), &default_answers(), &Default::default())).unwrap();
        base["block"]["everyWeeks"] = json!(12);
        base["overrides"] = json!([{"slot": "1a", "sets": 4}, {"nope": true}, 5]);
        let out = parse_saved_program_config(&base).unwrap();
        assert_eq!(out.block.every_weeks, 6.0);
        assert_eq!(out.overrides, vec![SlotOverride { slot: "1a".into(), sets: Some(4.0), ..Default::default() }]);
    }
}
