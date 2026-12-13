//! Port of program/templates/research-b.ts.
use super::slots::*;
use crate::program::deload::default_deload_rule;
use crate::program::types::*;
use std::collections::BTreeMap;

fn with_sets(
    s: SlotTemplate,
    slot: &str,
    per_session: Option<BTreeMap<String, SetsOverride>>,
    only_sessions: Option<Vec<String>>,
) -> SlotTemplate {
    SlotTemplate { slot: slot.to_string(), per_session, only_sessions, ..s }
}

fn ps(entries: &[(&str, f64)]) -> Option<BTreeMap<String, SetsOverride>> {
    Some(entries.iter().map(|(k, v)| (k.to_string(), SetsOverride { sets: Some(*v) })).collect())
}

/// Slot order follows the doc: 1, 1b, 2, 3, 4, 5, 6, 7a/7b, 8, 9.
pub fn program_b_slots() -> Vec<SlotTemplate> {
    vec![
        with_sets(slot_leg_press(), "1", None, None),
        with_sets(slot_leg_ext(), "1b", None, None),
        with_sets(slot_rdl(), "2", None, None),
        with_sets(slot_incline_press(), "3", ps(&[("mon", 4.0)]), None),
        with_sets(slot_pull(), "4", ps(&[("wed", 4.0)]), None),
        with_sets(slot_lateral_raise(), "5", ps(&[("fri", 4.0)]), None),
        with_sets(slot_seated_curl(), "6", None, None),
        with_sets(slot_cable_curl(), "7a", None, None),
        with_sets(slot_overhead_triceps(), "7b", None, None),
        with_sets(slot_calf(), "8", ps(&[("mon", 4.0), ("wed", 3.0), ("fri", 3.0)]), None),
        with_sets(slot_hip_thrust(), "9", None, Some(vec!["wed".to_string()])),
    ]
}

pub fn program_b_sessions() -> Vec<SessionTemplate> {
    [("mon", "Monday"), ("wed", "Wednesday"), ("fri", "Friday")]
        .iter()
        .map(|(id, name)| SessionTemplate { id: id.to_string(), name: name.to_string(), slots: program_b_slots() })
        .collect()
}

pub fn program_b_weekly() -> BTreeMap<String, f64> {
    [
        ("quads", 15.0),
        ("hamstrings", 15.5),
        ("glutes", 10.0),
        ("upper-pecs", 10.0),
        ("lats", 10.0),
        ("mid-traps-rhomboids", 10.0),
        ("side-delts", 10.0),
        ("triceps", 11.0),
        ("biceps", 11.0),
        ("calves", 10.0),
    ]
    .iter()
    .map(|(k, v)| (k.to_string(), *v))
    .collect()
}

pub fn research_b() -> ProgramTemplate {
    ProgramTemplate {
        id: "research-b".into(),
        name: "Research B: full body 3× a week".into(),
        summary: "Monday, Wednesday, Friday. Three full-body sessions with small set differences per day; isolation at 10-15 reps.".into(),
        short: "Mon, Wed, Fri full-body sessions.".into(),
        author: TemplateAuthor::ResearchB,
        schedule: ProgramSchedule::Weekdays { days: vec![1, 3, 5] },
        rotation: Rotation::Cycle,
        sessions: program_b_sessions(),
        block: BlockPlan::Continuous { deload: default_deload_rule() },
        goal: ProgramGoal::Muscle,
        philosophy: Philosophy { first_set: FirstSet::Off, rep_bias: RepBias::Research, grouping: Grouping::JointAction },
        expected_weekly: program_b_weekly(),
        minutes: MinutesRange { min: 50.0, max: 66.0 },
        provenance: Provenance {
            program_doc: "programs/full-body-3x-week.md".into(),
            rules: ["R1", "R4", "R6", "R7", "R7b", "R8b", "R10", "R12b", "R15", "R17"].iter().map(|s| s.to_string()).collect(),
        },
    }
}
