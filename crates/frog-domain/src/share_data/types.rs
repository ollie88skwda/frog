//! Port of share/types.ts (card data model). Output cards are Serialize; input rows Deserialize.
use crate::domain::exercise_types::ExerciseType;
use crate::records::types::PrType;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ShareStat {
    pub label: String,
    pub value: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ShareHero {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub caption: Option<String>,
    pub value: String,
    pub unit: String,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShareIdentity {
    pub display_name: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionCardSet {
    pub id: String,
    pub set_no: f64,
    pub set_type: String,
    pub weight_kg: Option<f64>,
    pub reps: Option<f64>,
    pub duration_sec: Option<f64>,
    pub distance_m: Option<f64>,
    pub side: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionCardBlock {
    pub exercise_id: String,
    pub exercise_name: String,
    pub exercise_type: ExerciseType,
    pub sets: Vec<SessionCardSet>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionSetRef {
    pub exercise_id: String,
    pub set_id: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionCard {
    pub kind: &'static str,
    pub eyebrow: String,
    pub title: String,
    pub date: String,
    pub conditions_line: Option<String>,
    pub hero: ShareHero,
    pub hero_ref: Option<SessionSetRef>,
    pub is_auto_hero: bool,
    pub support: [ShareStat; 3],
    pub muscle_sets: BTreeMap<String, f64>,
    pub identity: ShareIdentity,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SparkPoint {
    pub at: f64,
    pub value: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PrCard {
    pub kind: &'static str,
    pub eyebrow: &'static str,
    pub exercise_name: String,
    pub pr_type_label: String,
    pub hero: ShareHero,
    pub delta: Option<ShareStat>,
    pub previous_best: Option<ShareStat>,
    pub est_one_rm: Option<ShareStat>,
    pub sparkline: Vec<SparkPoint>,
    pub extra_prs: Vec<String>,
    pub confidence: Option<ShareStat>,
    pub identity: ShareIdentity,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct StreakCard {
    pub kind: &'static str,
    pub eyebrow: &'static str,
    pub hero: ShareHero,
    pub support: [ShareStat; 3],
    pub weeks: Vec<bool>,
    pub identity: ShareIdentity,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct RegionSets {
    pub region: crate::domain::anatomy::MuscleRegion,
    pub sets: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MonthCard {
    pub kind: &'static str,
    pub eyebrow: String,
    pub hero: ShareHero,
    pub support: [ShareStat; 3],
    pub workout_days: Vec<String>,
    pub year: i64,
    pub month: i64,
    pub top_regions: Vec<RegionSets>,
    pub top_exercise_name: Option<String>,
    pub pr_count: usize,
    pub identity: ShareIdentity,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YearCard {
    pub kind: &'static str,
    pub eyebrow: String,
    pub hero: ShareHero,
    pub support: [ShareStat; 3],
    pub monthly_workouts: Vec<f64>,
    pub most_productive_month: Option<i64>,
    pub top_exercise_name: Option<String>,
    pub top_region_names: Vec<&'static str>,
    pub pr_count: usize,
    pub identity: ShareIdentity,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExerciseRecordsCard {
    pub kind: &'static str,
    pub eyebrow: &'static str,
    pub exercise_name: String,
    pub hero: ShareHero,
    pub hero_pr_type: PrType,
    pub support: Vec<ShareStat>,
    pub confidence: Option<ShareStat>,
    pub sparkline: Vec<SparkPoint>,
    pub identity: ShareIdentity,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct MeasurementCard {
    pub kind: &'static str,
    pub eyebrow: String,
    pub hero: ShareHero,
    pub support: Vec<ShareStat>,
    pub sparkline: Vec<SparkPoint>,
    pub identity: ShareIdentity,
}
