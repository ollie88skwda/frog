//! Port of findings/conditions.ts.
use crate::domain::confidence::{condition_confidence, ConditionConfidenceOpts, ConfidenceScore};
use crate::domain::e1rm::session_e1rm;
use crate::findings::series::set_e1rm;
use crate::findings::stats::{bh_adjust, cohens_d, detrend, mean, permutation_p_default, DetrendInput};
use crate::findings::types::*;
use serde::{Deserialize, Serialize};
use std::cmp::Ordering;

pub const MIN_BUCKET_N: usize = 3;
pub const MIN_CONFIDENCE_PCT: f64 = 25.0;
pub const MIN_EFFECT_PCT: f64 = 5.0;
pub const MAX_FINDINGS_PER_CONDITION: usize = 3;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ConditionMetricDef {
    pub id: String,
    pub name: String,
}

fn cmp_sub(a: f64, b: f64) -> Ordering {
    (a - b).partial_cmp(&0.0).unwrap_or(Ordering::Equal)
}

fn median(xs: &[f64]) -> f64 {
    let mut s = xs.to_vec();
    s.sort_by(|a, b| cmp_sub(*a, *b));
    let m = s.len() / 2;
    if s.len() % 2 == 1 {
        s.get(m).copied().unwrap_or(f64::NAN)
    } else {
        match (m.checked_sub(1).and_then(|k| s.get(k)), s.get(m)) {
            (Some(a), Some(b)) => (a + b) / 2.0,
            _ => f64::NAN,
        }
    }
}

/// TS `typeof raw === "number"` + `Number.isFinite`.
fn numeric_condition(s: &FindingsSessionInput, metric_id: &str) -> Option<f64> {
    let v = s.condition_values.as_ref()?.get(metric_id)?;
    if v.is_number() {
        v.as_f64().filter(|x| x.is_finite())
    } else {
        None
    }
}

struct Row {
    id: String,
    y: f64,
    resid: f64,
}

struct Candidate<'a> {
    metric: &'a ConditionMetricDef,
    outcome: ConditionOutcome,
    high_n: usize,
    low_n: usize,
    high_mean: f64,
    low_mean: f64,
    pct_diff: f64,
    d: f64,
    p: f64,
    cutoff: f64,
}

fn candidate<'a>(metric: &'a ConditionMetricDef, outcome: ConditionOutcome, high: &[&Row], low: &[&Row], cutoff: f64) -> Option<Candidate<'a>> {
    if high.len() < MIN_BUCKET_N || low.len() < MIN_BUCKET_N {
        return None;
    }
    let high_mean = mean(&high.iter().map(|x| x.y).collect::<Vec<_>>());
    let low_mean = mean(&low.iter().map(|x| x.y).collect::<Vec<_>>());
    if low_mean == 0.0 {
        return None;
    }
    let hr: Vec<f64> = high.iter().map(|x| x.resid).collect();
    let lr: Vec<f64> = low.iter().map(|x| x.resid).collect();
    let d = cohens_d(&hr, &lr)?;
    Some(Candidate {
        metric,
        outcome,
        high_n: high.len(),
        low_n: low.len(),
        high_mean,
        low_mean,
        pct_diff: ((high_mean - low_mean) / low_mean) * 100.0,
        d,
        p: permutation_p_default(&hr, &lr),
        cutoff,
    })
}

/// JS Math.sign (NaN -> NaN, ±0 preserved).
fn sign(x: f64) -> f64 {
    if x.is_nan() || x == 0.0 {
        x
    } else if x > 0.0 {
        1.0
    } else {
        -1.0
    }
}

/// Per-session best e1RM for every exercise, one pass over the sets (the metric loop below asks for each pair many times).
fn e1rm_table(sessions: &[FindingsSessionInput]) -> std::collections::HashMap<(&str, &str), Option<f64>> {
    let mut out = std::collections::HashMap::new();
    for s in sessions {
        let mut per: Vec<(&str, Vec<crate::domain::e1rm::SetE1rm>)> = Vec::new();
        for x in s.sets.iter().filter(|x| !x.is_warmup()) {
            match per.iter_mut().find(|(id, _)| *id == x.exercise_id) {
                Some(e) => e.1.push(set_e1rm(x)),
                None => per.push((x.exercise_id.as_str(), vec![set_e1rm(x)])),
            }
        }
        for (id, sets) in per {
            out.insert((s.session_id.as_str(), id), session_e1rm(&sets));
        }
    }
    out
}

pub fn condition_findings(sessions: &[FindingsSessionInput], condition_metrics: &[ConditionMetricDef]) -> Vec<ConditionFinding> {
    let table = e1rm_table(sessions);
    let mut candidates: Vec<Candidate> = Vec::new();
    for metric in condition_metrics {
        let with_value: Vec<(&FindingsSessionInput, f64)> = sessions.iter().filter_map(|s| numeric_condition(s, &metric.id).map(|v| (s, v))).collect();
        if with_value.len() < MIN_BUCKET_N * 2 {
            continue;
        }
        let med = median(&with_value.iter().map(|v| v.1).collect::<Vec<_>>());
        let high_set: std::collections::HashSet<&str> = with_value.iter().filter(|v| v.1 > med).map(|v| v.0.session_id.as_str()).collect();
        // insertion-ordered Map<exerciseId, name>; later names overwrite, position stays
        let mut exercises: Vec<(&str, &str)> = Vec::new();
        for (s, _) in &with_value {
            for set in &s.sets {
                if set.is_warmup() {
                    continue;
                }
                match exercises.iter().position(|(id, _)| *id == set.exercise_id) {
                    Some(i) => exercises[i].1 = &set.exercise_name,
                    None => exercises.push((&set.exercise_id, &set.exercise_name)),
                }
            }
        }
        for (exercise_id, exercise_name) in exercises {
            let mut pts: Vec<(&str, f64, f64)> = with_value
                .iter()
                .filter_map(|(s, _)| table.get(&(s.session_id.as_str(), exercise_id)).copied().flatten().map(|y| (s.session_id.as_str(), s.started_at / 86_400_000.0, y)))
                .collect();
            pts.sort_by(|a, b| cmp_sub(a.1, b.1));
            if pts.len() < MIN_BUCKET_N * 2 {
                continue;
            }
            let resid = detrend(&pts.iter().map(|x| DetrendInput { day: x.1, value: x.2 }).collect::<Vec<_>>());
            let rows: Vec<Row> = pts.iter().enumerate().map(|(i, x)| Row { id: x.0.to_string(), y: x.2, resid: resid.get(i).map(|r| r.resid).unwrap_or(f64::NAN) }).collect();
            let high: Vec<&Row> = rows.iter().filter(|r| high_set.contains(&r.id.as_str())).collect();
            let low: Vec<&Row> = rows.iter().filter(|r| !high_set.contains(&r.id.as_str())).collect();
            if let Some(c) = candidate(
                metric,
                ConditionOutcome::E1rm { exercise_id: exercise_id.to_string(), exercise_name: exercise_name.to_string() },
                &high,
                &low,
                med,
            ) {
                candidates.push(c);
            }
        }
    }

    let q = bh_adjust(&candidates.iter().map(|c| c.p).collect::<Vec<_>>());
    struct Kept<'a> {
        c: Candidate<'a>,
        q: f64,
        score: ConfidenceScore,
    }
    let mut kept: Vec<Kept> = Vec::new();
    for (i, c) in candidates.into_iter().enumerate() {
        let qi = q.get(i).copied().unwrap_or(f64::NAN);
        let score = condition_confidence(&ConditionConfidenceOpts {
            n_high: c.high_n as f64,
            n_low: c.low_n as f64,
            effect_size: c.d,
            q: qi,
            condition_name: c.metric.name.clone(),
        });
        if c.pct_diff.abs() >= MIN_EFFECT_PCT && sign(c.d) == sign(c.pct_diff) && score.pct >= MIN_CONFIDENCE_PCT {
            kept.push(Kept { c, q: qi, score });
        }
    }
    // Array.prototype.sort is stable; comparator `b.score.pct - a.score.pct || |b.pctDiff| - |a.pctDiff|`
    kept.sort_by(|a, b| {
        let first = b.score.pct - a.score.pct;
        let r = if first != 0.0 && !first.is_nan() { first } else { b.c.pct_diff.abs() - a.c.pct_diff.abs() };
        r.partial_cmp(&0.0).unwrap_or(Ordering::Equal)
    });

    let mut per_condition: Vec<(String, usize)> = Vec::new();
    let mut findings = Vec::new();
    for k in kept {
        let c = k.c;
        let used = per_condition.iter().find(|(id, _)| *id == c.metric.id).map(|x| x.1).unwrap_or(0);
        if used >= MAX_FINDINGS_PER_CONDITION {
            continue;
        }
        match per_condition.iter_mut().find(|(id, _)| *id == c.metric.id) {
            Some(e) => e.1 = used + 1,
            None => per_condition.push((c.metric.id.clone(), used + 1)),
        }
        findings.push(ConditionFinding {
            kind: ConditionKind::Condition,
            condition_id: c.metric.id.clone(),
            condition_name: c.metric.name.clone(),
            outcome: c.outcome,
            high_mean: c.high_mean,
            low_mean: c.low_mean,
            pct_diff: c.pct_diff,
            confidence: if c.high_n.min(c.low_n) >= 10 { FindingConfidence::Medium } else { FindingConfidence::Low },
            n: ConditionN { high: c.high_n as i64, low: c.low_n as i64 },
            effect_size: c.d,
            p: c.p,
            q: k.q,
            split: ConditionSplit::Median { cutoff: c.cutoff },
            caveat: Caveat::CorrelationNotCausation,
            score: k.score,
        });
    }
    findings
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConditionCountdown {
    pub condition_id: String,
    pub condition_name: String,
    pub sessions_logged: i64,
    pub sessions_needed: i64,
}

pub fn condition_countdowns(sessions: &[FindingsSessionInput], condition_metrics: &[ConditionMetricDef]) -> Vec<ConditionCountdown> {
    let target = (MIN_BUCKET_N * 2) as i64;
    let mut out = Vec::new();
    for metric in condition_metrics {
        let logged = sessions.iter().filter(|s| numeric_condition(s, &metric.id).is_some()).count() as i64;
        if logged > 0 && logged < target {
            out.push(ConditionCountdown {
                condition_id: metric.id.clone(),
                condition_name: metric.name.clone(),
                sessions_logged: logged,
                sessions_needed: target - logged,
            });
        }
    }
    out.sort_by_key(|c| c.sessions_needed);
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    fn sess(i: usize, w: f64, sleep: Option<f64>) -> FindingsSessionInput {
        let mut cv = serde_json::Map::new();
        if let Some(s) = sleep {
            cv.insert("m-sleep".into(), serde_json::json!(s));
        }
        let set = |weight: f64, reps: f64| FindingsSet { exercise_id: "ex1".into(), exercise_name: "Squat".into(), weight_kg: Some(weight), reps: Some(reps), ..Default::default() };
        FindingsSessionInput { session_id: format!("s{i}"), started_at: i as f64 * 3.0 * 86_400_000.0, condition_values: Some(cv), sets: vec![set(w, 5.0), set(w - 10.0, 8.0)] }
    }
    fn planted(n: usize, hi: f64, lo: f64) -> Vec<FindingsSessionInput> {
        (0..n).map(|i| if i % 2 == 0 { sess(i, hi, Some(8.0)) } else { sess(i, lo, Some(6.0)) }).collect()
    }
    #[test]
    fn ported_ts_cases() {
        let m = [ConditionMetricDef { id: "m-sleep".into(), name: "Sleep".into() }];
        let f = condition_findings(&planted(20, 110.0, 95.0), &m);
        assert!(f[0].pct_diff > 5.0 && f[0].confidence == FindingConfidence::Medium && f[0].n == ConditionN { high: 10, low: 10 });
        assert!(f[0].effect_size.abs() >= 0.8 && f[0].q <= 0.1);
        assert!(condition_findings(&planted(20, 103.0, 100.0), &m).is_empty());
        assert!(condition_findings(&planted(4, 120.0, 90.0), &m).is_empty());
        let f = condition_findings(&planted(10, 120.0, 90.0), &m);
        assert!(f[0].n == ConditionN { high: 5, low: 5 } && f[0].score.pct <= 70.0 && f[0].confidence == FindingConfidence::Low);
        let c = condition_countdowns(&planted(4, 100.0, 100.0), &m);
        assert_eq!((c[0].sessions_logged, c[0].sessions_needed), (4, 2));
    }
}
