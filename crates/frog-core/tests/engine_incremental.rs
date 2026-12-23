//! Behavior: through the real engine (Store::call + sync-pull apply on SQLite), 200 random writes keep every
//! incremental read equal to a fresh full rebuild (new ViewHub over the same DB), and the history index never
//! falls back to a full build (the store feeds `changes_since`).
mod engine_support;
use engine_support::*;
use frog_core::engine::views::{register, with_view};
use frog_core::store::view_source::ViewHub;
use frog_core::views::{exercise, history, progress, reports, session, today};
use frog_core::views::ViewSource;
use serde_json::{json, Value};

struct Rng(u64);
impl Rng {
    fn next(&mut self) -> u64 { self.0 ^= self.0 << 13; self.0 ^= self.0 >> 7; self.0 ^= self.0 << 17; self.0 }
    fn below(&mut self, n: usize) -> usize { (self.next() % n.max(1) as u64) as usize }
}
fn j<T: serde::Serialize>(v: &T) -> String { serde_json::to_string(v).unwrap() }

const TABLES: [(&str, &str); 18] = [
    ("exercises", "exercises"), ("machines", "machines"), ("metrics", "metrics"), ("trackedConditions", "tracked_conditions"),
    ("exerciseFavorites", "exercise_favorites"), ("exercisePrefs", "exercise_prefs"), ("routineFolders", "routine_folders"),
    ("routines", "routines"), ("routineExercises", "routine_exercises"), ("routineSets", "routine_sets"), ("programs", "programs"),
    ("sessions", "sessions"), ("sessionExercises", "session_exercises"), ("setLogs", "set_logs"), ("measurements", "measurements"),
    ("userPrefs", "user_prefs"), ("coachEvents", "coach_events"), ("sessionMedia", "session_media"),
];

/// Like `boot_demo` but the clock advances 1 s per step, so logged sets never tie on `createdAt` (views break ties
/// by source row order, which legitimately differs between a patched and a freshly loaded snapshot).
fn boot_ticking(name: &str) -> (std::sync::Arc<frog_core::store::db::Store>, std::sync::Arc<std::sync::atomic::AtomicI64>) {
    use frog_core::store::db::{OpenOpts, Store};
    use std::sync::atomic::{AtomicI64, Ordering};
    let data = fixture("demo.UTC.json");
    let t = std::sync::Arc::new(AtomicI64::new(NOW));
    let opts = OpenOpts { seed: false, clock: std::sync::Arc::new({ let t = t.clone(); move || t.load(Ordering::SeqCst) }), ..Default::default() };
    let store = std::sync::Arc::new(Store::open(&tmp(name), opts).unwrap());
    store.call("auth.signIn", &json!({"sub": USER})).unwrap();
    store.set_locale("UTC", 0).unwrap();
    for (k, table) in TABLES {
        let rows: Vec<_> = data[k].as_array().cloned().unwrap_or_default().into_iter().map(|mut r| { r.as_object_mut().unwrap().insert("ownerId".into(), json!(USER)); r.as_object().unwrap().clone() }).collect();
        for chunk in rows.chunks(400) { store.apply_server_rows(table, chunk).unwrap(); }
    }
    (store, t)
}

#[test]
fn engine_reads_equal_full_rebuild_over_200_random_writes() {
    let (store, clock) = boot_ticking("incr");
    let hub = register(&store);
    let ids = |t: &str| -> Vec<String> {
        let c = frog_core::store::RowQuery::table(t);
        use frog_core::store::RowSource;
        store.find(&c).unwrap().into_iter().map(|r| r["id"].as_str().unwrap().to_string()).collect()
    };
    let call = |m: &str, a: Value| store.call(m, &a);
    call("today.get", json!({})).unwrap();
    let full0 = with_view(&store, &hub, |v, _| Ok(v.hist.full_builds())).unwrap();
    let mut rng = Rng(0x9E3779B97F4A7C15);
    let mut counts = [0usize; 6];
    for step in 0..200 {
        clock.store(NOW + 1000 * (step as i64 + 1), std::sync::atomic::Ordering::SeqCst);
        let op = rng.below(6);
        let blocks = ids("session_exercises");
        let sets = ids("set_logs");
        let sessions = ids("sessions");
        match op {
            0 => {
                let b = blocks[rng.below(blocks.len())].clone();
                call("set.log", json!({"id": format!("w{step}"), "sessionExerciseId": b, "setNo": 50 + step, "set": {"weightKg": 20 + rng.below(160), "reps": 1 + rng.below(12), "rir": rng.below(5)}})).unwrap();
            }
            1 => { call("set.update", json!({"setId": sets[rng.below(sets.len())], "patch": {"weightKg": 10 + rng.below(200), "reps": 1 + rng.below(15)}})).unwrap(); }
            2 => { call("set.delete", json!({"setId": sets[rng.below(sets.len())]})).unwrap(); }
            3 => {
                use frog_core::store::RowSource;
                let id = sessions[rng.below(sessions.len())].clone();
                let start = store.get("sessions", &id).unwrap().unwrap()["startedAt"].as_f64().unwrap() as i64;
                call("session.end", json!({"sessionId": id, "endedAt": (start + rng.below(1_000_000) as i64).min(NOW)})).unwrap();
            }
            4 => { if sessions.len() > 20 { call("session.delete", json!({"sessionId": sessions[rng.below(sessions.len())]})).unwrap(); } }
            _ => { // sync pull: server rewrites a set (and every 3rd: also inserts a new one) in an existing block
                use frog_core::store::RowSource;
                let mut r = store.get("set_logs", &sets[rng.below(sets.len())]).unwrap().unwrap();
                r.insert("weightKg".into(), json!(15 + rng.below(150)));
                r.insert("updatedAt".into(), json!(NOW + step as i64 * 1000 + 1));
                let mut rows = vec![r.clone()];
                if step % 3 == 0 {
                    let mut n = r.clone();
                    n.insert("id".into(), json!(format!("srv{step}")));
                    n.insert("setNo".into(), json!(900 + step));
                    n.insert("createdAt".into(), json!(NOW + step as i64 * 1000 + 500)); // no createdAt ties (see boot_ticking)
                    rows.push(n);
                }
                store.apply_server_rows("set_logs", &rows).unwrap();
            }
        }
        counts[op] += 1;
        let fresh = ViewHub::new();
        fresh.attach(&store);
        let both = |f: &dyn Fn(&frog_core::store::view_source::ViewState, &frog_core::views::ViewEnv) -> String| -> (String, String) {
            (with_view(&store, &hub, |v, e| Ok(f(v, e))).unwrap(), with_view(&store, &fresh, |v, e| Ok(f(v, e))).unwrap())
        };
        let check = |name: &str, (a, b): (String, String)| if a != b { let i = a.bytes().zip(b.bytes()).position(|(x, y)| x != y).unwrap_or(0); panic!("step {step} op {op}: {name} incremental != full rebuild at byte {i}:\n inc  ...{}\n full ...{}", &a[i.saturating_sub(150)..(i + 150).min(a.len())], &b[i.saturating_sub(150)..(i + 150).min(b.len())]); };
        check("today", both(&|v, e| j(&today::get(&v.src, &v.hist, &v.today, e).unwrap())));
        check("history.page", both(&|v, _| j(&history::page(&v.src, &v.hist, None, Some(100_000)).unwrap())));
        check("history.calendar", both(&|v, e| j(&history::calendar(&v.src, e, "2026-12").unwrap())));
        check("sessions", both(&|v, e| { let mut s: Vec<_> = v.src.sessions().iter().map(|x| x.id.clone()).collect(); s.sort(); s.iter().map(|id| j(&session::get(&v.src, e, id).ok())).collect::<Vec<_>>().join("|") }));
        if step % 5 == 4 {
            for seg in ["overview", "strength", "lab", "volume", "effort", "coach"] {
                check(seg, both(&|v, e| j(&progress::get_with(&v.prog, &v.src, e, seg, "12w").unwrap())));
            }
            check("findings", both(&|v, e| j(&progress::findings_with(&v.prog, &v.src, e).unwrap())));
            check("records", both(&|v, e| j(&progress::records_with(&v.prog, &v.src, e, None).unwrap())));
            check("year", both(&|v, e| j(&reports::year_with(&v.prog, &v.src, e, 2026).unwrap())));
            // recentRank ties (equal set createdAt) follow source row order, which differs between a patched and a freshly
            // loaded snapshot; that tie-break lives in views/exercise.rs, so rank is excluded here.
            check("exercise.list", both(&|v, e| { let mut l = exercise::list(&v.src, e, &Default::default()).unwrap(); for x in l.iter_mut() { x.recent_rank = None; } j(&l) }));
        }
        let full = with_view(&store, &hub, |v, _| Ok(v.hist.full_builds())).unwrap();
        assert_eq!(full, full0, "step {step} op {op}: a set/session write fell back to a full history rebuild");
    }
    eprintln!("ops (log, edit, delete set, end session, delete session, sync pull): {counts:?}");
    assert!(counts.iter().all(|&c| c > 10));
}
