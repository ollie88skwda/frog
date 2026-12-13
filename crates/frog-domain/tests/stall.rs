mod common;
use frog_domain::domain::stall::*;
use serde_json::Value;
fn ser<T: serde::Serialize>(t: T) -> Value { serde_json::to_value(t).unwrap() }
fn ses(v: &Value) -> Vec<ComparableSession> { serde_json::from_value(v.clone()).unwrap() }

#[test]
fn parity() {
    let fx = common::load("stall");
    common::check(&fx, "median", |i| {
        let xs: Vec<f64> = serde_json::from_value(i.clone()).unwrap();
        ser(median(&xs))
    });
    common::check(&fx, "effortCheck", |i| {
        let s: Vec<EffortSet> = serde_json::from_value(i[0].clone()).unwrap();
        let p: Option<PlannedRir> = serde_json::from_value(i[1].clone()).unwrap();
        ser(effort_check(&s, p.as_ref()))
    });
    common::check(&fx, "windowAfterBreak", |i| ser(window_after_break(&ses(i))));
    common::check(&fx, "comparableSessions", |i| ser(comparable_sessions(&ses(i))));
    common::check(&fx, "medianPrev", |i| {
        let idx = i[1].as_f64().unwrap() as usize;
        let n = i[2].as_f64().unwrap() as usize;
        ser(median_prev(&ses(&i[0]), idx, n))
    });
    common::check(&fx, "singleSessionDrop", |i| ser(single_session_drop(&ses(i))));
    common::check(&fx, "stallStatus", |i| ser(stall_status(&ses(i))));
    common::check(&fx, "liftStatus", |i| ser(lift_status(&ses(i))));
}
