//! gap-plan methods: program.preview/build/swapOptions, trainer.get.routines + applyProgression, routine.parse/meter.
mod engine_support;
use engine_support::*;
use serde_json::{json, Value};

fn answers(days: Value) -> Value {
    json!({"schedule": {"kind": "weekdays", "days": days}, "goal": "muscle", "status": "intermediate", "equipment": ["barbell","ez_bar","dumbbell","machine","cable","bodyweight","plate","other"], "minutes": 60})
}

#[test]
fn builder_preview_build_and_regenerate() {
    let (store, _d) = boot_demo("plan-build", "UTC");
    let a = json!({"answers": answers(json!([1, 3, 5]))});
    let p = store.call("program.preview", &a).unwrap();
    assert_eq!(p["kind"], "template");
    assert_eq!(p["template"]["id"], "research-b", "3 fixed days recommend research-b");
    assert!(p["sessions"][0]["slots"].as_array().unwrap().len() > 3);
    assert!(!p["weekly"].as_array().unwrap().is_empty());
    let slot = p["sessions"][0]["slots"][0]["slot"].as_str().unwrap().to_string();
    let sess = p["sessions"][0]["id"].as_str().unwrap().to_string();
    let alts = store.call("program.swapOptions", &json!({"answers": answers(json!([1,3,5])), "session": sess, "slot": slot})).unwrap();
    assert!(alts.is_array());
    // legacy schedule (5 days) has no template
    assert_eq!(store.call("program.preview", &json!({"answers": answers(json!([1,2,3,4,5]))})).unwrap()["kind"], "legacy");
    let b = store.call("program.build", &a).unwrap();
    let folder = b["folderId"].as_str().unwrap().to_string();
    assert_eq!(b["routineIds"].as_array().unwrap().len(), p["sessions"].as_array().unwrap().len());
    assert_eq!(store.call("program.active", &json!({})).unwrap()["id"], b["program"]["id"]);
    let list = store.call("routine.list", &json!({})).unwrap();
    assert!(list.as_array().unwrap().iter().filter(|r| r["routine"]["folderId"] == json!(folder)).all(|r| r["setCount"].as_i64().unwrap() > 0));
    // regenerate replaces the folder's routines in place
    let pid = b["program"]["id"].as_str().unwrap();
    let r = store.call("program.build", &json!({"answers": answers(json!([1,3,5])), "templateId": "research-a", "regenerateProgramId": pid})).unwrap();
    assert_eq!(r["folderId"], json!(folder));
    let list = store.call("routine.list", &json!({})).unwrap();
    let in_folder = list.as_array().unwrap().iter().filter(|x| x["routine"]["folderId"] == json!(folder)).count();
    assert_eq!(in_folder, r["routineIds"].as_array().unwrap().len(), "old routines removed, new ones added");
}

#[test]
fn trainer_routines_apply_progression_parse_and_meter() {
    let (store, data) = boot_demo("plan-trainer", "UTC");
    let a = json!({"answers": answers(json!([1, 3, 5]))});
    let b = store.call("program.build", &a).unwrap();
    let t = store.call("trainer.get", &json!({})).unwrap();
    let rep = &t["report"];
    assert!(rep["totals"]["workouts"].is_number() && rep["consistency"].as_array().unwrap().len() == 8, "trainer.get carries the web progress report");
    assert!(rep["exerciseFlags"].as_array().unwrap().len() > 0);
    let routines = t["routines"].as_array().unwrap();
    assert_eq!(routines.len(), b["routineIds"].as_array().unwrap().len());
    let rid = routines[0]["routineId"].as_str().unwrap();
    // no history on a fresh program: nothing to advance, apply is a no-op
    assert_eq!(store.call("trainer.applyProgression", &json!({"routineId": rid})).unwrap()["changed"], 0);
    let reid = routines[0]["exercises"][0]["routineExerciseId"].as_str().unwrap();
    assert!(store.call("trainer.alternatives", &json!({"routineExerciseId": reid})).unwrap().is_array());
    // paste parser: matches a library lift, flags an unreadable line
    let name = data["exercises"].as_array().unwrap().iter().find(|e| e["exerciseType"] == "weight_reps").unwrap()["name"].as_str().unwrap().to_string();
    let p = store.call("routine.parse", &json!({"text": format!("Push day\n{name} 3x8-10\nzzz qqq 4x6\nrandom words")})).unwrap();
    assert_eq!(p["name"], "Push day");
    assert_eq!(p["lines"][0]["match"]["name"], json!(name));
    assert_eq!(p["lines"][0]["repsMax"].as_f64(), Some(10.0));
    assert!(p["lines"][1]["match"].is_null());
    assert_eq!(p["unparsed"].as_array().unwrap().len(), 1);
    // meter: sibling routines + a draft
    let folder = b["folderId"].as_str().unwrap();
    let m = store.call("routine.meter", &json!({"folderId": folder, "draft": {"name": "x", "exercises": []}})).unwrap();
    assert!(m["rows"].as_array().unwrap().len() > 3);
    assert!(m["inBand"].is_number());
}
