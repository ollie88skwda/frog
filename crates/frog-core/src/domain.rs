//! Ports of packages/core/src/domain/{units,e1rm}.ts. Keep semantics identical;
//! tests/parity.rs mirrors the TS cases in e1rm.test.ts and units.test.ts.

pub const KG_PER_LB: f64 = 0.45359237;
pub const E1RM_MAX_TOTAL_REPS: f64 = 10.0;

#[derive(Debug, Clone, Copy, PartialEq, Eq, uniffi::Enum)]
pub enum WeightUnit {
    Kg,
    Lb,
}

#[uniffi::export]
pub fn lb_to_kg(lb: f64) -> f64 {
    lb * KG_PER_LB
}

#[uniffi::export]
pub fn kg_to_lb(kg: f64) -> f64 {
    kg / KG_PER_LB
}

/// JS Math.round semantics (round half toward +inf), not Rust's half-away-from-zero.
fn js_round(x: f64) -> f64 {
    (x + 0.5).floor()
}

#[uniffi::export]
pub fn to_display_weight(kg: f64, unit: WeightUnit) -> f64 {
    let v = match unit {
        WeightUnit::Kg => kg,
        WeightUnit::Lb => kg_to_lb(kg),
    };
    js_round(v * 2.0) / 2.0
}

#[uniffi::export]
pub fn brzycki(load_kg: f64, total_reps: f64) -> Option<f64> {
    if !(load_kg > 0.0) || !(total_reps >= 1.0) || total_reps >= 37.0 {
        return None;
    }
    Some(load_kg * 36.0 / (37.0 - total_reps))
}

#[uniffi::export]
pub fn round_e1rm_display(kg: f64) -> f64 {
    js_round(kg * 2.0) / 2.0
}

#[uniffi::export]
pub fn rir_from_rpe(rpe: f64) -> f64 {
    (10.0 - rpe).max(0.0)
}

#[derive(Debug, Clone, Default, PartialEq, uniffi::Record)]
pub struct RirInput {
    pub rir: Option<f64>,
    pub rir_min: Option<f64>,
    pub rir_max: Option<f64>,
    pub rpe: Option<f64>,
}

#[uniffi::export]
pub fn rir_midpoint(e: Option<RirInput>) -> Option<f64> {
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

#[derive(Debug, Clone, Copy, PartialEq, Eq, uniffi::Enum)]
pub enum E1rmQuality {
    Ok,
    AssumedRir0,
    Over10TotalReps,
    Invalid,
}

#[derive(Debug, Clone, PartialEq, uniffi::Record)]
pub struct SetE1rm {
    pub value: Option<f64>,
    pub flagged: bool,
    pub no_rir: bool,
    pub total_reps: Option<f64>,
    pub rir_used: Option<f64>,
    pub quality: E1rmQuality,
    pub weight_kg: Option<f64>,
}

#[uniffi::export]
pub fn e1rm_set(weight_kg: Option<f64>, reps: Option<f64>, effort: Option<RirInput>) -> SetE1rm {
    let invalid = SetE1rm {
        value: None,
        flagged: false,
        no_rir: false,
        total_reps: None,
        rir_used: None,
        quality: E1rmQuality::Invalid,
        weight_kg,
    };
    let (Some(w), Some(r)) = (weight_kg, reps) else { return invalid };
    if !(w > 0.0) || !(r >= 1.0) {
        return invalid;
    }
    let rir_mid = rir_midpoint(effort);
    let no_rir = rir_mid.is_none();
    let rir_used = rir_mid.unwrap_or(0.0).max(0.0);
    let total = r + rir_used;
    if total > E1RM_MAX_TOTAL_REPS {
        return SetE1rm {
            value: None,
            flagged: true,
            no_rir,
            total_reps: Some(total),
            rir_used: Some(rir_used),
            quality: E1rmQuality::Over10TotalReps,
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
            quality: if no_rir { E1rmQuality::AssumedRir0 } else { E1rmQuality::Ok },
            weight_kg,
        },
    }
}
