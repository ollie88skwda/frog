//! Port of coach/ctx.ts: per-exercise context + suggestion builder + formatters.
use super::constants::DAY_MS;
use super::history::{AddLoadTrigger, Analysis, ExSession};
use super::types::*;
use crate::jsmath;
use serde_json::Value;

#[derive(Debug, Clone, PartialEq)]
pub struct Readiness {
    pub session_id: String,
    pub sleep_h: Option<f64>,
    pub stress: Option<f64>,
    pub short_sleep: bool,
    pub high_stress: bool,
    pub bad: bool,
    pub back_to_back_short: bool,
}

pub struct ExerciseCtx<'a> {
    pub input: &'a CoachInput,
    pub as_of: f64,
    pub tz: crate::tz::Tz,
    pub exercise: &'a CoachExercise,
    pub hist: Vec<ExSession>,
    pub win: Vec<ExSession>,
    pub prog_win: Vec<ExSession>,
    pub analysis: Analysis,
    pub latest: ExSession,
    pub planned: Option<PlannedTarget>,
    pub readiness: Option<Readiness>,
    pub current_session: Option<&'a CoachSession>,
    pub prev: Option<ExSession>,
    pub gap_days: f64,
    pub rir_coverage: Option<f64>,
    pub inferred: bool,
    pub deload_active: Option<DeloadActive>,
    pub pending: Option<AddLoadTrigger>,
    pub base_load_kg: f64,
    pub restart: bool,
    pub week_start: f64,
    pub is_last_in_current: bool,
}

#[derive(Debug, Clone, Default)]
pub struct RuleOutput {
    pub suggestions: Vec<CoachSuggestion>,
    pub not_evaluated: Vec<NotEvaluated>,
}

pub fn empty() -> RuleOutput {
    RuleOutput::default()
}

pub fn tier_note(t: CoachEvidenceTier) -> &'static str {
    match t {
        CoachEvidenceTier::T1 => "Based on strong trial evidence.",
        CoachEvidenceTier::T2 => "Based on several trials.",
        CoachEvidenceTier::T3 => "Based on a small study.",
        CoachEvidenceTier::T4 => "Based on observational or small studies.",
        CoachEvidenceTier::T5 => "A practical default, not trial-tested.",
    }
}

/// JS `x.toFixed(d)` incl. sign, NaN and Infinity handling.
pub fn to_fixed(x: f64, d: usize) -> String {
    if x.is_nan() {
        return "NaN".into();
    }
    if x.is_infinite() {
        return if x > 0.0 { "Infinity".into() } else { "-Infinity".into() };
    }
    if x < 0.0 {
        let s = jsmath::to_fixed(-x, d);
        return format!("-{s}");
    }
    jsmath::to_fixed(if x == 0.0 { 0.0 } else { x }, d)
}

/// JS `String(n)` for a number.
pub fn num(x: f64) -> String {
    jsmath::num_to_string(x)
}

/// kg for messages: trims trailing zeros ("82", "102.5").
pub fn kg(x: f64) -> String {
    let v = to_fixed(x, 2).parse::<f64>().unwrap_or(f64::NAN);
    format!("{} kg", num(v))
}

pub fn pct(x: f64) -> String {
    format!("{}%", to_fixed(x * 100.0, 1))
}

pub fn days_between(a: f64, b: f64) -> f64 {
    ((b - a) / DAY_MS).floor()
}

pub struct Mk {
    pub rule_id: CoachRuleId,
    pub exercise_id: Option<String>,
    /// Pre-formatted anchor (string or JS-number string).
    pub anchor: String,
    pub severity: CoachSeverity,
    pub surfaces: Vec<CoachSurface>,
    pub message: String,
    pub why: Vec<WhyLine>,
    pub tier: CoachEvidenceTier,
    pub action: CoachAction,
    pub data: Option<Value>,
    pub confidence: Option<Confidence>,
    pub tier_note: Option<String>,
}

pub fn rule_str(r: CoachRuleId) -> String {
    serde_json::to_value(r).ok().and_then(|v| v.as_str().map(String::from)).unwrap_or_default()
}

pub fn mk(ctx: Option<&ExerciseCtx>, p: Mk) -> CoachSuggestion {
    let sets: f64 = ctx.map_or(0.0, |c| c.win.iter().map(|s| s.sets.len() as f64).fold(0.0, |a, b| a + b));
    let skipped: f64 = ctx.map_or(0.0, |c| {
        let from = c.hist.len().saturating_sub(6);
        c.hist[from..].iter().fold(0.0, |a, s| a + s.skipped_no_rir)
    });
    CoachSuggestion {
        id: format!("{}:{}:{}", rule_str(p.rule_id), p.exercise_id.as_deref().unwrap_or("all"), p.anchor),
        rule_id: p.rule_id,
        severity: p.severity,
        surfaces: p.surfaces,
        exercise_id: p.exercise_id,
        message: p.message,
        why: p.why,
        evidence_tier: p.tier,
        tier_note: p.tier_note.unwrap_or_else(|| tier_note(p.tier).to_string()),
        confidence: p.confidence.unwrap_or(if ctx.is_some_and(|c| c.inferred) { Confidence::Low } else { Confidence::Medium }),
        action: p.action,
        data: p.data,
        superseded_by: None,
        suppressed_by: None,
        inputs_used: InputsUsed { sessions: ctx.map_or(0.0, |c| c.win.len() as f64), sets, skipped_no_rir: skipped },
    }
}

pub fn why(text: impl Into<String>, stat: Option<(&str, String)>, cite: Option<&str>) -> WhyLine {
    WhyLine {
        text: text.into(),
        stat: stat.map(|(l, v)| WhyStat { label: l.to_string(), value: v }),
        cite: cite.map(String::from),
    }
}
