mod common;
use frog_domain::program::config::*;
use frog_domain::program::deload::*;
use frog_domain::program::recommend::*;
use frog_domain::program::resolve::*;
use frog_domain::program::rules::PROGRAM_RULES;
use frog_domain::program::schedule::*;
use frog_domain::program::types::*;
use frog_domain::program::validate::*;
use frog_domain::program::view::*;
use frog_domain::program::volume::*;
use serde_json::{json, Value};

fn ser<T: serde::Serialize>(t: T) -> Value {
    serde_json::to_value(t).unwrap()
}
fn de<T: serde::de::DeserializeOwned>(v: &Value) -> T {
    serde_json::from_value(v.clone()).unwrap_or_else(|e| panic!("deserialize {v}: {e}"))
}
fn tpl(v: &Value) -> ProgramTemplate {
    template_by_id(v.as_str().unwrap()).unwrap()
}
fn on(v: &Value) -> Option<f64> {
    v.as_f64()
}

#[test]
fn parity() {
    let fx = common::load("program");
    common::check(&fx, "programTemplates", |_| ser(program_templates()));
    common::check(&fx, "templateById", |i| ser(template_by_id(i.as_str().unwrap())));
    common::check(&fx, "defaultAnswers", |_| ser(default_answers()));
    common::check(&fx, "programRules", |_| ser(PROGRAM_RULES));
    common::check(&fx, "recommendTemplate", |i| {
        let a: BuilderAnswers = de(i);
        match recommend_template(&a) {
            ProgramRecommendation::Template { template } => json!({"kind": "template", "templateId": template.id}),
            ProgramRecommendation::Legacy => json!({"kind": "legacy"}),
        }
    });
    common::check(&fx, "viewOf", |i| {
        let opts: ViewOptions = if i[1].is_null() { ViewOptions::default() } else { de(&i[1]) };
        ser(view_of(&tpl(&i[0]), &opts))
    });
    common::check(&fx, "maintainSets", |i| ser(maintain_sets(i.as_f64().unwrap())));
    common::check(&fx, "repsFor", |i| {
        let rx: SlotPrescription = de(&i[0]["rx"]);
        let heavy: Option<[f64; 2]> = de(&i[0]["heavyReps"]);
        ser(reps_for(heavy, &rx, de(&i[1])))
    });
    common::check(&fx, "weeklySets", |i| {
        let v: ProgramView = de(i);
        ser(weekly_sets_view(&v))
    });
    common::check(&fx, "summarizeSession", |i| {
        let slots: Vec<ViewSlot> = de(&i[2]);
        ser(summarize_session(i[0].as_str().unwrap(), i[1].as_str().unwrap(), &slots))
    });
    common::check(&fx, "weeklyFrequency", |i| {
        let v: ProgramView = de(&i[0]);
        ser(weekly_frequency(&v.schedule, &v.sessions, i[1].as_str().unwrap()))
    });
    common::check(&fx, "estimateMinutes", |i| {
        let slots: Vec<ViewSlot> = de(i);
        ser(estimate_minutes(&slots))
    });
    common::check(&fx, "sessionsPerWeek", |i| ser(sessions_per_week(&de(i))));
    common::check(&fx, "occurrencesPerWeek", |i| {
        let schedule: ProgramSchedule = de(&i["schedule"]);
        let sessions: Vec<ViewSession> = de(&i["sessions"]);
        ser(occurrences_per_week(&schedule, &sessions))
    });
    common::check(&fx, "blockWeek", |i| ser(block_week(&de(&i[0]), i[1].as_f64().unwrap(), i[2].as_f64().unwrap(), 0, &frog_domain::tz::Tz::utc())));
    common::check(&fx, "fixedBlockWeeks", |i| match de::<BlockPlan>(i) {
        BlockPlan::Fixed { fixed, .. } => ser(fixed_block_weeks(&fixed)),
        _ => Value::Null,
    });
    common::check(&fx, "blockStateForWeek", |i| ser(block_state_for_week(&de(&i[0]), on(&i[1]))));
    common::check(&fx, "blockStateAt", |i| ser(block_state_at(&de(&i[0]), &de(&i[1]), on(&i[2]), i[3].as_f64().unwrap(), 0, &frog_domain::tz::Tz::utc())));
    common::check(&fx, "needsRestart", |i| ser(needs_restart(i.as_f64().unwrap())));
    common::check(&fx, "restartLoadKg", |i| {
        ser(restart_load_kg(i[0].as_f64().unwrap(), i[1].as_f64().unwrap(), on(&i[2]).unwrap_or(PROGRAM_RULES.restart_default_pct)))
    });
    common::check(&fx, "deloadSetCount", |i| ser(deload_set_count(i[0].as_f64().unwrap(), on(&i[1]).unwrap_or(PROGRAM_RULES.deload_set_fraction))));
    common::check(&fx, "applyDeload", |i| {
        let exs: Vec<RoutineExerciseInput> = de(&i[0]);
        let rule: DeloadSetRule = if i[1].is_null() { default_set_rule() } else { de(&i[1]) };
        ser(apply_deload(&exs, &rule))
    });
    common::check(&fx, "deloadTriggered", |i| {
        let a: Vec<f64> = de(&i[0]);
        let rule: DeloadTriggerRule = if i[1].is_null() { default_trigger_rule() } else { de(&i[1]) };
        ser(deload_triggered(&a, &rule))
    });
    common::check(&fx, "validateProgram", |i| ser(validate_program(&de(i), &PROGRAM_RULES)));
    common::check(&fx, "fitToMinutes", |i| ser(fit_to_minutes(&de(&i[0]), i[1].as_f64().unwrap(), &PROGRAM_RULES)));
    common::check(&fx, "resolveTemplate", |i| {
        let lib: Vec<SelectableExercise> = de(&i[1]);
        let opts: ResolveOptions = de(&i[2]);
        ser(resolve_template(&tpl(&i[0]), &lib, &opts))
    });
    common::check(&fx, "exerciseAvailable", |i| {
        let e: SelectableExercise = de(&i[0]);
        let eq: Option<Vec<String>> = de(&i[1]);
        let ex: Vec<String> = de(&i[2]);
        let eqs = eq.map(|v| v.into_iter().collect::<std::collections::HashSet<_>>());
        ser(exercise_available(&e, eqs.as_ref(), &ex.into_iter().collect()))
    });
    common::check(&fx, "pickMenuEntry", |i| {
        let menu: Vec<MenuEntry> = de(&i[0]);
        let pool: Vec<SelectableExercise> = de(&i[1]);
        ser(pick_menu_entry(&menu, &pool))
    });
    common::check(&fx, "setTargets", |i| {
        let rx: SlotPrescription = de(&i[0]["rx"]);
        let fsm: Option<bool> = de(&i[0]["firstSetMax"]);
        ser(set_targets(&rx, fsm, de(&i[1])))
    });
    common::check(&fx, "buildSavedConfig", |i| {
        let opts: BuildOpts = de(&i[2]);
        ser(build_saved_config(&tpl(&i[0]), &de(&i[1]), &opts))
    });
    common::check(&fx, "parseSavedProgramConfig", |i| ser(parse_saved_program_config(i)));
}
