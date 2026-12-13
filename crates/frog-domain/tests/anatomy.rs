mod common;
use frog_domain::domain::anatomy::*;
use serde_json::{json, Value};
fn ser<T: serde::Serialize>(t: T) -> Value { serde_json::to_value(t).unwrap() }
fn de<T: serde::de::DeserializeOwned>(v: &Value) -> T { serde_json::from_value(v.clone()).unwrap() }
fn s(v: &Value) -> &str { v.as_str().unwrap_or("") }
fn targets(v: &Value) -> Option<Vec<MuscleTarget>> { if v.is_null() { None } else { Some(de(v)) } }

#[test]
fn parity() {
    let fx = common::load("anatomy");
    common::check(&fx, "tables", |_| {
        let region_labels: Value = Value::Object(MUSCLE_REGIONS.iter().map(|r| (ser(r).as_str().unwrap().to_string(), json!(muscle_region_label(*r)))).collect());
        json!({
            "MUSCLES": MUSCLES, "MUSCLE_REGIONS": MUSCLE_REGIONS, "MUSCLE_REGION_LABELS": region_labels,
            "MUSCLE_REGION": MUSCLE_REGION.iter().map(|(k, r)| json!([k, r])).collect::<Vec<_>>(),
            "JOINT_ACTIONS": JOINT_ACTIONS, "ACTION_RATINGS": ACTION_RATINGS,
            "MUSCLE_ALIASES": MUSCLE_ALIASES.iter().map(|(k, v)| json!([k, v])).collect::<Vec<_>>(),
        })
    });
    common::check(&fx, "regionOf", |i| ser(region_of(s(i))));
    common::check(&fx, "musclesInRegion", |i| ser(muscles_in_region(de(i))));
    common::check(&fx, "roleAt", |i| { let t = targets(&i[0]).unwrap(); ser(role_at(&t, i[1].as_u64().unwrap() as usize)) });
    common::check(&fx, "primaryMuscles", |i| ser(primary_muscles(targets(i).as_deref())));
    common::check(&fx, "secondaryMuscles", |i| ser(secondary_muscles(targets(i).as_deref())));
    common::check(&fx, "muscleLabel", |i| ser(muscle_label(s(i))));
    common::check(&fx, "muscleLabelMatches", |i| ser(muscle_label_matches(s(&i[0]), s(&i[1]))));
    common::check(&fx, "jointActionLabel", |i| ser(joint_action_label(s(i))));
    common::check(&fx, "tierRank", |i| ser(tier_rank(de::<Option<Tier>>(i))));
    common::check(&fx, "ratingsForMuscle", |i| ser(ratings_for_muscle(s(i))));
    common::check(&fx, "ratingsForExercise", |i| {
        let ja: Option<Vec<String>> = de(&i["jointActions"]);
        ser(ratings_for_exercise(ja.as_deref(), targets(&i["muscleTargets"]).as_deref()))
    });
    common::check(&fx, "groupByPrimaryMuscle", |i| {
        let items: Vec<(String, Option<Vec<MuscleTarget>>)> = i.as_array().unwrap().iter().map(|x| (s(&x["name"]).to_string(), targets(&x["muscleTargets"]))).collect();
        let g = group_by_primary_muscle(items, |it| it.1.as_deref());
        ser(g.iter().map(|g| json!({"key": g.key, "label": g.label, "items": g.items.iter().map(|it| json!({"name": it.0, "muscleTargets": it.1})).collect::<Vec<_>>()})).collect::<Vec<_>>())
    });
}
