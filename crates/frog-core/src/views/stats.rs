//! `stats.get`: the Statistics screen (consistency bars, distribution vs prior period, a week of sets per muscle,
//! last-7-days muscles, favorite exercises). Ported from the retired website's `screens/stats.tsx` over the shared history cache.
use super::common::*;
use super::progress::Cache;
use super::source::*;
use super::types::*;
use frog_domain::domain::anatomy::{muscle_label, muscle_region_label, MuscleRegion};
use frog_domain::domain::streak::week_start;
use frog_domain::stats::aggregate::{distribution_between, main_exercises, seven_day_muscle_sets, weekly_consistency, StatsOptions, StatsRange, DAY};

pub fn get(cache: &Cache, src: &dyn ViewSource, env: &ViewEnv, week_offset: i64) -> VResult<StatsView> {
    let h = cache.hist(src);
    let o = StatsOptions { now: env.now, include_warmups: include_warmups(src), first_weekday: env.first_weekday };
    let off = week_offset.min(0);
    let ws = week_start(week_start(env.now, env.first_weekday, &env.tz) + off * 7 * DAY + DAY / 2, env.first_weekday, &env.tz);
    let we = week_start(ws + 7 * DAY + DAY / 2, env.first_weekday, &env.tz);
    let bw = latest_bodyweight(src);
    let by_muscle = |m: &std::collections::BTreeMap<String, f64>| {
        let mut v: Vec<StatsMuscle> = m.iter().filter(|(_, n)| **n > 0.0).map(|(k, n)| StatsMuscle { muscle: k.clone(), label: muscle_label(k), sets: *n }).collect();
        v.sort_by(|a, b| b.sets.partial_cmp(&a.sets).unwrap_or(std::cmp::Ordering::Equal));
        v
    };
    let week = distribution_between(&h.history, &h.muscles, ws, we, o, bw);
    let cur = distribution_between(&h.history, &h.muscles, o.now - 30 * DAY, o.now + 1, o, bw);
    let prev = distribution_between(&h.history, &h.muscles, o.now - 60 * DAY, o.now - 30 * DAY, o, bw);
    let distribution = cur.region_sets.entries().iter().zip(prev.region_sets.entries().iter())
        .filter(|((_, a), (_, b))| *a > 0.0 || *b > 0.0)
        .map(|((r, a), (_, b))| StatsRegion { region: serde_json::to_value(r).ok().and_then(|v| v.as_str().map(String::from)).unwrap_or_default(), label: muscle_region_label(*r).to_string(), sets: *a, prev_sets: *b })
        .collect();
    let _: Option<MuscleRegion> = None;
    let favorites = main_exercises(&h.history, StatsRange::All, o).into_iter().take(5).map(|m| StatsFavorite { name: h.name(&m.exercise_id), exercise_id: m.exercise_id, sessions: m.sessions }).collect();
    Ok(StatsView {
        consistency: weekly_consistency(&h.history, 12, o, &env.tz).into_iter().map(|w| StatsWeek { week_start: w.week_start, sessions: w.sessions }).collect(),
        week_offset: off, week_start: ws, week_end: we,
        week_muscles: by_muscle(&week.muscle_sets),
        last7: by_muscle(&seven_day_muscle_sets(&h.history, &h.muscles, o)),
        distribution, favorites, session_count: h.history.len() as i64,
    })
}
