//! Session, block and set writes (API.md §7 rows startSession..deleteSession). One transaction each.
use super::db::{Store, Tx};
use super::dispatch::*;
use super::error::{EngineError, R};
use super::read::{RowQuery, RowSource};
use super::rowconv::Row;
use frog_domain::snapshot::build::{build_snapshot, SnapshotSetInput};
use serde_json::{json, Map, Value};
use std::sync::Arc;

pub fn row(pairs: &[(&str, Value)]) -> Row {
    pairs.iter().map(|(k, v)| (k.to_string(), v.clone())).collect()
}

fn pick(src: &Value, keys: &[&str]) -> Row {
    keys.iter().filter_map(|k| src.get(*k).map(|v| (k.to_string(), v.clone()))).collect()
}

pub(crate) fn delete_blocks(tx: &Tx, block_ids: &[String]) -> R<()> {
    for b in block_ids {
        for s in tx.find(&RowQuery::table("set_logs").eq("sessionExerciseId", b.as_str()))? {
            tx.soft_delete("set_logs", s["id"].as_str().unwrap_or_default())?;
        }
        tx.soft_delete("session_exercises", b)?;
    }
    Ok(())
}

pub(crate) fn delete_session(tx: &Tx, id: &str) -> R<()> {
    let blocks: Vec<String> = tx.find(&RowQuery::table("session_exercises").eq("sessionId", id))?.iter().filter_map(|r| r["id"].as_str().map(String::from)).collect();
    delete_blocks(tx, &blocks)?;
    for m in tx.find(&RowQuery::table("session_media").eq("sessionId", id))? {
        tx.soft_delete("session_media", m["id"].as_str().unwrap_or_default())?;
    }
    tx.soft_delete("sessions", id)
}

const SESSION_PATCH: &[&str] = &["title", "notes", "startedAt", "endedAt", "pausedMs", "conditionValues"];
const SET_FIELDS: &[&str] = &["weightKg", "reps", "durationSec", "distanceM", "rir", "rirMin", "rirMax", "rpe", "note", "restSec", "metricValues", "setType", "side", "plannedRirMin", "plannedRirMax"];

/// Device and server clocks differ a little; anything further ahead than this is the future.
const CLOCK_SLACK_MS: f64 = 60_000.0;

/// The open workout a screen should offer to continue (same pick as `session.active`), ignoring `except`.
/// Sync can leave more than one open; none is ever closed or deleted here.
fn open_session(tx: &Tx, except: &str) -> R<Option<String>> {
    let open = tx.find(&RowQuery::table("sessions").eq("ownerId", tx.user()?).eq("endedAt", Value::Null))?;
    let key = |r: &Row| (r["startedAt"].as_f64().unwrap_or(0.0) as i64, r["createdAt"].as_f64().unwrap_or(0.0) as i64, r["id"].as_str().unwrap_or_default().to_string());
    Ok(open.iter().filter(|r| r["id"].as_str() != Some(except)).map(key).max().map(|k| k.2))
}

fn refuse_if_open(tx: &Tx, except: &str) -> R<()> {
    match open_session(tx, except)? {
        None => Ok(()),
        Some(id) => Err(EngineError::new("SESSION_OPEN", "Another workout is still open.").with_detail(json!({"openSessionId": id}))),
    }
}

fn check_start(now: i64, start: f64) -> R<()> {
    if start > now as f64 + CLOCK_SLACK_MS {
        return Err(EngineError::invalid("The start can't be in the future.").with_detail(json!({"arg": "startedAt"})));
    }
    Ok(())
}

fn check_end(now: i64, start: f64, end: f64) -> R<()> {
    let why = if end < start { "The end can't be before the start." } else if end > now as f64 + CLOCK_SLACK_MS { "The end can't be in the future." } else { return Ok(()) };
    Err(EngineError::invalid(why).with_detail(json!({"arg": "endedAt"})))
}

/// The end a finish writes: the given one, else the one already saved (a retry), else now. A workout entered for
/// an earlier day has no honest "now", so it must be given one.
fn end_of(tx: &Tx, session: &Row, given: Option<f64>) -> R<f64> {
    let start = session["startedAt"].as_f64().unwrap_or(0.0);
    if let Some(end) = given {
        check_end(tx.now, start, end)?;
        return Ok(end);
    }
    if let Some(end) = session["endedAt"].as_f64() {
        return Ok(end);
    }
    let zone = super::db::meta_get(tx.conn(), "timeZone")?.and_then(|z| frog_domain::tz::Tz::iana(&z).ok()).unwrap_or_else(frog_domain::tz::Tz::utc);
    let created = session["createdAt"].as_f64().unwrap_or(start);
    if crate::views::session::finish_needs_ended_at(start as i64, created as i64, &zone) {
        return Err(EngineError::new("END_REQUIRED", "This workout was logged for an earlier day, so it needs an end time.").with_detail(json!({"arg": "endedAt", "startedAt": start})));
    }
    Ok((tx.now as f64).max(start))
}

/// `session.update`: a finished workout whose start moves keeps its duration, unless an end is given too.
fn update_session(tx: &Tx, id: &str, mut patch: Row) -> R<()> {
    let cur = if patch.contains_key("startedAt") || patch.contains_key("endedAt") { tx.get_live("sessions", id)? } else { None };
    if let Some(cur) = cur {
        let old_start = cur["startedAt"].as_f64().unwrap_or(0.0);
        let new_start = patch.get("startedAt").and_then(Value::as_f64);
        if let Some(t) = new_start {
            check_start(tx.now, t)?;
        }
        if let (Some(t), Some(end), false) = (new_start, cur["endedAt"].as_f64(), patch.contains_key("endedAt")) {
            // a stored end before its start (an old bug) moves as zero length rather than blocking the edit
            patch.insert("endedAt".into(), json!(t + (end - old_start).max(0.0)));
        }
        match patch.get("endedAt") {
            Some(Value::Null) if !cur["endedAt"].is_null() => refuse_if_open(tx, id)?, // reopening it
            Some(end) => {
                if let Some(end) = end.as_f64() {
                    check_end(tx.now, new_start.unwrap_or(old_start), end)?;
                }
            }
            None => {}
        }
    }
    tx.patch("sessions", id, patch)?;
    Ok(())
}

pub(crate) fn start_session(tx: &Tx, a: &Value, from: Option<&str>) -> R<Row> {
    let id = so(a, "id").map(String::from).map(Ok).unwrap_or_else(|| tx.new_id())?;
    if let Some(ex) = tx.get("sessions", &id)? {
        return Ok(ex); // idempotent replay
    }
    refuse_if_open(tx, &id)?;
    let now = tx.now;
    check_start(now, num_o(a, "startedAt").unwrap_or(now as f64))?;
    let mut r = row(&[("id", json!(id)), ("startedAt", json!(num_o(a, "startedAt").unwrap_or(now as f64))), ("title", a.get("title").cloned().unwrap_or(Value::Null))]);
    if let Some(cv) = a.get("conditionValues") {
        r.insert("conditionValues".into(), cv.clone());
    }
    if let Some(rid) = from {
        r.insert("routineId".into(), json!(rid));
    }
    tx.put("sessions", r)
}

pub fn register(st: &Store) {
    macro_rules! w {
        ($n:expr, $f:expr) => {{
            let h: super::db::Handler = Arc::new($f);
            st.register($n, h);
        }};
    }
    w!("session.start", |st, a| st.write("local", |tx| Ok(Value::Object(start_session(tx, a, None)?))));
    w!("session.startFromRoutine", |st, a| {
        st.write("local", |tx| {
            let rid = s(a, "routineId")?;
            let routine = tx.get_live("routines", rid)?.ok_or_else(|| EngineError::not_found("routines", rid))?;
            let sid = so(a, "id").map(String::from).map(Ok).unwrap_or_else(|| tx.new_id())?;
            if tx.get("sessions", &sid)?.is_some() {
                return Ok(Value::Object(tx.get("sessions", &sid)?.unwrap()));
            }
            let mut input = json!({"id": sid, "title": routine["name"].clone()});
            if let Some(cv) = a.get("conditionValues") {
                input["conditionValues"] = cv.clone();
            }
            let session = start_session(tx, &input, Some(rid))?;
            let over = a.get("prescriptions").and_then(Value::as_object);
            let mut res = tx.find(&RowQuery::table("routine_exercises").eq("routineId", rid).eq("ownerId", tx.user()?).asc("orderIndex"))?;
            res.sort_by(|x, y| x["orderIndex"].as_f64().partial_cmp(&y["orderIndex"].as_f64()).unwrap_or(std::cmp::Ordering::Equal));
            for e in res {
                let eid = e["id"].as_str().unwrap_or_default();
                let sets: Vec<SnapshotSetInput> = tx
                    .find(&RowQuery::table("routine_sets").eq("routineExerciseId", eid).with_deleted())?
                    .into_iter()
                    .filter_map(|r| serde_json::from_value(Value::Object(r)).ok())
                    .collect();
                let ov: Option<Map<String, Value>> = over.and_then(|m| m.get(eid)).and_then(Value::as_object).cloned();
                let snap = serde_json::to_value(build_snapshot(&sets, ov.as_ref()))?;
                let mut b = row(&[("sessionId", json!(sid)), ("exerciseId", e["exerciseId"].clone()), ("orderIndex", e["orderIndex"].clone()), ("supersetGroup", e["supersetGroup"].clone()), ("restSec", e["restSec"].clone()), ("routineExerciseId", json!(eid))]);
                if let Value::Object(m) = snap {
                    b.extend(m);
                }
                tx.put("session_exercises", b)?;
            }
            Ok(Value::Object(session))
        })
    });
    w!("session.update", |st, a| {
        st.write("local", |tx| {
            let id = s(a, "sessionId")?;
            let patch = pick(obj(a, "patch").map(|p| Value::Object(p.clone())).as_ref().map_err(|e| e.clone())?, SESSION_PATCH);
            update_session(tx, id, patch)?;
            Ok(Value::Null)
        })
    });
    w!("session.end", |st, a| {
        st.write("local", |tx| {
            let id = s(a, "sessionId")?;
            let sess = tx.get_live("sessions", id)?.ok_or_else(|| EngineError::not_found("sessions", id))?;
            let ended = end_of(tx, &sess, num_o(a, "endedAt"))?;
            tx.patch("sessions", id, row(&[("endedAt", json!(ended))]))?;
            Ok(Value::Null)
        })
    });
    w!("session.finish", |st, a| {
        let sid = s(a, "sessionId")?.to_string();
        let input = a.get("input").cloned().unwrap_or(json!({}));
        let routine_updated = st.write("local", |tx| {
            let sess = tx.get_live("sessions", &sid)?.ok_or_else(|| EngineError::not_found("sessions", &sid))?;
            let mut p = row(&[("endedAt", json!(end_of(tx, &sess, num_o(&input, "endedAt"))?))]);
            for k in ["title", "notes"] {
                if let Some(v) = input.get(k) {
                    p.insert(k.into(), if v.as_str().is_some_and(|x| x.trim().is_empty()) { Value::Null } else { v.clone() });
                }
            }
            tx.patch("sessions", &sid, p)?;
            let mut updated = false;
            if input.get("updateRoutineValues").and_then(Value::as_bool).unwrap_or(true) {
                if let Some(rid) = sess["routineId"].as_str() {
                    if tx.get_live("routines", rid)?.is_some() {
                        updated = super::ops_routine::update_values_from_session(tx, rid, &sid)? > 0;
                    }
                }
            }
            Ok(updated)
        })?;
        let mut v = match st.call("session.summary", &json!({"sessionId": sid})) {
            Ok(v) if !v.is_null() => v,
            _ => st.basic_summary(&sid)?,
        };
        v["routineUpdated"] = json!(routine_updated);
        Ok(v)
    });
    w!("session.delete", |st, a| st.write("local", |tx| delete_session(tx, s(a, "sessionId")?).map(|_| Value::Null)));
    w!("session.addExercise", |st, a| {
        st.write("local", |tx| {
            let sid = s(a, "sessionId")?;
            let id = so(a, "id").map(String::from).map(Ok).unwrap_or_else(|| tx.new_id())?;
            if tx.get("session_exercises", &id)?.is_some() {
                return Ok(json!(id));
            }
            let count = tx.count(&RowQuery::table("session_exercises").eq("sessionId", sid).with_deleted())?;
            tx.put("session_exercises", row(&[("id", json!(id)), ("sessionId", json!(sid)), ("exerciseId", json!(s(a, "exerciseId")?)), ("orderIndex", json!(count))]))?;
            Ok(json!(id))
        })
    });
    w!("session.updateBlock", |st, a| {
        st.write("local", |tx| {
            let mut p = pick(&Value::Object(obj(a, "patch")?.clone()), &["supersetGroup", "restSec", "note", "exerciseId", "plannedSets", "plannedLoadKg", "plannedRepsMin", "plannedRepsMax"]);
            let id = s(a, "sessionExerciseId")?;
            if let (Some(to), Some(cur)) = (p.get("exerciseId").and_then(Value::as_str), tx.get("session_exercises", id)?) {
                let mut w = [to.to_string()];
                super::ops_library::keep_stored_ids(tx, &[cur["exerciseId"].as_str().unwrap_or_default().to_string()], &mut w)?;
                if cur["exerciseId"].as_str() != Some(w[0].as_str()) && tx.count(&RowQuery::table("set_logs").eq("sessionExerciseId", id).limit(1))? > 0 {
                    return Err(EngineError::invalid("logged sets stay under the exercise they were logged for").with_detail(json!({"arg": "exerciseId", "id": id})).with_next("call session.swapExercise, which keeps them"));
                }
                p.insert("exerciseId".into(), json!(w[0]));
            }
            tx.patch("session_exercises", id, p)?;
            Ok(Value::Null)
        })
    });
    // Another lift takes over. `into` names the block an Undo joins again.
    // Sets already logged stay under the lift they were logged for: the new one gets its own block
    // right after it, with the sets still to do. Swapping that block back while it is still untouched joins the two again (Undo).
    w!("session.swapExercise", |st, a| {
        st.write("local", |tx| {
            let id = s(a, "sessionExerciseId")?;
            let to = s(a, "exerciseId")?;
            let cur = tx.get_live("session_exercises", id)?.ok_or_else(|| EngineError::not_found("session_exercises", id))?;
            let from = cur["exerciseId"].as_str().unwrap_or_default().to_string();
            let answer = |block: &str, kept: usize, warm: usize| json!({"sessionExerciseId": block, "keptSets": kept, "keptWarmups": warm});
            let lift = super::ops_library::lift_of(tx)?;
            if lift(&from) == lift(to) {
                return Ok(answer(id, 0, 0));
            }
            let mut live = tx.find(&RowQuery::table("session_exercises").eq("sessionId", cur["sessionId"].clone()))?;
            live.sort_by(|x, y| x["orderIndex"].as_f64().partial_cmp(&y["orderIndex"].as_f64()).unwrap_or(std::cmp::Ordering::Equal));
            let at = live.iter().position(|b| b["id"].as_str() == Some(id)).unwrap_or(0);
            let sets = tx.find(&RowQuery::table("set_logs").eq("sessionExerciseId", id))?;
            if sets.is_empty() {
                let before = at.checked_sub(1).map(|i| &live[i]).filter(|b| cur["note"].is_null() && (b["id"].as_str() == so(a, "into") || (cur["routineExerciseId"].is_string() && b["routineExerciseId"] == cur["routineExerciseId"])) && lift(b["exerciseId"].as_str().unwrap_or_default()) == lift(to));
                if let Some(b) = before {
                    let bid = b["id"].as_str().unwrap_or_default();
                    let whole = cur["plannedSets"].as_f64().map(|y| y + b["plannedSets"].as_f64().unwrap_or(0.0));
                    tx.patch("session_exercises", bid, row(&[("plannedSets", json!(whole))]))?;
                    tx.soft_delete("session_exercises", id)?;
                    return Ok(answer(bid, 0, 0));
                }
                // the planned weight was the old lift's
                tx.patch("session_exercises", id, row(&[("exerciseId", json!(to)), ("plannedLoadKg", Value::Null)]))?;
                return Ok(answer(id, 0, 0));
            }
            // a set done one side at a time is two rows with one number
            let count = |warm: bool| sets.iter().filter(|x| (x["setType"].as_str() == Some("warmup")) == warm).map(|x| x["setNo"].as_f64().unwrap_or(0.0) as i64).collect::<std::collections::HashSet<_>>().len();
            let kept = count(false);
            let new = tx.new_id()?;
            let mut b = pick(&Value::Object(cur.clone()), &["sessionId", "supersetGroup", "restSec", "routineExerciseId", "plannedRepsMin", "plannedRepsMax", "plannedRirMin", "plannedRirMax", "snapshotSource"]);
            b.insert("id".into(), json!(new));
            b.insert("exerciseId".into(), json!(to));
            b.insert("orderIndex".into(), json!(at + 1));
            // the old lift is done with what it has, also in a workout without a plan
            let done = cur["plannedSets"].as_f64().map_or(kept as f64, |n| n.min(kept as f64));
            if let Some(n) = cur["plannedSets"].as_f64() {
                b.insert("plannedSets".into(), json!(n - done));
            }
            tx.patch("session_exercises", id, row(&[("plannedSets", json!(done))]))?;
            for (i, x) in live.iter().enumerate() {
                let want = if i > at { i + 1 } else { i };
                if x["orderIndex"].as_f64() != Some(want as f64) {
                    tx.patch("session_exercises", x["id"].as_str().unwrap_or_default(), row(&[("orderIndex", json!(want))]))?;
                }
            }
            tx.put("session_exercises", b)?;
            Ok(answer(&new, kept, count(true)))
        })
    });
    w!("session.reorderBlocks", |st, a| {
        st.write("local", |tx| {
            let sid = s(a, "sessionId")?;
            let want = ids(a, "ids")?;
            let mut live = tx.find(&RowQuery::table("session_exercises").eq("sessionId", sid))?;
            live.sort_by(|x, y| x["orderIndex"].as_f64().partial_cmp(&y["orderIndex"].as_f64()).unwrap_or(std::cmp::Ordering::Equal));
            if let Some(bad) = want.iter().find(|i| !live.iter().any(|b| b["id"].as_str() == Some(i.as_str()))) {
                return Err(EngineError::invalid(format!("block {bad} is not in session {sid}")).with_detail(json!({"arg": "ids", "id": bad})));
            }
            let mut order: Vec<String> = Vec::new();
            for i in &want {
                if !order.contains(i) {
                    order.push(i.clone());
                }
            }
            for b in &live {
                let i = b["id"].as_str().unwrap_or_default().to_string();
                if !order.contains(&i) {
                    order.push(i);
                }
            }
            for (n, id) in order.iter().enumerate() {
                let cur = live.iter().find(|b| b["id"].as_str() == Some(id.as_str())).and_then(|b| b["orderIndex"].as_f64());
                if cur != Some(n as f64) {
                    tx.patch("session_exercises", id, row(&[("orderIndex", json!(n))]))?;
                }
            }
            Ok(Value::Null)
        })
    });
    w!("session.getBlock", |st, a| {
        let r = st.get_live("session_exercises", s(a, "sessionExerciseId")?)?;
        Ok(r.map_or(Value::Null, |r| json!({"exerciseId": r["exerciseId"]})))
    });
    w!("session.deleteBlock", |st, a| st.write("local", |tx| delete_blocks(tx, &[s(a, "sessionExerciseId")?.to_string()]).map(|_| Value::Null)));
    w!("set.log", |st, a| {
        let set = st.write("local", |tx| {
            let id = s(a, "id")?;
            let seid = s(a, "sessionExerciseId")?;
            let input = Value::Object(obj(a, "set")?.clone());
            let mut r = pick(&input, SET_FIELDS);
            r.insert("id".into(), json!(id));
            r.insert("sessionExerciseId".into(), json!(seid));
            r.insert("setNo".into(), json!(num_o(a, "setNo").ok_or_else(|| EngineError::invalid("setNo (number) is required"))?));
            r.insert("completed".into(), json!(true));
            tx.put("set_logs", r)
        })?;
        let mut v = json!({"set": logged(&set)});
        match st.call("set.log.result", &json!({"set": set, "sessionExerciseId": set["sessionExerciseId"]})) {
            Ok(x) => {
                v = x;
                v["set"] = logged(&set);
            }
            Err(_) => st.fallback_result(&mut v, &set)?,
        }
        Ok(v)
    });
    w!("set.update", |st, a| {
        st.write("local", |tx| {
            let p = pick(&Value::Object(obj(a, "patch")?.clone()), SET_FIELDS);
            tx.patch("set_logs", s(a, "setId")?, p)?;
            Ok(Value::Null)
        })
    });
    // Undo of a delete: the row still holds every field, so only the tombstone is lifted (and sent, or the server keeps it deleted).
    w!("set.restore", |st, a| st.write("local", |tx| tx.patch("set_logs", s(a, "setId")?, row(&[("deletedAt", Value::Null)])).map(|_| Value::Null)));
    w!("set.delete", |st, a| st.write("local", |tx| tx.soft_delete("set_logs", s(a, "setId")?).map(|_| Value::Null)));
}

/// types.ts `LoggedSet` from a set_logs row.
pub fn logged(r: &Row) -> Value {
    let keys = ["id", "setNo", "setType", "weightKg", "reps", "durationSec", "distanceM", "rir", "rirMin", "rirMax", "rpe", "note", "restSec", "side", "plannedRirMin", "plannedRirMax", "metricValues", "createdAt"];
    Value::Object(keys.iter().map(|k| (k.to_string(), r.get(*k).cloned().unwrap_or(Value::Null))).collect())
}

impl Store {
    /// Used only until WP4 registers `set.log.result`: the refreshed block with its logged sets and neutral view fields.
    fn fallback_result(&self, v: &mut Value, set: &Row) -> R<()> {
        let seid = set["sessionExerciseId"].as_str().unwrap_or_default();
        let blk = self.get("session_exercises", seid)?.ok_or_else(|| EngineError::not_found("session_exercises", seid))?;
        let sets: Vec<Value> = self.find(&RowQuery::table("set_logs").eq("sessionExerciseId", seid).asc("setNo"))?.iter().map(logged).collect();
        let n = sets.len();
        // same rule as views::session prefill: the set just logged is the "last-set" source; rir from it is "session"
        let (source, rir_source) = if n > 0 { ("last-set", set["rir"].as_f64().map(|_| "session")) } else { ("none", None) };
        let ex = self.get("exercises", blk["exerciseId"].as_str().unwrap_or_default())?.unwrap_or_default();
        v["block"] = json!({
            "id": blk["id"], "orderIndex": blk["orderIndex"], "supersetGroup": blk["supersetGroup"], "restSec": blk["restSec"], "note": blk["note"],
            "routineExerciseId": blk["routineExerciseId"],
            "exercise": {"id": ex.get("id"), "name": ex.get("name"), "exerciseType": ex.get("exerciseType"), "laterality": ex.get("laterality").cloned().unwrap_or(json!("bilateral")), "muscleTargets": ex.get("muscleTargets").cloned().unwrap_or(json!([])), "machineId": ex.get("machineId"), "isCustom": ex.get("isCustom"), "favorite": false, "weightUnit": null, "mediaPath": ex.get("mediaPath")},
            "machine": null, "snapshot": {}, "planned": [], "sets": sets, "ghost": [], "lastNote": null,
            "prefill": {"setNo": n + 1, "setType": "normal", "side": null, "weightKg": set["weightKg"], "reps": set["reps"], "rir": set["rir"], "rirSource": rir_source, "durationSec": set["durationSec"], "distanceM": set["distanceM"], "source": source, "done": n, "of": null},
            "pr": {"bestE1rmKg": null, "bestWeightKg": null, "bestRepsAtWeight": []}, "prescription": null, "nudge": null,
        });
        v["pr"] = json!([]);
        v["next"] = json!({"kind": "same", "blockIndex": blk["orderIndex"]});
        Ok(())
    }

    /// Minimal post-save numbers (until WP4 registers `session.summary`).
    pub fn basic_summary(&self, sid: &str) -> R<Value> {
        let s = self.get("sessions", sid)?.ok_or_else(|| EngineError::not_found("sessions", sid))?;
        let blocks: Vec<Value> = self.find(&RowQuery::table("session_exercises").eq("sessionId", sid))?.into_iter().filter_map(|b| b.get("id").cloned()).collect();
        let sets = self.find(&RowQuery::table("set_logs").is_in("sessionExerciseId", blocks))?;
        let vol: f64 = sets.iter().map(|x| x["weightKg"].as_f64().unwrap_or(0.0) * x["reps"].as_f64().unwrap_or(0.0)).sum();
        let dur = (s["endedAt"].as_f64().unwrap_or(0.0) - s["startedAt"].as_f64().unwrap_or(0.0) - s["pausedMs"].as_f64().unwrap_or(0.0)).max(0.0);
        Ok(json!({"sessionId": sid, "durationMs": dur, "setCount": sets.len(), "volumeKg": vol, "prs": [], "vsPlan": null, "routineUpdated": false}))
    }
}
