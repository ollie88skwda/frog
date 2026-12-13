//! Port of findings/types.ts.
use crate::domain::confidence::{ConfidenceScore, LiftClaim};
use crate::domain::progression::RobustVerdict;
use crate::domain::stall::LiftStatus;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FindingsSet {
    pub exercise_id: String,
    pub exercise_name: String,
    pub weight_kg: Option<f64>,
    pub reps: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub set_type: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rir: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rir_min: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rir_max: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rpe: Option<f64>,
}

impl FindingsSet {
    pub fn is_warmup(&self) -> bool {
        self.set_type.as_deref() == Some("warmup")
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FindingsSessionInput {
    pub session_id: String,
    pub started_at: f64,
    /// `{metricId: value}` jsonb (values may be non-numbers).
    pub condition_values: Option<serde_json::Map<String, serde_json::Value>>,
    pub sets: Vec<FindingsSet>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum FindingConfidence {
    Low,
    Medium,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum TrendKind {
    #[serde(rename = "trend")]
    Trend,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrendFinding {
    pub kind: TrendKind,
    pub exercise_id: String,
    pub exercise_name: String,
    pub verdict: RobustVerdict,
    pub pct_change: f64,
    pub per_month: f64,
    pub n: i64,
    pub span_days: f64,
    pub confidence: FindingConfidence,
    pub status: LiftStatus,
    pub rough_verdict: bool,
    pub pre_break: bool,
    pub score: Option<ConfidenceScore>,
    pub claim: Option<LiftClaim>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum CountdownKind {
    #[serde(rename = "countdown")]
    Countdown,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CountdownFinding {
    pub kind: CountdownKind,
    pub exercise_id: String,
    pub exercise_name: String,
    pub sessions_logged: i64,
    pub sessions_needed: i64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum NotEstimableReason {
    #[serde(rename = "over_10_total_reps")]
    Over10TotalReps,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum NotEstimableKind {
    #[serde(rename = "not_estimable")]
    NotEstimable,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NotEstimableFinding {
    pub kind: NotEstimableKind,
    pub exercise_id: String,
    pub exercise_name: String,
    pub sessions_logged: i64,
    pub reason: NotEstimableReason,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum ConditionOutcome {
    Tonnage,
    #[serde(rename_all = "camelCase")]
    E1rm { exercise_id: String, exercise_name: String },
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ConditionN {
    pub high: i64,
    pub low: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum ConditionSplit {
    Median { cutoff: f64 },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum Caveat {
    #[serde(rename = "correlation_not_causation")]
    CorrelationNotCausation,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum ConditionKind {
    #[serde(rename = "condition")]
    Condition,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConditionFinding {
    pub kind: ConditionKind,
    pub condition_id: String,
    pub condition_name: String,
    pub outcome: ConditionOutcome,
    pub high_mean: f64,
    pub low_mean: f64,
    pub pct_diff: f64,
    pub confidence: FindingConfidence,
    pub n: ConditionN,
    pub effect_size: f64,
    pub p: f64,
    pub q: f64,
    pub split: ConditionSplit,
    pub caveat: Caveat,
    pub score: ConfidenceScore,
}

/// TS `Finding` union (each variant carries its own `kind`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Finding {
    Trend(TrendFinding),
    Countdown(CountdownFinding),
    NotEstimable(NotEstimableFinding),
    Condition(ConditionFinding),
}
