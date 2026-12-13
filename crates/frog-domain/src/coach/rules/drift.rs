//! Port of coach/rules/drift.ts: C4 / C5 RIR drift, C6 guard.
use crate::coach::constants::*;
use crate::coach::ctx::*;
use crate::coach::grid::clamp_rir;
use crate::coach::history::{planned_rir_at, ExSession};
use crate::coach::time::local_day_index;
use crate::coach::types::*;
use crate::jsmath;
use serde_json::json;

#[derive(Debug, Clone, Copy)]
pub struct Pooled {
    pub logged_min: f64,
    pub logged_max: f64,
    pub min: f64,
    pub max: f64,
}

fn take(n: usize, from: &[ExSession]) -> Vec<Pooled> {
    let mut out = Vec::new();
    for s in from {
        let p = match &s.planned {
            Some(p) => p,
            None => continue,
        };
        let start = s.sets.len().saturating_sub(n);
        for i in start..s.sets.len() {
            if let Some(r) = &s.sets[i].rir {
                let t = planned_rir_at(p, i);
                out.push(Pooled { logged_min: r.min, logged_max: r.max, min: t.min, max: t.max });
            }
        }
    }
    out
}

pub fn drift_pool(ctx: &ExerciseCtx) -> Vec<Pooled> {
    let today = local_day_index(ctx.as_of, &ctx.tz);
    let recent: Vec<ExSession> = ctx
        .hist
        .iter()
        .filter(|s| {
            let d = local_day_index(s.started_at, &ctx.tz);
            d > today - DRIFT_WINDOW_DAYS && d <= today
        })
        .cloned()
        .collect();
    let pool = take(2, &recent);
    if pool.len() >= DRIFT_MIN_SETS {
        return pool;
    }
    if ctx.hist.iter().all(|s| s.sets.len() <= 1) {
        let t = take(1, &ctx.hist);
        let from = t.len().saturating_sub(DRIFT_MIN_SETS);
        return t[from..].to_vec();
    }
    pool
}

pub fn drift(ctx: &ExerciseCtx) -> RuleOutput {
    let mut out = empty();
    let id = ctx.exercise.id.clone();
    let p = match &ctx.planned {
        Some(p) => p,
        None => return out,
    };
    let pool = drift_pool(ctx);
    if pool.len() < DRIFT_MIN_SETS {
        out.not_evaluated.push(NotEvaluated {
            rule_id: "C4/C5".into(),
            exercise_id: Some(id),
            reason: NotEvaluatedReason::TooFewSessions,
            detail: format!("{} of {} sets needed", pool.len(), DRIFT_MIN_SETS),
        });
        return out;
    }
    let len = pool.len() as f64;
    let below = pool.iter().filter(|x| x.logged_max < x.min).count() as f64;
    let above = pool.iter().filter(|x| x.logged_min > x.max).count() as f64;
    let mean = pool.iter().fold(0.0, |a, x| a + (x.logged_min + x.logged_max) / 2.0) / len;
    let anchor = ctx.latest.session_id.clone();
    let name = ctx.exercise.name.to_lowercase();
    let planned_rir = if p.rir_min == p.rir_max { num(p.rir_min) } else { format!("{}-{}", num(p.rir_min), num(p.rir_max)) };
    let inputs = |kind: &str, n: f64| {
        vec![
            why(
                format!("{} of {} recent last-sets ended {} the planned {} reps left.", num(n), pool.len(), if kind == "C5" { "above" } else { "below" }, planned_rir),
                Some(("Share off plan", pct(n / len))),
                Some(&format!("{kind} · R10/R11 · Refalo 2024 PMID 37967832")),
            ),
            why("RIR is a gut feel and the last sets are the most reliable read; this is a suggestion.", None, None),
        ]
    };
    if above / len >= DRIFT_SHARE {
        let next = clamp_rir([p.rir_min - 1.0, p.rir_max - 1.0], ctx.exercise.is_compound);
        if next[0] == p.rir_min && next[1] == p.rir_max {
            return out;
        }
        out.suggestions.push(mk(
            Some(ctx),
            Mk {
                rule_id: CoachRuleId::C5,
                exercise_id: Some(id.clone()),
                anchor,
                severity: CoachSeverity::Suggest,
                surfaces: vec![CoachSurface::InSet, CoachSurface::Prescription, CoachSurface::Weekly, CoachSurface::PostSession],
                message: format!(
                    "last {name} sets ended with about {} reps left, not the {} planned. next week aim for about {} left. it's a gut feel, so just a suggestion.",
                    num(jsmath::round(mean)),
                    num(p.rir_max),
                    num(next[1])
                ),
                why: inputs("C5", above),
                tier: CoachEvidenceTier::T5,
                action: CoachAction::SetTargetRir { exercise_id: id, rir: next, for_days: 7.0 },
                data: Some(json!({ "meanRir": mean, "share": above / len })),
                confidence: None,
                tier_note: None,
            },
        ));
    } else if below / len >= DRIFT_SHARE {
        let next = clamp_rir([p.rir_min + 1.0, p.rir_max + 1.0], ctx.exercise.is_compound);
        if next[0] == p.rir_min && next[1] == p.rir_max {
            return out;
        }
        out.suggestions.push(mk(
            Some(ctx),
            Mk {
                rule_id: CoachRuleId::C4,
                exercise_id: Some(id.clone()),
                anchor,
                severity: CoachSeverity::Suggest,
                surfaces: vec![CoachSurface::InSet, CoachSurface::Prescription, CoachSurface::Weekly, CoachSurface::PostSession],
                message: format!(
                    "last {name} sets ended with about {} reps left, under the {} planned. aim for about {} left for a week.",
                    num(jsmath::round(mean)),
                    num(p.rir_min),
                    num(next[1])
                ),
                why: inputs("C4", below),
                tier: CoachEvidenceTier::T5,
                action: CoachAction::SetTargetRir { exercise_id: id, rir: next, for_days: 7.0 },
                data: Some(json!({ "meanRir": mean, "share": below / len })),
                confidence: None,
                tier_note: None,
            },
        ));
    }
    out
}
