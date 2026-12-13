mod common;
use frog_domain::generator::generate::*;
use frog_domain::generator::overload::*;
use frog_domain::generator::parse_routine::parse_routine_text;
use frog_domain::generator::routine_view::*;
use frog_domain::generator::swap::*;
use frog_domain::generator::types::*;
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};

fn de<T: serde::de::DeserializeOwned>(v: &Value) -> T { serde_json::from_value(v.clone()).unwrap() }
fn ser<T: serde::Serialize>(t: T) -> Value { serde_json::to_value(t).unwrap() }

#[test]
fn parity() {
    let fx = common::load("generator");
    common::check(&fx, "generateProgram", |a| {
        let cfg: GeneratorConfig = de(&a[0]);
        let lib: Vec<SelectableExercise> = de(&a[1]);
        let w: GenerateOptionsWire = de(&a[2]);
        ser(generate_program(&cfg, &lib, &w.into()))
    });
    common::check(&fx, "overloadStepKg", |a| json!(overload_step_kg(a.as_str())));
    common::check(&fx, "nextPrescription", |a| ser(next_prescription(&de::<Vec<OverloadTarget>>(&a[0]), &de::<Vec<PerformedSet>>(&a[1]), a[2].as_str())));
    common::check(&fx, "parseRoutineText", |a| ser(parse_routine_text(a.as_str().unwrap())));
    common::check(&fx, "rankSwaps", |a| {
        let cur: SwapCandidate = de(&a[0]);
        let lib: Vec<SwapCandidate> = de(&a[1]);
        let regions: HashMap<String, Option<String>> = de(&a[2]["regions"]);
        let f = |id: &str| regions.get(id).cloned().flatten();
        let ctx = SwapContext {
            region_of: Some(&f),
            current_region: a[2]["currentRegion"].as_str().map(String::from),
            exclude_ids: Some(de::<Vec<String>>(&a[2]["excludeIds"]).into_iter().collect::<HashSet<_>>()),
            limit: a[2]["limit"].as_u64().map(|n| n as usize),
        };
        ser(rank_swaps(&cur, &lib, &ctx))
    });
    common::check(&fx, "viewFromRoutines", |a| {
        let lookup: HashMap<String, ViewExercise> = de(&a[1]);
        ser(view_from_routines(&de::<Vec<RoutineViewInput>>(&a[0]), &lookup, &de::<RoutineViewOpts>(&a[2])))
    });
}
