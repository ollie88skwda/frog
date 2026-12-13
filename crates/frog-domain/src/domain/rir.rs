//! Port of domain/rir.ts.
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct RirRangeOut {
    pub min: f64,
    pub max: f64,
}

/// Collapsed RIR range for a stored set; legacy scalar `rir` fallback.
pub fn rir_range(rir: Option<f64>, rir_min: Option<f64>, rir_max: Option<f64>) -> Option<RirRangeOut> {
    if rir_min.is_some() || rir_max.is_some() {
        let min = rir_min.or(rir_max)?;
        let max = rir_max.or(rir_min)?;
        return Some(RirRangeOut { min, max });
    }
    rir.map(|r| RirRangeOut { min: r, max: r })
}
