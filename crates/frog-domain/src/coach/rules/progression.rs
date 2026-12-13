//! Port of coach/rules/progression.ts: C1, C2c (progress / overshoot / stall), C2, C3.
use crate::coach::constants::*;
use crate::coach::ctx::*;
use crate::coach::grid::{next_load, NextLoad, TextReason};
use crate::coach::history::{planned_rir_at, within_one_of_target, AddLoadKind};
use crate::coach::types::*;
use crate::domain::anatomy::primary_muscles;
use serde_json::json;
use std::collections::HashSet;

const CITE_C2C: &str = "C2c · Mayhew 1995 PMID 7500624; ACSM 2009 PMID 19204579";

pub fn direct_sets_for_muscle(ctx: &ExerciseCtx) -> f64 {
    let mine: HashSet<String> = primary_muscles(Some(&ctx.exercise.muscle_targets)).into_iter().collect();
    let slots: &[CoachPlanSlot] = ctx.input.plan.as_deref().unwrap_or(&[]);
    let own_idx = match slots.iter().position(|s| s.exercise_id == ctx.exercise.id) {
        Some(i) => i,
        None => return ctx.planned.as_ref().map_or(0.0, |p| p.sets),
    };
    let own = &slots[own_idx];
    let mut total = 0.0;
    for (i, slot) in slots.iter().enumerate() {
        // TS: own.dayKey ? slot.dayKey !== own.dayKey : slot !== own  -> continue
        let skip = match own.day_key.as_deref() {
            Some(k) if !k.is_empty() => slot.day_key.as_deref() != Some(k),
            _ => i != own_idx,
        };
        if skip {
            continue;
        }
        let ex = match ctx.input.exercise(&slot.exercise_id) {
            Some(e) => e,
            None => continue,
        };
        if primary_muscles(Some(&ex.muscle_targets)).iter().any(|m| mine.contains(m)) {
            total += slot.planned.sets;
        }
    }
    total
}

pub struct C2History {
    pub range_changes: f64,
    pub added_set: bool,
}

pub fn c2_history(ctx: &ExerciseCtx) -> C2History {
    let mut range_changes = 0.0;
    let mut added_set = false;
    let mut prev_key: Option<String> = None;
    let mut prev_sets: Option<f64> = None;
    for s in &ctx.hist {
        if s.is_deload {
            continue;
        }
        let range = s.planned.as_ref().map(|p| format!("{}-{}", num(p.reps_min), num(p.reps_max)));
        if let (Some(r), Some(pk)) = (&range, &prev_key) {
            if r != pk {
                range_changes += 1.0;
            }
        }
        if let (Some(p), Some(ps)) = (&s.planned, prev_sets) {
            if p.sets > ps && range == prev_key {
                added_set = true;
            }
        }
        if range.is_some() {
            prev_key = range;
        }
        if let Some(p) = &s.planned {
            prev_sets = Some(p.sets);
        }
    }
    C2History { range_changes, added_set }
}

pub fn shift_heavier(reps: [f64; 2], is_compound: bool) -> Option<[f64; 2]> {
    let band = if is_compound { &COMPOUND_BAND } else { &ISOLATION_BAND };
    let next = [reps[0] - 1.0, reps[1] - 2.0];
    if next[0] < band.min || next[1] < next[0] {
        return None;
    }
    Some(next)
}

pub fn c1(ctx: &ExerciseCtx) -> RuleOutput {
    let mut out = empty();
    let s = &ctx.latest;
    let p = match &s.planned {
        Some(p) if !s.is_deload => p,
        _ => return out,
    };
    let rir = match &s.top_set.rir {
        Some(r) => r,
        None => return out,
    };
    if !within_one_of_target(rir, &planned_rir_at(p, s.top_idx)) {
        return out;
    }
    if s.top_set.reps >= p.reps_min {
        return out;
    }
    let normal = s.sleep_h.map_or(true, |h| h >= SHORT_SLEEP_H) && s.stress.map_or(true, |x| x < HIGH_STRESS);
    let ctx_line = if normal {
        format!(
            "sleep{} and stress{} look normal, so probably just a rough day.",
            s.sleep_h.map_or(String::new(), |h| format!(" ({} h)", num(h))),
            s.stress.map_or(String::new(), |x| format!(" ({}/10)", num(x)))
        )
    } else {
        "sleep or stress was off that day, which likely explains it.".to_string()
    };
    out.suggestions.push(mk(
        Some(ctx),
        Mk {
            rule_id: CoachRuleId::C1,
            exercise_id: Some(ctx.exercise.id.clone()),
            anchor: s.session_id.clone(),
            severity: CoachSeverity::Info,
            surfaces: vec![CoachSurface::PostSession],
            message: format!(
                "top {} was {} reps, under your {} rep minimum. {} no change needed; watch the next session.",
                ctx.exercise.name.to_lowercase(),
                num(s.top_set.reps),
                num(p.reps_min),
                ctx_line
            ),
            why: vec![
                why(
                    format!("Top set {} × {} at planned effort.", kg(s.top_set.weight_kg), num(s.top_set.reps)),
                    Some(("Planned reps", format!("{}-{}", num(p.reps_min), num(p.reps_max)))),
                    None,
                ),
                why("One missed target is one data point; check readiness before changing anything.", None, Some("C1")),
            ],
            tier: CoachEvidenceTier::T5,
            action: CoachAction::TextOnly,
            data: Some(json!({ "reps": s.top_set.reps, "repsMin": p.reps_min })),
            confidence: None,
            tier_note: None,
        },
    ));
    out
}

pub fn add_load(ctx: &ExerciseCtx) -> RuleOutput {
    let mut out = empty();
    let (trig, p) = match (&ctx.pending, &ctx.planned) {
        (Some(t), Some(p)) => (t, p),
        _ => return out,
    };
    let next = next_load(ctx.exercise, trig.at_kg);
    let overshoot = trig.kind == AddLoadKind::Overshoot;
    let rule_id = if overshoot { CoachRuleId::C2cOvershoot } else { CoachRuleId::C2cProgress };
    let why_lines = vec![
        why(
            if overshoot {
                format!("Heaviest set passed the top of your range ({}) by 2+ reps with effort near plan.", num(p.reps_max))
            } else {
                format!("Every working set hit the top of the range ({}) at planned effort, two sessions running.", num(p.reps_max))
            },
            Some(("Current load", kg(trig.at_kg))),
            Some(CITE_C2C),
        ),
        why("Rule: add load, then restart reps at the bottom of the range.", None, Some("C2c")),
    ];
    let surfaces = if trig.overridden {
        vec![CoachSurface::Prescription]
    } else {
        vec![CoachSurface::Prescription, CoachSurface::InSet, CoachSurface::PostSession]
    };
    match next {
        NextLoad::Text { reason } => {
            out.suggestions.push(mk(
                Some(ctx),
                Mk {
                    rule_id,
                    exercise_id: Some(ctx.exercise.id.clone()),
                    anchor: trig.from_session_id.clone(),
                    severity: CoachSeverity::Suggest,
                    surfaces,
                    message: format!(
                        "top of the range two sessions running on {}. the smallest step may be a big jump here, so add a small add-on weight or keep adding reps first.",
                        kg(trig.at_kg)
                    ),
                    why: why_lines,
                    tier: CoachEvidenceTier::T5,
                    action: CoachAction::TextOnly,
                    data: Some(json!({ "fromKg": trig.at_kg, "fallback": match reason { TextReason::NoStep => "no_step", TextReason::StepTooBig => "step_too_big" } })),
                    confidence: None,
                    tier_note: None,
                },
            ));
            out
        }
        NextLoad::Kg { load_kg } => {
            let message = if overshoot {
                if trig.overridden {
                    format!("still at {}; ready to go up to {} whenever.", kg(trig.at_kg), kg(load_kg))
                } else {
                    format!("{} reps on {} is past the top. go to {} at your next normal-sleep session.", num(trig.reps), kg(trig.at_kg), kg(load_kg))
                }
            } else if trig.overridden {
                format!("still at {}; ready to go up to {} whenever.", kg(trig.at_kg), kg(load_kg))
            } else {
                format!("top of the range two sessions running. go to {} next session.", kg(load_kg))
            };
            let mut w = why_lines;
            w.push(why(
                "Step is about 2.5% for compounds, 5% for small machines.",
                Some(("Step", pct((load_kg - trig.at_kg) / trig.at_kg))),
                None,
            ));
            out.suggestions.push(mk(
                Some(ctx),
                Mk {
                    rule_id,
                    exercise_id: Some(ctx.exercise.id.clone()),
                    anchor: trig.from_session_id.clone(),
                    severity: CoachSeverity::Suggest,
                    surfaces,
                    message,
                    why: w,
                    tier: CoachEvidenceTier::T5,
                    action: CoachAction::SetLoad {
                        exercise_id: ctx.exercise.id.clone(),
                        load_kg,
                        reps: Some([p.reps_min, p.reps_max]),
                        rir: Some([p.rir_min, p.rir_max]),
                        sets: None,
                    },
                    data: Some(json!({ "fromKg": trig.at_kg, "toKg": load_kg, "trigger": match trig.kind { AddLoadKind::Overshoot => "overshoot", AddLoadKind::TwoSession => "two_session" } })),
                    confidence: None,
                    tier_note: None,
                },
            ));
            out
        }
    }
}

fn stall_surfaces() -> Vec<CoachSurface> {
    vec![CoachSurface::Prescription, CoachSurface::Weekly, CoachSurface::PostSession]
}

pub fn stall(ctx: &ExerciseCtx) -> RuleOutput {
    let mut out = empty();
    let a = &ctx.analysis;
    let id = ctx.exercise.id.clone();
    let p = ctx.planned.as_ref();
    if !a.stall.evaluable {
        out.not_evaluated.push(NotEvaluated {
            rule_id: "C2c-stall".into(),
            exercise_id: Some(id.clone()),
            reason: if ctx.inferred && a.n as f64 >= MIN_STALL_SESSIONS { NotEvaluatedReason::NoSnapshot } else { NotEvaluatedReason::TooFewSessions },
            detail: format!("{} sessions logged; stall check starts at {}", a.n, num(MIN_STALL_SESSIONS)),
        });
    }
    let c2 = c2_history(ctx);
    if a.is_drop && !a.stall.stalled && (c2.range_changes > 0.0 || c2.added_set) {
        let from = ctx.base_load_kg;
        let to = f64::max(0.0, crate::jsmath::round(from * 0.95 * 2.0) / 2.0);
        let drop = a.drop_pct.unwrap_or(f64::NAN);
        out.suggestions.push(mk(
            Some(ctx),
            Mk {
                rule_id: CoachRuleId::C2,
                exercise_id: Some(id.clone()),
                anchor: format!("drop:{}", ctx.latest.session_id),
                severity: CoachSeverity::Suggest,
                surfaces: vec![CoachSurface::Prescription, CoachSurface::PostSession],
                message: format!(
                    "{} fell {} below your usual after a plan change. drop to {} and rebuild with reps first.",
                    ctx.exercise.name.to_lowercase(),
                    pct(drop),
                    kg(to)
                ),
                why: vec![why(
                    "A further decline beyond the 10% noise band after a range or set change.",
                    Some(("Below median", pct(drop))),
                    Some("C2c-drop"),
                )],
                tier: CoachEvidenceTier::T5,
                action: CoachAction::SetLoad { exercise_id: id.clone(), load_kg: to, reps: p.map(|p| [p.reps_min, p.reps_max]), rir: None, sets: None },
                data: Some(json!({ "fromKg": from, "toKg": to })),
                confidence: None,
                tier_note: None,
            },
        ));
    }
    let p = match p {
        Some(p) if a.stall.stalled => p,
        _ => return out,
    };

    let drop_note = if a.is_drop { format!(" today was {}% down.", to_fixed(a.drop_pct.unwrap_or(f64::NAN) * 100.0, 0)) } else { String::new() };
    let base_why = why(
        format!("No new best e1RM in the last 6 of {} comparable sessions (estimate, ±10%).", a.n),
        Some(("Best before", format!("{} kg", to_fixed(a.stall.prior_best.unwrap_or(f64::NAN), 1)))),
        Some("C2c-stall"),
    );
    let band = if ctx.exercise.is_compound { &COMPOUND_BAND } else { &ISOLATION_BAND };
    let reps = [p.reps_min, p.reps_max];
    let heavier = shift_heavier(reps, ctx.exercise.is_compound);
    let can_add = direct_sets_for_muscle(ctx) + 1.0 <= MAX_DIRECT_SETS_PER_SESSION;
    let name = ctx.exercise.name.to_lowercase();
    let anchor = ctx.latest.session_id.clone();
    let variation = if ctx.exercise.is_compound { "variation" } else { "exercise" };

    let add_tried = c2.added_set || !can_add;
    if heavier.is_none() && add_tried && c2.range_changes >= 2.0 {
        out.suggestions.push(mk(
            Some(ctx),
            Mk {
                rule_id: CoachRuleId::C3,
                exercise_id: Some(id),
                anchor,
                severity: CoachSeverity::Suggest,
                surfaces: vec![CoachSurface::Weekly, CoachSurface::PostSession],
                message: format!("{name} is still stuck after rep-range and set changes. a different {variation} for the same muscle is now worth trying."),
                why: vec![base_why, why("Swaps come only after two block changes with no C2 step left. No trial shows swapping grows muscle faster.", None, Some("C3 · R12/R13"))],
                tier: CoachEvidenceTier::T5,
                action: CoachAction::TextOnly,
                data: Some(json!({ "rangeChanges": c2.range_changes })),
                confidence: None,
                tier_note: None,
            },
        ));
        return out;
    }
    if let Some(h) = heavier {
        out.suggestions.push(mk(
            Some(ctx),
            Mk {
                rule_id: CoachRuleId::C2cStall,
                exercise_id: Some(id.clone()),
                anchor,
                severity: CoachSeverity::Suggest,
                surfaces: stall_surfaces(),
                message: format!(
                    "{name} has been flat for {} sessions.{drop_note} no swap yet. keeping {}; next block {} to {} reps.",
                    a.n,
                    kg(ctx.base_load_kg),
                    num(h[0]),
                    num(h[1])
                ),
                why: vec![
                    base_why,
                    why(
                        format!("Rule: shift the rep range heavier (top −2, bottom −1) within {}-{} first.", num(band.min), num(band.max)),
                        None,
                        Some("C2 · R8b"),
                    ),
                ],
                tier: CoachEvidenceTier::T5,
                action: CoachAction::ChangeRepRange { exercise_id: id, reps: h },
                data: Some(json!({ "toMin": h[0], "toMax": h[1], "loadKg": ctx.base_load_kg })),
                confidence: None,
                tier_note: None,
            },
        ));
        return out;
    }
    if can_add && !c2.added_set {
        out.suggestions.push(mk(
            Some(ctx),
            Mk {
                rule_id: CoachRuleId::C2cStall,
                exercise_id: Some(id.clone()),
                anchor,
                severity: CoachSeverity::Suggest,
                surfaces: stall_surfaces(),
                message: format!(
                    "still stuck at {} after rep-range changes. adding one set next block; if that stalls too, we can try a different {variation}.",
                    kg(ctx.base_load_kg)
                ),
                why: vec![base_why, why("Rule: add one set, only while the muscle stays at 5 or fewer direct sets in a session.", None, Some("C2 · R7b"))],
                tier: CoachEvidenceTier::T5,
                action: CoachAction::AddSet { exercise_id: id },
                data: Some(json!({ "sets": p.sets + 1.0 })),
                confidence: None,
                tier_note: None,
            },
        ));
        return out;
    }
    let lighter: [f64; 2] = if ctx.exercise.is_compound { [6.0, 9.0] } else { [12.0, 15.0] };
    out.suggestions.push(mk(
        Some(ctx),
        Mk {
            rule_id: CoachRuleId::C2cStall,
            exercise_id: Some(id.clone()),
            anchor,
            severity: CoachSeverity::Suggest,
            surfaces: stall_surfaces(),
            message: format!("{name} is flat. try {} to {} reps at a lighter load for a block.", num(lighter[0]), num(lighter[1])),
            why: vec![base_why, why("Rule: lighter range after heavier shifts and set adds.", None, Some("C2"))],
            tier: CoachEvidenceTier::T5,
            action: CoachAction::ChangeRepRange { exercise_id: id, reps: lighter },
            data: None,
            confidence: None,
            tier_note: None,
        },
    ));
    out
}
