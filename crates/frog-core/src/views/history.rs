//! WP4 history views: `history.page`, `history.detail`, `history.calendar`, plus the shared
//! [`HistoryIndex`] (full-history sweep cached on `ViewSource::version()`) that `today` reuses.
//!
//! Parity oracles (TS): `derive.ts summarizeSessions` (hardSets/rirAvg/headline), `computeRecords` events
//! (prCount, per-block PRs), `sessionVolumeKg`, `sessionSetCount`, `localDateKey`.
use super::common::*;
use super::incr::{coach_stamp, plan_key, CoachMemo, Header, HistCore, Synced};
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

/// Per-session sweep inputs that depend only on the session itself (recomputed for dirty sessions only).
#[derive(Debug, Clone, Default)]
struct Own {
    names: Vec<String>,
    set_count: i64,
    volume_kg: f64,
    hard_sets: f64,
    rir_avg: Option<f64>,
    /// (exerciseId, top e1RM for weight_reps blocks with an estimate, working-set count), block order.
    tops: Vec<(String, f64, i64)>,
    /// Distinct exercise ids in the session (PR events are per exercise).
    exercises: Vec<String>,
}

pub struct Idx {
    pub version: u64,
    /// recordsData() equivalent, chronological (startedAt asc, id asc). Newest-first order is its reverse.
    pub history: Arc<Vec<RecordsSessionInput>>,
    pub derived: HashMap<String, SessionDerived>,
    /// PR events by exercise id (chronological within an exercise).
    pub events: HashMap<String, Vec<frog_domain::records::types::PrEvent>>,
}

#[derive(Default)]
struct State {
    core: HistCore,
    memo: CoachMemo,
    own: HashMap<String, Own>,
    media: HashMap<String, i64>,
    ev_by_ex: HashMap<String, Vec<frog_domain::records::types::PrEvent>>,
    idx: Option<Arc<Idx>>,
    /// Times the index was rebuilt from scratch (tests assert deltas do not).
    full_builds: u64,
    /// `own`/`ev_by_ex` describe `core.history` (set by a full build).
    ready: bool,
}

#[derive(Default)]
pub struct HistoryIndex {
    slot: Mutex<State>,
}

impl HistoryIndex {
    pub fn new() -> Self {
        Self::default()
    }
    /// Number of full rebuilds so far (a set/session/block write must not add one when the source reports deltas).
    pub fn full_builds(&self) -> u64 {
        self.lock().full_builds
    }
    fn lock(&self) -> std::sync::MutexGuard<'_, State> {
        match self.slot.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        }
    }
    /// Coach evaluation for `today` (plan = the routine on offer). Sessions are patched by delta and per-exercise
    /// results are reused for exercises no write has touched since the last call.
    pub fn coach(&self, src: &dyn ViewSource, env: &ViewEnv, plan_routine: Option<&str>) -> frog_domain::coach::types::CoachResult {
        let mut g = self.lock();
        let st = &mut *g;
        refresh(st, src);
        let t0 = std::time::Instant::now();
        let sessions = st.core.take_coach(src, 1, super::today::coach_session);
        let input = super::today::coach_input_with(src, env, plan_routine, sessions);
        let plan = |id: &str| plan_key(&input, id);
        let r = {
            let mut view = st.memo.begin(&st.core, coach_stamp(&input), &plan);
            frog_domain::coach::evaluate::evaluate_coach_with(&input, &mut view)
        };
        st.core.put_coach(1, input.sessions);
        r
    }
    /// Returns the index for `src.version()`: updated by delta when the source can say what changed, else rebuilt.
    pub fn get(&self, src: &dyn ViewSource) -> Arc<Idx> {
        let mut g = self.lock();
        refresh(&mut g, src)
    }
}

/// Bring core + derived index to `src.version()` (delta when possible) and return the index.
fn refresh(st: &mut State, src: &dyn ViewSource) -> Arc<Idx> {
    if let Some(i) = st.idx.as_ref() {
        if i.version == src.version() {
            return i.clone();
        }
    }
    // drop our own snapshot so the history `Arc` is unique and the delta edits it in place (no 22k-set clone)
    st.idx = None;
    let i = Arc::new(match st.core.sync(src) {
        Synced::Delta(ids) if st.ready => delta(st, src, &ids),
        _ => full(st, src),
    });
    st.idx = Some(i.clone());
    i
}

fn full(st: &mut State, src: &dyn ViewSource) -> Idx {
    st.full_builds += 1;
    st.ready = true;
    st.own.clear();
    let ids: Vec<String> = st.core.history.iter().map(|s| s.session_id.clone()).collect();
    st.media.clear();
    for m in src.session_media() {
        *st.media.entry(m.session_id.clone()).or_insert(0) += 1;
    }
    for id in &ids {
        if let Some(o) = own_of(src, st, id) {
            st.own.insert(id.clone(), o);
        }
    }
    st.ev_by_ex.clear();
    for e in compute_records(&st.core.history, RecordsOptions { include_warmups: include_warmups(src) }).events {
        st.ev_by_ex.entry(e.exercise_id.clone()).or_default().push(e);
    }
    finish(st)
}

fn delta(st: &mut State, src: &dyn ViewSource, ids: &[String]) -> Idx {
    let mut dirty: std::collections::BTreeSet<String> = Default::default();
    for id in ids {
        if let Some(old) = st.own.get(id) {
            dirty.extend(old.exercises.iter().cloned());
        }
        match own_of(src, st, id) {
            Some(o) => {
                st.own.insert(id.clone(), o);
            }
            None => {
                st.own.remove(id);
            }
        }
        if let Some(n) = st.own.get(id) {
            dirty.extend(n.exercises.iter().cloned());
        }
    }
    // PR records are independent per exercise: replay only the touched exercises' blocks.
    if !dirty.is_empty() {
        let sub: Vec<RecordsSessionInput> = st
            .core
            .history
            .iter()
            .filter_map(|s| {
                let ex: Vec<_> = s.exercises.iter().filter(|b| dirty.contains(&b.exercise_id)).cloned().collect();
                if ex.is_empty() { None } else { Some(RecordsSessionInput { exercises: ex, ..s.clone_header() }) }
            })
            .collect();
        for d in &dirty {
            st.ev_by_ex.remove(d);
        }
        for e in compute_records(&sub, RecordsOptions { include_warmups: include_warmups(src) }).events {
            st.ev_by_ex.entry(e.exercise_id.clone()).or_default().push(e);
        }
    }
    finish(st)
}

fn parse_type(s: &str) -> Option<ExerciseType> {
    serde_json::from_value(serde_json::Value::String(s.to_string())).ok()
}

/// Session-local numbers (names, counts, volume, hard sets, RIR mean, per-block e1RM tops) for one session.
fn own_of(src: &dyn ViewSource, st: &State, id: &str) -> Option<Own> {
    let s = src.session(id)?;
    let rs = st.core.history.iter().find(|x| x.session_id == id)?;
    let include_w = include_warmups(src);
    let rir_max = hard_set_rir_max(src);
    let bw = latest_bodyweight(src);
    let mut d = Own::default();
    let mut vblocks: Vec<VolumeBlock> = Vec::new();
    for b in src.blocks_of_session(&s.id) {
        let ex = src.exercise_any(&b.exercise_id);
        d.names.push(ex.map(|e| e.name.clone()).unwrap_or_default());
        let sets = src.sets_of_block(&b.id);
        let countable: Vec<CountableSet> = sets.iter().map(|x| CountableSet { set_no: x.set_no as f64, side: x.side.clone(), set_type: Some(x.set_type.clone()), completed: Some(x.completed) }).collect();
        d.set_count += count_sets(&countable, VolumeOptions { include_warmups: include_w }) as i64;
        if let Some(t) = ex.and_then(|e| parse_type(&e.exercise_type)) {
            vblocks.push(VolumeBlock { exercise_type: t, sets: sets.iter().map(|x| VolumeSet { weight_kg: x.weight_kg, reps: x.reps, set_type: Some(x.set_type.clone()), completed: Some(x.completed) }).collect() });
        }
    }
    d.volume_kg = session_volume_kg(&vblocks, bw, VolumeOptions { include_warmups: include_w });

    let mut mids: Vec<f64> = Vec::new();
    for b in &rs.exercises {
        let hs: Vec<HardSetInput> = b.sets.iter().map(|x| HardSetInput { set_no: Some(x.set_no), side: x.side.clone(), set_type: Some(x.set_type.clone()), completed: None, rir: x.rir, rir_min: x.rir_min, rir_max: x.rir_max, rpe: x.rpe }).collect();
        d.hard_sets += hard_set_count(&hs, HardSetOptions { rir_max: Some(rir_max) }).hard as f64;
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
        if let Some(top) = session_e1rm(&es) {
            d.tops.push((b.exercise_id.clone(), top, work.len() as i64));
        }
    }
    for b in &rs.exercises {
        if !d.exercises.contains(&b.exercise_id) {
            d.exercises.push(b.exercise_id.clone());
        }
    }
    d.rir_avg = if mids.is_empty() { None } else { Some(mids.iter().sum::<f64>() / mids.len() as f64) };
    Some(d)
}

/// summarizeSessions chronological sweep (headline deltas) + PR events over the cached per-session numbers.
fn finish(st: &mut State) -> Idx {
    let history = st.core.history.clone();
    let mut derived: HashMap<String, SessionDerived> = HashMap::with_capacity(history.len());
    let mut prev: HashMap<&str, f64> = HashMap::new();
    for s in history.iter() {
        let Some(o) = st.own.get(&s.session_id) else { continue };
        let mut headline: Option<(String, f64, Option<f64>)> = None;
        let mut best_sets: i64 = -1;
        for (ex, top, nwork) in &o.tops {
            let before = prev.get(ex.as_str()).copied();
            prev.insert(ex.as_str(), *top);
            if *nwork > best_sets {
                best_sets = *nwork;
                let delta = before.filter(|p| *p != 0.0 && !p.is_nan()).map(|p| ((top - p) / p) * 100.0);
                headline = Some((ex.clone(), round_e1rm_display(*top), delta));
            }
        }
        derived.insert(
            s.session_id.clone(),
            SessionDerived {
                names: o.names.clone(), set_count: o.set_count, volume_kg: o.volume_kg, hard_sets: o.hard_sets, rir_avg: o.rir_avg, headline,
                pr_count: 0, media_count: st.media.get(&s.session_id).copied().unwrap_or(0),
            },
        );
    }
    for e in st.ev_by_ex.values().flatten() {
        if let Some(d) = derived.get_mut(&e.session_id) {
            d.pr_count += 1;
        }
    }
    Idx { version: st.core.version, history, derived, events: st.ev_by_ex.clone() }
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
    let after = cursor.and_then(parse_cursor);
    let mut rows = Vec::with_capacity(limit);
    let mut more = false;
    for h in ix.history.iter().rev() {
        let Some(s) = src.session(&h.session_id) else { continue };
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
    Ok(HistoryPage { rows, next_cursor, total: src.sessions().len() as i64 })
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
        let Some(ex) = src.exercise_any(&b.exercise_id) else { continue };
        let sets = src.sets_of_block(&b.id);
        let prs: Vec<PrHit> = ix.events.get(&b.exercise_id).into_iter().flatten().filter(|e| e.session_id == session_id).map(|e| pr_hit(e.pr_type, e.value, e.previous)).collect();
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
            id: b.id.clone(), rest_sec: b.rest_sec, exercise: exercise_lite(src, ex), superset_group: b.superset_group, note: b.note.clone(),
            best_e1rm_kg: work_sets_best_e1rm(&sets), sets: sets.iter().map(|x| logged_set(x)).collect(), prs,
        });
    }
    let conditions = s.condition_values.as_ref().map(|m| m.iter().filter_map(|(k, v)| {
        let met = metric_name(src, k)?;
        Some(ConditionValueOut { metric_id: k.clone(), name: met.name.clone(), unit: met.unit.clone(), value: v.clone() })
    }).collect()).unwrap_or_default();
    let mut media_rows: Vec<_> = src.session_media().iter().filter(|m| m.session_id == session_id).collect();
    media_rows.sort_by_key(|m| m.position);
    let media = media_rows.into_iter().map(|m| SessionMediaOut {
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
