//! Port of coach/resolve.ts: precedence + conflict resolution (pure).
use super::constants::{DAY_MS, DISMISS_EXERCISE_DAYS};
use super::ctx::rule_str;
use super::grid::clamp_rir;
use super::types::*;
use std::cmp::Ordering;
use std::collections::HashSet;

/// Plan-changing priority; higher wins per exercise.
fn priority(r: CoachRuleId) -> f64 {
    use CoachRuleId::*;
    match r {
        C14 | C10 => 100.0,
        C15 => 90.0,
        C9d => 80.0,
        C2cStall | C2 => 60.0,
        C5 | C4 => 50.0,
        C2cOvershoot => 40.0,
        C2cProgress => 39.0,
        C12 => 20.0,
        C11 => 10.0,
        _ => 0.0,
    }
}

pub fn rule_priority(r: CoachRuleId) -> f64 {
    priority(r)
}

fn severity_rank(s: CoachSeverity) -> i32 {
    match s {
        CoachSeverity::Stop => 3,
        CoachSeverity::Caution => 2,
        CoachSeverity::Suggest => 1,
        CoachSeverity::Info => 0,
    }
}

fn is_plan(s: &CoachSuggestion) -> bool {
    !s.action.is_text_only()
}
fn is_weekly_only(s: &CoachSuggestion) -> bool {
    s.surfaces.len() == 1 && s.surfaces[0] == CoachSurface::Weekly
}

fn clamp_action(a: &CoachAction, ex: Option<&CoachExercise>) -> CoachAction {
    let compound = ex.map_or(true, |e| e.is_compound);
    match a {
        CoachAction::SetLoad { exercise_id, load_kg, reps, rir: Some(r), sets } => CoachAction::SetLoad {
            exercise_id: exercise_id.clone(),
            load_kg: *load_kg,
            reps: *reps,
            rir: Some(clamp_rir(*r, compound)),
            sets: *sets,
        },
        CoachAction::SetTargetRir { exercise_id, rir, for_days } => {
            CoachAction::SetTargetRir { exercise_id: exercise_id.clone(), rir: clamp_rir(*rir, compound), for_days: *for_days }
        }
        other => other.clone(),
    }
}

fn demote(s: &CoachSuggestion, by: &str, why: SuppressedBy) -> CoachSuggestion {
    let mut o = s.clone();
    o.superseded_by = Some(by.to_string());
    o.suppressed_by = Some(why);
    o
}

pub fn is_dismissed(s: &CoachSuggestion, dismissed: &[DismissRecord], rules_off: &[CoachRuleId], as_of: f64) -> bool {
    if rules_off.contains(&s.rule_id) {
        return true;
    }
    dismissed.iter().any(|d| {
        if let Some(id) = &d.suggestion_id {
            if !id.is_empty() && *id == s.id {
                return true;
            }
        }
        if d.rule_id != s.rule_id {
            return false;
        }
        match d.scope {
            DismissScope::Rule => true,
            DismissScope::Exercise4w => d.exercise_id == s.exercise_id && as_of - d.at < DISMISS_EXERCISE_DAYS * DAY_MS,
            DismissScope::Once => false,
        }
    })
}

pub struct ResolveOpts<'a> {
    pub exercises: &'a [CoachExercise],
    pub dismissed: &'a [DismissRecord],
    pub rules_off: &'a [CoachRuleId],
    pub as_of: f64,
    pub bad_day_exercises: &'a HashSet<String>,
}

pub struct Resolved {
    pub suggestions: Vec<CoachSuggestion>,
    pub suppressed: Vec<CoachSuggestion>,
}

/// Drop every live suggestion matching `pred` except the one at `by_idx` (identity),
/// demoting it onto `suppressed`. `by` is the winner (cloned for its id).
fn drop_where(
    live: &mut Vec<CoachSuggestion>,
    suppressed: &mut Vec<CoachSuggestion>,
    pred: impl Fn(&CoachSuggestion) -> bool,
    by_idx: usize,
    why: SuppressedBy,
) {
    let by_id = match live.get(by_idx) {
        Some(b) => b.id.clone(),
        None => return,
    };
    let mut out = Vec::with_capacity(live.len());
    for (i, s) in live.drain(..).enumerate() {
        if i != by_idx && pred(&s) {
            suppressed.push(demote(&s, &by_id, why));
        } else {
            out.push(s);
        }
    }
    // winner index may shift; callers re-find by rule after drop, so no index is returned.
    *live = out;
}

pub fn resolve(all: Vec<CoachSuggestion>, opts: &ResolveOpts) -> Resolved {
    let mut kept: Vec<CoachSuggestion> = Vec::new();
    let mut suppressed: Vec<CoachSuggestion> = Vec::new();
    let ex_of = |s: &CoachSuggestion| s.exercise_id.as_deref().and_then(|id| opts.exercises.iter().find(|e| e.id == id));
    let clamp = |s: &CoachSuggestion| -> CoachSuggestion {
        let mut o = s.clone();
        o.action = clamp_action(&s.action, ex_of(s));
        o
    };
    let mut active: Vec<CoachSuggestion> = Vec::new();
    for s in all {
        if is_dismissed(&s, opts.dismissed, opts.rules_off, opts.as_of) {
            let mut c = clamp(&s);
            c.suppressed_by = Some(if opts.rules_off.contains(&s.rule_id) { SuppressedBy::RuleOff } else { SuppressedBy::Dismissed });
            suppressed.push(c);
        } else {
            active.push(s);
        }
    }
    // Group by exercise (insertion order of first appearance, like a JS Map).
    let mut keys: Vec<String> = Vec::new();
    let mut groups: Vec<Vec<CoachSuggestion>> = Vec::new();
    for s in active {
        let k = s.exercise_id.clone().unwrap_or_else(|| "all".to_string());
        match keys.iter().position(|x| *x == k) {
            Some(i) => groups[i].push(s),
            None => {
                keys.push(k);
                groups.push(vec![s]);
            }
        }
    }

    for group in groups {
        let mut live = group.clone();
        let find = |live: &Vec<CoachSuggestion>, r: CoachRuleId| live.iter().position(|s| s.rule_id == r);

        // 2. Deload gate.
        let c14 = find(&live, CoachRuleId::C14);
        let c10 = find(&live, CoachRuleId::C10);
        if let (Some(i14), Some(i10)) = (c14, c10) {
            let mut merged = live[i14].clone();
            let extra: Vec<WhyLine> = live[i10]
                .why
                .iter()
                .map(|w| WhyLine { cite: Some(w.cite.clone().unwrap_or_else(|| "C10".into())), ..w.clone() })
                .collect();
            merged.why.extend(extra);
            live[i14] = merged;
            // drop c10 (pred: identity), demoted by merged
            let by_id = live[i14].id.clone();
            let s10 = live.remove(i10);
            suppressed.push(demote(&s10, &by_id, SuppressedBy::Superseded));
        }
        if let Some(di) = live.iter().position(|s| s.action.is_deload()) {
            drop_where(
                &mut live,
                &mut suppressed,
                |s| is_plan(s) && !is_weekly_only(s) && s.rule_id != CoachRuleId::C15 && s.rule_id != CoachRuleId::C9d,
                di,
                SuppressedBy::Superseded,
            );
        }
        let deload_present = live.iter().any(|s| s.action.is_deload());

        // 3. Restart.
        if let Some(ri) = find(&live, CoachRuleId::C15) {
            if !deload_present {
                drop_where(&mut live, &mut suppressed, |s| is_plan(s) && !is_weekly_only(s) && s.rule_id != CoachRuleId::C9d, ri, SuppressedBy::Superseded);
            }
        }
        // Hold blocks add-load.
        if let Some(hi) = find(&live, CoachRuleId::C9d) {
            drop_where(&mut live, &mut suppressed, |s| s.rule_id == CoachRuleId::C2cProgress || s.rule_id == CoachRuleId::C2cOvershoot, hi, SuppressedBy::Superseded);
        }
        // C12 trims before C2 add-set.
        if let Some(i) = find(&live, CoachRuleId::C12) {
            drop_where(
                &mut live,
                &mut suppressed,
                |s| (s.rule_id == CoachRuleId::C2cStall || s.rule_id == CoachRuleId::C2) && s.action.is_add_set(),
                i,
                SuppressedBy::Superseded,
            );
        }
        if let Some(i) = find(&live, CoachRuleId::C7) {
            drop_where(&mut live, &mut suppressed, |s| s.action.is_add_set() && !is_weekly_only(s), i, SuppressedBy::Guard);
        }
        // C8 bad-day guard.
        if let Some(ex0) = group.first().and_then(|s| s.exercise_id.as_ref()) {
            if opts.bad_day_exercises.contains(ex0) {
                if let Some(i) = find(&live, CoachRuleId::C11) {
                    // pred `s === c11` with by = c11: nothing matches (s !== by) -> no-op, as in TS.
                    drop_where(&mut live, &mut suppressed, |_| false, i, SuppressedBy::Guard);
                }
            }
        }
        // One plan-changing suggestion per exercise per surface-class.
        for weekly in [false, true] {
            let mut pool: Vec<usize> = (0..live.len()).filter(|&i| is_plan(&live[i]) && is_weekly_only(&live[i]) == weekly).collect();
            // stable sort by priority desc
            pool.sort_by(|&a, &b| priority(live[b].rule_id).partial_cmp(&priority(live[a].rule_id)).unwrap_or(Ordering::Equal));
            let wi = match pool.first() {
                Some(&w) => w,
                None => continue,
            };
            let winner_rule = live[wi].rule_id;
            drop_where(
                &mut live,
                &mut suppressed,
                |s| {
                    is_plan(s)
                        && is_weekly_only(s) == weekly
                        && !((s.rule_id == CoachRuleId::C7 && winner_rule == CoachRuleId::C9d) || (s.rule_id == CoachRuleId::C9d && winner_rule == CoachRuleId::C7))
                },
                wi,
                SuppressedBy::Superseded,
            );
        }
        kept.extend(live);
    }

    let mut shown: Vec<CoachSuggestion> = kept.iter().map(clamp).collect();
    shown.sort_by(|a, b| {
        severity_rank(b.severity)
            .cmp(&severity_rank(a.severity))
            .then(priority(b.rule_id).partial_cmp(&priority(a.rule_id)).unwrap_or(Ordering::Equal))
            .then_with(|| crate::locale::locale_cmp(&a.id, &b.id))
    });
    let _ = rule_str;
    Resolved { suggestions: shown, suppressed }
}
