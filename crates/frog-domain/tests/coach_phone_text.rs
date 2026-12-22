//! B1: no coach line on the phone names a weight, over every message the parity fixtures produce.
mod common;
use frog_domain::coach::evaluate::evaluate_coach;
use frog_domain::coach::phone_text::{names_a_share_of_weight, names_a_weight, text_without_weight, why_without_weight};
use frog_domain::coach::types::{CoachInput, CoachSuggestion};
use std::collections::BTreeMap;

#[test]
fn no_coach_text_names_a_weight() {
    let fx = common::load("coach");
    let mut seen: BTreeMap<String, String> = BTreeMap::new();
    let mut weighted = 0;
    for case in fx["evaluateCoach"].as_array().unwrap() {
        let i = case.get("input").or_else(|| case.get("in")).or_else(|| case.get("i")).unwrap_or(case);
        let r = evaluate_coach(&serde_json::from_value::<CoachInput>(i.clone()).unwrap());
        let all: Vec<CoachSuggestion> = r.suggestions.into_iter().chain(r.suppressed).chain(r.banner).collect();
        for s in all {
            weighted += names_a_weight(&s.message) as i32;
            let t = text_without_weight(&s);
            assert!(!names_a_weight(&t), "{t}");
            let why = why_without_weight(&s);
            assert!(!names_a_weight(&why) && !names_a_share_of_weight(&why) && !names_a_share_of_weight(&t), "{why} / {t}");
            assert!(!t.contains("  ") && !t.contains(" ,") && !t.contains(" ."), "{t}");
            seen.insert(format!("{:?} {}", s.rule_id, s.message), format!("{t} | {why}"));
        }
    }
    assert!(weighted > 0);
    for (k, v) in seen {
        println!("{k}\n   => {v}");
    }
}
