//! Port of coach/types.ts. serde shapes mirror the TS JSON.
//! Deviations (JSON cannot carry TS Maps): `CoachInput.exercises` is an array of `CoachExercise`
//! (first occurrence of an id wins, like `new Map(arr.map(...))` without duplicates) and
//! `CoachResult.per_exercise` is an ordered `Vec<(id, state)>` (JSON: array of `[id, state]` pairs).
use crate::domain::anatomy::MuscleTarget;
use crate::domain::rir::RirRangeOut;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, HashMap};

pub type RirRange = RirRangeOut;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum CoachEvidenceTier {
    T1,
    T2,
    T3,
    T4,
    T5,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CoachSeverity {
    Info,
    Suggest,
    Caution,
    Stop,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CoachSurface {
    Prescription,
    InSet,
    PostSession,
    Weekly,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum CoachRuleId {
    #[serde(rename = "C1")]
    C1,
    #[serde(rename = "C2c-progress")]
    C2cProgress,
    #[serde(rename = "C2c-overshoot")]
    C2cOvershoot,
    #[serde(rename = "C2c-stall")]
    C2cStall,
    #[serde(rename = "C2")]
    C2,
    #[serde(rename = "C3")]
    C3,
    #[serde(rename = "C4")]
    C4,
    #[serde(rename = "C5")]
    C5,
    #[serde(rename = "C7")]
    C7,
    #[serde(rename = "C9b")]
    C9b,
    #[serde(rename = "C9d")]
    C9d,
    #[serde(rename = "C10")]
    C10,
    #[serde(rename = "C11")]
    C11,
    #[serde(rename = "C12")]
    C12,
    #[serde(rename = "C14")]
    C14,
    #[serde(rename = "C15")]
    C15,
    #[serde(rename = "C19")]
    C19,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", rename_all_fields = "camelCase")]
pub enum CoachAction {
    SetLoad {
        exercise_id: String,
        load_kg: f64,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        reps: Option<[f64; 2]>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        rir: Option<[f64; 2]>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        sets: Option<f64>,
    },
    HoldLoad {
        exercise_id: String,
        load_kg: f64,
    },
    ChangeRepRange {
        exercise_id: String,
        reps: [f64; 2],
    },
    AddSet {
        exercise_id: String,
    },
    RemoveSet {
        exercise_id: String,
        count: f64,
    },
    Deload {
        exercise_ids: Vec<String>,
        sets_per_exercise: BTreeMap<String, f64>,
        load_kg: BTreeMap<String, f64>,
        rir: [f64; 2],
        /// Always 1 in TS (`weeks: 1`).
        weeks: f64,
    },
    SetTargetRir {
        exercise_id: String,
        rir: [f64; 2],
        /// Always 7 in TS (`forDays: 7`).
        for_days: f64,
    },
    RestartLoad {
        exercise_id: String,
        load_kg: f64,
        range_kg: [f64; 2],
    },
    TextOnly,
}

impl CoachAction {
    pub fn is_text_only(&self) -> bool {
        matches!(self, CoachAction::TextOnly)
    }
    pub fn is_deload(&self) -> bool {
        matches!(self, CoachAction::Deload { .. })
    }
    pub fn is_add_set(&self) -> bool {
        matches!(self, CoachAction::AddSet { .. })
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WhyStat {
    pub label: String,
    pub value: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WhyLine {
    pub text: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stat: Option<WhyStat>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cite: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Confidence {
    Low,
    Medium,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SuppressedBy {
    Superseded,
    Dismissed,
    RuleOff,
    Guard,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InputsUsed {
    pub sessions: f64,
    pub sets: f64,
    pub skipped_no_rir: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CoachSuggestion {
    pub id: String,
    pub rule_id: CoachRuleId,
    pub severity: CoachSeverity,
    pub surfaces: Vec<CoachSurface>,
    pub exercise_id: Option<String>,
    pub message: String,
    pub why: Vec<WhyLine>,
    pub evidence_tier: CoachEvidenceTier,
    pub tier_note: String,
    pub confidence: Confidence,
    pub action: CoachAction,
    /// `Record<string, number | string | boolean | null>`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub data: Option<Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub superseded_by: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub suppressed_by: Option<SuppressedBy>,
    pub inputs_used: InputsUsed,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlannedTarget {
    pub reps_min: f64,
    pub reps_max: f64,
    pub rir_min: f64,
    pub rir_max: f64,
    pub sets: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub load_kg: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub per_set_rir: Option<Vec<RirRange>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub is_deload: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub first_set_max: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub prescription_rule_id: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Side {
    Left,
    Right,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CoachSet {
    pub set_no: f64,
    pub side: Option<Side>,
    pub set_type: String,
    pub weight_kg: Option<f64>,
    pub reps: Option<f64>,
    pub rir_min: Option<f64>,
    pub rir_max: Option<f64>,
    pub completed: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionExercise {
    pub exercise_id: String,
    #[serde(default)]
    pub planned: Option<PlannedTarget>,
    pub sets: Vec<CoachSet>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CoachSession {
    pub id: String,
    pub started_at: f64,
    pub ended_at: Option<f64>,
    pub sleep_h: Option<f64>,
    pub stress: Option<f64>,
    pub carbs_g: Option<f64>,
    pub caffeine_mg: Option<f64>,
    pub exercises: Vec<SessionExercise>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CoachExercise {
    pub id: String,
    pub name: String,
    pub equipment: Option<String>,
    pub is_compound: bool,
    pub muscle_targets: Vec<MuscleTarget>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub step_kg: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CoachPlanSlot {
    pub exercise_id: String,
    pub planned: PlannedTarget,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub day_key: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum DismissScope {
    #[serde(rename = "once")]
    Once,
    #[serde(rename = "exercise_4w")]
    Exercise4w,
    #[serde(rename = "rule")]
    Rule,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DismissRecord {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub suggestion_id: Option<String>,
    pub rule_id: CoachRuleId,
    pub exercise_id: Option<String>,
    pub scope: DismissScope,
    pub at: f64,
}

/// `Partial<Record<CoachFeature, boolean>>`.
pub type FeatureMap = HashMap<String, bool>;

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CoachPrefs {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub dismissed: Option<Vec<DismissRecord>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rules_off: Option<Vec<CoachRuleId>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub features: Option<FeatureMap>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tz_offset_min: Option<f64>,
    /// Rust-only: IANA zone id (DST-correct). Wins over `tz_offset_min` when set and valid.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tz_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub enabled: Option<bool>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BodyweightEntry {
    pub measured_on: String,
    pub kg: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CoachInput {
    pub as_of: f64,
    pub sessions: Vec<CoachSession>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub current_session_id: Option<String>,
    pub exercises: Vec<CoachExercise>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub plan: Option<Vec<CoachPlanSlot>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub prefs: Option<CoachPrefs>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bodyweight: Option<Vec<BodyweightEntry>>,
}

impl CoachInput {
    /// `input.exercises.get(id)` (Map lookup; first occurrence wins).
    pub fn exercise(&self, id: &str) -> Option<&CoachExercise> {
        self.exercises.iter().find(|e| e.id == id)
    }
    pub fn tz(&self) -> crate::tz::Tz {
        use crate::tz::Tz;
        let Some(p) = self.prefs.as_ref() else { return Tz::utc() };
        if let Some(Ok(z)) = p.tz_id.as_deref().map(Tz::iana) {
            return z;
        }
        Tz::fixed(p.tz_offset_min.unwrap_or(0.0).round() as i64)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum NotEvaluatedReason {
    TooFewSessions,
    NoRir,
    NoSnapshot,
    Dormant,
    MissingField,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NotEvaluated {
    pub rule_id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub exercise_id: Option<String>,
    pub reason: NotEvaluatedReason,
    pub detail: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PrescriptionDelta {
    Up,
    Hold,
    Range,
    Deload,
    Restart,
    Same,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExercisePrescription {
    pub load_kg: Option<f64>,
    pub reps: Option<[f64; 2]>,
    pub rir: Option<[f64; 2]>,
    pub sets: Option<f64>,
    pub rule_id: Option<CoachRuleId>,
    pub delta: PrescriptionDelta,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionE1rmEntry {
    pub session_id: String,
    pub e1rm: f64,
    pub flagged: bool,
    pub carbs_g: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PendingAddLoadState {
    pub load_kg: Option<f64>,
    pub from_session_id: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct DeloadActive {
    pub until: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExerciseCoachState {
    pub comparable_sessions: f64,
    pub session_e1rms: Vec<SessionE1rmEntry>,
    pub baseline_median: Option<f64>,
    pub stalled: Option<bool>,
    pub stall_pending: bool,
    pub drop_pct: Option<f64>,
    pub pending_add_load: Option<PendingAddLoadState>,
    pub hold_active: bool,
    pub deload_active: Option<DeloadActive>,
    pub rir_skip_count: f64,
    pub rir_coverage: Option<f64>,
    pub prescription: Option<ExercisePrescription>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BodyweightSummary {
    pub avg7: Option<f64>,
    pub weekly_rate_pct: Option<f64>,
    pub n: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CoachResult {
    pub suggestions: Vec<CoachSuggestion>,
    pub suppressed: Vec<CoachSuggestion>,
    pub banner: Option<CoachSuggestion>,
    pub per_exercise: Vec<(String, ExerciseCoachState)>,
    pub not_evaluated: Vec<NotEvaluated>,
    pub bodyweight: BodyweightSummary,
}
