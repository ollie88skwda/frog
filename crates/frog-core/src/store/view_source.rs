//! `ViewSource` over the SQLite store (WP16). One [`ViewHub`] per store holds the loaded row snapshot plus the
//! long-lived view caches (HistoryIndex, TodayCache, progress::Cache), all keyed on `src.version()`.
//!
//! Change signal (WP17): `attach` listens to the store's change events. Events that name the rows written for the
//! hot tables (sessions, session_exercises, set_logs) are queued as `(table, id)` patches and one [`Change`] per
//! row goes to a bounded ring; `refresh` re-reads just those rows. Everything else (other tables, events without
//! row info, wipe/snapshot/import, ring overflow) bumps a per-table counter, the table reloads whole, and the
//! ring floor moves so `changes_since` returns `None` (views rebuild fully). `version()` counts changes.
use super::db::Store;
use super::error::{EngineError, R};
use super::read::{RowQuery, RowSource};
use crate::views::history::HistoryIndex;
use crate::views::progress;
use crate::views::today::TodayCache;
use crate::views::source::*;
use serde::de::DeserializeOwned;
use serde_json::Value;
use std::collections::{BTreeSet, VecDeque};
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

/// Tables whose rows point at an exercise (see `MemSource::canon_rows`).
const NAMES_LIFT: [&str; 6] = ["session_exercises", "routine_exercises", "metrics", "exercise_favorites", "exercise_prefs", "coach_events"];
const RING_CAP: usize = 4096;
const PENDING_CAP: usize = 8192;
const HOT: [&str; 3] = ["sessions", "session_exercises", "set_logs"];
/// Patches applied before the in-memory indexes are rebuilt (bounds `MemSource`'s own, unused change log).
const REINDEX_EVERY: usize = 4096;

/// Written by the store listener, drained by `refresh`.
#[derive(Default)]
struct Feed {
    version: u64,
    floor: u64,
    log: VecDeque<(u64, Change)>,
    pending: BTreeSet<(String, String)>,
}
impl Feed {
    fn unknown(&mut self) {
        self.version += 1;
        self.floor = self.version;
        self.log.clear();
        self.pending.clear();
    }
}

/// Loaded rows (a `MemSource` for the hash indexes) + the per-table versions it was loaded at.
pub struct SnapshotSource {
    mem: MemSource,
    loaded: [Option<u64>; 18],
    cur: [u64; 18],
    version: u64,
    floor: u64,
    log: VecDeque<(u64, Change)>,
    patched: usize,
}

impl SnapshotSource {
    fn new() -> Self {
        SnapshotSource { mem: MemSource::default(), loaded: [None; 18], cur: [0; 18], version: 0, floor: 0, log: VecDeque::new(), patched: 0 }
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

    fn load_all<T: DeserializeOwned>(store: &Store, table: &str) -> R<Vec<T>> {
        let rows = store.find(&RowQuery::table(table).with_deleted())?;
        rows.into_iter().map(|r| Self::de(table, Value::Object(r))).collect()
    }

    fn invalidate(&mut self) {
        self.loaded = [None; 18];
    }
    fn patch_row(&mut self, store: &Store, table: &str, id: &str) -> R<()> {
        let row = store.get(table, id)?.filter(|r| r.get("deletedAt").map_or(true, Value::is_null));
        let m = &mut self.mem;
        match (table, row) {
            ("sessions", Some(r)) => m.upsert_session(Self::de(table, Value::Object(r))?),
            ("sessions", None) => m.delete_session(id),
            ("session_exercises", Some(r)) => m.upsert_block(Self::de(table, Value::Object(r))?),
            ("session_exercises", None) => m.delete_block(id),
            ("set_logs", Some(r)) => m.upsert_set(Self::de(table, Value::Object(r))?),
            ("set_logs", None) => m.delete_set(id),
            _ => {}
        }
        Ok(())
    }
    fn de<T: DeserializeOwned>(table: &str, v: Value) -> R<T> {
        serde_json::from_value::<T>(v).map_err(|e| {
            let mut x = EngineError::new("INTERNAL", format!("cannot read a {table} row for the views"));
            x.cause = Some(e.to_string());
            x
        })
    }

    /// Brings the snapshot up to date: tables whose counter moved reload whole; queued hot rows are patched by id.
    /// Returns the tables reloaded whole.
    fn refresh(&mut self, store: &Store, cur: [u64; 18], feed: &mut Feed) -> R<Vec<&'static str>> {
        let first = self.loaded.iter().all(|l| l.is_none());
        let mut changed = vec![];
        // exercises first: they decide which rows stand for the same lift, so the tables naming a lift reload with them
        let order = [3usize].into_iter().chain((0..VIEW_TABLES.len()).filter(|i| *i != 3));
        for i in order {
            let t = &VIEW_TABLES[i];
            if self.loaded[i] == Some(cur[i]) {
                continue;
            }
            let m = &mut self.mem;
            match *t {
                "sessions" => m.sessions = Self::load(store, t)?,
                "session_exercises" => m.session_exercises = Self::load(store, t)?,
                "set_logs" => m.set_logs = Self::load(store, t)?,
                "exercises" => {
                    let (live, gone): (Vec<Exercise>, Vec<Exercise>) = Self::load_all::<Exercise>(store, t)?.into_iter().partition(|e| e.deleted_at.is_none());
                    m.exercises = live;
                    m.gone_exercises = gone;
                    if m.merge_copies() {
                        for (j, n) in VIEW_TABLES.iter().enumerate() {
                            if NAMES_LIFT.contains(n) {
                                self.loaded[j] = None;
                            }
                        }
                    }
                }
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
        let pending = std::mem::take(&mut feed.pending);
        if !changed.is_empty() {
            self.mem.canon_rows();
            self.mem.reindex();
            self.patched = 0;
        }
        // rows of tables that were just reloaded whole are already current
        let todo: Vec<_> = pending.iter().filter(|(t, _)| !changed.contains(&t.as_str())).collect();
        for (t, id) in &todo {
            self.patch_row(store, t, id)?;
        }
        self.patched += todo.len();
        if self.patched >= REINDEX_EVERY {
            self.mem.reindex();
            self.patched = 0;
        }
        if first || feed.floor > self.floor {
            self.log.clear();
            self.floor = if first { feed.version } else { feed.floor };
        }
        self.log.extend(feed.log.drain(..).filter(|(v, _)| *v > self.floor));
        while self.log.len() > RING_CAP {
            if let Some((v, _)) = self.log.pop_front() {
                self.floor = v;
            }
        }
        self.cur = cur;
        self.version = feed.version;
        self.mem.version = feed.version;
        Ok(changed)
    }
}

macro_rules! delegate {
    ($($name:ident -> $ret:ty),* $(,)?) => { $(fn $name(&self) -> $ret { self.mem.$name() })* };
}
impl ViewSource for SnapshotSource {
    fn version(&self) -> u64 {
        self.version
    }
    fn changes_since(&self, version: u64) -> Option<Vec<Change>> {
        if version < self.floor {
            return None;
        }
        Some(self.log.iter().filter(|(v, _)| *v > version).map(|(_, c)| c.clone()).collect())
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
    fn exercise_any(&self, id: &str) -> Option<&Exercise> {
        self.mem.exercise_any(id)
    }
    fn stands_in(&self, id: &str) -> bool {
        self.mem.stands_in(id)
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
    feed: Arc<Mutex<Feed>>,
    state: Mutex<ViewState>,
}

impl ViewHub {
    pub fn new() -> Arc<ViewHub> {
        Arc::new(ViewHub {
            counters: Arc::new(Counters::default()),
            feed: Arc::new(Mutex::new(Feed::default())),
            state: Mutex::new(ViewState { src: SnapshotSource::new(), hist: HistoryIndex::new(), today: TodayCache::new(), prog: progress::Cache::new() }),
        })
    }
    /// Subscribes to the store's change events (counters for whole-table reloads, the feed for row patches).
    pub fn attach(&self, store: &Store) {
        let (c, feed) = (self.counters.clone(), self.feed.clone());
        store.on_change(Arc::new(move |ev| {
            let mut f = feed.lock().unwrap_or_else(|p| p.into_inner());
            let Some(rows) = &ev.rows else {
                c.bump(&ev.tables);
                f.unknown();
                return;
            };
            let other: Vec<String> = ev.tables.iter().filter(|t| !HOT.contains(&t.as_str())).cloned().collect();
            c.bump(&other);
            for (t, id) in rows.iter().filter(|(t, _)| HOT.contains(&t.as_str())) {
                f.pending.insert((t.clone(), id.clone()));
            }
            let mut changes = ev.changes.clone();
            if changes.is_empty() {
                changes.push(Change::Other);
            }
            if f.pending.len() > PENDING_CAP {
                let hot: Vec<String> = HOT.iter().map(|t| t.to_string()).collect();
                c.bump(&hot);
                f.unknown();
                return;
            }
            for ch in changes {
                f.version += 1;
                let v = f.version;
                f.log.push_back((v, ch));
            }
            while f.log.len() > RING_CAP {
                if let Some((v, _)) = f.log.pop_front() {
                    f.floor = v;
                }
            }
        }));
    }
    pub fn table_versions(&self) -> [u64; 18] {
        self.counters.snapshot()
    }
    /// Refreshes the snapshot (feed and counters read BEFORE loading, so a racing write only causes one redundant
    /// patch/reload) and returns the locked state.
    pub fn lock(&self, store: &Store) -> R<MutexGuard<'_, ViewState>> {
        let mut g = self.state.lock().unwrap_or_else(|p| p.into_inner());
        let (cur, mut taken) = {
            let mut f = self.feed.lock().unwrap_or_else(|p| p.into_inner());
            let cur = self.counters.snapshot();
            (cur, Feed { version: f.version, floor: f.floor, log: std::mem::take(&mut f.log), pending: std::mem::take(&mut f.pending) })
        };
        let res = g.src.refresh(store, cur, &mut taken);
        if res.is_err() {
            g.src.invalidate(); // a failed refresh must not lose patches: the next call reloads everything
        }
        res?;
        Ok(g)
    }
}
