mod common;
use frog_domain::records::types::RecordsSessionInput;
use frog_domain::stats::aggregate::*;
use frog_domain::stats::monthly_report::*;
use frog_domain::stats::year_review::*;
use frog_domain::tz::Tz;
use serde_json::{json, Value};

fn de<T: serde::de::DeserializeOwned>(v: &Value) -> T { serde_json::from_value(v.clone()).unwrap() }
fn i(v: &Value) -> i64 { v.as_f64().unwrap_or(0.0) as i64 }
fn tz(v: &Value) -> Tz { Tz::iana(v.as_str().unwrap_or("UTC")).expect("zone") }
fn ser<T: serde::Serialize>(t: T) -> Value { serde_json::to_value(t).unwrap() }
fn hist(v: &Value) -> Vec<RecordsSessionInput> { de(v) }
fn mus(v: &Value) -> MuscleByExercise { de(v) }
fn bw(v: &Value) -> Option<f64> { v.as_f64() }

#[test]
fn parity() {
    let fx = common::load("aggregate");
    common::check(&fx, "rangeStart", |a| json!(range_start(de(&a[0]), i(&a[1]))));
    common::check(&fx, "muscleCredits", |a| { let t: Option<Vec<_>> = de(a); ser(muscle_credits(t.as_deref())) });
    common::check(&fx, "bucketStart", |a| json!(bucket_start(i(&a[1]), de(&a[2]), i(&a[3]), &tz(&a[0]))));
    common::check(&fx, "setsPerMuscle", |a| {
        let r: Vec<Value> = sets_per_muscle(&hist(&a[1]), &mus(&a[2]), de(&a[3]), de(&a[4]), de(&a[5]), &tz(&a[0])).into_iter().map(|b| json!({"start": b.start, "counts": b.counts})).collect();
        json!(r)
    });
    common::check(&fx, "muscleDistribution", |a| ser(muscle_distribution(&hist(&a[1]), &mus(&a[2]), de(&a[3]), de(&a[4]), bw(&a[5]))));
    common::check(&fx, "distributionBetween", |a| ser(distribution_between(&hist(&a[1]), &mus(&a[2]), i(&a[3]), i(&a[4]), de(&a[5]), bw(&a[6]))));
    common::check(&fx, "mainExercises", |a| ser(main_exercises(&hist(&a[1]), de(&a[2]), de(&a[3]))));
    common::check(&fx, "weeklyConsistency", |a| ser(weekly_consistency(&hist(&a[1]), i(&a[2]), de(&a[3]), &tz(&a[0]))));
    common::check(&fx, "sevenDayMuscleSets", |a| ser(seven_day_muscle_sets(&hist(&a[1]), &mus(&a[2]), de(&a[3]))));
    common::check(&fx, "reportableMonths", |a| ser(reportable_months(&hist(&a[1]), &tz(&a[0]))));
    common::check(&fx, "monthlyReport", |a| ser(monthly_report(&hist(&a[1]), &mus(&a[2]), i(&a[3]), i(&a[4]), de(&a[5]), bw(&a[6]), &tz(&a[0]))));
    common::check(&fx, "yearReview", |a| ser(year_review(&hist(&a[1]), &mus(&a[2]), i(&a[3]), de(&a[4]), bw(&a[5]), &tz(&a[0]))));
}
