//! Plan read/write methods added by fm/frog-gap-plan: program builder (preview/build/swapOptions), trainer overload
//! read model + apply, paste-workout parser, routine program-meter. All logic is `frog-domain`; this file only
//! loads rows, calls it and shapes JSON (see API.md "gap-plan additions").
use super::views::with_view;
use crate::store::dispatch::{s, so};
use crate::store::ops_routine::{delete_children, insert_children, next_position};
use crate::store::ops_session::row;
use crate::store::read::{RowQuery, RowSource};
use crate::store::view_source::{ViewHub, ViewState};
use crate::store::{EngineError, Store};
use crate::views::source::{ViewEnv, ViewSource};
use frog_domain::domain::anatomy::{self, MuscleTarget as AMuscleTarget};
use frog_domain::domain::match_exercise::{is_confident_match, match_exercise_name, MatchCandidate};
use frog_domain::generator::generate::{generate_program, GenerateOptions};
use frog_domain::generator::overload::{next_prescription, overload_step_kg, OverloadStatus, OverloadTarget, PerformedSet};
use frog_domain::generator::parse_routine::parse_routine_text;
use frog_domain::generator::routine_view::{view_from_routines, RoutineViewExercise, RoutineViewInput, RoutineViewOpts, ViewExercise};
use frog_domain::generator::swap::{rank_swaps, SwapCandidate, SwapContext};
use frog_domain::generator::types::{GeneratorConfig, GeneratorExperience, GeneratorGoal};
use frog_domain::program::config::{build_saved_config, parse_saved_program_config, BuildOpts};
use frog_domain::program::recommend::{recommend_template, template_by_id, ProgramRecommendation};
use frog_domain::program::resolve::{exercise_available, resolve_template, ResolveAnswers, ResolveOptions};
use frog_domain::program::rules::PROGRAM_RULES as R;
use frog_domain::program::schedule::sessions_per_week;
use frog_domain::program::types::*;
use frog_domain::program::validate::{fit_to_minutes, validate_program, FindingSeverity};
use frog_domain::program::view::{view_of, ViewAnswers, ViewOptions};
use frog_domain::records::types::PrType;
use serde_json::{json, Map, Value};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::sync::Arc;

type Res<T> = Result<T, EngineError>;

fn de<T: serde::de::DeserializeOwned>(a: &Value, k: &str) -> Res<T> {
    serde_json::from_value(a.get(k).cloned().unwrap_or(Value::Null)).map_err(|e| EngineError::invalid(format!("{k}: {e}")).with_detail(json!({"arg": k})))
}
fn de_opt<T: serde::de::DeserializeOwned>(a: &Value, k: &str) -> Res<Option<T>> {
    match a.get(k) {
        None | Some(Value::Null) => Ok(None),
        Some(v) => serde_json::from_value(v.clone()).map(Some).map_err(|e| EngineError::invalid(format!("{k}: {e}")).with_detail(json!({"arg": k}))),
    }
}
fn to_json<T: serde::Serialize>(v: &T) -> Res<Value> {
    serde_json::to_value(v).map_err(|e| EngineError::new("INTERNAL", format!("cannot serialize: {e}")))
}
/// whole-number floats -> integers (store columns are integer-typed).
fn intify(v: Value) -> Value {
    match v {
        Value::Number(n) => match n.as_f64() {
            Some(f) if n.is_f64() && f.fract() == 0.0 && f.abs() < 9e15 => json!(f as i64),
            _ => Value::Number(n),
        },
        Value::Array(a) => Value::Array(a.into_iter().map(intify).collect()),
        Value::Object(o) => Value::Object(o.into_iter().map(|(k, v)| (k, intify(v))).collect()),
        o => o,
    }
}

// ───────────────────────── library helpers ─────────────────────────

fn mt_of(e: &crate::views::source::Exercise) -> Option<Vec<AMuscleTarget>> {
    let t = e.muscle_targets.as_ref()?;
    Some(t.iter().filter_map(|x| serde_json::from_value::<AMuscleTarget>(x.clone()).ok()).collect())
}
/// A copy standing in for a built-in counts as built-in: programs and swaps look built-ins up by name.
fn selectable_one(src: &dyn ViewSource, e: &crate::views::source::Exercise) -> SelectableExercise {
    SelectableExercise {
        id: e.id.clone(),
        name: e.name.clone(),
        is_custom: e.is_custom && !src.stands_in(&e.id),
        equipment: e.equipment.clone(),
        exercise_type: e.exercise_type.clone(),
        mechanic: e.mechanic.clone(),
        muscle_targets: e.muscle_targets.as_ref().map(|t| {
            t.iter().filter_map(|x| Some(MuscleTarget { muscle: x.get("muscle")?.as_str()?.to_string(), tier: x.get("tier").and_then(|v| v.as_str()).map(String::from) })).collect()
        }),
    }
}
fn selectable(src: &dyn ViewSource) -> Vec<SelectableExercise> {
    src.exercises().iter().map(|e| selectable_one(src, e)).collect()
}
fn excluded_ids(src: &dyn ViewSource) -> Vec<String> {
    src.exercise_prefs().iter().filter(|p| p.generator_excluded).map(|p| p.exercise_id.clone()).collect()
}
/// 85% of the heaviest logged weight, nearest 2.5 kg (web `startingWeightsFrom`).
fn starting_weights(v: &ViewState) -> BTreeMap<String, f64> {
    let mut m = BTreeMap::new();
    let h = v.prog.hist(&v.src);
    for er in &h.records().by_exercise {
        if let Some(b) = er.bests.get(&PrType::HeaviestWeight) {
            if b.value > 0.0 {
                let w = ((b.value * 0.85) / 2.5).round() * 2.5;
                if w > 0.0 {
                    m.insert(er.exercise_id.clone(), w);
                }
            }
        }
    }
    m
}
fn swap_candidate(src: &dyn ViewSource, e: &crate::views::source::Exercise) -> SwapCandidate {
    SwapCandidate {
        id: e.id.clone(),
        name: e.name.clone(),
        is_custom: e.is_custom && !src.stands_in(&e.id),
        equipment: e.equipment.clone(),
        exercise_type: e.exercise_type.clone(),
        muscle_targets: mt_of(e),
        mechanic: e.mechanic.clone(),
        joint_actions: e.joint_actions.clone(),
    }
}
fn swap_json(list: Vec<frog_domain::generator::swap::RankedSwap>) -> Value {
    Value::Array(
        list.into_iter()
            .map(|r| json!({"exerciseId": r.exercise.id, "name": r.exercise.name, "equipment": r.exercise.equipment, "sameRegion": r.same_region, "sharedActions": r.shared_actions}))
            .collect(),
    )
}

// ───────────────────────── program builder ─────────────────────────

struct Built {
    template: ProgramTemplate,
    answers: BuilderAnswers,
    philosophy: Philosophy,
    overrides: Vec<SlotOverride>,
    every_weeks: f64,
    recommended: bool,
}

fn resolve_args(a: &Value) -> Res<Result<Built, BuilderAnswers>> {
    let answers: BuilderAnswers = de(a, "answers")?;
    let (template, recommended) = match so(a, "templateId").filter(|x| !x.is_empty()) {
        Some(id) => (template_by_id(id).ok_or_else(|| EngineError::invalid(format!("unknown templateId {id}")))?, false),
        None => match recommend_template(&answers) {
            ProgramRecommendation::Template { template } => (template, true),
            ProgramRecommendation::Legacy => return Ok(Err(answers)),
        },
    };
    let philosophy = de_opt::<Philosophy>(a, "philosophy")?.unwrap_or(template.philosophy);
    let overrides = de_opt::<Vec<SlotOverride>>(a, "overrides")?.unwrap_or_default();
    let every_weeks = a.get("everyWeeks").and_then(Value::as_f64).unwrap_or(template.block.deload().every_weeks);
    Ok(Ok(Built { template, answers, philosophy, overrides, every_weeks, recommended }))
}

fn resolve_opts(b: &Built, src: &dyn ViewSource, start: Option<BTreeMap<String, f64>>) -> ResolveOptions {
    ResolveOptions {
        philosophy: Some(b.philosophy),
        answers: Some(ResolveAnswers { goal: b.answers.goal, minutes: b.answers.minutes, equipment: b.answers.equipment.clone(), schedule: Some(b.answers.schedule.clone()) }),
        overrides: Some(b.overrides.clone()),
        excluded_ids: Some(excluded_ids(src)),
        starting_weights_kg: start,
    }
}

fn build_view(b: &Built, src: &dyn ViewSource) -> ProgramView {
    let mut view = view_of(
        &b.template,
        &ViewOptions {
            philosophy: Some(b.philosophy),
            answers: Some(ViewAnswers { schedule: Some(b.answers.schedule.clone()), goal: Some(b.answers.goal), minutes: Some(b.answers.minutes) }),
            overrides: Some(b.overrides.clone()),
        },
    );
    // pinned exercises credit their own muscles (web withPinnedCredits)
    for s in view.sessions.iter_mut() {
        for slot in s.slots.iter_mut() {
            let pin = b.overrides.iter().rev().find(|o| o.slot == slot.slot && o.exercise_id.as_deref().map_or(false, |x| !x.is_empty()) && o.session.as_ref().map_or(true, |x| *x == s.id));
            if let Some(ex) = pin.and_then(|o| o.exercise_id.as_deref()).and_then(|id| src.exercise(id)) {
                if let Some(t) = mt_of(ex).filter(|t| !t.is_empty()) {
                    slot.credits = Credits { direct: anatomy::primary_muscles(Some(&t)), indirect: anatomy::secondary_muscles(Some(&t)) };
                }
            }
        }
    }
    if let Some(BlockPlan::Continuous { deload } | BlockPlan::Fixed { deload, .. }) = &mut view.block {
        deload.every_weeks = b.every_weeks;
    }
    view
}

fn program_preview(v: &ViewState, a: &Value) -> Res<Value> {
    let src = &v.src;
    let b = match resolve_args(a)? {
        Ok(b) => b,
        Err(ans) => return Ok(json!({"kind": "legacy", "sessionsPerWeek": sessions_per_week(&ans.schedule)})),
    };
    let lib = selectable(src);
    let resolved = resolve_template(&b.template, &lib, &resolve_opts(&b, src, Some(starting_weights(v))));
    let view = build_view(&b, src);
    let val = validate_program(&view, &R);
    let gone: HashSet<(String, String)> = resolved.unresolved.iter().map(|u| (u.session.clone(), u.slot.clone())).collect();
    let name_of = |id: &str| src.exercise(id).map(|e| e.name.clone());
    let mut sessions = vec![];
    for (si, s) in view.sessions.iter().enumerate() {
        let list = resolved.program.routines.get(si).map(|r| r.exercises.as_slice()).unwrap_or(&[]);
        let mut k = 0usize;
        let tpl = b.template.sessions.iter().find(|t| t.id == s.id);
        let mut slots = vec![];
        for slot in &s.slots {
            let missing = gone.contains(&(s.id.clone(), slot.slot.clone()));
            let ex = if missing {
                None
            } else {
                let e = list.get(k);
                k += 1;
                e
            };
            let tslot = tpl.and_then(|t| t.slots.iter().find(|x| x.slot == slot.slot));
            let joint = tslot.and_then(|t| t.joint_actions.first()).map(|j| anatomy::joint_action_label(j)).unwrap_or_else(|| "Other".into());
            let region = slot.credits.direct.first().and_then(|m| anatomy::region_of(m)).map(|r| anatomy::muscle_region_label(r).to_string()).unwrap_or_else(|| "Other".into());
            let why = resolved.chosen.get(&s.id).and_then(|m| m.get(&slot.slot)).and_then(|e| e.why.clone());
            slots.push(json!({
                "slot": slot.slot, "groupJoint": joint, "groupRegion": region,
                "exerciseId": ex.map(|e| e.exercise_id.clone()), "exerciseName": ex.and_then(|e| name_of(&e.exercise_id)), "why": why,
                "sets": slot.rx.sets, "reps": slot.rx.reps, "rir": slot.rx.rir, "restSec": slot.rx.rest_sec, "rules": slot.rules.clone().unwrap_or_default(),
            }));
        }
        sessions.push(json!({"id": s.id, "name": s.name, "slots": slots}));
    }
    let mut weekly: Vec<Value> = val.weekly.iter().map(|(m, w)| json!({"muscle": m, "label": anatomy::muscle_label(m), "direct": w.direct, "indirect": w.indirect, "total": w.total})).collect();
    weekly.sort_by(|x, y| y["total"].as_f64().partial_cmp(&x["total"].as_f64()).unwrap_or(std::cmp::Ordering::Equal).then(x["label"].as_str().cmp(&y["label"].as_str())));
    let per_session: Vec<Value> = val
        .per_session
        .iter()
        .map(|p| json!({"id": p.id, "name": p.name, "totalSets": p.total_sets, "topMuscle": p.top.as_ref().map(|t| t.muscle.clone()), "topSets": p.top.as_ref().map(|t| t.sets).unwrap_or(0.0)}))
        .collect();
    let max_min = val.minutes.iter().map(|m| m.max).fold(0.0, f64::max);
    let fit = if b.answers.minutes > 0.0 && max_min > b.answers.minutes { fit_to_minutes(&view, b.answers.minutes, &R) } else { vec![] };
    let findings: Vec<Value> = val
        .findings
        .iter()
        .map(|f| {
            json!({
                "code": to_json(&f.code).unwrap_or(Value::Null), "severity": to_json(&f.severity).unwrap_or(Value::Null), "message": f.message, "rule": f.rule,
                "muscle": f.target.muscle, "session": f.target.session, "slot": f.target.slot,
                "fix": f.fix.as_ref().map(|x| json!({"label": x.label, "patch": to_json(&x.patch).unwrap_or(Value::Null)})),
            })
        })
        .collect();
    let fixed = match &b.template.block {
        BlockPlan::Fixed { fixed, .. } => Some(json!({"trainingWeeks": fixed.training_weeks, "deloadWeek": fixed.deload_week, "retestWeek": fixed.retest_week})),
        _ => None,
    };
    let minutes: Vec<Value> = val.minutes.iter().map(|m| json!({"session": m.session, "min": m.min, "max": m.max})).collect();
    Ok(json!({
        "kind": "template", "recommended": b.recommended,
        "template": {"id": b.template.id, "name": b.template.name, "summary": b.template.summary, "short": b.template.short, "goal": b.template.goal, "philosophy": b.philosophy, "deloadEveryWeeks": b.every_weeks, "fixed": fixed},
        "sessions": sessions, "weekly": weekly, "perSession": per_session, "minutes": minutes, "findings": findings,
        "unresolved": to_json(&resolved.unresolved)?, "fitPatch": to_json(&fit)?, "sessionsPerWeek": sessions_per_week(&view.schedule),
    }))
}

fn region_str(r: RegionCellKey) -> String {
    serde_json::to_value(r).ok().and_then(|x| x.as_str().map(String::from)).unwrap_or_default()
}

fn program_swap_options(v: &ViewState, a: &Value) -> Res<Value> {
    let src = &v.src;
    let Ok(b) = resolve_args(a)? else { return Ok(json!([])) };
    let (sess, slot) = (s(a, "session")?, s(a, "slot")?);
    let lib = selectable(src);
    let resolved = resolve_template(&b.template, &lib, &resolve_opts(&b, src, None));
    let view = build_view(&b, src);
    let si = view.sessions.iter().position(|x| x.id == sess).ok_or_else(|| EngineError::not_found("session", sess))?;
    let gone: HashSet<(String, String)> = resolved.unresolved.iter().map(|u| (u.session.clone(), u.slot.clone())).collect();
    let routine = resolved.program.routines.get(si);
    let mut k = 0;
    let mut current: Option<String> = None;
    for sl in &view.sessions[si].slots {
        if gone.contains(&(sess.to_string(), sl.slot.clone())) {
            continue;
        }
        let e = routine.and_then(|r| r.exercises.get(k));
        k += 1;
        if sl.slot == slot {
            current = e.map(|e| e.exercise_id.clone());
        }
    }
    let Some(cur) = current.as_deref().and_then(|id| src.exercise(id)) else { return Ok(json!([])) };
    let equipment: HashSet<String> = b.answers.equipment.iter().cloned().collect();
    let excl: HashSet<String> = excluded_ids(src).into_iter().collect();
    let pool: Vec<SwapCandidate> = src.exercises().iter().filter(|e| exercise_available(&selectable_one(src, e), Some(&equipment), &excl)).map(|e| swap_candidate(src, e)).collect();
    // region per exercise from the template menus (web regionByExercise)
    let mut region_by: HashMap<String, String> = HashMap::new();
    for ts in &b.template.sessions {
        for sl in &ts.slots {
            let r = region_str(sl.region);
            for m in &sl.menu {
                if let Some(hit) = src.exercises().iter().find(|x| (!x.is_custom || src.stands_in(&x.id)) && x.name.eq_ignore_ascii_case(&m.match_key)) {
                    region_by.insert(hit.id.clone(), r.clone());
                }
            }
        }
    }
    let cur_region = region_by.get(&cur.id).cloned().or_else(|| {
        let ts = b.template.sessions.iter().find(|t| t.id == sess)?.slots.iter().find(|x| x.slot == slot)?;
        Some(region_str(ts.region))
    });
    let region_of = |id: &str| region_by.get(id).cloned();
    let used: HashSet<String> = routine.map(|r| r.exercises.iter().map(|e| e.exercise_id.clone()).collect()).unwrap_or_default();
    let ctx = SwapContext { region_of: Some(&region_of), current_region: cur_region, exclude_ids: Some(used), limit: Some(15) };
    Ok(swap_json(rank_swaps(&swap_candidate(src, cur), &pool, &ctx)))
}

struct Plan {
    name: String,
    routines: Vec<(String, Value)>,
    config: Map<String, Value>,
    source: &'static str,
    library_key: Option<String>,
}

/// exercises -> store JSON (1-based setNo, integer-valued numbers as integers).
fn exercises_json(ex: &[RoutineExerciseInput]) -> Value {
    let mut v = serde_json::to_value(ex).unwrap_or(Value::Null);
    if let Some(list) = v.as_array_mut() {
        for e in list {
            if let Some(sets) = e.get_mut("sets").and_then(Value::as_array_mut) {
                for st in sets {
                    if let Some(n) = st.get("setNo").and_then(Value::as_f64) {
                        st["setNo"] = json!(n + 1.0);
                    }
                }
            }
        }
    }
    intify(v)
}

fn program_plan(v: &ViewState, a: &Value, now: i64) -> Res<Plan> {
    let src = &v.src;
    match resolve_args(a)? {
        Ok(b) => {
            let lib = selectable(src);
            let resolved = resolve_template(&b.template, &lib, &resolve_opts(&b, src, Some(starting_weights(v))));
            let cfg = build_saved_config(&b.template, &b.answers, &BuildOpts { philosophy: Some(b.philosophy), overrides: Some(b.overrides.clone()), started_at: Some(now as f64), every_weeks: Some(b.every_weeks) });
            let routines = resolved.program.routines.iter().map(|r| (r.name.clone(), exercises_json(&r.exercises))).collect();
            let Value::Object(config) = intify(to_json(&cfg)?) else { return Err(EngineError::new("INTERNAL", "config is not an object")) };
            Ok(Plan { name: b.template.name.clone(), routines, config, source: "library", library_key: Some(format!("builder:{}", b.template.id)) })
        }
        Err(ans) => {
            let n = sessions_per_week(&ans.schedule).round().clamp(2.0, 6.0) as u8;
            let cfg = GeneratorConfig {
                goal: match ans.goal {
                    ProgramGoal::Strength => GeneratorGoal::Strength,
                    ProgramGoal::Muscle => GeneratorGoal::Muscle,
                    _ => GeneratorGoal::General,
                },
                experience: match ans.status {
                    TrainingStatus::New => GeneratorExperience::Beginner,
                    TrainingStatus::Experienced => GeneratorExperience::Advanced,
                    _ => GeneratorExperience::Intermediate,
                },
                equipment: ans.equipment.clone(),
                days_per_week: n,
                minutes_per_workout: ans.minutes,
                focus_muscle: None,
            };
            let lib = selectable(src);
            let opts = GenerateOptions { excluded_ids: excluded_ids(src).into_iter().collect(), starting_weights_kg: starting_weights(v).into_iter().collect() };
            let prog = generate_program(&cfg, &lib, &opts).ok_or_else(|| EngineError::invalid("this schedule is outside what the split generator supports (2 to 6 days)"))?;
            let Value::Object(mut config) = intify(to_json(&cfg)?) else { return Err(EngineError::new("INTERNAL", "config is not an object")) };
            config.insert("answers".into(), intify(to_json(&ans)?));
            Ok(Plan { name: prog.name.clone(), routines: prog.routines.iter().map(|r| (r.name.clone(), exercises_json(&r.exercises))).collect(), config, source: "generated", library_key: None })
        }
    }
}

fn program_build(st: &Store, hub: &ViewHub, a: &Value) -> Res<Value> {
    let now = st.now();
    let plan = with_view(st, hub, |v, _| program_plan(v, a, now))?;
    st.write("local", |tx| {
        let (folder_id, program_id) = match so(a, "regenerateProgramId").filter(|x| !x.is_empty()) {
            Some(pid) => {
                let p = tx.get_live("programs", pid)?.ok_or_else(|| EngineError::not_found("programs", pid))?;
                let fid = p["folderId"].as_str().ok_or_else(|| EngineError::invalid("program has no folder"))?.to_string();
                for r in tx.find(&RowQuery::table("routines").eq("folderId", fid.as_str()))? {
                    let rid = r["id"].as_str().unwrap_or_default();
                    delete_children(tx, rid)?;
                    tx.soft_delete("routines", rid)?;
                }
                (fid, Some(pid.to_string()))
            }
            None => {
                let pos = next_position(tx, "routine_folders")?;
                let f = tx.put("routine_folders", row(&[("name", json!(plan.name)), ("position", json!(pos))]))?;
                (f["id"].as_str().unwrap_or_default().to_string(), None)
            }
        };
        let mut ids = vec![];
        for (name, ex) in &plan.routines {
            let pos = next_position(tx, "routines")?;
            let r = tx.put("routines", row(&[("name", json!(name)), ("folderId", json!(folder_id)), ("position", json!(pos))]))?;
            let rid = r["id"].as_str().unwrap_or_default().to_string();
            insert_children(tx, &rid, ex)?;
            ids.push(rid);
        }
        let program = match program_id {
            Some(pid) => tx.patch("programs", &pid, row(&[("config", Value::Object(plan.config.clone())), ("active", json!(true))]))?,
            None => {
                for p in tx.find(&RowQuery::table("programs").eq("ownerId", tx.user()?).eq("active", true).with_deleted())? {
                    tx.patch("programs", p["id"].as_str().unwrap_or_default(), row(&[("active", json!(false))]))?;
                }
                tx.put("programs", row(&[("source", json!(plan.source)), ("folderId", json!(folder_id)), ("config", Value::Object(plan.config.clone())), ("libraryKey", json!(plan.library_key)), ("active", json!(true))]))?
            }
        };
        Ok(json!({"program": program, "folderId": folder_id, "routineIds": ids}))
    })
}

// ───────────────────────── trainer ─────────────────────────

fn active_program(src: &dyn ViewSource) -> Option<&crate::views::source::Program> {
    let mut p: Vec<_> = src.programs().iter().filter(|p| p.active).collect();
    p.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    p.first().copied()
}

/// (routine json, [(routineSetId, nextKg)] to write when applying).
fn trainer_routine(src: &dyn ViewSource, r: &crate::views::source::Routine) -> (Value, Vec<(String, f64)>) {
    let last = src.sessions().iter().filter(|s| s.routine_id.as_deref() == Some(r.id.as_str()) && s.ended_at.is_some()).max_by_key(|s| s.ended_at);
    let mut exs = vec![];
    let mut writes = vec![];
    let mut sec = 0.0;
    for re in src.routine_exercises_of(&r.id) {
        let sets = src.routine_sets_of(&re.id);
        let ex = src.exercise(&re.exercise_id);
        // both sides count working sets from 1: a workout's own numbers start at 0 and include its warm-ups
        let mut n = 0.0;
        let targets: Vec<OverloadTarget> = sets
            .iter()
            .map(|s| OverloadTarget { set_no: if s.set_type == "warmup" { 0.0 } else { n += 1.0; n }, set_type: s.set_type.clone(), target_weight_kg: s.target_weight_kg, target_reps: s.target_reps, target_reps_max: s.target_reps_max })
            .collect();
        let performed: Vec<PerformedSet> = last
            .and_then(|ls| {
                src.blocks_of_session(&ls.id).into_iter().filter(|b| b.exercise_id == re.exercise_id).last().map(|b| {
                    let rows: Vec<_> = src.sets_of_block(&b.id).into_iter().filter(|x| x.set_type != "warmup").collect();
                    let mut nos: Vec<_> = rows.iter().map(|x| x.set_no).collect();
                    nos.sort();
                    nos.dedup();
                    rows.into_iter().map(|x| PerformedSet { set_no: (nos.iter().position(|k| *k == x.set_no).unwrap_or(0) + 1) as f64, weight_kg: x.weight_kg, reps: x.reps, set_type: Some(x.set_type.clone()) }).collect::<Vec<_>>()
                })
            })
            .unwrap_or_default();
        let eq = ex.and_then(|e| e.equipment.as_deref());
        let res = next_prescription(&targets, &performed, eq);
        if res.advance {
            for (i, s) in sets.iter().enumerate() {
                if let Some(Some(kg)) = res.next_weight_kg.get(i) {
                    writes.push((s.id.clone(), *kg));
                }
            }
        }
        sec += sets.len() as f64 * (re.rest_sec.unwrap_or(90.0) + 45.0);
        let reps = sets
            .first()
            .map(|s| match (s.target_reps, s.target_reps_max) {
                (Some(a), Some(b)) if b != a => format!("{a}-{b}"),
                (Some(a), _) => format!("{a}"),
                _ => String::new(),
            })
            .unwrap_or_default();
        exs.push(json!({
            "routineExerciseId": re.id, "exerciseId": re.exercise_id, "name": ex.map(|e| e.name.clone()).unwrap_or_default(), "sets": sets.len(), "reps": reps,
            "advance": res.advance, "status": match res.status { OverloadStatus::Progressing => "progressing", OverloadStatus::Maintaining => "maintaining", OverloadStatus::NoData => "no_data" },
            "nextWeightKg": res.next_weight_kg, "stepKg": overload_step_kg(eq),
        }));
    }
    let can = exs.iter().any(|e| e["advance"].as_bool() == Some(true));
    (json!({"routineId": r.id, "name": r.name, "exercises": exs, "canProgress": can, "estMinutes": (sec / 60.0_f64).round().max(1.0), "lastAt": last.and_then(|s| s.ended_at)}), writes)
}

pub fn trainer_routines(v: &ViewState) -> Value {
    let Some(p) = active_program(&v.src) else { return json!([]) };
    let mut rs: Vec<_> = v.src.routines().iter().filter(|r| r.folder_id.is_some() && r.folder_id == p.folder_id).collect();
    rs.sort_by(|a, b| a.position.cmp(&b.position).then(a.created_at.cmp(&b.created_at)));
    Value::Array(rs.into_iter().map(|r| trainer_routine(&v.src, r).0).collect())
}

fn trainer_alternatives(v: &ViewState, a: &Value) -> Res<Value> {
    let src = &v.src;
    let id = s(a, "routineExerciseId")?;
    let re = src.routine_exercises().iter().find(|r| r.id == id).ok_or_else(|| EngineError::not_found("routine_exercises", id))?;
    let cur = src.exercise(&re.exercise_id).ok_or_else(|| EngineError::not_found("exercises", &re.exercise_id))?;
    let mut used: HashSet<String> = src.routine_exercises_of(&re.routine_id).iter().map(|x| x.exercise_id.clone()).collect();
    used.extend(excluded_ids(src));
    let pool: Vec<SwapCandidate> = src.exercises().iter().map(|e| swap_candidate(src, e)).collect();
    let ctx = SwapContext { region_of: None, current_region: None, exclude_ids: Some(used), limit: Some(15) };
    Ok(swap_json(rank_swaps(&swap_candidate(src, cur), &pool, &ctx)))
}

// ───────────────────────── paste parser + meter ─────────────────────────

const MAX_PARSED_EXERCISES: usize = 50;
const MAX_PARSED_SETS: f64 = 20.0;

fn routine_parse(v: &ViewState, a: &Value) -> Res<Value> {
    let parsed = parse_routine_text(a.get("text").and_then(Value::as_str).unwrap_or(""));
    let cands: Vec<MatchCandidate> = v.src.exercises().iter().map(|e| MatchCandidate { id: e.id.clone(), name: e.name.clone(), aliases: e.aliases.clone(), extra: Map::new() }).collect();
    let overflow = parsed.exercises.len().saturating_sub(MAX_PARSED_EXERCISES);
    let lines: Vec<Value> = parsed
        .exercises
        .iter()
        .take(MAX_PARSED_EXERCISES)
        .map(|p| {
            // an implausible set count always goes to manual review (web parity); a tie is never auto-picked
            let m = if p.sets <= MAX_PARSED_SETS { match_exercise_name(&p.raw_name, &cands).filter(|m| m.tied.len() == 1 && is_confident_match(m, None)) } else { None };
            json!({"rawName": p.raw_name, "sets": p.sets, "reps": p.reps, "repsMax": p.reps_max, "match": m.map(|m| json!({"exerciseId": m.candidate.id, "name": m.candidate.name}))})
        })
        .collect();
    Ok(json!({"name": parsed.name, "lines": lines, "unparsed": parsed.unparsed, "overflow": overflow}))
}

fn routine_meter(v: &ViewState, a: &Value) -> Res<Value> {
    let src = &v.src;
    let Some(folder) = so(a, "folderId").filter(|x| !x.is_empty()) else { return Ok(Value::Null) };
    let me = so(a, "routineId").unwrap_or("");
    let mut input: Vec<RoutineViewInput> = vec![];
    let mut rs: Vec<_> = src.routines().iter().filter(|r| r.folder_id.as_deref() == Some(folder) && r.id != me).collect();
    rs.sort_by(|a, b| a.position.cmp(&b.position).then(a.created_at.cmp(&b.created_at)));
    for r in rs {
        let exercises = src
            .routine_exercises_of(&r.id)
            .into_iter()
            .map(|re| RoutineViewExercise {
                exercise_id: re.exercise_id.clone(),
                rest_sec: re.rest_sec,
                sets: src
                    .routine_sets_of(&re.id)
                    .into_iter()
                    .map(|s| frog_domain::generator::routine_view::RoutineViewSet { set_type: Some(s.set_type.clone()), target_reps: s.target_reps, target_reps_max: s.target_reps_max, target_rir_min: s.target_rir_min, target_rir_max: s.target_rir_max })
                    .collect(),
            })
            .collect();
        input.push(RoutineViewInput { id: r.id.clone(), name: r.name.clone(), exercises });
    }
    let draft = a.get("draft").cloned().unwrap_or(Value::Null);
    let dex: Vec<RoutineViewExercise> = serde_json::from_value(draft.get("exercises").cloned().unwrap_or(json!([]))).unwrap_or_default();
    if dex.is_empty() && input.is_empty() {
        return Ok(Value::Null);
    }
    input.push(RoutineViewInput {
        id: if me.is_empty() { "draft".into() } else { me.into() },
        name: draft.get("name").and_then(Value::as_str).filter(|x| !x.trim().is_empty()).unwrap_or("This routine").into(),
        exercises: dex,
    });
    let mut lookup: HashMap<String, ViewExercise> = HashMap::new();
    for e in src.exercises() {
        lookup.insert(e.id.clone(), ViewExercise { mechanic: e.mechanic.clone(), muscle_targets: mt_of(e) });
    }
    let cfg = active_program(src).filter(|p| p.folder_id.as_deref() == Some(folder)).and_then(|p| p.config.as_ref()).and_then(|c| parse_saved_program_config(&Value::Object(c.clone())));
    let view = view_from_routines(&input, &lookup, &RoutineViewOpts { schedule: cfg.as_ref().map(|c| c.answers.schedule.clone()), goal: cfg.as_ref().map(|c| c.answers.goal), max_minutes: None });
    let val = validate_program(&view, &R);
    let mut rows: Vec<Value> = val.weekly.iter().map(|(m, w)| json!({"muscle": m, "label": anatomy::muscle_label(m), "total": w.total, "direct": w.direct})).collect();
    rows.sort_by(|x, y| y["total"].as_f64().partial_cmp(&x["total"].as_f64()).unwrap_or(std::cmp::Ordering::Equal).then(x["label"].as_str().cmp(&y["label"].as_str())));
    if rows.is_empty() {
        return Ok(Value::Null);
    }
    let in_band = rows.iter().filter(|r| { let t = r["total"].as_f64().unwrap_or(0.0); t >= R.weekly_sets[0] && t <= R.weekly_sets[1] }).count();
    let heads: Vec<Value> = val.findings.iter().filter(|f| f.severity == FindingSeverity::HeadsUp).map(|f| json!({"message": f.message, "rule": f.rule})).collect();
    Ok(json!({"rows": rows, "inBand": in_band, "headsUps": heads}))
}

// ───────────────────────── registration ─────────────────────────

pub fn register(store: &Arc<Store>, hub: &Arc<ViewHub>) {
    let st: &Store = store;
    macro_rules! view {
        ($name:expr, $f:expr) => {{
            let hub = hub.clone();
            st.register($name, Arc::new(move |s: &Store, a: &Value| with_view(s, &hub, |v: &ViewState, _env: &ViewEnv| $f(v, a))));
        }};
    }
    view!("program.preview", program_preview);
    view!("program.swapOptions", program_swap_options);
    view!("trainer.alternatives", trainer_alternatives);
    view!("routine.parse", routine_parse);
    view!("routine.meter", routine_meter);
    {
        let hub = hub.clone();
        st.register("program.build", Arc::new(move |s: &Store, a: &Value| program_build(s, &hub, a)));
    }
    {
        let hub = hub.clone();
        st.register(
            "trainer.applyProgression",
            Arc::new(move |s: &Store, a: &Value| {
                let rid = crate::store::dispatch::s(a, "routineId")?.to_string();
                let writes = with_view(s, &hub, |v, _| {
                    let r = v.src.routines().iter().find(|r| r.id == rid).ok_or_else(|| EngineError::not_found("routines", &rid))?;
                    Ok(trainer_routine(&v.src, r).1)
                })?;
                s.write("local", |tx| {
                    for (id, kg) in &writes {
                        tx.patch("routine_sets", id, row(&[("targetWeightKg", json!((kg * 1000.0).round() / 1000.0))]))?;
                    }
                    Ok(json!({"changed": writes.len()}))
                })
            }),
        );
    }
}
