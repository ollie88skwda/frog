//! WP4 history views: `history.page`, `history.detail`, `history.calendar`, plus the shared
//! [`HistoryIndex`] (full-history sweep cached on `ViewSource::version()`) that `today` reuses.
//!
//! Parity oracles (TS): `derive.ts summarizeSessions` (hardSets/rirAvg/headline), `computeRecords` events
//! (prCount, per-block PRs), `sessionVolumeKg`, `sessionSetCount`, `localDateKey`.
use super::common::*;
use super::source::*;
use super::types::*;
use frog_domain::domain::e1rm::{e1rm_of_set, round_e1rm_display, session_e1rm, RirInput};
use frog_domain::domain::exercise_types::ExerciseType;
use frog_domain::domain::hard_sets::{hard_set_count, HardSetInput, HardSetOptions};
use frog_domain::domain::streak::local_date_key;
use frog_domain::domain::volume::{count_sets, session_volume_kg, CountableSet, VolumeBlock, VolumeOptions, VolumeSet};
use frog_domain::records::records::{compute_records, RecordsOptions};
use frog_domain::records::types::{PrType, RecordsSessionInput};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};

/// Per-session derived numbers (one pass over the history).
#[derive(Debug, Clone, Default)]
pub struct SessionDerived {
    pub names: Vec<String>,
    pub set_count: i64,
    pub volume_kg: f64,
    pub hard_sets: f64,
    pub rir_avg: Option<f64>,
    pub headline: Option<(String, f64, Option<f64>)>,
    pub pr_count: i64,
    pub media_count: i64,
}

pub struct Idx {
    pub version: u64,
    /// recordsData() equivalent, order of `src.sessions()`.
    pub history: Vec<RecordsSessionInput>,
    /// Session positions (into `src.sessions()`), newest first (startedAt desc, id desc).
    pub order: Vec<usize>,
    pub derived: HashMap<String, SessionDerived>,
    pub events: Vec<frog_domain::records::types::PrEvent>,
}

#[derive(Default)]
pub struct HistoryIndex {
    slot: Mutex<Option<Arc<Idx>>>,
}

impl HistoryIndex {
    pub fn new() -> Self {
        Self::default()
    }
    /// Returns the cached index for `src.version()`, rebuilding when stale.
    pub fn get(&self, src: &dyn ViewSource) -> Arc<Idx> {
        let mut g = match self.slot.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        if let Some(i) = g.as_ref() {
            if i.version == src.version() {
                return i.clone();
            }
        }
        let i = Arc::new(build(src));
        *g = Some(i.clone());
        i
    }
}

fn parse_type(s: &str) -> Option<ExerciseType> {
    serde_json::from_value(serde_json::Value::String(s.to_string())).ok()
}

fn build(src: &dyn ViewSource) -> Idx {
    let version = src.version();
    let include_w = include_warmups(src);
    let rir_max = hard_set_rir_max(src);
    let bw = latest_bodyweight(src);
    let history = records_history(src);
    let sessions = src.sessions();

    let mut order: Vec<usize> = (0..sessions.len()).collect();
    order.sort_by(|&a, &b| sessions[b].started_at.cmp(&sessions[a].started_at).then_with(|| sessions[b].id.cmp(&sessions[a].id)));

    let mut media: HashMap<&str, i64> = HashMap::new();
    for m in src.session_media() {
        *media.entry(m.session_id.as_str()).or_insert(0) += 1;
    }

    let mut derived: HashMap<String, SessionDerived> = HashMap::with_capacity(sessions.len());
    // per-session volume/count/names straight from rows (completed flag honoured)
    for s in sessions {
        let mut d = SessionDerived { media_count: media.get(s.id.as_str()).copied().unwrap_or(0), ..Default::default() };
        let mut vblocks: Vec<VolumeBlock> = Vec::new();
        for b in src.blocks_of_session(&s.id) {
            let ex = src.exercise(&b.exercise_id);
            d.names.push(ex.map(|e| e.name.clone()).unwrap_or_default());
            let sets = src.sets_of_block(&b.id);
            let countable: Vec<CountableSet> = sets.iter().map(|x| CountableSet { set_no: x.set_no as f64, side: x.side.clone(), set_type: Some(x.set_type.clone()), completed: Some(x.completed) }).collect();
            d.set_count += count_sets(&countable, VolumeOptions { include_warmups: include_w }) as i64;
            if let Some(t) = ex.and_then(|e| parse_type(&e.exercise_type)) {
                vblocks.push(VolumeBlock { exercise_type: t, sets: sets.iter().map(|x| VolumeSet { weight_kg: x.weight_kg, reps: x.reps, set_type: Some(x.set_type.clone()), completed: Some(x.completed) }).collect() });
            }
        }
        d.volume_kg = session_volume_kg(&vblocks, bw, VolumeOptions { include_warmups: include_w });
        derived.insert(s.id.clone(), d);
    }

    // summarizeSessions: chronological sweep (stable sort by startedAt over input order).
    let mut chrono: Vec<&RecordsSessionInput> = history.iter().collect();
    chrono.sort_by_key(|s| s.started_at);
    let mut prev: HashMap<&str, f64> = HashMap::new();
    for s in chrono {
        let mut hard = 0.0;
        let mut mids: Vec<f64> = Vec::new();
        let mut headline: Option<(String, f64, Option<f64>)> = None;
        let mut best_sets: i64 = -1;
        for b in &s.exercises {
            let hs: Vec<HardSetInput> = b.sets.iter().map(|x| HardSetInput { set_no: Some(x.set_no), side: x.side.clone(), set_type: Some(x.set_type.clone()), completed: None, rir: x.rir, rir_min: x.rir_min, rir_max: x.rir_max, rpe: x.rpe }).collect();
            hard += hard_set_count(&hs, HardSetOptions { rir_max: Some(rir_max) }).hard as f64;
            let work: Vec<&frog_domain::records::types::RecordsSetInput> = b.sets.iter().filter(|x| x.set_type != "warmup").collect();
            for x in &work {
                let e = RirInput { rir: x.rir, rir_min: x.rir_min, rir_max: x.rir_max, rpe: x.rpe };
                if let Some(m) = frog_domain::domain::e1rm::rir_midpoint(Some(&e)) {
                    mids.push(m);
                }
            }
            if b.exercise_type != "weight_reps" {
                continue;
            }
            let es: Vec<_> = work.iter().map(|x| e1rm_of_set(x.weight_kg, x.reps, &RirInput { rir: x.rir, rir_min: x.rir_min, rir_max: x.rir_max, rpe: x.rpe })).collect();
            let Some(top) = session_e1rm(&es) else { continue };
            let before = prev.get(b.exercise_id.as_str()).copied();
            prev.insert(b.exercise_id.as_str(), top);
            if (work.len() as i64) > best_sets {
                best_sets = work.len() as i64;
                let delta = before.filter(|p| *p != 0.0 && !p.is_nan()).map(|p| ((top - p) / p) * 100.0);
                headline = Some((b.exercise_id.clone(), round_e1rm_display(top), delta));
            }
        }
        if let Some(d) = derived.get_mut(&s.session_id) {
            d.hard_sets = hard;
            d.rir_avg = if mids.is_empty() { None } else { Some(mids.iter().sum::<f64>() / mids.len() as f64) };
            d.headline = headline;
        }
    }

    let events = compute_records(&history, RecordsOptions { include_warmups: include_w }).events;
    for e in &events {
        if let Some(d) = derived.get_mut(&e.session_id) {
            d.pr_count += 1;
        }
    }
    Idx { version, history, order, derived, events }
}

fn row_of(s: &Session, d: &SessionDerived) -> HistoryRow {
    let dur = match s.ended_at {
        Some(e) => (e - s.started_at - s.paused_ms).max(0),
        None => 0,
    };
    HistoryRow {
        id: s.id.clone(), title: s.title.clone(), started_at: s.started_at, ended_at: s.ended_at, duration_ms: dur,
        exercise_names: d.names.clone(), set_count: d.set_count, volume_kg: d.volume_kg, pr_count: d.pr_count, media_count: d.media_count,
        hard_sets: Some(d.hard_sets), rir_avg: d.rir_avg,
        headline_exercise_id: d.headline.as_ref().map(|h| h.0.clone()),
        headline_e1rm: d.headline.as_ref().map(|h| h.1),
        headline_delta_pct: d.headline.as_ref().and_then(|h| h.2),
    }
}

fn parse_cursor(c: &str) -> Option<(i64, String)> {
    let (t, id) = c.split_once(':')?;
    Some((t.parse().ok()?, id.to_string()))
}

/// `history.page`: newest-first cursor pages. Cursor = `"<startedAt>:<id>"` of the last row returned.
pub fn page(src: &dyn ViewSource, idx: &HistoryIndex, cursor: Option<&str>, limit: Option<usize>) -> VResult<HistoryPage> {
    let ix = idx.get(src);
    let limit = limit.unwrap_or(30).max(1);
    let sessions = src.sessions();
    let after = cursor.and_then(parse_cursor);
    let mut rows = Vec::with_capacity(limit);
    let mut more = false;
    for &i in &ix.order {
        let Some(s) = sessions.get(i) else { continue };
        if let Some((t, id)) = &after {
            if !(s.started_at < *t || (s.started_at == *t && s.id.as_str() < id.as_str())) {
                continue;
            }
        }
        if rows.len() == limit {
            more = true;
            break;
        }
        if let Some(d) = ix.derived.get(&s.id) {
            rows.push(row_of(s, d));
        }
    }
    let next_cursor = if more { rows.last().map(|r| format!("{}:{}", r.started_at, r.id)) } else { None };
    Ok(HistoryPage { rows, next_cursor, total: sessions.len() as i64 })
}

fn pr_hit(t: PrType, value: f64, previous: Option<f64>) -> PrHit {
    let (kind, is_reps) = match t {
        PrType::HeaviestWeight => ("weight", false),
        PrType::BestE1rm => ("e1rm", false),
        PrType::BestSetVolume | PrType::BestSessionVolume => ("volume", false),
        PrType::BestSetReps | PrType::BestSessionReps => ("reps", true),
        PrType::BestTime => ("time", false),
        PrType::LongestDistance => ("distance", false),
        PrType::BestPace => ("pace", false),
    };
    PrHit { kind: kind.into(), label: t.label().into(), value_kg: if is_reps { None } else { Some(value) }, reps: if is_reps { Some(value) } else { None }, previous }
}

pub(crate) fn work_sets_best_e1rm(sets: &[&SetLog]) -> Option<f64> {
    let es: Vec<_> = sets.iter().filter(|x| x.set_type != "warmup").map(|x| e1rm_of_set(x.weight_kg, x.reps, &RirInput { rir: x.rir, rir_min: x.rir_min, rir_max: x.rir_max, rpe: x.rpe })).collect();
    session_e1rm(&es).map(round_e1rm_display)
}

/// `history.detail`.
pub fn detail(src: &dyn ViewSource, idx: &HistoryIndex, session_id: &str) -> VResult<Option<HistoryDetailView>> {
    let Some(s) = src.session(session_id) else { return Ok(None) };
    let ix = idx.get(src);
    let d = ix.derived.get(session_id).cloned().unwrap_or_default();
    let routine = s.routine_id.as_ref().and_then(|rid| src.routines().iter().find(|r| &r.id == rid)).map(|r| IdName { id: r.id.clone(), name: r.name.clone() });
    let mut blocks = Vec::new();
    let mut vs_plan: Vec<VsPlanRow> = Vec::new();
    for b in src.blocks_of_session(session_id) {
        let Some(ex) = src.exercise(&b.exercise_id) else { continue };
        let sets = src.sets_of_block(&b.id);
        let prs: Vec<PrHit> = ix.events.iter().filter(|e| e.session_id == session_id && e.exercise_id == b.exercise_id).map(|e| pr_hit(e.pr_type, e.value, e.previous)).collect();
        let work: Vec<&&SetLog> = sets.iter().filter(|x| x.set_type != "warmup").collect();
        let countable: Vec<CountableSet> = work.iter().map(|x| CountableSet { set_no: x.set_no as f64, side: x.side.clone(), set_type: Some(x.set_type.clone()), completed: Some(x.completed) }).collect();
        vs_plan.push(VsPlanRow {
            exercise_name: ex.name.clone(),
            planned_sets: b.planned_sets,
            done_sets: count_sets(&countable, VolumeOptions { include_warmups: false }) as i64,
            planned_load_kg: b.planned_load_kg,
            top_load_kg: work.iter().filter_map(|x| x.weight_kg).fold(None, |a: Option<f64>, w| Some(a.map_or(w, |m| m.max(w)))),
        });
        blocks.push(HistoryBlock {
            id: b.id.clone(), exercise: exercise_lite(src, ex), superset_group: b.superset_group, note: b.note.clone(),
            best_e1rm_kg: work_sets_best_e1rm(&sets), sets: sets.iter().map(|x| logged_set(x)).collect(), prs,
        });
    }
    let conditions = s.condition_values.as_ref().map(|m| m.iter().filter_map(|(k, v)| {
        let met = metric_name(src, k)?;
        Some(ConditionValueOut { metric_id: k.clone(), name: met.name.clone(), unit: met.unit.clone(), value: v.clone() })
    }).collect()).unwrap_or_default();
    let media = src.session_media().iter().filter(|m| m.session_id == session_id).map(|m| SessionMediaOut {
        id: m.id.clone(), session_id: m.session_id.clone(), path: m.path.clone(), position: m.position, media_type: m.media_type.clone(),
        created_at: m.created_at, updated_at: m.updated_at, deleted_at: m.deleted_at }).collect();
    let dur = match s.ended_at { Some(e) => (e - s.started_at - s.paused_ms).max(0), None => 0 };
    Ok(Some(HistoryDetailView {
        session: session_row(s), routine: routine.clone(), blocks,
        totals: HistoryTotals { duration_ms: dur, set_count: d.set_count, volume_kg: d.volume_kg, pr_count: d.pr_count },
        conditions, media,
        vs_plan: if routine.is_some() || s.routine_id.is_some() { Some(vs_plan) } else { None },
        units: units(src),
    }))
}

/// `history.calendar` for `YYYY-MM` (local dates in `env.tz`); only days with sessions, ascending.
pub fn calendar(src: &dyn ViewSource, env: &ViewEnv, month: &str) -> VResult<CalendarMonth> {
    let mut by: std::collections::BTreeMap<String, Vec<&Session>> = Default::default();
    for s in src.sessions() {
        let key = local_date_key(s.started_at, &env.tz);
        if key.starts_with(month) && key.len() >= 7 && &key[..7] == month {
            by.entry(key).or_default().push(s);
        }
    }
    let days = by.into_iter().map(|(date, mut ss)| {
        ss.sort_by_key(|s| (s.started_at, s.id.clone()));
        let set_count = ss.iter().map(|s| src.blocks_of_session(&s.id).iter().map(|b| src.sets_of_block(&b.id).len() as i64).sum::<i64>()).sum();
        let label = ss.iter().find_map(|s| s.title.clone().or_else(|| s.routine_id.as_ref().and_then(|r| src.routines().iter().find(|x| &x.id == r)).map(|r| r.name.clone())));
        CalendarDay { date, session_ids: ss.iter().map(|s| s.id.clone()).collect(), set_count, label }
    }).collect();
    Ok(CalendarMonth { month: month.to_string(), days })
}
