use frog_core::views::history::HistoryIndex;
use frog_core::views::today::{self, TodayCache};
use frog_core::views::{MemSource, ViewEnv};
use frog_domain::tz::Tz;
use serde_json::Value;
use std::path::PathBuf;

fn p(rel: &str) -> PathBuf { PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("src/views/parity/fixtures").join(rel) }
fn load(rel: &str) -> Value { serde_json::from_str(&std::fs::read_to_string(p(rel)).unwrap()).unwrap() }
fn close(a: f64, b: f64) -> bool { (a - b).abs() <= 1e-9 || (a - b).abs() <= 1e-9 * a.abs().max(b.abs()) }
fn eqo(a: Option<f64>, b: Option<f64>, w: &str) { match (a, b) { (None, None) => {}, (Some(x), Some(y)) => assert!(close(x, y), "{w}: {x} != {y}"), _ => panic!("{w}: {a:?} != {b:?}") } }

fn run(zone: &str, tzid: Option<&str>, file: &str, with_coach: bool) -> usize {
    let src = MemSource::from_json(&load(file.replace("today", "demo").as_str())).unwrap();
    let fx = load(file);
    let tz = match tzid { Some(i) => Tz::iana(i).unwrap(), None => Tz::utc() };
    let env = ViewEnv { now: fx["now"].as_i64().unwrap(), tz, first_weekday: 0 };
    let v = today::get(&src, &HistoryIndex::new(), &TodayCache::new(), &env).unwrap();
    let mut n = 0;
    assert_eq!(v.date, fx["date"].as_str().unwrap(), "{zone} date"); n += 1;
    assert_eq!(v.session_count, fx["sessionCount"].as_i64().unwrap()); n += 1;
    assert_eq!(v.streak_weeks, fx["streakWeeks"].as_i64().unwrap(), "{zone} streak"); n += 1;
    assert_eq!(v.active_session.as_ref().map(|a| a.id.as_str()), fx["activeSessionId"].as_str()); n += 1;
    assert_eq!(v.last_session.as_ref().map(|a| a.id.as_str()), fx["lastSessionId"].as_str()); n += 1;
    for (r, w) in v.routines.iter().zip(fx["routines"].as_array().unwrap()) {
        assert_eq!(r.id, w["id"].as_str().unwrap());
        eqo(r.last_performed_at.map(|x| x as f64), w["lastPerformedAt"].as_f64(), "lastPerformed");
        assert_eq!(r.exercise_count, w["exerciseCount"].as_i64().unwrap()); n += 1;
    }
    let wm = fx["weekMuscles"].as_array().unwrap();
    assert_eq!(v.week_muscles.len(), wm.len());
    for (a, w) in v.week_muscles.iter().zip(wm) {
        assert_eq!(a.label, w["label"].as_str().unwrap()); eqo(Some(a.sets), w["sets"].as_f64(), "weekMuscle"); n += 1;
        assert_eq!(a.muscle, w["muscle"].as_str().unwrap());
    }
    let sg = v.suggestion.as_ref().unwrap();
    assert_eq!(sg.routine_id, fx["suggestedRoutineId"].as_str().unwrap()); n += 1;
    assert_eq!(sg.est_minutes, fx["estMinutes"].as_i64().unwrap()); n += 1;
    assert_eq!(sg.restart_gap_days, fx["restartGapDays"].as_i64()); n += 1;
    if with_coach {
        // rows: last time first, the user's own target only with no history, never a coach prescription (native app, 2026-12-22)
        for (row, w) in sg.rows.iter().zip(fx["authoredRows"].as_array().unwrap()) {
            assert_eq!(row.exercise_id, w["exerciseId"].as_str().unwrap());
            let last = frog_core::views::session::working_ghost(&src, &row.exercise_id, "", None);
            if let Some(g) = last.first() { eqo(row.load_kg, g.weight_kg, "last time"); } else { eqo(row.load_kg, w["loadKg"].as_f64(), "authored load"); }
            assert_eq!(row.reps.as_deref(), w["reps"].as_str());
            assert_eq!(row.rir.as_deref(), w["rir"].as_str());
            n += 1;
        }
        let cards = fx["coach"]["cards"].as_array().unwrap();
        assert_eq!(v.coach_cards.len(), cards.len(), "coach cards");
        for (c, w) in v.coach_cards.iter().zip(cards) { assert_eq!(c.id, w["id"].as_str().unwrap()); 
            // same card; the phone never names a weight to lift (B1)
            let web = w["message"].as_str().unwrap();
            if frog_domain::coach::phone_text::names_a_weight(web) { assert!(!frog_domain::coach::phone_text::names_a_weight(&c.title), "{}", c.title); } else { assert_eq!(c.title, web); }
            assert!(!frog_domain::coach::phone_text::names_a_weight(&c.body), "{}", c.body); n += 1; }
    } else {
        for (row, w) in sg.rows.iter().zip(fx["authoredRows"].as_array().unwrap()) { assert_eq!(row.exercise_id, w["exerciseId"].as_str().unwrap()); n += 1; }
    }
    n
}

#[test]
fn today_parity() {
    let a = run("UTC", None, "today.UTC.json", true);
    let b = run("NY", Some("America/New_York"), "today.America_New_York.json", false);
    eprintln!("today parity assertions: UTC {a}, NY {b}");
}

/// C-P3 (today/history part): p95 on a ~21k-set dataset, release build only (`cargo test --release`).
#[test]
fn perf_21k_sets_p95_under_4ms() {
    use std::time::Instant;
    let base = load("demo.UTC.json");
    let mut t = base.clone();
    let reps = 15usize; // 1483 sets x 15 ~= 22k
    let day = 86_400_000i64;
    for k in 1..reps {
        for tbl in ["sessions", "sessionExercises", "setLogs"] {
            let rows = base[tbl].as_array().unwrap().clone();
            let arr = t[tbl].as_array_mut().unwrap();
            for mut r in rows {
                let o = r.as_object_mut().unwrap();
                let id = format!("{}-{k}", o["id"].as_str().unwrap()); o.insert("id".into(), id.into());
                for fk in ["sessionId", "sessionExerciseId"] { if let Some(v) = o.get(fk).and_then(|v| v.as_str()).map(|s| format!("{s}-{k}")) { o.insert(fk.into(), v.into()); } }
                if tbl == "sessions" {
                    for key in ["startedAt", "endedAt"] { if let Some(x) = o.get(key).and_then(|v| v.as_i64()) { o.insert(key.into(), (x - 170 * day * k as i64).into()); } }
                    o.insert("routineId".into(), o["routineId"].clone());
                }
                if tbl == "sessions" && o["endedAt"].is_null() { o.insert("endedAt".into(), (o["startedAt"].as_i64().unwrap() + 3_000_000).into()); }
                arr.push(r);
            }
        }
    }
    let src = MemSource::from_json(&t).unwrap();
    let nsets = src.set_logs.len();
    let env = ViewEnv { now: base["sessions"][0]["startedAt"].as_i64().unwrap() + 100 * day, tz: Tz::iana("America/New_York").unwrap(), first_weekday: 0 };
    let hist = HistoryIndex::new(); let cache = TodayCache::new();
    let p95 = |mut v: Vec<f64>| { v.sort_by(|a, b| a.partial_cmp(b).unwrap()); v[(v.len() as f64 * 0.95) as usize - 1] };
    // warm (cached on version, the steady state between writes) and cold (first call after a write) numbers
    let t0 = Instant::now(); today::get(&src, &hist, &cache, &env).unwrap(); let cold_today = t0.elapsed().as_secs_f64() * 1e3;
    let mut warm = vec![]; for _ in 0..200 { let t0 = Instant::now(); today::get(&src, &hist, &cache, &env).unwrap(); warm.push(t0.elapsed().as_secs_f64() * 1e3); }
    let mut hp = vec![]; for _ in 0..200 { let t0 = Instant::now(); frog_core::views::history::page(&src, &hist, None, Some(30)).unwrap(); hp.push(t0.elapsed().as_secs_f64() * 1e3); }
    let mut hd = vec![]; for _ in 0..200 { let t0 = Instant::now(); frog_core::views::history::detail(&src, &hist, &src.sessions[10].id).unwrap(); hd.push(t0.elapsed().as_secs_f64() * 1e3); }
    let (w, h, d) = (p95(warm), p95(hp), p95(hd));
    eprintln!("21k perf: sets={nsets} today cold={cold_today:.2}ms warm p95={w:.3}ms history.page p95={h:.3}ms history.detail p95={d:.3}ms");
    if !cfg!(debug_assertions) { assert!(w < 4.0 && h < 4.0 && d < 4.0); }
}
