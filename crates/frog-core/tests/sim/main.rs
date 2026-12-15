//! WP13 store perf probe (target `sim`: `cargo test -p frog-core --test sim --release -- --ignored --nocapture`).
//! Measures what exists in the frozen store today on a 21k-set DB (C-P3 / log p95 / read p95)
//! and prints one JSON line `PERF_JSON {...}` that tools/perf/run.ts collects.
//! Engine view models (session(), today.get) are not built yet: tools/perf marks them pending.
mod rust_checks;
use frog_core::*;
use std::time::Instant;

fn uuid(n: u64) -> String {
    format!("{:08x}-0000-4000-8000-{:012x}", (n >> 32) as u32, n & 0xffff_ffff_ffff)
}
fn pct(v: &mut Vec<f64>, p: f64) -> f64 {
    v.sort_by(|a, b| a.partial_cmp(b).unwrap());
    v[((v.len() as f64 * p / 100.0) as usize).min(v.len() - 1)]
}
fn set(i: u64, se: &str, no: u32) -> SetLog {
    SetLog { id: uuid(i), session_exercise_id: se.into(), set_no: no, set_type: "normal".into(), side: None,
        weight_kg: Some(60.0 + (i % 40) as f64), reps: Some(5.0), rir: Some(2.0), completed: true, created_at: 0, updated_at: 0 }
}

#[test]
fn smoke_store_opens_and_logs() {
    let s = FrogStore::open(":memory:".into()).unwrap();
    assert_eq!(s.log_set(set(1, "se-0", 1)).unwrap().pending, 1);
}

#[test]
#[ignore]
fn perf_21k_sets() {
    let dir = std::env::var("FROG_PERF_DIR").unwrap_or_else(|_| "/tmp".into());
    let path = format!("{dir}/frog-perf-{}.sqlite", std::process::id());
    let _ = std::fs::remove_file(&path);
    let s = FrogStore::open(path.clone()).unwrap();
    // 21k sets over 6000 blocks (contract heavy-user shape), seeded through the real write path.
    let t = Instant::now();
    for i in 0..21_000u64 {
        s.log_set(set(i, &format!("se-{}", i / 3500 * 1 + (i % 6000)), (i % 4) as u32 + 1)).unwrap();
    }
    let seed_s = t.elapsed().as_secs_f64();
    s.ack(s.pending(30_000).unwrap().iter().map(|o| o.seq).collect()).unwrap();
    // log latency (one write + read-back, outbox collapse) p95
    let mut log = vec![];
    for i in 0..500u64 {
        let t = Instant::now();
        s.log_set(set(100_000 + i, "se-live", (i % 20) as u32 + 1)).unwrap();
        log.push(t.elapsed().as_secs_f64() * 1000.0);
    }
    // read p95: list one block's sets (the hot read behind the session view) across random blocks
    let mut rd = vec![];
    for i in 0..2000u64 {
        let t = Instant::now();
        let _ = s.list_sets(format!("se-{}", (i * 7919) % 6000)).unwrap();
        rd.push(t.elapsed().as_secs_f64() * 1000.0);
    }
    let _ = std::fs::remove_file(&path);
    let _ = std::fs::remove_file(format!("{path}-wal"));
    let _ = std::fs::remove_file(format!("{path}-shm"));
    let (lp95, rp95) = (pct(&mut log, 95.0), pct(&mut rd, 95.0));
    println!(r#"PERF_JSON {{"sets":21000,"seedSeconds":{seed_s:.2},"logSetP50Ms":{:.3},"logSetP95Ms":{lp95:.3},"listSetsP50Ms":{:.3},"listSetsP95Ms":{rp95:.3}}}"#,
        pct(&mut log, 50.0), pct(&mut rd, 50.0));
}
