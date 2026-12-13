//! Store behavior (domain parity lives in crates/frog-domain/tests).
use frog_core::*;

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

#[test]
fn domain_bridge_matches_brzycki() {
    let v = e1rm_value(100.0, 8.0, Some(2.0)).unwrap();
    assert!((v - 133.333).abs() < 1e-3);
    assert!(e1rm_value(100.0, 9.0, Some(2.0)).is_none());
    assert!((lb_to_kg(225.0) - 102.058).abs() < 1e-3);
}
