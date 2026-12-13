//! Port of domain/previous.ts (PREVIOUS-column resolver).
//! `RoutineSet` (a DB row) is passed through opaquely as `serde_json::Value`.
use crate::jsmath;
use serde::{Deserialize, Serialize};
use serde_json::Value;

/// repo/types GhostSet. `otherSide` is `Omit<GhostSet,"otherSide">` in TS; same struct here (nested otherSide ignored by formatters).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct GhostSet {
    pub weight_kg: Option<f64>,
    pub reps: Option<f64>,
    pub duration_sec: Option<f64>,
    pub distance_m: Option<f64>,
    pub rir: Option<f64>,
    pub other_side: Option<Box<GhostSet>>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PreviousCell {
    pub previous: Option<GhostSet>,
    pub target: Option<Value>,
}

/// Rows exist for max(#previous, #targets, min_rows).
pub fn previous_cells(prior: &[GhostSet], targets: &[Value], min_rows: usize) -> Vec<PreviousCell> {
    let n = prior.len().max(targets.len()).max(min_rows);
    (0..n).map(|i| PreviousCell { previous: prior.get(i).cloned(), target: targets.get(i).cloned() }).collect()
}

fn format_one_side(g: &GhostSet, format_weight: &dyn Fn(f64) -> String) -> Option<String> {
    if let Some(d) = g.duration_sec {
        let m = (d / 60.0).floor();
        let s = d % 60.0;
        let ss = jsmath::num_to_string(s);
        let pad = if ss.chars().count() < 2 { format!("0{ss}") } else { ss };
        return Some(format!("{}:{}", jsmath::num_to_string(m), pad));
    }
    match (g.weight_kg, g.reps) {
        (None, None) => None,
        (None, Some(r)) => Some(format!("{} reps", jsmath::num_to_string(r))),
        (Some(w), None) => Some(format_weight(w)),
        (Some(w), Some(r)) => Some(format!("{} × {}", format_weight(w), jsmath::num_to_string(r))),
    }
}

pub fn format_previous(g: &GhostSet, format_weight: &dyn Fn(f64) -> String) -> Option<String> {
    let left = format_one_side(g, format_weight);
    let other = match &g.other_side {
        None => return left,
        Some(o) => o,
    };
    let right = format_one_side(other, format_weight);
    match right {
        None => left,
        Some(r) if Some(&r) == left.as_ref() => left,
        Some(r) => match left {
            None => Some(r),
            Some(l) => Some(format!("{l} / {r}")),
        },
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PreviousSides {
    pub left: Option<String>,
    pub right: Option<String>,
    pub paired: bool,
}

pub fn format_previous_sides(g: &GhostSet, format_weight: &dyn Fn(f64) -> String) -> PreviousSides {
    let left = format_one_side(g, format_weight);
    let other = match &g.other_side {
        None => return PreviousSides { left, right: None, paired: false },
        Some(o) => o,
    };
    let right = format_one_side(other, format_weight);
    match right {
        None => PreviousSides { left, right: None, paired: true },
        Some(r) if Some(&r) == left.as_ref() => PreviousSides { left, right: None, paired: true },
        Some(r) => PreviousSides { left, right: Some(r), paired: true },
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn fmt(kg: f64) -> String { jsmath::num_to_string(kg) }
    fn g(w: Option<f64>, r: Option<f64>) -> GhostSet { GhostSet { weight_kg: w, reps: r, ..Default::default() } }
    fn paired(a: GhostSet, b: GhostSet) -> GhostSet { GhostSet { other_side: Some(Box::new(b)), ..a } }
    #[test]
    fn format_plain() {
        assert_eq!(format_previous(&g(Some(100.0), Some(8.0)), &fmt).as_deref(), Some("100 × 8"));
        assert_eq!(format_previous(&g(None, Some(12.0)), &fmt).as_deref(), Some("12 reps"));
        assert_eq!(format_previous(&g(None, None), &fmt), None);
    }
    #[test]
    fn omits_reps_suffix() {
        assert_eq!(format_previous(&g(Some(40.0), None), &fmt).as_deref(), Some("40"));
        assert_eq!(format_previous(&g(Some(40.0), Some(0.0)), &fmt).as_deref(), Some("40 × 0"));
        assert_eq!(format_previous(&paired(g(Some(40.0), None), g(Some(35.0), None)), &fmt).as_deref(), Some("40 / 35"));
    }
    #[test]
    fn pairs() {
        assert_eq!(format_previous(&paired(g(Some(30.0), Some(10.0)), g(Some(30.0), Some(10.0))), &fmt).as_deref(), Some("30 × 10"));
        assert_eq!(format_previous(&paired(g(Some(30.0), Some(10.0)), g(Some(28.0), Some(8.0))), &fmt).as_deref(), Some("30 × 10 / 28 × 8"));
    }
    #[test]
    fn cells_carry_other_side() {
        let p = paired(g(Some(30.0), Some(10.0)), g(Some(28.0), Some(8.0)));
        let cells = previous_cells(&[p], &[], 0);
        assert_eq!(cells[0].previous.as_ref().and_then(|x| x.other_side.as_ref()).map(|o| o.weight_kg), Some(Some(28.0)));
        assert_eq!(previous_cells(&[], &[], 3).len(), 3);
    }
    #[test]
    fn sides() {
        assert_eq!(format_previous_sides(&g(Some(100.0), Some(8.0)), &fmt), PreviousSides { left: Some("100 × 8".into()), right: None, paired: false });
        assert_eq!(format_previous_sides(&paired(g(Some(30.0), Some(10.0)), g(Some(30.0), Some(10.0))), &fmt), PreviousSides { left: Some("30 × 10".into()), right: None, paired: true });
        assert_eq!(format_previous_sides(&paired(g(Some(30.0), Some(10.0)), g(Some(28.0), Some(8.0))), &fmt), PreviousSides { left: Some("30 × 10".into()), right: Some("28 × 8".into()), paired: true });
    }
    #[test]
    fn duration() {
        let d = GhostSet { duration_sec: Some(65.0), ..Default::default() };
        assert_eq!(format_previous(&d, &fmt).as_deref(), Some("1:05"));
    }
}
