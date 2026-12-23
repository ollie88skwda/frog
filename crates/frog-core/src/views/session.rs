//! WP4 session view models: `get`, `spotlight`, `summary`, `active`.
//!
//! Semantics (TS oracles in comments):
//! - ghost = `lastSetsForExercise`: latest prior block (by createdAt, excluding the asked block) of the
//!   exercise, optionally limited to sessions of the same routine when prefs.previousValuesScope == "routine";
//!   rows sorted by (setNo, side), grouped by `groupSetsBySetNo`, rir = rirMin ?? rir ?? rirMax.
//! - plan = prescription.ts planFromSnapshot, else planFromSeed (routine sets).
//! - prefill: next set number = physical sets logged; values come from the last logged set (source
//!   "last-set"), else ghost[min(done, len-1)] ("ghost"), else the plan ("plan"), else "none".
//!   `of` = log-nav plannedSetCount(seed count, or plannedSets when no seeds), `done` = physical sets logged.
//! - nudge = prescription.ts driftNudge over working sets, rir = rirMin ?? rir ?? rirMax.
//! - PrBaseline = compute_records over prior sessions (started before this one) of the exercise.
//! - resumeBlockIndex = entry.ts resumeBlockIndex with no saved block (device-local state is a client concern).
use super::common::*;
use super::source::*;
use super::types::*;
use frog_domain::domain::e1rm::{e1rm_of_set, round_e1rm_display, session_e1rm, RirInput};
use frog_domain::domain::streak::local_date_key;
use frog_domain::tz::Tz;
use frog_domain::domain::units::format_weight;
use frog_domain::domain::volume::{count_sets, session_volume_kg, CountableSet, VolumeBlock, VolumeOptions, VolumeSet};
use frog_domain::records::records::{compute_records, RecordsOptions};
use frog_domain::records::types::{PrType, RecordsBlockInput, RecordsSessionInput};
use std::collections::HashSet;

fn verr(op: &'static str, m: impl Into<String>) -> ViewError {
    ViewError { code: "INTERNAL", op, message: m.into() }
}

// ── plan (prescription.ts) ─────────────────────────────────────────────────
#[derive(Debug, Clone, PartialEq)]
pub struct PlanTarget {
    pub reps_min: Option<f64>,
    pub reps_max: Option<f64>,
    pub rir_min: Option<f64>,
    pub rir_max: Option<f64>,
    pub sets: Option<f64>,
    pub load_kg: Option<f64>,
    pub first_set_max: Option<bool>,
    pub is_deload: bool,
    pub rule_id: Option<String>,
    pub source: &'static str,
}

pub fn plan_from_snapshot(se: &SessionExercise) -> Option<PlanTarget> {
    if se.planned_reps_min.is_none() && se.planned_reps_max.is_none() && se.planned_rir_min.is_none() && se.planned_rir_max.is_none() && se.planned_load_kg.is_none() && se.planned_sets.is_none() {
        return None;
    }
    Some(PlanTarget {
        reps_min: se.planned_reps_min,
        reps_max: se.planned_reps_max.or(se.planned_reps_min),
        rir_min: se.planned_rir_min,
        rir_max: se.planned_rir_max.or(se.planned_rir_min),
        sets: se.planned_sets,
        load_kg: se.planned_load_kg,
        first_set_max: se.planned_first_set_max,
        is_deload: se.planned_is_deload == Some(true),
        rule_id: se.prescription_rule_id.clone(),
        source: "snapshot",
    })
}

pub fn plan_from_seed(seeds: &[&RoutineSet]) -> Option<PlanTarget> {
    let working: Vec<&&RoutineSet> = seeds.iter().filter(|s| s.set_type != "warmup").collect();
    let first = working.first()?;
    if first.target_reps.is_none() && first.target_weight_kg.is_none() && first.target_rir_min.is_none() && first.target_rir_max.is_none() {
        return None;
    }
    Some(PlanTarget {
        reps_min: first.target_reps,
        reps_max: first.target_reps_max.or(first.target_reps),
        rir_min: first.target_rir_min.or(first.target_rir_max),
        rir_max: first.target_rir_max.or(first.target_rir_min),
        sets: Some(working.len() as f64),
        load_kg: first.target_weight_kg,
        first_set_max: None,
        is_deload: false,
        rule_id: None,
        source: "seed",
    })
}

pub fn format_range(min: Option<f64>, max: Option<f64>) -> Option<String> {
    if min.is_none() && max.is_none() {
        return None;
    }
    let lo = min.or(max)?;
    let hi = max.or(min)?;
    let n = frog_domain::jsmath::num_to_string;
    Some(if lo == hi { n(lo) } else { format!("{}-{}", n(lo), n(hi)) })
}

/// prescription.ts driftNudge. `working` = (rir, plannedRirMin, plannedRirMax) per working set, oldest first.
pub fn drift_nudge(working: &[(Option<f64>, Option<f64>, Option<f64>)]) -> Option<String> {
    if working.len() < 2 {
        return None;
    }
    let last = &working[working.len() - 2..];
    for (rir, pmin, pmax) in last {
        let plan_max = pmax.or(*pmin);
        match (rir, plan_max) {
            (Some(r), Some(pm)) if *r >= pm + 2.0 => {}
            _ => return None,
        }
    }
    let m = last[0].0?.min(last[1].0?);
    let n = frog_domain::jsmath::num_to_string;
    let (pmin, pmax) = (last[1].1, last[1].2);
    // planned is non-null here (planMax was non-null); formatRange(null,null) cannot occur.
    Some(format!("last two sets ~{} left, plan is {}", n(m), format_range(pmin, pmax).unwrap_or_default()))
}

/// log-nav.ts offeredSets / hasOpenSet / setCounter label.
pub fn planned_set_count(seed_count: usize) -> usize {
    seed_count.max(1)
}

/// entry.ts resumeBlockIndex (saved block unsupported): (committed, planned) per block.
pub fn resume_block_index(blocks: &[(usize, usize)]) -> i64 {
    if blocks.is_empty() {
        return -1;
    }
    let mut last: i64 = -1;
    for (i, b) in blocks.iter().enumerate() {
        if b.0 > 0 {
            last = i as i64;
        }
    }
    if last < 0 {
        return 0;
    }
    let b = blocks[last as usize];
    if b.0 < b.1 {
        return last;
    }
    (last + 1).min(blocks.len() as i64 - 1)
}

// ── ghost (convex lastSets + repo grouping) ────────────────────────────────
fn rir_of(s: &SetLog) -> Option<f64> {
    s.rir_min.or(s.rir).or(s.rir_max)
}
fn ghost_of(s: &SetLog) -> GhostSet {
    GhostSet { weight_kg: s.weight_kg, reps: s.reps, duration_sec: s.duration_sec, distance_m: s.distance_m, rir: rir_of(s), other_side: None }
}
/// Groups sorted rows like groupSetsBySetNo (null side -> own group; sided rows share setNo).
fn group_sets<'a>(sets: &[&'a SetLog]) -> Vec<Vec<&'a SetLog>> {
    let mut groups: Vec<Vec<&SetLog>> = vec![];
    let mut idx: std::collections::HashMap<i64, usize> = Default::default();
    for s in sets {
        if s.side.is_none() {
            groups.push(vec![s]);
            continue;
        }
        match idx.get(&s.set_no) {
            Some(&i) => groups[i].push(s),
            None => {
                idx.insert(s.set_no, groups.len());
                groups.push(vec![s]);
            }
        }
    }
    groups
}

/// Blocks of a lift, newest workout first. A workout logged later for an earlier day stays in date order.
fn newest_first<'a>(src: &'a dyn ViewSource, exercise_id: &str) -> Vec<&'a SessionExercise> {
    let mut cands = src.blocks_of_exercise(exercise_id);
    cands.sort_by_cached_key(|b| std::cmp::Reverse((src.session(&b.session_id).map_or(0, |s| s.started_at), b.created_at, b.id.clone())));
    cands
}

fn prior_blocks<'a>(src: &'a dyn ViewSource, exercise_id: &str, exclude: &str, routine_id: Option<&str>) -> Vec<&'a SessionExercise> {
    let mut cands = newest_first(src, exercise_id);
    cands.retain(|b| {
        b.id != exclude
            && match routine_id {
                None => true,
                Some(r) => src.session(&b.session_id).map_or(false, |s| s.routine_id.as_deref() == Some(r)),
            }
    });
    cands
}

fn latest_prior_block<'a>(src: &'a dyn ViewSource, exercise_id: &str, exclude: &str, routine_id: Option<&str>) -> Option<&'a SessionExercise> {
    prior_blocks(src, exercise_id, exclude, routine_id).into_iter().next()
}

/// Most recent RIR the user ever logged for this exercise (working sets, newest block first, last set first).
fn history_rir(src: &dyn ViewSource, exercise_id: &str, exclude_block: &str) -> Option<f64> {
    let cands = newest_first(src, exercise_id);
    cands.into_iter().filter(|b| b.id != exclude_block).find_map(|b| {
        src.sets_of_block(&b.id).into_iter().rev().filter(|s| s.set_type != "warmup").find_map(|s| rir_of(s))
    })
}

/// RIR is never blank when any history exists: session -> same set last time -> routine target -> exercise history.
pub fn prefill_rir(session_prev: Option<f64>, ghost_rir: Option<f64>, plan_rir: Option<f64>, history: Option<f64>) -> (Option<f64>, Option<&'static str>) {
    if let Some(r) = session_prev { return (Some(r), Some("session")); }
    if let Some(r) = ghost_rir { return (Some(r), Some("last")); }
    if let Some(r) = plan_rir { return (Some(r), Some("plan")); }
    if let Some(r) = history { return (Some(r), Some("history")); }
    (None, None)
}

pub fn ghost(src: &dyn ViewSource, exercise_id: &str, exclude_block: &str, routine_id: Option<&str>) -> Vec<GhostSet> {
    let Some(b) = latest_prior_block(src, exercise_id, exclude_block, routine_id) else { return vec![] };
    ghost_sets(&src.sets_of_block(&b.id))
}

/// Last time's working sets, for the session screen. Warm-ups never count as "last time": the newest prior block that
/// has a working set wins, and its warm-ups are left out. (`ghost` above stays the raw web-parity read.)
pub fn working_ghost(src: &dyn ViewSource, exercise_id: &str, exclude_block: &str, routine_id: Option<&str>) -> Vec<GhostSet> {
    prior_blocks(src, exercise_id, exclude_block, routine_id)
        .into_iter()
        .map(|b| src.sets_of_block(&b.id).into_iter().filter(|s| s.set_type != "warmup").collect::<Vec<_>>())
        .find(|sets| !sets.is_empty())
        .map(|sets| ghost_sets(&sets))
        .unwrap_or_default()
}

fn ghost_sets(sets: &[&SetLog]) -> Vec<GhostSet> {
    group_sets(sets)
        .into_iter()
        .map(|g| {
            let mut left = ghost_of(g[0]);
            if let Some(r) = g.get(1) {
                left.other_side = Some(Box::new(ghost_of(r)));
            }
            left
        })
        .collect()
}

fn last_note(src: &dyn ViewSource, exercise_id: &str, exclude: &str) -> Option<String> {
    let c: Vec<&SessionExercise> = newest_first(src, exercise_id).into_iter().filter(|b| b.id != exclude && b.note.is_some()).collect();
    c.first().and_then(|b| b.note.clone())
}

// ── PR baseline ────────────────────────────────────────────────────────────
fn prior_history(src: &dyn ViewSource, exercise_id: &str, exercise_type: &str, before: i64, exclude_session: &str) -> Vec<RecordsSessionInput> {
    let mut out = vec![];
    for b in src.blocks_of_exercise(exercise_id) {
        if b.session_id == exclude_session {
            continue;
        }
        let Some(s) = src.session(&b.session_id) else { continue };
        if s.started_at >= before {
            continue;
        }
        out.push(RecordsSessionInput {
            session_id: s.id.clone(),
            started_at: s.started_at,
            ended_at: s.ended_at,
            paused_ms: Some(s.paused_ms),
            exercises: vec![RecordsBlockInput { exercise_id: exercise_id.to_string(), exercise_type: exercise_type.to_string(), sets: src.sets_of_block(&b.id).into_iter().map(record_set).collect() }],
        });
    }
    out
}

pub fn pr_baseline(src: &dyn ViewSource, exercise_id: &str, exercise_type: &str, before: i64, exclude_session: &str) -> PrBaseline {
    let hist = prior_history(src, exercise_id, exercise_type, before, exclude_session);
    let res = compute_records(&hist, RecordsOptions { include_warmups: include_warmups(src) });
    let rec = res.by_exercise.into_iter().next();
    let (mut e, mut w, mut r) = (None, None, vec![]);
    if let Some(rec) = rec {
        e = rec.bests.get(&PrType::BestE1rm).map(|x| x.value);
        w = rec.bests.get(&PrType::HeaviestWeight).map(|x| x.value);
        r = rec.set_records.iter().map(|(reps, sr)| RepsAtWeight { weight_kg: sr.weight_kg, reps: *reps }).collect();
    }
    PrBaseline { best_e1rm_kg: e, best_weight_kg: w, best_reps_at_weight: r }
}

// ── block view ─────────────────────────────────────────────────────────────
fn rir_input(s: &SetLog) -> RirInput {
    RirInput { rir: s.rir, rir_min: s.rir_min, rir_max: s.rir_max, rpe: s.rpe }
}

/// The routine's sets for this block. After a mid-exercise swap two blocks share one routine exercise: the earlier one has
/// the sets logged in it, the last one has what is left.
fn own_seeds<'a>(src: &'a dyn ViewSource, b: &SessionExercise, routine_exercise_id: &str) -> Vec<&'a RoutineSet> {
    let all = src.routine_sets_of(routine_exercise_id);
    let mates: Vec<&SessionExercise> = src.blocks_of_session(&b.session_id).into_iter().filter(|x| x.routine_exercise_id.as_deref() == Some(routine_exercise_id)).collect();
    if mates.len() < 2 {
        return all;
    }
    let done = |x: &SessionExercise| {
        let rows = src.sets_of_block(&x.id);
        let warm = group_sets(&rows).iter().filter(|g| g[0].set_type == "warmup").count();
        (warm, group_sets(&rows).len() - warm)
    };
    let at = mates.iter().position(|x| x.id == b.id).unwrap_or(0);
    let used = mates[..at].iter().map(|x| done(x)).fold((0, 0), |a, d| (a.0 + d.0, a.1 + d.1));
    let own = if at + 1 == mates.len() { (usize::MAX, usize::MAX) } else { done(b) };
    let (warm, work): (Vec<&RoutineSet>, Vec<&RoutineSet>) = all.into_iter().partition(|s| s.set_type == "warmup");
    warm.into_iter().skip(used.0).take(own.0).chain(work.into_iter().skip(used.1).take(own.1)).collect()
}

fn block_view(src: &dyn ViewSource, session: &Session, b: &SessionExercise) -> Option<SessionBlockView> {
    let ex = src.exercise_any(&b.exercise_id);
    let lite = match ex {
        Some(e) => exercise_lite(src, e),
        None => ExerciseLite { id: b.exercise_id.clone(), name: String::new(), exercise_type: "weight_reps".into(), laterality: "bilateral".into(), muscle_targets: vec![], machine_id: None, is_custom: false, favorite: false, weight_unit: None, media_path: None },
    };
    let machine = lite.machine_id.as_deref().and_then(|id| src.machines().iter().find(|m| m.id == id)).map(|m| MachineLite {
        id: m.id.clone(), name: m.name.clone(), brand: m.brand.clone(),
        settings: m.settings.as_ref().map(|v| v.iter().filter_map(|s| serde_json::to_value(s).ok()).collect()), photo_path: m.photo_path.clone(),
    });
    let sets_rows = src.sets_of_block(&b.id);
    // Swapped in: the routine's weights are the old lift's.
    let foreign = b.routine_exercise_id.as_deref().zip(session.routine_id.as_deref())
        .and_then(|(id, r)| src.routine_exercises_of(r).into_iter().find(|re| re.id == id)).is_some_and(|re| re.exercise_id != b.exercise_id);
    let seeds: Vec<&RoutineSet> = b.routine_exercise_id.as_deref().map(|id| own_seeds(src, b, id)).unwrap_or_default();
    let mut plan = plan_from_snapshot(b).or_else(|| plan_from_seed(&seeds));
    if foreign {
        plan.iter_mut().for_each(|p| p.load_kg = None);
    }
    let planned: Vec<PlannedSet> = if !seeds.is_empty() {
        seeds.iter().map(|s| PlannedSet { set_no: s.set_no, set_type: s.set_type.clone(), weight_kg: s.target_weight_kg.filter(|_| !foreign), reps_min: s.target_reps, reps_max: s.target_reps_max.or(s.target_reps),
            rir_min: s.target_rir_min, rir_max: s.target_rir_max, duration_sec: s.target_duration_sec, distance_m: s.target_distance_m, laterality: s.laterality.clone() }).collect()
    } else if let Some(p) = &plan {
        (0..p.sets.unwrap_or(0.0) as i64).map(|i| PlannedSet { set_no: i, set_type: "normal".into(), weight_kg: p.load_kg, reps_min: p.reps_min, reps_max: p.reps_max, rir_min: p.rir_min, rir_max: p.rir_max, duration_sec: None, distance_m: None, laterality: None }).collect()
    } else {
        vec![]
    };
    let routine_scope = if src.user_prefs().and_then(|p| p.previous_values_scope.as_deref()) == Some("routine") { session.routine_id.as_deref() } else { None };
    let ghost = working_ghost(src, &b.exercise_id, &b.id, routine_scope);
    let groups = group_sets(&sets_rows);
    let done = groups.len() as i64;
    let seed_n = if seeds.is_empty() { plan.as_ref().and_then(|p| p.sets).unwrap_or(0.0) as usize } else { seeds.iter().filter(|s| s.set_type != "warmup").count() };
    let of = planned_set_count(seed_n) as i64;
    let working: Vec<&&SetLog> = sets_rows.iter().filter(|s| s.set_type != "warmup").collect();
    let nudge = drift_nudge(&working.iter().map(|s| (rir_of(s), s.planned_rir_min, s.planned_rir_max)).collect::<Vec<_>>())
        .map(|n| frog_domain::coach::phone_text::sentence_case(&n));
    let prefill = {
        let next_no = sets_rows.iter().map(|s| s.set_no + 1).max().unwrap_or(0);
        // a warm-up is only the source when there is no working set, last time or plan to go by
        let prev_working = sets_rows.iter().rev().find(|s| s.set_type != "warmup").or(if ghost.is_empty() && plan.is_none() { sets_rows.last() } else { None });
        let work_done = group_sets(&sets_rows).iter().filter(|g| g[0].set_type != "warmup").count();
        let g_rir = if ghost.is_empty() { None } else { ghost[work_done.min(ghost.len() - 1)].rir };
        let plan_rir = planned.iter().filter(|p| p.set_type != "warmup").nth(work_done).and_then(|p| p.rir_min).or_else(|| plan.as_ref().and_then(|p| p.rir_min));
        let hist = if prev_working.and_then(|l| rir_of(l)).or(g_rir).or(plan_rir).is_some() { None } else { history_rir(src, &b.exercise_id, &b.id) };
        let (rir, rir_source) = prefill_rir(prev_working.and_then(|l| rir_of(l)), g_rir, plan_rir, hist);
        let rir_source = rir_source.map(String::from);
        let pf = if let Some(l) = prev_working {
            Prefill { set_no: next_no, set_type: "normal".into(), side: None, weight_kg: l.weight_kg, reps: l.reps, rir, rir_source, duration_sec: l.duration_sec, distance_m: l.distance_m, source: "last-set".into(), done, of: Some(of) }
        } else if !ghost.is_empty() {
            let g = &ghost[work_done.min(ghost.len() - 1)];
            Prefill { set_no: next_no, set_type: "normal".into(), side: None, weight_kg: g.weight_kg, reps: g.reps, rir, rir_source, duration_sec: g.duration_sec, distance_m: g.distance_m, source: "ghost".into(), done, of: Some(of) }
        } else if let Some(p) = &plan {
            Prefill { set_no: next_no, set_type: "normal".into(), side: None, weight_kg: p.load_kg, reps: p.reps_min, rir, rir_source, duration_sec: None, distance_m: None, source: "plan".into(), done, of: Some(of) }
        } else {
            Prefill { set_no: next_no, set_type: "normal".into(), side: None, weight_kg: None, reps: None, rir, rir_source, duration_sec: None, distance_m: None, source: "none".into(), done, of: Some(of) }
        };
        pf
    };
    // a bare set count (a swap in a workout without a plan) is not a goal to explain
    let prescription = plan.as_ref().filter(|p| p.source == "snapshot" && (p.reps_min.is_some() || p.reps_max.is_some() || p.rir_min.is_some() || p.load_kg.is_some())).map(|p| {
        let n = frog_domain::jsmath::num_to_string;
        let mut parts = vec![];
        if let Some(s) = p.sets.filter(|s| *s > 0.0) { parts.push(format!("{} sets", n(s))); }
        if let Some(r) = format_range(p.reps_min, p.reps_max) { parts.push(format!("{r} reps")); }
        if let Some(r) = format_range(p.rir_min, p.rir_max) { parts.push(format!("@{r}")); }
        // what he lifted last time for this set; the routine's own weight only when there is no last time
        let work_done = groups.iter().filter(|g| g[0].set_type != "warmup").count();
        let last = ghost.get(work_done.min(ghost.len().saturating_sub(1))).and_then(|g| g.weight_kg);
        let u = weight_unit_enum(&units(src));
        if let Some(l) = last { parts.push(format!("last time {}", format_weight(l, u))); }
        else if let (true, Some(l)) = (ghost.is_empty(), p.load_kg) { parts.push(format_weight(l, u)); }
        parts.join(" · ")
    });
    let snapshot = TargetSnapshotFields {
        planned_reps_min: b.planned_reps_min, planned_reps_max: b.planned_reps_max, planned_rir_min: b.planned_rir_min, planned_rir_max: b.planned_rir_max,
        planned_sets: b.planned_sets, planned_load_kg: b.planned_load_kg, planned_first_set_max: b.planned_first_set_max, planned_is_deload: b.planned_is_deload,
        prescription_rule_id: b.prescription_rule_id.clone(), snapshot_source: b.snapshot_source.clone(),
    };
    Some(SessionBlockView {
        id: b.id.clone(), order_index: b.order_index, superset_group: b.superset_group, rest_sec: b.rest_sec, note: b.note.clone(), routine_exercise_id: b.routine_exercise_id.clone(),
        exercise: lite.clone(), machine, snapshot, planned, sets: sets_rows.iter().map(|s| logged_set(s)).collect(), ghost,
        last_note: last_note(src, &b.exercise_id, &b.id), prefill,
        pr: pr_baseline(src, &b.exercise_id, &lite.exercise_type, session.started_at, &session.id), prescription, nudge,
    })
}

pub fn active(src: &dyn ViewSource) -> Option<SessionRow> {
    src.sessions().iter().filter(|s| s.ended_at.is_none()).max_by_key(|s| (s.started_at, s.created_at, s.id.as_str())).map(session_row)
}

/// Entered for an earlier local day: the start is on a day before the one the workout was created on, by more than
/// a late-night nudge (6 h). A live workout that runs past midnight was created when it started, so never matches.
pub fn finish_needs_ended_at(started_at: i64, created_at: i64, tz: &Tz) -> bool {
    created_at - started_at > 6 * 3_600_000 && local_date_key(started_at, tz) < local_date_key(created_at, tz)
}

pub fn get(src: &dyn ViewSource, env: &ViewEnv, session_id: &str) -> VResult<Option<SessionView>> {
    let Some(s) = src.session(session_id) else { return Ok(None) };
    let blocks_rows = src.blocks_of_session(session_id);
    let mut blocks = Vec::with_capacity(blocks_rows.len());
    let mut resume = vec![];
    for b in &blocks_rows {
        let v = block_view(src, s, b).ok_or_else(|| verr("session.get", "block view"))?;
        let rows = src.sets_of_block(&b.id);
        let groups = group_sets(&rows);
        let warm = groups.iter().filter(|g| g[0].set_type == "warmup").count();
        // warm-ups use up no planned set; swapped away with only warm-ups in, nothing is planned here any more
        let of = if b.planned_sets == Some(0.0) { 0 } else { v.prefill.of.unwrap_or(1) as usize };
        resume.push((groups.len(), of + warm));
        blocks.push(v);
    }
    let routine = s.routine_id.as_deref().and_then(|id| src.routines().iter().find(|r| r.id == id)).map(|r| IdName { id: r.id.clone(), name: r.name.clone() });
    let end = s.ended_at.unwrap_or(env.now);
    let work_ms = (end - s.started_at - s.paused_ms).max(0);
    let set_metrics = src.metrics().iter().filter(|m| m.scope == "set").map(|m| MetricOut { id: m.id.clone(), name: m.name.clone(), kind: m.kind.clone(), scope: m.scope.clone(), unit: m.unit.clone(), exercise_ids: m.exercise_ids.clone() }).collect();
    let mut media: Vec<&SessionMedia> = src.session_media().iter().filter(|m| m.session_id == session_id).collect();
    media.sort_by_key(|m| m.position);
    Ok(Some(SessionView {
        session: session_row(s), routine, blocks, units: units(src),
        plate_config: src.user_prefs().and_then(|p| p.plate_config.clone()),
        conditions: condition_defs(src, true), set_metrics,
        media: media.iter().map(|m| SessionMediaOut { id: m.id.clone(), session_id: m.session_id.clone(), path: m.path.clone(), position: m.position, media_type: m.media_type.clone(), created_at: m.created_at, updated_at: m.updated_at, deleted_at: m.deleted_at }).collect(),
        resume_block_index: resume_block_index(&resume), work_ms, live_records: true,
        finish_needs_ended_at: s.ended_at.is_none() && finish_needs_ended_at(s.started_at, s.created_at, &env.tz),
    }))
}

pub fn spotlight(src: &dyn ViewSource, env: &ViewEnv, session_exercise_id: &str) -> VResult<Option<SpotlightView>> {
    let _ = env;
    let Some(b) = src.block(session_exercise_id) else { return Ok(None) };
    let Some(s) = src.session(&b.session_id) else { return Ok(None) };
    let Some(block) = block_view(src, s, b) else { return Ok(None) };
    let u = units(src);
    let wu = weight_unit_enum(&u);
    // prior + current blocks of this exercise, oldest first
    let mut entries: Vec<(&Session, Vec<&SetLog>)> = src.blocks_of_exercise(&b.exercise_id).into_iter().filter_map(|x| Some((src.session(&x.session_id)?, src.sets_of_block(&x.id)))).collect();
    entries.sort_by_key(|(s, _)| s.started_at);
    let mut e1rm_trend = vec![];
    for (s, sets) in &entries {
        let es: Vec<_> = sets.iter().filter(|x| x.set_type != "warmup").map(|x| e1rm_of_set(x.weight_kg, x.reps, &rir_input(x))).collect();
        if let Some(top) = session_e1rm(&es) {
            e1rm_trend.push(TimeKg { t: s.started_at, kg: round_e1rm_display(top) });
        }
    }
    let mut recent: Vec<RecentTop> = vec![];
    for (s, sets) in entries.iter().rev().filter(|(s, _)| s.id != b.session_id).take(5) {
        let work: Vec<&&SetLog> = sets.iter().filter(|x| x.set_type != "warmup").collect();
        let top = work.iter().max_by(|a, c| a.weight_kg.unwrap_or(0.0).partial_cmp(&c.weight_kg.unwrap_or(0.0)).unwrap_or(std::cmp::Ordering::Equal));
        if let Some(t) = top {
            recent.push(RecentTop { session_id: s.id.clone(), started_at: s.started_at, top_set: ghost_of(t), set_count: work.len() as i64 });
        }
    }
    let ty = block.exercise.exercise_type.clone();
    let hist = prior_history(src, &b.exercise_id, &ty, i64::MAX, "");
    let res = compute_records(&hist, RecordsOptions { include_warmups: include_warmups(src) });
    let mut records = vec![];
    if let Some(rec) = res.by_exercise.first() {
        for (t, e) in &rec.bests {
            let value = match t {
                PrType::HeaviestWeight | PrType::BestE1rm | PrType::BestSetVolume | PrType::BestSessionVolume => format_weight(e.value, wu),
                _ => frog_domain::jsmath::num_to_string(e.value),
            };
            records.push(LabelValueAt { label: t.label().into(), value, at: e.at });
        }
    }
    Ok(Some(SpotlightView { block, recent, e1rm_trend, records }))
}

fn pr_kind(t: PrType) -> Option<&'static str> {
    Some(match t {
        PrType::BestE1rm => "e1rm",
        PrType::HeaviestWeight => "weight",
        PrType::BestSetReps | PrType::BestSessionReps => "reps",
        PrType::BestSetVolume | PrType::BestSessionVolume => "volume",
        _ => return None,
    })
}

/// PR hits earned in one session (compute_records events of that session) per exercise.
pub fn session_prs(src: &dyn ViewSource, session_id: &str) -> Vec<(String, PrHit)> {
    let Some(s) = src.session(session_id) else { return vec![] };
    let mut out = vec![];
    let mut seen = HashSet::new();
    for b in src.blocks_of_session(session_id) {
        if !seen.insert(b.exercise_id.clone()) { continue; }
        let ty = src.exercise(&b.exercise_id).map(|e| e.exercise_type.clone()).unwrap_or_else(|| "weight_reps".into());
        let mut hist = prior_history(src, &b.exercise_id, &ty, s.started_at, session_id);
        hist.push(RecordsSessionInput { session_id: s.id.clone(), started_at: s.started_at, ended_at: s.ended_at, paused_ms: Some(s.paused_ms),
            exercises: src.blocks_of_session(session_id).iter().filter(|x| x.exercise_id == b.exercise_id).map(|x| RecordsBlockInput { exercise_id: x.exercise_id.clone(), exercise_type: ty.clone(), sets: src.sets_of_block(&x.id).into_iter().map(record_set).collect() }).collect() });
        let res = compute_records(&hist, RecordsOptions { include_warmups: include_warmups(src) });
        for ev in res.events.iter().filter(|e| e.session_id == session_id) {
            if let Some(k) = pr_kind(ev.pr_type) {
                let is_w = matches!(ev.pr_type, PrType::HeaviestWeight | PrType::BestE1rm);
                out.push((b.exercise_id.clone(), PrHit { kind: k.into(), label: ev.pr_type.label().into(), value_kg: if is_w { Some(ev.value) } else { None }, reps: if k == "reps" { Some(ev.value) } else { None }, previous: ev.previous }));
            }
        }
    }
    out
}

pub fn summary(src: &dyn ViewSource, env: &ViewEnv, session_id: &str) -> VResult<Option<PostSaveSummary>> {
    let Some(s) = src.session(session_id) else { return Ok(None) };
    let blocks = src.blocks_of_session(session_id);
    let vopts = VolumeOptions { include_warmups: include_warmups(src) };
    let bw = latest_bodyweight(src);
    let mut set_count = 0usize;
    let mut vblocks = vec![];
    for b in &blocks {
        let sets = src.sets_of_block(&b.id);
        let ty = src.exercise(&b.exercise_id).map(|e| e.exercise_type.as_str()).unwrap_or("weight_reps");
        let cs: Vec<CountableSet> = sets.iter().map(|x| CountableSet { set_no: x.set_no as f64, side: x.side.clone(), set_type: Some(x.set_type.clone()), completed: Some(x.completed) }).collect();
        set_count += count_sets(&cs, vopts);
        if let Ok(t) = serde_json::from_value(serde_json::Value::String(ty.into())) {
            vblocks.push(VolumeBlock { exercise_type: t, sets: sets.iter().map(|x| VolumeSet { weight_kg: x.weight_kg, reps: x.reps, set_type: Some(x.set_type.clone()), completed: Some(x.completed) }).collect() });
        }
    }
    let volume_kg = session_volume_kg(&vblocks, bw, vopts);
    let end = s.ended_at.unwrap_or(env.now);
    let prs = session_prs(src, session_id)
        .into_iter()
        .map(|(eid, hit)| PrHitNamed { hit, exercise_name: src.exercise_any(&eid).map(|e| e.name.clone()).unwrap_or_default() })
        .collect();
    let vs_plan = s.routine_id.as_ref().map(|_| {
        blocks.iter().map(|b| {
            let work: Vec<&SetLog> = src.sets_of_block(&b.id).into_iter().filter(|x| x.set_type != "warmup").collect();
            let done = group_sets(&work).len() as i64;
            let top = work.iter().filter_map(|x| x.weight_kg).fold(None, |a: Option<f64>, w| Some(a.map_or(w, |m| m.max(w))));
            VsPlanRow { exercise_name: src.exercise_any(&b.exercise_id).map(|e| e.name.clone()).unwrap_or_default(), planned_sets: b.planned_sets, done_sets: done, planned_load_kg: b.planned_load_kg, top_load_kg: top }
        }).collect()
    });
    Ok(Some(PostSaveSummary { session_id: s.id.clone(), duration_ms: (end - s.started_at - s.paused_ms).max(0), set_count: set_count as i64, volume_kg, prs, vs_plan, routine_updated: false }))
}
