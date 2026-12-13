mod common;
use frog_domain::evidence::rules::*;
use serde_json::{json, Value};
fn ser<T: serde::Serialize>(t: T) -> Value { serde_json::to_value(t).unwrap() }

#[test]
fn parity() {
    let fx = common::load("rules");
    common::check(&fx, "tables", |_| {
        let labels: Value = Value::Object(
            [EvidenceTier::T1, EvidenceTier::T2, EvidenceTier::T3, EvidenceTier::T4, EvidenceTier::T5]
                .iter().map(|t| (t.as_str().to_string(), json!(evidence_tier_label(*t)))).collect(),
        );
        json!({ "EVIDENCE_RULES": EVIDENCE_RULES, "EVIDENCE_TIER_LABELS": labels })
    });
    common::check(&fx, "evidenceRule", |i| ser(evidence_rule(i.as_str().unwrap_or(""))));
    common::check(&fx, "weakestTier", |i| {
        let ids: Vec<&str> = i.as_array().unwrap().iter().filter_map(|x| x.as_str()).collect();
        ser(weakest_tier(&ids))
    });
}
