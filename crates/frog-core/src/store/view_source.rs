//! `ViewSource` over the SQLite store (WP16). One [`ViewHub`] per store holds the loaded row snapshot plus the
//! long-lived view caches (HistoryIndex, TodayCache, progress::Cache), all keyed on `src.version()`.
//!
//! Change signal: `attach` listens to the store's change events and bumps one counter **per table** (`"*"` bumps
//! all). The snapshot reloads only the tables whose counter moved (a set.log reloads `set_logs` alone), and
//! `version()` is the sum of the counters. A per-table signal for the incremental HistoryIndex is
//! [`ViewHub::table_versions`] / `SnapshotSource::table_version`.
use super::db::Store;
use super::error::{EngineError, R};
use super::read::{RowQuery, RowSource};
use crate::views::history::HistoryIndex;
use crate::views::progress;
use crate::views::today::TodayCache;
use crate::views::source::*;
use serde::de::DeserializeOwned;
use serde_json::Value;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};

/// Tables the views read, in a fixed order (index = counter slot).
pub const VIEW_TABLES: [&str; 18] = [
    "sessions", "session_exercises", "set_logs", "exercises", "machines", "metrics", "tracked_conditions", "exercise_favorites",
    "exercise_prefs", "routine_folders", "routines", "routine_exercises", "routine_sets", "programs", "measurements", "user_prefs",
    "coach_events", "session_media",
];

#[derive(Default)]
pub struct Counters {
    tables: [AtomicU64; 18],
    star: AtomicU64,
}
impl Counters {
    pub fn bump(&self, tables: &[String]) {
        for t in tables {
            if t == "*" {
                self.star.fetch_add(1, Ordering::SeqCst);
            } else if let Some(i) = VIEW_TABLES.iter().position(|x| x == t) {
                self.tables[i].fetch_add(1, Ordering::SeqCst);
            }
        }
    }
    pub fn snapshot(&self) -> [u64; 18] {
        let s = self.star.load(Ordering::SeqCst);
        let mut out = [0u64; 18];
        for (i, c) in self.tables.iter().enumerate() {
            out[i] = c.load(Ordering::SeqCst) + s;
        }
        out
    }
}

/// Loaded rows (a `MemSource` for the hash indexes) + the per-table versions it was loaded at.
pub struct SnapshotSource {
    mem: MemSource,
    loaded: [Option<u64>; 18],
    cur: [u64; 18],
}

impl SnapshotSource {
    fn new() -> Self {
        SnapshotSource { mem: MemSource::default(), loaded: [None; 18], cur: [0; 18] }
    }
    /// Version of one table (bumps when that table changes).
    pub fn table_version(&self, table: &str) -> u64 {
        VIEW_TABLES.iter().position(|t| *t == table).map_or(0, |i| self.cur[i])
    }
    /// Tables reloaded by the last `refresh` (for tests / the incremental index).
    fn load<T: DeserializeOwned>(store: &Store, table: &str) -> R<Vec<T>> {
        let rows = store.find(&RowQuery::table(table))?;
        rows.into_iter()
            .map(|r| {
                serde_json::from_value::<T>(Value::Object(r)).map_err(|e| {
                    let mut x = EngineError::new("INTERNAL", format!("cannot read a {table} row for the views"));
                    x.cause = Some(e.to_string());
                    x
                })
            })
            .collect()
    }

    /// Reloads every table whose counter moved since the last refresh. Returns the names reloaded.
    pub fn refresh(&mut self, store: &Store, cur: [u64; 18]) -> R<Vec<&'static str>> {
        let mut changed = vec![];
        for (i, t) in VIEW_TABLES.iter().enumerate() {
            if self.loaded[i] == Some(cur[i]) {
                continue;
            }
            let m = &mut self.mem;
            match *t {
                "sessions" => m.sessions = Self::load(store, t)?,
                "session_exercises" => m.session_exercises = Self::load(store, t)?,
                "set_logs" => m.set_logs = Self::load(store, t)?,
                "exercises" => m.exercises = Self::load(store, t)?,
                "machines" => m.machines = Self::load(store, t)?,
                "metrics" => m.metrics = Self::load(store, t)?,
                "tracked_conditions" => m.tracked_conditions = Self::load(store, t)?,
                "exercise_favorites" => m.favorites = Self::load(store, t)?,
                "exercise_prefs" => m.exercise_prefs = Self::load(store, t)?,
                "routine_folders" => m.routine_folders = Self::load(store, t)?,
                "routines" => m.routines = Self::load(store, t)?,
                "routine_exercises" => m.routine_exercises = Self::load(store, t)?,
                "routine_sets" => m.routine_sets = Self::load(store, t)?,
                "programs" => m.programs = Self::load(store, t)?,
                "measurements" => m.measurements = Self::load(store, t)?,
                "user_prefs" => m.prefs = Self::load::<UserPrefs>(store, t)?.into_iter().next(),
                "coach_events" => m.coach_events = Self::load(store, t)?,
                "session_media" => m.session_media = Self::load(store, t)?,
                _ => {}
            }
            self.loaded[i] = Some(cur[i]);
            changed.push(*t);
        }
        if !changed.is_empty() {
            self.mem.reindex();
        }
        self.cur = cur;
        self.mem.version = cur.iter().sum();
        Ok(changed)
    }
}

macro_rules! delegate {
    ($($name:ident -> $ret:ty),* $(,)?) => { $(fn $name(&self) -> $ret { self.mem.$name() })* };
}
impl ViewSource for SnapshotSource {
    fn version(&self) -> u64 {
        self.mem.version
    }
    delegate! {
        user_prefs -> Option<&UserPrefs>, sessions -> &[Session], session_exercises -> &[SessionExercise], set_logs -> &[SetLog],
        exercises -> &[Exercise], machines -> &[Machine], metrics -> &[Metric], tracked_conditions -> &[TrackedCondition],
        favorites -> &[ExerciseFavorite], exercise_prefs -> &[ExercisePref], routine_folders -> &[RoutineFolder], routines -> &[Routine],
        routine_exercises -> &[RoutineExercise], routine_sets -> &[RoutineSet], programs -> &[Program], measurements -> &[Measurement],
        coach_events -> &[CoachEvent], session_media -> &[SessionMedia],
    }
    fn session(&self, id: &str) -> Option<&Session> {
        self.mem.session(id)
    }
    fn exercise(&self, id: &str) -> Option<&Exercise> {
        self.mem.exercise(id)
    }
    fn block(&self, id: &str) -> Option<&SessionExercise> {
        self.mem.block(id)
    }
    fn blocks_of_session(&self, id: &str) -> Vec<&SessionExercise> {
        self.mem.blocks_of_session(id)
    }
    fn blocks_of_exercise(&self, id: &str) -> Vec<&SessionExercise> {
        self.mem.blocks_of_exercise(id)
    }
    fn sets_of_block(&self, id: &str) -> Vec<&SetLog> {
        self.mem.sets_of_block(id)
    }
    fn routine_exercises_of(&self, id: &str) -> Vec<&RoutineExercise> {
        self.mem.routine_exercises_of(id)
    }
    fn routine_sets_of(&self, id: &str) -> Vec<&RoutineSet> {
        self.mem.routine_sets_of(id)
    }
}

/// Everything a view call needs, behind one lock (the progress cache uses `Rc`, so it can't be shared bare).
pub struct ViewState {
    pub src: SnapshotSource,
    pub hist: HistoryIndex,
    pub today: TodayCache,
    pub prog: progress::Cache,
}
// SAFETY: `progress::Cache` holds `Rc`s that never leave this struct: every access goes through the `ViewHub` mutex
// and the `Rc`s handed out by the cache are dropped before the guard is released.
unsafe impl Send for ViewState {}

pub struct ViewHub {
    pub counters: Arc<Counters>,
    state: Mutex<ViewState>,
}

impl ViewHub {
    pub fn new() -> Arc<ViewHub> {
        Arc::new(ViewHub {
            counters: Arc::new(Counters::default()),
            state: Mutex::new(ViewState { src: SnapshotSource::new(), hist: HistoryIndex::new(), today: TodayCache::new(), prog: progress::Cache::new() }),
        })
    }
    /// Subscribes the version counters to the store's change events.
    pub fn attach(&self, store: &Store) {
        let c = self.counters.clone();
        store.on_change(Arc::new(move |ev| c.bump(&ev.tables)));
    }
    pub fn table_versions(&self) -> [u64; 18] {
        self.counters.snapshot()
    }
    /// Refreshes the snapshot (version read BEFORE loading, so a racing write only causes one extra reload) and
    /// returns the locked state.
    pub fn lock(&self, store: &Store) -> R<MutexGuard<'_, ViewState>> {
        let cur = self.counters.snapshot();
        let mut g = self.state.lock().unwrap_or_else(|p| p.into_inner());
        g.src.refresh(store, cur)?;
        Ok(g)
    }
}
