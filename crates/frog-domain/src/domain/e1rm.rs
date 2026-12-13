//! Port of domain/e1rm.ts (Brzycki with RIR).
use crate::jsmath;
use serde::{Deserialize, Serialize};

pub const E1RM_MAX_TOTAL_REPS: f64 = 10.0;

/// Legacy Epley. TS `!weightKg || !reps` -> None for 0/NaN.
pub fn epley(weight_kg: f64, reps: f64) -> Option<f64> {
    if weight_kg == 0.0 || weight_kg.is_nan() || reps == 0.0 || reps.is_nan() {
        return None;
    }
    Some(weight_kg * (1.0 + reps / 30.0))
}

pub fn rir_from_rpe(rpe: f64) -> f64 {
    f64::max(0.0, 10.0 - rpe)
}

pub fn brzycki(load_kg: f64, total_reps: f64) -> Option<f64> {
    if !(load_kg > 0.0) || !(total_reps >= 1.0) || total_reps >= 37.0 {
        return None;
    }
    Some((load_kg * 36.0) / (37.0 - total_reps))
}

pub fn round_e1rm_display(kg: f64) -> f64 {
    jsmath::round(kg * 2.0) / 2.0
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct RirInput {
    pub rir: Option<f64>,
    pub rir_min: Option<f64>,
    pub rir_max: Option<f64>,
    pub rpe: Option<f64>,
}

pub fn rir_midpoint(e: Option<&RirInput>) -> Option<f64> {
    let e = e?;
    if e.rir_min.is_some() || e.rir_max.is_some() {
        let lo = e.rir_min.or(e.rir_max)?;
        let hi = e.rir_max.or(e.rir_min)?;
        return Some((lo + hi) / 2.0);
    }
    if let Some(r) = e.rir {
        return Some(r);
    }
    e.rpe.map(rir_from_rpe)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum SetE1rmQuality {
    #[serde(rename = "ok")]
    Ok,
    #[serde(rename = "assumed_rir0")]
    AssumedRir0,
    #[serde(rename = "over_10_total_reps")]
    Over10TotalReps,
    #[serde(rename = "invalid")]
    Invalid,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SetE1rm {
    pub value: Option<f64>,
    pub flagged: bool,
    pub no_rir: bool,
    pub total_reps: Option<f64>,
    pub rir_used: Option<f64>,
    pub quality: SetE1rmQuality,
    pub weight_kg: Option<f64>,
}

/// TS `effort?: number | RirInput | null`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Effort {
    Rir(f64),
    Input(RirInput),
}

pub fn e1rm_set(weight_kg: Option<f64>, reps: Option<f64>, effort: Option<&Effort>) -> SetE1rm {
    let invalid = SetE1rm {
        value: None,
        flagged: false,
        no_rir: false,
        total_reps: None,
        rir_used: None,
        quality: SetE1rmQuality::Invalid,
        weight_kg,
    };
    let (w, r) = match (weight_kg, reps) {
        (Some(w), Some(r)) if w > 0.0 && r >= 1.0 => (w, r),
        _ => return invalid,
    };
    let rir_mid = match effort {
        Some(Effort::Rir(n)) => Some(*n),
        Some(Effort::Input(i)) => rir_midpoint(Some(i)),
        None => None,
    };
    let no_rir = rir_mid.is_none();
    let rir_used = f64::max(0.0, rir_mid.unwrap_or(0.0));
    let total = r + rir_used;
    if total > E1RM_MAX_TOTAL_REPS {
        return SetE1rm {
            value: None,
            flagged: true,
            no_rir,
            total_reps: Some(total),
            rir_used: Some(rir_used),
            quality: SetE1rmQuality::Over10TotalReps,
            weight_kg,
        };
    }
    match brzycki(w, total) {
        None => SetE1rm { total_reps: Some(total), rir_used: Some(rir_used), ..invalid },
        Some(v) => SetE1rm {
            value: Some(v),
            flagged: false,
            no_rir,
            total_reps: Some(total),
            rir_used: Some(rir_used),
            quality: if no_rir { SetE1rmQuality::AssumedRir0 } else { SetE1rmQuality::Ok },
            weight_kg,
        },
    }
}

/// Stored set row: weight, reps + effort fields.
pub fn e1rm_of_set(weight_kg: Option<f64>, reps: Option<f64>, e: &RirInput) -> SetE1rm {
    e1rm_set(weight_kg, reps, Some(&Effort::Input(e.clone())))
}

pub fn session_e1rm(sets: &[SetE1rm]) -> Option<f64> {
    let mut best: Option<f64> = None;
    for s in sets {
        if let Some(v) = s.value {
            if best.map_or(true, |b| v > b) {
                best = Some(v);
            }
        }
    }
    best
}

#[cfg(test)]
mod tests {
    use super::*;
    fn near(a: f64, b: f64, d: f64) { assert!((a - b).abs() < d, "{a} vs {b}"); }
    #[test]
    fn ported_ts_cases() {
        near(brzycki(100.0, 5.0).unwrap(), 112.5, 1e-6);
        assert!(brzycki(100.0, 37.0).is_none() && brzycki(0.0, 5.0).is_none());
        let r = e1rm_set(Some(100.0), Some(8.0), Some(&Effort::Rir(2.0)));
        near(r.value.unwrap(), 133.333, 1e-3);
        assert_eq!(r.quality, SetE1rmQuality::Ok);
        let r = e1rm_set(Some(100.0), Some(9.0), Some(&Effort::Rir(2.0)));
        assert!(r.flagged && r.value.is_none() && r.quality == SetE1rmQuality::Over10TotalReps);
        let r = e1rm_set(Some(100.0), Some(5.0), None);
        assert!(r.no_rir && r.quality == SetE1rmQuality::AssumedRir0);
        let mid = Effort::Input(RirInput { rir_min: Some(1.0), rir_max: Some(2.0), ..Default::default() });
        near(e1rm_set(Some(100.0), Some(5.0), Some(&mid)).value.unwrap(), 118.03, 1e-2);
        let rpe = Effort::Input(RirInput { rpe: Some(8.0), ..Default::default() });
        near(e1rm_set(Some(100.0), Some(5.0), Some(&rpe)).value.unwrap(), 120.0, 1e-6);
        assert_eq!(e1rm_set(Some(0.0), Some(5.0), Some(&Effort::Rir(2.0))).quality, SetE1rmQuality::Invalid);
        assert_eq!(round_e1rm_display(112.26), 112.5);
        assert_eq!(round_e1rm_display(112.24), 112.0);
        assert_eq!(rir_from_rpe(11.0), 0.0);
        near(epley(100.0, 5.0).unwrap(), 116.667, 1e-3);
        assert!(epley(0.0, 5.0).is_none());
        let top = e1rm_set(Some(100.0), Some(6.0), Some(&Effort::Rir(2.0)));
        let back = e1rm_set(Some(90.0), Some(7.0), Some(&Effort::Rir(2.0)));
        near(session_e1rm(&[back, top]).unwrap(), 124.14, 1e-2);
        assert!(session_e1rm(&[e1rm_set(Some(100.0), Some(15.0), Some(&Effort::Rir(0.0)))]).is_none());
    }
}
