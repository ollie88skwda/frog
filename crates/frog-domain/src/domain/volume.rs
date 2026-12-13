//! Port of domain/volume.ts.
use super::exercise_types::ExerciseType;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct VolumeSet {
    pub weight_kg: Option<f64>,
    pub reps: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub set_type: Option<String>,
    /// Only read by `session_volume_kg` (TS `VolumeSet & { completed?: boolean }`).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub completed: Option<bool>,
}

/// TS `bodyweightKg ?` truthiness: null/undefined/0/NaN -> falsy.
fn truthy(x: Option<f64>) -> Option<f64> {
    x.filter(|v| *v != 0.0 && !v.is_nan())
}

pub fn set_volume_kg(t: ExerciseType, set: &VolumeSet, bodyweight_kg: Option<f64>) -> f64 {
    let reps = set.reps.unwrap_or(0.0);
    let w = set.weight_kg.unwrap_or(0.0);
    let bw = truthy(bodyweight_kg);
    match t {
        ExerciseType::WeightReps => w * reps,
        ExerciseType::BodyweightReps => bw.map_or(0.0, |b| b * reps),
        ExerciseType::WeightedBodyweight => bw.map_or(0.0, |b| (b + w) * reps),
        ExerciseType::AssistedBodyweight => bw.map_or(0.0, |b| f64::max(0.0, b - w) * reps),
        ExerciseType::Duration | ExerciseType::WeightDuration | ExerciseType::DistanceDuration | ExerciseType::WeightDistance => 0.0,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VolumeOptions {
    pub include_warmups: bool,
}

impl VolumeOptions {
    /// TS default for `sessionVolumeKg`.
    pub const SESSION_VOLUME_DEFAULT: VolumeOptions = VolumeOptions { include_warmups: false };
    /// TS default for `countSets` / `sessionSetCount`.
    pub const COUNT_DEFAULT: VolumeOptions = VolumeOptions { include_warmups: true };
}

pub fn counts_for_stats(set_type: Option<&str>, completed: Option<bool>, opts: VolumeOptions) -> bool {
    if completed == Some(false) {
        return false;
    }
    if !opts.include_warmups && set_type == Some("warmup") {
        return false;
    }
    true
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VolumeBlock {
    pub exercise_type: ExerciseType,
    pub sets: Vec<VolumeSet>,
}

pub fn session_volume_kg(blocks: &[VolumeBlock], bodyweight_kg: Option<f64>, opts: VolumeOptions) -> f64 {
    let mut total = 0.0;
    for b in blocks {
        for s in &b.sets {
            if !counts_for_stats(s.set_type.as_deref(), s.completed, opts) {
                continue;
            }
            total += set_volume_kg(b.exercise_type, s, bodyweight_kg);
        }
    }
    total
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CountableSet {
    pub set_no: f64,
    #[serde(default)]
    pub side: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub set_type: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub completed: Option<bool>,
}

/// Generic over any row exposing `set_no` and `side`; returns groups of references' clones in input order.
pub fn group_sets_by_set_no<T: Clone>(sets: &[T], set_no: impl Fn(&T) -> f64, side_is_null: impl Fn(&T) -> bool) -> Vec<Vec<T>> {
    let mut groups: Vec<Vec<T>> = Vec::new();
    // set_no (JS Map, SameValueZero) -> group index
    let mut by_set_no: Vec<(f64, usize)> = Vec::new();
    for s in sets {
        if side_is_null(s) {
            groups.push(vec![s.clone()]);
            continue;
        }
        let k = set_no(s);
        let found = by_set_no.iter().find(|(n, _)| *n == k || (n.is_nan() && k.is_nan())).map(|(_, i)| *i);
        match found {
            Some(i) => {
                if let Some(g) = groups.get_mut(i) {
                    g.push(s.clone());
                }
            }
            None => {
                by_set_no.push((k, groups.len()));
                groups.push(vec![s.clone()]);
            }
        }
    }
    groups
}

pub fn group_countable_sets(sets: &[CountableSet]) -> Vec<Vec<CountableSet>> {
    group_sets_by_set_no(sets, |s| s.set_no, |s| s.side.is_none())
}

pub fn count_sets(sets: &[CountableSet], opts: VolumeOptions) -> usize {
    let kept: Vec<CountableSet> = sets.iter().filter(|s| counts_for_stats(s.set_type.as_deref(), s.completed, opts)).cloned().collect();
    group_countable_sets(&kept).len()
}

pub fn session_set_count(blocks: &[Vec<CountableSet>], opts: VolumeOptions) -> usize {
    blocks.iter().map(|b| count_sets(b, opts)).sum()
}

#[cfg(test)]
mod tests {
    use super::*;
    use ExerciseType::*;
    fn vs(w: Option<f64>, r: Option<f64>) -> VolumeSet { VolumeSet { weight_kg: w, reps: r, ..Default::default() } }
    #[test]
    fn set_volume() {
        assert_eq!(set_volume_kg(WeightReps, &vs(Some(100.0), Some(5.0)), Some(80.0)), 500.0);
        assert_eq!(set_volume_kg(BodyweightReps, &vs(None, Some(10.0)), Some(80.0)), 800.0);
        assert_eq!(set_volume_kg(BodyweightReps, &vs(None, Some(10.0)), None), 0.0);
        assert_eq!(set_volume_kg(WeightedBodyweight, &vs(Some(20.0), Some(5.0)), Some(80.0)), 500.0);
        assert_eq!(set_volume_kg(AssistedBodyweight, &vs(Some(30.0), Some(8.0)), Some(80.0)), 400.0);
        assert_eq!(set_volume_kg(AssistedBodyweight, &vs(Some(100.0), Some(8.0)), Some(80.0)), 0.0);
        for t in [Duration, WeightDuration, DistanceDuration, WeightDistance] {
            assert_eq!(set_volume_kg(t, &vs(Some(20.0), None), Some(80.0)), 0.0);
        }
    }
    fn blocks() -> Vec<VolumeBlock> {
        let s = |w, r, t: &str, c| VolumeSet { weight_kg: Some(w), reps: Some(r), set_type: Some(t.into()), completed: Some(c) };
        vec![VolumeBlock { exercise_type: WeightReps, sets: vec![s(60.0, 10.0, "warmup", true), s(100.0, 5.0, "normal", true), s(100.0, 5.0, "normal", false)] }]
    }
    fn cs(n: f64, side: Option<&str>, t: &str, c: bool) -> CountableSet {
        CountableSet { set_no: n, side: side.map(String::from), set_type: Some(t.into()), completed: Some(c) }
    }
    #[test]
    fn session_totals() {
        let b = blocks();
        assert_eq!(session_volume_kg(&b, None, VolumeOptions::SESSION_VOLUME_DEFAULT), 500.0);
        assert_eq!(session_volume_kg(&b, None, VolumeOptions { include_warmups: true }), 1100.0);
        let counts: Vec<CountableSet> = vec![cs(0.0, None, "warmup", true), cs(1.0, None, "normal", true), cs(2.0, None, "normal", false)];
        assert_eq!(session_set_count(&[counts.clone()], VolumeOptions::COUNT_DEFAULT), 2);
        assert_eq!(session_set_count(&[counts], VolumeOptions { include_warmups: false }), 1);
    }
    #[test]
    fn pairs() {
        let pair: Vec<CountableSet> = (0..3).flat_map(|i| [cs(i as f64, Some("left"), "normal", true), cs(i as f64, Some("right"), "normal", true)]).collect();
        assert_eq!(count_sets(&pair, VolumeOptions::COUNT_DEFAULT), 3);
        assert_eq!(count_sets(&[cs(0.0, None, "normal", true), cs(1.0, None, "normal", true)], VolumeOptions::COUNT_DEFAULT), 2);
        assert_eq!(count_sets(&[cs(0.0, Some("left"), "normal", true)], VolumeOptions::COUNT_DEFAULT), 1);
        let g = group_countable_sets(&pair);
        assert_eq!(g.len(), 3);
        assert_eq!(g[0][0].side.as_deref(), Some("left"));
        assert_eq!(g[0].len(), 2);
    }
}
