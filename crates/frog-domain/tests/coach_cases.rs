//! Ported assertions from coach.test.ts / rules.test.ts, run against the Rust engine on the
//! TS worked-example inputs (fixture `evaluateCoach` cases 0.. are case-01..19 points in order).
mod common;
use frog_domain::coach::evaluate::evaluate_coach;
use frog_domain::coach::types::*;
use serde_json::Value;

fn run(i: usize) -> CoachResult {
    let fx = common::load("coach");
    let cs = common::cases(&fx, "evaluateCoach");
    let input: CoachInput = serde_json::from_value(cs[i].0.clone()).unwrap();
    evaluate_coach(&input)
}
fn st<'a>(r: &'a CoachResult, id: &str) -> Option<&'a ExerciseCoachState> {
    r.per_exercise.iter().find(|(k, _)| k == id).map(|(_, s)| s)
}
fn plan_changing(r: &CoachResult) -> Vec<CoachRuleId> {
    r.suggestions.iter().filter(|s| !s.action.is_text_only()).map(|s| s.rule_id).collect()
}

#[test]
fn case01_flat_squat_needs_seventh_session() {
    let r = run(0);
    let s = st(&r, "squat").unwrap();
    assert_eq!(s.stalled, None);
    assert_eq!(s.comparable_sessions, 6.0);
    assert!(plan_changing(&r).is_empty() && r.suggestions.is_empty());
    assert!(r.not_evaluated.iter().any(|n| n.rule_id == "C2c-stall" && n.reason == NotEvaluatedReason::TooFewSessions));
    let e: Vec<f64> = s.session_e1rms.iter().map(|x| (x.e1rm * 100.0).round() / 100.0).collect();
    assert_eq!(e, vec![124.14, 120.0, 123.0, 124.14, 120.0, 123.0]);
    let r = run(1);
    assert_eq!(st(&r, "squat").unwrap().stalled, Some(true));
    let s = r.suggestions.iter().find(|s| s.rule_id == CoachRuleId::C2cStall).unwrap();
    assert_eq!(s.action, CoachAction::ChangeRepRange { exercise_id: "squat".into(), reps: [4.0, 6.0] });
}

#[test]
fn guardrails_every_suggestion_has_tier_and_why() {
    let fx = common::load("coach");
    let cs = common::cases(&fx, "evaluateCoach");
    for (inp, _) in cs.iter().take(40) {
        let r = evaluate_coach(&serde_json::from_value::<CoachInput>(inp.clone()).unwrap());
        for s in r.suggestions.iter().chain(r.suppressed.iter()) {
            assert!(!s.tier_note.is_empty() && !s.why.is_empty() && !s.message.is_empty());
        }
        // dormant rules always listed, never silently passed
        if !r.per_exercise.is_empty() { assert_eq!(r.not_evaluated.iter().filter(|n| n.reason == NotEvaluatedReason::Dormant).count(), 12); }
    }
}

#[test]
fn coach_off_returns_nothing_and_rule_off_suppresses() {
    let fx = common::load("coach");
    let cs = common::cases(&fx, "evaluateCoach");
    // The last 6 curated variants: [enabled:false, rulesOff, 27d, 29d, rule-dismiss, once-dismiss] follow the 19 fixtures' points.
    let mut found_off = false;
    let mut found_rule_off = false;
    for (inp, _) in cs.iter().take(120) {
        let input: CoachInput = serde_json::from_value(inp.clone()).unwrap();
        let prefs = input.prefs.clone().unwrap_or_default();
        if prefs.enabled == Some(false) {
            let r = evaluate_coach(&input);
            assert!(r.suggestions.is_empty() && r.per_exercise.is_empty());
            found_off = true;
        }
        if prefs.rules_off.as_ref().is_some_and(|v| v.contains(&CoachRuleId::C2cStall)) {
            let r = evaluate_coach(&input);
            assert!(!r.suggestions.iter().any(|s| s.rule_id == CoachRuleId::C2cStall));
            if let Some(s) = r.suppressed.iter().find(|s| s.rule_id == CoachRuleId::C2cStall) {
                assert_eq!(s.suppressed_by, Some(SuppressedBy::RuleOff));
                found_rule_off = true;
            }
        }
    }
    assert!(found_off && found_rule_off);
}

#[test]
fn pure_no_clock() {
    // evaluate_coach takes asOf explicitly; same input twice yields identical JSON.
    let a: Value = serde_json::to_value(run(5)).unwrap();
    let b: Value = serde_json::to_value(run(5)).unwrap();
    assert_eq!(a, b);
}
