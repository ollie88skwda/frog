use frog_core::views::history::{self, HistoryIndex};
use frog_core::views::{MemSource, ViewEnv};
use frog_domain::tz::Tz;
use serde_json::Value;
use std::path::PathBuf;

fn p(rel: &str) -> PathBuf { PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("src/views/parity/fixtures").join(rel) }
fn load(rel: &str) -> Value { serde_json::from_str(&std::fs::read_to_string(p(rel)).unwrap()).unwrap() }
fn close(a: f64, b: f64) -> bool { (a - b).abs() <= 1e-9 || (a - b).abs() <= 1e-9 * a.abs().max(b.abs()) }
fn f(v: &Value) -> Option<f64> { v.as_f64() }
fn eqo(a: Option<f64>, b: Option<f64>, what: &str) { match (a, b) { (None, None) => {}, (Some(x), Some(y)) => assert!(close(x, y), "{what}: {x} != {y}"), _ => panic!("{what}: {a:?} != {b:?}") } }

#[test]
fn history_parity_utc() {
    let src = MemSource::from_json(&load("demo.UTC.json")).unwrap();
    let fx = load("history.UTC.json");
    let idx = HistoryIndex::new();
    // page through everything with limit 30 and compare to TS rows in order
    let want = fx["rows"].as_array().unwrap();
    let mut got = vec![]; let mut cur: Option<String> = None;
    loop {
        let pg = history::page(&src, &idx, cur.as_deref(), Some(30)).unwrap();
        assert_eq!(pg.total as usize, want.len());
        got.extend(pg.rows);
        match pg.next_cursor { Some(c) => cur = Some(c), None => break }
    }
    assert_eq!(got.len(), want.len());
    let mut n = 0;
    for (g, w) in got.iter().zip(want) {
        assert_eq!(g.id, w["id"].as_str().unwrap());
        assert_eq!(g.exercise_names, w["exerciseNames"].as_array().unwrap().iter().map(|x| x.as_str().unwrap().to_string()).collect::<Vec<_>>());
        assert_eq!(g.set_count, w["setCount"].as_i64().unwrap(), "setCount {}", g.id);
        assert_eq!(g.duration_ms, w["durationMs"].as_i64().unwrap());
        assert_eq!(g.pr_count, w["prCount"].as_i64().unwrap(), "prCount {}", g.id);
        eqo(Some(g.volume_kg), f(&w["volumeKg"]), "volume");
        eqo(g.hard_sets, f(&w["hardSets"]), "hardSets");
        eqo(g.rir_avg, f(&w["rirAvg"]), "rirAvg");
        assert_eq!(g.headline_exercise_id.as_deref(), w["headlineExerciseId"].as_str());
        eqo(g.headline_e1rm, f(&w["headlineE1rm"]), "headlineE1rm");
        eqo(g.headline_delta_pct, f(&w["headlineDeltaPct"]), "delta");
        n += 1;
    }
    // detail
    let mut nd = 0;
    for d in fx["detail"].as_array().unwrap() {
        let id = d["id"].as_str().unwrap();
        let v = history::detail(&src, &idx, id).unwrap().unwrap();
        let wb = d["blocks"].as_array().unwrap();
        assert_eq!(v.blocks.len(), wb.len());
        for (b, w) in v.blocks.iter().zip(wb) {
            assert_eq!(b.id, w["id"].as_str().unwrap());
            eqo(b.best_e1rm_kg, f(&w["bestE1rmKg"]), "bestE1rm");
            let wp = w["prs"].as_array().unwrap();
            assert_eq!(b.prs.len(), wp.len(), "prs {id}");
            for (a, e) in b.prs.iter().zip(wp) { eqo(a.value_kg.or(a.reps), f(&e["value"]), "pr value"); eqo(a.previous, f(&e["previous"]), "pr prev"); }
        }
        nd += 1;
    }
    // calendar: every month present in TS calendar
    let env = ViewEnv { now: 0, tz: Tz::utc(), first_weekday: 0 };
    let cal = fx["calendar"].as_object().unwrap();
    let mut months: Vec<String> = cal.keys().map(|k| k[..7].to_string()).collect(); months.sort(); months.dedup();
    let mut nc = 0;
    for m in months {
        let c = history::calendar(&src, &env, &m).unwrap();
        for day in &c.days {
            let mut want: Vec<String> = cal[&day.date].as_array().unwrap().iter().map(|x| x.as_str().unwrap().to_string()).collect();
            let mut got = day.session_ids.clone(); want.sort(); got.sort(); assert_eq!(got, want, "{}", day.date); nc += 1;
        }
        let want_days = cal.keys().filter(|k| k.starts_with(&m)).count();
        assert_eq!(c.days.len(), want_days);
    }
    eprintln!("history parity cases: rows {n}, detail {nd}, calendar days {nc}, events {}", fx["evCount"]);
}
