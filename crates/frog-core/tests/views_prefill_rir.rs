//! RIR-first prefill: next set's RIR is never blank when any source has one.
//! Order: session (previous set) -> last (same set no. last time) -> plan (routine target) -> history (any older block).
use frog_core::views::session;
use frog_core::views::source::*;
use serde_json::{json, Value};

fn env() -> ViewEnv { ViewEnv { now: 1_797_174_000_000, tz: frog_domain::tz::Tz::utc(), first_weekday: 0 } }

fn set(id: &str, blk: &str, no: i64, rir: Option<f64>) -> Value {
    json!({"id": id, "sessionExerciseId": blk, "setNo": no, "setType": "normal", "weightKg": 100.0, "reps": 5.0, "rir": rir, "rirMin": rir, "rirMax": rir, "completed": true, "createdAt": 10 + no})
}

/// old block (t=1) sets, prior block (t=2) sets, current block sets, current plan rirMin.
fn view(old: Vec<Option<f64>>, prior: Vec<Option<f64>>, cur: Vec<Option<f64>>, plan_rir: Option<f64>) -> Value {
    let mut sets = vec![];
    for (blk, rs) in [("b-old", &old), ("b-prior", &prior), ("b-cur", &cur)] {
        for (i, r) in rs.iter().enumerate() { sets.push(set(&format!("{blk}-{i}"), blk, i as i64, *r)); }
    }
    let src = MemSource::from_json(&json!({
        "sessions": [
            {"id": "s-old", "startedAt": 1000, "endedAt": 2000, "createdAt": 1}, {"id": "s-prior", "startedAt": 3000, "endedAt": 4000, "createdAt": 2},
            {"id": "s-cur", "startedAt": 5000, "createdAt": 3}],
        "sessionExercises": [
            {"id": "b-old", "sessionId": "s-old", "exerciseId": "e", "orderIndex": 0, "createdAt": 1},
            {"id": "b-prior", "sessionId": "s-prior", "exerciseId": "e", "orderIndex": 0, "createdAt": 2},
            {"id": "b-cur", "sessionId": "s-cur", "exerciseId": "e", "orderIndex": 0, "createdAt": 3, "plannedRirMin": plan_rir, "plannedRirMax": plan_rir, "plannedSets": 3, "plannedRepsMin": 5}],
        "exercises": [{"id": "e", "name": "Squat", "exerciseType": "weight_reps"}],
        "setLogs": sets,
    })).unwrap();
    let v = session::get(&src, &env(), "s-cur").unwrap().unwrap();
    serde_json::to_value(&v.blocks[0].prefill).unwrap()
}

fn rir(p: &Value) -> (Option<f64>, Option<String>) { (p["rir"].as_f64(), p["rirSource"].as_str().map(String::from)) }

#[test] // the reported bug: logged RIR last set, next set opened blank
fn session_previous_set_wins() {
    assert_eq!(rir(&view(vec![], vec![Some(3.0), Some(3.0)], vec![Some(1.0)], Some(2.0))), (Some(1.0), Some("session".into())));
}
#[test]
fn same_set_number_last_time() {
    // current block empty: set 0 of the prior block (rir 4) beats plan 2
    assert_eq!(rir(&view(vec![], vec![Some(4.0), Some(3.0)], vec![], Some(2.0))), (Some(4.0), Some("last".into())));
}
#[test]
fn routine_target_when_no_history() {
    assert_eq!(rir(&view(vec![], vec![], vec![], Some(2.0))), (Some(2.0), Some("plan".into())));
}
#[test]
fn history_when_last_time_had_no_rir() {
    // prior block logged without RIR, older block had 3 -> still not blank
    assert_eq!(rir(&view(vec![Some(3.0)], vec![None], vec![], None)), (Some(3.0), Some("history".into())));
}
#[test]
fn session_set_without_rir_falls_through_to_last() {
    assert_eq!(rir(&view(vec![], vec![Some(2.0), Some(2.0)], vec![None], None)), (Some(2.0), Some("last".into())));
}
#[test]
fn nothing_anywhere_stays_blank() {
    let p = view(vec![], vec![], vec![], None);
    assert_eq!(rir(&p), (None, None));
    assert!(p.get("rirSource").is_none());
}

// ── warm-ups never stand in for working sets ──
fn wset(id: &str, blk: &str, no: i64, ty: &str, kg: f64) -> Value {
    json!({"id": id, "sessionExerciseId": blk, "setNo": no, "setType": ty, "weightKg": kg, "reps": 5.0, "completed": true, "createdAt": 10 + no})
}
fn block(sets: Vec<Value>) -> Value { block_ev(sets, vec![]) }
fn block_ev(sets: Vec<Value>, events: Vec<Value>) -> Value {
    let src = MemSource::from_json(&json!({
        "sessions": [
            {"id": "s-old", "startedAt": 1000, "endedAt": 2000, "createdAt": 1}, {"id": "s-prior", "startedAt": 3000, "endedAt": 4000, "createdAt": 2},
            {"id": "s-cur", "startedAt": 5000, "createdAt": 3}],
        "sessionExercises": [
            {"id": "b-old", "sessionId": "s-old", "exerciseId": "e", "orderIndex": 0, "createdAt": 1},
            {"id": "b-prior", "sessionId": "s-prior", "exerciseId": "e", "orderIndex": 0, "createdAt": 2},
            {"id": "b-cur", "sessionId": "s-cur", "exerciseId": "e", "orderIndex": 0, "createdAt": 3}],
        "exercises": [{"id": "e", "name": "Squat", "exerciseType": "weight_reps"}],
        "setLogs": sets, "coachEvents": events,
    })).unwrap();
    serde_json::to_value(&session::get(&src, &env(), "s-cur").unwrap().unwrap().blocks[0]).unwrap()
}
#[test]
fn last_time_skips_warmups() {
    let b = block(vec![wset("p0", "b-prior", 0, "warmup", 40.0), wset("p1", "b-prior", 1, "normal", 100.0), wset("p2", "b-prior", 2, "normal", 105.0)]);
    assert_eq!(b["prefill"]["weightKg"], 100.0);
    assert_eq!(b["ghost"].as_array().unwrap().len(), 2);
}
#[test]
fn a_logged_warmup_does_not_become_the_first_working_set() {
    let b = block(vec![wset("p0", "b-prior", 0, "warmup", 40.0), wset("p1", "b-prior", 1, "normal", 100.0), wset("p2", "b-prior", 2, "normal", 105.0), wset("c0", "b-cur", 0, "warmup", 50.0)]);
    assert_eq!((&b["prefill"]["weightKg"], b["prefill"]["source"].as_str()), (&json!(100.0), Some("ghost")));
}
#[test]
fn warmup_only_day_falls_back_to_the_day_before() {
    let b = block(vec![wset("o0", "b-old", 0, "normal", 90.0), wset("p0", "b-prior", 0, "warmup", 40.0)]);
    assert_eq!(b["prefill"]["weightKg"], 90.0);
}

// ── a coach weight the user applied is the weight the next workout opens with ──
fn ev(id: &str, state: &str, at: i64) -> Value {
    json!({"id": id, "createdAt": at, "updatedAt": at, "suggestionId": "s", "ruleId": "C15", "exerciseId": "e", "state": state, "payload": {"loadKg": 85.0}})
}
fn prior() -> Value { wset("p1", "b-prior", 1, "normal", 100.0) }
#[test]
fn applied_weight_is_prefilled_and_last_time_still_shows() {
    let b = block_ev(vec![prior()], vec![ev("a", "applied", 50)]);
    assert_eq!((&b["prefill"]["weightKg"], &b["ghost"][0]["weightKg"]), (&json!(85.0), &json!(100.0)));
}
#[test]
fn applied_weight_ends_when_undone_or_trained_since() {
    assert_eq!(block_ev(vec![prior()], vec![ev("a", "applied", 50), ev("b", "undone", 51)])["prefill"]["weightKg"], 100.0);
    assert_eq!(block_ev(vec![prior()], vec![ev("a", "applied", 5)])["prefill"]["weightKg"], 100.0); // p1 was logged at 11
}
#[test]
fn a_logged_set_beats_the_applied_weight() {
    assert_eq!(block_ev(vec![prior(), wset("c1", "b-cur", 0, "normal", 90.0)], vec![ev("a", "applied", 12)])["prefill"]["weightKg"], 90.0);
}

// ── a private copy of a built-in lift keeps the original's last time until it has its own ──
fn copy_block(name: &str) -> Value {
    let src = MemSource::from_json(&json!({
        "sessions": [{"id": "s-prior", "startedAt": 3000, "endedAt": 4000, "createdAt": 2}, {"id": "s-cur", "startedAt": 5000, "createdAt": 3}],
        "sessionExercises": [
            {"id": "b-prior", "sessionId": "s-prior", "exerciseId": "seed", "orderIndex": 0, "createdAt": 2},
            {"id": "b-cur", "sessionId": "s-cur", "exerciseId": "copy", "orderIndex": 0, "createdAt": 3}],
        "exercises": [{"id": "seed", "name": "Face Pull", "exerciseType": "weight_reps"}, {"id": "copy", "name": name, "exerciseType": "weight_reps", "isCustom": true, "ownerId": "u"}],
        "setLogs": [wset("p1", "b-prior", 0, "normal", 27.5)],
    })).unwrap();
    serde_json::to_value(&session::get(&src, &env(), "s-cur").unwrap().unwrap().blocks[0]).unwrap()
}
#[test]
fn a_private_copy_shows_the_originals_last_time() {
    assert_eq!(copy_block("Face Pull")["ghost"][0]["weightKg"], 27.5);
    assert!(copy_block("My Curl")["ghost"].as_array().unwrap().is_empty());
}
