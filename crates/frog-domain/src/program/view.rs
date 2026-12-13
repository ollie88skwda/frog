//! Port of program/view.ts. Template (+ philosophy, answers, overrides) -> flat `ProgramView`.
//! `viewFromRoutines` does not exist in TS (only mentioned in a comment).
use super::rules::PROGRAM_RULES as R;
use super::types::*;
use crate::jsmath;
use serde::{Deserialize, Serialize};

/// TS `Partial<Pick<BuilderAnswers, "schedule" | "goal" | "minutes">>`.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct ViewAnswers {
    pub schedule: Option<ProgramSchedule>,
    pub goal: Option<ProgramGoal>,
    pub minutes: Option<f64>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct ViewOptions {
    pub philosophy: Option<Philosophy>,
    pub answers: Option<ViewAnswers>,
    pub overrides: Option<Vec<SlotOverride>>,
}

/// R18b: roughly a third of normal sets, min 1 per exercise.
pub fn maintain_sets(sets: f64) -> f64 {
    f64::max(1.0, (sets * R.maintain_share).ceil())
}

fn clamp_sets(n: f64) -> f64 {
    f64::max(1.0, jsmath::round(n))
}

/// Reps for a slot under the rep-bias switch (D4).
pub fn reps_for(heavy_reps: Option<[f64; 2]>, rx: &SlotPrescription, rep_bias: RepBias) -> [f64; 2] {
    if rep_bias == RepBias::Heavy {
        if let Some(h) = heavy_reps {
            return h;
        }
    }
    rx.reps
}

fn apply_overrides(slot: &ViewSlot, session_id: &str, overrides: &[SlotOverride]) -> Option<ViewSlot> {
    let mut out = slot.clone();
    for o in overrides {
        if o.slot != slot.slot {
            continue;
        }
        if let Some(s) = &o.session {
            if s != session_id {
                continue;
            }
        }
        if o.remove == Some(true) {
            return None;
        }
        let mut rx = out.rx.clone();
        if let Some(n) = o.sets {
            rx.sets = clamp_sets(n);
        }
        if let Some(r) = o.reps {
            rx.reps = r;
        }
        if let Some(r) = o.rir {
            rx.rir = r;
        }
        if let Some(r) = o.rest_sec {
            rx.rest_sec = r;
        }
        out.rx = rx;
    }
    Some(out)
}

pub fn view_of(template: &ProgramTemplate, opts: &ViewOptions) -> ProgramView {
    let philosophy = opts.philosophy.unwrap_or(template.philosophy);
    let answers = opts.answers.clone().unwrap_or_default();
    let goal = answers.goal.unwrap_or(template.goal);
    let overrides: &[SlotOverride] = opts.overrides.as_deref().unwrap_or(&[]);

    let sessions: Vec<ViewSession> = template
        .sessions
        .iter()
        .map(|s| ViewSession {
            id: s.id.clone(),
            name: s.name.clone(),
            slots: s
                .slots
                .iter()
                .flat_map(|slot| {
                    if let Some(only) = &slot.only_sessions {
                        if !only.contains(&s.id) {
                            return vec![];
                        }
                    }
                    let base_sets = slot
                        .per_session
                        .as_ref()
                        .and_then(|m| m.get(&s.id))
                        .and_then(|o| o.sets)
                        .unwrap_or(slot.rx.sets);
                    let sets = if goal == ProgramGoal::Maintain { maintain_sets(base_sets) } else { base_sets };
                    let mut rx = slot.rx.clone();
                    rx.sets = sets;
                    rx.reps = reps_for(slot.heavy_reps, &slot.rx, philosophy.rep_bias);
                    let base = ViewSlot {
                        slot: slot.slot.clone(),
                        role: slot.role,
                        credits: slot.credits.clone(),
                        region: Some(slot.region),
                        rx,
                        first_set_max: slot.first_set_max,
                        rules: Some(slot.rules.clone()),
                    };
                    match apply_overrides(&base, &s.id, overrides) {
                        Some(v) => vec![v],
                        None => vec![],
                    }
                })
                .collect(),
        })
        .collect();

    ProgramView {
        schedule: answers.schedule.unwrap_or_else(|| template.schedule.clone()),
        rotation: template.rotation,
        sessions,
        block: Some(template.block.clone()),
        goal,
        philosophy: Some(PhilosophyLite { rep_bias: philosophy.rep_bias, first_set: philosophy.first_set }),
        max_minutes: answers.minutes,
    }
}
