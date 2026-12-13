//! Parity with packages/core/src/domain/e1rm.test.ts (the oracle) and store behavior.
use frog_core::*;

fn close(a: Option<f64>, b: f64, eps: f64) {
    let a = a.expect("expected a value");
    assert!((a - b).abs() < eps, "{a} != {b}");
}

#[test]
fn brzycki_worked_values() {
    close(brzycki(100.0, 1.0), 100.0, 1e-6);
    close(brzycki(100.0, 5.0), 112.5, 1e-6);
    close(brzycki(100.0, 10.0), 133.333, 1e-3);
    assert!(brzycki(0.0, 5.0).is_none());
    assert!(brzycki(100.0, 0.0).is_none());
    assert!(brzycki(100.0, 37.0).is_none());
}

#[test]
fn e1rm_set_cases() {
    let r = e1rm_set(Some(100.0), Some(8.0), Some(RirInput { rir: Some(2.0), ..Default::default() }));
    close(r.value, 133.333, 1e-3);
    assert_eq!(r.quality, E1rmQuality::Ok);
    let r = e1rm_set(Some(100.0), Some(9.0), Some(RirInput { rir: Some(2.0), ..Default::default() }));
    assert!(r.value.is_none() && r.flagged);
    assert_eq!(r.quality, E1rmQuality::Over10TotalReps);
    let r = e1rm_set(Some(100.0), Some(5.0), None);
    close(r.value, 112.5, 1e-6);
    assert!(r.no_rir);
    assert_eq!(r.quality, E1rmQuality::AssumedRir0);
    close(e1rm_set(Some(100.0), Some(5.0), Some(RirInput { rir_min: Some(1.0), rir_max: Some(2.0), ..Default::default() })).value, 118.03, 1e-2);
    close(e1rm_set(Some(100.0), Some(5.0), Some(RirInput { rpe: Some(8.0), ..Default::default() })).value, 120.0, 1e-6);
    close(e1rm_set(Some(100.0), Some(5.0), Some(RirInput { rir: Some(1.0), rpe: Some(8.0), ..Default::default() })).value, 100.0 * 36.0 / 31.0, 1e-6);
}

#[test]
fn display_weight_rounds_like_js() {
    assert_eq!(to_display_weight(100.0, WeightUnit::Kg), 100.0);
    assert_eq!(to_display_weight(lb_to_kg(225.0), WeightUnit::Lb), 225.0);
    assert_eq!(to_display_weight(-0.25, WeightUnit::Kg), 0.0); // JS Math.round(-0.5) = -0
}

#[test]
fn log_set_is_idempotent_and_queues_one_write() {
    let s = FrogStore::open(":memory:".into()).unwrap();
    let mut set = SetLog {
        id: "11111111-1111-4111-8111-111111111111".into(),
        session_exercise_id: "se-1".into(),
        set_no: 1,
        set_type: "normal".into(),
        side: None,
        weight_kg: Some(100.0),
        reps: Some(5.0),
        rir: Some(2.0),
        completed: true,
        created_at: 0,
        updated_at: 0,
    };
    let r = s.log_set(set.clone()).unwrap();
    assert_eq!(r.sets.len(), 1);
    set.reps = Some(6.0);
    let r = s.log_set(set).unwrap();
    assert_eq!(r.sets.len(), 1, "upsert on client id, no duplicate");
    assert_eq!(r.sets[0].reps, Some(6.0));
    assert_eq!(r.pending, 1, "edits collapse into one pending write");
    let p = s.pending(10).unwrap();
    assert_eq!(s.ack(p.iter().map(|x| x.seq).collect()).unwrap(), 1);
    assert!(s.pending(10).unwrap().is_empty());
}
