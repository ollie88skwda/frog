//! Wrong-data rules for start / edit / finish, full progress lists, share cards and coach capitals.
mod engine_support;
use engine_support::{boot_demo, tmp, USER};
use frog_core::store::db::{OpenOpts, Store};
use serde_json::{json, Value};
use std::sync::atomic::{AtomicI64, Ordering};
use std::sync::Arc;

const MIN: i64 = 60_000;
const HOUR: i64 = 60 * MIN;
const DAY: i64 = 24 * HOUR;
/// 2026-12-23 00:00:00Z
const MIDNIGHT: i64 = 1_797_984_000_000;
const NOON: i64 = MIDNIGHT + 12 * HOUR;

struct T {
    st: Arc<Store>,
    now: Arc<AtomicI64>,
}
fn boot(name: &str, zone: &str, now: i64) -> T {
    let now = Arc::new(AtomicI64::new(now));
    let c = now.clone();
    let st = Arc::new(Store::open(&tmp(&format!("rules-{name}")), OpenOpts { clock: Arc::new(move || c.load(Ordering::SeqCst)), ..Default::default() }).unwrap());
    st.call("auth.signIn", &json!({"sub": USER})).unwrap();
    st.set_locale(zone, 0).unwrap();
    frog_core::engine::views::register(&st);
    T { st, now }
}
impl T {
    fn at(&self, ms: i64) {
        self.now.store(ms, Ordering::SeqCst);
    }
    fn ok(&self, m: &str, a: Value) -> Value {
        self.st.call(m, &a).unwrap_or_else(|e| panic!("{m}: {e:?}"))
    }
    fn err(&self, m: &str, a: Value) -> frog_core::store::EngineError {
        match self.st.call(m, &a) {
            Ok(v) => panic!("{m} should be refused, got {v}"),
            Err(e) => e,
        }
    }
    fn start(&self, a: Value) -> String {
        self.ok("session.start", a)["id"].as_str().unwrap().into()
    }
    fn session(&self, id: &str) -> Value {
        self.ok("session.get", json!({"sessionId": id}))["session"].clone()
    }
    fn times(&self, id: &str) -> (i64, Option<i64>) {
        let s = self.session(id);
        (s["startedAt"].as_i64().unwrap(), s["endedAt"].as_i64())
    }
    fn update(&self, id: &str, patch: Value) {
        self.ok("session.update", json!({"sessionId": id, "patch": patch}));
    }
    fn finish(&self, id: &str, input: Value) {
        self.ok("session.finish", json!({"sessionId": id, "input": input}));
    }
    fn finished(&self, started: i64, ended: i64) -> String {
        let id = self.start(json!({"startedAt": started}));
        self.finish(&id, json!({"endedAt": ended}));
        id
    }
    /// A second open row, the way it arrives from another device.
    fn synced_open(&self, id: &str, started: i64) {
        let row = json!({"id": id, "ownerId": USER, "startedAt": started, "endedAt": null, "pausedMs": 0, "createdAt": started, "updatedAt": started, "deletedAt": null});
        self.st.apply_server_rows("sessions", &[row.as_object().unwrap().clone()]).unwrap();
    }
}

#[test]
fn moving_the_start_of_a_finished_workout_keeps_its_duration() {
    let t = boot("shift", "UTC", NOON);
    let id = t.finished(NOON - 2 * HOUR, NOON - HOUR);
    t.update(&id, json!({"startedAt": NOON - DAY - 2 * HOUR}));
    assert_eq!(t.times(&id), (NOON - DAY - 2 * HOUR, Some(NOON - DAY - HOUR)));
    t.update(&id, json!({"startedAt": NOON - DAY}));
    assert_eq!(t.times(&id), (NOON - DAY, Some(NOON - DAY + HOUR)));
    // an explicit end wins
    t.update(&id, json!({"startedAt": NOON - 5 * HOUR, "endedAt": NOON - 3 * HOUR}));
    assert_eq!(t.times(&id), (NOON - 5 * HOUR, Some(NOON - 3 * HOUR)));
    // an open workout has no end to move
    let open = t.start(json!({}));
    t.update(&open, json!({"startedAt": NOON - 10 * MIN}));
    assert_eq!(t.times(&open), (NOON - 10 * MIN, None));
}

#[test]
fn impossible_times_are_refused_and_change_nothing() {
    let t = boot("times", "UTC", NOON);
    let id = t.finished(NOON - 2 * HOUR, NOON - HOUR);
    let was = t.times(&id);
    for patch in [
        json!({"startedAt": NOON + HOUR}),
        json!({"startedAt": NOON - 30 * MIN}), // the moved end would be in the future
        json!({"endedAt": NOON - 3 * HOUR}),
        json!({"endedAt": NOON + HOUR}),
    ] {
        let e = t.err("session.update", json!({"sessionId": id, "patch": patch}));
        assert_eq!(e.code, "INVALID_ARGS", "{patch}: {e}");
        assert_eq!(t.times(&id), was);
    }
    assert_eq!(t.err("session.start", json!({"startedAt": NOON + HOUR})).code, "INVALID_ARGS");
    let open = t.start(json!({}));
    assert_eq!(t.err("session.update", json!({"sessionId": open, "patch": {"startedAt": NOON + HOUR}})).code, "INVALID_ARGS");
    for m in ["session.finish", "session.end"] {
        let a = if m == "session.end" { json!({"sessionId": open, "endedAt": NOON - HOUR}) } else { json!({"sessionId": open, "input": {"endedAt": NOON - HOUR}}) };
        assert_eq!(t.err(m, a).code, "INVALID_ARGS", "{m}");
    }
    assert_eq!(t.times(&open).1, None);
}

#[test]
fn only_one_workout_can_be_open() {
    let t = boot("one-open", "UTC", NOON);
    let routine = t.ok("routine.create", json!({"input": {"name": "Push", "exercises": []}}))["id"].clone();
    let a = "aaaaaaaa-0000-4000-8000-000000000001";
    t.start(json!({"id": a}));
    for (m, args) in [("session.start", json!({})), ("session.start", json!({"startedAt": NOON - DAY})), ("session.startFromRoutine", json!({"routineId": routine}))] {
        let e = t.err(m, args);
        assert_eq!(e.code, "SESSION_OPEN", "{m}: {e}");
        assert_eq!(e.detail.unwrap()["openSessionId"], a);
    }
    // replaying the same start still succeeds
    assert_eq!(t.start(json!({"id": a})), a);
    assert_eq!(t.ok("session.startFromRoutine", json!({"routineId": routine, "id": a}))["id"], a);
    t.finish(a, json!({}));
    // a finished workout cannot be reopened next to an open one
    let b = t.ok("session.startFromRoutine", json!({"routineId": routine}))["id"].as_str().unwrap().to_string();
    assert_eq!(t.err("session.update", json!({"sessionId": a, "patch": {"endedAt": null}})).code, "SESSION_OPEN");
    assert!(!b.is_empty());
}

#[test]
fn two_open_workouts_from_sync_are_both_reachable_and_finishable() {
    let t = boot("two-open", "UTC", NOON);
    let (old, new) = ("aaaaaaaa-0000-4000-8000-00000000000a", "aaaaaaaa-0000-4000-8000-00000000000b");
    t.synced_open(new, NOON - HOUR);
    t.synced_open(old, NOON - 2 * HOUR);
    for expect in [new, old] {
        assert_eq!(t.ok("session.active", json!({}))["id"], expect);
        assert_eq!(t.ok("today.get", json!({}))["activeSession"]["id"], expect);
        assert_eq!(t.err("session.start", json!({})).detail.unwrap()["openSessionId"], expect);
        let listed = t.ok("history.page", json!({"limit": 10}));
        assert!(listed["rows"].as_array().unwrap().iter().any(|r| r["id"] == old), "{listed}");
        t.finish(expect, json!({}));
    }
    assert!(t.ok("session.active", json!({})).is_null());
}

#[test]
fn a_workout_logged_for_an_earlier_day_needs_an_end() {
    let t = boot("past", "UTC", NOON);
    let id = t.start(json!({"startedAt": NOON - DAY}));
    assert_eq!(t.ok("session.get", json!({"sessionId": id}))["finishNeedsEndedAt"], true);
    for m in ["session.finish", "session.end"] {
        let e = t.err(m, json!({"sessionId": id}));
        assert_eq!(e.code, "END_REQUIRED", "{m}: {e}");
    }
    assert_eq!(t.times(&id).1, None);
    t.finish(&id, json!({"endedAt": NOON - DAY + HOUR}));
    assert_eq!(t.times(&id).1, Some(NOON - DAY + HOUR));
    // finishing again (a retry) keeps the end it has
    t.at(NOON + DAY);
    t.finish(&id, json!({}));
    t.ok("session.end", json!({"sessionId": id}));
    assert_eq!(t.times(&id).1, Some(NOON - DAY + HOUR));
}

#[test]
fn midnight_and_nudged_starts_finish_normally() {
    // past midnight: started 23:30, finished 00:30
    let t = boot("midnight", "UTC", MIDNIGHT - 30 * MIN);
    let id = t.start(json!({}));
    t.at(MIDNIGHT + 30 * MIN);
    assert!(t.ok("session.get", json!({"sessionId": id})).get("finishNeedsEndedAt").is_none());
    t.finish(&id, json!({}));
    assert_eq!(t.times(&id), (MIDNIGHT - 30 * MIN, Some(MIDNIGHT + 30 * MIN)));
    // started just after midnight, then nudged back into yesterday
    t.at(MIDNIGHT + DAY + 2 * MIN);
    let id = t.start(json!({}));
    t.update(&id, json!({"startedAt": MIDNIGHT + DAY - 13 * MIN}));
    t.at(MIDNIGHT + DAY + 40 * MIN);
    t.finish(&id, json!({}));
    assert_eq!(t.times(&id).1, Some(MIDNIGHT + DAY + 40 * MIN));
    // the day is the device's day: 03:00Z on the 23rd is still the 22nd in New York
    let t = boot("zone", "America/New_York", MIDNIGHT + 3 * HOUR);
    let id = t.start(json!({"startedAt": MIDNIGHT - 7 * HOUR})); // 12:00 the same New York day
    t.finish(&id, json!({}));
}

#[test]
fn a_workout_entered_later_for_an_old_day_is_not_last_time() {
    let t = boot("last-time", "UTC", NOON - DAY);
    let ex = t.ok("exercise.create", json!({"input": {"name": "Row", "exerciseType": "weight_reps", "equipment": "barbell", "muscleTargets": []}}))["id"].clone();
    let log = |n: i64, started: i64, kg: f64| {
        let sid = t.start(json!({"startedAt": started}));
        let block = t.ok("session.addExercise", json!({"sessionId": sid, "exerciseId": ex}));
        t.ok("set.log", json!({"id": format!("eeeeeeee-0000-4000-8000-{n:012}"), "sessionExerciseId": block, "setNo": 1, "set": {"weightKg": kg, "reps": 5, "rir": 1}}));
        t.finish(&sid, json!({"endedAt": started + HOUR}));
    };
    log(1, NOON - DAY - HOUR, 100.0); // yesterday, live
    t.at(NOON);
    log(2, NOON - 7 * DAY, 60.0); // last week, typed in today
    let sid = t.start(json!({}));
    t.ok("session.addExercise", json!({"sessionId": sid, "exerciseId": ex}));
    assert_eq!(t.ok("session.get", json!({"sessionId": sid}))["blocks"][0]["ghost"][0]["weightKg"], 100.0);
}

#[test]
fn progress_lists_every_lift() {
    let t = boot("all-lifts", "UTC", NOON);
    for i in 0..15 {
        let ex = t.ok("exercise.create", json!({"input": {"name": format!("Lift {i}"), "exerciseType": "weight_reps", "equipment": "barbell", "muscleTargets": []}}))["id"].clone();
        let sid = t.start(json!({"startedAt": NOON - HOUR}));
        let block = t.ok("session.addExercise", json!({"sessionId": sid, "exerciseId": ex}));
        t.ok("set.log", json!({"id": format!("cccccccc-0000-4000-8000-{i:012}"), "sessionExerciseId": block, "setNo": 1, "set": {"weightKg": 100, "reps": 5, "rir": 1}}));
        t.finish(&sid, json!({}));
    }
    for segment in ["strength", "effort"] {
        let v = t.ok("progress.get", json!({"segment": segment, "range": "all"}));
        assert_eq!(v["extra"].get("lifts").unwrap_or(&v["lifts"]).as_array().unwrap().len(), 15, "{segment}");
    }
}

#[test]
fn progress_stays_fast_on_the_demo_data() {
    let (st, _) = boot_demo("rules-speed", "utc");
    st.call("progress.get", &json!({"segment": "overview", "range": "all"})).unwrap(); // warm the shared snapshot
    for segment in ["strength", "effort"] {
        let at = std::time::Instant::now();
        let v = st.call("progress.get", &json!({"segment": segment, "range": "all"})).unwrap();
        let took = at.elapsed();
        println!("{segment}: {} lifts in {took:?}", v["extra"].get("lifts").unwrap_or(&v["lifts"]).as_array().unwrap().len());
        assert!(took.as_millis() < 500, "{segment} took {took:?}");
    }
}

fn share_fixture(name: &str, unit: &str) -> (T, String) {
    let t = boot(name, "UTC", NOON);
    t.ok("prefs.update", json!({"patch": {"weightUnit": unit, "measurementUnit": if unit == "lb" { "in" } else { "cm" }}}));
    let ex = t.ok("exercise.create", json!({"input": {"name": "Deadlift", "exerciseType": "weight_reps", "equipment": "barbell", "muscleTargets": []}}))["id"].clone();
    let mut last = String::new();
    for (i, kg) in [(0i64, 150.0), (1, 170.09713875)] {
        last = t.start(json!({"startedAt": NOON - HOUR + i * 10 * MIN}));
        let block = t.ok("session.addExercise", json!({"sessionId": last, "exerciseId": ex}));
        t.ok("set.log", json!({"id": format!("dddddddd-0000-4000-8000-{i:012}"), "sessionExerciseId": block, "setNo": 1, "set": {"weightKg": kg, "reps": 5, "rir": 1}}));
        t.finish(&last, json!({"endedAt": NOON - HOUR + i * 10 * MIN + 5 * MIN}));
    }
    (t, last)
}

#[test]
fn share_cards_use_the_persons_units_and_carry_values() {
    let (t, sid) = share_fixture("share-lb", "lb");
    let session = t.ok("share.card", json!({"kind": "session", "id": sid}));
    assert_eq!(session["stats"][1], json!({"label": "Volume", "value": "1,875 lb"}), "{session}");
    assert!(session["lines"].to_string().contains("Deadlift: Heaviest weight 375 lb"), "{session}");
    let records = t.ok("share.card", json!({"kind": "records"}));
    assert!(records["lines"].to_string().contains("Deadlift · 375 lb"), "{records}");
    t.ok("measure.upsert", json!({"measuredOn": "2026-12-13", "patch": {"bodyweightKg": 79.787, "waistCm": 81.28}}));
    t.ok("measure.upsert", json!({"measuredOn": "2026-12-20", "patch": {"bodyfatPct": 14.5}}));
    let m = t.ok("share.card", json!({"kind": "measures"}));
    assert_eq!(m["lines"], json!(["Body weight 175.9 lb · Dec 13", "Body fat 14.5% · Dec 20", "Waist 32 in · Dec 13"]), "{m}");
    assert_eq!(m["stats"][0], json!({"label": "Body weight", "value": "175.9 lb"}), "{m}");

    let (t, sid) = share_fixture("share-kg", "kg");
    let session = t.ok("share.card", json!({"kind": "session", "id": sid}));
    assert_eq!(session["stats"][1]["value"], "850 kg", "{session}");
}

#[test]
fn coach_cards_start_with_a_capital() {
    let (st, _) = boot_demo("rules-coach", "utc");
    let today = st.call("today.get", &json!({})).unwrap();
    let cards = today["coachCards"].as_array().unwrap();
    assert!(!cards.is_empty());
    for c in cards {
        for k in ["title", "body"] {
            let s = c[k].as_str().unwrap();
            assert!(!s.chars().next().is_some_and(char::is_lowercase), "{k}: {s}");
        }
    }
}
