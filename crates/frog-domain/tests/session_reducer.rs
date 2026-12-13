mod common;
use frog_domain::domain::session_reducer::*;
use serde_json::Value;
fn ser<T: serde::Serialize>(t: T) -> Value { serde_json::to_value(t).unwrap() }
fn de<T: serde::de::DeserializeOwned>(v: &Value) -> T { serde_json::from_value(v.clone()).unwrap() }

#[test]
fn parity() {
    let fx = common::load("session_reducer");
    common::check(&fx, "reducer", |i| {
        let st: DraftState = de(&i[0]);
        let a: Action = de(&i[1]);
        ser(reducer(&st, &a))
    });
    common::check(&fx, "ghostFor", |i| {
        let p: Vec<DraftSet> = de(&i[0]);
        ser(ghost_for(&p, i[1].as_u64().unwrap_or(0) as usize))
    });
}
