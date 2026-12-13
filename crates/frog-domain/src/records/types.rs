//! Port of records/types.ts. JS `Map`s are ordered `Vec`s here (insertion order preserved).
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
pub enum PrType {
    #[serde(rename = "heaviest_weight")]
    HeaviestWeight,
    #[serde(rename = "best_e1rm")]
    BestE1rm,
    #[serde(rename = "best_set_volume")]
    BestSetVolume,
    #[serde(rename = "best_session_volume")]
    BestSessionVolume,
    #[serde(rename = "best_set_reps")]
    BestSetReps,
    #[serde(rename = "best_session_reps")]
    BestSessionReps,
    #[serde(rename = "best_time")]
    BestTime,
    #[serde(rename = "longest_distance")]
    LongestDistance,
    #[serde(rename = "best_pace")]
    BestPace,
}

impl PrType {
    pub fn label(self) -> &'static str {
        match self {
            PrType::HeaviestWeight => "Heaviest weight",
            PrType::BestE1rm => "Best 1RM (est.)",
            PrType::BestSetVolume => "Best set volume",
            PrType::BestSessionVolume => "Best session volume",
            PrType::BestSetReps => "Most reps (set)",
            PrType::BestSessionReps => "Most reps (session)",
            PrType::BestTime => "Best time",
            PrType::LongestDistance => "Longest distance",
            PrType::BestPace => "Best pace",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordEntry {
    pub pr_type: PrType,
    pub value: f64,
    pub session_id: String,
    /// session startedAt (ms)
    pub at: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PrEvent {
    pub pr_type: PrType,
    pub value: f64,
    pub session_id: String,
    pub at: i64,
    pub exercise_id: String,
    pub previous: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SetRecord {
    pub weight_kg: f64,
    pub session_id: String,
    pub at: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TopRecord {
    pub value: f64,
    pub session_id: String,
    pub at: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExerciseRecords {
    pub exercise_id: String,
    pub bests: BTreeMap<PrType, RecordEntry>,
    /// Heaviest weight per exact rep count, insertion-ordered (JS Map). Serialized as `[[reps, record], ...]`.
    #[serde(default)]
    pub set_records: Vec<(f64, SetRecord)>,
    #[serde(default)]
    pub top_records: Vec<TopRecord>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct RecordsSetInput {
    pub set_type: String,
    pub weight_kg: Option<f64>,
    pub reps: Option<f64>,
    pub duration_sec: Option<f64>,
    pub distance_m: Option<f64>,
    pub rir: Option<f64>,
    pub rir_min: Option<f64>,
    pub rir_max: Option<f64>,
    pub rpe: Option<f64>,
    pub set_no: f64,
    pub side: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordsBlockInput {
    pub exercise_id: String,
    pub exercise_type: String,
    pub sets: Vec<RecordsSetInput>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordsSessionInput {
    pub session_id: String,
    pub started_at: i64,
    #[serde(default)]
    pub ended_at: Option<i64>,
    #[serde(default)]
    pub paused_ms: Option<i64>,
    pub exercises: Vec<RecordsBlockInput>,
}
