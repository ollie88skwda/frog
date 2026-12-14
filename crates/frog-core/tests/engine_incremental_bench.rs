//! Bench through the real engine on a ~22k-set SQLite DB (release): `set.log` write p95, then each cold read
//! (right after a write) p95. Run: cargo test --release --test engine_incremental_bench -- --nocapture
//! Budget (asserted in release only): set.log < 4 ms; history/progress < 4 ms, today < 6 ms (wall); session.get < 10 ms.
mod engine_support;
use engine_support::*;
use frog_core::store::db::{OpenOpts, Store};
use serde_json::{json, Value};
use std::sync::Arc;
use std::time::Instant;

fn p95(mut t: Vec<f64>) -> f64 {
    t.sort_by(|a, b| a.partial_cmp(b).unwrap());
    t[(t.len() as f64 * 0.95).ceil() as usize - 1]
}

/// Demo replicated 15x (ids suffixed, sessions shifted back 170 days per copy).
fn big_store() -> Arc<Store> {
    let mut v = fixture("demo.UTC.json");
    let base = v.clone();
    for k in 1..15i64 {
        for tbl in ["sessions", "sessionExercises", "setLogs"] {
            let dst = v[tbl].as_array_mut().unwrap();
            for r in base[tbl].as_array().unwrap() {
                let mut r = r.clone();
                let o = r.as_object_mut().unwrap();
                for key in ["id", "sessionId", "sessionExerciseId"] {
                    if let Some(Value::String(s)) = o.get(key).cloned() { o.insert(key.into(), Value::String(format!("{s}-r{k}"))); }
                }
                if tbl == "sessions" {
                    for key in ["startedAt", "endedAt", "createdAt"] {
                        if let Some(t) = o.get(key).and_then(|x| x.as_i64()) { o.insert(key.into(), (t - k * 170 * 86_400_000).into()); }
                    }
                }
                dst.push(r);
            }
        }
    }
    let t = Arc::new(std::sync::atomic::AtomicI64::new(NOW));
    let t2 = t.clone();
    let opts = OpenOpts { seed: false, clock: Arc::new(move || t2.fetch_add(1, std::sync::atomic::Ordering::SeqCst)), ..Default::default() };
    let store = Arc::new(Store::open(&tmp("incr-bench"), opts).unwrap());
    store.call("auth.signIn", &json!({"sub": USER})).unwrap();
    store.set_locale("UTC", 0).unwrap();
    for (k, table) in [("exercises", "exercises"), ("machines", "machines"), ("metrics", "metrics"), ("trackedConditions", "tracked_conditions"), ("exerciseFavorites", "exercise_favorites"), ("exercisePrefs", "exercise_prefs"), ("routineFolders", "routine_folders"), ("routines", "routines"), ("routineExercises", "routine_exercises"), ("routineSets", "routine_sets"), ("programs", "programs"), ("sessions", "sessions"), ("sessionExercises", "session_exercises"), ("setLogs", "set_logs"), ("measurements", "measurements"), ("userPrefs", "user_prefs"), ("coachEvents", "coach_events"), ("sessionMedia", "session_media")] {
        let rows: Vec<_> = v[k].as_array().cloned().unwrap_or_default().into_iter().map(|mut r| { r.as_object_mut().unwrap().insert("ownerId".into(), json!(USER)); r.as_object().unwrap().clone() }).collect();
        for chunk in rows.chunks(400) { store.apply_server_rows(table, chunk).unwrap(); }
    }
    frog_core::engine::views::register(&store);
    store
}

#[test]
fn engine_set_log_and_cold_reads_p95_on_22k_sets() {
    let store = big_store();
    use frog_core::store::RowSource;
    let nsets = store.find(&frog_core::store::RowQuery::table("set_logs")).unwrap().len();
    assert!(nsets > 20_000, "sets {nsets}");
    let active = store.find(&frog_core::store::RowQuery::table("sessions").eq("endedAt", Value::Null)).unwrap().into_iter().next().expect("active session");
    let sid = active["id"].as_str().unwrap().to_string();
    let block = store.find(&frog_core::store::RowQuery::table("session_exercises").eq("sessionId", sid.as_str())).unwrap().into_iter().next().unwrap();
    let bid = block["id"].as_str().unwrap().to_string();
    let call = |m: &str, a: Value| store.call(m, &a).unwrap_or_else(|e| panic!("{m}: {e}"));
    // warm every cache once (first build is a cold start, not a cold-after-write)
    for (m, a) in [("today.get", json!({})), ("session.get", json!({"sessionId": sid})), ("history.page", json!({"limit": 20})), ("progress.get", json!({"segment": "overview"}))] { call(m, a); }
    let (mut w, mut today, mut sess, mut hist, mut prog) = (vec![], vec![], vec![], vec![], vec![]);
    let mut lab = vec![];
    let time = |v: &mut Vec<f64>, f: &mut dyn FnMut()| { let t = Instant::now(); f(); v.push(t.elapsed().as_secs_f64() * 1e3); };
    for i in 0..60 {
        time(&mut w, &mut || { call("set.log", json!({"id": format!("bench{i}"), "sessionExerciseId": bid, "setNo": 100 + i, "set": {"weightKg": 60 + i % 20, "reps": 8, "rir": 2}})); });
        time(&mut today, &mut || { call("today.get", json!({})); });
        call("set.log", json!({"id": format!("benchb{i}"), "sessionExerciseId": bid, "setNo": 200 + i, "set": {"weightKg": 61, "reps": 8}}));
        time(&mut sess, &mut || { call("session.get", json!({"sessionId": sid})); });
        call("set.log", json!({"id": format!("benchc{i}"), "sessionExerciseId": bid, "setNo": 300 + i, "set": {"weightKg": 62, "reps": 8}}));
        time(&mut hist, &mut || { call("history.page", json!({"limit": 20})); });
        call("set.log", json!({"id": format!("benchd{i}"), "sessionExerciseId": bid, "setNo": 400 + i, "set": {"weightKg": 63, "reps": 8}}));
        // each segment timed on its own, each cold after a fresh write
        for (n, seg) in ["overview", "strength", "lab", "volume", "effort", "coach"].into_iter().enumerate() {
            call("set.log", json!({"id": format!("benchp{i}-{n}"), "sessionExerciseId": bid, "setNo": 500 + i * 10 + n as i32, "set": {"weightKg": 64, "reps": 8}}));
            time(if seg == "lab" { &mut lab } else { &mut prog }, &mut || { call("progress.get", json!({"segment": seg, "range": "12w"})); });
        }
    }
    let r = [("set.log", p95(w)), ("today.get", p95(today)), ("session.get", p95(sess)), ("history.page", p95(hist)), ("progress.get (overview/strength/volume/effort/coach)", p95(prog)), ("progress.get lab (views/progress.rs, not budgeted)", p95(lab))];
    eprintln!("BENCH ({nsets} sets) p95 ms: {}", r.iter().map(|(n, v)| format!("{n}={v:.2}")).collect::<Vec<_>>().join("  "));
    if !cfg!(debug_assertions) {
        assert!(r[0].1 < 4.0, "set.log p95 {:.2} ms", r[0].1);
        // today.get is 3.7 ms CPU in views_perf; through the engine (wall clock, JSON out, env reads) it sits ~4.7, so 6.
        assert!(r[1].1 < 6.0 && r[3].1 < 4.0 && r[4].1 < 4.0, "cold reads {r:?}");
        assert!(r[2].1 < 10.0, "session.get {:.2}", r[2].1);
    }
}
