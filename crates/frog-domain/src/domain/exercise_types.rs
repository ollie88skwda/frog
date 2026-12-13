//! Port of domain/exercise-types.ts (measurement types, vocab labels, set-type markers).
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ExerciseType {
    WeightReps,
    BodyweightReps,
    WeightedBodyweight,
    AssistedBodyweight,
    Duration,
    WeightDuration,
    DistanceDuration,
    WeightDistance,
}

pub const EXERCISE_TYPES: [ExerciseType; 8] = [
    ExerciseType::WeightReps,
    ExerciseType::BodyweightReps,
    ExerciseType::WeightedBodyweight,
    ExerciseType::AssistedBodyweight,
    ExerciseType::Duration,
    ExerciseType::WeightDuration,
    ExerciseType::DistanceDuration,
    ExerciseType::WeightDistance,
];

pub fn exercise_type_label(t: ExerciseType) -> &'static str {
    match t {
        ExerciseType::WeightReps => "Weight & reps",
        ExerciseType::BodyweightReps => "Bodyweight reps",
        ExerciseType::WeightedBodyweight => "Weighted bodyweight",
        ExerciseType::AssistedBodyweight => "Assisted bodyweight",
        ExerciseType::Duration => "Duration",
        ExerciseType::WeightDuration => "Weight & duration",
        ExerciseType::DistanceDuration => "Distance & duration",
        ExerciseType::WeightDistance => "Weight & distance",
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct TypeFields {
    pub weight: bool,
    pub reps: bool,
    pub duration: bool,
    pub distance: bool,
}

const fn tf(weight: bool, reps: bool, duration: bool, distance: bool) -> TypeFields {
    TypeFields { weight, reps, duration, distance }
}

/// TS `TYPE_FIELDS[type]`.
pub fn type_fields(t: ExerciseType) -> TypeFields {
    match t {
        ExerciseType::WeightReps => tf(true, true, false, false),
        ExerciseType::BodyweightReps => tf(false, true, false, false),
        ExerciseType::WeightedBodyweight => tf(true, true, false, false),
        ExerciseType::AssistedBodyweight => tf(true, true, false, false),
        ExerciseType::Duration => tf(false, false, true, false),
        ExerciseType::WeightDuration => tf(true, false, true, false),
        ExerciseType::DistanceDuration => tf(false, false, true, true),
        ExerciseType::WeightDistance => tf(true, false, false, true),
    }
}

pub fn weight_label(t: ExerciseType, unit: &str) -> String {
    match t {
        ExerciseType::WeightedBodyweight => format!("+{unit}"),
        ExerciseType::AssistedBodyweight => format!("-{unit}"),
        _ => unit.to_string(),
    }
}

pub fn supports_effort(t: ExerciseType) -> bool {
    type_fields(t).reps
}

pub fn is_duration_type(t: ExerciseType) -> bool {
    type_fields(t).duration
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct CompletableSet {
    pub weight_kg: Option<f64>,
    pub reps: Option<f64>,
    pub duration_sec: Option<f64>,
    pub distance_m: Option<f64>,
}

pub fn is_completable_set(t: ExerciseType, set: &CompletableSet) -> bool {
    let f = type_fields(t);
    if f.reps && !set.reps.map_or(false, |r| r >= 1.0) {
        return false;
    }
    if f.duration && !set.duration_sec.map_or(false, |d| d > 0.0) {
        return false;
    }
    if f.distance && !set.distance_m.map_or(false, |d| d > 0.0) {
        return false;
    }
    if f.weight && set.weight_kg.is_none() {
        return false;
    }
    true
}

pub fn is_weight_required(t: ExerciseType, equipment: Option<&str>) -> bool {
    if !type_fields(t).weight {
        return false;
    }
    !(t == ExerciseType::WeightReps && equipment == Some("bodyweight"))
}

pub const EQUIPMENT_KINDS: [&str; 8] = ["barbell", "ez_bar", "dumbbell", "machine", "cable", "bodyweight", "plate", "other"];

/// TS `EQUIPMENT_LABELS` (includes legacy display-only kinds).
pub const EQUIPMENT_LABELS: [(&str, &str); 11] = [
    ("barbell", "Barbell"),
    ("ez_bar", "EZ bar"),
    ("dumbbell", "Dumbbell"),
    ("kettlebell", "Kettlebell"),
    ("machine", "Machine"),
    ("cable", "Cable"),
    ("band", "Band"),
    ("suspension", "Suspension"),
    ("bodyweight", "Bodyweight"),
    ("plate", "Plate"),
    ("other", "Other"),
];

pub fn equipment_label(kind: &str) -> Option<&'static str> {
    EQUIPMENT_LABELS.iter().find(|(k, _)| *k == kind).map(|(_, l)| *l)
}

pub fn is_bar_loaded(equipment: Option<&str>) -> bool {
    matches!(equipment, Some("barbell") | Some("ez_bar"))
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Mechanic {
    Compound,
    Isolation,
}
pub const MECHANICS: [Mechanic; 2] = [Mechanic::Compound, Mechanic::Isolation];
pub fn mechanic_label(m: Mechanic) -> &'static str {
    match m {
        Mechanic::Compound => "Compound",
        Mechanic::Isolation => "Isolation",
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum MovementPattern {
    #[serde(rename = "horizontal-push")]
    HorizontalPush,
    #[serde(rename = "vertical-push")]
    VerticalPush,
    #[serde(rename = "horizontal-pull")]
    HorizontalPull,
    #[serde(rename = "vertical-pull")]
    VerticalPull,
    #[serde(rename = "squat")]
    Squat,
    #[serde(rename = "hinge")]
    Hinge,
    #[serde(rename = "lunge")]
    Lunge,
    #[serde(rename = "carry")]
    Carry,
    #[serde(rename = "rotation")]
    Rotation,
    #[serde(rename = "isolation")]
    Isolation,
}
pub const MOVEMENT_PATTERNS: [MovementPattern; 10] = [
    MovementPattern::HorizontalPush,
    MovementPattern::VerticalPush,
    MovementPattern::HorizontalPull,
    MovementPattern::VerticalPull,
    MovementPattern::Squat,
    MovementPattern::Hinge,
    MovementPattern::Lunge,
    MovementPattern::Carry,
    MovementPattern::Rotation,
    MovementPattern::Isolation,
];
pub fn movement_pattern_label(p: MovementPattern) -> &'static str {
    match p {
        MovementPattern::HorizontalPush => "Horizontal push",
        MovementPattern::VerticalPush => "Vertical push",
        MovementPattern::HorizontalPull => "Horizontal pull",
        MovementPattern::VerticalPull => "Vertical pull",
        MovementPattern::Squat => "Squat",
        MovementPattern::Hinge => "Hinge",
        MovementPattern::Lunge => "Lunge",
        MovementPattern::Carry => "Carry",
        MovementPattern::Rotation => "Rotation",
        MovementPattern::Isolation => "Isolation",
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Laterality {
    Bilateral,
    Unilateral,
}
pub const LATERALITY: [Laterality; 2] = [Laterality::Bilateral, Laterality::Unilateral];
pub fn laterality_label(l: Laterality) -> &'static str {
    match l {
        Laterality::Bilateral => "Bilateral",
        Laterality::Unilateral => "Unilateral",
    }
}
pub fn laterality_explainer(l: Laterality) -> &'static str {
    match l {
        Laterality::Bilateral => "Both sides work together — one row per set.",
        Laterality::Unilateral => "One side at a time — each side's reps are logged separately.",
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SetType {
    Normal,
    Warmup,
    Failure,
    Drop,
}
pub const SET_TYPES: [SetType; 4] = [SetType::Normal, SetType::Warmup, SetType::Failure, SetType::Drop];
pub fn set_type_marker(s: SetType) -> &'static str {
    match s {
        SetType::Normal => "",
        SetType::Warmup => "W",
        SetType::Failure => "F",
        SetType::Drop => "D",
    }
}
pub fn set_type_label(s: SetType) -> &'static str {
    match s {
        SetType::Normal => "Normal",
        SetType::Warmup => "Warm-up",
        SetType::Failure => "Failure",
        SetType::Drop => "Drop set",
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn every_vocab_value_has_label() {
        for m in MECHANICS { assert!(!mechanic_label(m).is_empty()); }
        for p in MOVEMENT_PATTERNS { assert!(!movement_pattern_label(p).is_empty()); }
        for l in LATERALITY { assert!(!laterality_label(l).is_empty()); }
    }
    #[test]
    fn weight_required() {
        use ExerciseType::*;
        assert!(is_weight_required(WeightReps, Some("barbell")));
        assert!(is_weight_required(WeightReps, None));
        assert!(is_weight_required(WeightedBodyweight, Some("bodyweight")));
        assert!(is_weight_required(AssistedBodyweight, Some("machine")));
        assert!(!is_weight_required(BodyweightReps, Some("bodyweight")));
        assert!(!is_weight_required(WeightReps, Some("bodyweight")));
        assert!(!is_weight_required(Duration, None));
    }
}
