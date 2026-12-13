mod common;
use frog_domain::domain::streak::*;
use frog_domain::locale::locale_compare;
use frog_domain::program::schedule::block_week;
use frog_domain::tz::Tz;
use serde_json::Value;

fn i(v: &Value) -> i64 { v.as_f64().unwrap_or(0.0) as i64 }
fn tz(v: &Value) -> Tz { Tz::iana(v.as_str().unwrap_or("UTC")).expect("zone") }

#[test]
fn dst_parity() {
    let fx = common::load("dst"); // TS run under real TZ per case
    common::check(&fx, "localDateKey", |a| serde_json::json!(local_date_key(i(&a[1]), &tz(&a[0]))));
    common::check(&fx, "weekStart", |a| serde_json::json!(week_start(i(&a[1]), i(&a[2]), &tz(&a[0]))));
    common::check(&fx, "computeStreak", |a| {
        let s: Vec<i64> = serde_json::from_value(a[1].clone()).unwrap();
        serde_json::to_value(compute_streak(&s, i(&a[2]), i(&a[3]), &tz(&a[0]))).unwrap()
    });
    common::check(&fx, "blockWeek", |a| {
        let sched = serde_json::from_value(a[1].clone()).unwrap();
        serde_json::json!(block_week(&sched, a[2].as_f64().unwrap(), a[3].as_f64().unwrap(), i(&a[4]), &tz(&a[0])))
    });
}

#[test]
fn locale_parity() {
    let fx = common::load("locale");
    common::check(&fx, "localeCompare", |a| serde_json::json!(locale_compare(a[0].as_str().unwrap(), a[1].as_str().unwrap())));
}
