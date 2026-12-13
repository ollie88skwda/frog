//! Port of findings/recommendations.ts.
use crate::domain::progression::{robust_trend_default, RobustVerdict, SessionTop};
use crate::domain::stall::{StallStatusKind, NOISE_BAND};
use crate::findings::series::{rir_stats_by_exercise, session_volume_by_exercise};
use crate::findings::types::{FindingsSessionInput, TrendFinding};
use serde::{Deserialize, Serialize};

pub const VOLUME_FLAT_PCT: f64 = NOISE_BAND * 100.0;
pub const RIR_COVERAGE_MIN: f64 = 0.5;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecommendationStat {
    pub n: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub volume_pct: Option<f64>,
    /// TS `number | null | undefined`: None serializes as absent (fixture compare treats absent == null).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub median_rir: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rir_coverage: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", content = "stats", rename_all = "kebab-case")]
pub enum Recommendation {
    KeepGoing(RecommendationStat),
    ChangeVolume(RecommendationStat),
    RirGap(RecommendationStat),
}

fn rir_stats_for(exercise_id: &str, sessions: &[FindingsSessionInput], n: i64) -> RecommendationStat {
    let rir = rir_stats_by_exercise(sessions, exercise_id);
    RecommendationStat { n, volume_pct: None, median_rir: rir.median_rir, rir_coverage: Some(rir.coverage) }
}

pub fn recommendations_for_exercise(exercise_id: &str, sessions: &[FindingsSessionInput], trend: &TrendFinding) -> Vec<Recommendation> {
    if trend.verdict == RobustVerdict::Progressing {
        return vec![Recommendation::KeepGoing(rir_stats_for(exercise_id, sessions, trend.n))];
    }
    if trend.verdict != RobustVerdict::Plateau {
        return vec![];
    }
    let mut out = Vec::new();
    let confirmed_stall = trend.status.stall.status == StallStatusKind::Stalled;
    let volume = session_volume_by_exercise(sessions).into_iter().find(|(id, _)| id == exercise_id).map(|(_, v)| v);
    if let (true, Some(volume)) = (confirmed_stall, volume) {
        if volume.points.iter().any(|p| p.kg > 0.0) {
            let pts: Vec<SessionTop> = volume.points.iter().map(|p| SessionTop { day: p.day, e1rm: p.kg }).collect();
            let fit = robust_trend_default(&pts);
            if fit.verdict != RobustVerdict::Insufficient && fit.pct_change < VOLUME_FLAT_PCT {
                let mut st = rir_stats_for(exercise_id, sessions, fit.n);
                st.volume_pct = Some(fit.pct_change);
                out.push(Recommendation::ChangeVolume(st));
            }
        }
    }
    let rir = rir_stats_by_exercise(sessions, exercise_id);
    if rir.total > 0 && rir.coverage < RIR_COVERAGE_MIN {
        out.push(Recommendation::RirGap(RecommendationStat { n: rir.total, volume_pct: None, median_rir: None, rir_coverage: Some(rir.coverage) }));
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::findings::teaser::progression_findings;
    use crate::findings::types::{FindingsSessionInput, FindingsSet};
    fn s(i: usize, sets: &[(f64, f64)]) -> FindingsSessionInput {
        FindingsSessionInput {
            session_id: format!("s{i}"),
            started_at: i as f64 * 3.0 * 86_400_000.0,
            condition_values: None,
            sets: sets.iter().map(|(w, r)| FindingsSet { exercise_id: "ex1".into(), exercise_name: "Squat".into(), weight_kg: Some(*w), reps: Some(*r), ..Default::default() }).collect(),
        }
    }
    #[test]
    fn ported_ts_cases() {
        let flat: Vec<_> = (0..8).map(|i| s(i, &[(100.0, 5.0), (100.0, 5.0)])).collect();
        let t = &progression_findings(&flat).trends[0];
        let recs = recommendations_for_exercise("ex1", &flat, t);
        assert!(recs.iter().any(|r| matches!(r, Recommendation::ChangeVolume(st) if st.volume_pct.unwrap_or(1.0).abs() < 1e-9)));
        let few: Vec<_> = (0..5).map(|i| s(i, &[(100.0, 5.0), (100.0, 5.0)])).collect();
        let t = &progression_findings(&few).trends[0];
        assert!(!recommendations_for_exercise("ex1", &few, t).iter().any(|r| matches!(r, Recommendation::ChangeVolume(_))));
        let dec: Vec<_> = (0..8).map(|i| s(i, &[(150.0 - i as f64 * 10.0, 5.0)])).collect();
        let t = &progression_findings(&dec).trends[0];
        assert!(recommendations_for_exercise("ex1", &dec, t).is_empty());
    }
}
