//! Port of program/templates/frog-default.ts.
use super::slots::*;
use crate::program::deload::default_deload_rule;
use crate::program::types::*;
use std::collections::BTreeMap;

/// The Program A session, 24 working sets.
pub fn program_a_slots() -> Vec<SlotTemplate> {
    vec![
        slot_leg_press(),
        slot_leg_ext(),
        slot_rdl(),
        slot_chest_press(),
        slot_row(),
        slot_lateral_raise(),
        slot_incline_curl(),
        slot_overhead_triceps(),
        slot_calf(),
    ]
}

pub fn program_a_weekly() -> BTreeMap<String, f64> {
    [
        ("quads", 17.5),
        ("hamstrings", 10.5),
        ("glutes", 10.5),
        ("pecs", 10.5),
        ("lats", 10.5),
        ("mid-traps-rhomboids", 10.5),
        ("side-delts", 10.5),
        ("calves", 10.5),
        ("biceps", 12.25),
        ("triceps", 12.25),
    ]
    .iter()
    .map(|(k, v)| (k.to_string(), *v))
    .collect()
}

pub fn frog_default() -> ProgramTemplate {
    ProgramTemplate {
        id: "frog-default".into(),
        name: "Frog default".into(),
        summary: "Oliver's method. Top set first, 4-8 reps, 1-3 RIR, every other day. Where this goes beyond the evidence, the Why sheet says so.".into(),
        short: "Top set first, every other day.".into(),
        author: TemplateAuthor::FrogDefault,
        schedule: ProgramSchedule::Interval { every_days: 2.0 },
        rotation: Rotation::Same,
        sessions: vec![SessionTemplate { id: "full".into(), name: "Full body".into(), slots: program_a_slots() }],
        block: BlockPlan::Continuous { deload: default_deload_rule() },
        goal: ProgramGoal::Muscle,
        philosophy: Philosophy { first_set: FirstSet::Top, rep_bias: RepBias::Heavy, grouping: Grouping::JointAction },
        expected_weekly: program_a_weekly(),
        minutes: MinutesRange { min: 47.0, max: 59.0 },
        provenance: Provenance {
            program_doc: "programs/full-body-every-other-day.md".into(),
            rules: ["R1", "R3", "R6", "R7", "R7b", "R8b", "R10", "R12b", "R13", "R15", "R17", "R17b"]
                .iter()
                .map(|s| s.to_string())
                .collect(),
        },
    }
}
