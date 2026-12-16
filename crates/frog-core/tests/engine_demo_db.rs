//! Helper (ignored): writes a demo-shaped SQLite DB (user `dev`, bundled seed, system clock) into $FROG_DEMO_DB_DIR so a
//! simulator run can boot "from SQLite" without Clerk/Convex. `FROG_DEMO_DB_DIR=/path cargo test --test engine_demo_db -- --ignored`
mod engine_support;
use frog_core::store::db::{OpenOpts, Store};
use serde_json::json;

#[test]
#[ignore]
fn build_demo_db() {
    let dir = std::path::PathBuf::from(std::env::var("FROG_DEMO_DB_DIR").expect("FROG_DEMO_DB_DIR"));
    let _ = std::fs::remove_dir_all(&dir);
    let store = Store::open(&dir, OpenOpts::default()).unwrap();
    store.call("auth.signIn", &json!({"sub": "dev"})).unwrap();
    let data = engine_support::fixture("demo.UTC.json");
    for (k, table) in [("exercises", "exercises"), ("machines", "machines"), ("trackedConditions", "tracked_conditions"), ("exerciseFavorites", "exercise_favorites"), ("exercisePrefs", "exercise_prefs"), ("routineFolders", "routine_folders"), ("routines", "routines"), ("routineExercises", "routine_exercises"), ("routineSets", "routine_sets"), ("programs", "programs"), ("sessions", "sessions"), ("sessionExercises", "session_exercises"), ("setLogs", "set_logs"), ("measurements", "measurements"), ("userPrefs", "user_prefs"), ("coachEvents", "coach_events")] {
        let rows: Vec<_> = data[k].as_array().cloned().unwrap_or_default().into_iter().filter(|r| !(table == "exercises" && r["ownerId"].is_null())).map(|mut r| { r["ownerId"] = json!("dev"); r.as_object().unwrap().clone() }).collect();
        let mut rows = rows;
        // FROG_DEMO_COPIES=15 -> ~22k sets (same replication as views_perf::big_source), for sim perf checks.
        let copies: i64 = std::env::var("FROG_DEMO_COPIES").ok().and_then(|v| v.parse().ok()).unwrap_or(1);
        if matches!(table, "sessions" | "session_exercises" | "set_logs") && copies > 1 {
            let base = rows.clone();
            for k in 1..copies {
                for r in &base {
                    let mut r = r.clone();
                    for key in ["id", "sessionId", "sessionExerciseId"] {
                        if let Some(serde_json::Value::String(x)) = r.get(key).cloned() { r.insert(key.into(), json!(format!("{x}-r{k}"))); }
                    }
                    if table == "sessions" { for key in ["startedAt", "endedAt", "createdAt"] { if let Some(t) = r.get(key).and_then(|x| x.as_i64()) { r.insert(key.into(), json!(t - k * 170 * 86_400_000)); } } }
                    rows.push(r);
                }
            }
        }
        for c in rows.chunks(400) { store.apply_server_rows(table, c).unwrap(); }
    }
    store.with_writer(|c| { c.execute("INSERT OR REPLACE INTO sync_meta(key,value) VALUES('snapshotDone','1')", []).unwrap(); Ok(()) }).unwrap();
    drop(store);
    assert!(dir.join("frog.sqlite").exists());
}
