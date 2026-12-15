//! Port of findings/series.ts. JS `Map`s are returned as insertion-ordered `Vec<(key, value)>`.
use crate::domain::e1rm::{e1rm_set, session_e1rm, Effort, RirInput, SetE1rm};
use crate::domain::progression::SessionTop;
use crate::domain::rir::rir_range;
use crate::domain::stall::ComparableSession;
use crate::findings::types::{FindingsSessionInput, FindingsSet};
use serde::{Deserialize, Serialize};
use std::cmp::Ordering;

const DAY_MS: f64 = 86_400_000.0;
pub const RIR_SESSIONS_MIN: usize = 3;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ExerciseSeries {
    pub name: String,
    pub tops: Vec<SessionTop>,
    pub comparable: Vec<ComparableSession>,
}

/// Insertion-ordered map helper (JS Map semantics: re-set keeps position).
fn pos<T>(v: &[(String, T)], k: &str) -> Option<usize> {
    v.iter().position(|(key, _)| key == k)
}

fn sorted_by_start(sessions: &[FindingsSessionInput]) -> Vec<&FindingsSessionInput> {
    let mut v: Vec<&FindingsSessionInput> = sessions.iter().collect();
    v.sort_by(|a, b| (a.started_at - b.started_at).partial_cmp(&0.0).unwrap_or(Ordering::Equal));
    v
}

pub fn set_e1rm(set: &FindingsSet) -> SetE1rm {
    let eff = Effort::Input(RirInput { rir: set.rir, rir_min: set.rir_min, rir_max: set.rir_max, rpe: set.rpe });
    e1rm_set(set.weight_kg, set.reps, Some(&eff))
}

/// Best (top-set) e1RM per exercise per session (warm-ups never counted).
pub fn session_tops_by_exercise(sessions: &[FindingsSessionInput]) -> Vec<(String, ExerciseSeries)> {
    let mut by_exercise: Vec<(String, ExerciseSeries)> = Vec::new();
    for session in sorted_by_start(sessions) {
        let mut per: Vec<(String, (String, Vec<SetE1rm>))> = Vec::new();
        for set in &session.sets {
            if set.is_warmup() {
                continue;
            }
            let e = set_e1rm(set);
            match pos(&per, &set.exercise_id) {
                Some(i) => per[i].1 .1.push(e),
                None => per.push((set.exercise_id.clone(), (set.exercise_name.clone(), vec![e]))),
            }
        }
        for (exercise_id, (name, sets)) in per {
            let Some(e1rm) = session_e1rm(&sets) else { continue };
            let i = match pos(&by_exercise, &exercise_id) {
                Some(i) => i,
                None => {
                    by_exercise.push((exercise_id.clone(), ExerciseSeries { name, tops: vec![], comparable: vec![] }));
                    by_exercise.len() - 1
                }
            };
            let entry = &mut by_exercise[i].1;
            entry.tops.push(SessionTop { day: session.started_at / DAY_MS, e1rm });
            entry.comparable.push(ComparableSession {
                session_id: session.session_id.clone(),
                at: session.started_at,
                e1rm,
                effort_ok: None,
                rep_range_key: None,
                equipment_key: None,
            });
        }
    }
    by_exercise
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OverRepCap {
    pub name: String,
    pub sessions_logged: i64,
}

/// Exercises with at least one working set refused for exceeding 10 total reps.
pub fn over_rep_cap_exercises(sessions: &[FindingsSessionInput]) -> Vec<(String, OverRepCap)> {
    let mut out: Vec<(String, OverRepCap)> = Vec::new();
    let mut logged: Vec<(String, i64)> = Vec::new();
    for session in sessions {
        let mut seen: Vec<&str> = Vec::new();
        for set in &session.sets {
            if set.is_warmup() {
                continue;
            }
            if !seen.contains(&set.exercise_id.as_str()) {
                seen.push(&set.exercise_id);
                match pos(&logged, &set.exercise_id) {
                    Some(i) => logged[i].1 += 1,
                    None => logged.push((set.exercise_id.clone(), 1)),
                }
            }
            if set_e1rm(set).flagged && pos(&out, &set.exercise_id).is_none() {
                out.push((set.exercise_id.clone(), OverRepCap { name: set.exercise_name.clone(), sessions_logged: 0 }));
            }
        }
    }
    for (id, entry) in out.iter_mut() {
        entry.sessions_logged = pos(&logged, id).map(|i| logged[i].1).unwrap_or(0);
    }
    out
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct VolumePoint {
    pub day: f64,
    pub kg: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct VolumeSeries {
    pub name: String,
    pub points: Vec<VolumePoint>,
}

/// Per-session total volume (sum weight*reps) per exercise, warm-ups excluded.
pub fn session_volume_by_exercise(sessions: &[FindingsSessionInput]) -> Vec<(String, VolumeSeries)> {
    let mut by_exercise: Vec<(String, VolumeSeries)> = Vec::new();
    for session in sorted_by_start(sessions) {
        let mut per: Vec<(String, (String, f64))> = Vec::new();
        for set in &session.sets {
            if set.is_warmup() {
                continue;
            }
            let (Some(w), Some(r)) = (set.weight_kg, set.reps) else { continue };
            match pos(&per, &set.exercise_id) {
                Some(i) => per[i].1 .1 += w * r,
                None => per.push((set.exercise_id.clone(), (set.exercise_name.clone(), 0.0 + w * r))),
            }
        }
        for (exercise_id, (name, kg)) in per {
            let i = match pos(&by_exercise, &exercise_id) {
                Some(i) => i,
                None => {
                    by_exercise.push((exercise_id.clone(), VolumeSeries { name, points: vec![] }));
                    by_exercise.len() - 1
                }
            };
            by_exercise[i].1.points.push(VolumePoint { day: session.started_at / DAY_MS, kg });
        }
    }
    by_exercise
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RirStats {
    pub logged: i64,
    pub total: i64,
    pub coverage: f64,
    pub median_rir: Option<f64>,
}

fn median(xs: &[f64]) -> f64 {
    if xs.is_empty() {
        return f64::NAN;
    }
    let mut s = xs.to_vec();
    s.sort_by(|a, b| (a - b).partial_cmp(&0.0).unwrap_or(Ordering::Equal));
    let m = s.len() / 2;
    if s.len() % 2 == 1 {
        s.get(m).copied().unwrap_or(f64::NAN)
    } else {
        match (m.checked_sub(1).and_then(|k| s.get(k)), s.get(m)) {
            (Some(a), Some(b)) => (a + b) / 2.0,
            _ => f64::NAN,
        }
    }
}

/// `rir_stats_by_exercise` for every exercise in one pass over the sets.
pub fn rir_stats_all(sessions: &[FindingsSessionInput]) -> std::collections::HashMap<String, RirStats> {
    // per exercise: (sessions with work, per-session median inputs)
    let mut acc: std::collections::HashMap<&str, (i64, Vec<f64>)> = std::collections::HashMap::new();
    for session in sessions {
        let mut per: Vec<(&str, Vec<f64>)> = Vec::new();
        for set in &session.sets {
            if set.is_warmup() {
                continue;
            }
            let i = match per.iter().position(|(id, _)| *id == set.exercise_id) {
                Some(i) => i,
                None => {
                    per.push((set.exercise_id.as_str(), Vec::new()));
                    per.len() - 1
                }
            };
            if let Some(range) = rir_range(set.rir, set.rir_min, set.rir_max) {
                per[i].1.push((range.min + range.max) / 2.0);
            }
        }
        for (id, values) in per {
            let e = acc.entry(id).or_insert((0, Vec::new()));
            e.0 += 1;
            if !values.is_empty() {
                e.1.push(median(&values));
            }
        }
    }
    acc.into_iter()
        .map(|(id, (total, medians))| {
            let logged = medians.len();
            (
                id.to_string(),
                RirStats {
                    logged: logged as i64,
                    total,
                    coverage: if total > 0 { logged as f64 / total as f64 } else { 0.0 },
                    median_rir: if logged >= RIR_SESSIONS_MIN { Some(median(&medians)) } else { None },
                },
            )
        })
        .collect()
}

pub fn rir_stats_by_exercise(sessions: &[FindingsSessionInput], exercise_id: &str) -> RirStats {
    let mut session_medians: Vec<f64> = Vec::new();
    let mut total = 0i64;
    for session in sessions {
        let mut values: Vec<f64> = Vec::new();
        let mut has_work = false;
        for set in &session.sets {
            if set.exercise_id != exercise_id || set.is_warmup() {
                continue;
            }
            has_work = true;
            if let Some(range) = rir_range(set.rir, set.rir_min, set.rir_max) {
                values.push((range.min + range.max) / 2.0);
            }
        }
        if !has_work {
            continue;
        }
        total += 1;
        if !values.is_empty() {
            session_medians.push(median(&values));
        }
    }
    let logged = session_medians.len();
    RirStats {
        logged: logged as i64,
        total,
        coverage: if total > 0 { logged as f64 / total as f64 } else { 0.0 },
        median_rir: if logged >= RIR_SESSIONS_MIN { Some(median(&session_medians)) } else { None },
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn sess(i: usize, sets: &[(f64, f64, Option<&str>, Option<f64>)]) -> FindingsSessionInput {
        FindingsSessionInput {
            session_id: format!("s{i}"),
            started_at: i as f64 * 3.0 * DAY_MS,
            condition_values: None,
            sets: sets
                .iter()
                .map(|(w, r, t, rir)| FindingsSet { exercise_id: "ex1".into(), exercise_name: "Squat".into(), weight_kg: Some(*w), reps: Some(*r), set_type: t.map(|x| x.to_string()), rir: *rir, ..Default::default() })
                .collect(),
        }
    }
    #[test]
    fn volume_excludes_warmups() {
        let s = vec![sess(0, &[(100.0, 5.0, Some("warmup"), None), (100.0, 5.0, None, None), (90.0, 8.0, None, None)]), sess(1, &[(120.0, 3.0, None, None)])];
        let v = session_volume_by_exercise(&s);
        let kg: Vec<f64> = v[0].1.points.iter().map(|p| p.kg).collect();
        assert_eq!(kg, vec![1220.0, 360.0]);
    }
    #[test]
    fn rir_stats_cases() {
        let s = vec![sess(0, &[(100.0, 5.0, Some("warmup"), Some(5.0)), (120.0, 5.0, None, Some(2.0))]), sess(1, &[(120.0, 5.0, None, Some(2.0))]), sess(2, &[(120.0, 5.0, None, Some(4.0))])];
        let r = rir_stats_by_exercise(&s, "ex1");
        assert_eq!((r.total, r.logged, r.coverage, r.median_rir), (3, 3, 1.0, Some(2.0)));
        let r = rir_stats_by_exercise(&s[..2], "ex1");
        assert_eq!(r.median_rir, None);
    }
}
