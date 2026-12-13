//! WP4 parity: progress / findings / records vs the real TS helpers (views/parity/gen_progress.ts).
use frog_core::views::progress::{self, *};
use frog_core::views::*;
use frog_domain::tz::Tz;
use serde_json::Value;
use std::path::PathBuf;

fn dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("src/views/parity/fixtures")
}
fn load(n: &str) -> Value {
    serde_json::from_str(&std::fs::read_to_string(dir().join(n)).expect(n)).unwrap()
}
fn close(a: f64, b: f64, what: &str) {
    let d = (a - b).abs();
    assert!(d <= 1e-9 || d <= 1e-9 * a.abs().max(b.abs()), "{what}: rust {a} vs ts {b}");
}
fn f(v: &Value) -> f64 {
    v.as_f64().unwrap_or(f64::NAN)
}
fn env(now: i64) -> ViewEnv {
    ViewEnv { now, tz: Tz::utc(), first_weekday: 0 }
}

#[test]
fn progress_parity() {
    let fx = load("progress.json");
    let now = fx["now"].as_i64().unwrap();
    let src = MemSource::from_json(&load("demo.UTC.json")).unwrap();
    let e = env(now);
    let cache = Cache::new();
    let h = cache.hist(&src);
    let mut checks = 0;

    // strength: per-lift series, verdict, last RIRs
    let ProgressView::Strength { lifts, .. } = progress::get_with(&cache, &src, &e, "strength", "all").unwrap() else { panic!() };
    for l in fx["lifts"].as_array().unwrap() {
        let id = l["id"].as_str().unwrap();
        let ls = lift_series(&h.history, id);
        let pts = l["points"].as_array().unwrap();
        assert_eq!(ls.points.len(), pts.len(), "points {id}");
        for (p, t) in ls.points.iter().zip(pts) {
            close(p.at, f(&t[0]), "at");
            close(p.e1rm, f(&t[1]), "e1rm");
            checks += 2;
        }
        assert_eq!(ls.sessions_logged, l["sessionsLogged"].as_i64().unwrap());
        assert_eq!(ls.flagged, l["flagged"].as_i64().unwrap());
        assert_eq!(ls.no_rir_sets, l["noRir"].as_i64().unwrap());
        let v = lift_verdict(&ls);
        assert_eq!(v.kind, l["verdict"]["kind"].as_str().unwrap(), "{id}");
        assert_eq!(verdict_word(&v), l["word"].as_str().unwrap(), "word {id}");
        if v.kind == "status" {
            assert_eq!(v.n, l["verdict"]["n"].as_i64().unwrap());
            assert_eq!(v.rough, l["verdict"]["rough"].as_bool().unwrap());
            assert_eq!(serde_json::to_value(v.state.unwrap()).unwrap(), l["verdict"]["state"]);
            match (v.delta_pct, l["verdict"]["deltaPct"].as_f64()) {
                (Some(a), Some(b)) => close(a, b, "deltaPct"),
                (None, None) => {}
                x => panic!("deltaPct {x:?}"),
            }
            match (v.score.as_ref().map(|s| s.pct), l["verdict"]["scorePct"].as_f64()) {
                (Some(a), Some(b)) => close(a, b, "scorePct"),
                (None, None) => {}
                x => panic!("score {x:?}"),
            }
            checks += 4;
        }
        let rirs = last_rirs(&h.history, id, 6);
        let exp = l["lastRirs"].as_array().unwrap();
        assert_eq!(rirs.len(), exp.len());
        for (a, b) in rirs.iter().zip(exp) {
            assert_eq!(a.is_some(), !b.is_null());
            if let Some(a) = a {
                close(*a, f(b), "rir");
            }
            checks += 1;
        }
        let row = lifts.iter().find(|r| r.exercise_id == id);
        if let Some(r) = row {
            assert_eq!(r.verdict.as_ref().unwrap().word, l["word"].as_str().unwrap());
        }
    }
    assert!(lifts.len() <= 12 && !lifts.is_empty());

    // volume windows, contributions, weekly series, confidence
    for (w, win) in [("7d", Window::D7), ("prev7d", Window::Prev7), ("4wk", Window::W4)] {
        let r = volume_rows(&h, win, now);
        let t = &fx["win"][w];
        close(r.hard_sets, f(&t["hardSets"]), "hardSets");
        close(r.no_rir_sets, f(&t["noRirSets"]), "noRir");
        close(r.unmapped, f(&t["unmapped"]), "unmapped");
        let rows = t["rows"].as_array().unwrap();
        assert_eq!(r.rows.len(), rows.len(), "rows {w}");
        for (a, b) in r.rows.iter().zip(rows) {
            assert_eq!(a.muscle, b["muscle"].as_str().unwrap());
            close(a.total, f(&b["total"]), "total");
            close(a.direct, f(&b["direct"]), "direct");
            close(a.indirect, f(&b["indirect"]), "indirect");
            close(a.no_rir_count, f(&b["noRirCount"]), "noRirCount");
            checks += 5;
        }
    }
    for (m, exp) in fx["contrib"].as_object().unwrap() {
        let c = muscle_contributions(&h, m, Window::W4, now);
        let exp = exp.as_array().unwrap();
        assert_eq!(c.len(), exp.len(), "contrib {m}");
        for (a, b) in c.iter().zip(exp) {
            assert_eq!(a.exercise_id, b["exerciseId"].as_str().unwrap());
            assert_eq!(a.kind, b["kind"].as_str().unwrap());
            close(a.sets, f(&b["sets"]), "contrib sets");
            checks += 3;
        }
        let wk = weekly_hard_sets(&h, m, now, 6);
        let exp = fx["weekly"][m].as_array().unwrap();
        assert_eq!(wk.len(), exp.len());
        for (a, b) in wk.iter().zip(exp) {
            close(*a, f(b), "weekly");
        }
        let conf = frog_domain::domain::confidence::volume_confidence(&wk, [10.0, 20.0]).map(|c| c.score.pct);
        match (conf, fx["vconf"][m].as_f64()) {
            (Some(a), Some(b)) => close(a, b, "vconf"),
            (None, None) => {}
            x => panic!("vconf {x:?}"),
        }
        checks += 1;
    }

    // effort coverage (scopes: all=range all, 90d~12w? use explicit day windows via sessions)
    let all: Vec<&_> = h.history.iter().collect();
    let (cov, n) = rir_coverage(&all);
    close(cov.unwrap(), f(&fx["scopes"]["all"]["coverage"]), "cov all");
    assert_eq!(n, fx["scopes"]["all"]["n"].as_i64().unwrap());
    let last = [h.history.last().unwrap()];
    let (cov, n) = rir_coverage(&last);
    assert_eq!(n, fx["scopes"]["last"]["n"].as_i64().unwrap());
    match (cov, fx["scopes"]["last"]["coverage"].as_f64()) {
        (Some(a), Some(b)) => close(a, b, "cov last"),
        (None, None) => {}
        x => panic!("{x:?}"),
    }

    // overview tiles
    let ProgressView::Overview { tiles, .. } = progress::get_with(&cache, &src, &e, "overview", "all").unwrap() else { panic!() };
    let t = |id: &str| tiles.iter().find(|t| t.id == id).unwrap();
    assert_eq!(t("sessions_7d").value, fx["overview"]["sessions7"].as_i64().unwrap().to_string());
    close(t("sessions_7d").delta.unwrap(), (fx["overview"]["sessions7"].as_i64().unwrap() - fx["overview"]["sessionsPrev"].as_i64().unwrap()) as f64, "sessions delta");
    assert_eq!(t("streak_weeks").value, fx["overview"]["streak"]["weeks"].as_i64().unwrap().to_string());
    close(t("hard_sets_7d").delta.unwrap(), f(&fx["win"]["7d"]["hardSets"]) - f(&fx["win"]["prev7d"]["hardSets"]), "hs delta");
    match fx["overview"]["bw"]["rate"].as_f64() {
        Some(r) => close(t("bodyweight").delta.unwrap(), r, "bw rate"),
        None => assert!(t("bodyweight").delta.is_none()),
    }
    checks += 5;

    // records
    let r = h.records();
    let exp = fx["records"]["byExercise"].as_array().unwrap();
    assert_eq!(r.by_exercise.len(), exp.len());
    for er in &r.by_exercise {
        let x = exp.iter().find(|x| x["id"] == er.exercise_id.as_str()).expect("exercise");
        let bests = x["bests"].as_object().unwrap();
        assert_eq!(bests.len(), er.bests.len());
        for (k, v) in &er.bests {
            let key = serde_json::to_value(k).unwrap();
            let b = &bests[key.as_str().unwrap()];
            close(v.value, f(&b[0]), "best");
            assert_eq!(v.session_id, b[1].as_str().unwrap());
            checks += 2;
        }
    }
    assert_eq!(r.events.len(), fx["records"]["events"].as_array().unwrap().len());
    let rv = progress::records_with(&cache, &src, &e, Some(5)).unwrap();
    assert_eq!(rv.recent.len(), 5);
    assert!(rv.recent.windows(2).all(|w| w[0].at >= w[1].at));

    // findings
    let fv = progress::findings_with(&cache, &src, &e).unwrap();
    let trends: Vec<_> = fv.findings.iter().filter(|x| x.kind == "trend").collect();
    let exp = fx["findings"]["trends"].as_array().unwrap();
    assert_eq!(trends.len(), exp.len());
    for (a, b) in trends.iter().zip(exp) {
        assert_eq!(a.exercise_id.as_deref(), b[0].as_str());
        assert_eq!(a.detail["verdict"], b[1]);
        close(f(&a.detail["pctChange"]), f(&b[2]), "pctChange");
        assert_eq!(a.sample_size, b[3].as_i64().unwrap());
        checks += 4;
    }
    let conds: Vec<_> = fv.findings.iter().filter(|x| x.kind == "condition").collect();
    let exp = fx["findings"]["conditions"].as_array().unwrap();
    assert_eq!(conds.len(), exp.len());
    for (a, b) in conds.iter().zip(exp) {
        assert_eq!(a.metric_id.as_deref(), b[0].as_str());
        close(f(&a.detail["pctDiff"]), f(&b[2]), "pctDiff");
        close(f(&a.detail["score"]["pct"]), f(&b[3]), "cond pct");
        checks += 3;
    }
    assert_eq!(fv.findings.iter().filter(|x| x.kind == "countdown").count() as i64, fx["findings"]["countdowns"].as_i64().unwrap());
    assert_eq!(fv.findings.iter().filter(|x| x.kind == "condition_countdown").count() as i64, fx["findings"]["conditionCountdowns"].as_i64().unwrap());
    let nrec: usize = fx["findings"]["recs"].as_object().unwrap().values().map(|v| v.as_array().unwrap().len()).sum();
    assert_eq!(fv.recommendations.len(), nrec);

    // coach / body / volume / effort / lab segments render
    for seg in ["lab", "volume", "effort", "body", "coach"] {
        let v = progress::get_with(&cache, &src, &e, seg, "12w").unwrap();
        assert_eq!(serde_json::to_value(&v).unwrap()["segment"], seg);
    }
    assert!(progress::get(&src, &e, "nope", "all").is_err());
    eprintln!("progress parity checks: {checks}");
}

/// C-P3: p95 on ~21k sets (demo replicated 15x with new ids and shifted times). Asserted only in --release.
#[test]
fn perf_p95_21k_sets() {
    use frog_core::views::{exercise, reports};
    use std::time::Instant;
    let mut v = load("demo.UTC.json");
    let base = v.clone();
    let now = 1_797_174_000_000i64;
    for k in 1..15 {
        for (tbl, arr) in base.as_object().unwrap() {
            if !["sessions", "sessionExercises", "setLogs"].contains(&tbl.as_str()) {
                continue;
            }
            let dst = v[tbl].as_array_mut().unwrap();
            for r in arr.as_array().unwrap() {
                let mut r = r.clone();
                let o = r.as_object_mut().unwrap();
                for key in ["id", "sessionId", "sessionExerciseId", "routineExerciseId"] {
                    if let Some(Value::String(s)) = o.get(key).cloned() {
                        if key != "routineExerciseId" { o.insert(key.into(), Value::String(format!("{s}-r{k}"))); }
                    }
                }
                if tbl == "sessions" {
                    for key in ["startedAt", "endedAt", "createdAt"] {
                        if let Some(t) = o.get(key).and_then(|x| x.as_i64()) { o.insert(key.into(), (t - k * 170 * 86_400_000).into()); }
                    }
                }
                dst.push(r);
            }
        }
    }
    let src = MemSource::from_json(&v).unwrap();
    let nsets = src.set_logs().len();
    assert!(nsets > 20_000, "sets {nsets}");
    let env = env(now);
    let cache = Cache::new();
    let ex_id = src.exercises().iter().find(|e| e.name == "Bench Press").unwrap().id.clone();
    let p95 = |f: &mut dyn FnMut()| -> f64 {
        let mut t: Vec<f64> = (0..20).map(|_| { let s = Instant::now(); f(); s.elapsed().as_secs_f64() * 1000.0 }).collect();
        t.sort_by(|a, b| a.partial_cmp(b).unwrap());
        t[18]
    };
    let mut rows = vec![];
    for seg in ["overview", "strength", "lab", "volume", "effort", "body", "coach"] {
        let cold = p95(&mut || { progress::get(&src, &env, seg, "12w").unwrap(); });
        let warm = p95(&mut || { progress::get_with(&cache, &src, &env, seg, "12w").unwrap(); });
        rows.push((format!("progress.{seg}"), cold, warm));
    }
    rows.push(("records.get".into(), p95(&mut || { progress::records(&src, &env, None).unwrap(); }), p95(&mut || { progress::records_with(&cache, &src, &env, None).unwrap(); })));
    rows.push(("findings.get".into(), p95(&mut || { progress::findings(&src, &env).unwrap(); }), p95(&mut || { progress::findings_with(&cache, &src, &env).unwrap(); })));
    rows.push(("report.monthly".into(), p95(&mut || { reports::monthly(&src, &env, "2026-11").unwrap(); }), p95(&mut || { reports::monthly_with(&cache, &src, &env, "2026-11").unwrap(); })));
    rows.push(("report.year".into(), p95(&mut || { reports::year(&src, &env, 2026).unwrap(); }), p95(&mut || { reports::year_with(&cache, &src, &env, 2026).unwrap(); })));
    rows.push(("exercise.detail".into(), p95(&mut || { exercise::detail(&src, &env, &ex_id).unwrap(); }), p95(&mut || { exercise::detail_with(&cache, &src, &env, &ex_id).unwrap(); })));
    rows.push(("exercise.list".into(), p95(&mut || { exercise::list(&src, &env, &Default::default()).unwrap(); }), 0.0));
    eprintln!("sets={nsets}");
    for (n, c, w) in &rows { eprintln!("{n:<18} cold p95 {c:8.3} ms   warm p95 {w:8.3} ms"); }
    if !cfg!(debug_assertions) {
        for (n, c, w) in &rows { assert!(*w < 4.0, "{n} warm p95 {w} ms"); let _ = c; }
    }
}
