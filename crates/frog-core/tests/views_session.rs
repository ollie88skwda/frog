use frog_core::views::session;
use frog_core::views::source::*;
use serde_json::{json, Value};
use std::path::PathBuf;

fn load(n: &str) -> Value {
    let p = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("src/views/parity/fixtures").join(n);
    serde_json::from_str(&std::fs::read_to_string(p).unwrap()).unwrap()
}
fn env() -> ViewEnv { ViewEnv { now: 1_797_174_000_000, tz: frog_domain::tz::Tz::utc(), first_weekday: 0 } }

fn close(a: &Value, b: &Value, path: &str, bad: &mut Vec<String>) {
    match (a, b) {
        (Value::Number(x), Value::Number(y)) => {
            let (x, y) = (x.as_f64().unwrap(), y.as_f64().unwrap());
            let d = (x - y).abs();
            if !(d <= 1e-9 || d <= 1e-9 * x.abs().max(y.abs())) { bad.push(format!("{path}: {x} != {y}")); }
        }
        (Value::Array(x), Value::Array(y)) => {
            if x.len() != y.len() { bad.push(format!("{path}: len {} != {}", x.len(), y.len())); return; }
            for (i, (p, q)) in x.iter().zip(y).enumerate() { close(p, q, &format!("{path}[{i}]"), bad); }
        }
        (Value::Object(x), Value::Object(y)) => {
            let mut keys: Vec<&String> = x.keys().chain(y.keys()).collect();
            keys.sort(); keys.dedup();
            for k in keys { close(x.get(k).unwrap_or(&Value::Null), y.get(k).unwrap_or(&Value::Null), &format!("{path}.{k}"), bad); }
        }
        _ => if a != b { bad.push(format!("{path}: {a} != {b}")); }
    }
}

#[test]
fn session_view_parity() {
    let src = MemSource::from_json(&load("demo.UTC.json")).unwrap();
    let fx = load("session.json");
    let cases = fx["sessionViews"].as_array().unwrap();
    let mut bad = vec![];
    for c in cases {
        let sid = c["input"]["sessionId"].as_str().unwrap();
        let exp = &c["output"];
        let v = session::get(&src, &env(), sid).unwrap().unwrap();
        let blocks: Vec<Value> = v.blocks.iter().map(|b| {
            // raw read matches the web; the session view drops warm-ups on purpose (see views_prefill_rir.rs)
            let ghost = serde_json::to_value(session::ghost(&src, &b.exercise.id, &b.id, None)).unwrap();
            // the phone capitalizes the note; the web writes it lower case
            let nudge = b.nudge.as_ref().map(|n| n.to_lowercase());
            json!({"id": b.id, "ghost": ghost, "nudge": nudge, "of": b.prefill.of, "done": b.prefill.done, "pr": serde_json::to_value(&b.pr).unwrap()})
        }).collect();
        // compare ghost with otherSide null normalised; plan compared separately below
        let mut got = json!({"blocks": blocks, "resumeBlockIndex": v.resume_block_index});
        let mut e = exp.clone(); e.as_object_mut().unwrap().remove("summary");
        for b in e["blocks"].as_array_mut().unwrap() { b.as_object_mut().unwrap().remove("plan"); }
        // ghost sets: TS emits durationSec/distanceM null; Rust skips when None -> absent == null in close()
        let _ = &mut got;
        close(&got, &e, &format!("$[{sid}]"), &mut bad);
        // plan: compare via plan_from_* on the same rows
        for (b, eb) in v.blocks.iter().zip(exp["blocks"].as_array().unwrap()) {
            let row = src.block(&b.id).unwrap();
            let seeds: Vec<&RoutineSet> = row.routine_exercise_id.as_deref().map(|i| src.routine_sets_of(i)).unwrap_or_default();
            let p = session::plan_from_snapshot(row).or_else(|| session::plan_from_seed(&seeds));
            let got = p.map(|p| json!({"repsMin": p.reps_min, "repsMax": p.reps_max, "rirMin": p.rir_min, "rirMax": p.rir_max, "sets": p.sets, "loadKg": p.load_kg, "firstSetMax": p.first_set_max, "isDeload": p.is_deload, "ruleId": p.rule_id, "source": p.source})).unwrap_or(Value::Null);
            close(&got, &eb["plan"], &format!("$[{sid}].plan[{}]", b.id), &mut bad);
        }
        let s = session::summary(&src, &env(), sid).unwrap().unwrap();
        close(&json!({"setCount": s.set_count, "volumeKg": s.volume_kg}), &exp["summary"], &format!("$[{sid}].summary"), &mut bad);
    }
    assert!(bad.is_empty(), "{} mismatches in {} cases; first: {:#?}", bad.len(), cases.len(), &bad[..bad.len().min(6)]);
    println!("session parity cases: {}", cases.len());
}

fn big_source() -> (MemSource, String) {
    let base = load("demo.UTC.json");
    let mut tables = base.as_object().unwrap().clone();
    let mut n = 0u64;
    let reps = 14; // ~1.5k sets x 14 = ~21k
    for table in ["sessions", "sessionExercises", "setLogs"] { let _ = table; }
    let orig_s = base["sessions"].as_array().unwrap().clone();
    let orig_b = base["sessionExercises"].as_array().unwrap().clone();
    let orig_l = base["setLogs"].as_array().unwrap().clone();
    let (mut ss, mut bs, mut ls) = (orig_s.clone(), orig_b.clone(), orig_l.clone());
    for k in 1..reps {
        let off = k as i64 * 86_400_000 * (-200) ;
        let suf = format!("-r{k}");
        for s in &orig_s { let mut s = s.clone(); s["id"] = json!(format!("{}{suf}", s["id"].as_str().unwrap())); let a = s["startedAt"].as_i64().unwrap() + off; s["startedAt"] = json!(a); if !s["endedAt"].is_null() { s["endedAt"] = json!(s["endedAt"].as_i64().unwrap() + off);} ss.push(s); }
        for b in &orig_b { let mut b = b.clone(); b["id"] = json!(format!("{}{suf}", b["id"].as_str().unwrap())); b["sessionId"] = json!(format!("{}{suf}", b["sessionId"].as_str().unwrap())); b["routineExerciseId"] = b["routineExerciseId"].clone(); bs.push(b); }
        for l in &orig_l { let mut l = l.clone(); l["id"] = json!(format!("{}{suf}", l["id"].as_str().unwrap())); l["sessionExerciseId"] = json!(format!("{}{suf}", l["sessionExerciseId"].as_str().unwrap())); ls.push(l); n += 1; }
    }
    let total = ls.len();
    tables.insert("sessions".into(), Value::Array(ss));
    tables.insert("sessionExercises".into(), Value::Array(bs));
    tables.insert("setLogs".into(), Value::Array(ls));
    let src = MemSource::from_json(&Value::Object(tables)).unwrap();
    let active = src.sessions().iter().find(|s| s.ended_at.is_none() && !s.id.contains("-r")).unwrap().id.clone();
    eprintln!("synthetic sets: {total} (added {n})");
    (src, active)
}

#[test]
fn session_get_p95_under_10ms() {
    let (src, active) = big_source();
    assert!(src.set_logs().len() >= 20_000);
    let mut t = vec![];
    for _ in 0..60 {
        let st = std::time::Instant::now();
        let v = session::get(&src, &env(), &active).unwrap().unwrap();
        t.push(st.elapsed().as_secs_f64() * 1000.0);
        assert!(!v.blocks.is_empty());
    }
    t.sort_by(|a, b| a.partial_cmp(b).unwrap());
    let p95 = t[(t.len() as f64 * 0.95) as usize - 1];
    eprintln!("session.get p50 {:.3} ms p95 {:.3} ms", t[t.len() / 2], p95);
    let blk = src.blocks_of_session(&active)[0].id.clone();
    let st = std::time::Instant::now();
    session::spotlight(&src, &env(), &blk).unwrap().unwrap();
    eprintln!("spotlight {:.3} ms", st.elapsed().as_secs_f64() * 1000.0);
    assert!(p95 < 10.0, "p95 {p95} ms");
}
