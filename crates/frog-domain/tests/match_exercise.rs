mod common;
use serde_json::Value;
fn ser<T: serde::Serialize>(t: T) -> Value { serde_json::to_value(t).unwrap() }
fn n(v: &Value) -> f64 { v.as_f64().unwrap_or(f64::NAN) }
fn on(v: &Value) -> Option<f64> { v.as_f64() }
fn de<T: serde::de::DeserializeOwned>(v: &Value) -> T { serde_json::from_value(v.clone()).unwrap() }
fn os(v: &Value) -> Option<&str> { v.as_str() }

use frog_domain::domain::match_exercise::*;
#[test]
fn parity() {
    let fx = common::load("match_exercise");
    common::check(&fx, "normalizeExerciseName", |i| ser(normalize_exercise_name(i.as_str().unwrap_or(""))));
    common::check(&fx, "sameExerciseName", |i| ser(same_exercise_name(i[0].as_str().unwrap_or(""), i[1].as_str().unwrap_or(""))));
    common::check(&fx, "matchExerciseName", |i| { let c: Vec<MatchCandidate> = de(&i[1]); ser(match_exercise_name(i[0].as_str().unwrap_or(""), &c)) });
    common::check(&fx, "isConfidentMatch", |i| { let m: ExerciseMatch = de(&i[0]); ser(is_confident_match(&m, on(&i[1]))) });
    common::check(&fx, "MATCH_CONFIDENCE_THRESHOLD", |_| ser(MATCH_CONFIDENCE_THRESHOLD));
}
