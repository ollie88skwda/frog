//! Port of coach/evaluate.ts: the one entry point. Pure, no clock.
//! JSON shape deviations (JS Maps): see types.rs.
use super::bodyweight::bodyweight_summary;
use super::constants::*;
use super::ctx::{ExerciseCtx, Readiness};
use super::dormant::dormant_not_evaluated;
use super::e1rm::median;
use super::history::*;
use super::resolve::{resolve, rule_priority, ResolveOpts};
use super::rules::deload::{c14, c15};
use super::rules::drift::drift;
use super::rules::progression::{add_load, c1, stall};
use super::rules::readiness::{c10, c7, c9b, c9d};
use super::rules::volume::{c19, volume};
use super::time::local_day_index;
use super::types::*;
use crate::domain::anatomy::{role_at, MuscleRole};
use crate::jsmath;
use std::collections::HashSet;

/// Sessions up to `as_of`, oldest first. Borrows when the input is already in that order (the views' coach input is),
/// so the per-exercise passes do not deep-clone every session (was ~85 of 100 ms on 22k sets).
fn sorted_sessions(input: &CoachInput) -> std::borrow::Cow<'_, [CoachSession]> {
    let ok = input.sessions.iter().all(|s| s.started_at <= input.as_of) && input.sessions.windows(2).all(|w| w[0].started_at <= w[1].started_at);
    if ok {
        return std::borrow::Cow::Borrowed(&input.sessions);
    }
    let mut v: Vec<CoachSession> = input.sessions.iter().filter(|s| s.started_at <= input.as_of).cloned().collect();
    v.sort_by(|a, b| a.started_at.partial_cmp(&b.started_at).unwrap_or(std::cmp::Ordering::Equal));
    std::borrow::Cow::Owned(v)
}

fn readiness_of(input: &CoachInput, session: Option<&CoachSession>) -> Option<Readiness> {
    let session = session?;
    let mut earlier: Vec<&CoachSession> = input.sessions.iter().filter(|s| s.id != session.id && s.started_at < session.started_at).collect();
    earlier.sort_by(|a, b| a.started_at.partial_cmp(&b.started_at).unwrap_or(std::cmp::Ordering::Equal));
    let prev = earlier.last();
    let short = session.sleep_h.is_some_and(|h| h < SHORT_SLEEP_H);
    let high_stress = session.stress.is_some_and(|x| x >= HIGH_STRESS);
    Some(Readiness {
        session_id: session.id.clone(),
        sleep_h: session.sleep_h,
        stress: session.stress,
        short_sleep: short,
        high_stress,
        bad: short || high_stress,
        back_to_back_short: short && prev.and_then(|p| p.sleep_h).is_some_and(|h| h < SHORT_SLEEP_H),
    })
}

#[derive(Clone)]
pub struct ExerciseEval {
    pub suggestions: Vec<CoachSuggestion>,
    pub state: ExerciseCoachState,
    pub not_evaluated: Vec<NotEvaluated>,
    pub stalled: bool,
}

fn empty_state() -> ExerciseCoachState {
    ExerciseCoachState {
        comparable_sessions: 0.0,
        session_e1rms: vec![],
        baseline_median: None,
        stalled: None,
        stall_pending: false,
        drop_pct: None,
        pending_add_load: None,
        hold_active: false,
        deload_active: None,
        rir_skip_count: 0.0,
        rir_coverage: None,
        prescription: None,
    }
}

/// `ref_week_start` is TS `ref?.weekStart`.
pub fn evaluate_exercise(input: &CoachInput, exercise_id: &str, ref_week_start: Option<f64>) -> Option<ExerciseEval> {
    evaluate_exercise_in(input, &sorted_sessions(input), exercise_id, ref_week_start)
}

/// `evaluate_exercise` over already-sorted sessions (`sorted_sessions(input)`), so a full evaluation sorts once.
fn evaluate_exercise_in(input: &CoachInput, sessions: &[CoachSession], exercise_id: &str, ref_week_start: Option<f64>) -> Option<ExerciseEval> {
    let exercise = input.exercise(exercise_id)?;
    let tz = input.tz();
    let current: Option<&CoachSession> = input.current_session_id.as_ref().and_then(|id| input.sessions.iter().find(|s| s.id == *id));
    let ref_time = current.map_or(input.as_of, |c| c.started_at);
    let plan_slot: Option<&PlannedTarget> = input.plan.as_ref().and_then(|p| p.iter().find(|p| p.exercise_id == exercise_id)).map(|p| &p.planned);
    let hist_all = build_ex_history(exercise_id, sessions, plan_slot);
    let mut not_evaluated: Vec<NotEvaluated> = Vec::new();

    if hist_all.is_empty() {
        let mut st = empty_state();
        if let Some(ps) = plan_slot {
            st.prescription = Some(ExercisePrescription {
                load_kg: Some(ps.load_kg.unwrap_or(f64::NAN)).filter(|_| ps.load_kg.is_some()),
                reps: Some([ps.reps_min, ps.reps_max]),
                rir: Some([ps.rir_min, ps.rir_max]),
                sets: Some(ps.sets),
                rule_id: None,
                delta: PrescriptionDelta::Same,
            });
        }
        not_evaluated.push(NotEvaluated {
            rule_id: "all".into(),
            exercise_id: Some(exercise_id.into()),
            reason: NotEvaluatedReason::TooFewSessions,
            detail: "no sessions logged for this exercise yet".into(),
        });
        return Some(ExerciseEval { suggestions: vec![], state: st, not_evaluated, stalled: false });
    }

    let cur_id = current.map(|c| c.id.as_str());
    let before: Vec<&ExSession> = hist_all.iter().filter(|s| s.started_at < ref_time && Some(s.session_id.as_str()) != cur_id).collect();
    let prev: Option<ExSession> = before.last().map(|s| (*s).clone());
    let gap_days = prev.as_ref().map_or(0.0, |p| ((ref_time - p.started_at) / DAY_MS).floor());
    let restart = prev.as_ref().is_some_and(|p| ref_time - p.started_at >= BREAK_DAYS * DAY_MS);
    let hist: Vec<ExSession> = if restart { hist_all.iter().filter(|s| s.started_at >= ref_time).cloned().collect() } else { hist_all.clone() };
    // TS: hist[hist.length-1] ?? histAll[last]; histAll is non-empty here.
    let latest: ExSession = match hist.last().or_else(|| hist_all.last()) {
        Some(l) => l.clone(),
        None => return None,
    };

    let target: ExSession = hist.iter().rev().find(|s| !s.is_deload).cloned().unwrap_or_else(|| latest.clone());
    let planned: Option<PlannedTarget> = plan_slot.cloned().or_else(|| target.planned.clone());
    let coverage = rir_coverage(&hist_all);
    let low_rir = coverage.is_some_and(|c| c < MIN_RIR_COVERAGE);
    let key = planned_key(target.planned.as_ref());
    let win = if hist.is_empty() { vec![] } else { window_for(&hist, hist.len() - 1, key.as_deref(), true) };
    let prog_win = if hist.is_empty() { vec![] } else { window_for(&hist, hist.len() - 1, key.as_deref(), false) };
    let analysis = analyze(&stall_window(&win));
    let pending = pending_add_load(&prog_win, &hist);
    let readiness = readiness_of(input, current);

    let recent: Vec<f64> = win[win.len().saturating_sub(3)..].iter().map(|s| s.heaviest_kg).collect();
    let base_load_kg = if let Ok(m) = median(&recent) { m } else { prev.as_ref().map_or(latest.heaviest_kg, |p| p.heaviest_kg) };

    let last_deload = hist_all.iter().rev().find(|s| s.is_deload);
    let deload_active = last_deload.filter(|d| ref_time - d.started_at < 7.0 * DAY_MS).map(|d| DeloadActive { until: d.started_at + 7.0 * DAY_MS });

    let cur_ex_ids: Vec<&str> = current.map_or(vec![], |c| c.exercises.iter().map(|e| e.exercise_id.as_str()).collect());
    let ctx = ExerciseCtx {
        input,
        as_of: input.as_of,
        tz,
        exercise,
        inferred: win.iter().any(|s| s.inferred),
        hist,
        win,
        prog_win,
        analysis,
        latest,
        planned,
        readiness,
        current_session: current,
        prev,
        gap_days,
        rir_coverage: coverage,
        deload_active: deload_active.clone(),
        pending,
        base_load_kg,
        restart,
        week_start: ref_week_start.unwrap_or(COACH_WEEK_START),
        is_last_in_current: !cur_ex_ids.is_empty() && cur_ex_ids.last().copied() == Some(exercise_id),
    };

    let mut suggestions: Vec<CoachSuggestion> = Vec::new();
    let mut run = |o: super::ctx::RuleOutput, ne: &mut Vec<NotEvaluated>| {
        suggestions.extend(o.suggestions);
        ne.extend(o.not_evaluated);
    };

    run(c15(&ctx), &mut not_evaluated);
    run(c9d(&ctx), &mut not_evaluated);
    if low_rir {
        not_evaluated.push(NotEvaluated {
            rule_id: "C1/C2c/C4/C5/C7/C10/C14".into(),
            exercise_id: Some(exercise_id.into()),
            reason: NotEvaluatedReason::NoRir,
            detail: format!(
                "only {}% of recent sets have RIR; log RIR to unlock suggestions",
                super::ctx::num(jsmath::round(coverage.unwrap_or(f64::NAN) * 100.0))
            ),
        });
    } else if !restart || !ctx.hist.is_empty() {
        let reviewing = current.is_none() || Some(ctx.latest.session_id.as_str()) == cur_id;
        if reviewing {
            run(c1(&ctx), &mut not_evaluated);
            run(c9b(&ctx), &mut not_evaluated);
            if ctx.win.last().is_some_and(|w| w.session_id == ctx.latest.session_id) {
                run(c7(&ctx), &mut not_evaluated);
            }
        }
        if deload_active.is_none() {
            run(add_load(&ctx), &mut not_evaluated);
            run(stall(&ctx), &mut not_evaluated);
            run(drift(&ctx), &mut not_evaluated);
            run(c14(&ctx), &mut not_evaluated);
            run(c10(&ctx), &mut not_evaluated);
        }
    }

    let e1rms: Vec<SessionE1rmEntry> =
        ctx.win.iter().map(|s| SessionE1rmEntry { session_id: s.session_id.clone(), e1rm: s.e1rm.unwrap_or(f64::NAN), flagged: s.flagged, carbs_g: s.carbs_g }).collect();
    suggestions.extend(c19((exercise_id, exercise.name.as_str()), &e1rms, Some(&ctx)));

    let skip_from = hist_all.len().saturating_sub(BASELINE_SESSIONS);
    let state = ExerciseCoachState {
        comparable_sessions: ctx.win.len() as f64,
        session_e1rms: e1rms,
        baseline_median: ctx.analysis.baseline_median,
        stalled: if ctx.analysis.stall.evaluable { Some(ctx.analysis.stall.stalled) } else { None },
        stall_pending: ctx.analysis.stall.pending,
        drop_pct: ctx.analysis.drop_pct,
        pending_add_load: ctx.pending.as_ref().map(|p| PendingAddLoadState { load_kg: Some(p.at_kg), from_session_id: p.from_session_id.clone() }),
        hold_active: ctx.readiness.as_ref().is_some_and(|r| r.short_sleep),
        deload_active,
        rir_skip_count: hist_all[skip_from..].iter().fold(0.0, |a, s| a + s.skipped_no_rir),
        rir_coverage: coverage,
        prescription: None,
    };
    let stalled = ctx.analysis.stall.stalled;
    Some(ExerciseEval { suggestions, state, not_evaluated, stalled })
}

fn prescription_for(planned: Option<&PlannedTarget>, base_load_kg: Option<f64>, mine: &[CoachSuggestion]) -> ExercisePrescription {
    let mut p = ExercisePrescription {
        load_kg: base_load_kg.or(planned.and_then(|p| p.load_kg)),
        reps: planned.map(|p| [p.reps_min, p.reps_max]),
        rir: planned.map(|p| [p.rir_min, p.rir_max]),
        sets: planned.map(|p| p.sets),
        rule_id: None,
        delta: PrescriptionDelta::Same,
    };
    let mut plan: Vec<&CoachSuggestion> = mine
        .iter()
        .filter(|s| !s.action.is_text_only() && !(s.surfaces.len() == 1 && s.surfaces[0] == CoachSurface::Weekly))
        .filter(|s| s.surfaces.contains(&CoachSurface::Prescription))
        .collect();
    plan.sort_by(|a, b| rule_priority(a.rule_id).partial_cmp(&rule_priority(b.rule_id)).unwrap_or(std::cmp::Ordering::Equal));
    for s in plan {
        match &s.action {
            CoachAction::Deload { sets_per_exercise, load_kg, rir, .. } => {
                // Object.values(...)[0]: first value in key order (JS: integer-like keys first; ids are non-numeric here).
                p.load_kg = load_kg.values().next().copied().or(p.load_kg);
                p.sets = sets_per_exercise.values().next().copied().or(p.sets);
                p.rir = Some(*rir);
                p.delta = PrescriptionDelta::Deload;
                p.rule_id = Some(s.rule_id);
            }
            CoachAction::RestartLoad { load_kg, .. } => {
                p.load_kg = Some(*load_kg);
                p.delta = PrescriptionDelta::Restart;
                p.rule_id = Some(s.rule_id);
            }
            CoachAction::HoldLoad { load_kg, .. } => {
                p.load_kg = Some(*load_kg);
                p.delta = PrescriptionDelta::Hold;
                p.rule_id = Some(s.rule_id);
            }
            CoachAction::SetLoad { load_kg, reps, rir, .. } => {
                p.load_kg = Some(*load_kg);
                if let Some(r) = reps {
                    p.reps = Some(*r);
                }
                if let Some(r) = rir {
                    p.rir = Some(*r);
                }
                p.delta = PrescriptionDelta::Up;
                p.rule_id = Some(s.rule_id);
            }
            CoachAction::ChangeRepRange { reps, .. } => {
                p.reps = Some(*reps);
                p.delta = PrescriptionDelta::Range;
                p.rule_id = Some(s.rule_id);
            }
            CoachAction::SetTargetRir { rir, .. } => {
                p.rir = Some(*rir);
                p.rule_id = Some(s.rule_id);
            }
            CoachAction::AddSet { .. } => {
                p.sets = Some(p.sets.unwrap_or(0.0) + 1.0);
                p.rule_id = Some(s.rule_id);
            }
            _ => {}
        }
    }
    p
}

fn base_load_for(sessions: &[CoachSession], exercise_id: &str) -> Option<f64> {
    let h: Vec<ExSession> = build_ex_history(exercise_id, sessions, None).into_iter().filter(|s| !s.is_deload).collect();
    let ok: Vec<&ExSession> = h.iter().filter(|s| s.effort_ok != Some(false)).collect();
    let src: Vec<&ExSession> = if !ok.is_empty() { ok } else { h.iter().collect() };
    let last3: Vec<f64> = src[src.len().saturating_sub(3)..].iter().map(|s| s.heaviest_kg).collect();
    median(&last3).ok()
}

fn is_primary_for(ex: &CoachExercise, muscle: &str) -> bool {
    ex.muscle_targets.iter().enumerate().any(|(i, t)| t.muscle == muscle && role_at(&ex.muscle_targets, i) == Some(MuscleRole::Primary))
}

/// Hook for callers that keep per-exercise results between evaluations (the views do, invalidated per touched
/// exercise). `compute` is the pure evaluation; an implementation may return a cached value instead of calling it.
pub trait ExerciseMemo {
    fn exercise(&mut self, id: &str, compute: &dyn Fn() -> Option<ExerciseEval>) -> Option<ExerciseEval>;
    fn base_load(&mut self, id: &str, compute: &dyn Fn() -> Option<f64>) -> Option<f64>;
}
struct NoMemo;
impl ExerciseMemo for NoMemo {
    fn exercise(&mut self, _: &str, compute: &dyn Fn() -> Option<ExerciseEval>) -> Option<ExerciseEval> {
        compute()
    }
    fn base_load(&mut self, _: &str, compute: &dyn Fn() -> Option<f64>) -> Option<f64> {
        compute()
    }
}

pub fn evaluate_coach(input: &CoachInput) -> CoachResult {
    evaluate_coach_with(input, &mut NoMemo)
}

/// `evaluate_coach` with per-exercise results supplied through `memo` (same output as `evaluate_coach`).
pub fn evaluate_coach_with(input: &CoachInput, memo: &mut dyn ExerciseMemo) -> CoachResult {
    let bw = bodyweight_summary(input.bodyweight.as_deref(), local_day_index(input.as_of, &input.tz()));
    if input.prefs.as_ref().and_then(|p| p.enabled) == Some(false) {
        return CoachResult { suggestions: vec![], suppressed: vec![], banner: None, per_exercise: vec![], not_evaluated: vec![], bodyweight: bw };
    }

    // Set insertion order: session exercises then plan.
    let mut ids: Vec<String> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();
    let mut add = |id: &str| {
        if seen.insert(id.to_string()) {
            ids.push(id.to_string());
        }
    };
    for s in &input.sessions {
        for e in &s.exercises {
            add(&e.exercise_id);
        }
    }
    for p in input.plan.iter().flatten() {
        add(&p.exercise_id);
    }

    let sorted_all = sorted_sessions(input);
    let mut all: Vec<CoachSuggestion> = Vec::new();
    let mut per_exercise: Vec<(String, ExerciseCoachState)> = Vec::new();
    let mut not_evaluated: Vec<NotEvaluated> = Vec::new();
    let mut stalled: std::collections::HashMap<String, bool> = std::collections::HashMap::new();
    for id in &ids {
        if let Some(r) = memo.exercise(id, &|| evaluate_exercise_in(input, &sorted_all, id, None)) {
            all.extend(r.suggestions);
            per_exercise.push((id.clone(), r.state));
            not_evaluated.extend(r.not_evaluated);
            stalled.insert(id.clone(), r.stalled);
        }
    }

    let tz = input.tz();
    let last_two_weeks_rir_ok = |muscle: &str| -> bool {
        let since = input.as_of - 14.0 * DAY_MS;
        let mut judged = 0;
        for s in &input.sessions {
            if s.started_at < since {
                continue;
            }
            for b in &s.exercises {
                let ex = match input.exercise(&b.exercise_id) {
                    Some(e) if is_primary_for(e, muscle) => e,
                    _ => continue,
                };
                let _ = ex;
                let one = [s.clone()];
                let hist = build_ex_history(&b.exercise_id, &one, None);
                let sets = hist.first().map(|h| h.sets.clone()).unwrap_or_default();
                for w in &sets {
                    let planned = match (&w.rir, &b.planned) {
                        (Some(_), Some(p)) => p,
                        _ => return false,
                    };
                    let rir = match &w.rir {
                        Some(r) => r,
                        None => return false,
                    };
                    if rir.min < 2.0 || w.reps < planned.reps_min {
                        return false;
                    }
                    judged += 1;
                }
            }
        }
        judged > 0
    };
    let stalled_fn = |id: &str| stalled.get(id).copied().unwrap_or(false);
    let vol = volume(input, input.as_of, &tz, &stalled_fn, &last_two_weeks_rir_ok);
    all.extend(vol.suggestions);

    let readiness_session = input.current_session_id.as_ref().and_then(|id| input.sessions.iter().find(|s| s.id == *id));
    let bad = readiness_session.is_some_and(|s| s.sleep_h.unwrap_or(SHORT_SLEEP_H) < SHORT_SLEEP_H || s.stress.unwrap_or(0.0) >= HIGH_STRESS);
    let empty_d: Vec<DismissRecord> = vec![];
    let empty_r: Vec<CoachRuleId> = vec![];
    let bad_set: HashSet<String> = if bad { ids.iter().cloned().collect() } else { HashSet::new() };
    let resolved = resolve(
        all,
        &ResolveOpts {
            exercises: &input.exercises,
            dismissed: input.prefs.as_ref().and_then(|p| p.dismissed.as_deref()).unwrap_or(&empty_d),
            rules_off: input.prefs.as_ref().and_then(|p| p.rules_off.as_deref()).unwrap_or(&empty_r),
            as_of: input.as_of,
            bad_day_exercises: &bad_set,
        },
    );

    // last planned target per exercise (and last non-deload one), one pass instead of a scan per exercise
    let mut last_any: std::collections::HashMap<&str, &PlannedTarget> = std::collections::HashMap::new();
    let mut last_non_deload: std::collections::HashMap<&str, &PlannedTarget> = std::collections::HashMap::new();
    for e in sorted_all.iter().flat_map(|s| s.exercises.iter()) {
        if let Some(p) = e.planned.as_ref() {
            last_any.insert(e.exercise_id.as_str(), p);
            if p.is_deload != Some(true) {
                last_non_deload.insert(e.exercise_id.as_str(), p);
            }
        }
    }
    for (id, st) in per_exercise.iter_mut() {
        let mine: Vec<CoachSuggestion> = resolved.suggestions.iter().filter(|s| s.exercise_id.as_deref() == Some(id.as_str())).cloned().collect();
        let plan_slot: Option<&PlannedTarget> = input.plan.as_ref().and_then(|p| p.iter().find(|p| p.exercise_id == *id)).map(|p| &p.planned);
        let deload_on = st.deload_active.is_some();
        let last_planned: Option<&PlannedTarget> = if deload_on { last_any.get(id.as_str()).copied() } else { last_non_deload.get(id.as_str()).copied() };
        let load = memo.base_load(id, &|| base_load_for(&sorted_all, id));
        let chosen = if deload_on { last_planned.or(plan_slot) } else { plan_slot.or(last_planned) };
        st.prescription = Some(prescription_for(chosen, load, &mine));
    }

    let banner_rank = |s: &CoachSuggestion| -> i32 {
        if s.action.is_deload() {
            3
        } else if s.rule_id == CoachRuleId::C15 {
            2
        } else if s.rule_id == CoachRuleId::C9d {
            1
        } else {
            0
        }
    };
    let mut cands: Vec<&CoachSuggestion> = resolved.suggestions.iter().filter(|s| banner_rank(s) > 0).collect();
    cands.sort_by(|a, b| banner_rank(b).cmp(&banner_rank(a)));
    let banner = cands.first().map(|s| (*s).clone());

    let empty_f = FeatureMap::new();
    not_evaluated.extend(dormant_not_evaluated(input.prefs.as_ref().and_then(|p| p.features.as_ref()).unwrap_or(&empty_f)));

    CoachResult { suggestions: resolved.suggestions, suppressed: resolved.suppressed, banner, per_exercise, not_evaluated, bodyweight: bw }
}
