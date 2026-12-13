mod common;
use frog_domain::tz::Tz;
use frog_domain::coach::bodyweight::*;
use frog_domain::coach::dormant::*;
use frog_domain::coach::e1rm::*;
use frog_domain::coach::evaluate::*;
use frog_domain::coach::grid::*;
use frog_domain::coach::history::build_ex_history;
use frog_domain::coach::nudges::*;
use frog_domain::coach::resolve::*;
use frog_domain::coach::time::*;
use frog_domain::coach::types::*;
use serde_json::{json, Value};
use std::collections::HashSet;

fn ser<T: serde::Serialize>(t: T) -> Value {
    serde_json::to_value(t).unwrap()
}
fn n(v: &Value) -> f64 {
    v.as_f64().unwrap_or(f64::NAN)
}
fn de<T: serde::de::DeserializeOwned>(v: &Value) -> T {
    serde_json::from_value(v.clone()).unwrap_or_else(|e| panic!("deserialize: {e}\n{v}"))
}

#[test]
fn parity() {
    let fx = common::load("coach");
    common::check(&fx, "evaluateCoach", |i| ser(evaluate_coach(&de::<CoachInput>(i))));
    common::check(&fx, "evaluateExercise", |i| {
        let input: CoachInput = de(&i[0]);
        match evaluate_exercise(&input, i[1].as_str().unwrap_or(""), None) {
            None => Value::Null,
            Some(r) => json!({ "suggestions": r.suggestions, "state": r.state, "notEvaluated": r.not_evaluated, "stalled": r.stalled }),
        }
    });
    common::check(&fx, "buildExHistory", |i| {
        let sessions: Vec<CoachSession> = de(&i[1]);
        let planned: Option<PlannedTarget> = de(&i[2]);
        ser(build_ex_history(i[0].as_str().unwrap_or(""), &sessions, planned.as_ref()))
    });
    common::check(&fx, "resolve", |i| {
        let sug: Vec<CoachSuggestion> = de(&i["suggestions"]);
        let ex: Vec<CoachExercise> = de(&i["exercises"]);
        let bad: HashSet<String> = de(&i["badDayExercises"]);
        let r = resolve(sug, &ResolveOpts { exercises: &ex, dismissed: &[], rules_off: &[], as_of: n(&i["asOf"]), bad_day_exercises: &bad });
        json!({ "suggestions": r.suggestions, "suppressed": r.suppressed })
    });
    common::check(&fx, "isDismissed", |i| {
        let s: CoachSuggestion = de(&i[0]);
        let d: Vec<DismissRecord> = de(&i[1]);
        let off: Vec<CoachRuleId> = de(&i[2]);
        ser(is_dismissed(&s, &d, &off, n(&i[3])))
    });
    common::check(&fx, "selectInSetNudges", |i| {
        let s: Vec<CoachSuggestion> = de(&i[0]);
        let sess: NudgeSession = de(&i[1]);
        ser(select_in_set_nudges(&s, &sess))
    });
    common::check(&fx, "localDayIndex", |i| ser(local_day_index(n(&i[0]), &Tz::fixed(n(&i[1]) as i64))));
    common::check(&fx, "localMinuteOfDay", |i| ser(local_minute_of_day(n(&i[0]), &Tz::fixed(n(&i[1]) as i64))));
    common::check(&fx, "weekKey", |i| ser(week_key(n(&i[0]), &Tz::fixed(n(&i[1]) as i64), n(&i[2]))));
    common::check(&fx, "sevenDayAverage", |i| {
        let e: Vec<BodyweightEntry> = de(&i[0]);
        let (avg, cnt) = seven_day_average(&e, n(&i[1]));
        json!({ "avg": avg, "n": cnt })
    });
    common::check(&fx, "bodyweightSummary", |i| {
        let e: Option<Vec<BodyweightEntry>> = de(&i[0]);
        ser(bodyweight_summary(e.as_deref(), n(&i[1])))
    });
    common::check(&fx, "brzycki", |i| ser(brzycki(n(&i[0]), n(&i[1]), n(&i[2])).map(|b| json!({ "value": b.value, "flagged": b.flagged }))));
    common::check(&fx, "round05", |i| ser(round05(n(i))));
    common::check(&fx, "median", |i| {
        let xs: Vec<f64> = de(i);
        ser(median(&xs).unwrap_or(f64::NAN))
    });
    common::check(&fx, "declinedMoreThan", |i| ser(declined_more_than(n(&i[0]), n(&i[1]), n(&i[2]))));
    common::check(&fx, "gridKg", |i| {
        let e: CoachExercise = de(i);
        ser(grid_kg(&e))
    });
    common::check(&fx, "nextLoad", |i| {
        let e: CoachExercise = de(&i[0]);
        ser(next_load(&e, n(&i[1])))
    });
    common::check(&fx, "roundToGrid", |i| ser(round_to_grid(n(&i[0]), n(&i[1]))));
    common::check(&fx, "clampRir", |i| {
        let r: [f64; 2] = de(&i[0]);
        ser(clamp_rir(r, i[1].as_bool().unwrap_or(false)))
    });
    common::check(&fx, "dormantNotEvaluated", |i| {
        let f: Option<FeatureMap> = de(i);
        ser(dormant_not_evaluated(&f.unwrap_or_default()))
    });
    common::check(&fx, "DORMANT_RULES", |_| {
        Value::Array(DORMANT_RULES.iter().map(|r| json!({ "ruleId": r.rule_id, "needs": r.needs, "note": r.note })).collect())
    });
}
