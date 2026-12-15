//! Behavior: set.log then today.get reflects it (and the result carries real PR hits); finishing a routine session
//! returns the summary with PRs and a correct routineUpdated.
mod engine_support;
use engine_support::*;
use serde_json::{json, Value};

fn id(n: u32) -> String {
    format!("11111111-1111-4111-8111-{n:012}")
}

#[test]
fn set_log_reflects_in_today_and_pr_hits() {
    let (store, data) = boot_demo("setlog", "UTC");
    // demo has one open session; close it so a new one can start
    let open = data["sessions"].as_array().unwrap().iter().find(|s| s["endedAt"].is_null()).unwrap()["id"].as_str().unwrap().to_string();
    store.call("session.end", &json!({"sessionId": open})).unwrap();
    let before = store.call("today.get", &json!({})).unwrap();
    assert!(before["activeSession"].is_null());
    let count0 = before["sessionCount"].as_i64().unwrap();

    // an exercise with history (so a PR baseline exists)
    let eid = data["sessionExercises"][0]["exerciseId"].as_str().unwrap();
    let sid = store.call("session.start", &json!({"title": "PR test"})).unwrap()["id"].as_str().unwrap().to_string();
    let seid = store.call("session.addExercise", &json!({"sessionId": sid, "exerciseId": eid})).unwrap();
    let r = store.call("set.log", &json!({"id": id(1), "sessionExerciseId": seid, "setNo": 0, "set": {"weightKg": 400, "reps": 5}})).unwrap();
    assert_eq!(r["set"]["weightKg"], 400);
    assert_eq!(r["block"]["sets"].as_array().unwrap().len(), 1, "refreshed block carries the new set");
    let kinds: Vec<&str> = r["pr"].as_array().unwrap().iter().map(|p| p["kind"].as_str().unwrap()).collect();
    assert!(kinds.contains(&"weight") && kinds.contains(&"e1rm"), "400kg x5 beats the demo history: {kinds:?}");
    assert!(r["pr"][0]["previous"].is_number());
    assert_eq!(r["next"]["kind"], "done", "unplanned single block, one set logged: nothing left to do");

    let t = store.call("today.get", &json!({})).unwrap();
    assert_eq!(t["activeSession"]["id"], sid.as_str());
    assert_eq!(t["activeSession"]["setCount"], 1, "today.get reflects the logged set at once");
    assert_eq!(t["sessionCount"].as_i64().unwrap(), count0 + 1);
    // a second, lighter set is not a weight/e1RM PR (it may raise session volume)
    let r2 = store.call("set.log", &json!({"id": id(2), "sessionExerciseId": seid, "setNo": 1, "set": {"weightKg": 100, "reps": 3}})).unwrap();
    let k2: Vec<&str> = r2["pr"].as_array().unwrap().iter().map(|p| p["kind"].as_str().unwrap()).collect();
    assert!(!k2.contains(&"weight") && !k2.contains(&"e1rm"), "a 100kg set is no weight/e1RM PR: {k2:?}");
    assert_eq!(store.call("session.get", &json!({"sessionId": sid})).unwrap()["blocks"][0]["sets"].as_array().unwrap().len(), 2);
}

#[test]
fn finish_session_returns_summary_with_prs_and_routine_updated() {
    let (store, data) = boot_demo("finish", "UTC");
    let open = data["sessions"].as_array().unwrap().iter().find(|s| s["endedAt"].is_null()).unwrap()["id"].as_str().unwrap().to_string();
    store.call("session.end", &json!({"sessionId": open})).unwrap();
    let rid = data["routines"][0]["id"].as_str().unwrap();
    let s = store.call("session.startFromRoutine", &json!({"routineId": rid})).unwrap();
    let sid = s["id"].as_str().unwrap();
    let view = store.call("session.get", &json!({"sessionId": sid})).unwrap();
    let b0 = &view["blocks"][0];
    let seid = b0["id"].as_str().unwrap();
    let r = store.call("set.log", &json!({"id": id(10), "sessionExerciseId": seid, "setNo": 0, "set": {"weightKg": 400, "reps": 5}})).unwrap();
    assert!(!r["pr"].as_array().unwrap().is_empty());
    let fin = store.call("session.finish", &json!({"sessionId": sid, "input": {"title": "Done"}})).unwrap();
    assert_eq!(fin["sessionId"], sid);
    assert_eq!(fin["setCount"], 1);
    assert_eq!(fin["volumeKg"], 2000.0);
    let prs = fin["prs"].as_array().unwrap();
    assert!(!prs.is_empty() && prs[0]["exerciseName"].is_string(), "summary carries named PR hits: {prs:?}");
    assert!(fin["vsPlan"].is_array(), "routine session has a vs-plan");
    assert_eq!(fin["routineUpdated"], true, "400kg x5 changed set 0's target in the routine");
    // routine really changed: first set target now 400 x 5
    let det = store.call("routine.detail", &json!({"routineId": rid})).unwrap();
    let first_re = b0["routineExerciseId"].as_str().unwrap();
    let re = det["exercises"].as_array().unwrap().iter().find(|e| e["id"] == first_re).unwrap();
    assert_eq!(re["sets"][0]["targetWeightKg"].as_f64(), Some(400.0));
    // finishing again with identical values changes nothing: routineUpdated false
    let s2 = store.call("session.startFromRoutine", &json!({"routineId": rid})).unwrap();
    let v2 = store.call("session.get", &json!({"sessionId": s2["id"]})).unwrap();
    let b2 = v2["blocks"][0]["id"].as_str().unwrap();
    store.call("set.log", &json!({"id": id(11), "sessionExerciseId": b2, "setNo": 0, "set": {"weightKg": 400, "reps": 5}})).unwrap();
    let fin2 = store.call("session.finish", &json!({"sessionId": s2["id"]})).unwrap();
    assert_eq!(fin2["routineUpdated"], Value::Bool(false), "identical values: nothing to update");
    // summary also readable later
    assert_eq!(store.call("session.summary", &json!({"sessionId": sid})).unwrap()["setCount"], 1);
}
