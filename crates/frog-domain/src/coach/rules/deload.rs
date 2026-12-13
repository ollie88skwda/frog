//! Port of coach/rules/deload.ts: C14 (deload), C15 (restart).
use crate::coach::constants::*;
use crate::coach::ctx::*;
use crate::coach::e1rm::declined_more_than;
use crate::coach::grid::{grid_kg, round_to_grid};
use crate::coach::time::week_key;
use crate::coach::types::*;
use crate::jsmath;
use serde_json::json;
use std::collections::BTreeMap;

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct WeekBest {
    pub week: f64,
    pub best: f64,
}

pub fn weekly_bests(ctx: &ExerciseCtx) -> Vec<WeekBest> {
    let last_deload = ctx.hist.iter().rev().find(|s| s.is_deload);
    let mut by_week: Vec<(f64, f64)> = Vec::new();
    for s in &ctx.win {
        if last_deload.is_some_and(|d| s.started_at < d.started_at) {
            continue;
        }
        let wk = week_key(s.started_at, &ctx.tz, ctx.week_start);
        let e = s.e1rm.unwrap_or(f64::NAN);
        match by_week.iter_mut().find(|(w, _)| *w == wk) {
            Some((_, b)) => *b = f64::max(*b, e),
            None => by_week.push((wk, f64::max(0.0, e))),
        }
    }
    by_week.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap_or(std::cmp::Ordering::Equal));
    by_week.into_iter().map(|(week, best)| WeekBest { week, best }).collect()
}

pub struct DeloadAct {
    pub action: CoachAction,
    pub sets: f64,
    pub load_kg: f64,
}

pub fn deload_action(ctx: &ExerciseCtx) -> Option<DeloadAct> {
    let last = ctx.win.last().unwrap_or(&ctx.latest);
    let sets = f64::max(1.0, (last.sets.len() as f64 / 2.0).floor());
    let load_kg = last.heaviest_kg;
    let id = ctx.exercise.id.clone();
    let mut spe = BTreeMap::new();
    spe.insert(id.clone(), sets);
    let mut lk = BTreeMap::new();
    lk.insert(id.clone(), load_kg);
    Some(DeloadAct {
        sets,
        load_kg,
        action: CoachAction::Deload { exercise_ids: vec![id], sets_per_exercise: spe, load_kg: lk, rir: DELOAD_RIR, weeks: 1.0 },
    })
}

fn last3(wk: &[WeekBest]) -> Option<(WeekBest, WeekBest, WeekBest)> {
    let n = wk.len();
    if n < 3 {
        return None;
    }
    Some((wk[n - 3], wk[n - 2], wk[n - 1]))
}

pub fn c14(ctx: &ExerciseCtx) -> RuleOutput {
    let mut out = empty();
    if ctx.restart {
        return out;
    }
    let wk = weekly_bests(ctx);
    let (a, b, c) = match last3(&wk) {
        Some(t) => t,
        None => return out,
    };
    if !(b.week - a.week == 7.0 && c.week - b.week == 7.0) {
        return out;
    }
    if !declined_more_than(a.best, b.best, C14_DECLINE) || !declined_more_than(b.best, c.best, C14_DECLINE) {
        return out;
    }
    let act = match deload_action(ctx) {
        Some(a) => a,
        None => return out,
    };
    let name = ctx.exercise.name.to_lowercase();
    let sets_txt = if act.sets == 1.0 { "one set".to_string() } else { format!("{} sets", num(act.sets)) };
    out.suggestions.push(mk(
        Some(ctx),
        Mk {
            rule_id: CoachRuleId::C14,
            exercise_id: Some(ctx.exercise.id.clone()),
            anchor: ctx.latest.session_id.clone(),
            severity: CoachSeverity::Caution,
            surfaces: vec![CoachSurface::Prescription, CoachSurface::Weekly],
            message: format!(
                "{name}'s slid two weeks running at normal effort. take a deload week: {sets_txt} of {}, stop {} to {} reps short. back to normal after.",
                kg(act.load_kg),
                num(DELOAD_RIR[0]),
                num(DELOAD_RIR[1])
            ),
            why: vec![
                why(
                    "Weekly best e1RM fell more than 2.5% in each of two consecutive Monday-Sunday weeks.",
                    Some(("Weekly bests", format!("{} → {} → {}", to_fixed(a.best, 1), to_fixed(b.best, 1), to_fixed(c.best, 1)))),
                    Some("C14 · R17/R25"),
                ),
                why(format!("Deload: half the sets, same loads, {}-{} RIR, same frequency. For fatigue and recovery, not a size claim.", num(DELOAD_RIR[0]), num(DELOAD_RIR[1])), None, None),
            ],
            tier: CoachEvidenceTier::T5,
            action: act.action,
            data: Some(json!({
                "w1": a.best, "w2": b.best, "w3": c.best,
                "declinePrev": (a.best - b.best) / a.best,
                "declineCur": (b.best - c.best) / b.best,
                "loadKg": act.load_kg, "sets": act.sets,
            })),
            confidence: None,
            tier_note: None,
        },
    ));
    out
}

pub fn c15(ctx: &ExerciseCtx) -> RuleOutput {
    let mut out = empty();
    if !ctx.restart {
        return out;
    }
    let prev = match &ctx.prev {
        Some(p) => p,
        None => return out,
    };
    let top = prev.heaviest_kg;
    let g = grid_kg(ctx.exercise).unwrap_or(0.5);
    let load = round_to_grid(top * RESTART_PCT.default, g);
    let range = [round_to_grid(top * RESTART_PCT.low, g), round_to_grid(top * RESTART_PCT.high, g)];
    let weeks = jsmath::round(ctx.gap_days / 7.0);
    let name = ctx.exercise.name.to_lowercase();
    out.suggestions.push(mk(
        Some(ctx),
        Mk {
            rule_id: CoachRuleId::C15,
            exercise_id: Some(ctx.exercise.id.clone()),
            anchor: prev.session_id.clone(),
            severity: CoachSeverity::Caution,
            surfaces: vec![CoachSurface::Prescription],
            message: format!(
                "it's been {} week{} since {name}. start at {}, about {} of your old top weight, and build back up. no need to go heavy yet.",
                num(weeks),
                if weeks == 1.0 { "" } else { "s" },
                kg(load),
                pct(RESTART_PCT.default).replacen(".0", "", 1)
            ),
            why: vec![
                why(
                    format!("{} days since the last session; old top load {}.", num(ctx.gap_days), kg(top)),
                    Some(("Restart range", format!("{}-{} kg", num(range[0]), num(range[1])))),
                    Some("C15 · Coleman 2024 PMID 38274324 (1-week break only)"),
                ),
                why("Practical default: restart near 80-90% and rebuild. Earlier sessions are not compared across the gap.", None, None),
            ],
            tier: CoachEvidenceTier::T5,
            action: CoachAction::RestartLoad { exercise_id: ctx.exercise.id.clone(), load_kg: load, range_kg: range },
            data: Some(json!({ "restartKg": load, "lowKg": range[0], "highKg": range[1], "gapDays": ctx.gap_days })),
            confidence: None,
            tier_note: None,
        },
    ));
    out
}
