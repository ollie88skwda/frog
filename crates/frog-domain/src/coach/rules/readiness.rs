//! Port of coach/rules/readiness.ts: C7, C9b, C9d, C10 (and the C8 guard).
use super::deload::{deload_action, weekly_bests};
use crate::coach::constants::*;
use crate::coach::ctx::*;
use crate::coach::time::{local_day_index, local_minute_of_day};
use crate::coach::types::*;
use serde_json::json;

fn opt_num(x: Option<f64>) -> String {
    // JS template of number | null: "null" when null.
    x.map_or("null".to_string(), num)
}

pub fn c9d(ctx: &ExerciseCtx) -> RuleOutput {
    let mut out = empty();
    let r = match &ctx.readiness {
        Some(r) if r.short_sleep && !ctx.restart => r,
        _ => return out,
    };
    let load = ctx.pending.as_ref().map_or(ctx.base_load_kg, |p| p.at_kg);
    let name = ctx.exercise.name.to_lowercase();
    let sleep = opt_num(r.sleep_h);
    out.suggestions.push(mk(
        Some(ctx),
        Mk {
            rule_id: CoachRuleId::C9d,
            exercise_id: Some(ctx.exercise.id.clone()),
            anchor: r.session_id.clone(),
            severity: CoachSeverity::Caution,
            surfaces: vec![CoachSurface::Prescription, CoachSurface::InSet],
            message: if r.back_to_back_short {
                format!("slept {sleep} h again, so hold {name} at {} or accept fewer reps. a miss today won't count as a stall.", kg(load))
            } else {
                format!("slept {sleep} h, so {} again today. hold it, no shame.", kg(load))
            },
            why: vec![
                why(
                    format!("Sleep before this session: {sleep} h (under {} h).", num(SHORT_SLEEP_H)),
                    Some(("Sleep", format!("{sleep} h"))),
                    Some("C9d · Knowles 2018 PMID 29422383"),
                ),
                why(
                    match &ctx.pending {
                        Some(p) => format!("The planned add to {}+ waits for the next normal-sleep session.", kg(p.at_kg)),
                        None => "One short night is enough to hold load; no weekly volume change (C8).".to_string(),
                    },
                    None,
                    None,
                ),
            ],
            tier: CoachEvidenceTier::T4,
            action: CoachAction::HoldLoad { exercise_id: ctx.exercise.id.clone(), load_kg: load },
            data: Some(json!({ "sleepH": r.sleep_h, "backToBack": r.back_to_back_short, "holdKg": load })),
            confidence: None,
            tier_note: None,
        },
    ));
    out
}

pub fn c7(ctx: &ExerciseCtx) -> RuleOutput {
    let mut out = empty();
    let r = match &ctx.readiness {
        Some(r) if r.bad && ctx.is_last_in_current => r,
        _ => return out,
    };
    let a = &ctx.analysis;
    if ctx.latest.session_id != r.session_id {
        return out;
    }
    if !a.is_drop {
        return out;
    }
    let drop = a.drop_pct.unwrap_or(f64::NAN);
    out.suggestions.push(mk(
        Some(ctx),
        Mk {
            rule_id: CoachRuleId::C7,
            exercise_id: Some(ctx.exercise.id.clone()),
            anchor: r.session_id.clone(),
            severity: CoachSeverity::Caution,
            surfaces: vec![CoachSurface::InSet, CoachSurface::PostSession],
            message: format!(
                "rough day ({}) and {} is {} under your usual. skip one set today; this week's plan stays the same.",
                if r.short_sleep { format!("{} h sleep", opt_num(r.sleep_h)) } else { format!("stress {}/10", opt_num(r.stress)) },
                ctx.exercise.name.to_lowercase(),
                pct(drop)
            ),
            why: vec![
                why("Short sleep or stress 8+ together with a drop beyond the 10% noise band.", Some(("Below median", pct(drop))), Some("C7")),
                why("Session-only: it never changes weekly volume (C8).", None, None),
            ],
            tier: CoachEvidenceTier::T5,
            action: CoachAction::RemoveSet { exercise_id: ctx.exercise.id.clone(), count: 1.0 },
            data: Some(json!({ "dropPct": a.drop_pct })),
            confidence: None,
            tier_note: None,
        },
    ));
    out
}

pub fn c9b(ctx: &ExerciseCtx) -> RuleOutput {
    let mut out = empty();
    let s = &ctx.latest;
    let baseline = match s.baseline {
        Some(b) => b,
        None => return out,
    };
    let minute = local_minute_of_day(s.started_at, &ctx.tz);
    if minute >= C9B_BEFORE_MINUTE {
        return out;
    }
    let light = match s.sets.iter().find(|x| x.weight_kg <= LIGHT_LOAD_FRACTION * baseline) {
        Some(l) => l,
        None => return out,
    };
    let frac = light.weight_kg / baseline;
    let heavy_note = match s.e1rm {
        Some(e) => format!(
            " heavy sets look normal, about {}% {} your usual{}.",
            to_fixed(((baseline - e) / baseline * 100.0).abs(), 0),
            if e < baseline { "under" } else { "over" },
            if (baseline - e).abs() / baseline <= 0.1 { ", inside normal wobble" } else { "" }
        ),
        None => String::new(),
    };
    out.suggestions.push(mk(
        Some(ctx),
        Mk {
            rule_id: CoachRuleId::C9b,
            exercise_id: Some(ctx.exercise.id.clone()),
            anchor: s.session_id.clone(),
            severity: CoachSeverity::Info,
            surfaces: vec![CoachSurface::PostSession],
            message: format!(
                "{} set this morning, and light morning sets can dip a bit. don't read it as lost strength.{heavy_note} no change to the plan.",
                kg(light.weight_kg)
            ),
            why: vec![why(
                format!("Session started before 10:00 and a set was at {} of your baseline e1RM (25% line).", pct(frac)),
                Some(("Baseline e1RM", format!("{} kg", to_fixed(baseline, 1)))),
                Some("C9b · Montalvo-Alonso 2025 PMID 40478455"),
            )],
            tier: CoachEvidenceTier::T3,
            action: CoachAction::TextOnly,
            data: Some(json!({ "baseline": baseline, "lightPct": frac * 100.0, "lightKg": light.weight_kg })),
            confidence: None,
            tier_note: None,
        },
    ));
    out
}

pub fn c10(ctx: &ExerciseCtx) -> RuleOutput {
    let mut out = empty();
    let as_of_day = local_day_index(ctx.as_of, &ctx.tz);
    let recent: Vec<&CoachSession> = ctx
        .input
        .sessions
        .iter()
        .filter(|s| {
            if s.sleep_h.is_none() || s.started_at > ctx.as_of {
                return false;
            }
            let d = local_day_index(s.started_at, &ctx.tz);
            d > as_of_day - C10_WINDOW_DAYS && d <= as_of_day
        })
        .collect();
    if recent.is_empty() {
        return out;
    }
    let short = recent.iter().filter(|s| s.sleep_h.unwrap_or(f64::NAN) < SHORT_SLEEP_H).count() as f64;
    let n_recent = recent.len() as f64;
    let share = short / n_recent;
    if share <= C10_SHARE {
        return out;
    }
    let wk = weekly_bests(ctx);
    let n = wk.len();
    if n < 3 {
        return out;
    }
    let (a, b, c) = (wk[n - 3], wk[n - 2], wk[n - 1]);
    if !(b.week - a.week == 7.0 && c.week - b.week == 7.0) {
        return out;
    }
    if !(b.best < a.best && c.best < b.best) {
        return out;
    }
    let act = match deload_action(ctx) {
        Some(a) => a,
        None => return out,
    };
    let name = ctx.exercise.name.to_lowercase();
    out.suggestions.push(mk(
        Some(ctx),
        Mk {
            rule_id: CoachRuleId::C10,
            exercise_id: Some(ctx.exercise.id.clone()),
            anchor: ctx.latest.session_id.clone(),
            severity: CoachSeverity::Caution,
            surfaces: vec![CoachSurface::Prescription, CoachSurface::Weekly],
            message: format!(
                "sleep's been under {} h on {} of your last {} sessions, and your best {name} has dipped two weeks running. check sleep first; next week take {} set{} at {}, stopping {} to {} reps short.",
                num(SHORT_SLEEP_H),
                num(short),
                num(n_recent),
                num(act.sets),
                if act.sets == 1.0 { "" } else { "s" },
                kg(act.load_kg),
                num(DELOAD_RIR[0]),
                num(DELOAD_RIR[1])
            ),
            why: vec![
                why(
                    format!("{} of {} sessions in 14 days under {} h sleep.", num(short), num(n_recent), num(SHORT_SLEEP_H)),
                    Some(("Short-sleep share", pct(share))),
                    Some("C10"),
                ),
                why(
                    "Weekly best e1RM fell two weeks running (current week so far counts). A readiness call, not a growth claim.",
                    Some(("Weekly bests", format!("{} → {} → {}", to_fixed(a.best, 1), to_fixed(b.best, 1), to_fixed(c.best, 1)))),
                    None,
                ),
            ],
            tier: CoachEvidenceTier::T5,
            action: act.action,
            data: Some(json!({ "share": share, "sleepShort": short, "sessions": n_recent })),
            confidence: None,
            tier_note: None,
        },
    ));
    out
}
