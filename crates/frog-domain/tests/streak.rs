mod common;
use serde_json::Value;
fn ser<T: serde::Serialize>(t: T) -> Value { serde_json::to_value(t).unwrap() }
fn n(v: &Value) -> f64 { v.as_f64().unwrap_or(f64::NAN) }
fn on(v: &Value) -> Option<f64> { v.as_f64() }
fn de<T: serde::de::DeserializeOwned>(v: &Value) -> T { serde_json::from_value(v.clone()).unwrap() }
fn os(v: &Value) -> Option<&str> { v.as_str() }

use frog_domain::domain::streak::*;
use frog_domain::tz::Tz;
fn i(v: &Value) -> i64 { v.as_f64().unwrap_or(0.0) as i64 }
#[test]
fn parity() {
    let fx = common::load("streak"); // fixtures generated with TZ=UTC -> offset 0
    common::check(&fx, "localDateKey", |a| ser(local_date_key(i(a), &Tz::utc())));
    common::check(&fx, "weekStart", |a| ser(week_start(i(&a[0]), i(&a[1]), &Tz::utc())));
    common::check(&fx, "computeStreak", |a| { let s: Vec<i64> = de(&a[0]); ser(compute_streak(&s, i(&a[1]), i(&a[2]), &Tz::utc())) });
}
