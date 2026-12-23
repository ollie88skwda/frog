//! Review of 1.1 (22), H1: warm-ups never change a routine's working sets, whatever its numbering or its own warm-ups.
mod engine_support;
use engine_support::{tmp, USER};
use frog_core::store::db::{OpenOpts, Store};
use serde_json::{json, Value};
use std::sync::atomic::{AtomicI64, Ordering};
use std::sync::Arc;

fn c(st: &Store, m: &str, a: Value) -> Value {
    st.call(m, &a).unwrap_or_else(|e| panic!("{m}: {e:?}"))
}
fn sid(v: &Value) -> String {
    v["id"].as_str().unwrap().to_string()
}
struct Gym {
    st: Arc<Store>,
    bench: String,
    other: String,
    routine: String,
}
/// One lift: `warm` planned warm-ups at 40 kg, then four working sets at 95 x 5, numbered from `first`.
fn gym(name: &str, first: i64, warm: i64, reps_max: Option<i64>) -> Gym {
    let t = AtomicI64::new(1_790_000_000_000);
    let st = Arc::new(Store::open(&tmp(&format!("r23-{name}")), OpenOpts { clock: Arc::new(move || t.fetch_add(60_000, Ordering::SeqCst)), ..Default::default() }).unwrap());
    c(&st, "auth.signIn", json!({"sub": USER}));
    st.set_locale("UTC", 0).unwrap();
    frog_core::engine::views::register(&st);
    let lift = |n: &str| sid(&c(&st, "exercise.create", json!({"input": {"name": n, "exerciseType": "weight_reps", "equipment": "barbell", "muscleTargets": [{"muscle": "chest", "tier": null, "role": "primary"}]}})));
    let (bench, other) = (lift("Bench Press"), lift("Dumbbell Press"));
    let sets: Vec<Value> = (0..warm + 4)
        .map(|i| if i < warm { json!({"setNo": first + i, "setType": "warmup", "targetWeightKg": 40, "targetReps": 8}) } else { json!({"setNo": first + i, "setType": "normal", "targetWeightKg": 95, "targetReps": 5, "targetRepsMax": reps_max}) })
        .collect();
    let routine = sid(&c(&st, "routine.create", json!({"input": {"name": "Upper A", "exercises": [{"exerciseId": bench, "orderIndex": 0, "sets": sets}]}})));
    Gym { st, bench, other, routine }
}
fn start(g: &Gym) -> String {
    sid(&c(&g.st, "session.startFromRoutine", json!({"routineId": g.routine})))
}
fn view(g: &Gym, s: &str) -> Value {
    c(&g.st, "session.get", json!({"sessionId": s}))
}
/// Logs at the set number the app would use: one more than the highest so far.
fn log(g: &Gym, s: &str, b: usize, kind: &str, kg: f64, reps: i64, side: Option<&str>) {
    static N: AtomicI64 = AtomicI64::new(1);
    let v = view(g, s);
    let b = &v["blocks"][b];
    let last = b["sets"].as_array().unwrap().iter().map(|x| x["setNo"].as_i64().unwrap()).max();
    let no = if side == Some("right") { last.unwrap() } else { last.map_or(0, |n| n + 1) };
    c(&g.st, "set.log", json!({"id": format!("bbbbbbbb-aaaa-4aaa-8aaa-{:012}", N.fetch_add(1, Ordering::SeqCst)), "sessionExerciseId": b["id"], "setNo": no, "set": {"weightKg": kg, "reps": reps, "rir": 1, "setType": kind, "side": side}}));
}
fn finish(g: &Gym, s: &str) {
    c(&g.st, "session.finish", json!({"sessionId": s, "input": {"title": null, "notes": null, "updateRoutineValues": true}}));
}
/// (weight, reps) of every routine set, in order.
fn plan(g: &Gym) -> Vec<(f64, f64)> {
    let d = c(&g.st, "routine.detail", json!({"routineId": g.routine}));
    d["exercises"][0]["sets"].as_array().unwrap().iter().map(|x| (x["targetWeightKg"].as_f64().unwrap(), x["targetReps"].as_f64().unwrap())).collect()
}
const W: (f64, f64) = (40.0, 8.0);
const P: (f64, f64) = (95.0, 5.0);

#[test]
fn warm_ups_added_in_the_workout_do_not_reach_the_routine() {
    for first in [0, 1] {
        let g = gym(&format!("added{first}"), first, 0, None);
        let s = start(&g);
        log(&g, &s, 0, "warmup", 40.0, 6, None);
        log(&g, &s, 0, "warmup", 80.0, 3, None);
        log(&g, &s, 0, "normal", 100.0, 6, None);
        log(&g, &s, 0, "normal", 102.5, 6, None);
        finish(&g, &s);
        assert_eq!(plan(&g), [(100.0, 6.0), (102.5, 6.0), P, P], "routine numbered from {first}");
        // the next workout plans four working sets again
        let b = &view(&g, &start(&g))["blocks"][0];
        assert_eq!((b["planned"].as_array().unwrap().len(), &b["planned"][0]["weightKg"], &b["snapshot"]["plannedLoadKg"]), (4, &json!(100.0), &json!(100.0)));
    }
}

#[test]
fn planned_warm_ups_keep_their_values_logged_or_not() {
    for first in [0, 1] {
        for logged in [0, 1, 2, 3] {
            let g = gym(&format!("planned{first}-{logged}"), first, 2, None);
            let s = start(&g);
            for _ in 0..logged {
                log(&g, &s, 0, "warmup", 50.0, 4, None);
            }
            log(&g, &s, 0, "normal", 100.0, 6, None);
            log(&g, &s, 0, "normal", 102.5, 6, None);
            finish(&g, &s);
            assert_eq!(plan(&g), [W, W, (100.0, 6.0), (102.5, 6.0), P, P], "numbered from {first}, {logged} warm-ups logged");
        }
    }
}

#[test]
fn only_warm_ups_logged_changes_nothing() {
    let g = gym("only", 0, 1, None);
    let s = start(&g);
    log(&g, &s, 0, "warmup", 50.0, 4, None);
    finish(&g, &s);
    assert_eq!(plan(&g), [W, P, P, P, P]);
}

#[test]
fn a_set_done_one_side_at_a_time_is_one_planned_set() {
    for first in [0, 1] {
        let g = gym(&format!("sides{first}"), first, 1, None);
        let s = start(&g);
        log(&g, &s, 0, "warmup", 20.0, 8, None);
        for kg in [50.0, 52.5] {
            log(&g, &s, 0, "normal", kg, 8, Some("left"));
            log(&g, &s, 0, "normal", kg, 7, Some("right"));
        }
        finish(&g, &s);
        assert_eq!(plan(&g), [W, (50.0, 8.0), (52.5, 8.0), P, P]);
    }
}

#[test]
fn back_to_the_first_lift_after_a_swap_goes_on_where_it_stopped() {
    let g = gym("back", 0, 0, None);
    let s = start(&g);
    let swap = |b: usize, to: &str| c(&g.st, "session.swapExercise", json!({"sessionExerciseId": view(&g, &s)["blocks"][b]["id"], "exerciseId": to}));
    log(&g, &s, 0, "warmup", 40.0, 6, None);
    log(&g, &s, 0, "normal", 100.0, 6, None);
    swap(0, &g.other);
    log(&g, &s, 1, "normal", 30.0, 9, None);
    swap(1, &g.bench);
    log(&g, &s, 2, "warmup", 60.0, 3, None);
    log(&g, &s, 2, "normal", 105.0, 4, None);
    finish(&g, &s);
    assert_eq!(plan(&g), [(100.0, 6.0), P, (105.0, 4.0), P], "set 2 was another lift");
}

#[test]
fn reopening_a_workout_after_warm_ups_stays_on_the_unfinished_lift() {
    let g = gym("resume", 0, 0, None);
    let s = start(&g);
    c(&g.st, "session.addExercise", json!({"sessionId": s, "exerciseId": g.other}));
    log(&g, &s, 0, "warmup", 40.0, 6, None);
    log(&g, &s, 0, "warmup", 80.0, 3, None);
    log(&g, &s, 0, "normal", 100.0, 5, None);
    log(&g, &s, 0, "normal", 100.0, 5, None);
    assert_eq!(view(&g, &s)["resumeBlockIndex"], 0, "two of four working sets are still to do");
    log(&g, &s, 0, "normal", 100.0, 5, None);
    log(&g, &s, 0, "normal", 100.0, 5, None);
    assert_eq!(view(&g, &s)["resumeBlockIndex"], 1);
}

#[test]
fn apply_progression_reads_working_sets_only() {
    for (n, warm) in [(0, 0), (2, 0), (0, 1), (2, 1)] {
        let g = gym(&format!("trainer{n}{warm}"), 0, warm, Some(8));
        c(&g.st, "program.build", json!({"answers": {"schedule": {"kind": "weekdays", "days": [1, 3, 5]}, "goal": "muscle", "status": "intermediate", "equipment": ["barbell"], "minutes": 60}}));
        let s = start(&g);
        for _ in 0..n {
            log(&g, &s, 0, "warmup", 60.0, 9, None);
        }
        for _ in 0..4 {
            log(&g, &s, 0, "normal", 95.0, 8, None);
        }
        finish(&g, &s);
        assert_eq!(c(&g.st, "trainer.applyProgression", json!({"routineId": g.routine}))["changed"], 4, "{n} warm-ups logged, {warm} planned");
        let want: Vec<f64> = (0..warm).map(|_| 40.0).chain([97.5; 4]).collect();
        assert_eq!(plan(&g).iter().map(|x| x.0).collect::<Vec<_>>(), want);
    }
}
