mod common;
use serde_json::Value;
fn ser<T: serde::Serialize>(t: T) -> Value { serde_json::to_value(t).unwrap() }
fn n(v: &Value) -> f64 { v.as_f64().unwrap_or(f64::NAN) }
fn on(v: &Value) -> Option<f64> { v.as_f64() }
fn de<T: serde::de::DeserializeOwned>(v: &Value) -> T { serde_json::from_value(v.clone()).unwrap() }
fn os(v: &Value) -> Option<&str> { v.as_str() }

use frog_domain::domain::units::*;
fn wu(v: &Value) -> WeightUnit { de(v) }
#[test]
fn parity() {
    let fx = common::load("units");
    common::check(&fx, "lbToKg", |i| ser(lb_to_kg(n(i))));
    common::check(&fx, "kgToLb", |i| ser(kg_to_lb(n(i))));
    common::check(&fx, "toDisplayWeight", |i| ser(to_display_weight(n(&i[0]), wu(&i[1]))));
    common::check(&fx, "unitLabel", |i| ser(unit_label(wu(i))));
    common::check(&fx, "formatWeight", |i| ser(format_weight(n(&i[0]), wu(&i[1]))));
    common::check(&fx, "formatVolumeNumber", |i| ser(format_volume_number(n(&i[0]), wu(&i[1]))));
    common::check(&fx, "formatVolume", |i| ser(format_volume(n(&i[0]), wu(&i[1]))));
    common::check(&fx, "miToM", |i| ser(mi_to_m(n(i))));
    common::check(&fx, "kmToM", |i| ser(km_to_m(n(i))));
    common::check(&fx, "inToCm", |i| ser(in_to_cm(n(i))));
    common::check(&fx, "toDisplayDistance", |i| ser(to_display_distance(n(&i[0]), de(&i[1]))));
    common::check(&fx, "formatDistance", |i| ser(format_distance(n(&i[0]), de(&i[1]))));
    common::check(&fx, "toDisplayLength", |i| ser(to_display_length(n(&i[0]), de(&i[1]))));
    common::check(&fx, "formatLength", |i| ser(format_length(n(&i[0]), de(&i[1]))));
}
