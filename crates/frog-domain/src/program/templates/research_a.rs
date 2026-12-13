//! Port of program/templates/research-a.ts.
use super::frog_default::*;
use crate::program::types::*;

pub fn research_a() -> ProgramTemplate {
    ProgramTemplate {
        id: "research-a".into(),
        name: "Research A: full body every other day".into(),
        summary: "The same full-body session every other day, as the research notes lay it out: isolation at 10-15 reps, flat 1-3 RIR.".into(),
        short: "Same full-body session every other day.".into(),
        author: TemplateAuthor::ResearchA,
        sessions: vec![SessionTemplate { id: "full".into(), name: "Full body".into(), slots: program_a_slots() }],
        philosophy: Philosophy { first_set: FirstSet::Off, rep_bias: RepBias::Research, grouping: Grouping::JointAction },
        expected_weekly: program_a_weekly(),
        ..frog_default()
    }
}
