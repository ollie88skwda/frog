//! Port of coach/grid.ts.
use super::constants::{INCREMENT_PCT, MAX_STEP_FRACTION, RIR_CLAMP};
use super::types::CoachExercise;
use crate::jsmath;
use serde::{Deserialize, Serialize};

pub fn grid_kg(ex: &CoachExercise) -> Option<f64> {
    if let Some(s) = ex.step_kg {
        if s != 0.0 && !s.is_nan() && s > 0.0 {
            return Some(s);
        }
    }
    match ex.equipment.as_deref() {
        Some("barbell") | Some("ez_bar") => return Some(0.5),
        None if ex.is_compound => return Some(0.5),
        _ => {}
    }
    None
}

pub fn round_to_grid(x: f64, g: f64) -> f64 {
    jsmath::round(x / g) * g
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TextReason {
    NoStep,
    StepTooBig,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase", rename_all_fields = "camelCase")]
pub enum NextLoad {
    Kg { load_kg: f64 },
    Text { reason: TextReason },
}

pub fn next_load(ex: &CoachExercise, from_kg: f64) -> NextLoad {
    let g = match grid_kg(ex) {
        Some(g) => g,
        None => return NextLoad::Text { reason: TextReason::NoStep },
    };
    let pct = if ex.is_compound { INCREMENT_PCT.compound } else { INCREMENT_PCT.isolation };
    let mut next = round_to_grid(from_kg * (1.0 + pct), g);
    if next <= from_kg {
        next = from_kg + g;
    }
    next = jsmath::to_fixed(next, 4).parse::<f64>().unwrap_or(f64::NAN);
    if (next - from_kg) / from_kg > MAX_STEP_FRACTION + 1e-9 {
        return NextLoad::Text { reason: TextReason::StepTooBig };
    }
    NextLoad::Kg { load_kg: next }
}

pub fn clamp_rir(rir: [f64; 2], is_compound: bool) -> [f64; 2] {
    let b = if is_compound { &RIR_CLAMP.compound } else { &RIR_CLAMP.isolation };
    let clamp = |x: f64| f64::min(b.max, f64::max(b.min, x));
    [clamp(rir[0]), clamp(rir[1])]
}
