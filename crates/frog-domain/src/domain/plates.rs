//! Port of domain/plates.ts (plate calculator).
use serde::{Deserialize, Serialize};

/// `{ exact: true, perSide }` or `{ exact: false, perSide, closest }`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlateResult {
    pub exact: bool,
    pub per_side: Vec<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub closest: Option<f64>,
}

/// Safety bound on plates per side: TS loops forever on a non-finite target / vanishing plate.
const MAX_STACK: usize = 100_000;

pub fn plates_for(target: f64, bar: f64, plates: &[f64]) -> PlateResult {
    let per_side_target = (target - bar) / 2.0;
    if per_side_target < 0.0 {
        return PlateResult { exact: false, per_side: vec![], closest: Some(bar) };
    }
    let mut denoms: Vec<f64> = Vec::new();
    for &p in plates {
        if p > 0.0 && !denoms.contains(&p) {
            denoms.push(p);
        }
    }
    denoms.sort_by(|a, b| b.partial_cmp(a).unwrap_or(std::cmp::Ordering::Equal));

    let mut remaining = per_side_target;
    let mut stack: Vec<f64> = Vec::new();
    const EPS: f64 = 1e-6;
    'outer: for p in denoms {
        while remaining + EPS >= p {
            if stack.len() >= MAX_STACK {
                break 'outer;
            }
            stack.push(p);
            remaining -= p;
        }
    }
    if remaining < EPS {
        return PlateResult { exact: true, per_side: stack, closest: None };
    }
    let achieved = per_side_target - remaining;
    PlateResult { exact: false, per_side: stack, closest: Some(bar + achieved * 2.0) }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn ported_ts_cases() {
        let r = plates_for(100.0, 20.0, &[25.0, 20.0, 10.0, 5.0, 2.5]);
        assert_eq!(r, PlateResult { exact: true, per_side: vec![25.0, 10.0, 5.0], closest: None });
        let r = plates_for(52.0, 20.0, &[35.0, 25.0, 10.0, 5.0]);
        assert!(!r.exact);
        assert_eq!(r.closest, Some(50.0));
        let r = plates_for(15.0, 20.0, &[25.0, 10.0, 5.0]);
        assert!(!r.exact);
        assert_eq!(r.closest, Some(20.0));
    }
    #[test]
    fn non_finite_target_terminates() {
        let r = plates_for(f64::INFINITY, 20.0, &[25.0]);
        assert!(!r.exact || r.per_side.len() <= MAX_STACK);
    }
}
