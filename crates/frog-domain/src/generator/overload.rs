//! Port of generator/overload.ts (progressive-overload rule).
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PerformedSet {
    pub set_no: f64,
    pub weight_kg: Option<f64>,
    pub reps: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub set_type: Option<String>,
}

/// `Pick<RoutineSet, "setNo" | "setType" | "targetWeightKg" | "targetReps" | "targetRepsMax">`.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct OverloadTarget {
    pub set_no: f64,
    pub set_type: String,
    pub target_weight_kg: Option<f64>,
    pub target_reps: Option<f64>,
    pub target_reps_max: Option<f64>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum OverloadStatus {
    Progressing,
    Maintaining,
    NoData,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OverloadResult {
    pub advance: bool,
    pub next_weight_kg: Vec<Option<f64>>,
    pub status: OverloadStatus,
}

fn lightest_weight_kg(rows: Option<&Vec<&PerformedSet>>) -> Option<f64> {
    let mut min: Option<f64> = None;
    for r in rows.into_iter().flatten() {
        if let Some(w) = r.weight_kg {
            if min.map_or(true, |m| w < m) {
                min = Some(w);
            }
        }
    }
    min
}

pub fn overload_step_kg(equipment: Option<&str>) -> f64 {
    match equipment {
        Some("dumbbell") => 2.0,
        Some("barbell") | Some("ez_bar") => 2.5,
        Some("machine") | Some("cable") => 5.0,
        _ => 2.5,
    }
}

pub fn next_prescription(targets: &[OverloadTarget], performed: &[PerformedSet], equipment: Option<&str>) -> OverloadResult {
    let no_data = || OverloadResult { advance: false, next_weight_kg: targets.iter().map(|_| None).collect(), status: OverloadStatus::NoData };
    let working: Vec<&OverloadTarget> = targets.iter().filter(|t| t.set_type == "normal" && t.target_reps_max.is_some()).collect();
    if working.is_empty() {
        return no_data();
    }
    // JS Map keyed by setNo (SameValueZero).
    let mut by_no: Vec<(f64, Vec<&PerformedSet>)> = Vec::new();
    let same = |a: f64, b: f64| a == b || (a.is_nan() && b.is_nan());
    for p in performed {
        match by_no.iter_mut().find(|(k, _)| same(*k, p.set_no)) {
            Some((_, rows)) => rows.push(p),
            None => by_no.push((p.set_no, vec![p])),
        }
    }
    let rows_for = |n: f64| by_no.iter().find(|(k, _)| same(*k, n)).map(|(_, r)| r);
    let (mut all, mut any) = (true, false);
    for t in &working {
        let rows = rows_for(t.set_no);
        let Some(rows) = rows.filter(|r| !r.is_empty() && !r.iter().any(|p| p.reps.is_none())) else {
            all = false;
            continue;
        };
        any = true;
        let max = t.target_reps_max.unwrap_or(f64::NAN);
        let hit = rows.iter().all(|p| {
            let weight_ok = match t.target_weight_kg {
                None => true,
                Some(tw) => p.weight_kg.map_or(false, |w| w >= tw),
            };
            weight_ok && p.reps.map_or(false, |r| r >= max)
        });
        if !hit {
            all = false;
        }
    }
    if !any {
        return no_data();
    }
    let step = overload_step_kg(equipment);
    let next_weight_kg = targets
        .iter()
        .map(|t| {
            if t.set_type != "normal" || t.target_reps_max.is_none() {
                return None;
            }
            let current = lightest_weight_kg(rows_for(t.set_no)).or(t.target_weight_kg)?;
            Some(if all { current + step } else { current })
        })
        .collect();
    OverloadResult { advance: all, next_weight_kg, status: if all { OverloadStatus::Progressing } else { OverloadStatus::Maintaining } }
}
