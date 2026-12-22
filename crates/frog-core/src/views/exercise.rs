//! exercise.list / exercise.detail / exercise.recentIds (WP4 / worker C).
//! Filter semantics mirror `components/exercise-filter.tsx` (`matchesQuery`, primary-muscle, tier, equipment);
//! `recentRank` follows `sessions:recentExerciseIds` (most recent set first, by set createdAt).
use super::common::*;
use super::progress::{lift_series, Cache};
use super::source::*;
use super::types::*;
use frog_domain::domain::anatomy::{muscle_label_matches, tier_rank, Tier};
use frog_domain::domain::exercise_types::{equipment_label, ExerciseType};
use frog_domain::domain::volume::{counts_for_stats, set_volume_kg, VolumeOptions, VolumeSet};
use frog_domain::locale::locale_cmp;
use frog_domain::records::types::PrType;
use frog_domain::share_data::builders::{format_pr_value, DistUnit};
use std::collections::HashMap;

#[derive(Debug, Clone, Default, serde::Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ExerciseListFilter {
    pub query: Option<String>,
    pub muscle: Option<String>,
    pub equipment: Option<String>,
    pub custom_only: Option<bool>,
    pub favorites_only: Option<bool>,
    pub limit: Option<usize>,
    /// widening: "S"|"A"|"B"|"C"|"unrated" (filter-bar quality filter)
    pub tier: Option<String>,
}

fn primary_tier(e: &Exercise) -> Option<String> {
    e.muscle_targets.as_ref()?.first()?.get("tier")?.as_str().map(String::from)
}
fn tier_of(e: &Exercise) -> Option<Tier> {
    match primary_tier(e).as_deref() {
        Some("S") => Some(Tier::S),
        Some("A") => Some(Tier::A),
        Some("B") => Some(Tier::B),
        Some("C") => Some(Tier::C),
        _ => None,
    }
}
fn primary_muscle_key(e: &Exercise) -> String {
    match e.muscle_targets.as_ref().and_then(|t| t.first()).and_then(|t| t.get("muscle")).and_then(|m| m.as_str()) {
        Some(m) if frog_domain::domain::anatomy::MUSCLES.iter().any(|x| x.key == m) => m.to_string(),
        _ => "other".into(),
    }
}
fn matches_query(e: &Exercise, q: &str) -> bool {
    if e.name.to_lowercase().contains(q) {
        return true;
    }
    if e.aliases.as_ref().map_or(false, |a| a.iter().any(|x| x.to_lowercase().contains(q))) {
        return true;
    }
    if e.equipment.as_deref().and_then(equipment_label).map_or(false, |l| l.to_lowercase().contains(q)) {
        return true;
    }
    e.muscle_targets.as_ref().map_or(false, |ts| ts.iter().any(|t| t.get("muscle").and_then(|m| m.as_str()).map_or(false, |m| muscle_label_matches(m, q))))
}

/// Exercise ids with a set logged in the last `days` days, most recent set first.
pub fn recent_ids(src: &dyn ViewSource, env: &ViewEnv, days: i64) -> Vec<String> {
    let since = env.now - days * DAY;
    let blocks: HashMap<&str, &str> = src.session_exercises().iter().map(|b| (b.id.as_str(), b.exercise_id.as_str())).collect();
    let mut sets: Vec<&SetLog> = src.set_logs().iter().filter(|s| s.created_at >= since).collect();
    sets.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    let mut seen = std::collections::HashSet::new();
    let mut out = vec![];
    for s in sets {
        if let Some(ex) = blocks.get(s.session_exercise_id.as_str()) {
            if seen.insert(*ex) {
                out.push((*ex).to_string());
            }
        }
    }
    out
}

pub fn list(src: &dyn ViewSource, env: &ViewEnv, f: &ExerciseListFilter) -> VResult<Vec<ExerciseListItem>> {
    let recent = recent_ids(src, env, 30);
    let rank: HashMap<&str, i64> = recent.iter().enumerate().map(|(i, id)| (id.as_str(), i as i64)).collect();
    // last performed = newest session start among blocks with a live set
    let mut last: HashMap<&str, i64> = HashMap::new();
    let started: HashMap<&str, i64> = src.sessions().iter().map(|s| (s.id.as_str(), s.started_at)).collect();
    for b in src.session_exercises() {
        if let Some(t) = started.get(b.session_id.as_str()) {
            let e = last.entry(b.exercise_id.as_str()).or_insert(*t);
            if *t > *e {
                *e = *t;
            }
        }
    }
    let q = f.query.as_deref().map(|s| s.trim().to_lowercase()).filter(|s| !s.is_empty());
    let mut out: Vec<ExerciseListItem> = vec![];
    for e in src.exercises() {
        if let Some(q) = &q {
            if !matches_query(e, q) {
                continue;
            }
        }
        if let Some(m) = f.muscle.as_deref().filter(|m| !m.is_empty()) {
            if primary_muscle_key(e) != m {
                continue;
            }
        }
        if let Some(eq) = f.equipment.as_deref().filter(|m| !m.is_empty()) {
            if e.equipment.as_deref() != Some(eq) {
                continue;
            }
        }
        if let Some(t) = f.tier.as_deref().filter(|m| !m.is_empty()) {
            let pt = primary_tier(e);
            if t == "unrated" { if pt.is_some() { continue } } else if pt.as_deref() != Some(t) { continue }
        }
        if f.custom_only == Some(true) && !e.is_custom {
            continue;
        }
        let lite = exercise_lite(src, e);
        if f.favorites_only == Some(true) && !lite.favorite {
            continue;
        }
        out.push(ExerciseListItem { equipment: e.equipment.clone(), mechanic: e.mechanic.clone(), tier: primary_tier(e), last_performed_at: last.get(e.id.as_str()).copied(), recent_rank: rank.get(e.id.as_str()).copied(), lite });
    }
    out.sort_by(|a, b| locale_cmp(&a.lite.name, &b.lite.name));
    if let Some(l) = f.limit {
        out.truncate(l);
    }
    Ok(out)
}

pub fn detail(src: &dyn ViewSource, env: &ViewEnv, id: &str) -> VResult<Option<ExerciseDetailView>> {
    detail_with(&Cache::new(), src, env, id)
}

pub fn detail_with(cache: &Cache, src: &dyn ViewSource, env: &ViewEnv, id: &str) -> VResult<Option<ExerciseDetailView>> {
    let Some(e) = src.exercise(id) else { return Ok(None) };
    let id = e.id.as_str(); // a built-in's id may open the user's own copy of it
    let h = cache.hist(src);
    let u = units(src);
    let wu = weight_unit_enum(&u);
    let du = if u.distance == "mi" { DistUnit::Mi } else { DistUnit::Km };
    let bw = latest_bodyweight(src);
    let ty: Option<ExerciseType> = serde_json::from_value(serde_json::Value::String(e.exercise_type.clone())).ok();

    // history: sessions that contain this exercise, newest first (sets per block, by setNo/side)
    let mut blocks = src.blocks_of_exercise(id);
    let started: HashMap<&str, i64> = src.sessions().iter().map(|s| (s.id.as_str(), s.started_at)).collect();
    blocks.retain(|b| started.contains_key(b.session_id.as_str()));
    blocks.sort_by(|a, b| started[b.session_id.as_str()].cmp(&started[a.session_id.as_str()]));
    let mut history: Vec<ExerciseHistoryEntry> = vec![];
    let mut vol_series: Vec<TimeKg> = vec![];
    let mut has_sets = false;
    for b in &blocks {
        let sets = src.sets_of_block(&b.id);
        if sets.is_empty() {
            continue;
        }
        has_sets = true;
        let t = started[b.session_id.as_str()];
        let mut vol = 0.0;
        if let Some(ty) = ty {
            for s in &sets {
                if counts_for_stats(Some(&s.set_type), Some(s.completed), VolumeOptions { include_warmups: h.include_warmups }) {
                    vol += set_volume_kg(ty, &VolumeSet { weight_kg: s.weight_kg, reps: s.reps, set_type: Some(s.set_type.clone()), completed: None }, bw);
                }
            }
        }
        vol_series.push(TimeKg { t, kg: vol });
        history.push(ExerciseHistoryEntry { session_id: b.session_id.clone(), started_at: t, sets: sets.into_iter().map(logged_set).collect() });
    }
    vol_series.sort_by_key(|p| p.t);
    let ls = lift_series(&h.history, id);
    let e1rm_series: Vec<TimeKg> = ls.points.iter().map(|p| TimeKg { t: p.at as i64, kg: p.e1rm }).collect();

    let mut records: Vec<LabelValueAt> = vec![];
    if let Some(er) = h.records().by_exercise.iter().find(|r| r.exercise_id == id) {
        for (t, b) in &er.bests {
            let v = if matches!(t, PrType::BestSetReps | PrType::BestSessionReps) { format_pr_value(*t, b.value, wu, du) } else { format_pr_value(*t, b.value, wu, du) };
            records.push(LabelValueAt { label: t.label().into(), value: v, at: b.at });
        }
    }

    // similar: same primary muscle, tier-ranked, name tiebreak, excl. self, 6
    let pm = primary_muscle_key(e);
    let mut sim: Vec<&Exercise> = src.exercises().iter().filter(|x| x.id != e.id && primary_muscle_key(x) == pm && x.exercise_type == e.exercise_type).collect();
    sim.sort_by(|a, b| tier_rank(tier_of(a)).cmp(&tier_rank(tier_of(b))).then_with(|| locale_cmp(&a.name, &b.name)));
    let similar = sim.into_iter().take(6).map(|x| exercise_lite(src, x)).collect();

    let pref = src.exercise_prefs().iter().find(|p| p.exercise_id == id);
    let lite = exercise_lite(src, e);
    Ok(Some(ExerciseDetailView {
        exercise: serde_json::to_value(e).unwrap_or_default(),
        machine: e.machine_id.as_deref().and_then(|m| src.machines().iter().find(|x| x.id == m)).and_then(|m| serde_json::to_value(m).ok()),
        prefs: ExerciseDetailPrefs { weight_unit: pref.and_then(|p| p.weight_unit.clone()), generator_excluded: pref.map_or(false, |p| p.generator_excluded), favorite: lite.favorite },
        lite,
        has_logged_sets: has_sets,
        history,
        e1rm_series,
        volume_series: vol_series,
        records,
        similar,
    }))
}
