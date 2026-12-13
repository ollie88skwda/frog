//! Port of generator/types.ts. `GeneratedProgram`, `GeneratedRoutine`, `SelectableExercise` live in `program::types`.
pub use crate::program::types::{GeneratedProgram, GeneratedRoutine, SelectableExercise};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum GeneratorGoal {
    Muscle,
    Strength,
    General,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum GeneratorExperience {
    Beginner,
    Intermediate,
    Advanced,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GeneratorConfig {
    pub goal: GeneratorGoal,
    pub experience: GeneratorExperience,
    pub equipment: Vec<String>,
    /// 2..=6 (anything else is rejected by `generate_program`, where TS would throw).
    pub days_per_week: u8,
    pub minutes_per_workout: f64,
    #[serde(default)]
    pub focus_muscle: Option<String>,
}
