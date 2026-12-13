//! Port of program/validate.ts. Live, never-blocking feedback for the builder review screen.
//! `rules` is a parameter (TS default `PROGRAM_RULES`); numbers in messages use JS `String(n)` formatting.
use super::resolve::set_targets;
use super::rules::{ProgramRuleSet, PROGRAM_RULES as R};
use super::types::*;
use super::volume::{estimate_minutes, summarize_session, weekly_frequency, weekly_sets, MuscleSets, Ordered, SessionSummary};
use crate::evidence::rules::{weakest_tier, EvidenceTier};
use crate::jsmath::{num_to_string as ns, to_fixed};
use serde::Serialize;
use std::collections::HashSet;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub enum ProgramFindingCode {
    #[serde(rename = "WEEKLY_LOW")]
    WeeklyLow,
    #[serde(rename = "WEEKLY_HIGH")]
    WeeklyHigh,
    #[serde(rename = "SESSION_CAP")]
    SessionCap,
    #[serde(rename = "SESSION_LOW")]
    SessionLow,
    #[serde(rename = "FREQ_LOW")]
    FreqLow,
    #[serde(rename = "REPS_RANGE")]
    RepsRange,
    #[serde(rename = "RIR_RANGE")]
    RirRange,
    #[serde(rename = "REST_SHORT")]
    RestShort,
    #[serde(rename = "TIME_OVER")]
    TimeOver,
    #[serde(rename = "COVERAGE_GAP")]
    CoverageGap,
    #[serde(rename = "DELOAD_MISSING")]
    DeloadMissing,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub enum FindingSeverity {
    #[serde(rename = "info")]
    Info,
    #[serde(rename = "heads-up")]
    HeadsUp,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct FindingTarget {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub muscle: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub session: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub slot: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct FindingFix {
    pub label: String,
    pub patch: ProgramPatch,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ProgramFinding {
    pub code: ProgramFindingCode,
    pub severity: FindingSeverity,
    pub target: FindingTarget,
    pub message: String,
    pub rule: RuleId,
    pub tier: EvidenceTier,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fix: Option<FindingFix>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SessionMinutes {
    pub session: String,
    pub min: f64,
    pub max: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ValidationResult {
    pub weekly: Ordered<MuscleSets>,
    pub per_session: Vec<SessionSummary>,
    pub minutes: Vec<SessionMinutes>,
    pub findings: Vec<ProgramFinding>,
}

pub struct RegionRequirement {
    pub cell: &'static str,
    pub message: &'static str,
}

/// R12b: region cells a muscle needs, when it is trained directly.
pub fn required_region_cells(muscle: &str) -> &'static [RegionRequirement] {
    const QUADS: &[RegionRequirement] = &[
        RegionRequirement {
            cell: "quads-rf",
            message: "Quads have no leg extension. Squats and presses train the rectus femoris less, so a leg extension covers it (R12b).",
        },
        RegionRequirement { cell: "quads-vasti", message: "Quads have no squat or leg press for the vasti (R12b)." },
    ];
    const HAMS: &[RegionRequirement] = &[RegionRequirement {
        cell: "hams-biarticular",
        message: "Hamstrings have no seated curl. Seated curls grew the biarticular heads more than lying curls (R12b).",
    }];
    const TRI: &[RegionRequirement] = &[RegionRequirement {
        cell: "triceps-long",
        message: "Triceps have no overhead extension. Overhead work grew the long head more (R12b).",
    }];
    match muscle {
        "quads" => QUADS,
        "hamstrings" => HAMS,
        "triceps" => TRI,
        _ => &[],
    }
}

fn fmt(n: f64) -> String {
    if n.is_finite() && n.fract() == 0.0 {
        ns(n)
    } else {
        to_fixed(n, 1)
    }
}

fn muscle_label(m: &str) -> String {
    m.replace('-', " ")
}

fn dose_share(view: &ProgramView, rules: &ProgramRuleSet) -> f64 {
    if view.goal == ProgramGoal::Maintain {
        rules.maintain_share
    } else {
        1.0
    }
}

fn finding(
    code: ProgramFindingCode,
    severity: FindingSeverity,
    target: FindingTarget,
    message: String,
    rule: &str,
    fix: Option<FindingFix>,
) -> ProgramFinding {
    ProgramFinding { code, severity, target, message, rule: rule.to_string(), tier: weakest_tier(&[rule]), fix }
}

fn add_set_patch(view: &ProgramView, muscle: &str, rules: &ProgramRuleSet) -> Option<FindingFix> {
    struct Cand<'a> {
        session: &'a str,
        slot: &'a ViewSlot,
    }
    let mut best: Option<Cand> = None;
    for s in &view.sessions {
        let direct: f64 = s.slots.iter().filter(|x| x.credits.direct.iter().any(|m| m == muscle)).map(|x| x.rx.sets).sum();
        if direct + 1.0 > rules.direct_per_session[1] {
            continue;
        }
        let crediting: Vec<&ViewSlot> = s.slots.iter().filter(|x| x.credits.direct.iter().any(|m| m == muscle)).collect();
        // stable sort, isolation first => first isolation, else first
        let slot = crediting.iter().find(|x| x.role == SlotRole::Isolation).or(crediting.first()).copied();
        let Some(slot) = slot else { continue };
        let replace = match &best {
            None => true,
            Some(b) => slot.role == SlotRole::Isolation && b.slot.role != SlotRole::Isolation,
        };
        if replace {
            best = Some(Cand { session: &s.id, slot });
        }
    }
    let best = best?;
    Some(FindingFix {
        label: format!("Add a set to slot {}", best.slot.slot),
        patch: vec![SlotOverride {
            session: if view.sessions.len() > 1 { Some(best.session.to_string()) } else { None },
            slot: best.slot.slot.clone(),
            sets: Some(best.slot.rx.sets + 1.0),
            ..Default::default()
        }],
    })
}

fn session_over(slots: &[ViewSlot], max_minutes: f64) -> bool {
    estimate_minutes(slots).max > max_minutes
}

/// Trim an over-time program (best effort; returns the patch, empty if nothing helps).
pub fn fit_to_minutes(view: &ProgramView, max_minutes: f64, rules: &ProgramRuleSet) -> ProgramPatch {
    let mut patch: ProgramPatch = Vec::new();
    let mut work = view.clone();
    let floor = rules.weekly_sets[0] * dose_share(view, rules);
    let multi = work.sessions.len() > 1;

    let short: [f64; 2] = [rules.rest_accessory_sec[0], rules.rest_accessory_sec[0]];
    for si in 0..work.sessions.len() {
        for ki in 0..work.sessions[si].slots.len() {
            if !session_over(&work.sessions[si].slots, max_minutes) {
                break;
            }
            let slot = &mut work.sessions[si].slots[ki];
            if slot.role != SlotRole::Isolation || slot.rx.rest_sec[1] <= short[1] {
                continue;
            }
            slot.rx.rest_sec = short;
            patch.push(SlotOverride {
                session: if multi { Some(work.sessions[si].id.clone()) } else { None },
                slot: work.sessions[si].slots[ki].slot.clone(),
                rest_sec: Some(short),
                ..Default::default()
            });
        }
    }
    for si in 0..work.sessions.len() {
        let mut changed = true;
        while session_over(&work.sessions[si].slots, max_minutes) && changed {
            changed = false;
            for ki in 0..work.sessions[si].slots.len() {
                if !session_over(&work.sessions[si].slots, max_minutes) {
                    break;
                }
                let slot = &work.sessions[si].slots[ki];
                if slot.role != SlotRole::Isolation || slot.rx.sets <= 1.0 {
                    continue;
                }
                let muscles = slot.credits.direct.clone();
                work.sessions[si].slots[ki].rx.sets -= 1.0;
                let weekly = weekly_sets(&work.schedule, &work.sessions, rules.indirect_weight);
                let ok = muscles.iter().all(|m| weekly.get(m).map_or(0.0, |w| w.total) >= floor);
                if ok {
                    patch.push(SlotOverride {
                        session: if multi { Some(work.sessions[si].id.clone()) } else { None },
                        slot: work.sessions[si].slots[ki].slot.clone(),
                        sets: Some(work.sessions[si].slots[ki].rx.sets),
                        ..Default::default()
                    });
                    changed = true;
                } else {
                    work.sessions[si].slots[ki].rx.sets += 1.0;
                }
            }
        }
    }
    patch
}

pub fn validate_program(view: &ProgramView, rules: &ProgramRuleSet) -> ValidationResult {
    use FindingSeverity::*;
    use ProgramFindingCode as C;
    let weekly = weekly_sets(&view.schedule, &view.sessions, rules.indirect_weight);
    let per_session: Vec<SessionSummary> = view.sessions.iter().map(|s| summarize_session(&s.id, &s.name, &s.slots)).collect();
    let minutes: Vec<SessionMinutes> = view
        .sessions
        .iter()
        .map(|s| {
            let e = estimate_minutes(&s.slots);
            SessionMinutes { session: s.id.clone(), min: e.min, max: e.max }
        })
        .collect();
    let mut findings: Vec<ProgramFinding> = Vec::new();
    let maintain = view.goal == ProgramGoal::Maintain;
    let share = dose_share(view, rules);
    let weekly_floor = rules.weekly_sets[0] * share;
    let session_floor = rules.direct_per_session[0] * share;
    let tm = |m: &str| FindingTarget { muscle: Some(m.to_string()), ..Default::default() };

    for (muscle, w) in weekly.iter() {
        let label = muscle_label(muscle);
        if w.total < weekly_floor {
            let message = if maintain {
                format!(
                    "{}: {} sets a week, below the maintenance dose of about {} (a third of the {}-{} starting range).",
                    label,
                    fmt(w.total),
                    fmt(weekly_floor),
                    ns(rules.weekly_sets[0]),
                    ns(rules.weekly_sets[1])
                )
            } else {
                format!(
                    "{}: {} sets a week, below the {}-{} starting range. A starting range, not a landmark.",
                    label,
                    fmt(w.total),
                    ns(rules.weekly_sets[0]),
                    ns(rules.weekly_sets[1])
                )
            };
            findings.push(finding(C::WeeklyLow, HeadsUp, tm(muscle), message, if maintain { "R18b" } else { "C11" }, add_set_patch(view, muscle, rules)));
        } else if w.total > rules.weekly_cap_sets {
            findings.push(finding(
                C::WeeklyHigh,
                Info,
                tm(muscle),
                format!(
                    "{}: {} sets a week, over {}. Fine if you are recovering well; trim {}-{} only if the lift stalls.",
                    label,
                    fmt(w.total),
                    ns(rules.weekly_cap_sets),
                    ns(rules.trim_sets[0]),
                    ns(rules.trim_sets[1])
                ),
                "C12",
                None,
            ));
        }
    }

    for s in &per_session {
        for (muscle, sets) in s.direct_by_muscle.iter() {
            let sets = *sets;
            let label = muscle_label(muscle);
            if sets > rules.direct_per_session[1] {
                let vs_slots: &[ViewSlot] = view.sessions.iter().find(|x| x.id == s.id).map_or(&[], |x| &x.slots[..]);
                // sort by sets desc, stable => first slot with max sets
                let mut reduce: Option<&ViewSlot> = None;
                for x in vs_slots.iter().filter(|x| x.credits.direct.iter().any(|m| m == muscle)) {
                    if reduce.map_or(true, |r| x.rx.sets > r.rx.sets) {
                        reduce = Some(x);
                    }
                }
                let multi = view.sessions.len() > 1;
                let mut fix: Option<FindingFix> = None;
                if let Some(reduce) = reduce {
                    if reduce.rx.sets > 1.0 {
                        let drop = SlotOverride {
                            session: if multi { Some(s.id.clone()) } else { None },
                            slot: reduce.slot.clone(),
                            sets: Some(reduce.rx.sets - 1.0),
                            ..Default::default()
                        };
                        let receiver = view
                            .sessions
                            .iter()
                            .filter(|x| {
                                x.id != s.id
                                    && per_session
                                        .iter()
                                        .find(|p| p.id == x.id)
                                        .and_then(|p| p.direct_by_muscle.get(muscle).copied())
                                        .unwrap_or(0.0)
                                        < rules.direct_per_session[1]
                            })
                            .filter_map(|x| x.slots.iter().find(|y| y.slot == reduce.slot).map(|sl| (x.id.clone(), sl)))
                            .next();
                        fix = Some(match receiver {
                            Some((sid, sl)) => FindingFix {
                                label: "Move 1 set to another session".into(),
                                patch: vec![
                                    drop,
                                    SlotOverride { session: Some(sid), slot: sl.slot.clone(), sets: Some(sl.rx.sets + 1.0), ..Default::default() },
                                ],
                            },
                            None => FindingFix { label: "Drop 1 set".into(), patch: vec![drop] },
                        });
                    }
                }
                findings.push(finding(
                    C::SessionCap,
                    Info,
                    FindingTarget { muscle: Some(muscle.clone()), session: Some(s.id.clone()), slot: None },
                    format!(
                        "{} {} sets in one session. The planning range is {}-{}; no study sets a cap, so this is about fatigue and session length.",
                        ns(sets),
                        label,
                        ns(rules.direct_per_session[0]),
                        ns(rules.direct_per_session[1])
                    ),
                    "R7b",
                    fix,
                ));
            } else if sets < session_floor {
                findings.push(finding(
                    C::SessionLow,
                    Info,
                    FindingTarget { muscle: Some(muscle.clone()), session: Some(s.id.clone()), slot: None },
                    format!(
                        "{}: {} direct set in this session, a low dose for one visit. Planning range is {}-{}.",
                        label,
                        ns(sets),
                        ns(rules.direct_per_session[0]),
                        ns(rules.direct_per_session[1])
                    ),
                    "R7b",
                    None,
                ));
            }
        }
    }

    for (muscle, _) in weekly.iter() {
        let freq = weekly_frequency(&view.schedule, &view.sessions, muscle);
        if freq < rules.sessions_per_muscle_min && freq > 0.0 {
            findings.push(finding(
                C::FreqLow,
                Info,
                tm(muscle),
                format!(
                    "{} is in {} session a week. Two or more spreads the sets; at equal volume that makes little difference for size, and it helps strength.",
                    muscle_label(muscle),
                    fmt(freq)
                ),
                "R4",
                None,
            ));
        }
    }

    let mut seen: HashSet<String> = HashSet::new();
    let first_set = view.philosophy.map_or(FirstSet::Off, |p| p.first_set);
    for s in &view.sessions {
        for slot in &s.slots {
            let key = format!(
                "{}|{},{}|{},{}|{},{}|{}",
                slot.slot,
                ns(slot.rx.reps[0]),
                ns(slot.rx.reps[1]),
                ns(slot.rx.rir[0]),
                ns(slot.rx.rir[1]),
                ns(slot.rx.rest_sec[0]),
                ns(slot.rx.rest_sec[1]),
                slot.rx.sets > 1.0
            );
            if !seen.insert(key) {
                continue;
            }
            let target = FindingTarget { slot: Some(slot.slot.clone()), session: Some(s.id.clone()), muscle: None };
            let [lo, hi] = slot.rx.reps;
            let is_iso = slot.role == SlotRole::Isolation;
            let reps_ok = if is_iso {
                lo >= rules.reps_most[0] && hi <= rules.reps_isolation[1]
            } else {
                lo >= rules.reps_main_compound[0] && hi <= rules.reps_main_compound[1]
            };
            if !reps_ok {
                findings.push(finding(
                    C::RepsRange,
                    Info,
                    target.clone(),
                    if is_iso {
                        format!(
                            "{}-{} reps on an isolation lift is outside the practical {}-{}. Any load near failure can work; this is a practical range.",
                            ns(lo),
                            ns(hi),
                            ns(rules.reps_most[0]),
                            ns(rules.reps_isolation[1])
                        )
                    } else {
                        format!(
                            "{}-{} reps on a compound lift is outside the practical {}-{}. Any load near failure can work; this is a practical range.",
                            ns(lo),
                            ns(hi),
                            ns(rules.reps_main_compound[0]),
                            ns(rules.reps_main_compound[1])
                        )
                    },
                    "R8b",
                    None,
                ));
            }
            let r_lo = set_targets(&slot.rx, slot.first_set_max, first_set).iter().fold(f64::INFINITY, |a, t| if t.rir_min < a || t.rir_min.is_nan() { t.rir_min } else { a });
            let r_hi = slot.rx.rir[1];
            if !is_iso && r_lo < rules.rir_floor_compound {
                findings.push(finding(
                    C::RirRange,
                    Info,
                    target.clone(),
                    format!(
                        "Compound work usually stays at {} rep in reserve or more. Going to {} is your choice, not a research rule.",
                        ns(rules.rir_floor_compound),
                        ns(r_lo)
                    ),
                    "C5",
                    None,
                ));
            } else if r_hi > rules.hard_set_rir_max {
                findings.push(finding(
                    C::RirRange,
                    Info,
                    target.clone(),
                    format!(
                        "Up to {} reps in reserve is far from hard. Sets above {} may not count as hard sets.",
                        ns(r_hi),
                        ns(rules.hard_set_rir_max)
                    ),
                    "R6",
                    None,
                ));
            }
            if slot.role != SlotRole::Isolation && slot.rx.rest_sec[1] < rules.rest_heavy_sec[0] {
                findings.push(finding(
                    C::RestShort,
                    Info,
                    target,
                    format!(
                        "Rest under {} minutes on a heavy multi-joint lift. About {}-{} minutes is the usual range (which lifts count as heavy is inference).",
                        ns(rules.rest_heavy_sec[0] / 60.0),
                        ns(rules.rest_heavy_sec[0] / 60.0),
                        ns(rules.rest_heavy_sec[1] / 60.0)
                    ),
                    "R15",
                    None,
                ));
            }
        }
    }

    if let Some(max_minutes) = view.max_minutes.filter(|m| *m != 0.0 && !m.is_nan()) {
        for m in &minutes {
            if m.max > max_minutes {
                let patch = fit_to_minutes(view, max_minutes, rules);
                findings.push(finding(
                    C::TimeOver,
                    Info,
                    FindingTarget { session: Some(m.session.clone()), ..Default::default() },
                    format!("About {} minutes against your {}. An estimate, not measured.", ns(m.max), ns(max_minutes)),
                    "R15b",
                    if patch.is_empty() { None } else { Some(FindingFix { label: "Shorten sessions".into(), patch }) },
                ));
                break;
            }
        }
    }

    let regions: HashSet<&'static str> = view.sessions.iter().flat_map(|s| s.slots.iter().filter_map(|x| x.region.map(|r| r.as_str()))).collect();
    if !regions.is_empty() {
        for (muscle, w) in weekly.iter() {
            if w.direct <= 0.0 {
                continue;
            }
            for req in required_region_cells(muscle) {
                if !regions.contains(req.cell) {
                    findings.push(finding(C::CoverageGap, Info, tm(muscle), req.message.to_string(), "R12b", None));
                }
            }
        }
    }

    let has_deload = match &view.block {
        None => false,
        Some(BlockPlan::Continuous { .. }) => true,
        Some(BlockPlan::Fixed { fixed, .. }) => fixed.deload_week.is_some(),
    };
    if !has_deload {
        findings.push(finding(
            C::DeloadMissing,
            Info,
            FindingTarget::default(),
            "No deload planned. A deload is a fatigue and recovery tool, about every 4-6 weeks; its effect on size is unknown.".into(),
            "R17",
            None,
        ));
    }

    ValidationResult { weekly, per_session, minutes, findings }
}

/// Convenience with the default rules.
pub fn validate_program_default(view: &ProgramView) -> ValidationResult {
    validate_program(view, &R)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::program::templates::{frog_default::frog_default, research_a::research_a, research_b::research_b, research_c::research_c};
    use crate::program::view::{view_of, ViewAnswers, ViewOptions};
    use crate::program::volume::weekly_sets_view;

    fn rx(sets: f64) -> SlotPrescription {
        SlotPrescription { sets, reps: [10.0, 15.0], rir: [1.0, 3.0], rest_sec: [60.0, 90.0], warmup: Warmup::None }
    }
    fn slot(id: &str, sets: f64) -> ViewSlot {
        ViewSlot {
            slot: id.into(),
            role: SlotRole::Isolation,
            credits: Credits { direct: vec!["quads".into()], indirect: vec![] },
            region: None,
            rx: rx(sets),
            first_set_max: None,
            rules: None,
        }
    }
    fn one(slots: Vec<ViewSlot>) -> ProgramView {
        ProgramView {
            schedule: ProgramSchedule::Interval { every_days: 2.0 },
            rotation: Rotation::Same,
            sessions: vec![ViewSession { id: "s".into(), name: "S".into(), slots }],
            block: None,
            goal: ProgramGoal::Muscle,
            philosophy: None,
            max_minutes: None,
        }
    }
    fn codes(v: &ProgramView) -> Vec<ProgramFindingCode> {
        validate_program(v, &R).findings.iter().map(|f| f.code).collect()
    }
    fn max_min(v: &ProgramView) -> f64 {
        validate_program(v, &R).minutes.iter().map(|m| m.max).fold(0.0, f64::max)
    }

    #[test]
    fn findings_cite_rules_and_never_block() {
        let r = validate_program(&one(vec![slot("a", 8.0)]), &R);
        assert!(!r.findings.is_empty());
        for f in &r.findings {
            assert!(f.rule.starts_with('R') || f.rule.starts_with('C'));
            assert!(f.message.len() > 10);
        }
    }
    #[test]
    fn session_cap_at_6_not_5() {
        assert!(!codes(&one(vec![slot("a", 5.0)])).contains(&ProgramFindingCode::SessionCap));
        let six = validate_program(&one(vec![slot("a", 6.0)]), &R).findings.into_iter().find(|f| f.code == ProgramFindingCode::SessionCap).unwrap();
        assert_eq!(six.rule, "R7b");
        assert!(six.message.contains("no study sets a cap"));
    }
    #[test]
    fn weekly_low_fix_and_high() {
        let low = validate_program(&one(vec![slot("a", 2.0)]), &R).findings.into_iter().find(|f| f.code == ProgramFindingCode::WeeklyLow).unwrap();
        let p = &low.fix.unwrap().patch[0];
        assert_eq!((p.slot.as_str(), p.sets), ("a", Some(3.0)));
        let high = validate_program(&one(vec![slot("a", 5.0), slot("b", 5.0)]), &R).findings.into_iter().find(|f| f.code == ProgramFindingCode::WeeklyHigh).unwrap();
        assert_eq!((high.severity, high.rule.as_str()), (FindingSeverity::Info, "C12"));
    }
    #[test]
    fn freq_reps_rir() {
        let mut v = one(vec![slot("a", 3.0)]);
        v.schedule = ProgramSchedule::Weekdays { days: vec![1] };
        assert!(codes(&v).contains(&ProgramFindingCode::FreqLow));
        let mut iso = slot("a", 3.0);
        iso.rx.reps = [4.0, 8.0];
        assert!(!codes(&one(vec![iso])).contains(&ProgramFindingCode::RepsRange));
        let mut heavy = slot("a", 3.0);
        heavy.role = SlotRole::Compound;
        heavy.rx.reps = [1.0, 3.0];
        assert!(codes(&one(vec![heavy])).contains(&ProgramFindingCode::RepsRange));
        let mk = |role| {
            let mut s = slot("a", 3.0);
            s.role = role;
            s.rx.rir = [0.0, 1.0];
            one(vec![s])
        };
        assert!(codes(&mk(SlotRole::Compound)).contains(&ProgramFindingCode::RirRange));
        assert!(!codes(&mk(SlotRole::Isolation)).contains(&ProgramFindingCode::RirRange));
    }
    #[test]
    fn time_over_fix_fits() {
        let mut v = view_of(&frog_default(), &Default::default());
        v.max_minutes = Some(56.0);
        let f = validate_program(&v, &R).findings.into_iter().find(|x| x.code == ProgramFindingCode::TimeOver).unwrap();
        let patch = f.fix.unwrap().patch;
        assert!(!patch.is_empty());
        let fitted = view_of(&frog_default(), &ViewOptions { overrides: Some(patch), ..Default::default() });
        assert!(max_min(&fitted) <= 56.0);
        let (before, after) = (weekly_sets_view(&v), weekly_sets_view(&fitted));
        for (m, w) in before.iter() {
            if w.total >= 10.0 {
                assert!(after.get(m).unwrap().total >= 10.0);
            }
        }
        assert!(fit_to_minutes(&view_of(&frog_default(), &Default::default()), 120.0, &R).is_empty());
        let patch = fit_to_minutes(&view_of(&frog_default(), &Default::default()), 30.0, &R);
        let first_sets = patch.iter().position(|p| p.sets.is_some());
        let last_rest = patch.iter().rposition(|p| p.rest_sec.is_some()).unwrap();
        if let Some(fs) = first_sets {
            assert!(last_rest < fs);
        }
    }
    #[test]
    fn fit_only_trims_sessions_over_budget() {
        let mut v = view_of(&research_b(), &Default::default());
        v.max_minutes = Some(66.0);
        let before = validate_program(&v, &R).minutes;
        let under: Vec<_> = before.iter().filter(|m| m.max <= 66.0).map(|m| m.session.clone()).collect();
        assert!(!under.is_empty());
        let patch = fit_to_minutes(&v, 66.0, &R);
        assert!(patch.iter().all(|p| !under.contains(p.session.as_ref().unwrap())));
        let fitted = view_of(&research_b(), &ViewOptions { overrides: Some(patch), ..Default::default() });
        assert!(max_min(&fitted) <= 66.0);
    }
    #[test]
    fn deload_missing_and_maintain() {
        assert!(codes(&one(vec![slot("a", 3.0)])).contains(&ProgramFindingCode::DeloadMissing));
        let mut b = view_of(&research_b(), &Default::default());
        b.block = Some(BlockPlan::Continuous { deload: research_b().block.deload().clone() });
        assert!(!codes(&b).contains(&ProgramFindingCode::DeloadMissing));
        let v = view_of(&frog_default(), &ViewOptions { answers: Some(ViewAnswers { goal: Some(ProgramGoal::Maintain), minutes: Some(60.0), ..Default::default() }), ..Default::default() });
        assert!(v.sessions[0].slots.iter().all(|s| s.rx.sets == 1.0));
        let r = validate_program(&v, &R);
        assert!(r.findings.iter().all(|f| f.code != ProgramFindingCode::WeeklyLow && f.code != ProgramFindingCode::SessionLow));
        let mut u = one(vec![slot("a", 1.0)]);
        u.goal = ProgramGoal::Maintain;
        u.schedule = ProgramSchedule::Weekdays { days: vec![1] };
        let f = validate_program(&u, &R).findings.into_iter().find(|f| f.code == ProgramFindingCode::WeeklyLow).unwrap();
        assert_eq!(f.rule, "R18b");
        assert_eq!(f.fix.unwrap().patch[0].sets, Some(2.0));
    }
    #[test]
    fn session_cap_fixes() {
        let mut v = one(vec![]);
        v.rotation = Rotation::Cycle;
        v.sessions = vec![
            ViewSession { id: "a".into(), name: "A".into(), slots: vec![slot("q", 6.0)] },
            ViewSession { id: "b".into(), name: "B".into(), slots: vec![slot("q", 2.0)] },
        ];
        let cap = validate_program(&v, &R).findings.into_iter().find(|f| f.code == ProgramFindingCode::SessionCap).unwrap();
        let fix = cap.fix.unwrap();
        assert_eq!(fix.label, "Move 1 set to another session");
        assert_eq!(
            fix.patch,
            vec![
                SlotOverride { session: Some("a".into()), slot: "q".into(), sets: Some(5.0), ..Default::default() },
                SlotOverride { session: Some("b".into()), slot: "q".into(), sets: Some(3.0), ..Default::default() },
            ]
        );
        let drop = validate_program(&one(vec![slot("a", 6.0)]), &R).findings.into_iter().find(|f| f.code == ProgramFindingCode::SessionCap).unwrap();
        let d = drop.fix.unwrap();
        assert_eq!((d.label.as_str(), d.patch[0].session.clone(), d.patch[0].sets), ("Drop 1 set", None, Some(5.0)));
        let ones = one(["a", "b", "c", "d", "e", "f"].iter().map(|i| slot(i, 1.0)).collect());
        let c = validate_program(&ones, &R).findings.into_iter().find(|f| f.code == ProgramFindingCode::SessionCap).unwrap();
        assert!(c.fix.is_none());
    }
    #[test]
    fn templates_validate_cleanly() {
        for t in [frog_default(), research_a(), research_b(), research_c()] {
            let r = validate_program(&view_of(&t, &Default::default()), &R);
            assert!(r.findings.iter().all(|f| !matches!(f.code, ProgramFindingCode::WeeklyLow | ProgramFindingCode::SessionCap | ProgramFindingCode::DeloadMissing)), "{}", t.id);
        }
        let gaps: Vec<_> = validate_program(&view_of(&research_a(), &Default::default()), &R)
            .findings
            .into_iter()
            .filter(|f| f.code == ProgramFindingCode::CoverageGap)
            .collect();
        assert_eq!(gaps.iter().map(|g| g.target.muscle.clone().unwrap()).collect::<Vec<_>>(), vec!["hamstrings"]);
        assert_eq!((gaps[0].severity, gaps[0].rule.as_str()), (FindingSeverity::Info, "R12b"));
        for t in [research_b(), research_c()] {
            assert!(validate_program(&view_of(&t, &Default::default()), &R).findings.iter().all(|f| f.code != ProgramFindingCode::CoverageGap));
        }
    }
    #[test]
    fn first_set_max_and_scoped_edits() {
        let mk = |fs| {
            let mut s = slot("a", 3.0);
            s.role = SlotRole::Compound;
            s.first_set_max = Some(true);
            s.rx.reps = [4.0, 8.0];
            s.rx.rest_sec = [120.0, 180.0];
            let mut v = one(vec![s]);
            v.philosophy = Some(PhilosophyLite { rep_bias: RepBias::Heavy, first_set: fs });
            v
        };
        let max = validate_program(&mk(FirstSet::Max), &R).findings.into_iter().find(|f| f.code == ProgramFindingCode::RirRange).unwrap();
        assert_eq!((max.rule.as_str(), max.severity), ("C5", FindingSeverity::Info));
        assert!(!codes(&mk(FirstSet::Top)).contains(&ProgramFindingCode::RirRange));
        let ov = |session: &str, slot: &str, f: &dyn Fn(&mut SlotOverride)| {
            let mut o = SlotOverride { session: Some(session.into()), slot: slot.into(), ..Default::default() };
            f(&mut o);
            o
        };
        let v = view_of(&research_b(), &ViewOptions { overrides: Some(vec![ov("fri", "5", &|o| o.reps = Some([20.0, 30.0]))]), ..Default::default() });
        let hits: Vec<_> = validate_program(&v, &R).findings.into_iter().filter(|f| f.code == ProgramFindingCode::RepsRange && f.target.slot.as_deref() == Some("5")).map(|f| f.target.session.unwrap()).collect();
        assert_eq!(hits, vec!["fri"]);
        let t = research_b();
        let v = view_of(
            &t,
            &ViewOptions {
                philosophy: Some(Philosophy { first_set: FirstSet::Max, rep_bias: RepBias::Heavy, grouping: Grouping::JointAction }),
                overrides: Some(vec![ov("mon", "1", &|o| o.sets = Some(1.0))]),
                ..Default::default()
            },
        );
        let hits: Vec<_> = validate_program(&v, &R).findings.into_iter().filter(|f| f.code == ProgramFindingCode::RirRange && f.target.slot.as_deref() == Some("1")).map(|f| f.target.session.unwrap()).collect();
        assert_eq!(hits, vec!["wed"]);
    }
}
