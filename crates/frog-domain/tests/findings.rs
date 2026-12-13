mod common;
use frog_domain::findings::conditions::*;
use frog_domain::findings::recommendations::*;
use frog_domain::findings::series::*;
use frog_domain::findings::teaser::*;
use frog_domain::findings::types::*;
use serde_json::Value;
fn ser<T: serde::Serialize>(t: T) -> Value { serde_json::to_value(t).unwrap() }
fn sess(v: &Value) -> Vec<FindingsSessionInput> { serde_json::from_value(v.clone()).unwrap() }
/// JS Map -> [[key, value]] entries.
fn entries<T: serde::Serialize>(m: Vec<(String, T)>) -> Value { Value::Array(m.into_iter().map(|(k, v)| Value::Array(vec![Value::String(k), ser(v)])).collect()) }

#[test]
fn parity_series() {
    let fx = common::load("series");
    common::check(&fx, "sessionTopsByExercise", |i| entries(session_tops_by_exercise(&sess(i))));
    common::check(&fx, "overRepCapExercises", |i| entries(over_rep_cap_exercises(&sess(i))));
    common::check(&fx, "sessionVolumeByExercise", |i| entries(session_volume_by_exercise(&sess(i))));
    common::check(&fx, "rirStatsByExercise", |i| ser(rir_stats_by_exercise(&sess(&i[0]), i[1].as_str().unwrap())));
}

#[test]
fn parity_conditions() {
    let fx = common::load("findings_conditions");
    let ms = |v: &Value| -> Vec<ConditionMetricDef> { serde_json::from_value(v.clone()).unwrap() };
    common::check(&fx, "conditionFindings", |i| ser(condition_findings(&sess(&i[0]), &ms(&i[1]))));
    common::check(&fx, "conditionCountdowns", |i| ser(condition_countdowns(&sess(&i[0]), &ms(&i[1]))));
}

#[test]
fn parity_teaser() {
    let fx = common::load("teaser");
    common::check(&fx, "progressionFindings", |i| ser(progression_findings(&sess(i))));
}

#[test]
fn parity_recommendations() {
    let fx = common::load("recommendations");
    common::check(&fx, "recommendationsForExercise", |i| {
        let t: TrendFinding = serde_json::from_value(i[2].clone()).unwrap();
        ser(recommendations_for_exercise(i[0].as_str().unwrap(), &sess(&i[1]), &t))
    });
}
