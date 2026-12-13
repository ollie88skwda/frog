mod common;
use frog_domain::domain::e1rm::*;
use frog_domain::domain::rir::*;
use serde_json::{json, Value};
fn ser<T: serde::Serialize>(t: T) -> Value { serde_json::to_value(t).unwrap() }
fn n(v: &Value) -> f64 { v.as_f64().unwrap_or(f64::NAN) }
fn on(v: &Value) -> Option<f64> { v.as_f64() }

#[test]
fn parity() {
    let fx = common::load("e1rm");
    common::check(&fx, "brzycki", |i| ser(brzycki(n(&i[0]), n(&i[1]))));
    common::check(&fx, "e1rmSet", |i| {
        let e: Option<Effort> = serde_json::from_value(i[2].clone()).unwrap();
        ser(e1rm_set(on(&i[0]), on(&i[1]), e.as_ref()))
    });
    common::check(&fx, "e1rmOfSet", |i| {
        let e: RirInput = serde_json::from_value(i.clone()).unwrap();
        ser(e1rm_of_set(on(&i["weightKg"]), on(&i["reps"]), &e))
    });
    common::check(&fx, "epley", |i| ser(epley(n(&i[0]), n(&i[1]))));
    common::check(&fx, "rirFromRpe", |i| ser(rir_from_rpe(n(i))));
    common::check(&fx, "rirMidpoint", |i| {
        let e: Option<RirInput> = serde_json::from_value(i.clone()).unwrap();
        ser(rir_midpoint(e.as_ref()))
    });
    common::check(&fx, "roundE1rmDisplay", |i| ser(round_e1rm_display(n(i))));
    common::check(&fx, "sessionE1rm", |i| {
        let s: Vec<SetE1rm> = serde_json::from_value(i.clone()).unwrap();
        ser(session_e1rm(&s))
    });
    common::check(&fx, "rirRange", |i| ser(rir_range(on(&i["rir"]), on(&i["rirMin"]), on(&i["rirMax"]))));
    let _ = json!(null);
}
