mod common;
use frog_domain::records::types::PrType;
use frog_domain::share_data::builders::*;
use frog_domain::share_data::format::*;
use frog_domain::share_data::types::*;
use frog_domain::stats::monthly_report::MonthlyReport;
use frog_domain::stats::year_review::YearReview;
use serde_json::{json, Value};

fn de<T: serde::de::DeserializeOwned>(v: &Value) -> T { serde_json::from_value(v.clone()).unwrap() }
fn ser<T: serde::Serialize>(t: T) -> Value { serde_json::to_value(t).unwrap() }
fn f(v: &Value) -> f64 { v.as_f64().unwrap_or(f64::NAN) }

#[test]
fn parity() {
    let fx = common::load("share_data");
    common::check(&fx, "formatHM", |a| json!(format_hm(f(a))));
    common::check(&fx, "formatSetMMSS", |a| json!(format_set_mmss(f(a))));
    common::check(&fx, "slugifyHandle", |a| json!(slugify_handle(a.as_str().unwrap())));
    common::check(&fx, "formatPrValue", |a| json!(format_pr_value(de::<PrType>(&a[0]), f(&a[1]), de(&a[2]), de(&a[3]))));
    common::check(&fx, "confidenceStat", |a| ser(confidence_stat(de::<Option<ShareConfidence>>(a).as_ref())));
    common::check(&fx, "buildSessionCard", |a| ser(build_session_card(&de(a))));
    common::check(&fx, "buildPrCard", |a| ser(build_pr_card(&de(a))));
    common::check(&fx, "buildStreakCard", |a| ser(build_streak_card(&de(a))));
    common::check(&fx, "buildMonthCard", |a| {
        let report: MonthlyReport = de(&a["report"]);
        ser(build_month_card(&MonthCardInput { report: &report, unit: de(&a["unit"]), top_exercise_name: a["topExerciseName"].as_str().map(String::from), identity: de(&a["identity"]) }))
    });
    common::check(&fx, "buildYearCard", |a| {
        let review: YearReview = de(&a["review"]);
        ser(build_year_card(&YearCardInput { review: &review, unit: de(&a["unit"]), top_exercise_name: a["topExerciseName"].as_str().map(String::from), identity: de(&a["identity"]) }))
    });
    common::check(&fx, "buildExerciseRecordsCard", |a| ser(build_exercise_records_card(&de(a))));
    common::check(&fx, "buildMeasurementCard", |a| ser(build_measurement_card(&de(a))));
}
