//! Exercise, machine, metric, condition and favorite/pref writes.
use super::db::{Store, Tx};
use super::dispatch::*;
use super::error::{EngineError, R};
use super::ops_session::row;
use super::read::{RowQuery, RowSource};
use super::rowconv::Row;
use crate::views::source::{copy_aliases, copy_id, Exercise, COPY_IDS};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::Arc;

const EX_FIELDS: &[&str] = &[
    "name", "tags", "jointActions", "muscleTargets", "machineId", "exerciseType", "equipment", "instructions", "imageUrls", "mechanic", "movementPattern", "laterality",
    "defaultRepsMin", "defaultRepsMax", "defaultRestSec", "notes", "aliases", "imageUrl", "mediaPath", "mediaType",
];

fn pick(src: &Row, keys: &[&str]) -> Row {
    keys.iter().filter_map(|k| src.get(*k).map(|v| (k.to_string(), v.clone()))).collect()
}

fn has_logged_sets(tx: &Tx, exercise_id: &str) -> R<bool> {
    let blocks: Vec<Value> = tx.find(&RowQuery::table("session_exercises").eq("exerciseId", exercise_id))?.into_iter().filter_map(|b| b.get("id").cloned()).collect();
    Ok(!blocks.is_empty() && tx.count(&RowQuery::table("set_logs").is_in("sessionExerciseId", blocks).limit(1))? > 0)
}

/// An exercise became unilateral: every side-less set gets side=left plus a new right twin sharing its setNo; planned
/// routine sets are marked unilateral. Idempotent (rows with a side are skipped).
fn make_sets_unilateral(tx: &Tx, exercise_id: &str) -> R<()> {
    let blocks: Vec<Value> = tx.find(&RowQuery::table("session_exercises").eq("exerciseId", exercise_id))?.into_iter().filter_map(|b| b.get("id").cloned()).collect();
    if !blocks.is_empty() {
        for s in tx.find(&RowQuery::table("set_logs").is_in("sessionExerciseId", blocks).eq("side", Value::Null))? {
            let id = s["id"].as_str().unwrap_or_default();
            tx.patch("set_logs", id, row(&[("side", json!("left"))]))?;
            let mut twin = s.clone();
            twin.remove("id");
            twin.insert("side".into(), json!("right"));
            twin.remove("createdAt");
            twin.remove("updatedAt");
            twin.remove("deletedAt");
            tx.put("set_logs", twin)?;
        }
    }
    let res: Vec<Value> = tx.find(&RowQuery::table("routine_exercises").eq("exerciseId", exercise_id))?.into_iter().filter_map(|b| b.get("id").cloned()).collect();
    if !res.is_empty() {
        for s in tx.find(&RowQuery::table("routine_sets").is_in("routineExerciseId", res))? {
            if s["laterality"].as_str() != Some("unilateral") {
                tx.patch("routine_sets", s["id"].as_str().unwrap_or_default(), row(&[("laterality", json!("unilateral"))]))?;
            }
        }
    }
    Ok(())
}

/// `copy_aliases` over the stored rows.
fn aliases(tx: &Tx) -> R<HashMap<String, String>> {
    let mut all: Vec<Exercise> = vec![];
    for r in tx.find(&RowQuery::table("exercises").with_deleted())? {
        all.push(serde_json::from_value(Value::Object(r))?);
    }
    let (live, gone): (Vec<_>, Vec<_>) = all.into_iter().partition(|e| e.deleted_at.is_none());
    Ok(copy_aliases(&live, &gone))
}

/// Two ids name the same lift when this gives the same answer for both (a built-in and his copies of it).
pub(crate) fn lift_of(tx: &Tx) -> R<impl Fn(&str) -> String> {
    let al = aliases(tx)?;
    Ok(move |id: &str| al.get(id).cloned().unwrap_or_else(|| id.to_string()))
}

/// The screens show the copy that stands in for a built-in, so a save hands its id back. Rows that already name the same
/// lift keep the id they have: `stored` is what the rows hold now, `wanted` what the save asks for, both in order.
pub(crate) fn keep_stored_ids(tx: &Tx, stored: &[String], wanted: &mut [String]) -> R<()> {
    let user = tx.user()?;
    let mut standing = false;
    for id in wanted.iter().filter(|id| !stored.contains(id)) {
        standing |= tx.get("exercises", id)?.is_some_and(|e| e["ownerId"].as_str() == Some(user));
    }
    // also when both ids of one lift are stored in the same routine: the screen shows them as one id
    if stored.is_empty() || (!standing && stored.iter().all(|id| wanted.contains(id))) {
        return Ok(());
    }
    let al = aliases(tx)?;
    let canon = |id: &str| al.get(id).cloned().unwrap_or_else(|| id.to_string());
    let mut left: Vec<&String> = stored.iter().collect();
    for w in wanted.iter_mut() {
        let c = canon(w);
        if let Some(i) = left.iter().position(|id| canon(id) == c) {
            *w = left.remove(i).clone();
        }
    }
    Ok(())
}

/// Clearing a note or machine clears it on every copy of the lift; otherwise an older copy's would come back.
fn clear_on_copies(tx: &Tx, id: &str, patch: &Row) -> R<()> {
    let blank = |v: &Value| v.as_str().map_or(true, |x| x.trim().is_empty());
    let cleared: Vec<&str> = ["notes", "machineId"].into_iter().filter(|k| patch.get(*k).is_some_and(blank)).collect();
    if cleared.is_empty() {
        return Ok(());
    }
    let user = tx.user()?;
    for (other, _) in aliases(tx)?.into_iter().filter(|(_, to)| to == id) {
        let Some(r) = tx.get_live("exercises", &other)?.filter(|r| r["ownerId"].as_str() == Some(user)) else { continue };
        let p: Row = cleared.iter().filter(|k| !blank(&r[**k])).map(|k| (k.to_string(), Value::Null)).collect();
        if !p.is_empty() {
            tx.patch("exercises", &other, p)?;
        }
    }
    Ok(())
}

pub fn register(st: &Store) {
    macro_rules! w {
        ($n:expr, $f:expr) => {{
            let h: super::db::Handler = Arc::new($f);
            st.register($n, h);
        }};
    }
    w!("exercise.create", |st, a| {
        st.write("local", |tx| {
            let input = obj(a, "input")?;
            if input.get("name").and_then(Value::as_str).map_or(true, |n| n.trim().is_empty()) {
                return Err(EngineError::invalid("name is required"));
            }
            let mut r = pick(input, EX_FIELDS);
            if let Some(id) = input.get("id") {
                r.insert("id".into(), id.clone());
            }
            r.insert("isCustom".into(), json!(true)); // M6: always private offline
            r.insert("createdBy".into(), json!(tx.user()?));
            Ok(Value::Object(tx.put("exercises", r)?))
        })
    });
    w!("exercise.update", |st, a| {
        st.write("local", |tx| {
            let id = s(a, "id")?;
            let patch = pick(obj(a, "patch")?, EX_FIELDS);
            let cur = tx.get_live("exercises", id)?.ok_or_else(|| EngineError::not_found("exercises", id))?;
            if cur.get("ownerId").and_then(Value::as_str) != Some(tx.user()?) {
                return Err(EngineError::new("READONLY_ROW", "shared and built-in exercises can't be edited").with_detail(json!({"rowId": id})).with_next("call exercise.fork to make your own copy"));
            }
            if let Some(t) = patch.get("exerciseType").and_then(Value::as_str) {
                if cur["exerciseType"].as_str() != Some(t) && has_logged_sets(tx, id)? {
                    return Err(EngineError::new("TYPE_LOCKED", "exercise type can't change once sets are logged").with_detail(json!({"rowId": id})));
                }
            }
            let uni = patch.get("laterality").and_then(Value::as_str) == Some("unilateral") && cur["laterality"].as_str() != Some("unilateral");
            clear_on_copies(tx, id, &patch)?;
            tx.patch("exercises", id, patch)?;
            if uni {
                make_sets_unilateral(tx, id)?;
            }
            Ok(Value::Null)
        })
    });
    w!("exercise.fork", |st, a| {
        st.write("local", |tx| {
            let id = s(a, "id")?;
            let src = tx.get_live("exercises", id)?.ok_or_else(|| EngineError::not_found("exercises", id))?;
            let mut r = pick(&src, EX_FIELDS);
            if let Some(Value::Object(p)) = a.get("patch") {
                r.extend(pick(p, EX_FIELDS));
            }
            r.insert("isCustom".into(), json!(true));
            r.insert("createdBy".into(), json!(tx.user()?));
            // The id says which lift this copies, so the two stay one lift (`copy_aliases`). "Duplicate" gives a new name: its own lift.
            let renamed = r.get("name") != src.get("name");
            if !renamed && src["ownerId"].is_null() {
                for n in 0..COPY_IDS {
                    let copy = copy_id(tx.user()?, id, n);
                    if tx.get("exercises", &copy)?.is_none() {
                        r.insert("id".into(), json!(copy));
                        break;
                    }
                }
            }
            let new = tx.put("exercises", r)?;
            if let Some(se) = so(a, "sessionExerciseId") {
                tx.patch("session_exercises", se, row(&[("exerciseId", new["id"].clone())]))?;
            }
            Ok(Value::Object(new))
        })
    });
    w!("exercise.delete", |st, a| st.write("local", |tx| tx.soft_delete("exercises", s(a, "id")?).map(|_| Value::Null)));
    w!("exercise.setFavorite", |st, a| {
        st.write("local", |tx| {
            let ex = s(a, "exerciseId")?;
            tx.upsert_by("exercise_favorites", &[("exerciseId", json!(ex))], row(&[("favorite", json!(bool_(a, "favorite")?))]))?;
            Ok(Value::Null)
        })
    });
    w!("exercise.setUnit", |st, a| {
        st.write("local", |tx| {
            let ex = s(a, "exerciseId")?;
            tx.upsert_by("exercise_prefs", &[("exerciseId", json!(ex))], row(&[("weightUnit", a.get("unit").cloned().unwrap_or(Value::Null))]))?;
            Ok(Value::Null)
        })
    });
    w!("exercise.setExcluded", |st, a| {
        st.write("local", |tx| {
            let ex = s(a, "exerciseId")?;
            tx.upsert_by("exercise_prefs", &[("exerciseId", json!(ex))], row(&[("generatorExcluded", json!(bool_(a, "excluded")?))]))?;
            Ok(Value::Null)
        })
    });
    w!("machine.create", |st, a| {
        st.write("local", |tx| {
            let input = obj(a, "input")?;
            let mut r = pick(input, &["name", "brand", "catalogKey", "settings", "notes"]);
            if let Some(id) = input.get("id") {
                r.insert("id".into(), id.clone());
            }
            Ok(Value::Object(tx.put("machines", r)?))
        })
    });
    w!("machine.update", |st, a| {
        st.write("local", |tx| {
            tx.patch("machines", s(a, "id")?, pick(obj(a, "patch")?, &["name", "brand", "catalogKey", "settings", "notes", "photoPath"]))?;
            Ok(Value::Null)
        })
    });
    w!("machine.delete", |st, a| {
        st.write("local", |tx| {
            let id = s(a, "id")?;
            tx.soft_delete("machines", id)?;
            for e in tx.find(&RowQuery::table("exercises").eq("machineId", id).eq("ownerId", tx.user()?))? {
                tx.patch("exercises", e["id"].as_str().unwrap_or_default(), row(&[("machineId", Value::Null)]))?;
            }
            Ok(Value::Null)
        })
    });
    w!("metric.create", |st, a| {
        st.write("local", |tx| {
            let r = pick(obj(a, "input")?, &["name", "type", "scope", "unit"]);
            Ok(Value::Object(tx.put("metrics", r)?))
        })
    });
    w!("metric.setExercises", |st, a| st.write("local", |tx| tx.patch("metrics", s(a, "metricId")?, row(&[("exerciseIds", json!(ids(a, "exerciseIds")?))])).map(|_| Value::Null)));
    w!("metric.delete", |st, a| st.write("local", |tx| tx.soft_delete("metrics", s(a, "id")?).map(|_| Value::Null)));
    w!("condition.setTracked", |st, a| {
        st.write("local", |tx| {
            tx.upsert_by("tracked_conditions", &[("metricId", json!(s(a, "metricId")?))], row(&[("tracked", json!(bool_(a, "tracked")?))]))?;
            Ok(Value::Null)
        })
    });
    w!("media.clear", |st, a| {
        st.write("local", |tx| {
            let id = s(a, "id")?;
            match s(a, "target")? {
                "exercise" => tx.patch("exercises", id, row(&[("mediaPath", Value::Null), ("mediaType", Value::Null)])),
                "progress" => tx.patch("measurements", id, row(&[("photoPath", Value::Null)])),
                t => return Err(EngineError::invalid(format!("unknown media target {t}"))),
            }?;
            Ok(Value::Null)
        })
    });
    // Reorder a session's photos: `ids` = media ids in the new order; positions become 0..n.
    w!("media.reorderSession", |st, a| {
        st.write("local", |tx| {
            for (i, id) in ids(a, "ids")?.iter().enumerate() {
                tx.patch("session_media", id, row(&[("position", json!(i))]))?;
            }
            Ok(Value::Null)
        })
    });
    w!("media.deleteSession", |st, a| st.write("local", |tx| tx.soft_delete("session_media", s(a, "id")?).map(|_| Value::Null)));
}
