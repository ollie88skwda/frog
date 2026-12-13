//! Port of domain/match-exercise.ts (the repo's one fuzzy exercise-name matcher).
//! Extra candidate fields (TS spreads `T`) round-trip through `extra`.
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::collections::HashSet;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct MatchCandidate {
    pub id: String,
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub aliases: Option<Vec<String>>,
    #[serde(flatten)]
    pub extra: Map<String, Value>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MatchType {
    Subset,
    Overlap,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExerciseMatch {
    #[serde(flatten)]
    pub candidate: MatchCandidate,
    pub score: f64,
    pub match_type: MatchType,
    pub tied: Vec<MatchCandidate>,
}

pub const MATCH_CONFIDENCE_THRESHOLD: f64 = 0.6;

pub fn normalize_exercise_name(name: &str) -> String {
    let mut out = String::new();
    let mut pending = false;
    for ch in name.to_lowercase().chars() {
        if ch.is_ascii_lowercase() || ch.is_ascii_digit() {
            if pending && !out.is_empty() {
                out.push(' ');
            }
            pending = false;
            out.push(ch);
        } else {
            pending = true;
        }
    }
    out
}

/// Normalize, split, fold a trailing "s" (`/(.)s$/` -> `$1`).
fn tokenize(name: &str) -> Vec<String> {
    let n = normalize_exercise_name(name);
    if n.is_empty() {
        return vec![];
    }
    n.split(' ')
        .map(|t| if t.len() >= 2 && t.ends_with('s') { t[..t.len() - 1].to_string() } else { t.to_string() })
        .collect()
}

pub fn same_exercise_name(a: &str, b: &str) -> bool {
    tokenize(a) == tokenize(b)
}

struct Scored<'a> {
    candidate: &'a MatchCandidate,
    score: f64,
    inside: bool,
}

pub fn match_exercise_name(query: &str, candidates: &[MatchCandidate]) -> Option<ExerciseMatch> {
    let query_tokens: HashSet<String> = tokenize(query).into_iter().collect();
    if query_tokens.is_empty() || candidates.is_empty() {
        return None;
    }
    let mut scored: Vec<Scored> = vec![];
    for candidate in candidates {
        let labels = std::iter::once(&candidate.name).chain(candidate.aliases.iter().flatten());
        let mut best: Option<(f64, bool)> = None;
        for label in labels {
            let label_tokens: HashSet<String> = tokenize(label).into_iter().collect();
            if label_tokens.is_empty() {
                continue;
            }
            let overlap = query_tokens.iter().filter(|t| label_tokens.contains(*t)).count();
            let score = overlap as f64 / query_tokens.len().max(label_tokens.len()) as f64;
            let inside = overlap == query_tokens.len();
            if best.map_or(true, |b| score > b.0) {
                best = Some((score, inside));
            }
        }
        if let Some((score, inside)) = best {
            scored.push(Scored { candidate, score, inside });
        }
    }
    if scored.is_empty() {
        return None;
    }
    let inside: Vec<&Scored> = scored.iter().filter(|s| s.inside).collect();
    if inside.len() == 1 {
        let only = inside[0];
        return Some(ExerciseMatch { candidate: only.candidate.clone(), score: only.score, match_type: MatchType::Subset, tied: vec![only.candidate.clone()] });
    }
    let top = scored.iter().map(|s| s.score).fold(f64::NEG_INFINITY, f64::max);
    let tied_scored: Vec<&Scored> = scored.iter().filter(|s| s.score == top).collect();
    let first = tied_scored.first()?;
    Some(ExerciseMatch {
        candidate: first.candidate.clone(),
        score: top,
        match_type: MatchType::Overlap,
        tied: tied_scored.iter().map(|s| s.candidate.clone()).collect(),
    })
}

/// `threshold: None` = MATCH_CONFIDENCE_THRESHOLD.
pub fn is_confident_match(m: &ExerciseMatch, threshold: Option<f64>) -> bool {
    m.match_type == MatchType::Subset || m.score >= threshold.unwrap_or(MATCH_CONFIDENCE_THRESHOLD)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn c(id: &str, name: &str) -> MatchCandidate { MatchCandidate { id: id.into(), name: name.into(), aliases: None, extra: Map::new() } }
    fn ca(id: &str, name: &str, al: &[&str]) -> MatchCandidate { MatchCandidate { aliases: Some(al.iter().map(|s| s.to_string()).collect()), ..c(id, name) } }
    fn cands() -> Vec<MatchCandidate> { vec![c("1", "Rear Delt Flyes"), c("2", "Bench Press"), c("3", "Pull Ups")] }
    #[test]
    fn normalize() {
        assert_eq!(normalize_exercise_name("Rear-Delt  Flyes!"), "rear delt flyes");
    }
    #[test]
    fn matching() {
        let m = match_exercise_name("bench press", &cands()).unwrap();
        assert_eq!((m.candidate.id.as_str(), m.score), ("2", 1.0));
        let m = match_exercise_name("rear delt flies", &cands()).unwrap();
        assert!(m.candidate.id == "1" && m.score >= MATCH_CONFIDENCE_THRESHOLD);
        assert_eq!(match_exercise_name("squats", &[c("9", "Squat")]).unwrap().score, 1.0);
        let m = match_exercise_name("pull up", &cands()).unwrap();
        assert_eq!((m.candidate.id.as_str(), m.score), ("3", 1.0));
        assert!(match_exercise_name("banana smoothie", &cands()).unwrap().score < MATCH_CONFIDENCE_THRESHOLD);
        let m = match_exercise_name("incline press", &cands()).unwrap();
        assert!(m.candidate.id == "2" && m.score < MATCH_CONFIDENCE_THRESHOLD);
        let m = match_exercise_name("bench", &cands()).unwrap();
        assert!(m.candidate.id == "2" && m.match_type == MatchType::Subset && m.tied.len() == 1 && is_confident_match(&m, None));
        let m = match_exercise_name("leg", &[c("7", "Leg Extension Machine")]).unwrap();
        assert!((m.score - 1.0 / 3.0).abs() < 1e-12 && m.score < 0.6 && is_confident_match(&m, None));
        let m = match_exercise_name("press", &[c("2", "Bench Press"), c("4", "Overhead Press")]).unwrap();
        assert!(m.match_type == MatchType::Overlap && m.score < 0.6 && !is_confident_match(&m, None));
        let m = match_exercise_name("bench press", &[c("2", "Bench Press"), c("3", "Pull Ups"), c("5", "Bench Press")]).unwrap();
        assert!(m.score == 1.0 && m.match_type == MatchType::Overlap && m.tied.iter().map(|x| x.id.as_str()).collect::<Vec<_>>() == ["2", "5"] && is_confident_match(&m, None));
        assert_eq!(match_exercise_name("bench press", &cands()).unwrap().tied.len(), 1);
        assert!(match_exercise_name("bench press", &[]).is_none());
        assert!(match_exercise_name("", &cands()).is_none());
        assert_eq!(match_exercise_name("row", &[c("1", "Narrow Grip Pulldown"), c("2", "Seated Row")]).unwrap().candidate.id, "2");
        let m = match_exercise_name("row boat", &[c("9", "Row Row Row Machine")]).unwrap();
        assert!(!is_confident_match(&m, None));
    }
    #[test]
    fn aliases() {
        let m = match_exercise_name("OHP", &[ca("1", "Overhead Press", &["OHP"]), c("2", "Bench Press")]).unwrap();
        assert!(m.candidate.id == "1" && m.match_type == MatchType::Subset && is_confident_match(&m, None));
        let m = match_exercise_name("military press", &[ca("1", "Overhead Press", &["Military Press"])]).unwrap();
        assert!(m.candidate.id == "1" && m.score == 1.0);
        assert_eq!(match_exercise_name("overhead press", &[c("1", "Overhead Press")]).unwrap().candidate.id, "1");
    }
    #[test]
    fn same_name() {
        assert!(same_exercise_name("Tricep Pushdowns", "Tricep Pushdown"));
        assert!(same_exercise_name("  Back-Squat!!  ", "back squat"));
        assert!(!same_exercise_name("Barbell Row", "Cable Row"));
    }
}
