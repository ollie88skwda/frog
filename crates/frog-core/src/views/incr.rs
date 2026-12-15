//! Incremental history core shared by `HistoryIndex` and `progress::Cache`.
//!
//! Keeps the recordsData() equivalent (`RecordsSessionInput[]`, chronological, ties by id) and applies
//! `ViewSource::changes_since` deltas by re-deriving only the touched sessions. Anything the source cannot describe
//! (`None`, or a `Change::Other` such as exercises/prefs/measurements/media) rebuilds in full.
use super::common::record_set;
use super::source::*;
use frog_domain::records::types::{RecordsBlockInput, RecordsSessionInput};
use frog_domain::coach::types::CoachSession;
use std::collections::HashSet;
use std::sync::Arc;

pub type CoachBuilder = fn(&dyn ViewSource, &Session) -> CoachSession;

struct CoachSlot {
    key: usize,
    build: CoachBuilder,
    /// Chronological by (startedAt, id); `None` while lent out.
    sessions: Option<Vec<CoachSession>>,
}

#[derive(Default)]
pub struct HistCore {
    /// Bumped once per sync that changed something; `dirty_since` is relative to it.
    pub gen: u64,
    dirty: std::collections::VecDeque<(u64, Option<Vec<String>>)>,
    pub version: u64,
    pub built: bool,
    /// Coach input sessions per builder variant (kept in step with `history`; lent out via `take_coach`).
    coach: Vec<CoachSlot>,
    /// Chronological by (startedAt, id). `Arc` so readers can hold a snapshot while the next write edits in place.
    pub history: Arc<Vec<RecordsSessionInput>>,
}

pub fn session_input(src: &dyn ViewSource, s: &Session) -> RecordsSessionInput {
    let exercises = src
        .blocks_of_session(&s.id)
        .iter()
        .map(|b| {
            let ty = src.exercise(&b.exercise_id).map(|e| e.exercise_type.clone()).unwrap_or_else(|| "weight_reps".into());
            RecordsBlockInput { exercise_id: b.exercise_id.clone(), exercise_type: ty, sets: src.sets_of_block(&b.id).into_iter().map(record_set).collect() }
        })
        .collect();
    RecordsSessionInput { session_id: s.id.clone(), started_at: s.started_at, ended_at: s.ended_at, paused_ms: Some(s.paused_ms), exercises }
}

pub trait Header { fn clone_header(&self) -> RecordsSessionInput; }
impl Header for RecordsSessionInput {
    fn clone_header(&self) -> RecordsSessionInput {
        RecordsSessionInput { session_id: self.session_id.clone(), started_at: self.started_at, ended_at: self.ended_at, paused_ms: self.paused_ms, exercises: vec![] }
    }
}

fn key(s: &RecordsSessionInput) -> (i64, &str) {
    (s.started_at, s.session_id.as_str())
}

const DIRTY_LOG: usize = 256;

/// What `sync` did.
pub enum Synced {
    /// Nothing changed.
    Same,
    /// Only these session ids were re-derived (inserted, replaced or removed).
    Delta(Vec<String>),
    /// Rebuilt from scratch (first build, unknown/unsupported change).
    Full,
}

impl HistCore {
    fn mark(&mut self, d: Option<Vec<String>>) {
        self.gen += 1;
        self.dirty.push_back((self.gen, d));
        if self.dirty.len() > DIRTY_LOG {
            self.dirty.pop_front();
        }
    }
    /// Exercise ids whose history changed after generation `since`; `None` = anything may have changed.
    pub fn dirty_since(&self, since: u64) -> Option<HashSet<String>> {
        if since == self.gen {
            return Some(HashSet::new());
        }
        if self.dirty.front().map_or(true, |(g, _)| *g > since + 1) {
            return None;
        }
        let mut out = HashSet::new();
        for (g, d) in &self.dirty {
            if *g > since {
                out.extend(d.as_ref()?.iter().cloned());
            }
        }
        Some(out)
    }
    /// Lend out the coach sessions for builder `key` (built on first use, then maintained by `sync`). Give them back
    /// with `put_coach` so later writes patch them by delta.
    pub fn take_coach(&mut self, src: &dyn ViewSource, key: usize, build: CoachBuilder) -> Vec<CoachSession> {
        if let Some(sl) = self.coach.iter_mut().find(|s| s.key == key) {
            if let Some(v) = sl.sessions.take() {
                return v;
            }
        } else {
            self.coach.push(CoachSlot { key, build, sessions: None });
        }
        let mut v: Vec<CoachSession> = src.sessions().iter().map(|s| build(src, s)).collect();
        v.sort_by(|a, b| a.started_at.partial_cmp(&b.started_at).unwrap_or(std::cmp::Ordering::Equal).then_with(|| a.id.cmp(&b.id)));
        v
    }
    pub fn put_coach(&mut self, key: usize, sessions: Vec<CoachSession>) {
        if let Some(sl) = self.coach.iter_mut().find(|s| s.key == key) {
            sl.sessions = Some(sessions);
        }
    }
    fn rebuild(&mut self, src: &dyn ViewSource) {
        self.coach.clear();
        self.mark(None);
        let mut h: Vec<RecordsSessionInput> = src.sessions().iter().map(|s| session_input(src, s)).collect();
        h.sort_by(|a, b| key(a).cmp(&key(b)));
        self.history = Arc::new(h);
        self.version = src.version();
        self.built = true;
    }

    pub fn sync(&mut self, src: &dyn ViewSource) -> Synced {
        if self.built && self.version == src.version() {
            return Synced::Same;
        }
        let changes = if self.built { src.changes_since(self.version) } else { None };
        let Some(changes) = changes else {
            self.rebuild(src);
            return Synced::Full;
        };
        let mut session_row_changed = false;
        // sessions with a block row change (planned targets, order, exercise swap): every exercise in them is dirty;
        // sessions with only set changes: just the exercises whose sets differ
        let mut block_changed: HashSet<String> = HashSet::new();
        let mut ids: Vec<String> = Vec::new();
        let mut seen: HashSet<String> = HashSet::new();
        for c in changes {
            let id = match c {
                Change::Session { session_id } => {
                    session_row_changed = true;
                    session_id
                }
                Change::Block { session_id, .. } => {
                    block_changed.insert(session_id.clone());
                    session_id
                }
                Change::Set { session_id, .. } => session_id,
                Change::Other => {
                    self.rebuild(src);
                    return Synced::Full;
                }
            };
            if !id.is_empty() && seen.insert(id.clone()) {
                ids.push(id);
            }
        }
        let mut dirty: HashSet<String> = HashSet::new();
        let h = Arc::make_mut(&mut self.history);
        for id in &ids {
            let old = h.iter().position(|x| &x.session_id == id).map(|i| h.remove(i));
            let new = src.session(id).map(|s| session_input(src, s));
            let (old_b, new_b) = (old.as_ref().map(|o| &o.exercises[..]).unwrap_or(&[]), new.as_ref().map(|n| &n.exercises[..]).unwrap_or(&[]));
            if block_changed.contains(id) || old.is_none() || new.is_none() {
                dirty.extend(old_b.iter().chain(new_b.iter()).map(|b| b.exercise_id.clone()));
            } else {
                for b in old_b.iter().chain(new_b.iter()) {
                    let same = |v: &[RecordsBlockInput]| v.iter().filter(|x| x.exercise_id == b.exercise_id).cloned().collect::<Vec<_>>();
                    if same(old_b) != same(new_b) {
                        dirty.insert(b.exercise_id.clone());
                    }
                }
            }
            if let Some(ns) = new {
                let at = h.partition_point(|x| key(x) < key(&ns));
                h.insert(at, ns);
            }
        }
        for sl in &mut self.coach {
            let Some(cs) = sl.sessions.as_mut() else { continue };
            for id in &ids {
                if let Some(i) = cs.iter().position(|x| &x.id == id) {
                    cs.remove(i);
                }
                if let Some(s) = src.session(id) {
                    let n = (sl.build)(src, s);
                    let at = cs.partition_point(|x| (x.started_at, x.id.as_str()) < (n.started_at, n.id.as_str()));
                    cs.insert(at, n);
                }
            }
        }
        self.version = src.version();
        // a session row edit (finish, conditions, start time) can move coach readiness/gap inputs of any exercise
        self.mark(if session_row_changed { None } else { Some(dirty.into_iter().collect()) });
        Synced::Delta(ids)
    }
}

/// Per-exercise coach results kept across writes. An entry is reused only while (a) no write touched that exercise
/// (`HistCore::dirty_since`), and (b) the stamp (as-of minute, tz, active-session fingerprint) and the exercise's plan
/// slot are unchanged; any non-session write clears everything.
#[derive(Default)]
pub struct CoachMemo {
    seen_gen: u64,
    stamp: String,
    entries: std::collections::HashMap<String, Entry>,
}
struct Entry {
    plan: String,
    eval: Option<frog_domain::coach::evaluate::ExerciseEval>,
    base: Option<Option<f64>>,
}
pub struct MemoView<'a> {
    memo: &'a mut CoachMemo,
    plan: &'a dyn Fn(&str) -> String,
}
impl CoachMemo {
    /// Prepare for an evaluation: drop what the writes since the last call (and a changed `stamp`) invalidated.
    pub fn begin<'a>(&'a mut self, core: &HistCore, stamp: String, plan: &'a dyn Fn(&str) -> String) -> MemoView<'a> {
        match core.dirty_since(self.seen_gen) {
            Some(d) if stamp == self.stamp => {
                for id in d {
                    self.entries.remove(&id);
                }
            }
            _ => self.entries.clear(),
        }
        self.seen_gen = core.gen;
        self.stamp = stamp;
        MemoView { memo: self, plan }
    }
}
impl frog_domain::coach::evaluate::ExerciseMemo for MemoView<'_> {
    fn exercise(&mut self, id: &str, compute: &dyn Fn() -> Option<frog_domain::coach::evaluate::ExerciseEval>) -> Option<frog_domain::coach::evaluate::ExerciseEval> {
        let plan = (self.plan)(id);
        if let Some(e) = self.memo.entries.get(id) {
            if e.plan == plan {
                return e.eval.clone();
            }
        }
        let eval = compute();
        self.memo.entries.insert(id.to_string(), Entry { plan, eval: eval.clone(), base: None });
        eval
    }
    fn base_load(&mut self, id: &str, compute: &dyn Fn() -> Option<f64>) -> Option<f64> {
        if let Some(b) = self.memo.entries.get(id).and_then(|e| e.base) {
            return b;
        }
        let v = compute();
        if let Some(e) = self.memo.entries.get_mut(id) {
            e.base = Some(v);
        }
        v
    }
}

/// Everything besides per-exercise history that a coach evaluation depends on (minute-quantised clock like the
/// today cache, zone, and the active session's identity and block list).
pub fn coach_stamp(input: &frog_domain::coach::types::CoachInput) -> String {
    let cur = input.current_session_id.as_ref().and_then(|id| input.sessions.iter().find(|s| &s.id == id));
    let ids: Vec<&str> = cur.map(|c| c.exercises.iter().map(|e| e.exercise_id.as_str()).collect()).unwrap_or_default();
    format!("{}|{:?}|{:?}|{:?}", (input.as_of / 60_000.0).floor(), input.prefs.as_ref().map(|p| (&p.tz_id, p.tz_offset_min, p.enabled)), cur.map(|c| (&c.id, c.started_at.to_bits())), ids)
}

/// Plan slot of an exercise, as a comparable string.
pub fn plan_key(input: &frog_domain::coach::types::CoachInput, id: &str) -> String {
    input.plan.as_ref().and_then(|p| p.iter().find(|s| s.exercise_id == id)).map(|s| format!("{:?}", s.planned)).unwrap_or_default()
}
