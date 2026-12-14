//! Incremental history core shared by `HistoryIndex` and `progress::Cache`.
//!
//! Keeps the recordsData() equivalent (`RecordsSessionInput[]`, chronological, ties by id) and applies
//! `ViewSource::changes_since` deltas by re-deriving only the touched sessions. Anything the source cannot describe
//! (`None`, or a `Change::Other` such as exercises/prefs/measurements/media) rebuilds in full.
use super::common::record_set;
use super::source::*;
use frog_domain::records::types::{RecordsBlockInput, RecordsSessionInput};
use std::collections::HashSet;
use std::sync::Arc;

#[derive(Default)]
pub struct HistCore {
    pub version: u64,
    pub built: bool,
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
    fn rebuild(&mut self, src: &dyn ViewSource) {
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
        let mut ids: Vec<String> = Vec::new();
        let mut seen: HashSet<String> = HashSet::new();
        for c in changes {
            let id = match c {
                Change::Session { session_id } | Change::Block { session_id, .. } | Change::Set { session_id, .. } => session_id,
                Change::Other => {
                    self.rebuild(src);
                    return Synced::Full;
                }
            };
            if !id.is_empty() && seen.insert(id.clone()) {
                ids.push(id);
            }
        }
        let h = Arc::make_mut(&mut self.history);
        for id in &ids {
            if let Some(i) = h.iter().position(|x| &x.session_id == id) {
                h.remove(i);
            }
            if let Some(s) = src.session(id) {
                let ns = session_input(src, s);
                let at = h.partition_point(|x| key(x) < key(&ns));
                h.insert(at, ns);
            }
        }
        self.version = src.version();
        Synced::Delta(ids)
    }
}
