mod common;
use frog_domain::export::*;
use serde_json::{json, Value};

#[test]
fn parity() {
    let fx = common::load("export");
    common::check(&fx, "setsCsv", |a| json!(sets_csv(a)));
    common::check(&fx, "measurementsCsv", |a| json!(measurements_csv(a.as_array().unwrap())));
    common::check(&fx, "exportJson", |a| {
        let tabs = a[0].as_object().unwrap();
        json!(export_json(&build_export_bundle(tabs, a[1].as_f64().unwrap() as i64)))
    });
}

#[test]
fn file_names_and_iso() {
    assert_eq!(iso_string(1_783_944_000_123).as_deref(), Some("2026-07-13T12:00:00.123Z"));
    assert_eq!(export_file_name("Frog", "csv", 1_783_944_000_000), "frog-sets-2026-07-13.csv");
    let _: Value = json!(null);
}
