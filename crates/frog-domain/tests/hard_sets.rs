mod common;
use frog_domain::domain::anatomy::MuscleTarget;
use frog_domain::domain::hard_sets::*;
use serde_json::Value;
fn ser<T: serde::Serialize>(t: T) -> Value { serde_json::to_value(t).unwrap() }
fn de<T: serde::de::DeserializeOwned>(v: &Value) -> T { serde_json::from_value(v.clone()).unwrap() }
fn opts(v: &Value) -> HardSetOptions { if v.is_null() { HardSetOptions::default() } else { de(v) } }

#[test]
fn parity() {
    let fx = common::load("hard_sets");
    common::check(&fx, "isHardSet", |i| ser(is_hard_set(&de(&i[0]), opts(&i[1]))));
    common::check(&fx, "hardSetCount", |i| { let s: Vec<HardSetInput> = de(&i[0]); ser(hard_set_count(&s, opts(&i[1]))) });
    common::check(&fx, "creditsFor", |i| { let t: Option<Vec<MuscleTarget>> = de(i); ser(credits_for(t.as_deref())) });
    common::check(&fx, "fractionalHardSets", |i| { let b: Vec<HardSetBlock> = de(&i[0]); ser(fractional_hard_sets(&b, opts(&i[1]))) });
    common::check(&fx, "weeklyBand", |i| ser(weekly_band(i.as_f64().unwrap())));
    common::check(&fx, "sessionDirectCheck", |i| ser(session_direct_check(i.as_f64().unwrap())));
}
