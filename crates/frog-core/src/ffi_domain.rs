//! Thin uniffi surface over `frog-domain` (the single domain implementation).
//! Domain logic lives only in crates/frog-domain; add exports here, never copies.
use frog_domain::domain::{e1rm, units};

#[uniffi::export]
pub fn lb_to_kg(lb: f64) -> f64 {
    units::lb_to_kg(lb)
}

#[uniffi::export]
pub fn kg_to_lb(kg: f64) -> f64 {
    units::kg_to_lb(kg)
}

/// Brzycki e1RM for a set with optional RIR; None when not computable.
#[uniffi::export]
pub fn e1rm_value(weight_kg: f64, reps: f64, rir: Option<f64>) -> Option<f64> {
    let eff = e1rm::RirInput { rir, ..Default::default() };
    e1rm::e1rm_of_set(Some(weight_kg), Some(reps), &eff).value
}
