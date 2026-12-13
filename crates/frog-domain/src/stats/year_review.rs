//! Port of stats/year-review.ts.
use super::aggregate::*;
use super::month_start;
use crate::domain::anatomy::MuscleRegion;
use crate::domain::streak::{civil, compute_streak, local_date_key};
use crate::records::records::{compute_records, RecordsOptions};
use crate::records::types::{PrEvent, RecordsSessionInput};
use crate::tz::Tz;
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct MostProductiveMonth {
    pub month: i64,
    pub workouts: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct TopRegion {
    pub region: MuscleRegion,
    pub sets: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct YearReview {
    pub year: i64,
    pub workouts: i64,
    pub active_ms: i64,
    pub volume_kg: f64,
    pub sets: i64,
    pub most_productive_month: Option<MostProductiveMonth>,
    pub top_regions: Vec<TopRegion>,
    pub top_exercises: Vec<MainExercise>,
    pub pr_events: Vec<PrEvent>,
    pub longest_streak_weeks: i64,
    pub workout_days: Vec<String>,
}

pub fn year_review(history: &[RecordsSessionInput], muscles: &MuscleByExercise, year: i64, opts: StatsOptions, bodyweight_kg: Option<f64>, tz: &Tz) -> YearReview {
    let from = month_start(year, 0, tz);
    let to = month_start(year + 1, 0, tz);
    let in_year: Vec<&RecordsSessionInput> = history.iter().filter(|s| s.started_at >= from && s.started_at < to).collect();
    let dist = distribution_between(history, muscles, from, to, opts, bodyweight_kg);

    let mut by_month: Vec<(i64, i64)> = Vec::new();
    for s in &in_year {
        let m = civil(tz.local_day(s.started_at)).1 - 1;
        match by_month.iter_mut().find(|(k, _)| *k == m) {
            Some(e) => e.1 += 1,
            None => by_month.push((m, 1)),
        }
    }
    by_month.sort_by(|a, b| b.1.cmp(&a.1));
    let most_productive_month = by_month.first().map(|(month, workouts)| MostProductiveMonth { month: *month, workouts: *workouts });

    let mut regions: Vec<TopRegion> = dist.region_sets.entries().iter().map(|(r, s)| TopRegion { region: *r, sets: *s }).filter(|r| r.sets > 0.0).collect();
    regions.sort_by(|a, b| b.sets.partial_cmp(&a.sets).unwrap_or(std::cmp::Ordering::Equal));
    regions.truncate(3);

    let year_opts = StatsOptions { now: opts.now.min(to - 1), ..opts };
    let top_exercises = main_exercises(history, StatsRange::Y1, year_opts).into_iter().take(5).collect();
    let events = compute_records(history, RecordsOptions { include_warmups: opts.include_warmups }).events;
    let pr_events = events.into_iter().filter(|e| e.at >= from && e.at < to).collect();

    let all_starts: Vec<i64> = history.iter().map(|s| s.started_at).collect();
    let mut longest = 0;
    for s in &in_year {
        let t = s.started_at;
        let upto: Vec<i64> = all_starts.iter().copied().filter(|x| *x <= t).collect();
        let r = compute_streak(&upto, opts.first_weekday, t, tz);
        if r.weeks > longest {
            longest = r.weeks;
        }
    }
    let days: BTreeSet<String> = in_year.iter().map(|s| local_date_key(s.started_at, tz)).collect();
    YearReview {
        year,
        workouts: dist.totals.workouts,
        active_ms: dist.totals.duration_ms,
        volume_kg: dist.totals.volume_kg,
        sets: dist.totals.sets,
        most_productive_month,
        top_regions: regions,
        top_exercises,
        pr_events,
        longest_streak_weeks: longest,
        workout_days: days.into_iter().collect(),
    }
}
