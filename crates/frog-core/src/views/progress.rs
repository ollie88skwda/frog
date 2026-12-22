//! Progress segments, findings, records (WP4 / worker C). Mirrors apps/web `components/progress/derive.ts` +
//! `sections.tsx` + `lib/findings.ts` + `records-queries.ts`, computed from rows via `ViewSource`.
//!
//! Caching: `Cache` memoizes the assembled history (RecordsSessionInput[], muscle map, names, records, findings
//! input) keyed on `ViewSource::version()`. `get`/`findings`/`records` build a cold cache per call;
//! `*_with` variants take a long-lived `Cache` (the engine keeps one) for warm calls.
use super::common::*;
use super::source::*;
use super::types::*;
use frog_domain::domain::anatomy::{muscle_label, role_at, MuscleRole, MuscleTarget as DMuscleTarget};
use frog_domain::domain::bodyweight::{bodyweight_average_7d, round_bodyweight_display, weekly_bodyweight_rate_pct, BwEntry};
use frog_domain::domain::confidence::{average_confidence, lift_confidence, volume_confidence, ClaimDirection, ConfidenceScore, LiftClaim};
use frog_domain::domain::e1rm::{e1rm_of_set, rir_midpoint, RirInput};
use frog_domain::domain::hard_sets::{credits_for, fractional_hard_sets, hard_set_count, weekly_band, HardSetBlock, HardSetInput, HardSetOptions, WeeklyBand, WEEKLY_BAND};
use frog_domain::domain::stall::{comparable_sessions, lift_status, ComparableSession, LiftState, STALL_MIN_SESSIONS};
use frog_domain::domain::streak::compute_streak;
use frog_domain::domain::units::{to_display_weight, unit_label};
use frog_domain::findings::conditions::{condition_countdowns, condition_findings, ConditionMetricDef};
use frog_domain::findings::teaser::{progression_findings, MIN_TREND_SESSIONS};
use frog_domain::findings::types::{FindingsSessionInput, FindingsSet};
use frog_domain::jsmath;
use frog_domain::records::records::{compute_records, RecordsOptions, RecordsResult};
use frog_domain::records::types::{PrType, RecordsSessionInput, RecordsSetInput};
use frog_domain::stats::aggregate::MuscleByExercise;
use frog_domain::tz::Tz;
use serde_json::{json, Value};
use std::cell::{OnceCell, RefCell};
use std::collections::HashMap;
use std::rc::Rc;
use std::sync::Arc;
use super::incr::{coach_stamp, plan_key, CoachMemo, HistCore};

// ───────────────────────────── cache ─────────────────────────────

pub struct Hist {
    pub version: u64,
    /// Chronological (stable by startedAt).
    pub history: Arc<Vec<RecordsSessionInput>>,
    pub muscles: MuscleByExercise,
    pub names: HashMap<String, String>,
    pub include_warmups: bool,
    pub rir_max: f64,
    records: OnceCell<RecordsResult>,
    findings_in: OnceCell<Vec<FindingsSessionInput>>,
    pub(crate) findings_out: OnceCell<(Vec<Finding>, Vec<Recommendation>)>,
    pub(crate) coach_out: OnceCell<Value>,
    pub(crate) year_out: RefCell<HashMap<i64, YearReview>>,
}

impl Hist {
    fn build(src: &dyn ViewSource, history: Arc<Vec<RecordsSessionInput>>) -> Hist {
        Hist {
            version: src.version(),
            history,
            muscles: muscle_map(src),
            names: src.exercises().iter().map(|e| (e.id.clone(), e.name.clone())).collect(),
            include_warmups: include_warmups(src),
            rir_max: hard_set_rir_max(src),
            records: OnceCell::new(),
            findings_in: OnceCell::new(),
            findings_out: OnceCell::new(),
            coach_out: OnceCell::new(),
            year_out: RefCell::new(HashMap::new()),
        }
    }
    pub fn records(&self) -> &RecordsResult {
        self.records.get_or_init(|| compute_records(&self.history, RecordsOptions { include_warmups: self.include_warmups }))
    }
    pub fn name(&self, id: &str) -> String {
        self.names.get(id).cloned().unwrap_or_else(|| "Exercise".into())
    }
    fn findings_input(&self, src: &dyn ViewSource) -> &Vec<FindingsSessionInput> {
        self.findings_in.get_or_init(|| {
            let cv: HashMap<&str, &Session> = src.sessions().iter().map(|s| (s.id.as_str(), s)).collect();
            self.history
                .iter()
                .map(|s| FindingsSessionInput {
                    session_id: s.session_id.clone(),
                    started_at: s.started_at as f64,
                    condition_values: cv.get(s.session_id.as_str()).and_then(|r| r.condition_values.clone()),
                    sets: s
                        .exercises
                        .iter()
                        .flat_map(|b| {
                            let name = self.names.get(&b.exercise_id).cloned().unwrap_or_default();
                            b.sets.iter().map(move |x| FindingsSet {
                                exercise_id: b.exercise_id.clone(),
                                exercise_name: name.clone(),
                                weight_kg: x.weight_kg,
                                reps: x.reps,
                                set_type: Some(x.set_type.clone()),
                                rir: x.rir,
                                rir_min: x.rir_min,
                                rir_max: x.rir_max,
                                rpe: x.rpe,
                            })
                        })
                        .collect(),
                })
                .collect()
        })
    }
}

/// Long-lived memo of the assembled history. The history list itself is updated by delta from
/// `ViewSource::changes_since` (only the written sessions are re-derived); everything computed from it
/// (`records`, findings, coach, year) is lazy per `Hist`, i.e. only when a screen asks after a write.
#[derive(Default)]
pub struct Cache {
    slot: RefCell<Option<Rc<Hist>>>,
    core: RefCell<HistCore>,
    memo: RefCell<CoachMemo>,
}
impl Cache {
    pub fn new() -> Cache {
        Cache::default()
    }
    /// Coach evaluation for the progress "coach" segment: sessions patched by delta, per-exercise results reused for
    /// exercises no write touched (see `incr::CoachMemo`). Call after `hist` for the same version.
    pub fn coach(&self, src: &dyn ViewSource, env: &ViewEnv) -> frog_domain::coach::types::CoachResult {
        let mut core = self.core.borrow_mut();
        let sessions = core.take_coach(src, 2, coach_session);
        let input = coach_input_with(src, env, sessions);
        let plan = |id: &str| plan_key(&input, id);
        let r = {
            let mut memo = self.memo.borrow_mut();
            let mut view = memo.begin(&core, coach_stamp(&input), &plan);
            frog_domain::coach::evaluate::evaluate_coach_with(&input, &mut view)
        };
        core.put_coach(2, input.sessions);
        r
    }
    pub fn hist(&self, src: &dyn ViewSource) -> Rc<Hist> {
        let mut g = self.slot.borrow_mut();
        if let Some(h) = g.as_ref() {
            if h.version == src.version() {
                return h.clone();
            }
        }
        // drop the stale Hist first so its `Arc` on the history is unique and `sync` edits in place
        *g = None;
        let mut core = self.core.borrow_mut();
        core.sync(src);
        let h = Rc::new(Hist::build(src, core.history.clone()));
        *g = Some(h.clone());
        h
    }
}

// ───────────────────────────── derive.ts ─────────────────────────────

fn working_sets<'a>(s: &'a RecordsSessionInput, ex: &str) -> Vec<&'a RecordsSetInput> {
    s.exercises.iter().filter(|b| b.exercise_id == ex).flat_map(|b| b.sets.iter()).filter(|x| x.set_type != "warmup").collect()
}
fn rir_in(x: &RecordsSetInput) -> RirInput {
    RirInput { rir: x.rir, rir_min: x.rir_min, rir_max: x.rir_max, rpe: x.rpe }
}

pub struct LiftSeries {
    pub points: Vec<ComparableSession>,
    pub sessions_logged: i64,
    pub flagged: i64,
    pub no_rir_sets: i64,
}

pub fn lift_series(history: &[RecordsSessionInput], ex: &str) -> LiftSeries {
    let mut out = LiftSeries { points: vec![], sessions_logged: 0, flagged: 0, no_rir_sets: 0 };
    for s in history {
        let sets = working_sets(s, ex);
        if sets.is_empty() {
            continue;
        }
        out.sessions_logged += 1;
        let es: Vec<_> = sets.iter().map(|x| e1rm_of_set(x.weight_kg, x.reps, &rir_in(x))).collect();
        for e in &es {
            if e.flagged && e.weight_kg.is_some() {
                out.flagged += 1;
            }
            if e.no_rir && e.value.is_some() {
                out.no_rir_sets += 1;
            }
        }
        if let Some(top) = frog_domain::domain::e1rm::session_e1rm(&es) {
            out.points.push(ComparableSession { session_id: s.session_id.clone(), at: s.started_at as f64, e1rm: top, effort_ok: None, rep_range_key: None, equipment_key: None });
        }
    }
    out
}

pub struct Verdict {
    pub kind: &'static str, // not_estimable | none | status
    pub state: Option<LiftState>,
    pub rough: bool,
    pub n: i64,
    pub delta_pct: Option<f64>,
    pub baseline_median: Option<f64>,
    pub score: Option<ConfidenceScore>,
    pub claim: Option<LiftClaim>,
}

pub fn lift_verdict(s: &LiftSeries) -> Verdict {
    if s.points.is_empty() {
        return Verdict { kind: if s.flagged > 0 { "not_estimable" } else { "none" }, state: None, rough: false, n: 0, delta_pct: None, baseline_median: None, score: None, claim: None };
    }
    let st = lift_status(&s.points);
    let lc = lift_confidence(&comparable_sessions(&s.points), st.state);
    Verdict {
        kind: "status",
        state: Some(st.state),
        rough: (st.n as usize) < STALL_MIN_SESSIONS,
        n: st.n,
        delta_pct: st.delta_pct,
        baseline_median: st.baseline_median,
        claim: lc.as_ref().map(|l| l.claim),
        score: lc.map(|l| l.score),
    }
}

fn state_word(s: LiftState, soft: bool) -> &'static str {
    match (s, soft) {
        (LiftState::Insufficient, _) => "Not enough yet",
        (LiftState::Progressing, false) => "Progressing",
        (LiftState::Progressing, true) => "Maybe progressing",
        (LiftState::Holding, false) => "Holding",
        (LiftState::Holding, true) => "Maybe holding",
        (LiftState::Stalled, false) => "Stalled",
        (LiftState::Stalled, true) => "Maybe stalled",
        (LiftState::Dropped, false) => "Dropped",
        (LiftState::Dropped, true) => "Maybe a dip",
        (LiftState::Restart, _) => "Restarting",
    }
}
fn claim_verb(c: LiftClaim) -> &'static str {
    match c {
        LiftClaim::Up => "Maybe progressing",
        LiftClaim::Down => "Maybe declining",
        LiftClaim::Flat => "Maybe holding",
        LiftClaim::Drop => "Maybe a dip",
    }
}
pub fn verdict_word(v: &Verdict) -> &'static str {
    match v.kind {
        "not_estimable" => "No estimate",
        "none" => "No data",
        _ => {
            let state = v.state.unwrap_or(LiftState::Insufficient);
            if v.rough {
                if state == LiftState::Restart {
                    return "Restarting";
                }
                if let (Some(c), Some(_)) = (v.claim, v.score.as_ref()) {
                    return claim_verb(c);
                }
                return "Not enough yet";
            }
            let low = v.score.as_ref().map_or(false, |s| matches!(s.level, frog_domain::domain::confidence::ConfidenceLevel::Low));
            state_word(state, low)
        }
    }
}

fn enum_str<T: serde::Serialize>(t: &T) -> Option<String> {
    serde_json::to_value(t).ok().and_then(|v| v.as_str().map(String::from))
}

fn verdict_out(v: &Verdict, sessions_logged: i64, no_rir: i64) -> LiftVerdictOut {
    LiftVerdictOut {
        score_n: v.score.as_ref().map(|s| s.n),
        score_basis: v.score.as_ref().map(|s| s.basis.clone()),
        score_raise: v.score.as_ref().map(|s| s.raise.clone()),
        score_formula: v.score.as_ref().map(|s| s.formula.clone()),
        kind: v.kind.into(),
        word: verdict_word(v).into(),
        state: v.state.and_then(|s| enum_str(&s)),
        rough: v.rough,
        n: v.n,
        delta_pct: v.delta_pct,
        score_pct: v.score.as_ref().map(|s| s.pct),
        score_level: v.score.as_ref().and_then(|s| enum_str(&s.level)),
        claim: v.claim.and_then(|c| enum_str(&c)),
        note: match v.kind {
            "not_estimable" => Some("strength estimate needs 10 or fewer total reps".into()),
            "none" => Some("no estimable sets yet".into()),
            _ => None,
        },
        sessions_logged,
        no_rir_sets: no_rir,
    }
}

fn hard_input(s: &RecordsSetInput) -> HardSetInput {
    HardSetInput { set_no: Some(s.set_no), side: s.side.clone(), set_type: Some(s.set_type.clone()), completed: None, rir: s.rir, rir_min: s.rir_min, rir_max: s.rir_max, rpe: s.rpe }
}

fn blocks_in(h: &Hist, from: i64, to: i64) -> Vec<HardSetBlock> {
    let mut out = vec![];
    for s in h.history.iter() {
        if s.started_at < from || s.started_at >= to {
            continue;
        }
        for b in &s.exercises {
            out.push(HardSetBlock { targets: h.muscles.get(&b.exercise_id).and_then(|m| m.targets.clone()), sets: b.sets.iter().map(hard_input).collect() });
        }
    }
    out
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Window {
    D7,
    Prev7,
    W4,
}
impl Window {
    fn name(self) -> &'static str {
        match self {
            Window::D7 => "7d",
            Window::Prev7 => "prev7d",
            Window::W4 => "4wk",
        }
    }
}

pub struct MuscleRow {
    pub muscle: String,
    pub total: f64,
    pub direct: f64,
    pub indirect: f64,
    pub no_rir_count: f64,
}
pub struct VolRes {
    pub rows: Vec<MuscleRow>,
    pub hard_sets: f64,
    pub no_rir_sets: f64,
    pub unmapped: f64,
}

pub fn volume_rows(h: &Hist, w: Window, now: i64) -> VolRes {
    let (from, to, div) = match w {
        Window::D7 => (now - 7 * DAY, now + 1, 1.0),
        Window::Prev7 => (now - 14 * DAY, now - 7 * DAY, 1.0),
        Window::W4 => (now - 28 * DAY, now + 1, 4.0),
    };
    let r = fractional_hard_sets(&blocks_in(h, from, to), HardSetOptions { rir_max: Some(h.rir_max) });
    VolRes {
        rows: r.muscles.iter().map(|m| MuscleRow { muscle: m.muscle.clone(), total: m.total / div, direct: m.direct / div, indirect: m.indirect / div, no_rir_count: m.no_rir_count / div }).collect(),
        hard_sets: r.hard_sets as f64 / div,
        no_rir_sets: r.no_rir_sets as f64 / div,
        unmapped: r.unmapped as f64 / div,
    }
}

pub fn weekly_hard_sets(h: &Hist, muscle: &str, now: i64, weeks: i64) -> Vec<f64> {
    let first = h.history.iter().fold(now, |m, s| m.min(s.started_at));
    let mut out = vec![];
    for i in (0..weeks).rev() {
        let to = now - i * 7 * DAY + 1;
        let from = to - 7 * DAY;
        if from < first {
            continue;
        }
        let r = fractional_hard_sets(&blocks_in(h, from, to), HardSetOptions { rir_max: Some(h.rir_max) });
        out.push(r.muscles.iter().find(|m| m.muscle == muscle).map_or(0.0, |m| m.total));
    }
    out
}

pub struct Contribution {
    pub exercise_id: String,
    pub kind: &'static str,
    pub sets: f64,
}
pub fn muscle_contributions(h: &Hist, muscle: &str, w: Window, now: i64) -> Vec<Contribution> {
    let (from, to) = match w {
        Window::D7 => (now - 7 * DAY, now + 1),
        Window::Prev7 => (now - 14 * DAY, now - 7 * DAY),
        Window::W4 => (now - 28 * DAY, now + 1),
    };
    let mut by: Vec<Contribution> = vec![];
    for s in h.history.iter() {
        if s.started_at < from || s.started_at >= to {
            continue;
        }
        for b in &s.exercises {
            let targets = h.muscles.get(&b.exercise_id).and_then(|m| m.targets.as_deref());
            let Some(c) = credits_for(targets).into_iter().find(|c| c.muscle == muscle) else { continue };
            let sets: Vec<HardSetInput> = b.sets.iter().map(hard_input).collect();
            let hard = hard_set_count(&sets, HardSetOptions { rir_max: Some(h.rir_max) }).hard;
            if hard == 0 {
                continue;
            }
            let kind = if matches!(c.kind, frog_domain::domain::hard_sets::CreditKind::Direct) { "direct" } else { "indirect" };
            let v = hard as f64 * c.credit;
            match by.iter_mut().find(|x| x.exercise_id == b.exercise_id) {
                Some(x) => x.sets += v,
                None => by.push(Contribution { exercise_id: b.exercise_id.clone(), kind, sets: v }),
            }
        }
    }
    by.sort_by(|a, b| b.sets.partial_cmp(&a.sets).unwrap_or(std::cmp::Ordering::Equal));
    by
}

pub fn rir_coverage(sessions: &[&RecordsSessionInput]) -> (Option<f64>, i64) {
    let (mut n, mut logged) = (0i64, 0i64);
    for s in sessions {
        for b in &s.exercises {
            for x in &b.sets {
                if x.set_type == "warmup" || x.weight_kg.is_none() {
                    continue;
                }
                n += 1;
                if rir_midpoint(Some(&rir_in(x))).is_some() {
                    logged += 1;
                }
            }
        }
    }
    (if n > 0 { Some(logged as f64 / n as f64) } else { None }, n)
}

pub fn last_rirs(history: &[RecordsSessionInput], ex: &str, take: usize) -> Vec<Option<f64>> {
    let mut out = vec![];
    for s in history {
        let sets = working_sets(s, ex);
        if sets.is_empty() {
            continue;
        }
        let mids: Vec<f64> = sets.iter().filter_map(|x| rir_midpoint(Some(&rir_in(x)))).collect();
        out.push(mids.last().copied());
    }
    let n = out.len();
    out.split_off(n.saturating_sub(take))
}

pub(crate) fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y.rem_euclid(400);
    let mp = (m + 9) % 12;
    let doy = (153 * mp + 2) / 5 + d - 1;
    era * 146_097 + yoe * 365 + yoe / 4 - yoe / 100 + doy - 719_468
}

/// `new Date("YYYY-MM-DDT12:00:00")` (local noon) as ms.
pub fn local_noon(date: &str, tz: &Tz) -> Option<i64> {
    let mut it = date.split('-');
    let (y, m, d) = (it.next()?.parse::<i64>().ok()?, it.next()?.parse::<i64>().ok()?, it.next()?.parse::<i64>().ok()?);
    let day = days_from_civil(y, m, d);
    let o = tz.offset_min_at(tz.start_of_day(day) + 12 * 3_600_000);
    Some(day * DAY + 12 * 3_600_000 - o * 60_000)
}

pub fn bodyweight_entries(src: &dyn ViewSource, tz: &Tz) -> Vec<BwEntry> {
    let mut v: Vec<BwEntry> = src.measurements().iter().filter_map(|m| Some(BwEntry { at: local_noon(&m.measured_on, tz)? as f64, kg: m.bodyweight_kg? })).collect();
    v.sort_by(|a, b| a.at.partial_cmp(&b.at).unwrap_or(std::cmp::Ordering::Equal));
    v
}

fn range_days(range: &str) -> Option<i64> {
    match range {
        "4w" => Some(28),
        "12w" => Some(84),
        "6m" => Some(182),
        "1y" => Some(365),
        s if s.ends_with('d') => s[..s.len() - 1].parse().ok(),
        _ => None,
    }
}

fn scope_sessions<'a>(h: &'a Hist, range: &str, now: i64) -> Vec<&'a RecordsSessionInput> {
    match range_days(range) {
        None => h.history.iter().collect(),
        Some(d) => h.history.iter().filter(|s| s.started_at >= now - d * DAY).collect(),
    }
}

/// Lifts ordered by logged-session count in scope (weight_reps with a non-warm-up set), stable.
fn main_lifts(sessions: &[&RecordsSessionInput]) -> Vec<String> {
    let mut counts: Vec<(String, i64)> = vec![];
    for s in sessions {
        for b in &s.exercises {
            if b.exercise_type == "weight_reps" && b.sets.iter().any(|x| x.set_type != "warmup") {
                match counts.iter_mut().find(|(k, _)| *k == b.exercise_id) {
                    Some(c) => c.1 += 1,
                    None => counts.push((b.exercise_id.clone(), 1)),
                }
            }
        }
    }
    counts.sort_by(|a, b| b.1.cmp(&a.1));
    counts.into_iter().map(|(k, _)| k).collect()
}

fn r1(x: f64) -> f64 {
    jsmath::round(x * 10.0) / 10.0
}
fn s(x: f64) -> String {
    jsmath::num_to_string(x)
}

// ───────────────────────────── progress.get ─────────────────────────────

pub fn get(src: &dyn ViewSource, env: &ViewEnv, segment: &str, range: &str) -> VResult<ProgressView> {
    get_with(&Cache::new(), src, env, segment, range)
}

pub fn get_with(cache: &Cache, src: &dyn ViewSource, env: &ViewEnv, segment: &str, range: &str) -> VResult<ProgressView> {
    let h = cache.hist(src);
    let now = env.now;
    let range_s = range.to_string();
    // "block" scope: since the active program started (else the last 6 weeks), as a day count.
    let block;
    let range = if range == "block" {
        let start = src.programs().iter().filter(|p| p.deleted_at.is_none() && p.active).map(|p| p.created_at).max().unwrap_or(now - 42 * DAY);
        block = format!("{}d", ((now - start) / DAY).clamp(14, 365));
        block.as_str()
    } else { range };
    match segment {
        "overview" => Ok(overview(src, env, &h, range)),
        "strength" => {
            let sc = scope_sessions(&h, range, now);
            let units = units(src);
            let _ = units;
            let min_at = sc.first().map_or(0, |x| x.started_at);
            let lifts = main_lifts(&sc)
                .into_iter()
                .take(12)
                .map(|id| {
                    let ls = lift_series(&h.history, &id);
                    let v = lift_verdict(&ls);
                    let last = ls.points.last().map(|p| p.e1rm);
                    LiftRow {
                        name: h.name(&id),
                        best_e1rm_kg: last,
                        delta_kg: match (last, v.baseline_median) {
                            (Some(l), Some(b)) => Some(l - b),
                            _ => None,
                        },
                        stalled: v.state == Some(LiftState::Stalled),
                        series: ls.points.iter().filter(|p| p.at >= min_at as f64).map(|p| SeriesPoint { t: p.at as i64, v: p.e1rm }).collect(),
                        verdict: Some(verdict_out(&v, ls.sessions_logged, ls.no_rir_sets)),
                        exercise_id: id,
                    }
                })
                .collect();
            Ok(ProgressView::Strength { range: range_s, lifts })
        }
        "lab" => {
            let (findings, _) = h.findings_out.get_or_init(|| findings_list(src, env, &h)).clone();
            Ok(ProgressView::Lab { range: range_s, findings, teaser: None })
        }
        "volume" => {
            let mut wins = serde_json::Map::new();
            for w in [Window::D7, Window::Prev7, Window::W4] {
                let r = volume_rows(&h, w, now);
                wins.insert(
                    w.name().into(),
                    json!({
                        "rows": r.rows.iter().map(|m| json!({"muscle": m.muscle, "label": muscle_label(&m.muscle), "total": m.total, "direct": m.direct, "indirect": m.indirect, "noRirCount": m.no_rir_count})).collect::<Vec<_>>(),
                        "hardSets": r.hard_sets, "noRirSets": r.no_rir_sets, "unmapped": r.unmapped,
                    }),
                );
            }
            let rows7 = volume_rows(&h, Window::D7, now);
            let mut scores: Vec<ConfidenceScore> = vec![];
            let mut per: Vec<Value> = vec![];
            for m in &rows7.rows {
                let wk = weekly_hard_sets(&h, &m.muscle, now, 6);
                let c = volume_confidence(&wk, WEEKLY_BAND);
                per.push(json!({"muscle": m.muscle, "weekly": wk, "confidence": c}));
                if let Some(c) = c {
                    scores.push(c.score);
                }
            }
            let overall = average_confidence(&scores).map(|pct| json!({"pct": pct, "muscles": scores.len()}));
            Ok(ProgressView::Volume { range: range_s, extra: json!({"windows": Value::Object(wins), "perMuscle": per, "overall": overall}) })
        }
        "effort" => {
            let sc = scope_sessions(&h, range, now);
            let (cov, n) = rir_coverage(&sc);
            let lifts: Vec<Value> = main_lifts(&sc).into_iter().take(10).map(|id| json!({"exerciseId": id, "name": h.name(&id), "rirs": last_rirs(&h.history, &id, 6)})).collect();
            Ok(ProgressView::Effort { range: range_s, extra: json!({"coverage": cov, "n": n, "lifts": lifts}) })
        }
        "body" => {
            let entries = bodyweight_entries(src, &env.tz);
            let avg = bodyweight_average_7d(&entries, now as f64);
            let rate = weekly_bodyweight_rate_pct(&entries, now as f64);
            let mut chrono: Vec<&Measurement> = src.measurements().iter().collect();
            chrono.sort_by(|a, b| a.measured_on.cmp(&b.measured_on));
            let girth = |label: &str, f: fn(&Measurement) -> Option<f64>| {
                let pts: Vec<f64> = chrono.iter().filter_map(|m| f(m)).collect();
                let tail = pts[pts.len().saturating_sub(20)..].to_vec();
                json!({"label": label, "points": tail, "last": pts.last(), "entries": pts.len()})
            };
            Ok(ProgressView::Body {
                range: range_s,
                extra: json!({
                    "avg7": {"kg": avg.kg, "n": avg.n}, "weeklyRatePct": rate,
                    "entries": entries.iter().rev().take(20).rev().map(|e| json!({"t": e.at as i64, "kg": e.kg})).collect::<Vec<_>>(),
                    "girths": [girth("Waist", |m| m.waist_cm), girth("Chest", |m| m.chest_cm), girth("Biceps", |m| m.bicep_l_cm), girth("Thigh", |m| m.thigh_l_cm)],
                }),
            })
        }
        "coach" => {
            let extra = h.coach_out.get_or_init(|| serde_json::to_value(cache.coach(src, env)).unwrap_or(Value::Null)).clone();
            Ok(ProgressView::Coach { range: range_s, extra })
        }
        other => Err(ViewError { code: "INVALID_ARGS", op: "progress.get", message: format!("unknown segment {other:?}; expected overview|strength|lab|volume|effort|body|coach") }),
    }
}

fn overview(src: &dyn ViewSource, env: &ViewEnv, h: &Hist, range: &str) -> ProgressView {
    let now = env.now;
    let u = units(src);
    let wu = weight_unit_enum(&u);
    let vol = volume_rows(h, Window::D7, now);
    let prev = volume_rows(h, Window::Prev7, now);
    let count = |from: i64, to: i64| h.history.iter().filter(|s| s.started_at >= from && s.started_at < to).count() as f64;
    let s7 = count(now - 7 * DAY, now + 1);
    let sp = count(now - 14 * DAY, now - 7 * DAY);
    // weekly hard-set series over the range
    let weeks = match range {
        "4w" => 4,
        "12w" => 12,
        "6m" => 26,
        "1y" => 52,
        s if s.ends_with('d') => (s[..s.len() - 1].parse::<i64>().unwrap_or(84) + 6) / 7,
        _ => 104,
    };
    let first = h.history.iter().fold(now, |m, s| m.min(s.started_at));
    let mut weekly: Vec<SeriesPoint> = vec![];
    for i in (0..weeks).rev() {
        let to = now - i * 7 * DAY + 1;
        let from = to - 7 * DAY;
        if from < first && range == "all" {
            continue;
        }
        let r = fractional_hard_sets(&blocks_in(h, from, to), HardSetOptions { rir_max: Some(h.rir_max) });
        weekly.push(SeriesPoint { t: from, v: r.hard_sets as f64 });
    }
    // lifts progressing (TS: top 8 mainLifts over ALL history)
    let all: Vec<&RecordsSessionInput> = h.history.iter().collect();
    let ids: Vec<String> = main_lifts(&all).into_iter().take(8).collect();
    let (mut progressing, mut judged) = (0, 0);
    let mut scores = vec![];
    for id in &ids {
        let v = lift_verdict(&lift_series(&h.history, id));
        if v.kind == "status" {
            if let Some(sc) = v.score {
                judged += 1;
                if v.claim == Some(LiftClaim::Up) && sc.pct >= 50.0 {
                    progressing += 1;
                }
                scores.push(sc);
            }
        }
    }
    let sc = scope_sessions(h, range, now);
    let (cov, _n) = rir_coverage(&sc);
    let entries = bodyweight_entries(src, &env.tz);
    let avg = bodyweight_average_7d(&entries, now as f64);
    let rate = weekly_bodyweight_rate_pct(&entries, now as f64);
    let starts: Vec<i64> = h.history.iter().map(|x| x.started_at).collect();
    let streak = compute_streak(&starts, env.first_weekday, now, &env.tz);
    let bw_series: Vec<SeriesPoint> = entries.iter().map(|e| SeriesPoint { t: e.at as i64, v: e.kg }).collect();
    let tiles = vec![
        Tile { id: "hard_sets_7d".into(), label: "Hard sets, 7 days".into(), value: s(r1(vol.hard_sets)), delta: Some(vol.hard_sets - prev.hard_sets), delta_label: Some("vs prior 7 days".into()), series: weekly.iter().rev().take(8).rev().map(|p| SeriesPoint { t: p.t, v: p.v }).collect() },
        Tile { id: "sessions_7d".into(), label: "Sessions, 7 days".into(), value: s(s7), delta: Some(s7 - sp), delta_label: Some("vs prior 7 days".into()), series: vec![] },
        Tile { id: "lifts_progressing".into(), label: "Lifts progressing".into(), value: if judged > 0 { format!("{progressing}/{judged}") } else { "–".into() }, delta: average_confidence(&scores), delta_label: Some(if judged == 0 { "log a lift twice".into() } else if average_confidence(&scores).map_or(false, |a| a < 50.0) { "tentative guess".into() } else { "best guess".into() }), series: vec![] },
        Tile { id: "rir_logged".into(), label: "RIR logged".into(), value: cov.map_or("–".into(), |c| format!("{}%", jsmath::round(c * 100.0))), delta: None, delta_label: Some("of working sets".into()), series: vec![] },
        Tile {
            id: "bodyweight".into(), label: "Bodyweight".into(),
            value: avg.kg.map_or("–".into(), |k| format!("{} {}", s(to_display_weight(round_bodyweight_display(k), wu)), unit_label(wu))),
            delta: rate, delta_label: Some(if avg.kg.is_none() { "7-day avg · need 4 weigh-ins".into() } else { "weekly rate %".into() }), series: bw_series.iter().rev().take(20).rev().map(|p| SeriesPoint { t: p.t, v: p.v }).collect(),
        },
        Tile { id: "streak_weeks".into(), label: "Weekly streak".into(), value: s(streak.weeks as f64), delta: None, delta_label: Some("weeks with a session".into()), series: vec![] },
    ];
    let muscle_sets = vol
        .rows
        .iter()
        .map(|m| MuscleSetsRow {
            muscle: m.muscle.clone(),
            label: muscle_label(&m.muscle),
            sets: m.total,
            target: Some(WEEKLY_BAND),
            band: match weekly_band(m.total) {
                WeeklyBand::Below => "low",
                WeeklyBand::In => "ok",
                WeeklyBand::Over => "high",
            }
            .into(),
        })
        .collect();
    ProgressView::Overview { range: range.into(), tiles, muscle_sets, weekly_volume: weekly, bodyweight: bw_series, not_counted: Some(NotCounted { no_rir_sets: vol.no_rir_sets, unmapped: vol.unmapped }) }
}

// ───────────────────────────── coach input ─────────────────────────────

/// One session's coach input (the per-session part of [`coach_input`]; also what the cache patches by delta).
pub fn coach_session(src: &dyn ViewSource, s: &Session) -> frog_domain::coach::types::CoachSession {
    use frog_domain::coach::types::*;
    let num = |s: &Session, id: &str| s.condition_values.as_ref().and_then(|m| m.get(id)).and_then(|v| v.as_f64());
    let exercises = src
        .blocks_of_session(&s.id)
        .into_iter()
        .map(|b| {
            let planned = match (b.planned_reps_min, b.planned_rir_min.or(b.planned_rir_max)) {
                (Some(rmin), Some(rirmin)) => Some(PlannedTarget {
                    reps_min: rmin, reps_max: b.planned_reps_max.unwrap_or(rmin), rir_min: rirmin, rir_max: b.planned_rir_max.unwrap_or(rirmin),
                    sets: b.planned_sets.unwrap_or(0.0), load_kg: b.planned_load_kg, per_set_rir: None, is_deload: b.planned_is_deload, first_set_max: b.planned_first_set_max,
                    prescription_rule_id: b.prescription_rule_id.clone(),
                }),
                _ => None,
            };
            let sets = src
                .sets_of_block(&b.id)
                .into_iter()
                .map(|x| CoachSet {
                    set_no: x.set_no as f64,
                    side: match x.side.as_deref() { Some("left") => Some(Side::Left), Some("right") => Some(Side::Right), _ => None },
                    set_type: x.set_type.clone(), weight_kg: x.weight_kg, reps: x.reps,
                    rir_min: x.rir_min.or(x.rir), rir_max: x.rir_max.or(x.rir), completed: x.completed,
                })
                .collect();
            SessionExercise { exercise_id: b.exercise_id.clone(), planned, sets }
        })
        .collect();
    CoachSession {
        id: s.id.clone(), started_at: s.started_at as f64, ended_at: s.ended_at.map(|e| e as f64),
        sleep_h: num(s, "00000000-0000-4000-8000-0000000000a1"), stress: num(s, "00000000-0000-4000-8000-0000000000a5"),
        carbs_g: num(s, "00000000-0000-4000-8000-0000000000a3"), caffeine_mg: num(s, "00000000-0000-4000-8000-0000000000a4"), exercises,
    }
}

pub fn coach_input(src: &dyn ViewSource, env: &ViewEnv) -> frog_domain::coach::types::CoachInput {
    let mut sessions: Vec<_> = src.sessions().iter().map(|s| coach_session(src, s)).collect();
    sessions.sort_by(|a, b| a.started_at.partial_cmp(&b.started_at).unwrap_or(std::cmp::Ordering::Equal).then_with(|| a.id.cmp(&b.id)));
    coach_input_with(src, env, sessions)
}

/// `coach_input` over already-built sessions (chronological).
pub fn coach_input_with(src: &dyn ViewSource, env: &ViewEnv, sessions: Vec<frog_domain::coach::types::CoachSession>) -> frog_domain::coach::types::CoachInput {
    use frog_domain::coach::types::*;
    let exercises = src
        .exercises()
        .iter()
        .map(|e| CoachExercise {
            id: e.id.clone(), name: e.name.clone(), equipment: e.equipment.clone(),
            is_compound: e.is_compound.unwrap_or(e.mechanic.as_deref() == Some("compound")),
            muscle_targets: domain_targets(e).unwrap_or_default(), step_kg: None,
        })
        .collect();
    let p = src.user_prefs();
    let (tz_id, tz_off) = match env.tz {
        Tz::Iana(z) => (Some(z.to_string()), None),
        Tz::Fixed(m) => (None, Some(m as f64)),
    };
    CoachInput {
        as_of: env.now as f64,
        sessions,
        current_session_id: src.sessions().iter().filter(|s| s.ended_at.is_none()).max_by_key(|s| s.started_at).map(|s| s.id.clone()),
        exercises,
        plan: None,
        prefs: Some(CoachPrefs {
            dismissed: None,
            rules_off: p.and_then(|p| p.coach_rules_off.as_ref()).map(|v| v.iter().filter_map(|r| serde_json::from_value(Value::String(r.clone())).ok()).collect()),
            features: None, tz_offset_min: tz_off, tz_id, enabled: p.and_then(|p| p.coach_enabled),
        }),
        bodyweight: Some(src.measurements().iter().filter_map(|m| Some(BodyweightEntry { measured_on: m.measured_on.clone(), kg: m.bodyweight_kg? })).collect()),
    }
}

// ───────────────────────────── findings ─────────────────────────────

fn conf_str<T: serde::Serialize>(c: &T) -> String {
    enum_str(c).unwrap_or_else(|| "low".into())
}

fn to_map(v: Value) -> serde_json::Map<String, Value> {
    match v {
        Value::Object(m) => m,
        _ => serde_json::Map::new(),
    }
}

fn findings_list(src: &dyn ViewSource, _env: &ViewEnv, h: &Hist) -> (Vec<Finding>, Vec<Recommendation>) {
    let fs = h.findings_input(src);
    let pf = progression_findings(fs);
    let cond_defs: Vec<ConditionMetricDef> = src
        .metrics()
        .iter()
        .filter(|m| m.scope == "session" && (m.kind == "number" || m.kind == "scale"))
        .map(|m| ConditionMetricDef { id: m.id.clone(), name: m.name.clone() })
        .collect();
    let conds = condition_findings(fs, &cond_defs);
    let covered: Vec<&str> = conds.iter().map(|c| c.condition_id.as_str()).collect();
    let mut out: Vec<Finding> = vec![];
    let mut recs: Vec<Recommendation> = vec![];
    let all_recs = frog_domain::findings::recommendations::recommendations_for_trends(fs, &pf.trends);
    for (ti, t) in pf.trends.iter().enumerate() {
        let id = format!("trend:{}", t.exercise_id);
        out.push(Finding {
            id: id.clone(), kind: "trend".into(), title: format!("{} e1RM", t.exercise_name),
            body: format!("{} · {:+.1}% over {} sessions", conf_str(&t.verdict).to_lowercase(), t.pct_change, t.n),
            confidence: conf_str(&t.confidence), evidence_label: None, exercise_id: Some(t.exercise_id.clone()), metric_id: None, sample_size: t.n,
            detail: to_map(serde_json::to_value(t).unwrap_or(Value::Null)),
        });
        for (i, r) in all_recs[ti].iter().enumerate() {
            let rv = serde_json::to_value(r).unwrap_or(Value::Null);
            let kind = rv.get("kind").and_then(|k| k.as_str()).unwrap_or("").to_string();
            let text = match kind.as_str() {
                "keep-going" => "keep going: this lift is progressing",
                "change-volume" => "change the volume for this lift",
                _ => "your RIR is far from the plan; check effort",
            };
            recs.push(Recommendation { id: format!("rec:{}:{i}", t.exercise_id), text: text.into(), finding_id: id.clone() });
        }
    }
    let mut cds = pf.countdowns.clone();
    cds.sort_by_key(|c| c.sessions_needed);
    for c in &cds {
        out.push(Finding { id: format!("countdown:{}", c.exercise_id), kind: "countdown".into(), title: c.exercise_name.clone(), body: format!("log {} more session(s) for a trend", c.sessions_needed), confidence: "low".into(), evidence_label: None, exercise_id: Some(c.exercise_id.clone()), metric_id: None, sample_size: c.sessions_logged, detail: to_map(serde_json::to_value(c).unwrap_or(Value::Null)) });
    }
    for c in &pf.not_estimable {
        out.push(Finding { id: format!("not_estimable:{}", c.exercise_id), kind: "not_estimable".into(), title: c.exercise_name.clone(), body: "needs 10 or fewer total reps".into(), confidence: "low".into(), evidence_label: None, exercise_id: Some(c.exercise_id.clone()), metric_id: None, sample_size: c.sessions_logged, detail: to_map(serde_json::to_value(c).unwrap_or(Value::Null)) });
    }
    for c in &conds {
        let dv = serde_json::to_value(c).unwrap_or(Value::Null);
        let (title, oid) = match &c.outcome {
            frog_domain::findings::types::ConditionOutcome::E1rm { exercise_name, exercise_id } => (format!("{exercise_name} e1RM"), exercise_id.clone()),
            _ => ("Session".to_string(), "tonnage".to_string()),
        };
        out.push(Finding { id: format!("condition:{}:{oid}", c.condition_id), kind: "condition".into(), title, body: format!("{:+.1}% on high {} days", c.pct_diff, c.condition_name), confidence: conf_str(&c.confidence), evidence_label: Some("correlation, not causation".into()), exercise_id: if oid == "tonnage" { None } else { Some(oid) }, metric_id: Some(c.condition_id.clone()), sample_size: c.n.high + c.n.low, detail: to_map(dv) });
    }
    for c in condition_countdowns(fs, &cond_defs).into_iter().filter(|c| !covered.contains(&c.condition_id.as_str())) {
        out.push(Finding { id: format!("condition_countdown:{}", c.condition_id), kind: "condition_countdown".into(), title: c.condition_name.clone(), body: format!("log on {} more sessions", c.sessions_needed), confidence: "low".into(), evidence_label: None, exercise_id: None, metric_id: Some(c.condition_id.clone()), sample_size: c.sessions_logged, detail: to_map(serde_json::to_value(&c).unwrap_or(Value::Null)) });
    }
    (out, recs)
}

pub fn findings(src: &dyn ViewSource, env: &ViewEnv) -> VResult<FindingsView> {
    findings_with(&Cache::new(), src, env)
}
pub fn findings_with(cache: &Cache, src: &dyn ViewSource, env: &ViewEnv) -> VResult<FindingsView> {
    let h = cache.hist(src);
    let (findings, recommendations) = h.findings_out.get_or_init(|| findings_list(src, env, &h)).clone();
    Ok(FindingsView { findings, recommendations, min_sessions: MIN_TREND_SESSIONS, session_count: h.history.len() as i64 })
}

// ───────────────────────────── records ─────────────────────────────

pub fn pr_kind(t: PrType) -> &'static str {
    match t {
        PrType::HeaviestWeight => "weight",
        PrType::BestE1rm => "e1rm",
        PrType::BestSetVolume => "volume",
        PrType::BestSessionVolume => "session-volume",
        PrType::BestSetReps => "reps",
        PrType::BestSessionReps => "session-reps",
        PrType::BestTime => "time",
        PrType::LongestDistance => "distance",
        PrType::BestPace => "pace",
    }
}
fn is_reps_kind(t: PrType) -> bool {
    matches!(t, PrType::BestSetReps | PrType::BestSessionReps)
}

pub fn records(src: &dyn ViewSource, env: &ViewEnv, limit: Option<usize>) -> VResult<RecordsView> {
    records_with(&Cache::new(), src, env, limit)
}
/// `records` rows = every best per exercise (kind per `pr_kind`; `valueKg` carries the raw value for time/distance/pace);
/// `recent` = newest PR events (limit default 10).
pub fn records_with(cache: &Cache, src: &dyn ViewSource, _env: &ViewEnv, limit: Option<usize>) -> VResult<RecordsView> {
    let h = cache.hist(src);
    let r = h.records();
    let mut rows: Vec<RecordRow> = vec![];
    for er in &r.by_exercise {
        for (t, b) in &er.bests {
            rows.push(RecordRow { exercise_id: er.exercise_id.clone(), exercise_name: h.name(&er.exercise_id), kind: pr_kind(*t).into(), value_kg: if is_reps_kind(*t) { None } else { Some(b.value) }, reps: if is_reps_kind(*t) { Some(b.value) } else { None }, at: b.at, session_id: b.session_id.clone() });
        }
    }
    let total = rows.len() as i64;
    let mut ev: Vec<&frog_domain::records::types::PrEvent> = r.events.iter().collect();
    ev.sort_by(|a, b| b.at.cmp(&a.at));
    let recent = ev
        .into_iter()
        .take(limit.unwrap_or(10))
        .map(|e| RecordRow { exercise_id: e.exercise_id.clone(), exercise_name: h.name(&e.exercise_id), kind: pr_kind(e.pr_type).into(), value_kg: if is_reps_kind(e.pr_type) { None } else { Some(e.value) }, reps: if is_reps_kind(e.pr_type) { Some(e.value) } else { None }, at: e.at, session_id: e.session_id.clone() })
        .collect();
    Ok(RecordsView { records: rows, recent, total })
}

#[allow(dead_code)]
fn _unused(_: &DMuscleTarget, _: MuscleRole) {
    let _ = role_at;
}
