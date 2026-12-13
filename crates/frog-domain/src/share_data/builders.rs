//! Port of share/builders.ts (pure card builders).
use super::format::{format_hm, format_set_mmss};
use super::types::*;
use crate::domain::anatomy::{muscle_region_label, MuscleRegion};
use crate::domain::confidence::{ClaimDirection, ConfidenceLevel};
use crate::domain::exercise_types::ExerciseType;
use crate::domain::hard_sets::{fractional_hard_sets, HardSetBlock, HardSetInput, HardSetOptions};
use crate::domain::units::{format_volume, format_volume_number, format_weight, to_display_weight, unit_label, WeightUnit};
use crate::domain::volume::{count_sets, counts_for_stats, set_volume_kg, CountableSet, VolumeOptions, VolumeSet};
use crate::jsmath;
use crate::records::records::{has_set_records, top_record_pr_type};
use crate::records::types::{ExerciseRecords, PrEvent, PrType};
use crate::stats::aggregate::MuscleByExercise;
use crate::stats::monthly_report::MonthlyReport;
use crate::stats::year_review::YearReview;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

pub type Unit = WeightUnit;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DistUnit {
    Km,
    Mi,
}

fn hard_inputs(sets: &[SessionCardSet]) -> Vec<HardSetInput> {
    sets.iter().map(|s| HardSetInput { set_no: Some(s.set_no), side: s.side.clone(), set_type: Some(s.set_type.clone()), ..Default::default() }).collect()
}

pub fn session_muscle_sets(blocks: &[SessionCardBlock], muscles: &MuscleByExercise) -> BTreeMap<String, f64> {
    let hb: Vec<HardSetBlock> = blocks.iter().map(|b| HardSetBlock { targets: muscles.get(&b.exercise_id).and_then(|m| m.targets.clone()), sets: hard_inputs(&b.sets) }).collect();
    fractional_hard_sets(&hb, HardSetOptions::default()).by_muscle.into_iter().map(|(k, m)| (k, m.total)).collect()
}

struct Scored<'a> {
    block: &'a SessionCardBlock,
    set: &'a SessionCardSet,
    score: [f64; 4],
}

fn score_of(s: &SessionCardSet) -> [f64; 4] {
    [s.weight_kg.unwrap_or(-1.0), s.reps.unwrap_or(-1.0), s.duration_sec.unwrap_or(-1.0), s.distance_m.unwrap_or(-1.0)]
}

fn compare_lex(a: &[f64; 4], b: &[f64; 4]) -> f64 {
    for i in 0..4 {
        if a[i] != b[i] {
            return a[i] - b[i];
        }
    }
    0.0
}

fn pick_auto_hero_set(blocks: &[SessionCardBlock]) -> Option<Scored<'_>> {
    let mut best: Option<Scored> = None;
    for block in blocks {
        for set in &block.sets {
            let score = score_of(set);
            if best.as_ref().map_or(true, |b| compare_lex(&score, &b.score) > 0.0) {
                best = Some(Scored { block, set, score });
            }
        }
    }
    best
}

pub const HERO_DURATION_UNIT: &str = "time";

fn pos(x: Option<f64>) -> Option<f64> {
    x.filter(|v| *v > 0.0)
}

pub fn format_hero_set(block: &SessionCardBlock, set: &SessionCardSet, unit: Unit) -> ShareHero {
    let caption = Some(block.exercise_name.clone());
    if let Some(w) = pos(set.weight_kg) {
        let value = jsmath::num_to_string(to_display_weight(w, unit));
        let u = match pos(set.reps) {
            Some(r) => format!("{} × {}", unit_label(unit), jsmath::num_to_string(r)),
            None => unit_label(unit).to_string(),
        };
        return ShareHero { caption, value, unit: u };
    }
    if let Some(r) = pos(set.reps) {
        return ShareHero { caption, value: jsmath::num_to_string(r), unit: if r == 1.0 { "rep" } else { "reps" }.to_string() };
    }
    if let Some(d) = pos(set.duration_sec) {
        return ShareHero { caption, value: format_set_mmss(d), unit: HERO_DURATION_UNIT.to_string() };
    }
    if let Some(d) = pos(set.distance_m) {
        return ShareHero { caption, value: jsmath::num_to_string(jsmath::round(d)), unit: "m".to_string() };
    }
    ShareHero { caption, value: "—".to_string(), unit: String::new() }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionCardInput {
    pub ordinal: f64,
    pub title: String,
    pub date: String,
    pub duration_ms: f64,
    pub blocks: Vec<SessionCardBlock>,
    pub muscles: MuscleByExercise,
    pub bodyweight_kg: Option<f64>,
    pub unit: Unit,
    pub identity: ShareIdentity,
    #[serde(default)]
    pub hero_set: Option<SessionSetRef>,
    pub include_warmups: bool,
    #[serde(default)]
    pub conditions_line: Option<String>,
}

fn countable(s: &SessionCardSet) -> CountableSet {
    CountableSet { set_no: s.set_no, side: s.side.clone(), set_type: Some(s.set_type.clone()), completed: None }
}

pub fn build_session_card(input: &SessionCardInput) -> SessionCard {
    let vopts = VolumeOptions { include_warmups: input.include_warmups };
    let counted: Vec<SessionCardBlock> = input
        .blocks
        .iter()
        .map(|b| SessionCardBlock { sets: b.sets.iter().filter(|s| counts_for_stats(Some(&s.set_type), None, vopts)).cloned().collect(), ..b.clone() })
        .collect();
    let volume_kg = counted.iter().fold(0.0, |sum, b| {
        sum + b.sets.iter().fold(0.0, |s, x| s + set_volume_kg(b.exercise_type, &VolumeSet { weight_kg: x.weight_kg, reps: x.reps, set_type: Some(x.set_type.clone()), completed: None }, input.bodyweight_kg))
    });
    let set_count: usize = counted.iter().map(|b| count_sets(&b.sets.iter().map(countable).collect::<Vec<_>>(), vopts)).sum();

    let picked = input.hero_set.as_ref().and_then(|r| {
        let block = input.blocks.iter().find(|b| b.exercise_id == r.exercise_id)?;
        let set = block.sets.iter().find(|s| s.id == r.set_id)?;
        Some(Scored { block, set, score: [0.0; 4] })
    });
    let is_auto_hero = picked.is_none();
    let auto = picked.or_else(|| pick_auto_hero_set(&input.blocks));
    let hero = match &auto {
        Some(a) => format_hero_set(a.block, a.set, input.unit),
        None => ShareHero { caption: None, value: "—".to_string(), unit: String::new() },
    };
    let hero_ref = auto.as_ref().map(|a| SessionSetRef { exercise_id: a.block.exercise_id.clone(), set_id: a.set.id.clone() });
    let support = [
        ShareStat { label: "Volume".into(), value: if volume_kg > 0.0 { format_volume(volume_kg, input.unit) } else { "—".into() } },
        ShareStat { label: "Sets".into(), value: set_count.to_string() },
        ShareStat { label: "Duration".into(), value: format_hm(input.duration_ms) },
    ];
    SessionCard {
        kind: "session",
        eyebrow: format!("Experiment #{}", jsmath::num_to_string(input.ordinal)),
        title: input.title.clone(),
        date: input.date.clone(),
        conditions_line: input.conditions_line.clone(),
        hero,
        hero_ref,
        is_auto_hero,
        support,
        muscle_sets: session_muscle_sets(&counted, &input.muscles),
        identity: input.identity.clone(),
    }
}

/// Intl-free `toFixed`-based PR value formatting (see TS `formatPrValue`).
pub fn format_pr_value(pr: PrType, v: f64, unit: Unit, dist_unit: DistUnit) -> String {
    match pr {
        PrType::HeaviestWeight | PrType::BestE1rm | PrType::BestSetVolume | PrType::BestSessionVolume => format_weight(v, unit),
        PrType::BestSetReps | PrType::BestSessionReps => format!("{} reps", jsmath::num_to_string(jsmath::round(v))),
        PrType::BestTime => format_set_mmss(v),
        PrType::LongestDistance => match dist_unit {
            DistUnit::Mi => format!("{} mi", jsmath::to_fixed(v / 1609.344, 2)),
            DistUnit::Km => format!("{} km", jsmath::to_fixed(v / 1000.0, 2)),
        },
        PrType::BestPace => {
            let per_hour = v * 3600.0;
            match dist_unit {
                DistUnit::Mi => format!("{} mi/h", jsmath::to_fixed(per_hour / 1609.344, 1)),
                DistUnit::Km => format!("{} km/h", jsmath::to_fixed(per_hour / 1000.0, 1)),
            }
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ShareClaim {
    Up,
    Down,
    Flat,
    Drop,
}
impl From<ClaimDirection> for ShareClaim {
    fn from(c: ClaimDirection) -> Self {
        match c {
            ClaimDirection::Up => ShareClaim::Up,
            ClaimDirection::Down => ShareClaim::Down,
            ClaimDirection::Flat => ShareClaim::Flat,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ShareConfidence {
    pub pct: f64,
    pub level: ConfidenceLevel,
    pub claim: ShareClaim,
}

pub fn confidence_stat(score: Option<&ShareConfidence>) -> Option<ShareStat> {
    let s = score?;
    let word = match s.claim {
        ShareClaim::Up => "up",
        ShareClaim::Down => "down",
        ShareClaim::Flat => "holding",
        ShareClaim::Drop => "dip",
    };
    Some(ShareStat { label: "Trend".into(), value: format!("{} {}%{}", word, jsmath::num_to_string(s.pct), if s.level == ConfidenceLevel::Low { " · tentative" } else { "" }) })
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PrCardInput {
    pub event: PrEvent,
    pub pr_type_label: String,
    pub exercise_name: String,
    pub unit: Unit,
    pub dist_unit: DistUnit,
    pub est_one_rm_kg: Option<f64>,
    pub sparkline: Vec<SparkPoint>,
    pub extra_pr_labels: Vec<String>,
    #[serde(default)]
    pub confidence: Option<ShareConfidence>,
    pub identity: ShareIdentity,
}

pub fn build_pr_card(input: &PrCardInput) -> PrCard {
    let (e, unit, du) = (&input.event, input.unit, input.dist_unit);
    let hero = ShareHero { caption: None, value: format_pr_value(e.pr_type, e.value, unit, du), unit: String::new() };
    let delta = e.previous.map(|p| ShareStat { label: "Δ vs previous".into(), value: format!("+{}", format_pr_value(e.pr_type, e.value - p, unit, du)) });
    let previous_best = e.previous.map(|p| ShareStat { label: "Previous best".into(), value: format_pr_value(e.pr_type, p, unit, du) });
    let est_one_rm = input.est_one_rm_kg.map(|k| ShareStat { label: "Est. 1RM".into(), value: format_weight(k, unit) });
    PrCard {
        kind: "pr",
        eyebrow: "New PR",
        exercise_name: input.exercise_name.clone(),
        pr_type_label: input.pr_type_label.clone(),
        hero,
        delta,
        previous_best,
        est_one_rm,
        sparkline: input.sparkline.clone(),
        extra_prs: input.extra_pr_labels.iter().take(3).cloned().collect(),
        confidence: confidence_stat(input.confidence.as_ref()),
        identity: input.identity.clone(),
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StreakCardInput {
    pub weeks_streak: f64,
    pub workouts_this_week: f64,
    pub volume_kg_this_week: f64,
    pub rest_days: Option<f64>,
    pub last13_weeks: Vec<bool>,
    pub unit: Unit,
    pub identity: ShareIdentity,
}

pub fn build_streak_card(input: &StreakCardInput) -> StreakCard {
    StreakCard {
        kind: "streak",
        eyebrow: "CONSISTENCY",
        hero: ShareHero { caption: None, value: jsmath::num_to_string(input.weeks_streak), unit: if input.weeks_streak == 1.0 { "week streak" } else { "weeks streak" }.to_string() },
        support: [
            ShareStat { label: "This week".into(), value: jsmath::num_to_string(input.workouts_this_week) },
            ShareStat { label: "Volume".into(), value: format_volume(input.volume_kg_this_week, input.unit) },
            ShareStat {
                label: "Rest".into(),
                value: match input.rest_days {
                    None => "—".into(),
                    Some(d) if d == 0.0 => "Trained today".into(),
                    Some(d) => format!("{}d", jsmath::num_to_string(d)),
                },
            },
        ],
        weeks: input.last13_weeks.clone(),
        identity: input.identity.clone(),
    }
}

const MONTHS: [&str; 12] = ["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"];

/// Region entries with sets > 0, sorted by sets desc (stable), first 3.
fn top_regions(r: &crate::stats::aggregate::Regions) -> Vec<(MuscleRegion, f64)> {
    let mut v: Vec<(MuscleRegion, f64)> = r.entries().into_iter().filter(|(_, s)| *s > 0.0).collect();
    v.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));
    v.truncate(3);
    v
}

pub struct MonthCardInput<'a> {
    pub report: &'a MonthlyReport,
    pub unit: Unit,
    pub top_exercise_name: Option<String>,
    pub identity: ShareIdentity,
}

pub fn build_month_card(input: &MonthCardInput) -> MonthCard {
    let report = input.report;
    let (y, m) = (report.year + report.month.div_euclid(12), report.month.rem_euclid(12));
    let w = report.totals.workouts;
    MonthCard {
        kind: "month",
        eyebrow: format!("{} {}", MONTHS.get(m as usize).copied().unwrap_or(""), y),
        hero: ShareHero { caption: None, value: w.to_string(), unit: if w == 1 { "workout" } else { "workouts" }.to_string() },
        support: [
            ShareStat { label: "Volume".into(), value: format_volume(report.totals.volume_kg, input.unit) },
            ShareStat { label: "Sets".into(), value: report.totals.sets.to_string() },
            ShareStat { label: "Hours".into(), value: jsmath::to_fixed(report.totals.duration_ms as f64 / 3_600_000.0, 1) },
        ],
        workout_days: report.workout_days.clone(),
        year: report.year,
        month: report.month,
        top_regions: top_regions(&report.distribution.region_sets).into_iter().map(|(region, sets)| RegionSets { region, sets }).collect(),
        top_exercise_name: input.top_exercise_name.clone(),
        pr_count: report.pr_events.len(),
        identity: input.identity.clone(),
    }
}

pub struct YearCardInput<'a> {
    pub review: &'a YearReview,
    pub unit: Unit,
    pub top_exercise_name: Option<String>,
    pub identity: ShareIdentity,
}

pub fn build_year_card(input: &YearCardInput) -> YearCard {
    let review = input.review;
    let mut monthly = vec![0.0; 12];
    for day in &review.workout_days {
        // `new Date("YYYY-MM-DDT00:00:00").getMonth()` == the month in the key.
        if let Some(m) = day.get(5..7).and_then(|s| s.parse::<usize>().ok()).and_then(|m| m.checked_sub(1)) {
            if let Some(slot) = monthly.get_mut(m) {
                *slot += 1.0;
            }
        }
    }
    YearCard {
        kind: "year",
        eyebrow: review.year.to_string(),
        hero: ShareHero { caption: None, value: format_volume_number(review.volume_kg, input.unit), unit: unit_label(input.unit).to_string() },
        support: [
            ShareStat { label: "Workouts".into(), value: review.workouts.to_string() },
            ShareStat { label: "Hours".into(), value: jsmath::to_fixed(review.active_ms as f64 / 3_600_000.0, 0) },
            ShareStat { label: "Longest streak".into(), value: format!("{}w", review.longest_streak_weeks) },
        ],
        monthly_workouts: monthly,
        most_productive_month: review.most_productive_month.as_ref().map(|m| m.month),
        top_exercise_name: input.top_exercise_name.clone(),
        top_region_names: review.top_regions.iter().map(|r| muscle_region_label(r.region)).collect(),
        pr_count: review.pr_events.len(),
        identity: input.identity.clone(),
    }
}

const HERO_PRIORITY: [PrType; 8] = [PrType::BestE1rm, PrType::HeaviestWeight, PrType::BestTime, PrType::BestPace, PrType::LongestDistance, PrType::BestSetReps, PrType::BestSessionVolume, PrType::BestSessionReps];
const TOP_RECORD_RANK_LABELS: [&str; 4] = ["Best", "2nd best", "3rd best", "4th best"];

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExerciseRecordsInput {
    pub exercise_name: String,
    #[serde(rename = "type")]
    pub exercise_type: ExerciseType,
    pub records: ExerciseRecords,
    pub unit: Unit,
    pub dist_unit: DistUnit,
    pub sparkline: Vec<SparkPoint>,
    #[serde(default)]
    pub confidence: Option<ShareConfidence>,
    pub identity: ShareIdentity,
}

fn type_str(t: ExerciseType) -> String {
    serde_json::to_value(t).ok().and_then(|v| v.as_str().map(String::from)).unwrap_or_default()
}

pub fn build_exercise_records_card(input: &ExerciseRecordsInput) -> Option<ExerciseRecordsCard> {
    let (rec, unit, du) = (&input.records, input.unit, input.dist_unit);
    let hero_pr = HERO_PRIORITY.iter().copied().find(|t| rec.bests.contains_key(t))?;
    let hero_entry = rec.bests.get(&hero_pr)?;
    let ts = type_str(input.exercise_type);
    let support: Vec<ShareStat> = if has_set_records(&ts) {
        // JS: Map entries sorted by key ascending (stable), first 3.
        let mut e: Vec<&(f64, crate::records::types::SetRecord)> = rec.set_records.iter().collect();
        e.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap_or(std::cmp::Ordering::Equal));
        e.into_iter().take(3).map(|(reps, r)| ShareStat { label: format!("{}RM", jsmath::num_to_string(*reps)), value: format_weight(r.weight_kg, unit) }).collect()
    } else {
        top_record_support_stats(&ts, rec, hero_pr, hero_entry.value, unit, du)
    };
    Some(ExerciseRecordsCard {
        kind: "records",
        eyebrow: "PERSONAL RECORDS",
        exercise_name: input.exercise_name.clone(),
        hero: ShareHero { caption: None, value: format_pr_value(hero_pr, hero_entry.value, unit, du), unit: String::new() },
        hero_pr_type: hero_pr,
        support,
        confidence: confidence_stat(input.confidence.as_ref()),
        sparkline: input.sparkline.clone(),
        identity: input.identity.clone(),
    })
}

fn top_record_support_stats(ts: &str, rec: &ExerciseRecords, hero_pr: PrType, hero_value: f64, unit: Unit, du: DistUnit) -> Vec<ShareStat> {
    let Some(pt) = top_record_pr_type(ts) else { return vec![] };
    let rows: Vec<&crate::records::types::TopRecord> = if hero_pr == pt { rec.top_records.iter().filter(|r| r.value < hero_value).collect() } else { rec.top_records.iter().collect() };
    let offset = rec.top_records.len() - rows.len();
    rows.into_iter()
        .take(3)
        .enumerate()
        .map(|(i, r)| ShareStat { label: TOP_RECORD_RANK_LABELS.get(i + offset).map(|s| s.to_string()).unwrap_or_else(|| format!("#{}", i + offset + 1)), value: format_pr_value(pt, r.value, unit, du) })
        .collect()
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MeasurementCardInput {
    pub metric_label: String,
    pub hero_value: String,
    pub hero_unit: String,
    #[serde(default)]
    pub change30d: Option<String>,
    #[serde(default)]
    pub change90d: Option<String>,
    pub sparkline: Vec<SparkPoint>,
    pub identity: ShareIdentity,
}

pub fn build_measurement_card(input: &MeasurementCardInput) -> MeasurementCard {
    let mut support = Vec::new();
    if let Some(v) = &input.change30d {
        support.push(ShareStat { label: "30d".into(), value: v.clone() });
    }
    if let Some(v) = &input.change90d {
        support.push(ShareStat { label: "90d".into(), value: v.clone() });
    }
    MeasurementCard { kind: "measurement", eyebrow: input.metric_label.clone(), hero: ShareHero { caption: None, value: input.hero_value.clone(), unit: input.hero_unit.clone() }, support, sparkline: input.sparkline.clone(), identity: input.identity.clone() }
}
