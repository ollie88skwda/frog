//! Read trait the view models compute from, plus row types and an in-memory implementation.
//!
//! Contract (WP4): the integrator implements `ViewSource` over WP1's store (`store/read.rs`).
//! Every method returns LIVE rows only (`deletedAt == null`), for the signed-in owner, and `version()`
//! bumps on any write (view caches key on it). Slice accessors are whole tables in any order; the
//! indexed helpers have linear default impls so a thin source works, and `MemSource` overrides them
//! with hash indexes. Row shapes mirror `apps/mobile/src/engine/types.ts` (camelCase JSON).
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::collections::HashMap;

pub type Json = Value;
pub type JsonMap = Map<String, Value>;

macro_rules! row {
    ($(#[$m:meta])* pub struct $n:ident { $($(#[$fm:meta])* pub $f:ident : $t:ty),* $(,)? }) => {
        $(#[$m])*
        #[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
        #[serde(rename_all = "camelCase", default)]
        pub struct $n { $($(#[$fm])* pub $f: $t),* }
    };
}

row! { pub struct Exercise {
    pub id: String, pub created_at: i64, pub updated_at: i64, pub deleted_at: Option<i64>,
    pub owner_id: Option<String>, pub created_by: Option<String>, pub name: String, pub tags: Option<Vec<String>>,
    pub is_custom: bool, pub machine_id: Option<String>, pub joint_actions: Option<Vec<String>>,
    pub muscle_targets: Option<Vec<Json>>, pub image_url: Option<String>, pub exercise_type: String,
    pub equipment: Option<String>, pub instructions: Option<Vec<String>>, pub image_urls: Option<Vec<String>>,
    pub mechanic: Option<String>, pub movement_pattern: Option<String>, pub laterality: Option<String>,
    pub default_reps_min: Option<f64>, pub default_reps_max: Option<f64>, pub default_rest_sec: Option<f64>,
    pub notes: Option<String>, pub aliases: Option<Vec<String>>, pub media_path: Option<String>, pub media_type: Option<String>,
    pub is_compound: Option<bool>,
} }
row! { pub struct MachineSetting { pub label: String, pub value: Option<f64>, pub photo_path: Option<String> } }
row! { pub struct Machine {
    pub id: String, pub created_at: i64, pub updated_at: i64, pub deleted_at: Option<i64>,
    pub name: String, pub brand: Option<String>, pub catalog_key: Option<String>,
    pub settings: Option<Vec<MachineSetting>>, pub notes: Option<String>, pub photo_path: Option<String>,
} }
row! { pub struct Metric {
    pub id: String, pub created_at: i64, pub updated_at: i64, pub deleted_at: Option<i64>,
    pub owner_id: Option<String>, pub name: String, #[serde(rename = "type")] pub kind: String, pub scope: String,
    pub unit: Option<String>, pub exercise_ids: Option<Vec<String>>,
} }
row! { pub struct TrackedCondition {
    pub id: String, pub created_at: i64, pub updated_at: i64, pub deleted_at: Option<i64>,
    pub metric_id: String, pub tracked: bool, pub position: Option<i64>,
} }
row! { pub struct ExerciseFavorite { pub id: String, pub updated_at: i64, pub deleted_at: Option<i64>, pub exercise_id: String, pub favorite: bool } }
row! { pub struct ExercisePref {
    pub id: String, pub updated_at: i64, pub deleted_at: Option<i64>, pub exercise_id: String,
    pub weight_unit: Option<String>, pub generator_excluded: bool,
} }
row! { pub struct Session {
    pub id: String, pub created_at: i64, pub updated_at: i64, pub deleted_at: Option<i64>,
    pub title: Option<String>, pub started_at: i64, pub ended_at: Option<i64>,
    pub condition_values: Option<JsonMap>, pub notes: Option<String>, pub routine_id: Option<String>,
    pub paused_ms: i64, pub share_slug: Option<String>,
} }
row! { pub struct SessionExercise {
    pub id: String, pub created_at: i64, pub updated_at: i64, pub deleted_at: Option<i64>,
    pub session_id: String, pub exercise_id: String, pub order_index: i64, pub superset_group: Option<i64>,
    pub rest_sec: Option<f64>, pub note: Option<String>, pub routine_exercise_id: Option<String>,
    pub planned_reps_min: Option<f64>, pub planned_reps_max: Option<f64>, pub planned_rir_min: Option<f64>,
    pub planned_rir_max: Option<f64>, pub planned_sets: Option<f64>, pub planned_load_kg: Option<f64>,
    pub planned_first_set_max: Option<bool>, pub planned_is_deload: Option<bool>,
    pub prescription_rule_id: Option<String>, pub snapshot_source: Option<String>,
} }
row! { pub struct SetLog {
    pub id: String, pub created_at: i64, pub updated_at: i64, pub deleted_at: Option<i64>,
    pub session_exercise_id: String, pub set_no: i64, pub set_type: String,
    pub weight_kg: Option<f64>, pub reps: Option<f64>, pub duration_sec: Option<f64>, pub distance_m: Option<f64>,
    pub rir: Option<f64>, pub rir_min: Option<f64>, pub rir_max: Option<f64>, pub rpe: Option<f64>,
    pub note: Option<String>, pub rest_sec: Option<f64>, pub metric_values: Option<JsonMap>,
    pub completed: bool, pub side: Option<String>, pub planned_rir_min: Option<f64>, pub planned_rir_max: Option<f64>,
} }
row! { pub struct RoutineFolder { pub id: String, pub updated_at: i64, pub deleted_at: Option<i64>, pub name: String, pub position: i64 } }
row! { pub struct Routine {
    pub id: String, pub created_at: i64, pub updated_at: i64, pub deleted_at: Option<i64>,
    pub name: String, pub folder_id: Option<String>, pub position: i64, pub description: Option<String>,
} }
row! { pub struct RoutineExercise {
    pub id: String, pub created_at: i64, pub updated_at: i64, pub deleted_at: Option<i64>,
    pub routine_id: String, pub exercise_id: String, pub order_index: i64, pub superset_group: Option<i64>,
    pub rest_sec: Option<f64>, pub note: Option<String>, pub rep_class: Option<String>,
} }
row! { pub struct RoutineSet {
    pub id: String, pub created_at: i64, pub updated_at: i64, pub deleted_at: Option<i64>,
    pub routine_exercise_id: String, pub set_no: i64, pub set_type: String,
    pub target_weight_kg: Option<f64>, pub target_reps: Option<f64>, pub target_reps_max: Option<f64>,
    pub target_duration_sec: Option<f64>, pub target_distance_m: Option<f64>,
    pub target_rir_min: Option<f64>, pub target_rir_max: Option<f64>, pub laterality: Option<String>,
} }
row! { pub struct Program {
    pub id: String, pub created_at: i64, pub updated_at: i64, pub deleted_at: Option<i64>,
    pub source: String, pub library_key: Option<String>, pub config: Option<JsonMap>,
    pub folder_id: Option<String>, pub active: bool,
} }
row! { pub struct Measurement {
    pub id: String, pub created_at: i64, pub updated_at: i64, pub deleted_at: Option<i64>,
    pub measured_on: String, pub photo_path: Option<String>,
    pub bodyweight_kg: Option<f64>, pub bodyfat_pct: Option<f64>, pub neck_cm: Option<f64>, pub shoulders_cm: Option<f64>,
    pub chest_cm: Option<f64>, pub waist_cm: Option<f64>, pub abdomen_cm: Option<f64>, pub hips_cm: Option<f64>,
    pub bicep_l_cm: Option<f64>, pub bicep_r_cm: Option<f64>, pub forearm_l_cm: Option<f64>, pub forearm_r_cm: Option<f64>,
    pub thigh_l_cm: Option<f64>, pub thigh_r_cm: Option<f64>, pub calf_l_cm: Option<f64>, pub calf_r_cm: Option<f64>,
} }
row! { pub struct UserPrefs {
    pub id: String, pub updated_at: i64, pub deleted_at: Option<i64>,
    pub include_warmups_in_stats: Option<bool>, pub default_rest_sec: Option<f64>, pub previous_values_scope: Option<String>,
    pub body_diagram: Option<String>, pub plate_config: Option<Json>, pub display_name: Option<String>, pub bio: Option<String>,
    pub goal: Option<String>, pub training_status: Option<String>, pub exercise_grouping: Option<String>,
    pub coach_enabled: Option<bool>, pub coach_rules_off: Option<Vec<String>>, pub show_evidence_labels: Option<bool>,
    pub hard_set_rir_max: Option<f64>, pub weight_unit: Option<String>, pub distance_unit: Option<String>,
    pub measurement_unit: Option<String>,
} }
row! { pub struct CoachEvent {
    pub id: String, pub created_at: i64, pub updated_at: i64, pub deleted_at: Option<i64>,
    pub suggestion_id: String, pub rule_id: String, pub exercise_id: Option<String>, pub session_id: Option<String>,
    pub state: String, pub scope: Option<String>, pub payload: Option<JsonMap>,
} }
row! { pub struct SessionMedia {
    pub id: String, pub created_at: i64, pub updated_at: i64, pub deleted_at: Option<i64>,
    pub session_id: String, pub path: String, pub position: i64, pub media_type: String,
} }

/// Per-call environment (the engine passes `boot` values plus its clock).
#[derive(Debug, Clone)]
pub struct ViewEnv {
    pub now: i64,
    pub tz: frog_domain::tz::Tz,
    /// 0 = Sunday ... 6 = Saturday.
    pub first_weekday: i64,
}

/// One committed write, as reported by [`ViewSource::changes_since`]. Ids are of the row written (insert, update,
/// soft delete or cascade delete alike). Parent ids are what the row pointed at at write time, so a delete can
/// still be attributed to its session.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Change {
    /// A `sessions` row.
    Session { session_id: String },
    /// A `sessionExercises` row (block) and its owning session.
    Block { block_id: String, session_id: String },
    /// A `setLogs` row, its block and the block's session.
    Set { block_id: String, session_id: String },
    /// Any other table (exercises, measurements, prefs, media, routines, coach events, ...): views fall back to
    /// a full rebuild of whatever depends on them.
    Other,
}

pub trait ViewSource {
    /// Bumps on any write; derived caches key on it.
    fn version(&self) -> u64;

    /// Writes committed after `version` up to and including `self.version()`, oldest first, so caches can
    /// update by delta. `None` = unknown (snapshot, import, wipe, sign-out, log truncated, or not supported):
    /// caches rebuild fully. Default `None` keeps a thin source correct.
    fn changes_since(&self, _version: u64) -> Option<Vec<Change>> {
        None
    }

    fn user_prefs(&self) -> Option<&UserPrefs>;
    fn sessions(&self) -> &[Session];
    fn session_exercises(&self) -> &[SessionExercise];
    fn set_logs(&self) -> &[SetLog];
    fn exercises(&self) -> &[Exercise];
    fn machines(&self) -> &[Machine];
    fn metrics(&self) -> &[Metric];
    fn tracked_conditions(&self) -> &[TrackedCondition];
    fn favorites(&self) -> &[ExerciseFavorite];
    fn exercise_prefs(&self) -> &[ExercisePref];
    fn routine_folders(&self) -> &[RoutineFolder];
    fn routines(&self) -> &[Routine];
    fn routine_exercises(&self) -> &[RoutineExercise];
    fn routine_sets(&self) -> &[RoutineSet];
    fn programs(&self) -> &[Program];
    fn measurements(&self) -> &[Measurement];
    fn coach_events(&self) -> &[CoachEvent];
    fn session_media(&self) -> &[SessionMedia];

    // ── indexed helpers (override for speed) ───────────────────────────────
    fn session(&self, id: &str) -> Option<&Session> {
        self.sessions().iter().find(|s| s.id == id)
    }
    fn exercise(&self, id: &str) -> Option<&Exercise> {
        self.exercises().iter().find(|e| e.id == id)
    }
    /// Exercise by id including soft-deleted ones: history, routines and open sessions keep showing the name of an exercise deleted later.
    fn exercise_any(&self, id: &str) -> Option<&Exercise> {
        self.exercise(id)
    }
    /// True when this exercise is the user's own copy standing in for the built-in it was made from.
    fn stands_in(&self, _id: &str) -> bool {
        false
    }
    fn block(&self, id: &str) -> Option<&SessionExercise> {
        self.session_exercises().iter().find(|b| b.id == id)
    }
    /// Blocks of a session, ordered by `orderIndex`.
    fn blocks_of_session(&self, session_id: &str) -> Vec<&SessionExercise> {
        let mut v: Vec<&SessionExercise> = self.session_exercises().iter().filter(|b| b.session_id == session_id).collect();
        v.sort_by_key(|b| b.order_index);
        v
    }
    /// Every block of an exercise (any order, any session).
    fn blocks_of_exercise(&self, exercise_id: &str) -> Vec<&SessionExercise> {
        self.session_exercises().iter().filter(|b| b.exercise_id == exercise_id).collect()
    }
    /// Sets of a block, ordered by (`setNo`, side left before right, `createdAt`).
    fn sets_of_block(&self, block_id: &str) -> Vec<&SetLog> {
        let mut v: Vec<&SetLog> = self.set_logs().iter().filter(|s| s.session_exercise_id == block_id).collect();
        v.sort_by(|a, b| a.set_no.cmp(&b.set_no).then_with(|| side_rank(&a.side).cmp(&side_rank(&b.side))).then(a.created_at.cmp(&b.created_at)));
        v
    }
    fn routine_exercises_of(&self, routine_id: &str) -> Vec<&RoutineExercise> {
        let mut v: Vec<&RoutineExercise> = self.routine_exercises().iter().filter(|r| r.routine_id == routine_id).collect();
        v.sort_by_key(|r| r.order_index);
        v
    }
    fn routine_sets_of(&self, routine_exercise_id: &str) -> Vec<&RoutineSet> {
        let mut v: Vec<&RoutineSet> = self.routine_sets().iter().filter(|r| r.routine_exercise_id == routine_exercise_id).collect();
        v.sort_by_key(|r| r.set_no);
        v
    }
}

pub fn side_rank(s: &Option<String>) -> u8 {
    match s.as_deref() {
        Some("left") => 0,
        Some("right") => 1,
        _ => 0,
    }
}

/// Fixture/in-memory source: owns all rows and builds hash indexes on `reindex()`.
#[derive(Default)]
pub struct MemSource {
    pub version: u64,
    pub prefs: Option<UserPrefs>,
    pub sessions: Vec<Session>,
    pub session_exercises: Vec<SessionExercise>,
    pub set_logs: Vec<SetLog>,
    pub exercises: Vec<Exercise>,
    /// Soft-deleted exercises, kept only so names still resolve (`exercise_any`).
    pub gone_exercises: Vec<Exercise>,
    pub machines: Vec<Machine>,
    pub metrics: Vec<Metric>,
    pub tracked_conditions: Vec<TrackedCondition>,
    pub favorites: Vec<ExerciseFavorite>,
    pub exercise_prefs: Vec<ExercisePref>,
    pub routine_folders: Vec<RoutineFolder>,
    pub routines: Vec<Routine>,
    pub routine_exercises: Vec<RoutineExercise>,
    pub routine_sets: Vec<RoutineSet>,
    pub programs: Vec<Program>,
    pub measurements: Vec<Measurement>,
    pub coach_events: Vec<CoachEvent>,
    pub session_media: Vec<SessionMedia>,
    /// Exercise id -> the id that represents the same lift (see `merge_copies`). Only ids that differ are listed.
    pub aliases: HashMap<String, String>,
    // indexes (positions into the vecs)
    ix_session: HashMap<String, usize>,
    ix_exercise: HashMap<String, usize>,
    ix_gone: HashMap<String, usize>,
    ix_block: HashMap<String, usize>,
    ix_blocks_of_session: HashMap<String, Vec<usize>>,
    ix_blocks_of_exercise: HashMap<String, Vec<usize>>,
    ix_sets_of_block: HashMap<String, Vec<usize>>,
    ix_rex_of_routine: HashMap<String, Vec<usize>>,
    ix_rset_of_rex: HashMap<String, Vec<usize>>,
    ix_set: HashMap<String, usize>,
    // change log for `changes_since`: (version after the write, change); versions <= `log_floor` are unknown.
    log: Vec<(u64, Change)>,
    log_floor: u64,
}

impl Exercise {
    /// Owned by the user: made by hand, or a private copy of a built-in.
    pub fn is_copy(&self) -> bool {
        self.is_custom && self.owner_id.is_some()
    }
    /// Everything `exercise.fork` copies that sides, setup notes and the machine leave alone, in one comparable form
    /// (a sync round trip may turn 1 into 1.0 and an empty list into null).
    fn make(&self) -> String {
        let list = |v: &Option<Vec<String>>| v.iter().flatten().map(|x| x.trim().to_string()).filter(|x| !x.is_empty()).collect::<Vec<_>>();
        let mut muscles: Vec<String> = self.muscle_targets.iter().flatten().enumerate().map(|(i, t)| {
            let role = t["role"].as_str().unwrap_or(if i == 0 { "primary" } else { "secondary" });
            format!("{:?}", (t["muscle"].as_str(), role, t["tier"].as_str(), t["weight"].as_f64()))
        }).collect();
        muscles.sort();
        format!("{:?}", (
            (&self.name, &self.exercise_type, &self.equipment, muscles, list(&self.joint_actions), &self.mechanic, &self.movement_pattern),
            (&self.image_url, list(&self.image_urls), list(&self.instructions), &self.media_path),
        ))
    }
    /// Carries something nobody types into the exercise form, so an equal row can only be a copy.
    fn traceable(&self) -> bool {
        let some = |v: &Option<Vec<String>>| v.as_ref().is_some_and(|x| !x.is_empty());
        self.image_url.is_some() || some(&self.image_urls) || self.media_path.is_some() || some(&self.instructions)
            || (!self.is_custom && self.mechanic.is_some() && some(&self.joint_actions))
    }
}

/// The id `exercise.fork` gives the nth private copy of `source`. It can be worked out again from the original, so the id
/// itself proves where the row came from, without a stored link. The owner is part of it: ids are unique across accounts.
pub fn copy_id(owner: &str, source: &str, n: u32) -> String {
    // FNV-1a, 128 bit: small, and the same on every phone and version (std's hasher promises neither)
    let mut h: u128 = 0x6c62272e07bb014262b821756295c58d;
    for b in format!("frog-copy\0{owner}\0{source}\0{n}").bytes() {
        h = (h ^ b as u128).wrapping_mul(0x0000000001000000000000000000013b);
    }
    let x = format!("{h:032x}");
    // version 8 (custom), RFC 9562 variant
    format!("{}-{}-8{}-a{}-{}", &x[0..8], &x[8..12], &x[13..16], &x[17..20], &x[20..32])
}
/// How many copies of one lift `exercise.fork` numbers; later ones get a random id.
pub const COPY_IDS: u32 = 8;

/// Exercise id -> the id that stands for the same lift; only ids that differ are listed.
///
/// Two proofs that a row is a copy: its id is the one `exercise.fork` derives from the original (1.1 (21) on), or, for
/// older copies, every field equals an original that carries something nobody types.
///
/// Built-in lifts are read-only, so changing sides, setup notes or the machine makes a private copy. The copy and the
/// built-in are one lift to the user. A lift made by hand is not, even with the same name: nothing stored says where a
/// row came from, so only a row equal to the built-in in every other field counts as its copy. When in doubt they stay
/// apart: a split history does less harm than two lifts mixed together.
pub fn copy_aliases(live: &[Exercise], gone: &[Exercise]) -> HashMap<String, String> {
    let mine: Vec<&Exercise> = live.iter().chain(gone).filter(|e| e.is_copy()).collect();
    let names: std::collections::HashSet<&str> = mine.iter().map(|e| e.name.as_str()).collect();
    let ids: std::collections::HashSet<&str> = mine.iter().map(|e| e.id.as_str()).collect();
    let owner = mine.iter().find_map(|e| e.owner_id.as_deref()).unwrap_or_default();
    let mut groups: HashMap<String, (Vec<&Exercise>, Vec<&Exercise>)> = HashMap::new();
    // copy id -> the group key of its original
    let mut linked: HashMap<String, String> = HashMap::new();
    for e in live.iter().filter(|e| e.owner_id.is_none() && names.contains(e.name.as_str())) {
        let copies: Vec<String> = (0..COPY_IDS).map(|n| copy_id(owner, &e.id, n)).filter(|id| ids.contains(id.as_str())).collect();
        if !e.traceable() && copies.is_empty() {
            continue;
        }
        // a lift that could have been typed by hand only takes copies with a linked id
        let key = if e.traceable() { e.make() } else { format!("{}|{}", e.id, e.make()) };
        linked.extend(copies.into_iter().map(|id| (id, key.clone())));
        groups.entry(key).or_default().0.push(e);
    }
    // A linked copy he turned into another lift (name, type, equipment, muscles) is no longer the same one.
    let key_of = |e: &Exercise| match linked.get(&e.id) {
        Some(k) if groups_match(k, e) => k.clone(),
        _ => e.make(),
    };
    let mut map = HashMap::new();
    if groups.is_empty() {
        return map;
    }
    for e in live.iter().filter(|e| e.is_copy()) {
        if let Some(g) = groups.get_mut(&key_of(e)) {
            g.1.push(e);
        }
    }
    for (originals, copies) in groups.values() {
        if let Some(n) = copies.iter().max_by_key(|e| (e.created_at, &e.id)) {
            map.extend(originals.iter().chain(copies).filter(|e| e.id != n.id).map(|e| (e.id.clone(), n.id.clone())));
        }
    }
    // a deleted copy's workouts go where the lift lives now
    for e in gone.iter().filter(|e| e.is_copy()) {
        if let Some((originals, copies)) = groups.get(&key_of(e)) {
            let to = copies.iter().max_by_key(|e| (e.created_at, &e.id)).unwrap_or(&originals[0]);
            map.insert(e.id.clone(), to.id.clone());
        }
    }
    map
}

fn groups_match(key: &str, e: &Exercise) -> bool {
    key == e.make() || key.split_once('|').is_some_and(|(_, make)| make == e.make())
}

impl MemSource {
    /// Load from a JSON object of camelCase tables: `{sessions:[..], sessionExercises:[..], setLogs:[..], ...}`.
    /// Soft-deleted rows are dropped (the trait contract is live rows only).
    pub fn from_json(v: &Value) -> Result<MemSource, serde_json::Error> {
        fn t<T: for<'a> Deserialize<'a>>(v: &Value, k: &str) -> Result<Vec<T>, serde_json::Error> {
            match v.get(k) {
                Some(Value::Array(a)) => a.iter().map(|x| serde_json::from_value(x.clone())).collect(),
                _ => Ok(vec![]),
            }
        }
        let mut m = MemSource {
            prefs: match v.get("userPrefs") {
                Some(Value::Array(a)) => a.first().map(|x| serde_json::from_value(x.clone())).transpose()?,
                Some(o @ Value::Object(_)) => Some(serde_json::from_value(o.clone())?),
                _ => None,
            },
            sessions: t(v, "sessions")?,
            session_exercises: t(v, "sessionExercises")?,
            set_logs: t(v, "setLogs")?,
            exercises: t(v, "exercises")?,
            machines: t(v, "machines")?,
            metrics: t(v, "metrics")?,
            tracked_conditions: t(v, "trackedConditions")?,
            favorites: t(v, "exerciseFavorites")?,
            exercise_prefs: t(v, "exercisePrefs")?,
            routine_folders: t(v, "routineFolders")?,
            routines: t(v, "routines")?,
            routine_exercises: t(v, "routineExercises")?,
            routine_sets: t(v, "routineSets")?,
            programs: t(v, "programs")?,
            measurements: t(v, "measurements")?,
            coach_events: t(v, "coachEvents")?,
            session_media: t(v, "sessionMedia")?,
            ..Default::default()
        };
        m.sessions.retain(|r| r.deleted_at.is_none());
        m.session_exercises.retain(|r| r.deleted_at.is_none());
        m.set_logs.retain(|r| r.deleted_at.is_none());
        m.exercises.retain(|r| r.deleted_at.is_none());
        m.routines.retain(|r| r.deleted_at.is_none());
        m.routine_exercises.retain(|r| r.deleted_at.is_none());
        m.routine_sets.retain(|r| r.deleted_at.is_none());
        m.measurements.retain(|r| r.deleted_at.is_none());
        m.merge_copies();
        m.canon_rows();
        m.reindex();
        Ok(m)
    }

    /// Reads a built-in and the user's copies of it as one lift (see `copy_aliases`): the newest live copy stands in, and
    /// shows the newest setup note and machine any of the copies has. Stored rows are never touched. Returns true when
    /// the mapping changed.
    pub fn merge_copies(&mut self) -> bool {
        let map = copy_aliases(&self.exercises, &self.gone_exercises);
        let mut by_stand: HashMap<&str, Vec<&Exercise>> = HashMap::new();
        for e in self.exercises.iter().filter(|e| e.is_copy()) {
            by_stand.entry(map.get(&e.id).map_or(e.id.as_str(), |s| s.as_str())).or_default().push(e);
        }
        let mut show: HashMap<String, (Option<String>, Option<String>)> = HashMap::new();
        for (id, mut copies) in by_stand.into_iter().filter(|(_, c)| c.len() > 1) {
            copies.sort_by(|a, b| (b.created_at, &b.id).cmp(&(a.created_at, &a.id)));
            let note = copies.iter().find_map(|e| e.notes.clone().filter(|n| !n.trim().is_empty()));
            show.insert(id.to_string(), (note, copies.iter().find_map(|e| e.machine_id.clone())));
        }
        for e in &mut self.exercises {
            if let Some((note, machine)) = show.remove(&e.id) {
                e.notes = note;
                e.machine_id = machine;
            }
        }
        let changed = map != self.aliases;
        self.aliases = map;
        self.exercises.retain(|e| !self.aliases.contains_key(&e.id));
        changed
    }
    fn canon<'a>(&'a self, id: &'a str) -> &'a str {
        self.aliases.get(id).map_or(id, |s| s.as_str())
    }
    /// Points loaded rows at the lift that represents their exercise. Idempotent.
    pub fn canon_rows(&mut self) {
        if self.aliases.is_empty() {
            return;
        }
        let al = std::mem::take(&mut self.aliases);
        let fix = |id: &mut String| match al.get(id) {
            Some(to) => {
                *id = to.clone();
                true
            }
            None => false,
        };
        self.session_exercises.iter_mut().for_each(|b| { fix(&mut b.exercise_id); });
        self.routine_exercises.iter_mut().for_each(|b| { fix(&mut b.exercise_id); });
        for e in &mut self.coach_events {
            // the suggestion id names the exercise too, so an answered suggestion stays answered
            if let Some(id) = &mut e.exercise_id {
                let old = id.clone();
                if fix(id) {
                    e.suggestion_id = e.suggestion_id.replace(&old, id);
                }
            }
        }
        for m in &mut self.metrics {
            m.exercise_ids.iter_mut().flatten().for_each(|id| { fix(id); });
        }
        // one favourite/preference per lift: its own row wins, else the most recent one on the original
        let mut fav: Vec<(bool, ExerciseFavorite)> = std::mem::take(&mut self.favorites).into_iter().map(|mut f| (fix(&mut f.exercise_id), f)).collect();
        fav.sort_by_key(|(moved, f)| (*moved, -f.updated_at));
        let mut seen = std::collections::HashSet::new();
        self.favorites = fav.into_iter().map(|(_, f)| f).filter(|f| seen.insert(f.exercise_id.clone())).collect();
        let mut pref: Vec<(bool, ExercisePref)> = std::mem::take(&mut self.exercise_prefs).into_iter().map(|mut f| (fix(&mut f.exercise_id), f)).collect();
        pref.sort_by_key(|(moved, f)| (*moved, -f.updated_at));
        let mut seen = std::collections::HashSet::new();
        self.exercise_prefs = pref.into_iter().map(|(_, f)| f).filter(|f| seen.insert(f.exercise_id.clone())).collect();
        self.aliases = al;
    }

    /// Rebuild indexes; call after mutating the public vecs (and bump `version`).
    pub fn reindex(&mut self) {
        self.version += 1;
        self.log.clear();
        self.log_floor = self.version;
        self.ix_set = self.set_logs.iter().enumerate().map(|(i, r)| (r.id.clone(), i)).collect();
        self.ix_session = self.sessions.iter().enumerate().map(|(i, r)| (r.id.clone(), i)).collect();
        self.ix_exercise = self.exercises.iter().enumerate().map(|(i, r)| (r.id.clone(), i)).collect();
        self.ix_gone = self.gone_exercises.iter().enumerate().map(|(i, r)| (r.id.clone(), i)).collect();
        self.ix_block = self.session_exercises.iter().enumerate().map(|(i, r)| (r.id.clone(), i)).collect();
        self.ix_blocks_of_session.clear();
        self.ix_blocks_of_exercise.clear();
        for (i, b) in self.session_exercises.iter().enumerate() {
            self.ix_blocks_of_session.entry(b.session_id.clone()).or_default().push(i);
            self.ix_blocks_of_exercise.entry(b.exercise_id.clone()).or_default().push(i);
        }
        self.ix_sets_of_block.clear();
        for (i, s) in self.set_logs.iter().enumerate() {
            self.ix_sets_of_block.entry(s.session_exercise_id.clone()).or_default().push(i);
        }
        self.ix_rex_of_routine.clear();
        for (i, r) in self.routine_exercises.iter().enumerate() {
            self.ix_rex_of_routine.entry(r.routine_id.clone()).or_default().push(i);
        }
        self.ix_rset_of_rex.clear();
        for (i, r) in self.routine_sets.iter().enumerate() {
            self.ix_rset_of_rex.entry(r.routine_exercise_id.clone()).or_default().push(i);
        }
    }
}

// ── incremental writes (each bumps `version` once and records a `Change`; indexes stay O(1) per write) ──
impl MemSource {
    fn note(&mut self, c: Change) {
        self.version += 1;
        self.log.push((self.version, c));
    }
    fn ix_remove(map: &mut HashMap<String, Vec<usize>>, key: &str, pos: usize) {
        if let Some(v) = map.get_mut(key) {
            v.retain(|&i| i != pos);
        }
    }
    fn ix_repoint(map: &mut HashMap<String, Vec<usize>>, key: &str, from: usize, to: usize) {
        if let Some(v) = map.get_mut(key) {
            for i in v.iter_mut() {
                if *i == from {
                    *i = to;
                }
            }
        }
    }
    fn session_of_block(&self, block_id: &str) -> String {
        self.ix_block.get(block_id).and_then(|&i| self.session_exercises.get(i)).map(|b| b.session_id.clone()).unwrap_or_default()
    }
    /// Insert or replace a set row (by id).
    pub fn upsert_set(&mut self, r: SetLog) {
        let (block_id, session_id) = (r.session_exercise_id.clone(), self.session_of_block(&r.session_exercise_id));
        if let Some(&i) = self.ix_set.get(&r.id) {
            let old_block = self.set_logs[i].session_exercise_id.clone();
            if old_block != r.session_exercise_id {
                Self::ix_remove(&mut self.ix_sets_of_block, &old_block, i);
                self.ix_sets_of_block.entry(r.session_exercise_id.clone()).or_default().push(i);
                let old_session = self.session_of_block(&old_block);
                self.note(Change::Set { block_id: old_block, session_id: old_session });
            }
            self.set_logs[i] = r;
        } else {
            let i = self.set_logs.len();
            self.ix_set.insert(r.id.clone(), i);
            self.ix_sets_of_block.entry(r.session_exercise_id.clone()).or_default().push(i);
            self.set_logs.push(r);
        }
        self.note(Change::Set { block_id, session_id });
    }
    /// Remove a set row (a soft delete: the trait only exposes live rows).
    pub fn delete_set(&mut self, id: &str) {
        let Some(i) = self.ix_set.remove(id) else { return };
        let block_id = self.set_logs[i].session_exercise_id.clone();
        Self::ix_remove(&mut self.ix_sets_of_block, &block_id, i);
        let last = self.set_logs.len() - 1;
        if i != last {
            let moved_block = self.set_logs[last].session_exercise_id.clone();
            let moved_id = self.set_logs[last].id.clone();
            Self::ix_repoint(&mut self.ix_sets_of_block, &moved_block, last, i);
            self.ix_set.insert(moved_id, i);
        }
        self.set_logs.swap_remove(i);
        let session_id = self.session_of_block(&block_id);
        self.note(Change::Set { block_id, session_id });
    }
    /// Insert or replace a session row.
    pub fn upsert_session(&mut self, r: Session) {
        let id = r.id.clone();
        match self.ix_session.get(&id) {
            Some(&i) => self.sessions[i] = r,
            None => {
                self.ix_session.insert(id.clone(), self.sessions.len());
                self.sessions.push(r);
            }
        }
        self.note(Change::Session { session_id: id });
    }
    /// Remove a session and cascade to its blocks and sets (one `Change` per removed row, children first).
    pub fn delete_session(&mut self, id: &str) {
        let blocks: Vec<String> = self.ix_blocks_of_session.get(id).map(|v| v.iter().map(|&i| self.session_exercises[i].id.clone()).collect()).unwrap_or_default();
        for b in &blocks {
            let sets: Vec<String> = self.ix_sets_of_block.get(b).map(|v| v.iter().map(|&i| self.set_logs[i].id.clone()).collect()).unwrap_or_default();
            for sid in sets {
                self.delete_set(&sid);
            }
            self.delete_block(b);
        }
        let Some(i) = self.ix_session.remove(id) else { return };
        let last = self.sessions.len() - 1;
        if i != last {
            let moved = self.sessions[last].id.clone();
            self.ix_session.insert(moved, i);
        }
        self.sessions.swap_remove(i);
        self.note(Change::Session { session_id: id.to_string() });
    }
    /// Insert or replace a block row.
    pub fn upsert_block(&mut self, mut r: SessionExercise) {
        if let Some(to) = self.aliases.get(&r.exercise_id) {
            r.exercise_id = to.clone();
        }
        let (block_id, session_id) = (r.id.clone(), r.session_id.clone());
        match self.ix_block.get(&block_id).copied() {
            Some(i) => {
                let old = self.session_exercises[i].clone();
                if old.session_id != r.session_id {
                    Self::ix_remove(&mut self.ix_blocks_of_session, &old.session_id, i);
                    self.ix_blocks_of_session.entry(r.session_id.clone()).or_default().push(i);
                    self.note(Change::Block { block_id: block_id.clone(), session_id: old.session_id });
                }
                if old.exercise_id != r.exercise_id {
                    Self::ix_remove(&mut self.ix_blocks_of_exercise, &old.exercise_id, i);
                    self.ix_blocks_of_exercise.entry(r.exercise_id.clone()).or_default().push(i);
                }
                self.session_exercises[i] = r;
            }
            None => {
                let i = self.session_exercises.len();
                self.ix_block.insert(block_id.clone(), i);
                self.ix_blocks_of_session.entry(r.session_id.clone()).or_default().push(i);
                self.ix_blocks_of_exercise.entry(r.exercise_id.clone()).or_default().push(i);
                self.session_exercises.push(r);
            }
        }
        self.note(Change::Block { block_id, session_id });
    }
    /// Remove a block row (callers delete its sets first, as the store's cascade does).
    pub fn delete_block(&mut self, id: &str) {
        let Some(i) = self.ix_block.remove(id) else { return };
        let b = self.session_exercises[i].clone();
        Self::ix_remove(&mut self.ix_blocks_of_session, &b.session_id, i);
        Self::ix_remove(&mut self.ix_blocks_of_exercise, &b.exercise_id, i);
        let last = self.session_exercises.len() - 1;
        if i != last {
            let m = self.session_exercises[last].clone();
            Self::ix_repoint(&mut self.ix_blocks_of_session, &m.session_id, last, i);
            Self::ix_repoint(&mut self.ix_blocks_of_exercise, &m.exercise_id, last, i);
            self.ix_block.insert(m.id, i);
        }
        self.session_exercises.swap_remove(i);
        self.note(Change::Block { block_id: id.to_string(), session_id: b.session_id });
    }
}

impl ViewSource for MemSource {
    fn version(&self) -> u64 {
        self.version
    }
    fn changes_since(&self, version: u64) -> Option<Vec<Change>> {
        if version < self.log_floor {
            return None;
        }
        Some(self.log.iter().filter(|(v, _)| *v > version).map(|(_, c)| c.clone()).collect())
    }
    fn user_prefs(&self) -> Option<&UserPrefs> {
        self.prefs.as_ref()
    }
    fn sessions(&self) -> &[Session] {
        &self.sessions
    }
    fn session_exercises(&self) -> &[SessionExercise] {
        &self.session_exercises
    }
    fn set_logs(&self) -> &[SetLog] {
        &self.set_logs
    }
    fn exercises(&self) -> &[Exercise] {
        &self.exercises
    }
    fn machines(&self) -> &[Machine] {
        &self.machines
    }
    fn metrics(&self) -> &[Metric] {
        &self.metrics
    }
    fn tracked_conditions(&self) -> &[TrackedCondition] {
        &self.tracked_conditions
    }
    fn favorites(&self) -> &[ExerciseFavorite] {
        &self.favorites
    }
    fn exercise_prefs(&self) -> &[ExercisePref] {
        &self.exercise_prefs
    }
    fn routine_folders(&self) -> &[RoutineFolder] {
        &self.routine_folders
    }
    fn routines(&self) -> &[Routine] {
        &self.routines
    }
    fn routine_exercises(&self) -> &[RoutineExercise] {
        &self.routine_exercises
    }
    fn routine_sets(&self) -> &[RoutineSet] {
        &self.routine_sets
    }
    fn programs(&self) -> &[Program] {
        &self.programs
    }
    fn measurements(&self) -> &[Measurement] {
        &self.measurements
    }
    fn coach_events(&self) -> &[CoachEvent] {
        &self.coach_events
    }
    fn session_media(&self) -> &[SessionMedia] {
        &self.session_media
    }
    fn session(&self, id: &str) -> Option<&Session> {
        self.ix_session.get(id).and_then(|&i| self.sessions.get(i))
    }
    fn exercise(&self, id: &str) -> Option<&Exercise> {
        self.ix_exercise.get(self.canon(id)).and_then(|&i| self.exercises.get(i))
    }
    fn stands_in(&self, id: &str) -> bool {
        self.aliases.values().any(|v| v == id)
    }
    fn exercise_any(&self, id: &str) -> Option<&Exercise> {
        self.exercise(id).or_else(|| self.ix_gone.get(id).and_then(|&i| self.gone_exercises.get(i)))
    }
    fn block(&self, id: &str) -> Option<&SessionExercise> {
        self.ix_block.get(id).and_then(|&i| self.session_exercises.get(i))
    }
    fn blocks_of_session(&self, session_id: &str) -> Vec<&SessionExercise> {
        let mut v: Vec<&SessionExercise> = self.ix_blocks_of_session.get(session_id).map(|ix| ix.iter().filter_map(|&i| self.session_exercises.get(i)).collect()).unwrap_or_default();
        v.sort_by_key(|b| b.order_index);
        v
    }
    fn blocks_of_exercise(&self, exercise_id: &str) -> Vec<&SessionExercise> {
        self.ix_blocks_of_exercise.get(exercise_id).map(|ix| ix.iter().filter_map(|&i| self.session_exercises.get(i)).collect()).unwrap_or_default()
    }
    fn sets_of_block(&self, block_id: &str) -> Vec<&SetLog> {
        let mut v: Vec<&SetLog> = self.ix_sets_of_block.get(block_id).map(|ix| ix.iter().filter_map(|&i| self.set_logs.get(i)).collect()).unwrap_or_default();
        v.sort_by(|a, b| a.set_no.cmp(&b.set_no).then_with(|| side_rank(&a.side).cmp(&side_rank(&b.side))).then(a.created_at.cmp(&b.created_at)));
        v
    }
    fn routine_exercises_of(&self, routine_id: &str) -> Vec<&RoutineExercise> {
        let mut v: Vec<&RoutineExercise> = self.ix_rex_of_routine.get(routine_id).map(|ix| ix.iter().filter_map(|&i| self.routine_exercises.get(i)).collect()).unwrap_or_default();
        v.sort_by_key(|r| r.order_index);
        v
    }
    fn routine_sets_of(&self, routine_exercise_id: &str) -> Vec<&RoutineSet> {
        let mut v: Vec<&RoutineSet> = self.ix_rset_of_rex.get(routine_exercise_id).map(|ix| ix.iter().filter_map(|&i| self.routine_sets.get(i)).collect()).unwrap_or_default();
        v.sort_by_key(|r| r.set_no);
        v
    }
}
