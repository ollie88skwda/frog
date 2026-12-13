mod common;
use frog_domain::domain::volume::*;
use serde_json::Value;
fn ser<T: serde::Serialize>(t: T) -> Value { serde_json::to_value(t).unwrap() }
fn de<T: serde::de::DeserializeOwned>(v: &Value) -> T { serde_json::from_value(v.clone()).unwrap() }
fn opts(v: &Value, d: VolumeOptions) -> VolumeOptions { if v.is_null() { d } else { de(v) } }

#[test]
fn parity() {
    let fx = common::load("volume");
    common::check(&fx, "setVolumeKg", |i| ser(set_volume_kg(de(&i[0]), &de(&i[1]), i[2].as_f64())));
    common::check(&fx, "sessionVolumeKg", |i| {
        let b: Vec<VolumeBlock> = de(&i[0]);
        ser(session_volume_kg(&b, i[1].as_f64(), opts(&i[2], VolumeOptions::SESSION_VOLUME_DEFAULT)))
    });
    common::check(&fx, "countSets", |i| {
        let s: Vec<CountableSet> = de(&i[0]);
        ser(count_sets(&s, opts(&i[1], VolumeOptions::COUNT_DEFAULT)))
    });
    common::check(&fx, "sessionSetCount", |i| {
        let blocks: Vec<Value> = de(&i[0]);
        let b: Vec<Vec<CountableSet>> = blocks.iter().map(|b| de(&b["sets"])).collect();
        ser(session_set_count(&b, opts(&i[1], VolumeOptions::COUNT_DEFAULT)))
    });
    common::check(&fx, "groupSetsBySetNo", |i| {
        let s: Vec<CountableSet> = de(i);
        ser(group_countable_sets(&s))
    });
}
