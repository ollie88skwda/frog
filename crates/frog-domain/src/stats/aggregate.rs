//! Port of stats/aggregate.ts. Date logic takes an explicit `Tz` (TS used the runtime's local zone).
use crate::domain::anatomy::{region_of, MuscleRegion, MuscleTarget};
use crate::domain::exercise_types::ExerciseType;
use crate::domain::hard_sets::{credits_for, fractional_hard_sets, HardSetBlock, HardSetInput, HardSetOptions};
use crate::domain::streak::{civil, week_start};
use crate::domain::volume::{count_sets, counts_for_stats, set_volume_kg, CountableSet, VolumeOptions, VolumeSet};
use crate::records::types::{RecordsSessionInput, RecordsSetInput};
use crate::tz::Tz;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap, HashSet};

pub const DAY: i64 = 86_400_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum StatsRange {
    #[serde(rename = "30d")]
    D30,
    #[serde(rename = "3m")]
    M3,
    #[serde(rename = "1y")]
    Y1,
    #[serde(rename = "all")]
    All,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum StatsGranularity {
    Week,
    Month,
    Year,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StatsOptions {
    pub now: i64,
    pub include_warmups: bool,
    pub first_weekday: i64,
}

pub fn range_start(range: StatsRange, now: i64) -> i64 {
    match range {
        StatsRange::D30 => now - 30 * DAY,
        StatsRange::M3 => now - 91 * DAY,
        StatsRange::Y1 => now - 365 * DAY,
        StatsRange::All => 0,
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct MuscleCreditOut {
    pub muscle: String,
    pub credit: f64,
}

pub fn muscle_credits(targets: Option<&[MuscleTarget]>) -> Vec<MuscleCreditOut> {
    credits_for(targets).into_iter().map(|c| MuscleCreditOut { muscle: c.muscle, credit: c.credit }).collect()
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct MuscleInfo {
    #[serde(default)]
    pub targets: Option<Vec<MuscleTarget>>,
}
pub type MuscleByExercise = HashMap<String, MuscleInfo>;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SetsPerMuscleBucket {
    pub start: i64,
    pub counts: BTreeMap<String, f64>,
}

fn hard_input(s: &RecordsSetInput) -> HardSetInput {
    HardSetInput {
        set_no: Some(s.set_no),
        side: s.side.clone(),
        set_type: Some(s.set_type.clone()),
        completed: None,
        rir: s.rir,
        rir_min: s.rir_min,
        rir_max: s.rir_max,
        rpe: s.rpe,
    }
}

fn session_hard_sets(s: &RecordsSessionInput, muscles: &MuscleByExercise) -> crate::domain::hard_sets::FractionalResult {
    let blocks: Vec<HardSetBlock> = s
        .exercises
        .iter()
        .map(|ex| HardSetBlock { targets: muscles.get(&ex.exercise_id).and_then(|m| m.targets.clone()), sets: ex.sets.iter().map(hard_input).collect() })
        .collect();
    fractional_hard_sets(&blocks, HardSetOptions::default())
}

/// Bucket start for a timestamp at the requested granularity.
pub fn bucket_start(t: i64, granularity: StatsGranularity, first_weekday: i64, tz: &Tz) -> i64 {
    if granularity == StatsGranularity::Week {
        return week_start(t, first_weekday, tz);
    }
    let (y, m, _d) = civil(tz.local_day(t));
    let m0 = if granularity == StatsGranularity::Year { 0 } else { m - 1 };
    super::month_start(y, m0, tz)
}

pub fn sets_per_muscle(history: &[RecordsSessionInput], muscles: &MuscleByExercise, range: StatsRange, granularity: StatsGranularity, opts: StatsOptions, tz: &Tz) -> Vec<SetsPerMuscleBucket> {
    let from = range_start(range, opts.now);
    let mut buckets: BTreeMap<i64, BTreeMap<String, f64>> = BTreeMap::new();
    for s in history {
        if s.started_at < from || s.started_at > opts.now {
            continue;
        }
        let b = bucket_start(s.started_at, granularity, opts.first_weekday, tz);
        let bucket = buckets.entry(b).or_default();
        for m in session_hard_sets(s, muscles).muscles {
            *bucket.entry(m.muscle).or_insert(0.0) += m.total;
        }
    }
    buckets.into_iter().map(|(start, counts)| SetsPerMuscleBucket { start, counts }).collect()
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Regions {
    pub chest: f64,
    pub back: f64,
    pub legs: f64,
    pub shoulders: f64,
    pub arms: f64,
    pub core: f64,
}
impl Regions {
    pub fn get_mut(&mut self, r: MuscleRegion) -> &mut f64 {
        match r {
            MuscleRegion::Chest => &mut self.chest,
            MuscleRegion::Back => &mut self.back,
            MuscleRegion::Legs => &mut self.legs,
            MuscleRegion::Shoulders => &mut self.shoulders,
            MuscleRegion::Arms => &mut self.arms,
            MuscleRegion::Core => &mut self.core,
        }
    }
    /// Entries in TS object key order.
    pub fn entries(&self) -> [(MuscleRegion, f64); 6] {
        [
            (MuscleRegion::Chest, self.chest),
            (MuscleRegion::Back, self.back),
            (MuscleRegion::Legs, self.legs),
            (MuscleRegion::Shoulders, self.shoulders),
            (MuscleRegion::Arms, self.arms),
            (MuscleRegion::Core, self.core),
        ]
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DistributionTotals {
    pub workouts: i64,
    pub duration_ms: i64,
    pub volume_kg: f64,
    pub sets: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Distribution {
    pub region_volume_kg: Regions,
    pub region_sets: Regions,
    pub muscle_sets: BTreeMap<String, f64>,
    pub totals: DistributionTotals,
}

fn parse_type(s: &str) -> Option<ExerciseType> {
    serde_json::from_value(serde_json::Value::String(s.to_string())).ok()
}

fn distribution_window(history: &[RecordsSessionInput], muscles: &MuscleByExercise, from: i64, to: i64, opts: StatsOptions, bodyweight_kg: Option<f64>) -> Distribution {
    let mut region_volume_kg = Regions::default();
    let mut region_sets = Regions::default();
    let mut muscle_sets: BTreeMap<String, f64> = BTreeMap::new();
    let mut totals = DistributionTotals::default();
    let vopts = VolumeOptions { include_warmups: opts.include_warmups };
    for s in history {
        if s.started_at < from || s.started_at >= to {
            continue;
        }
        totals.workouts += 1;
        if let Some(e) = s.ended_at.filter(|e| *e != 0) {
            totals.duration_ms += (e - s.started_at - s.paused_ms.unwrap_or(0)).max(0);
        }
        for m in session_hard_sets(s, muscles).muscles {
            *muscle_sets.entry(m.muscle.clone()).or_insert(0.0) += m.total;
            if let Some(r) = region_of(&m.muscle) {
                *region_sets.get_mut(r) += m.total;
            }
        }
        for ex in &s.exercises {
            let info = muscles.get(&ex.exercise_id);
            let credits = muscle_credits(info.and_then(|i| i.targets.as_deref()));
            let countable: Vec<CountableSet> = ex.sets.iter().map(|x| CountableSet { set_no: x.set_no, side: x.side.clone(), set_type: Some(x.set_type.clone()), completed: None }).collect();
            totals.sets += count_sets(&countable, vopts) as i64;
            for set in &ex.sets {
                if !counts_for_stats(Some(&set.set_type), None, vopts) {
                    continue;
                }
                let vol = match parse_type(&ex.exercise_type) {
                    Some(t) => set_volume_kg(t, &VolumeSet { weight_kg: set.weight_kg, reps: set.reps, set_type: Some(set.set_type.clone()), completed: None }, bodyweight_kg),
                    None => f64::NAN,
                };
                totals.volume_kg += vol;
                for c in &credits {
                    if let Some(r) = region_of(&c.muscle) {
                        *region_volume_kg.get_mut(r) += vol * c.credit;
                    }
                }
            }
        }
    }
    Distribution { region_volume_kg, region_sets, muscle_sets, totals }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct DistributionCompare {
    pub current: Distribution,
    pub previous: Distribution,
}

pub fn muscle_distribution(history: &[RecordsSessionInput], muscles: &MuscleByExercise, range: StatsRange, opts: StatsOptions, bodyweight_kg: Option<f64>) -> DistributionCompare {
    let from = range_start(range, opts.now);
    let span = opts.now - from;
    let current = distribution_window(history, muscles, from, opts.now + 1, opts, bodyweight_kg);
    let previous = if range == StatsRange::All { distribution_window(history, muscles, 0, 0, opts, bodyweight_kg) } else { distribution_window(history, muscles, from - span, from, opts, bodyweight_kg) };
    DistributionCompare { current, previous }
}

pub fn distribution_between(history: &[RecordsSessionInput], muscles: &MuscleByExercise, from: i64, to: i64, opts: StatsOptions, bodyweight_kg: Option<f64>) -> Distribution {
    distribution_window(history, muscles, from, to, opts, bodyweight_kg)
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MainExercise {
    pub exercise_id: String,
    pub sessions: i64,
}

pub fn main_exercises(history: &[RecordsSessionInput], range: StatsRange, opts: StatsOptions) -> Vec<MainExercise> {
    let from = range_start(range, opts.now);
    let mut by: Vec<MainExercise> = Vec::new();
    for s in history {
        if s.started_at < from || s.started_at > opts.now {
            continue;
        }
        let mut seen: HashSet<&str> = HashSet::new();
        for ex in &s.exercises {
            if ex.sets.is_empty() || !seen.insert(ex.exercise_id.as_str()) {
                continue;
            }
            match by.iter_mut().find(|m| m.exercise_id == ex.exercise_id) {
                Some(m) => m.sessions += 1,
                None => by.push(MainExercise { exercise_id: ex.exercise_id.clone(), sessions: 1 }),
            }
        }
    }
    by.sort_by(|a, b| b.sessions.cmp(&a.sessions)); // stable, like JS
    by
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConsistencyWeek {
    pub week_start: i64,
    pub sessions: i64,
}

pub fn weekly_consistency(history: &[RecordsSessionInput], weeks: i64, opts: StatsOptions, tz: &Tz) -> Vec<ConsistencyWeek> {
    let this_week = week_start(opts.now, opts.first_weekday, tz);
    let mut out: Vec<ConsistencyWeek> = Vec::new();
    let mut i = weeks - 1;
    while i >= 0 {
        out.push(ConsistencyWeek { week_start: week_start(this_week - i * 7 * DAY + DAY / 2, opts.first_weekday, tz), sessions: 0 });
        i -= 1;
    }
    // JS Map: later duplicates overwrite the index.
    let mut index: HashMap<i64, usize> = HashMap::new();
    for (i, w) in out.iter().enumerate() {
        index.insert(w.week_start, i);
    }
    for s in history {
        let w = week_start(s.started_at, opts.first_weekday, tz);
        if let Some(i) = index.get(&w).copied() {
            if let Some(slot) = out.get_mut(i) {
                slot.sessions += 1;
            }
        }
    }
    out
}

pub fn seven_day_muscle_sets(history: &[RecordsSessionInput], muscles: &MuscleByExercise, opts: StatsOptions) -> BTreeMap<String, f64> {
    distribution_window(history, muscles, opts.now - 7 * DAY, opts.now + 1, opts, None).muscle_sets
}
