//! Port of program/types.ts, plus the few cross-module types the program module needs
//! (repo/types RoutineExerciseInput/RoutineSetInput, generator/types SelectableExercise/GeneratedProgram,
//! db/schema TrainingStatus), mirrored to the TS JSON shape. TS `number` = f64 unless noted.
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// TS RuleId (`R7`, `C12`, ...). Plain string; validity is checked by the evidence module.
pub type RuleId = String;
/// 0 = Sunday.
pub type ProgramWeekday = u8;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase", rename_all_fields = "camelCase")]
pub enum ProgramSchedule {
    Interval { every_days: f64 },
    Weekdays { days: Vec<ProgramWeekday> },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum SlotRole {
    MainCompound,
    Compound,
    Isolation,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SlotStability {
    Stable,
    Moderate,
    Free,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum RegionCellKey {
    QuadsVasti,
    QuadsRf,
    HamsHinge,
    HamsBiarticular,
    Glutes,
    TricepsLong,
    Biceps,
    SideDelts,
    CalvesGastroc,
    Chest,
    UpperChest,
    Back,
    VerticalPress,
    Trunk,
}

impl RegionCellKey {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::QuadsVasti => "quads-vasti",
            Self::QuadsRf => "quads-rf",
            Self::HamsHinge => "hams-hinge",
            Self::HamsBiarticular => "hams-biarticular",
            Self::Glutes => "glutes",
            Self::TricepsLong => "triceps-long",
            Self::Biceps => "biceps",
            Self::SideDelts => "side-delts",
            Self::CalvesGastroc => "calves-gastroc",
            Self::Chest => "chest",
            Self::UpperChest => "upper-chest",
            Self::Back => "back",
            Self::VerticalPress => "vertical-press",
            Self::Trunk => "trunk",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MenuEntry {
    pub match_key: String,
    pub stability: SlotStability,
    pub joint_action: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub why: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Warmup {
    Ramp2,
    Ramp1,
    None,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SlotPrescription {
    pub sets: f64,
    pub reps: [f64; 2],
    pub rir: [f64; 2],
    pub rest_sec: [f64; 2],
    pub warmup: Warmup,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Credits {
    pub direct: Vec<String>,
    pub indirect: Vec<String>,
}

/// TS `Partial<Pick<SlotPrescription, "sets">>`.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct SetsOverride {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sets: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SlotTemplate {
    pub slot: String,
    pub role: SlotRole,
    pub credits: Credits,
    pub region: RegionCellKey,
    pub joint_actions: Vec<String>,
    pub menu: Vec<MenuEntry>,
    pub rx: SlotPrescription,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub heavy_reps: Option<[f64; 2]>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub per_session: Option<BTreeMap<String, SetsOverride>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub only_sessions: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub first_set_max: Option<bool>,
    pub rules: Vec<RuleId>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SessionTemplate {
    pub id: String,
    pub name: String,
    pub slots: Vec<SlotTemplate>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeloadRule {
    pub every_weeks: f64,
    pub set_fraction: f64,
    pub rir: [f64; 2],
    pub e1rm_drop_pct: f64,
    pub consecutive_weeks: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FixedBlock {
    pub training_weeks: f64,
    pub deload_week: Option<f64>,
    pub retest_week: bool,
    /// Keyed by the JS string form of the 1-based week.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub week_rir: Option<BTreeMap<String, [f64; 2]>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hold_load_weeks: Option<Vec<f64>>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum BlockPlan {
    Continuous { deload: DeloadRule },
    Fixed { fixed: FixedBlock, deload: DeloadRule },
}

impl BlockPlan {
    pub fn deload(&self) -> &DeloadRule {
        match self {
            BlockPlan::Continuous { deload } | BlockPlan::Fixed { deload, .. } => deload,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ProgramGoal {
    Muscle,
    Strength,
    General,
    Maintain,
}

/// db/schema TrainingStatus.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum TrainingStatus {
    New,
    Intermediate,
    Experienced,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct BuilderAnswers {
    pub schedule: ProgramSchedule,
    pub goal: ProgramGoal,
    pub status: TrainingStatus,
    /// EquipmentKind strings.
    pub equipment: Vec<String>,
    /// SessionLengthMinutes (30|45|60|75|90).
    pub minutes: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum FirstSet {
    Off,
    Top,
    Max,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RepBias {
    Heavy,
    Research,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Grouping {
    JointAction,
    Region,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Philosophy {
    pub first_set: FirstSet,
    pub rep_bias: RepBias,
    pub grouping: Grouping,
}

/// TS `Pick<Philosophy, "repBias" | "firstSet">`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PhilosophyLite {
    pub rep_bias: RepBias,
    pub first_set: FirstSet,
}

pub const DEFAULT_PHILOSOPHY: Philosophy = Philosophy {
    first_set: FirstSet::Top,
    rep_bias: RepBias::Heavy,
    grouping: Grouping::JointAction,
};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Rotation {
    Same,
    Cycle,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum TemplateAuthor {
    FrogDefault,
    ResearchA,
    ResearchB,
    ResearchC,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct MinutesRange {
    pub min: f64,
    pub max: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Provenance {
    pub program_doc: String,
    pub rules: Vec<RuleId>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProgramTemplate {
    pub id: String,
    pub name: String,
    pub summary: String,
    pub short: String,
    pub author: TemplateAuthor,
    pub schedule: ProgramSchedule,
    pub sessions: Vec<SessionTemplate>,
    pub rotation: Rotation,
    pub block: BlockPlan,
    pub goal: ProgramGoal,
    pub philosophy: Philosophy,
    pub expected_weekly: BTreeMap<String, f64>,
    pub minutes: MinutesRange,
    pub provenance: Provenance,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SlotOverride {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub session: Option<String>,
    pub slot: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sets: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reps: Option<[f64; 2]>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rir: Option<[f64; 2]>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rest_sec: Option<[f64; 2]>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub exercise_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub remove: Option<bool>,
}

pub type ProgramPatch = Vec<SlotOverride>;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedBlock {
    pub started_at: Option<f64>,
    pub every_weeks: f64,
    /// TS keeps any object here verbatim (parse does not validate it), so it stays raw JSON.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fixed: Option<serde_json::Value>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedProgramConfig {
    pub template_id: String,
    pub answers: BuilderAnswers,
    pub philosophy: Philosophy,
    pub block: SavedBlock,
    pub overrides: Vec<SlotOverride>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ViewSlot {
    pub slot: String,
    pub role: SlotRole,
    pub credits: Credits,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub region: Option<RegionCellKey>,
    pub rx: SlotPrescription,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub first_set_max: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rules: Option<Vec<RuleId>>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ViewSession {
    pub id: String,
    pub name: String,
    pub slots: Vec<ViewSlot>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProgramView {
    pub schedule: ProgramSchedule,
    pub rotation: Rotation,
    pub sessions: Vec<ViewSession>,
    pub block: Option<BlockPlan>,
    pub goal: ProgramGoal,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub philosophy: Option<PhilosophyLite>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub max_minutes: Option<f64>,
}

// ---- repo/types.ts ----

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RoutineSetInput {
    pub set_no: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub set_type: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub target_weight_kg: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub target_reps: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub target_reps_max: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub target_duration_sec: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub target_distance_m: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub target_rir_min: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub target_rir_max: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub laterality: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RoutineExerciseInput {
    pub exercise_id: String,
    pub order_index: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub superset_group: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rest_sec: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
    pub sets: Vec<RoutineSetInput>,
}

// ---- generator/types.ts ----

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct GeneratedRoutine {
    pub name: String,
    pub exercises: Vec<RoutineExerciseInput>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct GeneratedProgram {
    pub name: String,
    pub routines: Vec<GeneratedRoutine>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct MuscleTarget {
    pub muscle: String,
    pub tier: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SelectableExercise {
    pub id: String,
    pub name: String,
    pub is_custom: bool,
    pub equipment: Option<String>,
    pub exercise_type: String,
    pub muscle_targets: Option<Vec<MuscleTarget>>,
    pub mechanic: Option<String>,
}
