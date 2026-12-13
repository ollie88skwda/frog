//! Port of coach/rules/volume.ts: C11 / C12 weekly volume, C19 carb display.
use crate::coach::constants::*;
use crate::coach::ctx::*;
use crate::coach::e1rm::median;
use crate::coach::history::work_sets_of;
use crate::coach::time::week_key;
use crate::coach::types::*;
use crate::domain::anatomy::{muscle_label, role_at, MuscleRole};
use serde_json::json;
use std::collections::HashSet;

#[derive(Debug, Clone, PartialEq)]
pub struct MuscleWeek {
    pub muscle: String,
    pub direct: f64,
    pub indirect: f64,
    pub total: f64,
    pub no_rir_count: f64,
}

fn is_primary_for(ex: &CoachExercise, muscle: &str) -> bool {
    ex.muscle_targets.iter().enumerate().any(|(i, t)| t.muscle == muscle && role_at(&ex.muscle_targets, i) == Some(MuscleRole::Primary))
}

/// Insertion-ordered (JS Map) fractional hard sets per muscle for sessions in [from, to).
pub fn weekly_muscle_sets(input: &CoachInput, from: f64, to: f64) -> Vec<MuscleWeek> {
    let mut out: Vec<MuscleWeek> = Vec::new();
    for s in &input.sessions {
        if s.started_at < from || s.started_at >= to {
            continue;
        }
        for b in &s.exercises {
            let ex = match input.exercise(&b.exercise_id) {
                Some(e) => e,
                None => continue,
            };
            for w in work_sets_of(&b.sets) {
                if w.rir.as_ref().is_some_and(|r| r.min > HARD_SET_RIR_MAX) {
                    continue;
                }
                for (i, t) in ex.muscle_targets.iter().enumerate() {
                    let direct = role_at(&ex.muscle_targets, i) == Some(MuscleRole::Primary);
                    let idx = match out.iter().position(|m| m.muscle == t.muscle) {
                        Some(i) => i,
                        None => {
                            out.push(MuscleWeek { muscle: t.muscle.clone(), direct: 0.0, indirect: 0.0, total: 0.0, no_rir_count: 0.0 });
                            out.len() - 1
                        }
                    };
                    let m = &mut out[idx];
                    if direct {
                        m.direct += 1.0;
                    } else {
                        m.indirect += INDIRECT_CREDIT;
                    }
                    m.total = m.direct + m.indirect;
                    if w.rir.is_none() {
                        m.no_rir_count += 1.0;
                    }
                }
            }
        }
    }
    out
}

const WEEK_MS: f64 = 7.0 * 86_400_000.0;

pub fn volume(input: &CoachInput, as_of: f64, tz: &crate::tz::Tz, stalled_by_exercise: &dyn Fn(&str) -> bool, last_session_rir_ok: &dyn Fn(&str) -> bool) -> RuleOutput {
    let mut out = empty();
    let this_week = crate::coach::time::local_day_start(week_key(as_of, tz, COACH_WEEK_START), tz);
    let w1 = weekly_muscle_sets(input, this_week - WEEK_MS, this_week);
    let w2 = weekly_muscle_sets(input, this_week - 2.0 * WEEK_MS, this_week - WEEK_MS);
    if w1.is_empty() && w2.is_empty() {
        return out;
    }
    let plan: &[CoachPlanSlot] = input.plan.as_deref().unwrap_or(&[]);
    for a in &w1 {
        let muscle = a.muscle.as_str();
        let b = w2.iter().find(|m| m.muscle == a.muscle);
        let label = muscle_label(muscle).to_lowercase();
        let anchor = num(this_week);
        if a.total >= VOLUME_BAND.high {
            let target = input.exercises.iter().find(|ex| stalled_by_exercise(&ex.id) && is_primary_for(ex, muscle));
            if let Some(target) = target {
                out.suggestions.push(mk(
                    None,
                    Mk {
                        rule_id: CoachRuleId::C12,
                        exercise_id: Some(target.id.clone()),
                        anchor,
                        severity: CoachSeverity::Suggest,
                        surfaces: vec![CoachSurface::Weekly],
                        message: format!("{label} got {} hard sets last week and its lifts are stalled. trim one set on {} before adding anything else.", num(a.total), target.name.to_lowercase()),
                        why: vec![why(
                            format!("{} fractional hard sets last week (20+ band) with a stalled lift.", num(a.total)),
                            Some(("Weekly hard sets", num(a.total))),
                            Some("C12 · Pelland 2026 PMID 41343037 (diminishing returns only)"),
                        )],
                        tier: CoachEvidenceTier::T5,
                        action: CoachAction::RemoveSet { exercise_id: target.id.clone(), count: 1.0 },
                        data: Some(json!({ "total": a.total })),
                        confidence: None,
                        tier_note: None,
                    },
                ));
            }
            continue;
        }
        if let Some(b) = b {
            if a.total >= VOLUME_BAND.low && b.total >= VOLUME_BAND.low && b.total < VOLUME_BAND.high && last_session_rir_ok(muscle) {
                let slots: Vec<(usize, &CoachPlanSlot)> =
                    plan.iter().enumerate().filter(|(_, s)| input.exercise(&s.exercise_id).is_some_and(|ex| is_primary_for(ex, muscle))).collect();
                let direct = |day: Option<&str>, sl: usize| -> f64 {
                    plan.iter()
                        .enumerate()
                        .filter(|(i, x)| match day {
                            Some(d) if !d.is_empty() => x.day_key.as_deref() == Some(d),
                            _ => *i == sl,
                        })
                        .fold(0.0, |n, (_, x)| {
                            let mine = input.exercise(&x.exercise_id).is_some_and(|ex| is_primary_for(ex, muscle));
                            n + if mine { x.planned.sets } else { 0.0 }
                        })
                };
                let pick = slots.iter().find(|(i, s)| direct(s.day_key.as_deref(), *i) + 1.0 <= MAX_DIRECT_SETS_PER_SESSION);
                let pick = match pick {
                    Some((_, p)) => *p,
                    None => continue,
                };
                let ex = match input.exercise(&pick.exercise_id) {
                    Some(e) => e,
                    None => continue,
                };
                out.suggestions.push(mk(
                    None,
                    Mk {
                        rule_id: CoachRuleId::C11,
                        exercise_id: Some(pick.exercise_id.clone()),
                        anchor,
                        severity: CoachSeverity::Suggest,
                        surfaces: vec![CoachSurface::Weekly],
                        message: format!("{label} has been in the 10 to 20 set range two weeks running with reps in reserve. add one set to {}.", ex.name.to_lowercase()),
                        why: vec![
                            why(
                                "Two weeks in the 10-20 weekly hard-set band with 2+ reps left.",
                                Some(("Last two weeks", format!("{} → {} sets", num(b.total), num(a.total)))),
                                Some("C11 · R7b · Baz-Valle 2022 PMID 35291645"),
                            ),
                            why("Planning range 2-5 direct sets per session; the added set keeps it at 5 or fewer.", None, None),
                        ],
                        tier: CoachEvidenceTier::T5,
                        action: CoachAction::AddSet { exercise_id: pick.exercise_id.clone() },
                        data: Some(json!({ "total": a.total })),
                        confidence: None,
                        tier_note: None,
                    },
                ));
            }
        }
    }
    out
}

/// C19. `mk_ctx` is TS's third arg (the ctx handed to `mk`).
pub fn c19(ex: (&str, &str), sessions: &[SessionE1rmEntry], mk_ctx: Option<&ExerciseCtx>) -> Vec<CoachSuggestion> {
    let with_carbs: Vec<&SessionE1rmEntry> = sessions.iter().filter(|s| s.carbs_g.is_some()).collect();
    if with_carbs.len() < C19_MIN_PATTERN * 2 {
        return vec![];
    }
    let carbs: Vec<f64> = with_carbs.iter().filter_map(|s| s.carbs_g).collect();
    let Ok(cut) = median(&carbs) else { return vec![] };
    let low: Vec<&&SessionE1rmEntry> = with_carbs.iter().filter(|s| s.carbs_g.unwrap_or(f64::NAN) < cut).collect();
    let high: Vec<&&SessionE1rmEntry> = with_carbs.iter().filter(|s| s.carbs_g.unwrap_or(f64::NAN) >= cut).collect();
    if low.len() < C19_MIN_PATTERN || high.is_empty() {
        return vec![];
    }
    let Ok(high_median) = median(&high.iter().map(|s| s.e1rm).collect::<Vec<_>>()) else { return vec![] };
    if !low.iter().all(|s| s.e1rm < high_median) {
        return vec![];
    }
    let last = match with_carbs.last() {
        Some(l) => l,
        None => return vec![],
    };
    let _: HashSet<u8> = HashSet::new();
    vec![mk(
        mk_ctx,
        Mk {
            rule_id: CoachRuleId::C19,
            exercise_id: Some(ex.0.to_string()),
            anchor: last.session_id.clone(),
            severity: CoachSeverity::Info,
            surfaces: vec![CoachSurface::PostSession],
            message: format!(
                "{} sessions with less pre-workout carbs were all below your usual {} estimate. just a pattern, not a target.",
                low.len(),
                ex.1.to_lowercase()
            ),
            why: vec![
                why(
                    format!("Sessions under {} g carbs: {}, each below the {} median of the rest.", num(crate::jsmath::round(cut)), low.len(), kg(high_median)),
                    None,
                    Some("C19"),
                ),
                why("Correlation, not proof. No carb target is implied.", None, None),
            ],
            tier: CoachEvidenceTier::T5,
            action: CoachAction::TextOnly,
            data: None,
            confidence: None,
            tier_note: None,
        },
    )]
}
