//! Port of findings/teaser.ts (progressionFindings).
use crate::domain::confidence::{lift_confidence, LiftClaim};
use crate::domain::progression::{robust_trend_default, RobustVerdict, SessionTop};
use crate::domain::stall::{comparable_sessions, lift_status, LiftState, STALL_MIN_SESSIONS};
use crate::findings::series::{over_rep_cap_exercises, session_tops_by_exercise};
use crate::findings::types::*;
use serde::{Deserialize, Serialize};

const DAY_MS: f64 = 86_400_000.0;
pub const MIN_TREND_SESSIONS: i64 = 2;
pub const TREND_CONFIDENCE_SESSIONS: i64 = 6;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ProgressionFindings {
    pub trends: Vec<TrendFinding>,
    pub countdowns: Vec<CountdownFinding>,
    #[serde(rename = "notEstimable")]
    pub not_estimable: Vec<NotEstimableFinding>,
}

pub fn progression_findings(sessions: &[FindingsSessionInput]) -> ProgressionFindings {
    let mut trends = Vec::new();
    let mut countdowns = Vec::new();
    let series = session_tops_by_exercise(sessions);
    for (exercise_id, s) in &series {
        let window = comparable_sessions(&s.comparable);
        let pre_break = window.len() < 2;
        let pts: Vec<SessionTop> = if pre_break {
            s.tops.clone()
        } else {
            window.iter().map(|w| SessionTop { day: w.at / DAY_MS, e1rm: w.e1rm }).collect()
        };
        let result = robust_trend_default(&pts);
        if result.verdict == RobustVerdict::Insufficient {
            countdowns.push(CountdownFinding {
                kind: CountdownKind::Countdown,
                exercise_id: exercise_id.clone(),
                exercise_name: s.name.clone(),
                sessions_logged: s.tops.len() as i64,
                sessions_needed: MIN_TREND_SESSIONS - s.tops.len() as i64,
            });
        } else {
            let status = lift_status(&s.comparable);
            let lc = lift_confidence(&window, status.state);
            let claim = lc.as_ref().map(|l| l.claim);
            let from_status: Option<RobustVerdict> = if status.state == LiftState::Dropped {
                Some(RobustVerdict::Regressing)
            } else if (status.n as usize) < STALL_MIN_SESSIONS {
                None
            } else {
                match status.state {
                    LiftState::Progressing => Some(RobustVerdict::Progressing),
                    LiftState::Stalled => Some(if claim == Some(LiftClaim::Down) { RobustVerdict::Regressing } else { RobustVerdict::Plateau }),
                    LiftState::Holding => Some(RobustVerdict::Plateau),
                    _ => None,
                }
            };
            trends.push(TrendFinding {
                kind: TrendKind::Trend,
                exercise_id: exercise_id.clone(),
                exercise_name: s.name.clone(),
                verdict: from_status.unwrap_or(result.verdict),
                rough_verdict: from_status.is_none(),
                pre_break,
                pct_change: result.pct_change,
                per_month: result.per_month,
                n: result.n,
                span_days: result.span_days.unwrap_or(f64::NAN),
                confidence: if result.n < TREND_CONFIDENCE_SESSIONS { FindingConfidence::Low } else { FindingConfidence::Medium },
                score: lc.map(|l| l.score),
                claim,
                status,
            });
        }
    }
    let mut not_estimable = Vec::new();
    for (exercise_id, e) in over_rep_cap_exercises(sessions) {
        if series.iter().any(|(id, _)| *id == exercise_id) {
            continue;
        }
        not_estimable.push(NotEstimableFinding {
            kind: NotEstimableKind::NotEstimable,
            exercise_id,
            exercise_name: e.name,
            sessions_logged: e.sessions_logged,
            reason: NotEstimableReason::Over10TotalReps,
        });
    }
    ProgressionFindings { trends, countdowns, not_estimable }
}

#[cfg(test)]
mod tests {
    use super::*;
    const DAY: f64 = 86_400_000.0;
    fn session(i: f64, w: f64) -> FindingsSessionInput {
        let set = |weight: f64, reps: f64| FindingsSet { exercise_id: "ex1".into(), exercise_name: "Squat".into(), weight_kg: Some(weight), reps: Some(reps), ..Default::default() };
        FindingsSessionInput { session_id: format!("s{i}"), started_at: i * 3.0 * DAY, condition_values: None, sets: vec![set(w, 5.0), set(w - 10.0, 8.0)] }
    }
    fn ser(ws: &[f64]) -> Vec<FindingsSessionInput> {
        ws.iter().enumerate().map(|(i, w)| session(i as f64, *w)).collect()
    }
    #[test]
    fn ported_ts_cases() {
        let r = progression_findings(&(0..8).map(|i| session(i as f64, 100.0 + i as f64 * 5.0)).collect::<Vec<_>>());
        assert_eq!(r.trends[0].verdict, RobustVerdict::Progressing);
        assert_eq!(r.trends[0].confidence, FindingConfidence::Medium);
        let t = &progression_findings(&ser(&[100.0, 95.0, 97.0, 99.0, 100.0, 99.0, 112.0])).trends[0];
        assert_eq!((t.status.state, t.verdict, t.rough_verdict), (LiftState::Holding, RobustVerdict::Plateau, false));
        let t = &progression_findings(&ser(&[100.0, 104.0, 108.0, 112.0, 94.0])).trends[0];
        assert_eq!((t.status.state, t.verdict, t.claim), (LiftState::Dropped, RobustVerdict::Regressing, Some(LiftClaim::Drop)));
        let t = &progression_findings(&ser(&[100.0, 99.0, 97.0, 95.0, 93.0, 91.0, 89.0, 87.0])).trends[0];
        assert_eq!((t.verdict, t.claim), (RobustVerdict::Regressing, Some(LiftClaim::Down)));
        let r = progression_findings(&ser(&[100.0]));
        assert!(r.trends.is_empty());
        assert_eq!((r.countdowns[0].sessions_logged, r.countdowns[0].sessions_needed), (1, 1));
        let t = &progression_findings(&ser(&[100.0, 110.0])).trends[0];
        assert_eq!((t.n, t.confidence, t.verdict), (2, FindingConfidence::Low, RobustVerdict::Progressing));
    }
}
