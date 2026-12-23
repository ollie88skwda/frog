//! report.monthly / report.year (WP4 / worker C): thin mapping over frog_domain stats.
//! The frozen `MonthlyReport`/`YearReview` summary fields are derived; the full domain report is in `detail`.
use super::common::*;
use super::progress::Cache;
use super::source::*;
use super::types::*;
use frog_domain::domain::anatomy::muscle_label;
use frog_domain::stats::aggregate::StatsOptions;
use frog_domain::stats::{monthly_report::monthly_report, year_review::year_review};

fn opts(src: &dyn ViewSource, env: &ViewEnv) -> StatsOptions {
    StatsOptions { now: env.now, include_warmups: include_warmups(src), first_weekday: env.first_weekday }
}

fn top_with_sets(h: &super::progress::Hist, ids: &[(String, i64)], from: i64, to: i64, inc_warm: bool) -> Vec<TopExercise> {
    ids.iter()
        .map(|(id, _)| {
            let mut sets = 0;
            for s in h.history.iter() {
                if s.started_at < from || s.started_at >= to {
                    continue;
                }
                for b in s.exercises.iter().filter(|b| &b.exercise_id == id) {
                    sets += b.sets.iter().filter(|x| inc_warm || x.set_type != "warmup").count() as i64;
                }
            }
            TopExercise { exercise_id: id.clone(), name: h.name(id), sets }
        })
        .collect()
}

pub fn monthly(src: &dyn ViewSource, env: &ViewEnv, month: &str) -> VResult<MonthlyReport> {
    monthly_with(&Cache::new(), src, env, month)
}

pub fn monthly_with(cache: &Cache, src: &dyn ViewSource, env: &ViewEnv, month: &str) -> VResult<MonthlyReport> {
    let bad = || ViewError { code: "INVALID_ARGS", op: "report.monthly", message: format!("month {month:?} must look like YYYY-MM") };
    let (y, m) = month.split_once('-').ok_or_else(bad)?;
    let (y, m): (i64, i64) = (y.parse().map_err(|_| bad())?, m.parse().map_err(|_| bad())?);
    if !(1..=12).contains(&m) {
        return Err(bad());
    }
    let h = cache.hist(src);
    let o = opts(src, env);
    let r = monthly_report(&h.history, &h.muscles, y, m - 1, o, latest_bodyweight(src), &env.tz);
    let from = month_start(y, m - 1, &env.tz);
    let to = month_start(y, m, &env.tz);
    let ids: Vec<(String, i64)> = r.top_exercises.iter().map(|t| (t.exercise_id.clone(), t.sessions)).collect();
    let mut ms: Vec<MuscleSetsPair> = r.distribution.muscle_sets.iter().map(|(k, v)| MuscleSetsPair { muscle: k.clone(), sets: *v }).collect();
    ms.sort_by(|a, b| b.sets.partial_cmp(&a.sets).unwrap_or(std::cmp::Ordering::Equal));
    let mut narrative = vec![format!("{} workouts, {} sets", r.totals.workouts, r.totals.sets)];
    if let Some(t) = ms.first() {
        narrative.push(format!("most trained: {}", muscle_label(&t.muscle)));
    }
    if !r.pr_events.is_empty() {
        narrative.push(format!("{} new PRs", r.pr_events.len()));
    }
    Ok(MonthlyReport {
        month: month.into(), sessions: r.totals.workouts, sets: r.totals.sets, volume_kg: r.totals.volume_kg, pr_count: r.pr_events.len() as i64,
        top_exercises: top_with_sets(&h, &ids, from, to, o.include_warmups), muscle_sets: ms, narrative,
        training_days: Some(r.workout_days.clone()),
        prev_muscle_sets: Some(r.previous.muscle_sets.iter().map(|(k, v)| MuscleSetsPair { muscle: k.clone(), sets: *v }).collect()),
        trend: Some((0..6).rev().map(|i| {
            let mi = m - 1 - i; // 0-based month index relative to year y
            let (ty, tm) = (y + mi.div_euclid(12), mi.rem_euclid(12));
            let d = frog_domain::stats::aggregate::distribution_between(&h.history, &h.muscles, month_start(ty, tm, &env.tz), month_start(ty, tm + 1, &env.tz), o, latest_bodyweight(src));
            MonthTrend { month: format!("{ty}-{:02}", tm + 1), sessions: d.totals.workouts, sets: d.totals.sets, volume_kg: d.totals.volume_kg, duration_ms: d.totals.duration_ms }
        }).collect()),
        detail: serde_json::to_value(&r).ok(),
    })
}

pub fn year(src: &dyn ViewSource, env: &ViewEnv, year: i64) -> VResult<YearReview> {
    year_with(&Cache::new(), src, env, year)
}

pub fn year_with(cache: &Cache, src: &dyn ViewSource, env: &ViewEnv, year: i64) -> VResult<YearReview> {
    let h = cache.hist(src);
    if let Some(y) = h.year_out.borrow().get(&year) {
        return Ok(y.clone());
    }
    let o = opts(src, env);
    let r = year_review(&h.history, &h.muscles, year, o, latest_bodyweight(src), &env.tz);
    let from = month_start(year, 0, &env.tz);
    let to = month_start(year + 1, 0, &env.tz);
    let all = frog_domain::stats::aggregate::distribution_between(&h.history, &h.muscles, from, to, o, latest_bodyweight(src));
    let ids: Vec<(String, i64)> = r.top_exercises.iter().map(|t| (t.exercise_id.clone(), t.sessions)).collect();
    let out = YearReview {
        year, sessions: r.workouts, sets: r.sets, volume_kg: r.volume_kg, hours_trained: r.active_ms as f64 / 3_600_000.0, pr_count: r.pr_events.len() as i64,
        best_month: r.most_productive_month.as_ref().map(|m| format!("{year}-{:02}", m.month + 1)),
        top_exercises: top_with_sets(&h, &ids, from, to, o.include_warmups), streak_weeks: r.longest_streak_weeks,
        // All six regions for the body map; `detail.topRegions` stays the web's top three.
        region_sets: Some(all.region_sets.entries().iter().filter_map(|(region, sets)| serde_json::to_value(region).ok().and_then(|v| v.as_str().map(|s| MuscleSetsPair { muscle: s.to_string(), sets: *sets }))).collect()),
        detail: serde_json::to_value(&r).ok(),
    };
    h.year_out.borrow_mut().insert(year, out.clone());
    Ok(out)
}

fn month_start(year: i64, month0: i64, tz: &frog_domain::tz::Tz) -> i64 {
    let y = year + month0.div_euclid(12);
    let m = month0.rem_euclid(12);
    tz.start_of_day(super::progress::days_from_civil(y, m + 1, 1))
}
