//! Port of program/recommend.ts (+ templates/index.ts, which has no Rust file of its own:
//! `program_templates` / `template_by_id` live here).
use super::templates::{frog_default::frog_default, research_a::research_a, research_b::research_b, research_c::research_c};
use super::types::*;
use serde::{Deserialize, Serialize};

/// Catalog order: the Frog default leads (F8).
pub fn program_templates() -> Vec<ProgramTemplate> {
    vec![frog_default(), research_a(), research_b(), research_c()]
}

pub fn template_by_id(id: &str) -> Option<ProgramTemplate> {
    program_templates().into_iter().find(|t| t.id == id)
}

pub fn default_answers() -> BuilderAnswers {
    BuilderAnswers {
        schedule: ProgramSchedule::Interval { every_days: 2.0 },
        goal: ProgramGoal::Muscle,
        status: TrainingStatus::Intermediate,
        equipment: ["barbell", "ez_bar", "dumbbell", "machine", "cable", "bodyweight", "plate", "other"]
            .iter()
            .map(|s| s.to_string())
            .collect(),
        minutes: 60.0,
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum ProgramRecommendation {
    Template { template: ProgramTemplate },
    Legacy,
}

pub fn recommend_template(a: &BuilderAnswers) -> ProgramRecommendation {
    let by_id = |id: &str| ProgramRecommendation::Template {
        template: template_by_id(id).unwrap_or_else(frog_default),
    };
    match &a.schedule {
        ProgramSchedule::Interval { .. } => by_id("frog-default"),
        ProgramSchedule::Weekdays { days } => {
            let n = days.len();
            if n == 3 {
                return by_id("research-b");
            }
            if a.goal == ProgramGoal::Maintain || n <= 2 {
                return by_id("frog-default");
            }
            ProgramRecommendation::Legacy
        }
    }
}
