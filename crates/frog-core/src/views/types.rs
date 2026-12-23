//! View-model output types. Mirror `apps/mobile/src/engine/types.ts` exactly (camelCase JSON, absent == null).
//! Optional widening only: new fields are `Option` + `skip_serializing_if`.
use serde::Serialize;
use serde_json::{Map, Value};

pub type Json = Value;
pub type JsonMap = Map<String, Value>;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Units {
    pub weight: String,
    pub distance: String,
    pub measurement: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MuscleTargetOut {
    pub muscle: String,
    pub role: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub weight: Option<f64>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ExerciseLite {
    pub id: String,
    pub name: String,
    pub exercise_type: String,
    pub laterality: String,
    pub muscle_targets: Vec<MuscleTargetOut>,
    pub machine_id: Option<String>,
    pub is_custom: bool,
    pub favorite: bool,
    pub weight_unit: Option<String>,
    pub media_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LoggedSet {
    pub id: String,
    pub set_no: i64,
    pub set_type: String,
    pub weight_kg: Option<f64>,
    pub reps: Option<f64>,
    pub duration_sec: Option<f64>,
    pub distance_m: Option<f64>,
    pub rir: Option<f64>,
    pub rir_min: Option<f64>,
    pub rir_max: Option<f64>,
    pub rpe: Option<f64>,
    pub note: Option<String>,
    pub rest_sec: Option<f64>,
    pub side: Option<String>,
    pub planned_rir_min: Option<f64>,
    pub planned_rir_max: Option<f64>,
    pub metric_values: Option<JsonMap>,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct GhostSet {
    pub weight_kg: Option<f64>,
    pub reps: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub duration_sec: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub distance_m: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rir: Option<f64>,
    pub other_side: Option<Box<GhostSet>>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PlannedSet {
    pub set_no: i64,
    pub set_type: String,
    pub weight_kg: Option<f64>,
    pub reps_min: Option<f64>,
    pub reps_max: Option<f64>,
    pub rir_min: Option<f64>,
    pub rir_max: Option<f64>,
    pub duration_sec: Option<f64>,
    pub distance_m: Option<f64>,
    pub laterality: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Prefill {
    pub set_no: i64,
    pub set_type: String,
    pub side: Option<String>,
    pub weight_kg: Option<f64>,
    pub reps: Option<f64>,
    pub rir: Option<f64>,
    /// Where `rir` came from: "session" | "last" | "plan" | "history"; absent when rir is null.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rir_source: Option<String>,
    pub duration_sec: Option<f64>,
    pub distance_m: Option<f64>,
    pub source: String,
    pub done: i64,
    pub of: Option<i64>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RepsAtWeight {
    pub weight_kg: f64,
    pub reps: f64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PrBaseline {
    pub best_e1rm_kg: Option<f64>,
    pub best_weight_kg: Option<f64>,
    pub best_reps_at_weight: Vec<RepsAtWeight>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PrHit {
    pub kind: String,
    pub label: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub value_kg: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reps: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub previous: Option<f64>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MachineLite {
    pub id: String,
    pub name: String,
    pub brand: Option<String>,
    pub settings: Option<Vec<Json>>,
    pub photo_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct TargetSnapshotFields {
    pub planned_reps_min: Option<f64>,
    pub planned_reps_max: Option<f64>,
    pub planned_rir_min: Option<f64>,
    pub planned_rir_max: Option<f64>,
    pub planned_sets: Option<f64>,
    pub planned_load_kg: Option<f64>,
    pub planned_first_set_max: Option<bool>,
    pub planned_is_deload: Option<bool>,
    pub prescription_rule_id: Option<String>,
    pub snapshot_source: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SessionBlockView {
    pub id: String,
    pub order_index: i64,
    pub superset_group: Option<i64>,
    pub rest_sec: Option<f64>,
    pub note: Option<String>,
    pub routine_exercise_id: Option<String>,
    pub exercise: ExerciseLite,
    pub machine: Option<MachineLite>,
    pub snapshot: TargetSnapshotFields,
    pub planned: Vec<PlannedSet>,
    pub sets: Vec<LoggedSet>,
    pub ghost: Vec<GhostSet>,
    pub last_note: Option<String>,
    pub prefill: Prefill,
    pub pr: PrBaseline,
    pub prescription: Option<String>,
    pub nudge: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SessionRow {
    pub id: String,
    pub created_at: i64,
    pub updated_at: i64,
    pub deleted_at: Option<i64>,
    pub title: Option<String>,
    pub started_at: i64,
    pub ended_at: Option<i64>,
    pub condition_values: Option<JsonMap>,
    pub notes: Option<String>,
    pub routine_id: Option<String>,
    pub paused_ms: i64,
    pub share_slug: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct IdName {
    pub id: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ConditionDef {
    pub metric_id: String,
    pub name: String,
    #[serde(rename = "type")]
    pub kind: String,
    pub unit: Option<String>,
    pub tracked: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SessionMediaOut {
    pub id: String,
    pub session_id: String,
    pub path: String,
    pub position: i64,
    pub media_type: String,
    pub created_at: i64,
    pub updated_at: i64,
    pub deleted_at: Option<i64>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MetricOut {
    pub id: String,
    pub name: String,
    #[serde(rename = "type")]
    pub kind: String,
    pub scope: String,
    pub unit: Option<String>,
    pub exercise_ids: Option<Vec<String>>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SessionView {
    pub session: SessionRow,
    pub routine: Option<IdName>,
    pub blocks: Vec<SessionBlockView>,
    pub units: Units,
    pub plate_config: Option<Json>,
    pub conditions: Vec<ConditionDef>,
    pub set_metrics: Vec<MetricOut>,
    pub media: Vec<SessionMediaOut>,
    pub resume_block_index: i64,
    pub work_ms: i64,
    pub live_records: bool,
    /// Open workout entered for an earlier day: `session.finish` needs `endedAt`.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub finish_needs_ended_at: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RecentTop {
    pub session_id: String,
    pub started_at: i64,
    pub top_set: GhostSet,
    pub set_count: i64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct TimeKg {
    pub t: i64,
    pub kg: f64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct LabelValueAt {
    pub label: String,
    pub value: String,
    pub at: i64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SpotlightView {
    pub block: SessionBlockView,
    pub recent: Vec<RecentTop>,
    pub e1rm_trend: Vec<TimeKg>,
    pub records: Vec<LabelValueAt>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PrescriptionRow {
    pub exercise_id: String,
    pub exercise_name: String,
    pub sets: Option<f64>,
    pub reps: Option<String>,
    pub rir: Option<String>,
    pub load_kg: Option<f64>,
    pub rule_id: Option<String>,
    pub is_deload: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CoachCard {
    pub id: String,
    pub rule_id: String,
    pub title: String,
    pub body: String,
    pub exercise_id: Option<String>,
    pub evidence: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ActiveSessionLite {
    pub id: String,
    pub title: Option<String>,
    pub started_at: i64,
    pub routine_id: Option<String>,
    pub set_count: i64,
    pub block_count: i64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Suggestion {
    pub routine_id: String,
    pub routine_name: String,
    pub reason: String,
    pub rows: Vec<PrescriptionRow>,
    pub est_minutes: i64,
    pub restart_gap_days: Option<i64>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TodayRoutine {
    pub id: String,
    pub name: String,
    pub folder_id: Option<String>,
    pub last_performed_at: Option<i64>,
    pub exercise_count: i64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct WeekMuscle {
    pub muscle: String,
    pub label: String,
    pub sets: f64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LastSessionLite {
    pub id: String,
    pub title: Option<String>,
    pub started_at: i64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TodayView {
    pub date: String,
    pub now: i64,
    pub units: Units,
    pub active_session: Option<ActiveSessionLite>,
    pub suggestion: Option<Suggestion>,
    pub routines: Vec<TodayRoutine>,
    pub readiness: Vec<ConditionDef>,
    pub coach_cards: Vec<CoachCard>,
    pub week_muscles: Vec<WeekMuscle>,
    pub last_session: Option<LastSessionLite>,
    pub streak_weeks: i64,
    pub session_count: i64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct HistoryRow {
    pub id: String,
    pub title: Option<String>,
    pub started_at: i64,
    pub ended_at: Option<i64>,
    pub duration_ms: i64,
    pub exercise_names: Vec<String>,
    pub set_count: i64,
    pub volume_kg: f64,
    pub pr_count: i64,
    pub media_count: i64,
    // optional widening (F9 history row summary: derive.ts summarizeSessions)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hard_sets: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rir_avg: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub headline_exercise_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub headline_e1rm: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub headline_delta_pct: Option<f64>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct HistoryPage {
    pub rows: Vec<HistoryRow>,
    pub next_cursor: Option<String>,
    pub total: i64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct HistoryBlock {
    pub id: String,
    pub rest_sec: Option<f64>,
    pub exercise: ExerciseLite,
    pub superset_group: Option<i64>,
    pub note: Option<String>,
    pub sets: Vec<LoggedSet>,
    pub prs: Vec<PrHit>,
    pub best_e1rm_kg: Option<f64>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct HistoryTotals {
    pub duration_ms: i64,
    pub set_count: i64,
    pub volume_kg: f64,
    pub pr_count: i64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ConditionValueOut {
    pub metric_id: String,
    pub name: String,
    pub unit: Option<String>,
    pub value: Json,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct VsPlanRow {
    pub exercise_name: String,
    pub planned_sets: Option<f64>,
    pub done_sets: i64,
    pub planned_load_kg: Option<f64>,
    pub top_load_kg: Option<f64>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct HistoryDetailView {
    pub session: SessionRow,
    pub routine: Option<IdName>,
    pub blocks: Vec<HistoryBlock>,
    pub totals: HistoryTotals,
    pub conditions: Vec<ConditionValueOut>,
    pub media: Vec<SessionMediaOut>,
    pub vs_plan: Option<Vec<VsPlanRow>>,
    pub units: Units,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CalendarDay {
    pub date: String,
    pub session_ids: Vec<String>,
    pub set_count: i64,
    pub label: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct CalendarMonth {
    pub month: String,
    pub days: Vec<CalendarDay>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PostSaveSummary {
    pub session_id: String,
    pub duration_ms: i64,
    pub set_count: i64,
    pub volume_kg: f64,
    pub prs: Vec<PrHitNamed>,
    pub vs_plan: Option<Vec<VsPlanRow>>,
    pub routine_updated: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PrHitNamed {
    #[serde(flatten)]
    pub hit: PrHit,
    pub exercise_name: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ExerciseListItem {
    #[serde(flatten)]
    pub lite: ExerciseLite,
    pub equipment: Option<String>,
    pub mechanic: Option<String>,
    pub tier: Option<String>,
    pub last_performed_at: Option<i64>,
    pub recent_rank: Option<i64>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ExerciseDetailPrefs {
    pub weight_unit: Option<String>,
    pub generator_excluded: bool,
    pub favorite: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ExerciseHistoryEntry {
    pub session_id: String,
    pub started_at: i64,
    pub sets: Vec<LoggedSet>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ExerciseDetailView {
    pub exercise: Json,
    pub lite: ExerciseLite,
    pub machine: Option<Json>,
    pub prefs: ExerciseDetailPrefs,
    pub has_logged_sets: bool,
    pub history: Vec<ExerciseHistoryEntry>,
    pub e1rm_series: Vec<TimeKg>,
    pub volume_series: Vec<TimeKg>,
    pub records: Vec<LabelValueAt>,
    pub similar: Vec<ExerciseLite>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct SeriesPoint {
    pub t: i64,
    pub v: f64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Tile {
    pub id: String,
    pub label: String,
    pub value: String,
    pub delta: Option<f64>,
    pub delta_label: Option<String>,
    pub series: Vec<SeriesPoint>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct MuscleSetsRow {
    pub muscle: String,
    pub label: String,
    pub sets: f64,
    pub target: Option<[f64; 2]>,
    pub band: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LiftRow {
    pub exercise_id: String,
    pub name: String,
    pub best_e1rm_kg: Option<f64>,
    pub delta_kg: Option<f64>,
    pub stalled: bool,
    pub series: Vec<SeriesPoint>,
    // widening: C2c verdict fields (derive.ts liftVerdict) so screens render without recomputing
    #[serde(skip_serializing_if = "Option::is_none")]
    pub verdict: Option<LiftVerdictOut>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct NotCounted {
    pub no_rir_sets: f64,
    pub unmapped: f64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LiftVerdictOut {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub score_n: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub score_basis: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub score_raise: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub score_formula: Option<String>,
    pub kind: String,
    pub word: String,
    pub state: Option<String>,
    pub rough: bool,
    pub n: i64,
    pub delta_pct: Option<f64>,
    pub score_pct: Option<f64>,
    pub score_level: Option<String>,
    pub claim: Option<String>,
    pub note: Option<String>,
    pub sessions_logged: i64,
    pub no_rir_sets: i64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Finding {
    pub id: String,
    pub kind: String,
    pub title: String,
    pub body: String,
    pub confidence: String,
    pub evidence_label: Option<String>,
    pub exercise_id: Option<String>,
    pub metric_id: Option<String>,
    pub sample_size: i64,
    pub detail: JsonMap,
}

/// Serialized with a `segment` tag (types.ts `ProgressView` union).
/// Widening beyond the frozen union: segments `volume` | `effort` | `body` | `coach` are additional variants.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(tag = "segment", rename_all = "camelCase")]
pub enum ProgressView {
    #[serde(rename = "overview", rename_all = "camelCase")]
    Overview { range: String, tiles: Vec<Tile>, muscle_sets: Vec<MuscleSetsRow>, weekly_volume: Vec<SeriesPoint>, bodyweight: Vec<SeriesPoint>,
        /// optional: sets in the last 7 days that are not fully counted (no RIR counted as hard, unmapped exercises).
        #[serde(skip_serializing_if = "Option::is_none")]
        not_counted: Option<NotCounted> },
    #[serde(rename = "strength", rename_all = "camelCase")]
    Strength { range: String, lifts: Vec<LiftRow> },
    #[serde(rename = "lab", rename_all = "camelCase")]
    Lab { range: String, findings: Vec<Finding>, teaser: Option<String> },
    #[serde(rename = "volume", rename_all = "camelCase")]
    Volume { range: String, extra: Json },
    #[serde(rename = "effort", rename_all = "camelCase")]
    Effort { range: String, extra: Json },
    #[serde(rename = "body", rename_all = "camelCase")]
    Body { range: String, extra: Json },
    #[serde(rename = "coach", rename_all = "camelCase")]
    Coach { range: String, extra: Json },
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Recommendation {
    pub id: String,
    pub text: String,
    pub finding_id: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FindingsView {
    pub findings: Vec<Finding>,
    pub recommendations: Vec<Recommendation>,
    pub min_sessions: i64,
    pub session_count: i64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RecordRow {
    pub exercise_id: String,
    pub exercise_name: String,
    pub kind: String,
    pub value_kg: Option<f64>,
    pub reps: Option<f64>,
    pub at: i64,
    pub session_id: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RecordsView {
    pub records: Vec<RecordRow>,
    pub recent: Vec<RecordRow>,
    pub total: i64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TopExercise {
    pub exercise_id: String,
    pub name: String,
    pub sets: i64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct MuscleSetsPair {
    pub muscle: String,
    pub sets: f64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MonthlyReport {
    pub month: String,
    pub sessions: i64,
    pub sets: i64,
    pub volume_kg: f64,
    pub pr_count: i64,
    pub top_exercises: Vec<TopExercise>,
    pub muscle_sets: Vec<MuscleSetsPair>,
    pub narrative: Vec<String>,
    /// local dates trained this month.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub training_days: Option<Vec<String>>,
    /// prior month's muscle sets (split comparison).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub prev_muscle_sets: Option<Vec<MuscleSetsPair>>,
    /// trailing months (oldest first, this month last) for the trend chart.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub trend: Option<Vec<MonthTrend>>,
    /// widening: the full domain report (stats/monthly-report.ts shape) for report screens.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<Json>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct YearReview {
    pub year: i64,
    pub sessions: i64,
    pub sets: i64,
    pub volume_kg: f64,
    pub hours_trained: f64,
    pub pr_count: i64,
    pub best_month: Option<String>,
    pub top_exercises: Vec<TopExercise>,
    pub streak_weeks: i64,
    /// sets per muscle over the year (Top muscle regions slide).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub region_sets: Option<Vec<MuscleSetsPair>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<Json>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ViewError {
    pub code: &'static str,
    pub op: &'static str,
    pub message: String,
}
impl std::fmt::Display for ViewError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{} ({}): {}", self.code, self.op, self.message)
    }
}
impl std::error::Error for ViewError {}
pub type VResult<T> = Result<T, ViewError>;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MonthTrend {
    pub month: String,
    pub sessions: i64,
    pub sets: i64,
    pub volume_kg: f64,
    pub duration_ms: i64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct StatsMuscle {
    pub muscle: String,
    pub label: String,
    pub sets: f64,
}
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct StatsRegion {
    pub region: String,
    pub label: String,
    pub sets: f64,
    pub prev_sets: f64,
}
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct StatsWeek {
    pub week_start: i64,
    pub sessions: i64,
}
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct StatsFavorite {
    pub exercise_id: String,
    pub name: String,
    pub sessions: i64,
}
/// `stats.get`: the Statistics screen (consistency, distribution, sets per muscle, body view by week, favorites).
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct StatsView {
    pub consistency: Vec<StatsWeek>,
    pub week_offset: i64,
    pub week_start: i64,
    pub week_end: i64,
    pub week_muscles: Vec<StatsMuscle>,
    pub last7: Vec<StatsMuscle>,
    pub distribution: Vec<StatsRegion>,
    pub favorites: Vec<StatsFavorite>,
    pub session_count: i64,
}
