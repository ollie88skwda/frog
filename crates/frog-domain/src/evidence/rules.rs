//! Port of evidence/rules.ts (rule library F10). Table generated from the TS source and verified via dump fixture.
use serde::Serialize;

/// Evidence tier: T1 meta-analysis ... T5 practical default.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub enum EvidenceTier {
    T1,
    T2,
    T3,
    T4,
    T5,
}

impl EvidenceTier {
    pub fn as_str(self) -> &'static str {
        match self {
            EvidenceTier::T1 => "T1",
            EvidenceTier::T2 => "T2",
            EvidenceTier::T3 => "T3",
            EvidenceTier::T4 => "T4",
            EvidenceTier::T5 => "T5",
        }
    }
    fn number(self) -> u32 {
        match self {
            EvidenceTier::T1 => 1,
            EvidenceTier::T2 => 2,
            EvidenceTier::T3 => 3,
            EvidenceTier::T4 => 4,
            EvidenceTier::T5 => 5,
        }
    }
}

pub fn evidence_tier_label(t: EvidenceTier) -> &'static str {
    match t {
        EvidenceTier::T1 => "Meta-analysis or systematic review of trials",
        EvidenceTier::T2 => "Trial in trained lifters with direct size measures",
        EvidenceTier::T3 => "Trial in untrained lifters, or indirect measures",
        EvidenceTier::T4 => "Mechanistic model or expert consensus",
        EvidenceTier::T5 => "Practical default, no direct data",
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct RuleCite {
    pub label: &'static str,
    pub pmid: &'static str,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EvidenceRule {
    pub id: &'static str,
    pub tier: EvidenceTier,
    pub plain: &'static str,
    pub tier_note: &'static str,
    pub cites: &'static [RuleCite],
}

pub const EVIDENCE_RULES: &[EvidenceRule] = &[
    EvidenceRule {
        id: "R1",
        tier: EvidenceTier::T1,
        plain: "Any split that fits your week works; full body was not better or worse at matched weekly volume.",
        tier_note: "Pooled analyses agree once weekly volume is matched.",
        cites: &[RuleCite { label: "Ramos-Campo 2024", pmid: "38595233" }, RuleCite { label: "Pelland 2026", pmid: "41343037" }],
    },
    EvidenceRule {
        id: "R2",
        tier: EvidenceTier::T5,
        plain: "Keep the same exercises for a block while you progress loads; that makes progress easy to read.",
        tier_note: "A practical default; no trial tests this exact setting.",
        cites: &[],
    },
    EvidenceRule {
        id: "R3",
        tier: EvidenceTier::T4,
        plain: "Repeating the same full-body session is a schedule choice; it is not shown better or worse at matched volume.",
        tier_note: "No trial tests this exact design.",
        cites: &[],
    },
    EvidenceRule {
        id: "R4",
        tier: EvidenceTier::T1,
        plain: "Spread weekly sets over at least two sessions per muscle when practical. For size at equal volume it makes little difference; for strength it helps.",
        tier_note: "Consistent across the pooled data.",
        cites: &[RuleCite { label: "Pelland 2026", pmid: "41343037" }, RuleCite { label: "Schoenfeld 2019", pmid: "30558493" }],
    },
    EvidenceRule {
        id: "R5",
        tier: EvidenceTier::T4,
        plain: "How often you train a muscle is a scheduling choice, not a target; at matched volume the size effect is compatible with negligible.",
        tier_note: "Rests on a pooled model with a wide interval.",
        cites: &[RuleCite { label: "Pelland 2026", pmid: "41343037" }],
    },
    EvidenceRule {
        id: "R6",
        tier: EvidenceTier::T4,
        plain: "More weekly hard sets help up to a point, with diminishing returns. About 10-20 per muscle is a starting range, not a landmark.",
        tier_note: "The direction is well supported; the 10-20 band and the RIR-4 hard-set line are practical defaults.",
        cites: &[RuleCite { label: "Schoenfeld 2017", pmid: "27433992" }, RuleCite { label: "Baz-Valle 2022", pmid: "35291645" }, RuleCite { label: "Pelland 2026", pmid: "41343037" }, RuleCite { label: "Schoenfeld 2019", pmid: "30153194" }],
    },
    EvidenceRule {
        id: "R7",
        tier: EvidenceTier::T4,
        plain: "Helper (indirect) sets count as half a set toward a muscle's weekly total.",
        tier_note: "A modelling assumption, the best fit in one pooled model.",
        cites: &[],
    },
    EvidenceRule {
        id: "R7b",
        tier: EvidenceTier::T5,
        plain: "Planning range: about 2-5 direct sets per muscle per session. No study sets a cap; this is about fatigue and session length.",
        tier_note: "A practical default; no trial tests this exact setting.",
        cites: &[RuleCite { label: "Schoenfeld 2019", pmid: "30153194" }],
    },
    EvidenceRule {
        id: "R8",
        tier: EvidenceTier::T1,
        plain: "Light and heavy loads grew muscle similarly when sets were taken near failure; pick a range you can reach with good form.",
        tier_note: "Consistent across several meta-analyses.",
        cites: &[RuleCite { label: "Lopez 2021", pmid: "33433148" }, RuleCite { label: "Schoenfeld 2017", pmid: "28834797" }, RuleCite { label: "Carvalho 2022", pmid: "35015560" }],
    },
    EvidenceRule {
        id: "R8b",
        tier: EvidenceTier::T5,
        plain: "Work in 3-9 reps on main and compound lifts, mostly 4-8; isolation can use 10-15. A practical choice, not the only valid one.",
        tier_note: "The wide-load finding is T1; the specific band is a practical choice.",
        cites: &[RuleCite { label: "Lopez 2021", pmid: "33433148" }, RuleCite { label: "Schoenfeld 2017", pmid: "28834797" }],
    },
    EvidenceRule {
        id: "R9",
        tier: EvidenceTier::T5,
        plain: "Double progression: add reps inside the range, then add load. No trial compares it with other progression schemes in trained lifters.",
        tier_note: "Load and rep progression showed no clear size difference.",
        cites: &[RuleCite { label: "Plotkin 2022", pmid: "36199287" }],
    },
    EvidenceRule {
        id: "R10",
        tier: EvidenceTier::T5,
        plain: "Train most working sets at about 1-3 reps in reserve; the last set of an isolation exercise can go to 0-1. Failure is not needed.",
        tier_note: "Failure vs non-failure is close to even; the 1-3 band is an untested default.",
        cites: &[RuleCite { label: "Grgic 2022", pmid: "33497853" }, RuleCite { label: "Robinson 2024", pmid: "38970765" }],
    },
    EvidenceRule {
        id: "R11",
        tier: EvidenceTier::T3,
        plain: "Reps in reserve is an estimate. It is least accurate on early sets, so check it against logged reps.",
        tier_note: "Accuracy studies in trained and untrained lifters.",
        cites: &[RuleCite { label: "Refalo 2024", pmid: "37967832" }, RuleCite { label: "Remmert 2023", pmid: "37036795" }],
    },
    EvidenceRule {
        id: "R12",
        tier: EvidenceTier::T4,
        plain: "Region and muscle length matter more than the joint action alone; head-to-head trials found similar whole-muscle growth across joint-action choices. Both views are valid ways to organise.",
        tier_note: "A handful of small head-to-head trials; joint action itself has no direct test.",
        cites: &[RuleCite { label: "Plotkin 2023", pmid: "37877099" }, RuleCite { label: "Kobayashi 2026", pmid: "42829982" }, RuleCite { label: "Larsen 2025", pmid: "40692697" }],
    },
    EvidenceRule {
        id: "R12b",
        tier: EvidenceTier::T5,
        plain: "Cover each region of a muscle: squat or leg press plus leg extension for quads, a seated curl for hamstrings, an overhead extension for triceps.",
        tier_note: "Each region note cites its own small trial; the menu as a whole is a practical default.",
        cites: &[],
    },
    EvidenceRule {
        id: "R13",
        tier: EvidenceTier::T5,
        plain: "Stable, well-loaded exercises are easier to load and progress. That is a practical reason, not a size claim.",
        tier_note: "Machine vs free-weight size difference is near zero.",
        cites: &[RuleCite { label: "Haugen 2023", pmid: "37582807" }],
    },
    EvidenceRule {
        id: "R14",
        tier: EvidenceTier::T1,
        plain: "Lengthened partials are a valid size tool but are not shown better than full range.",
        tier_note: "Reviews favour full range for lower-body size.",
        cites: &[RuleCite { label: "Pallares 2021", pmid: "34170576" }, RuleCite { label: "Plotkin 2026", pmid: "42841600" }],
    },
    EvidenceRule {
        id: "R15",
        tier: EvidenceTier::T4,
        plain: "Rest 2-3 minutes on heavy multi-joint lifts and 60-90 seconds on accessory and isolation sets.",
        tier_note: "Which slots count as heavy is inference.",
        cites: &[RuleCite { label: "Schoenfeld 2016", pmid: "26605807" }, RuleCite { label: "Singer 2024", pmid: "39205815" }],
    },
    EvidenceRule {
        id: "R15b",
        tier: EvidenceTier::T4,
        plain: "Shorter sessions: trim sets on low-priority lifts or shorten accessory rest.",
        tier_note: "Small number of studies on time-savers.",
        cites: &[RuleCite { label: "Zhang 2025", pmid: "39903375" }, RuleCite { label: "Davies 2021", pmid: "33475986" }],
    },
    EvidenceRule {
        id: "R15d",
        tier: EvidenceTier::T4,
        plain: "About 60 seconds of rest can match longer rest when weekly volume load is matched.",
        tier_note: "Not shown in trained lifters.",
        cites: &[RuleCite { label: "Longo 2022", pmid: "35622106" }],
    },
    EvidenceRule {
        id: "R16",
        tier: EvidenceTier::T1,
        plain: "Exercise order showed no detectable size effect, so order your session for convenience and safety.",
        tier_note: "A pooled effect near zero.",
        cites: &[RuleCite { label: "Nunes 2021", pmid: "32077380" }],
    },
    EvidenceRule {
        id: "R17",
        tier: EvidenceTier::T5,
        plain: "A deload is a fatigue and recovery tool: half the sets, same loads, 3-4 reps in reserve, about every 4-6 weeks. Its effect on size is unknown.",
        tier_note: "No trained-lifter size trial of a volume-cut deload was found.",
        cites: &[RuleCite { label: "Coleman 2024", pmid: "38274324" }, RuleCite { label: "Pancar 2026", pmid: "41730991" }, RuleCite { label: "Rogerson 2024", pmid: "38499934" }],
    },
    EvidenceRule {
        id: "R17b",
        tier: EvidenceTier::T5,
        plain: "Warm up the first heavy lift with about 40% for 6 then 80% for 3, and later lifts with one set at 60-70%. Warm-ups never count toward volume.",
        tier_note: "Acute-performance data only.",
        cites: &[RuleCite { label: "Ribeiro 2020", pmid: "32971729" }],
    },
    EvidenceRule {
        id: "R18",
        tier: EvidenceTier::T4,
        plain: "Time off is not a size cliff: loss was not significant at 12-24 weeks in the studied group.",
        tier_note: "Older adults; extrapolated to trained lifters.",
        cites: &[RuleCite { label: "Grgic 2022", pmid: "36360927" }],
    },
    EvidenceRule {
        id: "R18b",
        tier: EvidenceTier::T4,
        plain: "Busy or injured weeks: about a third of normal weekly sets kept group-average size in young adults.",
        tier_note: "Group means only, extrapolated.",
        cites: &[RuleCite { label: "Bickel 2011", pmid: "21131862" }, RuleCite { label: "Grgic 2022", pmid: "36360927" }],
    },
    EvidenceRule {
        id: "R22",
        tier: EvidenceTier::T4,
        plain: "One short night or one stressful day is not a reason to change your weekly volume.",
        tier_note: "The link to growth is extrapolated.",
        cites: &[RuleCite { label: "Campbell 2021", pmid: "33404378" }],
    },
    EvidenceRule {
        id: "R25",
        tier: EvidenceTier::T5,
        plain: "Consider a deload when weekly best e1RM falls more than 2.5% two Monday-Sunday weeks in a row at planned effort.",
        tier_note: "A practical default; no trial tests this exact setting.",
        cites: &[RuleCite { label: "Pancar 2026", pmid: "41730991" }],
    },
    EvidenceRule {
        id: "C1",
        tier: EvidenceTier::T5,
        plain: "One missed target is one data point. Check that day's sleep, stress and caffeine before changing anything.",
        tier_note: "A practical default; no trial tests this exact setting.",
        cites: &[],
    },
    EvidenceRule {
        id: "C2",
        tier: EvidenceTier::T5,
        plain: "After a confirmed stall, shift the rep range heavier or add a set before cutting load.",
        tier_note: "A practical default; no trial tests this exact setting.",
        cites: &[RuleCite { label: "Plotkin 2022", pmid: "36199287" }],
    },
    EvidenceRule {
        id: "C2c",
        tier: EvidenceTier::T5,
        plain: "Progression arithmetic: e1RM from reps plus reps in reserve, a 10% noise band, and a stall means 7+ comparable sessions with no new best in the last 6.",
        tier_note: "A practical default; no trial tests this exact setting.",
        cites: &[],
    },
    EvidenceRule {
        id: "C3",
        tier: EvidenceTier::T5,
        plain: "Do not switch exercises after a single stall.",
        tier_note: "A practical default; no trial tests this exact setting.",
        cites: &[],
    },
    EvidenceRule {
        id: "C4",
        tier: EvidenceTier::T5,
        plain: "If logged reps in reserve run well below target for a week, raise the target by 1 instead of changing load.",
        tier_note: "A practical default; no trial tests this exact setting.",
        cites: &[RuleCite { label: "Refalo 2024", pmid: "37967832" }],
    },
    EvidenceRule {
        id: "C5",
        tier: EvidenceTier::T5,
        plain: "If logged reps in reserve run well above target, lower the target by 1, but keep compound work at 1 or more.",
        tier_note: "A practical default; no trial tests this exact setting.",
        cites: &[],
    },
    EvidenceRule {
        id: "C7",
        tier: EvidenceTier::T5,
        plain: "On a short-sleep or high-stress day keep the plan; hold the load, and trim one set only if performance clearly drops.",
        tier_note: "A practical default; no trial tests this exact setting.",
        cites: &[],
    },
    EvidenceRule {
        id: "C8",
        tier: EvidenceTier::T4,
        plain: "Do not change weekly volume because of one bad sleep or stress reading.",
        tier_note: "Wellness scores link only weakly to training load.",
        cites: &[RuleCite { label: "Campbell 2021", pmid: "33404378" }],
    },
    EvidenceRule {
        id: "C10",
        tier: EvidenceTier::T5,
        plain: "Two or more weeks of short sleep with a falling weekly best: check sleep and consider a deload.",
        tier_note: "A practical default; no trial tests this exact setting.",
        cites: &[],
    },
    EvidenceRule {
        id: "C11",
        tier: EvidenceTier::T5,
        plain: "Keep weekly hard sets per muscle inside a practical 10-20 range; add a set only after two weeks at target reps with 2+ reps in reserve.",
        tier_note: "The 12-20 core has low-certainty support; the 10 floor is a default.",
        cites: &[RuleCite { label: "Baz-Valle 2022", pmid: "35291645" }, RuleCite { label: "Camargo 2026", pmid: "42461790" }, RuleCite { label: "Schoenfeld 2019", pmid: "30153194" }],
    },
    EvidenceRule {
        id: "C12",
        tier: EvidenceTier::T5,
        plain: "At 20 or more weekly sets with a stalled lift, consider trimming 1-2 sets.",
        tier_note: "Supports diminishing returns only.",
        cites: &[RuleCite { label: "Pelland 2026", pmid: "41343037" }],
    },
    EvidenceRule {
        id: "C13",
        tier: EvidenceTier::T4,
        plain: "There is no per-session volume ceiling; the study usually cited for one was retracted.",
        tier_note: "A retraction, not a finding.",
        cites: &[],
    },
    EvidenceRule {
        id: "C14",
        tier: EvidenceTier::T5,
        plain: "Deload form: half the sets (rounded down, at least 1 per exercise), same loads, 3-4 reps in reserve, same frequency.",
        tier_note: "A practical default; no trial tests this exact setting.",
        cites: &[RuleCite { label: "Rogerson 2024", pmid: "38499934" }],
    },
    EvidenceRule {
        id: "C15",
        tier: EvidenceTier::T5,
        plain: "After 2+ weeks off, restart near 80-90% of previous loads and rebuild.",
        tier_note: "No trained-lifter trial of this figure; the one break studied was a week.",
        cites: &[RuleCite { label: "Coleman 2024", pmid: "38274324" }],
    },
    EvidenceRule {
        id: "C19",
        tier: EvidenceTier::T5,
        plain: "Show pre-workout carbs next to performance, and only call it a pattern after 3+ sessions show the same link.",
        tier_note: "A practical default; no trial tests this exact setting.",
        cites: &[],
    },

];

pub fn evidence_rule(id: &str) -> Option<&'static EvidenceRule> {
    EVIDENCE_RULES.iter().find(|r| r.id == id)
}

/// Weakest (highest-numbered) tier among the given rules; T5 when none match.
pub fn weakest_tier(ids: &[&str]) -> EvidenceTier {
    let mut worst = 0;
    for id in ids {
        if let Some(r) = evidence_rule(id) {
            worst = worst.max(r.tier.number());
        }
    }
    match worst {
        1 => EvidenceTier::T1,
        2 => EvidenceTier::T2,
        3 => EvidenceTier::T3,
        4 => EvidenceTier::T4,
        _ => EvidenceTier::T5,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unique_ids_and_text() {
        let mut seen = std::collections::HashSet::new();
        for r in EVIDENCE_RULES {
            assert!(seen.insert(r.id), "{}", r.id);
            assert!(r.plain.chars().count() > 20 && r.tier_note.chars().count() > 5, "{}", r.id);
        }
    }
    #[test]
    fn weakest() {
        assert_eq!(weakest_tier(&["R1", "R4"]), EvidenceTier::T1);
        assert_eq!(weakest_tier(&["R1", "R8b"]), EvidenceTier::T5);
        assert_eq!(weakest_tier(&[]), EvidenceTier::T5);
    }
    /// Rules-only part of the TS copy lint (report §12); template/validator texts are linted in their own modules.
    #[test]
    fn copy_lint_rules_text() {
        let banned = ["optimal volume", "grows faster", "grow muscle faster", "grow faster", "superset"];
        for r in EVIDENCE_RULES {
            for t in [r.plain, r.tier_note] {
                let l = t.to_lowercase();
                for b in banned { assert!(!l.contains(b), "{}: {b}", r.id); }
                for w in ["MRV", "MEV", "MAV"] { assert!(!t.split(|c: char| !c.is_alphanumeric()).any(|x| x == w), "{}", r.id); }
                assert!(!l.split(|c: char| !c.is_alphanumeric()).any(|x| x == "required" || x == "equivalent"), "{}", r.id);
            }
        }
    }
    #[test]
    fn deload_copy_never_promises_size() {
        assert!(evidence_rule("R17").map_or(false, |r| r.plain.contains("effect on size is unknown")));
    }
}
