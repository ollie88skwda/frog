//! Port of stats/monthly-report.ts.
use super::aggregate::*;
use super::month_start;
use crate::domain::streak::{civil, local_date_key};
use crate::records::records::{compute_records, RecordsOptions};
use crate::records::types::{PrEvent, RecordsSessionInput};
use crate::tz::Tz;
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MonthlyReport {
    pub year: i64,
    pub month: i64,
    pub totals: DistributionTotals,
    pub distribution: Distribution,
    pub previous: Distribution,
    pub pr_events: Vec<PrEvent>,
    pub workout_days: Vec<String>,
    pub top_exercises: Vec<MainExercise>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct YearMonth {
    pub year: i64,
    pub month: i64,
}

pub fn reportable_months(history: &[RecordsSessionInput], tz: &Tz) -> Vec<YearMonth> {
    let mut out: Vec<YearMonth> = Vec::new();
    for s in history {
        let (y, m, _) = civil(tz.local_day(s.started_at));
        let ym = YearMonth { year: y, month: m - 1 };
        if !out.contains(&ym) {
            out.push(ym);
        }
    }
    out.sort_by(|a, b| b.year.cmp(&a.year).then(b.month.cmp(&a.month)));
    out
}

pub fn monthly_report(history: &[RecordsSessionInput], muscles: &MuscleByExercise, year: i64, month: i64, opts: StatsOptions, bodyweight_kg: Option<f64>, tz: &Tz) -> MonthlyReport {
    let from = month_start(year, month, tz);
    let to = month_start(year, month + 1, tz);
    let prev_from = month_start(year, month - 1, tz);
    let distribution = distribution_between(history, muscles, from, to, opts, bodyweight_kg);
    let previous = distribution_between(history, muscles, prev_from, from, opts, bodyweight_kg);
    let events = compute_records(history, RecordsOptions { include_warmups: opts.include_warmups }).events;
    let pr_events = events.into_iter().filter(|e| e.at >= from && e.at < to).collect();
    let days: BTreeSet<String> = history.iter().filter(|s| s.started_at >= from && s.started_at < to).map(|s| local_date_key(s.started_at, tz)).collect();
    let month_opts = StatsOptions { now: to - 1, ..opts };
    let top_exercises = main_exercises(history, StatsRange::D30, month_opts).into_iter().take(8).collect();
    MonthlyReport { year, month, totals: distribution.totals, distribution, previous, pr_events, workout_days: days.into_iter().collect(), top_exercises }
}
