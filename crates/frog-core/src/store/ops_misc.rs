//! Coach events, prefs, measurements, sleep apply, history import.
use super::db::Store;
use super::dispatch::*;
use super::error::{EngineError, R};
use super::ops_session::row;
use super::read::{RowQuery, RowSource};
use super::rowconv::Row;
use frog_domain::domain::streak::local_date_key;
use frog_domain::tz::Tz;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::Arc;

const SLEEP_METRIC: &str = "00000000-0000-4000-8000-0000000000a1";

fn pick(src: &Value, keys: &[&str]) -> Row {
    keys.iter().filter_map(|k| src.get(*k).map(|v| (k.to_string(), v.clone()))).collect()
}

/// Port of packages/core/src/import/set-nos.ts `pairSetNos`.
pub fn pair_set_nos(rows: &[Value]) -> Vec<i64> {
    let mut out = vec![];
    let (mut set_no, mut open, mut prev): (i64, Option<String>, Option<i64>) = (-1, None, None);
    for r in rows {
        let side = r["side"].as_str().filter(|s| *s == "left" || *s == "right").map(String::from);
        let no = r["setNo"].as_i64();
        if side.is_some() && open.is_some() && side != open && no == prev {
            open = None;
        } else {
            set_no += 1;
            open = side;
        }
        prev = no;
        out.push(set_no);
    }
    out
}

const MEASURE_FIELDS: &[&str] = &[
    "bodyweightKg", "bodyfatPct", "neckCm", "shouldersCm", "chestCm", "waistCm", "abdomenCm", "hipsCm", "bicepLCm", "bicepRCm", "forearmLCm", "forearmRCm", "thighLCm", "thighRCm", "calfLCm", "calfRCm", "photoPath",
];

fn zone(st: &Store) -> Tz {
    st.with_reader(|c| super::db::meta_get(c, "timeZone")).ok().flatten().and_then(|z| Tz::iana(&z).ok()).unwrap_or_else(Tz::utc)
}

pub fn register(st: &Store) {
    macro_rules! w {
        ($n:expr, $f:expr) => {{
            let h: super::db::Handler = Arc::new($f);
            st.register($n, h);
        }};
    }
    w!("coach.record", |st, a| {
        st.write("local", |tx| {
            let mut r = pick(Value::Object(obj(a, "input")?.clone()).as_object().map(|o| Value::Object(o.clone())).as_ref().unwrap(), &["suggestionId", "ruleId", "exerciseId", "sessionId", "state", "scope", "payload"]);
            if let Some(id) = so(a, "id") {
                if let Some(ex) = tx.get("coach_events", id)? {
                    return Ok(Value::Object(ex)); // append-only: replay returns the stored row
                }
                r.insert("id".into(), json!(id));
            }
            Ok(Value::Object(tx.put("coach_events", r)?))
        })
    });
    w!("prefs.update", |st, a| {
        st.write("local", |tx| {
            let mut p: Row = obj(a, "patch")?.iter().filter(|(_, v)| !v.is_null() || true).map(|(k, v)| (k.clone(), v.clone())).collect();
            for k in ["id", "ownerId", "createdAt", "updatedAt", "deletedAt"] {
                p.remove(k);
            }
            let existing = tx.find(&RowQuery::table("user_prefs").eq("ownerId", tx.user()?).with_deleted().limit(1))?;
            if existing.is_empty() && !p.contains_key("includeWarmupsInStats") && tx.count(&RowQuery::table("sessions").limit(1))? > 0 {
                p.insert("includeWarmupsInStats".into(), json!(true)); // never silently shift an existing user's totals
            }
            tx.upsert_by("user_prefs", &[], p)?;
            Ok(Value::Null)
        })
    });
    w!("measure.upsert", |st, a| {
        st.write("local", |tx| {
            let on = s(a, "measuredOn")?;
            let p = pick(&Value::Object(obj(a, "patch")?.clone()), MEASURE_FIELDS);
            Ok(Value::Object(tx.upsert_by("measurements", &[("measuredOn", json!(on))], p)?))
        })
    });
    w!("measure.delete", |st, a| st.write("local", |tx| tx.soft_delete("measurements", s(a, "id")?).map(|_| Value::Null)));
    w!("condition.applySleep", |st, a| {
        let tz = zone(st);
        st.write("local", |tx| {
            let hours: HashMap<String, f64> = obj(a, "sleepHoursByDate")?.iter().filter_map(|(k, v)| v.as_f64().map(|h| (k.clone(), h))).collect();
            let mut filled = 0;
            for sess in tx.find(&RowQuery::table("sessions").eq("ownerId", tx.user()?))? {
                let cv = sess["conditionValues"].as_object().cloned().unwrap_or_default();
                if cv.get(SLEEP_METRIC).is_some_and(|v| !v.is_null()) {
                    continue;
                }
                let Some(h) = sess["startedAt"].as_f64().and_then(|t| hours.get(&local_date_key(t as i64, &tz))) else { continue };
                let mut next = cv;
                next.insert(SLEEP_METRIC.into(), json!(h));
                tx.patch("sessions", sess["id"].as_str().unwrap_or_default(), row(&[("conditionValues", Value::Object(next))]))?;
                filled += 1;
            }
            Ok(json!(filled))
        })
    });
    w!("import.sessions", |st, a| {
        st.write("local", |tx| {
            let sessions = a.get("sessions").and_then(Value::as_array).ok_or_else(|| EngineError::invalid("sessions (array) is required"))?;
            let (mut imported, mut skipped, mut created, mut sets_n) = (0, 0, 0, 0);
            let mut by_name: HashMap<String, String> = HashMap::new();
            for e in tx.find(&RowQuery::table("exercises"))? {
                let own = e["ownerId"].is_null() || e["ownerId"].as_str() == tx.user.as_deref();
                if own {
                    by_name.entry(e["name"].as_str().unwrap_or("").to_lowercase()).or_insert_with(|| e["id"].as_str().unwrap_or_default().into());
                }
            }
            for s in sessions {
                let t = s["startedAt"].as_f64().ok_or_else(|| EngineError::invalid("startedAt is required"))?;
                if tx.count(&RowQuery::table("sessions").eq("ownerId", tx.user()?).eq("startedAt", t).with_deleted().limit(1))? > 0 {
                    skipped += 1;
                    continue;
                }
                let sid = tx.put("sessions", row(&[("title", s["title"].clone()), ("startedAt", json!(t)), ("endedAt", json!(s["endedAt"].as_f64().unwrap_or(t))), ("notes", s["notes"].clone()), ("createdAt", json!(t)), ("updatedAt", json!(t))]))?["id"].clone();
                for (oi, ex) in s["exercises"].as_array().cloned().unwrap_or_default().iter().enumerate() {
                    let name = ex["name"].as_str().unwrap_or("");
                    let key = name.to_lowercase();
                    let exid = match by_name.get(&key) {
                        Some(i) => i.clone(),
                        None => {
                            let r = tx.put("exercises", row(&[("name", json!(name)), ("isCustom", json!(true)), ("createdAt", json!(t)), ("updatedAt", json!(t))]))?;
                            created += 1;
                            let i = r["id"].as_str().unwrap_or_default().to_string();
                            by_name.insert(key, i.clone());
                            i
                        }
                    };
                    let seid = tx.put("session_exercises", row(&[("sessionId", sid.clone()), ("exerciseId", json!(exid)), ("orderIndex", json!(oi)), ("note", ex["note"].clone()), ("createdAt", json!(t)), ("updatedAt", json!(t))]))?["id"].clone();
                    let rows = ex["sets"].as_array().cloned().unwrap_or_default();
                    let nos = pair_set_nos(&rows);
                    for (i, set) in rows.iter().enumerate() {
                        let mut r = pick(set, &["weightKg", "reps", "durationSec", "distanceM", "rir", "rirMin", "rirMax", "rpe", "note"]);
                        r.insert("sessionExerciseId".into(), seid.clone());
                        r.insert("setNo".into(), json!(nos[i]));
                        r.insert("side".into(), if matches!(set["side"].as_str(), Some("left" | "right")) { set["side"].clone() } else { Value::Null });
                        r.insert("setType".into(), set.get("setType").filter(|v| !v.is_null()).cloned().unwrap_or(json!("normal")));
                        r.insert("completed".into(), json!(true));
                        r.insert("createdAt".into(), json!(t));
                        r.insert("updatedAt".into(), json!(t));
                        tx.put("set_logs", r)?;
                    }
                    sets_n += nos.iter().max().map_or(0, |m| m + 1);
                }
                imported += 1;
            }
            Ok(json!({"sessionsImported": imported, "sessionsSkipped": skipped, "exercisesCreated": created, "setsImported": sets_n}))
        })
    });
}

#[allow(dead_code)]
fn _unused(_: R<()>) {}
