//! WP4 parity: exercise.list filters / recentIds / detail series vs real TS helpers.
use frog_core::views::exercise::*;
use frog_core::views::*;
use frog_domain::tz::Tz;
use serde_json::Value;
use std::path::PathBuf;

fn load(n: &str) -> Value {
    let p = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("src/views/parity/fixtures").join(n);
    serde_json::from_str(&std::fs::read_to_string(p).unwrap()).unwrap()
}

#[test]
fn exercise_parity() {
    let fx = load("exercise.json");
    let now = fx["now"].as_i64().unwrap();
    let src = MemSource::from_json(&load("demo.UTC.json")).unwrap();
    let env = ViewEnv { now, tz: Tz::utc(), first_weekday: 0 };
    let mut n = 0;
    for c in fx["list"].as_array().unwrap() {
        let f = ExerciseListFilter {
            query: c["q"].as_str().map(String::from), muscle: c["m"].as_str().map(String::from), tier: c["t"].as_str().map(String::from), equipment: c["eq"].as_str().map(String::from), ..Default::default()
        };
        let mut got: Vec<String> = list(&src, &env, &f).unwrap().into_iter().map(|x| x.lite.id).collect();
        let mut exp: Vec<String> = c["ids"].as_array().unwrap().iter().map(|v| v.as_str().unwrap().into()).collect();
        got.sort();
        exp.sort();
        assert_eq!(got, exp, "filter {c}");
        n += 1;
    }
    let exp: Vec<String> = fx["recent"].as_array().unwrap().iter().map(|v| v.as_str().unwrap().into()).collect();
    assert_eq!(recent_ids(&src, &env, 30), exp, "recentIds");
    let cache = frog_core::views::progress::Cache::new();
    for d in fx["detail"].as_array().unwrap() {
        let v = detail_with(&cache, &src, &env, d["id"].as_str().unwrap()).unwrap().unwrap();
        let e = d["e1rm"].as_array().unwrap();
        assert_eq!(v.e1rm_series.len(), e.len());
        for (a, b) in v.e1rm_series.iter().zip(e) {
            assert_eq!(a.t as f64, b[0].as_f64().unwrap());
            assert!((a.kg - b[1].as_f64().unwrap()).abs() < 1e-9);
        }
        let r = d["records"].as_array().unwrap();
        assert_eq!(v.records.len(), r.len());
        // TS orders bests by insertion, Rust by PrType; compare as multisets of (value, at).
        let mut g: Vec<(String, i64)> = v.records.iter().map(|a| (a.value.clone(), a.at)).collect();
        let mut x: Vec<(String, i64)> = r.iter().map(|b| (b[2].as_str().unwrap().to_string(), b[1].as_i64().unwrap())).collect();
        g.sort();
        x.sort();
        assert_eq!(g, x);
        assert_eq!(v.history.len() as i64, d["sessions"].as_i64().unwrap());
        n += 1;
    }
    assert!(detail(&src, &env, "nope").unwrap().is_none());
    eprintln!("exercise parity cases: {n}");
}
