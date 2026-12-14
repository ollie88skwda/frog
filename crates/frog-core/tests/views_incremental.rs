//! Incremental HistoryIndex / progress cache == full rebuild, after each of 200 random writes
//! (log/edit/delete set, finish session, delete session) on the demo data, plus today/coach equivalence at checkpoints.
use frog_core::views::history::HistoryIndex;
use frog_core::views::progress::{self, Cache};
use frog_core::views::source::{Session, SetLog};
use frog_core::views::today::{self, TodayCache};
use frog_core::views::{history, MemSource, ViewEnv, ViewSource};
use frog_domain::tz::Tz;
use serde_json::Value;
use std::path::PathBuf;

fn load() -> Value {
    let p = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("src/views/parity/fixtures/demo.UTC.json");
    serde_json::from_str(&std::fs::read_to_string(p).unwrap()).unwrap()
}
struct Rng(u64);
impl Rng {
    fn next(&mut self) -> u64 { self.0 ^= self.0 << 13; self.0 ^= self.0 >> 7; self.0 ^= self.0 << 17; self.0 }
    fn below(&mut self, n: usize) -> usize { (self.next() % n.max(1) as u64) as usize }
}
fn j<T: serde::Serialize>(v: &T) -> String { serde_json::to_string(v).unwrap() }

/// Every history row for every session, serialised, from a given index.
fn dump(src: &MemSource, h: &HistoryIndex) -> String {
    let page = history::page(src, h, None, Some(100_000)).unwrap();
    let mut out = j(&page);
    for r in &page.rows { out += &j(&history::detail(src, h, &r.id).unwrap()); }
    out
}

#[test]
fn incremental_equals_full_rebuild_over_200_random_writes() {
    let mut src = MemSource::from_json(&load()).unwrap();
    let env = ViewEnv { now: 1_797_174_000_000, tz: Tz::utc(), first_weekday: 0 };
    let inc = HistoryIndex::new();
    let (inc_cache, tcache) = (Cache::new(), TodayCache::new());
    inc.get(&src);
    let mut rng = Rng(0x9E3779B97F4A7C15);
    let mut counts = [0usize; 5];
    for step in 0..200 {
        let op = rng.below(5);
        counts[op] += 1;
        match op {
            0 => { // log set
                let b = src.session_exercises[rng.below(src.session_exercises.len())].clone();
                let mut s: SetLog = src.set_logs[rng.below(src.set_logs.len())].clone();
                s.id = format!("w{step}"); s.session_exercise_id = b.id.clone();
                s.set_no = 50 + step as i64; s.set_type = "normal".into(); s.completed = true;
                s.weight_kg = Some(20.0 + rng.below(160) as f64); s.reps = Some(1.0 + rng.below(12) as f64);
                s.rir = Some(rng.below(5) as f64); s.rir_min = None; s.rir_max = None; s.rpe = None;
                src.upsert_set(s);
            }
            1 => { // edit set (weight/reps; every 5th also moves it to another block)
                let mut s = src.set_logs[rng.below(src.set_logs.len())].clone();
                s.weight_kg = Some(10.0 + rng.below(200) as f64); s.reps = Some(1.0 + rng.below(15) as f64);
                if step % 5 == 0 { s.session_exercise_id = src.session_exercises[rng.below(src.session_exercises.len())].id.clone(); }
                src.upsert_set(s);
            }
            2 => { // delete set
                let id = src.set_logs[rng.below(src.set_logs.len())].id.clone();
                src.delete_set(&id);
            }
            3 => { // finish (or re-time) a session
                let mut s: Session = src.sessions[rng.below(src.sessions.len())].clone();
                s.ended_at = Some(s.started_at + 3_000_000 + rng.below(1_000_000) as i64);
                src.upsert_session(s);
            }
            _ => { // delete session (cascade); keep a floor so the data never empties
                if src.sessions.len() > 20 {
                    let id = src.sessions[rng.below(src.sessions.len())].id.clone();
                    src.delete_session(&id);
                }
            }
        }
        // incremental (long-lived) vs full rebuild (fresh index/cache on the same rows)
        let full = HistoryIndex::new();
        assert_eq!(dump(&src, &inc), dump(&src, &full), "step {step} op {op}: history incremental != full");
        let (fi, ii) = (full.get(&src), inc.get(&src));
        assert_eq!(ii.history.as_ref(), fi.history.as_ref(), "step {step}: history input");
        let ev = |i: &frog_core::views::history::Idx| { let m: std::collections::BTreeMap<_, _> = i.events.iter().collect(); j(&m) };
        assert_eq!(ev(&ii), ev(&fi), "step {step}: events");
        assert_eq!(inc.full_builds(), 1, "step {step}: a set/session write fell back to a full rebuild");
        if step % 10 == 9 {
            let fresh = Cache::new();
            assert_eq!(inc_cache.hist(&src).history.as_ref(), fresh.hist(&src).history.as_ref(), "step {step}: progress hist");
            for seg in ["overview", "strength", "lab", "volume", "effort", "coach"] {
                let a = progress::get_with(&inc_cache, &src, &env, seg, "12w").unwrap();
                let b = progress::get_with(&fresh, &src, &env, seg, "12w").unwrap();
                assert_eq!(j(&a), j(&b), "step {step}: progress.{seg}");
            }
            assert_eq!(j(&progress::findings_with(&inc_cache, &src, &env).unwrap()), j(&progress::findings_with(&fresh, &src, &env).unwrap()), "step {step}: findings");
            assert_eq!(j(&frog_core::views::reports::year_with(&inc_cache, &src, &env, 2026).unwrap()), j(&frog_core::views::reports::year_with(&fresh, &src, &env, 2026).unwrap()), "step {step}: year");
            let a = today::get(&src, &inc, &tcache, &env).unwrap();
            let b = today::get(&src, &HistoryIndex::new(), &TodayCache::new(), &env).unwrap();
            assert_eq!(j(&a), j(&b), "step {step}: today");
        }
    }
    eprintln!("ops (log, edit, delete set, finish session, delete session): {counts:?}; full builds: {}", inc.full_builds());
    assert!(counts.iter().all(|&c| c > 10));
}
