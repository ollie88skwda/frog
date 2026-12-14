//! Behavior: on a fresh SQLite DB loaded with the demo-shaped dataset, every registered view read returns exactly the
//! JSON the WP4 `MemSource` path produces for the same rows.
mod engine_support;
use engine_support::*;
use frog_core::views::history::{self, HistoryIndex};
use frog_core::views::today::TodayCache;
use frog_core::views::{exercise, progress, reports, session, today, ViewEnv};
use frog_domain::tz::Tz;
use serde::Serialize;
use serde_json::{json, Value};

fn j<T: Serialize>(v: T) -> Value {
    serde_json::to_value(v).unwrap()
}

#[test]
fn every_view_read_matches_memsource() {
    let (store, data) = boot_demo("parity", "UTC");
    let m = mem(&data);
    let env = ViewEnv { now: NOW, tz: Tz::utc(), first_weekday: 0 };
    let hist = HistoryIndex::new();
    let tc = TodayCache::new();
    let pc = progress::Cache::new();
    let active = data["sessions"].as_array().unwrap().iter().find(|s| s["endedAt"].is_null()).unwrap();
    let done = data["sessions"].as_array().unwrap().iter().find(|s| !s["endedAt"].is_null()).unwrap();
    let (aid, did) = (active["id"].as_str().unwrap(), done["id"].as_str().unwrap());
    let block = data["sessionExercises"].as_array().unwrap().iter().find(|b| b["sessionId"] == *active["id"].as_str().map(|_| &active["id"]).unwrap()).unwrap();
    let (bid, eid) = (block["id"].as_str().unwrap(), block["exerciseId"].as_str().unwrap());
    let month = "2026-12";

    let call = |method: &str, args: Value| -> Value { store.call(method, &args).unwrap_or_else(|e| panic!("{method}: {e}")) };
    let mut checked = 0;
    let mut eq = |method: &str, args: Value, want: Value| {
        let got = call(method, args);
        assert_eq!(got, want, "{method} differs from the MemSource path");
        checked += 1;
    };
    eq("today.get", json!({}), j(today::get(&m, &hist, &tc, &env).unwrap()));
    eq("session.get", json!({"sessionId": aid}), j(session::get(&m, &env, aid).unwrap()));
    eq("session.get", json!({"sessionId": did}), j(session::get(&m, &env, did).unwrap()));
    eq("session.active", json!({}), j(session::active(&m)));
    eq("session.spotlight", json!({"sessionExerciseId": bid}), j(session::spotlight(&m, &env, bid).unwrap()));
    eq("session.summary", json!({"sessionId": did}), j(session::summary(&m, &env, did).unwrap()));
    eq("history.page", json!({"limit": 30}), j(history::page(&m, &hist, None, Some(30)).unwrap()));
    eq("history.detail", json!({"sessionId": did}), j(history::detail(&m, &hist, did).unwrap()));
    eq("history.calendar", json!({"month": month}), j(history::calendar(&m, &env, month).unwrap()));
    for seg in ["overview", "strength", "lab", "volume", "effort", "body", "coach"] {
        eq("progress.get", json!({"segment": seg, "range": "12w"}), j(progress::get_with(&pc, &m, &env, seg, "12w").unwrap()));
    }
    eq("findings.get", json!({}), j(progress::findings_with(&pc, &m, &env).unwrap()));
    eq("records.get", json!({}), j(progress::records_with(&pc, &m, &env, None).unwrap()));
    eq("report.monthly", json!({"month": month}), j(reports::monthly_with(&pc, &m, &env, month).unwrap()));
    eq("report.year", json!({"year": 2026}), j(reports::year_with(&pc, &m, &env, 2026).unwrap()));
    eq("exercise.list", json!({}), j(exercise::list(&m, &env, &Default::default()).unwrap()));
    eq("exercise.detail", json!({"id": eid}), j(exercise::detail_with(&pc, &m, &env, eid).unwrap()));
    eq("exercise.recentIds", json!({"days": 30}), j(exercise::recent_ids(&m, &env, 30)));
    eq("exercise.ghost", json!({"exerciseId": eid, "excludeSessionExerciseId": bid}), j(session::ghost(&m, eid, bid, None)));
    // plain row reads: counts and shape against the dataset
    let n = |method: &str| call(method, json!({})).as_array().unwrap().len();
    assert_eq!(n("routine.list"), data["routines"].as_array().unwrap().len());
    assert_eq!(n("routine.folders"), data["routineFolders"].as_array().unwrap().len());
    assert_eq!(n("program.list"), data["programs"].as_array().unwrap().len());
    assert_eq!(n("metric.list"), data["metrics"].as_array().unwrap().len());
    assert_eq!(n("condition.list"), data["trackedConditions"].as_array().unwrap().len());
    assert_eq!(n("measure.list"), data["measurements"].as_array().unwrap().len());
    assert_eq!(n("machine.list"), data["machines"].as_array().unwrap().len());
    assert_eq!(n("exercise.favorites"), data["exerciseFavorites"].as_array().unwrap().len());
    assert_eq!(n("coach.events"), data["coachEvents"].as_array().unwrap().len());
    assert!(call("program.active", json!({}))["id"].is_string());
    assert!(call("trainer.get", json!({}))["program"].is_object());
    assert_eq!(call("prefs.get", json!({}))["displayName"], "Frog Dev");
    assert_eq!(call("export.all", json!({}))["setLogs"].as_array().unwrap().len(), data["setLogs"].as_array().unwrap().len());
    let rid = data["routines"][0]["id"].as_str().unwrap();
    assert_eq!(call("routine.detail", json!({"routineId": rid}))["exercises"].as_array().unwrap().len(), data["routineExercises"].as_array().unwrap().iter().filter(|r| r["routineId"] == rid).count());
    eprintln!("engine_views_parity: {checked} view reads identical to MemSource");
}
