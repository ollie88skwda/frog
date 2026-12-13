//! Port of program/templates/research-c.ts.
use super::research_b::*;
use crate::program::deload::default_deload_rule;
use crate::program::types::*;
use std::collections::BTreeMap;

pub fn research_c() -> ProgramTemplate {
    let mut week_rir = BTreeMap::new();
    week_rir.insert("1".to_string(), [2.0, 3.0]);
    week_rir.insert("5".to_string(), [1.0, 2.0]);
    ProgramTemplate {
        id: "research-c".into(),
        name: "Research C: 6-week block".into(),
        summary: "Program B as a fixed block: five training weeks, a deload week, then a retest week. A block checks that the plan is workable; six weeks of logs do not measure muscle growth.".into(),
        short: "Program B as a 6-week block.".into(),
        author: TemplateAuthor::ResearchC,
        sessions: program_b_sessions(),
        block: BlockPlan::Fixed {
            fixed: FixedBlock {
                training_weeks: 5.0,
                deload_week: Some(6.0),
                retest_week: true,
                week_rir: Some(week_rir),
                hold_load_weeks: Some(vec![5.0]),
            },
            deload: DeloadRule { every_weeks: 6.0, ..default_deload_rule() },
        },
        expected_weekly: program_b_weekly(),
        minutes: MinutesRange { min: 50.0, max: 66.0 },
        provenance: Provenance {
            program_doc: "programs/six-week-block.md".into(),
            rules: ["R6", "R7b", "R8b", "R10", "R17", "R25", "C14"].iter().map(|s| s.to_string()).collect(),
        },
        ..research_b()
    }
}
