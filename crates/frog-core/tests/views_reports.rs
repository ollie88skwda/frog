//! WP4 parity: report.monthly / report.year vs real TS monthlyReport/yearReview.
use frog_core::views::*;
use frog_domain::tz::Tz;
use serde_json::Value;
use std::path::PathBuf;

fn load(n: &str) -> Value {
    let p = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("src/views/parity/fixtures").join(n);
    serde_json::from_str(&std::fs::read_to_string(p).unwrap()).unwrap()
}
fn close(a: &Value, b: &Value, path: &str) {
    match (a, b) {
        (Value::Number(x), Value::Number(y)) => {
            let (x, y) = (x.as_f64().unwrap(), y.as_f64().unwrap());
            let d = (x - y).abs();
            assert!(d <= 1e-9 || d <= 1e-9 * x.abs().max(y.abs()), "{path}: {x} != {y}");
        }
        (Value::Array(x), Value::Array(y)) => {
            assert_eq!(x.len(), y.len(), "{path} len");
            for (i, (p, q)) in x.iter().zip(y).enumerate() { close(p, q, &format!("{path}[{i}]")); }
        }
        (Value::Object(x), Value::Object(y)) => {
            let mut ks: Vec<&String> = x.keys().chain(y.keys()).collect();
            ks.sort(); ks.dedup();
            for k in ks { close(x.get(k).unwrap_or(&Value::Null), y.get(k).unwrap_or(&Value::Null), &format!("{path}.{k}")); }
        }
        _ => assert_eq!(a, b, "{path}"),
    }
}

#[test]
fn reports_parity() {
    let fx = load("reports.json");
    let now = fx["now"].as_i64().unwrap();
    let src = MemSource::from_json(&load("demo.UTC.json")).unwrap();
    let env = ViewEnv { now, tz: Tz::utc(), first_weekday: 0 };
    let cache = frog_core::views::progress::Cache::new();
    let mut n = 0;
    for m in fx["months"].as_array().unwrap() {
        let r = frog_core::views::reports::monthly_with(&cache, &src, &env, m["month"].as_str().unwrap()).unwrap();
        let d = r.detail.clone().unwrap();
        // the domain report must equal TS field-by-field (year/month/totals/distribution/previous/prEvents/workoutDays/topExercises)
        close(&d, &m["r"], &format!("month {}", m["month"]));
        assert_eq!(r.sessions, m["r"]["totals"]["workouts"].as_i64().unwrap());
        assert_eq!(r.sets, m["r"]["totals"]["sets"].as_i64().unwrap());
        assert_eq!(r.pr_count as usize, m["r"]["prEvents"].as_array().unwrap().len());
        n += 1;
    }
    for y in fx["years"].as_array().unwrap() {
        let r = frog_core::views::reports::year_with(&cache, &src, &env, y["year"].as_i64().unwrap()).unwrap();
        // The body map draws all six regions, so an untrained one is a real 0, never "outside the top three".
        assert_eq!(r.region_sets.as_ref().unwrap().len(), 6, "every region is sent");
        close(&r.detail.clone().unwrap(), &y["r"], "year");
        assert_eq!(r.sessions, y["r"]["workouts"].as_i64().unwrap());
        n += 1;
    }
    assert!(frog_core::views::reports::monthly(&src, &env, "2026-13").is_err());
    eprintln!("reports parity cases: {n}");
}

#[test]
fn stats_get_and_monthly_trend() {
    let fx = load("reports.json");
    let now = fx["now"].as_i64().unwrap();
    let src = MemSource::from_json(&load("demo.UTC.json")).unwrap();
    let env = ViewEnv { now, tz: Tz::utc(), first_weekday: 0 };
    let cache = frog_core::views::progress::Cache::new();
    let s = frog_core::views::stats::get(&cache, &src, &env, 0).unwrap();
    assert_eq!(s.consistency.len(), 12);
    assert!(s.session_count > 0 && !s.favorites.is_empty());
    let prev = frog_core::views::stats::get(&cache, &src, &env, -1).unwrap();
    assert_eq!(prev.week_end, s.week_start);
    let m = fx["months"][0]["month"].as_str().unwrap();
    let r = frog_core::views::reports::monthly_with(&cache, &src, &env, m).unwrap();
    let t = r.trend.unwrap();
    assert_eq!(t.len(), 6);
    assert_eq!(t[5].month, m);
    assert_eq!(t[5].sessions, r.sessions);
}
