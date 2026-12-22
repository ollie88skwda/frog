//! WP4 `today.get`. Parity oracles (TS): `home-hero.tsx` + `coach-queries.ts` (routinePrescription, formatReps,
//! formatRir, estimateMinutes, restartGapDays), `lastPerformedByRoutine`/`suggestRoutineId`, `computeStreak`,
//! `sevenDayMuscleSets`, `evaluateCoach` (cards).
//!
//! Choices: the suggestion is always computed (the screen shows Resume instead when `activeSession` is set). Prescription rows start
//! from the routine-authored targets (the web stub) and are overridden by the coach's per-exercise prescription
//! when the coach is on and has one. `coachCards` = coach banner + suggestions on the prescription/weekly surfaces.
//! `reason` is "next in your program" when the routine sits in the active program's folder, else "least recently done".
use super::common::*;
use super::history::{HistoryIndex, Idx};
use super::source::*;
use super::types::*;
use frog_domain::coach::types as ct;
use frog_domain::domain::anatomy::muscle_label;
use frog_domain::domain::plan::{last_performed_by_routine, suggest_routine_id, PlanHistoryEntry, PlanRoutine};
use frog_domain::domain::streak::{compute_streak, local_date_key};
use frog_domain::stats::aggregate::{seven_day_muscle_sets, StatsOptions};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};

const SLEEP: &str = "00000000-0000-4000-8000-0000000000a1";
const STRESS: &str = "00000000-0000-4000-8000-0000000000a5";
const CARBS: &str = "00000000-0000-4000-8000-0000000000a3";
const CAFFEINE: &str = "00000000-0000-4000-8000-0000000000a4";
const RESTART_GAP_DAYS: i64 = 14;

/// Caches the coach evaluation (the expensive part) per (data version, tz, minute).
#[derive(Default)]
pub struct TodayCache {
    coach: Mutex<Option<((u64, i64, i64), Arc<ct::CoachResult>)>>,
}
impl TodayCache {
    pub fn new() -> Self {
        Self::default()
    }
}

fn num(m: &Option<serde_json::Map<String, serde_json::Value>>, k: &str) -> Option<f64> {
    m.as_ref().and_then(|m| m.get(k)).and_then(|v| v.as_f64())
}

fn is_compound(e: &Exercise) -> bool {
    match e.mechanic.as_deref() {
        Some(m) if !m.is_empty() => m == "compound",
        _ => e.muscle_targets.as_ref().map_or(0, |v| v.len()) >= 2,
    }
}

fn planned_of(b: &SessionExercise) -> Option<ct::PlannedTarget> {
    let (rmin, rirmin, sets) = (b.planned_reps_min?, b.planned_rir_min?, b.planned_sets?);
    Some(ct::PlannedTarget {
        reps_min: rmin,
        reps_max: b.planned_reps_max.unwrap_or(rmin),
        rir_min: rirmin,
        rir_max: b.planned_rir_max.unwrap_or(rirmin),
        sets,
        load_kg: b.planned_load_kg,
        per_set_rir: None,
        is_deload: b.planned_is_deload,
        first_set_max: b.planned_first_set_max,
        prescription_rule_id: b.prescription_rule_id.clone(),
    })
}

/// Builds the coach input the way the app glue must: all sessions (finished + active), library exercises, plan slots
/// of the routine on offer, prefs (dismissed events, rules off, enabled, tz id), bodyweight entries.
/// One session's coach input for `today` (blocks, planned targets, sets, readiness values).
pub fn coach_session(src: &dyn ViewSource, s: &Session) -> ct::CoachSession {
    ct::CoachSession {
        id: s.id.clone(), started_at: s.started_at as f64, ended_at: s.ended_at.map(|e| e as f64),
        sleep_h: num(&s.condition_values, SLEEP), stress: num(&s.condition_values, STRESS),
        carbs_g: num(&s.condition_values, CARBS), caffeine_mg: num(&s.condition_values, CAFFEINE),
        exercises: src
            .blocks_of_session(&s.id)
            .into_iter()
            .map(|b| ct::SessionExercise {
                exercise_id: b.exercise_id.clone(),
                planned: planned_of(b),
                sets: src
                    .sets_of_block(&b.id)
                    .into_iter()
                    .map(|x| ct::CoachSet {
                        set_no: x.set_no as f64,
                        side: match x.side.as_deref() { Some("left") => Some(ct::Side::Left), Some("right") => Some(ct::Side::Right), _ => None },
                        set_type: x.set_type.clone(), weight_kg: x.weight_kg, reps: x.reps,
                        rir_min: x.rir_min.or(x.rir), rir_max: x.rir_max.or(x.rir), completed: x.completed,
                    })
                    .collect(),
            })
            .collect(),
    }
}

pub fn coach_input(src: &dyn ViewSource, env: &ViewEnv, plan_routine: Option<&str>) -> ct::CoachInput {
    let mut sessions: Vec<ct::CoachSession> = src.sessions().iter().map(|s| coach_session(src, s)).collect();
    sessions.sort_by(|a, b| a.started_at.partial_cmp(&b.started_at).unwrap_or(std::cmp::Ordering::Equal).then_with(|| a.id.cmp(&b.id)));
    coach_input_with(src, env, plan_routine, sessions)
}

/// `coach_input` over already-built sessions (chronological).
pub fn coach_input_with(src: &dyn ViewSource, env: &ViewEnv, plan_routine: Option<&str>, sessions: Vec<ct::CoachSession>) -> ct::CoachInput {
    let exercises = src
        .exercises()
        .iter()
        .map(|e| ct::CoachExercise {
            id: e.id.clone(), name: e.name.clone(), equipment: e.equipment.clone(), is_compound: is_compound(e),
            muscle_targets: domain_targets(e).unwrap_or_default(), step_kg: None,
        })
        .collect();
    let plan = plan_routine.map(|rid| {
        src.routine_exercises_of(rid)
            .into_iter()
            .filter_map(|re| {
                let sets: Vec<&RoutineSet> = src.routine_sets_of(&re.id).into_iter().filter(|s| s.set_type != "warmup").collect();
                let first = sets.first()?;
                let reps_min = first.target_reps?;
                let rir_min = first.target_rir_min.or(first.target_rir_max)?;
                Some(ct::CoachPlanSlot {
                    exercise_id: re.exercise_id.clone(),
                    planned: ct::PlannedTarget {
                        reps_min, reps_max: first.target_reps_max.unwrap_or(reps_min), rir_min, rir_max: first.target_rir_max.unwrap_or(rir_min),
                        sets: sets.len() as f64, load_kg: first.target_weight_kg, per_set_rir: None, is_deload: None, first_set_max: None, prescription_rule_id: None,
                    },
                    day_key: Some(rid.to_string()),
                })
            })
            .collect::<Vec<_>>()
    });
    let rule_of = |s: &str| serde_json::from_value::<ct::CoachRuleId>(serde_json::Value::String(s.into())).ok();
    let dismissed: Vec<ct::DismissRecord> = src
        .coach_events()
        .iter()
        .filter(|e| e.state == "dismissed")
        .filter_map(|e| {
            let scope = match e.scope.as_deref() { Some("exercise_4w") => ct::DismissScope::Exercise4w, Some("rule") => ct::DismissScope::Rule, _ => ct::DismissScope::Once };
            Some(ct::DismissRecord { suggestion_id: Some(e.suggestion_id.clone()), rule_id: rule_of(&e.rule_id)?, exercise_id: e.exercise_id.clone(), scope, at: e.created_at as f64 })
        })
        .collect();
    let p = src.user_prefs();
    let tz_id = match env.tz { frog_domain::tz::Tz::Iana(z) => Some(z.name().to_string()), _ => None };
    let tz_off = match env.tz { frog_domain::tz::Tz::Fixed(m) => Some(m as f64), _ => None };
    ct::CoachInput {
        as_of: env.now as f64,
        sessions,
        current_session_id: src.sessions().iter().filter(|s| s.ended_at.is_none()).max_by_key(|s| s.started_at).map(|s| s.id.clone()),
        exercises,
        plan,
        prefs: Some(ct::CoachPrefs {
            dismissed: Some(dismissed),
            rules_off: Some(p.and_then(|p| p.coach_rules_off.clone()).unwrap_or_default().iter().filter_map(|r| rule_of(r)).collect()),
            features: None, tz_offset_min: tz_off, tz_id,
            enabled: Some(p.and_then(|p| p.coach_enabled).unwrap_or(true)),
        }),
        bodyweight: Some(src.measurements().iter().filter_map(|m| m.bodyweight_kg.map(|kg| ct::BodyweightEntry { measured_on: m.measured_on.clone(), kg })).collect()),
    }
}

fn fmt_reps(min: Option<f64>, max: Option<f64>) -> Option<String> {
    let lo = min?;
    let n = |x: f64| frog_domain::jsmath::num_to_string(x);
    Some(match max { Some(hi) if hi != lo => format!("{}-{}", n(lo), n(hi)), _ => n(lo) })
}
fn fmt_rir(min: Option<f64>, max: Option<f64>) -> Option<String> {
    let lo = min.or(max)?;
    let hi = max.or(min)?;
    let n = |x: f64| frog_domain::jsmath::num_to_string(x);
    Some(if lo == hi { format!("@{}", n(lo)) } else { format!("@{}-{}", n(lo), n(hi)) })
}

pub fn get(src: &dyn ViewSource, hist: &HistoryIndex, cache: &TodayCache, env: &ViewEnv) -> VResult<TodayView> {
    let ix: Arc<Idx> = hist.get(src);
    let sessions = src.sessions();
    let u = units(src);

    // active session: newest unfinished (sessions:active, by_owner_ended desc)
    let active = sessions.iter().filter(|s| s.ended_at.is_none()).max_by_key(|s| (s.created_at, s.started_at));
    let active_session = active.map(|s| {
        let blocks = src.blocks_of_session(&s.id);
        let set_count = blocks.iter().map(|b| src.sets_of_block(&b.id).len() as i64).sum();
        ActiveSessionLite { id: s.id.clone(), title: s.title.clone(), started_at: s.started_at, routine_id: s.routine_id.clone(), set_count, block_count: blocks.len() as i64 }
    });

    // routines (position, createdAt)
    let mut rts: Vec<&Routine> = src.routines().iter().collect();
    rts.sort_by(|a, b| a.position.cmp(&b.position).then(a.created_at.cmp(&b.created_at)));
    let lp = last_performed_by_routine(&sessions.iter().map(|s| PlanHistoryEntry { routine_id: s.routine_id.clone(), ended_at: s.ended_at.map(|e| e as f64) }).collect::<Vec<_>>());
    let routines: Vec<TodayRoutine> = rts.iter().map(|r| TodayRoutine {
        id: r.id.clone(), name: r.name.clone(), folder_id: r.folder_id.clone(),
        last_performed_at: lp.get(&r.id).map(|v| *v as i64),
        exercise_count: src.routine_exercises_of(&r.id).len() as i64,
    }).collect();

    // active program folder (newest active first)
    let mut progs: Vec<&Program> = src.programs().iter().filter(|p| p.deleted_at.is_none() && p.active).collect();
    progs.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    let folder = progs.first().and_then(|p| p.folder_id.clone());
    let plan_routines: Vec<PlanRoutine> = rts.iter().map(|r| PlanRoutine { id: r.id.clone(), folder_id: r.folder_id.clone() }).collect();
    let suggested = suggest_routine_id(&plan_routines, &lp, folder.as_deref());

    // coach (cached) for the suggested routine
    let tzkey = match env.tz { frog_domain::tz::Tz::Fixed(m) => m, frog_domain::tz::Tz::Iana(z) => z.name().len() as i64 + 100_000 };
    let key = (src.version(), tzkey ^ suggested.as_deref().map_or(0, |s| s.len() as i64) << 20, env.now / 60_000);
    let coach: Arc<ct::CoachResult> = {
        let mut g = match cache.coach.lock() { Ok(g) => g, Err(p) => p.into_inner() };
        match g.as_ref() {
            Some((k, r)) if *k == key => r.clone(),
            _ => {
                let r = Arc::new(hist.coach(src, env, suggested.as_deref()));
                *g = Some((key, r.clone()));
                r
            }
        }
    };
    let coach_on = src.user_prefs().and_then(|p| p.coach_enabled).unwrap_or(true);

    let suggestion = {
        suggested.as_ref().and_then(|rid| rts.iter().find(|r| &r.id == rid)).map(|r| {
            let mut rows = Vec::new();
            let mut sec = 0.0;
            for re in src.routine_exercises_of(&r.id) {
                let working: Vec<&RoutineSet> = src.routine_sets_of(&re.id).into_iter().filter(|s| s.set_type != "warmup").collect();
                sec += working.len() as f64 * (re.rest_sec.unwrap_or(90.0) + 45.0);
                let first = working.first();
                let mut row = PrescriptionRow {
                    exercise_id: re.exercise_id.clone(),
                    exercise_name: src.exercise_any(&re.exercise_id).map(|e| e.name.clone()).unwrap_or_default(),
                    sets: Some(working.len() as f64),
                    reps: fmt_reps(first.and_then(|f| f.target_reps), first.and_then(|f| f.target_reps_max)),
                    rir: fmt_rir(first.and_then(|f| f.target_rir_min), first.and_then(|f| f.target_rir_max)),
                    load_kg: first.and_then(|f| f.target_weight_kg), rule_id: None, is_deload: false,
                };
                if coach_on {
                    if let Some(p) = coach.per_exercise.iter().find(|(id, _)| *id == re.exercise_id).and_then(|(_, s)| s.prescription.as_ref()) {
                        if p.load_kg.is_some() { row.load_kg = p.load_kg; }
                        if let Some(rp) = p.reps { row.reps = fmt_reps(Some(rp[0]), Some(rp[1])); }
                        if let Some(rr) = p.rir { row.rir = fmt_rir(Some(rr[0]), Some(rr[1])); }
                        if p.sets.is_some() { row.sets = p.sets; }
                        row.rule_id = p.rule_id.and_then(|r| serde_json::to_value(r).ok()).and_then(|v| v.as_str().map(String::from));
                        row.is_deload = p.delta == ct::PrescriptionDelta::Deload;
                    }
                }
                rows.push(row);
            }
            let est = ((frog_domain::jsmath::round(sec / 60.0 / 5.0)) * 5.0).max(5.0) as i64;
            let last_ended = sessions.iter().filter_map(|s| s.ended_at).max();
            let gap = last_ended.map(|e| (env.now - e).div_euclid(DAY)).filter(|d| *d >= RESTART_GAP_DAYS);
            let reason = if folder.is_some() && r.folder_id == folder { "next in your program" } else { "least recently done" };
            Suggestion { routine_id: r.id.clone(), routine_name: r.name.clone(), reason: reason.into(), rows, est_minutes: est, restart_gap_days: gap }
        })
    };

    let coach_cards: Vec<CoachCard> = if coach_on {
        let surf = |s: &ct::CoachSuggestion| s.surfaces.iter().any(|x| matches!(x, ct::CoachSurface::Prescription | ct::CoachSurface::Weekly));
        let mut v: Vec<&ct::CoachSuggestion> = Vec::new();
        if let Some(b) = coach.banner.as_ref() { v.push(b); }
        for s in coach.suggestions.iter().filter(|s| surf(s)) { if !v.iter().any(|x| x.id == s.id) { v.push(s); } }
        // an answered suggestion stays gone (dismissals are already filtered by the coach itself)
        let applied = |id: &str| src.coach_events().iter().filter(|e| e.suggestion_id == id && matches!(e.state.as_str(), "applied" | "undone")).max_by_key(|e| e.created_at).is_some_and(|e| e.state == "applied");
        v.into_iter().filter(|s| !applied(&s.id)).map(|s| CoachCard {
            id: s.id.clone(), rule_id: serde_json::to_value(s.rule_id).ok().and_then(|v| v.as_str().map(String::from)).unwrap_or_default(),
            title: s.message.clone(), body: s.why.first().map(|w| w.text.clone()).unwrap_or_default(),
            exercise_id: s.exercise_id.clone(), evidence: Some(s.tier_note.clone()),
            load_kg: match &s.action {
                ct::CoachAction::SetLoad { load_kg, .. } | ct::CoachAction::HoldLoad { load_kg, .. } | ct::CoachAction::RestartLoad { load_kg, .. } => Some(*load_kg),
                _ => None,
            },
        }).collect()
    } else { vec![] };

    // week muscles
    let mm = muscle_map(src);
    let sd = seven_day_muscle_sets(&ix.history, &mm, StatsOptions { now: env.now, include_warmups: include_warmups(src), first_weekday: env.first_weekday });
    let mut wm: Vec<(String, f64)> = sd.into_iter().filter(|(_, n)| *n > 0.0).collect();
    wm.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));
    let week_muscles = wm.into_iter().take(6).map(|(m, n)| WeekMuscle { label: muscle_label(&m), muscle: m, sets: n }).collect();

    let last_session = ix.history.iter().rev().filter_map(|h| src.session(&h.session_id)).find(|s| s.ended_at.is_some()).map(|s| LastSessionLite { id: s.id.clone(), title: s.title.clone(), started_at: s.started_at });
    let starts: Vec<i64> = sessions.iter().map(|s| s.started_at).collect();
    let streak = compute_streak(&starts, env.first_weekday, env.now, &env.tz);

    Ok(TodayView {
        date: local_date_key(env.now, &env.tz), now: env.now, units: u, active_session, suggestion, routines,
        readiness: condition_defs(src, true), coach_cards, week_muscles, last_session, streak_weeks: streak.weeks, session_count: sessions.len() as i64,
    })
}

#[allow(dead_code)]
fn _unused(_: HashMap<u8, u8>) {}
