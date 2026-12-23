//! Routine, folder and program writes. `routine.update` replaces the child graph like the web mutation (old children soft-deleted).
use super::db::{Store, Tx};
use super::dispatch::*;
use super::error::{EngineError, R};
use super::ops_library::keep_stored_ids;
use super::ops_session::row;
use super::read::{RowQuery, RowSource};
use super::rowconv::Row;
use frog_domain::snapshot::update_values::{plan_update_values, PerformedBlock, PerformedValue, RoutineExerciseRows, RoutineSetRow};
use serde_json::{json, Value};
use std::sync::Arc;

fn pick(src: &Value, keys: &[&str]) -> Row {
    keys.iter().filter_map(|k| src.get(*k).map(|v| (k.to_string(), v.clone()))).collect()
}

pub(crate) fn insert_children(tx: &Tx, routine_id: &str, exercises: &Value) -> R<()> {
    for e in exercises.as_array().cloned().unwrap_or_default() {
        let mut r = pick(&e, &["exerciseId", "orderIndex", "supersetGroup", "restSec", "note", "repClass"]);
        r.insert("routineId".into(), json!(routine_id));
        let re = tx.put("routine_exercises", r)?;
        for st in e["sets"].as_array().cloned().unwrap_or_default() {
            let mut sr = pick(&st, &["setNo", "setType", "targetWeightKg", "targetReps", "targetRepsMax", "targetDurationSec", "targetDistanceM", "targetRirMin", "targetRirMax", "laterality"]);
            sr.insert("routineExerciseId".into(), re["id"].clone());
            tx.put("routine_sets", sr)?;
        }
    }
    Ok(())
}

pub(crate) fn delete_children(tx: &Tx, routine_id: &str) -> R<()> {
    for re in tx.find(&RowQuery::table("routine_exercises").eq("routineId", routine_id))? {
        let rid = re["id"].as_str().unwrap_or_default();
        for s in tx.find(&RowQuery::table("routine_sets").eq("routineExerciseId", rid))? {
            tx.soft_delete("routine_sets", s["id"].as_str().unwrap_or_default())?;
        }
        tx.soft_delete("routine_exercises", rid)?;
    }
    Ok(())
}

pub(crate) fn next_position(tx: &Tx, table: &str) -> R<usize> {
    tx.count(&RowQuery::table(table).eq("ownerId", tx.user()?))
}

/// `routines:updateValues` against the local graph (rep-range sets skipped). `working_only`: the performed numbers count working
/// sets from 0, so planned warm-ups and the routine's own numbering (from 0 or from 1) are left out of the match.
pub fn update_values(tx: &Tx, routine_id: &str, performed: &[PerformedBlock], working_only: bool) -> R<usize> {
    let mut exs = vec![];
    for re in tx.find(&RowQuery::table("routine_exercises").eq("routineId", routine_id))? {
        let mut sets: Vec<RoutineSetRow> = tx
            .find(&RowQuery::table("routine_sets").eq("routineExerciseId", re["id"].as_str().unwrap_or_default()).asc("setNo"))?
            .iter()
            .filter(|s| !working_only || s["setType"].as_str() != Some("warmup"))
            .map(|s| RoutineSetRow { id: s["id"].as_str().unwrap_or_default().into(), set_no: s["setNo"].as_f64().unwrap_or(0.0), target_reps_max: s["targetRepsMax"].as_f64() })
            .collect();
        sets.sort_by(|a, b| a.set_no.partial_cmp(&b.set_no).unwrap_or(std::cmp::Ordering::Equal));
        if working_only {
            sets.iter_mut().enumerate().for_each(|(i, x)| x.set_no = i as f64);
        }
        exs.push(RoutineExerciseRows { id: re["id"].as_str().unwrap_or_default().into(), sets });
    }
    let patches = plan_update_values(&exs, performed);
    let mut changed = 0;
    for p in &patches {
        // routineUpdated must mean "a target actually changed": skip patches that rewrite identical values.
        if let Some(cur) = tx.get("routine_sets", &p.id)? {
            let same = |k: &str, v: Option<f64>| cur.get(k).and_then(Value::as_f64) == v;
            if same("targetWeightKg", p.target_weight_kg) && same("targetReps", p.target_reps) && same("targetDurationSec", p.target_duration_sec) && same("targetDistanceM", p.target_distance_m) {
                continue;
            }
        }
        changed += 1;
        tx.patch("routine_sets", &p.id, row(&[("targetWeightKg", json!(p.target_weight_kg)), ("targetReps", json!(p.target_reps)), ("targetDurationSec", json!(p.target_duration_sec)), ("targetDistanceM", json!(p.target_distance_m))]))?;
    }
    Ok(changed)
}

/// Performed working sets of a finished session per routineExerciseId, numbered from 0. Warm-ups never count: a routine's plan
/// is its working sets. After a swap and back, the lift goes on after every set done in that slot.
pub fn update_values_from_session(tx: &Tx, routine_id: &str, session_id: &str) -> R<usize> {
    let mut blocks = vec![];
    let lift = super::ops_library::lift_of(tx)?;
    let planned: std::collections::HashMap<String, String> = tx
        .find(&RowQuery::table("routine_exercises").eq("routineId", routine_id))?
        .iter()
        .filter_map(|r| Some((r["id"].as_str()?.to_string(), lift(r["exerciseId"].as_str()?))))
        .collect();
    let mut done: std::collections::HashMap<String, usize> = Default::default();
    for b in tx.find(&RowQuery::table("session_exercises").eq("sessionId", session_id).asc("orderIndex"))? {
        let Some(reid) = b["routineExerciseId"].as_str() else { continue };
        let mut sets = tx.find(&RowQuery::table("set_logs").eq("sessionExerciseId", b["id"].as_str().unwrap_or_default()).asc("setNo"))?;
        sets.retain(|x| x["setType"].as_str() != Some("warmup"));
        let numbers: std::collections::HashSet<i64> = sets.iter().map(|x| x["setNo"].as_f64().unwrap_or(0.0) as i64).collect();
        let before = *done.entry(reid.to_string()).and_modify(|n| *n += numbers.len()).or_insert(numbers.len()) - numbers.len();
        // swapped today: this lift's weight is not the routine lift's
        if planned.get(reid).is_some_and(|x| *x != lift(b["exerciseId"].as_str().unwrap_or_default())) {
            continue;
        }
        sets.sort_by(|x, y| x["setNo"].as_f64().partial_cmp(&y["setNo"].as_f64()).unwrap_or(std::cmp::Ordering::Equal).then((x["side"].as_str() == Some("right")).cmp(&(y["side"].as_str() == Some("right")))));
        let mut vals: Vec<PerformedValue> = vec![];
        let mut last: Option<f64> = None;
        for s in &sets {
            let no = s["setNo"].as_f64().unwrap_or(0.0);
            if last == Some(no) {
                continue; // one entry per setNo group (first side)
            }
            last = Some(no);
            vals.push(PerformedValue { set_no: (before + vals.len()) as f64, weight_kg: s["weightKg"].as_f64(), reps: s["reps"].as_f64(), duration_sec: s["durationSec"].as_f64(), distance_m: s["distanceM"].as_f64() });
        }
        blocks.push(PerformedBlock { routine_exercise_id: reid.into(), sets: vals });
    }
    update_values(tx, routine_id, &blocks, true)
}

pub fn register(st: &Store) {
    macro_rules! w {
        ($n:expr, $f:expr) => {{
            let h: super::db::Handler = Arc::new($f);
            st.register($n, h);
        }};
    }
    w!("routine.createFolder", |st, a| {
        st.write("local", |tx| {
            let pos = next_position(tx, "routine_folders")?;
            Ok(Value::Object(tx.put("routine_folders", row(&[("name", json!(s(a, "name")?)), ("position", json!(pos))]))?))
        })
    });
    w!("routine.renameFolder", |st, a| st.write("local", |tx| tx.patch("routine_folders", s(a, "id")?, row(&[("name", json!(s(a, "name")?))])).map(|_| Value::Null)));
    w!("routine.reorderFolders", |st, a| {
        st.write("local", |tx| {
            for (i, id) in ids(a, "ids")?.iter().enumerate() {
                tx.patch("routine_folders", id, row(&[("position", json!(i))]))?;
            }
            Ok(Value::Null)
        })
    });
    w!("routine.deleteFolder", |st, a| {
        st.write("local", |tx| {
            let id = s(a, "id")?;
            for r in tx.find(&RowQuery::table("routines").eq("folderId", id))? {
                tx.patch("routines", r["id"].as_str().unwrap_or_default(), row(&[("folderId", Value::Null)]))?;
            }
            tx.soft_delete("routine_folders", id)?;
            Ok(Value::Null)
        })
    });
    w!("routine.create", |st, a| {
        st.write("local", |tx| {
            let input = a.get("input").ok_or_else(|| EngineError::invalid("input is required"))?;
            let mut r = pick(input, &["id", "name", "folderId", "description"]);
            r.insert("position".into(), json!(next_position(tx, "routines")?));
            let routine = tx.put("routines", r)?;
            insert_children(tx, routine["id"].as_str().unwrap_or_default(), &input["exercises"])?;
            Ok(Value::Object(routine))
        })
    });
    w!("routine.update", |st, a| {
        st.write("local", |tx| {
            let id = s(a, "routineId")?;
            let input = a.get("input").ok_or_else(|| EngineError::invalid("input is required"))?;
            let mut p = pick(input, &["name", "folderId", "description"]);
            p.entry("folderId").or_insert(Value::Null);
            p.entry("description").or_insert(Value::Null);
            tx.patch("routines", id, p)?;
            let str_of = |v: &Value| v.as_str().unwrap_or_default().to_string();
            let stored: Vec<String> = tx.find(&RowQuery::table("routine_exercises").eq("routineId", id).asc("orderIndex"))?.iter().map(|r| str_of(&r["exerciseId"])).collect();
            let mut exercises = input["exercises"].clone();
            let list = exercises.as_array_mut().map(|l| l.as_mut_slice()).unwrap_or_default();
            list.sort_by(|a, b| a["orderIndex"].as_f64().partial_cmp(&b["orderIndex"].as_f64()).unwrap_or(std::cmp::Ordering::Equal));
            let mut wanted: Vec<String> = list.iter().map(|e| str_of(&e["exerciseId"])).collect();
            keep_stored_ids(tx, &stored, &mut wanted)?;
            for (e, w) in list.iter_mut().zip(wanted) {
                e["exerciseId"] = json!(w);
            }
            delete_children(tx, id)?;
            insert_children(tx, id, &exercises)?;
            Ok(Value::Null)
        })
    });
    w!("routine.move", |st, a| st.write("local", |tx| tx.patch("routines", s(a, "routineId")?, row(&[("folderId", a.get("folderId").cloned().unwrap_or(Value::Null))])).map(|_| Value::Null)));
    w!("routine.reorder", |st, a| {
        st.write("local", |tx| {
            for (i, id) in ids(a, "ids")?.iter().enumerate() {
                tx.patch("routines", id, row(&[("position", json!(i))]))?;
            }
            Ok(Value::Null)
        })
    });
    w!("routine.duplicate", |st, a| {
        st.write("local", |tx| {
            let id = s(a, "routineId")?;
            let src = tx.get_live("routines", id)?.ok_or_else(|| EngineError::not_found("routines", id))?;
            let name = so(a, "name").map(String::from).unwrap_or_else(|| format!("{} (copy)", src["name"].as_str().unwrap_or("")));
            let mut r = row(&[("name", json!(name)), ("folderId", src["folderId"].clone()), ("description", src["description"].clone()), ("position", json!(next_position(tx, "routines")?))]);
            if let Some(i) = so(a, "newId") {
                r.insert("id".into(), json!(i));
            }
            let dup = tx.put("routines", r)?;
            for re in tx.find(&RowQuery::table("routine_exercises").eq("routineId", id).asc("orderIndex"))? {
                let mut rr = pick(&Value::Object(re.clone()), &["exerciseId", "orderIndex", "supersetGroup", "restSec", "note", "repClass"]);
                rr.insert("routineId".into(), dup["id"].clone());
                let nre = tx.put("routine_exercises", rr)?;
                for s in tx.find(&RowQuery::table("routine_sets").eq("routineExerciseId", re["id"].as_str().unwrap_or_default()).asc("setNo"))? {
                    let mut sr = pick(&Value::Object(s), &["setNo", "setType", "targetWeightKg", "targetReps", "targetRepsMax", "targetDurationSec", "targetDistanceM", "targetRirMin", "targetRirMax", "laterality"]);
                    sr.insert("routineExerciseId".into(), nre["id"].clone());
                    tx.put("routine_sets", sr)?;
                }
            }
            Ok(Value::Object(dup))
        })
    });
    w!("routine.delete", |st, a| {
        st.write("local", |tx| {
            let id = s(a, "routineId")?;
            delete_children(tx, id)?;
            tx.soft_delete("routines", id)?;
            Ok(Value::Null)
        })
    });
    w!("routine.updateValues", |st, a| {
        st.write("local", |tx| {
            let performed: Vec<PerformedBlock> = a.get("performed").cloned().map(serde_json::from_value).transpose()?.unwrap_or_default();
            update_values(tx, s(a, "routineId")?, &performed, false)?;
            Ok(Value::Null)
        })
    });
    w!("program.create", |st, a| {
        st.write("local", |tx| {
            // single active rule: deactivate every currently-active program first (convex createProgram)
            for p in tx.find(&RowQuery::table("programs").eq("ownerId", tx.user()?).eq("active", true).with_deleted())? {
                tx.patch("programs", p["id"].as_str().unwrap_or_default(), row(&[("active", json!(false))]))?;
            }
            let mut r = pick(a, &["source", "folderId", "config", "libraryKey"]);
            r.insert("active".into(), json!(true));
            Ok(Value::Object(tx.put("programs", r)?))
        })
    });
    w!("program.setActive", |st, a| {
        st.write("local", |tx| {
            let id = s(a, "programId")?;
            let active = bool_(a, "active")?;
            if active {
                for p in tx.find(&RowQuery::table("programs").eq("ownerId", tx.user()?).eq("active", true))? {
                    if p["id"].as_str() != Some(id) {
                        tx.patch("programs", p["id"].as_str().unwrap_or_default(), row(&[("active", json!(false))]))?;
                    }
                }
            }
            tx.patch("programs", id, row(&[("active", json!(active))]))?;
            Ok(Value::Null)
        })
    });
    w!("program.updateConfig", |st, a| st.write("local", |tx| tx.patch("programs", s(a, "programId")?, row(&[("config", a.get("config").cloned().unwrap_or(Value::Null))])).map(|_| Value::Null)));
    w!("program.delete", |st, a| {
        st.write("local", |tx| {
            let id = s(a, "programId")?;
            tx.patch("programs", id, row(&[("active", json!(false))]))?;
            tx.soft_delete("programs", id)?;
            Ok(Value::Null)
        })
    });
}
