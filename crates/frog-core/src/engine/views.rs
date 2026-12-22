//! WP16: registers every read view model of API.md on the store (`Store::register`) over [`ViewHub`], and replaces
//! WP1's minimal `set.log.result` / `session.summary` fallbacks.
use crate::store::read::{RowQuery, RowSource};
use crate::store::view_source::{ViewHub, ViewState};
use crate::store::{EngineError, Store};
use crate::views::source::{ViewEnv, ViewSource};
use crate::views::types::{PrHit, ViewError};
use crate::views::{exercise, history, progress, reports, session, stats, today};
use frog_domain::records::records::{compute_records, RecordsOptions};
use frog_domain::records::types::{PrType, RecordsBlockInput, RecordsSessionInput};
use serde::Serialize;
use serde_json::{json, Map, Value};
use std::sync::Arc;

type R<T> = Result<T, EngineError>;

fn ve(e: ViewError) -> EngineError {
    let code = if e.code == "INVALID_ARGS" { "INVALID_ARGS" } else { "INTERNAL" };
    EngineError::new(code, e.message).with_detail(json!({"viewOp": e.op}))
}
fn j<T: Serialize>(v: T) -> R<Value> {
    serde_json::to_value(v).map_err(|e| {
        let mut x = EngineError::new("INTERNAL", "cannot serialize a view");
        x.cause = Some(e.to_string());
        x
    })
}
fn s<'a>(a: &'a Value, k: &str) -> R<&'a str> {
    a.get(k).and_then(Value::as_str).filter(|x| !x.is_empty()).ok_or_else(|| EngineError::invalid(format!("{k} (string) is required")).with_detail(json!({"arg": k})))
}
fn so<'a>(a: &'a Value, k: &str) -> Option<&'a str> {
    a.get(k).and_then(Value::as_str)
}

/// Device zone / week start from `sync_meta` (written by `boot`).
pub fn env_of(store: &Store) -> ViewEnv {
    let (tz, fw) = store
        .with_reader(|c| Ok((crate::store::db::meta_get(c, "timeZone")?, crate::store::db::meta_get(c, "firstWeekday")?)))
        .unwrap_or((None, None));
    let tz = tz.and_then(|z| frog_domain::tz::Tz::iana(&z).ok()).unwrap_or_else(frog_domain::tz::Tz::utc);
    ViewEnv { now: store.now(), tz, first_weekday: fw.and_then(|x| x.parse().ok()).unwrap_or(0) }
}

/// Runs `f` with the refreshed snapshot (one lock; caches live in the state).
pub fn with_view<T>(store: &Store, hub: &ViewHub, f: impl FnOnce(&ViewState, &ViewEnv) -> R<T>) -> R<T> {
    let g = hub.lock(store)?;
    let env = env_of(store);
    f(&g, &env)
}

macro_rules! reg {
    ($st:expr, $hub:expr, $name:expr, |$s:ident, $a:ident, $v:ident, $env:ident| $body:expr) => {{
        let hub = $hub.clone();
        $st.register(
            $name,
            Arc::new(move |$s: &Store, $a: &Value| {
                let _ = $a;
                with_view($s, &hub, |$v, $env| {
                    let _ = $env;
                    $body
                })
            }),
        );
    }};
}
macro_rules! rows {
    ($st:expr, $name:expr, |$s:ident, $a:ident| $body:expr) => {{
        $st.register($name, Arc::new(move |$s: &Store, $a: &Value| {
            let _ = $a;
            $body
        }));
    }};
}

fn cmp_f(a: Option<f64>, b: Option<f64>) -> std::cmp::Ordering {
    a.partial_cmp(&b).unwrap_or(std::cmp::Ordering::Equal)
}

/// PR hits this one set earned: session PR events for the exercise with the set minus without it.
fn set_pr_hits(src: &dyn ViewSource, session_id: &str, block_id: &str, set_id: &str, include_warmups: bool) -> Vec<PrHit> {
    use crate::views::common::record_set;
    let Some(sess) = src.session(session_id) else { return vec![] };
    let Some(blk) = src.block(block_id) else { return vec![] };
    let ex = &blk.exercise_id;
    let ty = src.exercise(ex).map(|e| e.exercise_type.clone()).unwrap_or_else(|| "weight_reps".into());
    let mut hist: Vec<RecordsSessionInput> = vec![];
    for b in src.blocks_of_exercise(ex) {
        if b.session_id == session_id {
            continue;
        }
        let Some(s) = src.session(&b.session_id) else { continue };
        if s.started_at >= sess.started_at {
            continue;
        }
        hist.push(RecordsSessionInput { session_id: s.id.clone(), started_at: s.started_at, ended_at: s.ended_at, paused_ms: Some(s.paused_ms), exercises: vec![RecordsBlockInput { exercise_id: ex.clone(), exercise_type: ty.clone(), sets: src.sets_of_block(&b.id).into_iter().map(record_set).collect() }] });
    }
    let events = |skip: Option<&str>| {
        let mut h = hist.clone();
        let blocks: Vec<RecordsBlockInput> = src
            .blocks_of_session(session_id)
            .iter()
            .filter(|x| &x.exercise_id == ex)
            .map(|x| RecordsBlockInput { exercise_id: ex.clone(), exercise_type: ty.clone(), sets: src.sets_of_block(&x.id).into_iter().filter(|st| Some(st.id.as_str()) != skip).map(record_set).collect() })
            .collect();
        h.push(RecordsSessionInput { session_id: sess.id.clone(), started_at: sess.started_at, ended_at: sess.ended_at, paused_ms: Some(sess.paused_ms), exercises: blocks });
        compute_records(&h, RecordsOptions { include_warmups }).events.into_iter().filter(|e| e.session_id == session_id).collect::<Vec<_>>()
    };
    let with = events(None);
    let without = events(Some(set_id));
    let mut out = vec![];
    for ev in with {
        if without.iter().any(|w| w.pr_type == ev.pr_type && w.value == ev.value) {
            continue;
        }
        let Some(k) = pr_kind(ev.pr_type) else { continue };
        let is_w = matches!(ev.pr_type, PrType::HeaviestWeight | PrType::BestE1rm);
        out.push(PrHit { kind: k.into(), label: ev.pr_type.label().into(), value_kg: if is_w { Some(ev.value) } else { None }, reps: if k == "reps" { Some(ev.value) } else { None }, previous: ev.previous });
    }
    out
}

fn pr_kind(t: PrType) -> Option<&'static str> {
    Some(match t {
        PrType::BestE1rm => "e1rm",
        PrType::HeaviestWeight => "weight",
        PrType::BestSetReps | PrType::BestSessionReps => "reps",
        PrType::BestSetVolume | PrType::BestSessionVolume => "volume",
        _ => return None,
    })
}

fn last_note(src: &dyn ViewSource, exercise_id: &str, exclude: &str) -> Option<String> {
    let mut c: Vec<_> = src.blocks_of_exercise(exercise_id).into_iter().filter(|b| b.id != exclude && b.note.is_some()).collect();
    c.sort_by(|a, b| b.created_at.cmp(&a.created_at).then(b.id.cmp(&a.id)));
    c.first().and_then(|b| b.note.clone())
}

fn catalog_rows(st: &Store) -> R<Vec<crate::store::Row>> {
    st.find(&RowQuery::table("machine_catalog"))
}

pub fn register(store: &Arc<Store>) -> Arc<ViewHub> {
    let hub = ViewHub::new();
    hub.attach(store);
    let st: &Store = store;

    // ── views ──
    reg!(st, hub, "today.get", |_s, _a, v, env| j(today::get(&v.src, &v.hist, &v.today, env).map_err(ve)?));
    reg!(st, hub, "session.get", |_s, a, v, env| j(session::get(&v.src, env, s(a, "sessionId")?).map_err(ve)?));
    reg!(st, hub, "session.active", |_s, _a, v, _env| j(session::active(&v.src)));
    reg!(st, hub, "session.spotlight", |_s, a, v, env| j(session::spotlight(&v.src, env, s(a, "sessionExerciseId")?).map_err(ve)?));
    reg!(st, hub, "session.summary", |_s, a, v, env| j(session::summary(&v.src, env, s(a, "sessionId")?).map_err(ve)?));
    reg!(st, hub, "history.page", |_s, a, v, _env| {
        let limit = a.get("limit").and_then(Value::as_u64).map(|n| n as usize);
        j(history::page(&v.src, &v.hist, so(a, "cursor"), limit).map_err(ve)?)
    });
    reg!(st, hub, "history.detail", |_s, a, v, _env| j(history::detail(&v.src, &v.hist, s(a, "sessionId")?).map_err(ve)?));
    reg!(st, hub, "history.calendar", |_s, a, v, env| j(history::calendar(&v.src, env, s(a, "month")?).map_err(ve)?));
    reg!(st, hub, "progress.get", |_s, a, v, env| j(progress::get_with(&v.prog, &v.src, env, s(a, "segment")?, so(a, "range").unwrap_or("12w")).map_err(ve)?));
    reg!(st, hub, "findings.get", |_s, _a, v, env| j(progress::findings_with(&v.prog, &v.src, env).map_err(ve)?));
    reg!(st, hub, "records.get", |_s, a, v, env| j(progress::records_with(&v.prog, &v.src, env, a.get("limit").and_then(Value::as_u64).map(|n| n as usize)).map_err(ve)?));
    reg!(st, hub, "stats.get", |_s, a, v, env| j(stats::get(&v.prog, &v.src, env, a.get("weekOffset").and_then(Value::as_i64).unwrap_or(0)).map_err(ve)?));
    reg!(st, hub, "report.monthly", |_s, a, v, env| j(reports::monthly_with(&v.prog, &v.src, env, s(a, "month")?).map_err(ve)?));
    reg!(st, hub, "report.year", |_s, a, v, env| {
        let y = a.get("year").and_then(Value::as_i64).ok_or_else(|| EngineError::invalid("year (number) is required"))?;
        j(reports::year_with(&v.prog, &v.src, env, y).map_err(ve)?)
    });
    reg!(st, hub, "exercise.list", |_s, a, v, env| {
        let f: exercise::ExerciseListFilter = serde_json::from_value(a.get("filter").cloned().unwrap_or(json!({}))).map_err(EngineError::from)?;
        j(exercise::list(&v.src, env, &f).map_err(ve)?)
    });
    reg!(st, hub, "exercise.detail", |_s, a, v, env| j(exercise::detail_with(&v.prog, &v.src, env, s(a, "id")?).map_err(ve)?));
    reg!(st, hub, "exercise.recentIds", |_s, a, v, env| j(exercise::recent_ids(&v.src, env, a.get("days").and_then(Value::as_i64).unwrap_or(30))));
    reg!(st, hub, "exercise.ghost", |_s, a, v, _env| j(session::ghost(&v.src, s(a, "exerciseId")?, so(a, "excludeSessionExerciseId").unwrap_or(""), so(a, "routineId"))));
    reg!(st, hub, "exercise.lastNote", |_s, a, v, _env| Ok(last_note(&v.src, s(a, "exerciseId")?, so(a, "excludeSessionExerciseId").unwrap_or("")).map_or(Value::Null, Value::from)));
    reg!(st, hub, "routine.list", |_s, _a, v, _env| {
        let last = frog_domain::domain::plan::last_performed_by_routine(&v.src.sessions().iter().map(|x| frog_domain::domain::plan::PlanHistoryEntry { routine_id: x.routine_id.clone(), ended_at: x.ended_at.map(|e| e as f64) }).collect::<Vec<_>>());
        let mut rts: Vec<_> = v.src.routines().iter().collect();
        rts.sort_by(|a, b| a.position.cmp(&b.position).then(a.created_at.cmp(&b.created_at)));
        let out: Vec<Value> = rts
            .into_iter()
            .map(|r| {
                let res = v.src.routine_exercises_of(&r.id);
                let sets: usize = res.iter().map(|re| v.src.routine_sets_of(&re.id).len()).sum();
                let names: Vec<String> = res.iter().map(|re| v.src.exercise(&re.exercise_id).map(|e| e.name.clone()).unwrap_or_default()).collect();
                json!({"routine": r, "exerciseCount": res.len(), "setCount": sets, "exerciseNames": names, "lastPerformedAt": last.get(&r.id).map(|x| *x as i64)})
            })
            .collect();
        Ok(Value::Array(out))
    });
    reg!(st, hub, "routine.detail", |_s, a, v, _env| {
        let id = s(a, "routineId")?;
        let Some(r) = v.src.routines().iter().find(|r| r.id == id) else { return Ok(Value::Null) };
        let exs: Vec<Value> = v
            .src
            .routine_exercises_of(id)
            .into_iter()
            .map(|re| {
                let mut o = serde_json::to_value(re).unwrap_or(Value::Null);
                o["exerciseName"] = json!(v.src.exercise(&re.exercise_id).map(|e| e.name.clone()).unwrap_or_default());
                o["sets"] = json!(v.src.routine_sets_of(&re.id));
                o
            })
            .collect();
        Ok(json!({"routine": r, "exercises": exs}))
    });
    reg!(st, hub, "routine.folders", |_s, _a, v, _env| {
        let mut f: Vec<_> = v.src.routine_folders().iter().collect();
        f.sort_by(|a, b| a.position.cmp(&b.position).then(a.id.cmp(&b.id)));
        j(f)
    });
    reg!(st, hub, "program.list", |_s, _a, v, _env| {
        let mut p: Vec<_> = v.src.programs().iter().collect();
        p.sort_by(|a, b| b.created_at.cmp(&a.created_at));
        j(p)
    });
    reg!(st, hub, "program.active", |_s, _a, v, _env| {
        let mut p: Vec<_> = v.src.programs().iter().filter(|p| p.active).collect();
        p.sort_by(|a, b| b.created_at.cmp(&a.created_at));
        j(p.first())
    });
    reg!(st, hub, "trainer.get", |_s, _a, v, env| {
        let mut p: Vec<_> = v.src.programs().iter().filter(|p| p.active).collect();
        p.sort_by(|a, b| b.created_at.cmp(&a.created_at));
        let prog = p.first().copied();
        let folder = prog.and_then(|p| p.folder_id.as_deref()).and_then(|f| v.src.routine_folders().iter().find(|x| x.id == f));
        let t = today::get(&v.src, &v.hist, &v.today, env).map_err(ve)?;
        let schedule: Vec<Value> = prog
            .and_then(|p| p.config.as_ref())
            .and_then(|c| c.get("answers")?.get("schedule")?.get("days")?.as_array().cloned())
            .unwrap_or_default()
            .into_iter()
            .filter_map(|d| d.as_i64())
            .map(|d| {
                let names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
                let label = names.get(d as usize).copied().unwrap_or("");
                json!({"weekday": d, "routineId": null, "label": label})
            })
            .collect();
        let next = t.suggestion.as_ref().map(|s| json!({"routineId": s.routine_id, "routineName": s.routine_name}));
        let overload: Vec<Value> = t.coach_cards.iter().filter_map(|c| Some(json!({"exerciseId": c.exercise_id.clone()?, "exerciseName": v.src.exercise(c.exercise_id.as_deref()?).map(|e| e.name.clone()).unwrap_or_default(), "suggestion": c.title, "ruleId": c.rule_id}))).collect();
        Ok(json!({"program": prog, "folder": folder, "schedule": schedule, "next": next, "overload": overload, "alternatives": [], "routines": super::plan::trainer_routines(v), "report": prog.map(|p| progress_report(v, env, p.created_at))}))
    });
    reg!(st, hub, "share.card", |_s, a, v, env| {
        let kind = s(a, "kind")?;
        match kind {
            "session" => {
                let sid = s(a, "id")?;
                let sm = session::summary(&v.src, env, sid).map_err(ve)?.ok_or_else(|| EngineError::not_found("sessions", sid))?;
                let title = v.src.session(sid).and_then(|x| x.title.clone()).unwrap_or_else(|| "Workout".into());
                Ok(json!({"kind": "session", "title": title, "lines": sm.prs.iter().map(|p| format!("{}: {}", p.exercise_name, p.hit.label)).collect::<Vec<_>>(),
                    "stats": [{"label": "Sets", "value": sm.set_count.to_string()}, {"label": "Volume kg", "value": frog_domain::jsmath::num_to_string(sm.volume_kg.round())}, {"label": "Minutes", "value": (sm.duration_ms / 60_000).to_string()}]}))
            }
            "records" => {
                let r = progress::records_with(&v.prog, &v.src, env, Some(5)).map_err(ve)?;
                Ok(json!({"kind": "records", "title": "Records", "lines": r.recent.iter().map(|x| x.exercise_name.clone()).collect::<Vec<_>>(), "stats": [{"label": "Records", "value": r.total.to_string()}]}))
            }
            _ => {
                let bw = crate::views::common::latest_bodyweight(&v.src);
                Ok(json!({"kind": "measures", "title": "Measures", "lines": [], "stats": bw.map(|b| vec![json!({"label": "Bodyweight kg", "value": frog_domain::jsmath::num_to_string(b)})]).unwrap_or_default()}))
            }
        }
    });

    // ── set.log.result / session.summary consumers (called by store write methods) ──
    reg!(st, hub, "set.log.result", |_s, a, v, env| {
        let set = a.get("set").and_then(Value::as_object).ok_or_else(|| EngineError::invalid("set (object) is required"))?;
        let seid = s(a, "sessionExerciseId")?;
        let sid = v.src.block(seid).map(|b| b.session_id.clone()).ok_or_else(|| EngineError::not_found("session_exercises", seid))?;
        let spot = session::spotlight(&v.src, env, seid).map_err(ve)?.ok_or_else(|| EngineError::not_found("session_exercises", seid))?;
        let block = spot.block;
        let set_id = set.get("id").and_then(Value::as_str).unwrap_or_default();
        let inc = crate::views::common::include_warmups(&v.src);
        let pr = set_pr_hits(&v.src, &sid, seid, set_id, inc);
        let blocks = v.src.blocks_of_session(&sid);
        let idx = blocks.iter().position(|b| b.id == seid).unwrap_or(0) as i64;
        let (done, of) = (block.prefill.done, block.prefill.of.unwrap_or(1));
        let next = if done < of { json!({"kind": "same", "blockIndex": idx}) } else if (idx as usize) + 1 < blocks.len() { json!({"kind": "block", "blockIndex": idx + 1}) } else { json!({"kind": "done", "blockIndex": idx}) };
        Ok(json!({"block": j(&block)?, "pr": pr, "next": next}))
    });

    // ── pure domain reads ──
    rows!(st, "warmup.plan", |_s, a| {
        use frog_domain::domain::warmup::{warmup_plan, WarmupRole, WarmupStep};
        let w = a.get("workingWeightKg").and_then(Value::as_f64).ok_or_else(|| EngineError::invalid("workingWeightKg (number) is required").with_detail(json!({"arg": "workingWeightKg"})))?;
        let role: WarmupRole = match a.get("role") {
            None | Some(Value::Null) => WarmupRole::FirstHeavy,
            Some(r) => serde_json::from_value(r.clone()).map_err(|_| EngineError::invalid("role must be first_heavy|later_main|isolation").with_detail(json!({"arg": "role"})))?,
        };
        let method: Option<Vec<WarmupStep>> = match a.get("method") {
            None | Some(Value::Null) => None,
            Some(m) => Some(serde_json::from_value(m.clone()).map_err(|_| EngineError::invalid("method must be [{pct,reps}]").with_detail(json!({"arg": "method"})))?),
        };
        j(warmup_plan(w, role, method.as_deref(), None, so(a, "equipment")))
    });
    rows!(st, "voice.parse", |_s, a| {
        let text = a.get("text").and_then(Value::as_str).ok_or_else(|| EngineError::invalid("text (string) is required").with_detail(json!({"arg": "text"})))?;
        let unit = match so(a, "defaultUnit") {
            Some("kg") => frog_domain::domain::units::WeightUnit::Kg,
            Some("lb") => frog_domain::domain::units::WeightUnit::Lb,
            _ => return Err(EngineError::invalid("defaultUnit must be kg|lb").with_detail(json!({"arg": "defaultUnit"}))),
        };
        j(frog_domain::domain::voice_parse::parse_set_utterance(text, unit))
    });

    // ── plain row reads ──
    // a built-in the user has their own copy of opens the copy (one lift, see MemSource::merge_copies)
    reg!(st, hub, "exercise.get", |s_, a, v, _env| {
        let id = s(a, "id")?;
        let e = v.src.exercise(id);
        let Some(mut r) = s_.get_live("exercises", e.map_or(id, |e| e.id.as_str()))? else { return Ok(Value::Null) };
        if let Some(e) = e {
            r.insert("notes".into(), json!(e.notes)); // may come from an older copy
            r.insert("machineId".into(), json!(e.machine_id));
        }
        Ok(Value::Object(r))
    });
    rows!(st, "exercise.favorites", |s_, _a| Ok(Value::Array(s_.find(&RowQuery::table("exercise_favorites"))?.into_iter().map(Value::Object).collect())));
    rows!(st, "exercise.prefs", |s_, _a| Ok(Value::Array(s_.find(&RowQuery::table("exercise_prefs"))?.into_iter().map(Value::Object).collect())));
    rows!(st, "machine.list", |s_, _a| {
        let mut r = s_.find(&RowQuery::table("machines").asc("name"))?;
        r.sort_by(|a, b| a["name"].as_str().unwrap_or("").to_lowercase().cmp(&b["name"].as_str().unwrap_or("").to_lowercase()));
        Ok(Value::Array(r.into_iter().map(Value::Object).collect()))
    });
    rows!(st, "machine.catalogSearch", |s_, a| {
        let q = so(a, "query").unwrap_or("").trim().to_lowercase();
        let terms: Vec<&str> = q.split_whitespace().collect();
        let cat = so(a, "category");
        let limit = a.get("limit").and_then(Value::as_u64).unwrap_or(50) as usize;
        let mut hits: Vec<_> = catalog_rows(s_)?
            .into_iter()
            .filter(|r| cat.map_or(true, |c| r["category"].as_str() == Some(c)))
            .filter(|r| {
                let fields: Vec<String> = ["brand", "model", "category"].iter().filter_map(|k| r[*k].as_str().map(|x| x.to_lowercase())).chain(r["aliases"].as_array().into_iter().flatten().filter_map(|x| x.as_str().map(|y| y.to_lowercase()))).collect();
                terms.iter().all(|t| fields.iter().any(|f| f.contains(t)))
            })
            .collect();
        hits.sort_by(|a, b| (a["brand"].as_str().unwrap_or(""), a["model"].as_str().unwrap_or("")).cmp(&(b["brand"].as_str().unwrap_or(""), b["model"].as_str().unwrap_or(""))));
        Ok(Value::Array(hits.into_iter().take(limit).map(|r| json!({"id": r["id"], "brand": r["brand"], "model": r["model"], "category": r["category"]})).collect()))
    });
    rows!(st, "machine.catalogCategories", |s_, _a| {
        let mut c: Vec<String> = catalog_rows(s_)?.iter().filter_map(|r| r["category"].as_str().map(String::from)).collect();
        c.sort();
        c.dedup();
        Ok(json!(c))
    });
    rows!(st, "metric.list", |s_, _a| Ok(Value::Array(s_.find(&RowQuery::table("metrics"))?.into_iter().map(Value::Object).collect())));
    rows!(st, "condition.list", |s_, _a| Ok(Value::Array(s_.find(&RowQuery::table("tracked_conditions").asc("position"))?.into_iter().map(Value::Object).collect())));
    rows!(st, "coach.events", |s_, a| {
        let mut q = RowQuery::table("coach_events").desc("createdAt");
        if let Some(r) = so(a, "ruleId") {
            q = q.eq("ruleId", r);
        }
        if let Some(since) = a.get("since").and_then(Value::as_f64) {
            q = q.gte("createdAt", since);
        }
        if let Some(n) = a.get("limit").and_then(Value::as_u64) {
            q = q.limit(n as usize);
        }
        Ok(Value::Array(s_.find(&q)?.into_iter().map(Value::Object).collect()))
    });
    rows!(st, "prefs.get", |s_, _a| Ok(s_.find(&RowQuery::table("user_prefs").limit(1))?.into_iter().next().map_or(Value::Null, Value::Object)));
    rows!(st, "measure.list", |s_, _a| {
        let mut r = s_.find(&RowQuery::table("measurements").desc("measuredOn"))?;
        r.sort_by(|a, b| b["measuredOn"].as_str().cmp(&a["measuredOn"].as_str()).then(a["id"].as_str().cmp(&b["id"].as_str())));
        Ok(Value::Array(r.into_iter().map(Value::Object).collect()))
    });
    rows!(st, "measure.latestBodyweight", |s_, a| {
        let on_or_before = so(a, "onOrBefore");
        let r = s_.find(&RowQuery::table("measurements").desc("measuredOn"))?;
        Ok(r.into_iter().filter(|m| on_or_before.map_or(true, |d| m["measuredOn"].as_str().map_or(false, |x| x <= d))).find(|m| m["bodyweightKg"].as_f64().is_some()).map_or(Value::Null, |m| m["bodyweightKg"].clone()))
    });
    rows!(st, "media.sessionList", |s_, a| Ok(Value::Array(s_.find(&RowQuery::table("session_media").eq("sessionId", s(a, "sessionId")?).asc("position"))?.into_iter().map(Value::Object).collect())));
    rows!(st, "media.recent", |s_, a| {
        let n = a.get("limit").and_then(Value::as_u64).unwrap_or(30) as usize;
        Ok(Value::Array(s_.find(&RowQuery::table("session_media").desc("createdAt").limit(n))?.into_iter().map(Value::Object).collect()))
    });
    rows!(st, "export.all", |s_, _a| {
        let mut t = Map::new();
        for (k, table) in [("exercises", "exercises"), ("machines", "machines"), ("metrics", "metrics"), ("sessions", "sessions"), ("sessionExercises", "session_exercises"), ("setLogs", "set_logs"), ("measurements", "measurements"), ("routineFolders", "routine_folders"), ("routines", "routines"), ("routineExercises", "routine_exercises"), ("routineSets", "routine_sets")] {
            t.insert(k.into(), Value::Array(s_.find(&RowQuery::table(table))?.into_iter().map(Value::Object).collect()));
        }
        Ok(frog_domain::export::build_export_bundle(&t, s_.now()))
    });
    rows!(st, "media.url", |s_, a| {
        let p = s(a, "path")?;
        if p.contains("..") || p.contains('/') {
            return Ok(Value::Null);
        }
        // `local:<name>` = not uploaded yet; a storage id is served from the download/upload cache (`media.fetch` fills it).
        let n = match p.strip_prefix("local:") {
            Some(n) => n.to_string(),
            None => format!("s_{}", p.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-').collect::<String>()),
        };
        let f = s_.dir.join("files").join(n);
        Ok(if f.exists() { json!(format!("file://{}", f.display())) } else { Value::Null })
    });
    rows!(st, "token.list", |s_, _a| {
        let v = s_.with_reader(|c| crate::store::db::meta_get(c, "apiTokens"))?;
        Ok(v.and_then(|x| serde_json::from_str::<Value>(&x).ok()).unwrap_or_else(|| json!([])))
    });
    super::plan::register(store, &hub);
    hub
}

/// Web trainer "Progress report": totals since the program started, 8-week consistency, sets per region over the last 7 days,
/// and per-exercise progressing/maintaining flags across the program's routines.
fn progress_report(v: &ViewState, env: &ViewEnv, since: i64) -> Value {
    use frog_domain::stats::aggregate::{distribution_between, weekly_consistency, StatsOptions, DAY};
    let h = v.prog.hist(&v.src);
    let o = StatsOptions { now: env.now, include_warmups: crate::views::common::include_warmups(&v.src), first_weekday: env.first_weekday };
    let bw = crate::views::common::latest_bodyweight(&v.src);
    let totals = distribution_between(&h.history, &h.muscles, since, env.now + 1, o, bw).totals;
    let week = distribution_between(&h.history, &h.muscles, env.now - 7 * DAY, env.now + 1, o, bw);
    let regions: Vec<Value> = week.region_sets.entries().iter().filter(|(_, n)| *n > 0.0)
        .map(|(r, n)| json!({"region": serde_json::to_value(r).ok().and_then(|x| x.as_str().map(String::from)).unwrap_or_default(), "label": frog_domain::domain::anatomy::muscle_region_label(*r), "sets": n})).collect();
    let consistency: Vec<Value> = weekly_consistency(&h.history, 8, o, &env.tz).into_iter().map(|w| json!({"weekStart": w.week_start, "sessions": w.sessions})).collect();
    let rank = |s: &str| match s { "progressing" => 2, "maintaining" => 1, _ => 0 };
    let mut flags: Vec<(String, String, String)> = vec![];
    for r in super::plan::trainer_routines(v).as_array().into_iter().flatten() {
        for e in r["exercises"].as_array().into_iter().flatten() {
            let (id, st) = (e["exerciseId"].as_str().unwrap_or("").to_string(), e["status"].as_str().unwrap_or("no_data").to_string());
            match flags.iter_mut().find(|f| f.0 == id) {
                Some(f) => { if rank(&st) > rank(&f.2) { f.2 = st; } }
                None => flags.push((id, e["name"].as_str().unwrap_or("").to_string(), st)),
            }
        }
    }
    flags.sort_by(|a, b| rank(&b.2).cmp(&rank(&a.2)));
    json!({
        "totals": {"workouts": totals.workouts, "durationMs": totals.duration_ms, "volumeKg": totals.volume_kg, "sets": totals.sets},
        "consistency": consistency, "regionSets": regions,
        "exerciseFlags": flags.into_iter().map(|(id, name, status)| json!({"exerciseId": id, "name": name, "status": status})).collect::<Vec<_>>(),
    })
}
