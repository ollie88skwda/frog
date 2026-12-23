//! Coach text for the phone. Oliver, 2026-12-22: never tell him a weight to lift; weights come from what he did before.
//! The rules keep the web wording (parity fixtures); this rewrites the parts that name a weight.
use super::types::{CoachRuleId, CoachSuggestion};

/// Byte ranges of every "<number> kg" in `s`.
fn weights(s: &str) -> Vec<(usize, usize)> {
    s.match_indices(" kg")
        .filter_map(|(at, _)| {
            let start = s[..at].rfind(|c: char| !(c.is_ascii_digit() || c == '.' || c == '-')).map_or(0, |i| i + s[i..].chars().next().map_or(1, char::len_utf8));
            (start < at).then_some((start, at + 3))
        })
        .collect()
}
pub fn names_a_weight(s: &str) -> bool {
    !weights(s).is_empty()
}
/// Replaces `before + weight + after` with `with`.
fn swap(s: String, before: &str, after: &str, with: &str) -> String {
    for (a, b) in weights(&s) {
        if s[..a].ends_with(before) && s[b..].starts_with(after) {
            return format!("{}{with}{}", &s[..a - before.len()], &s[b + after.len()..]);
        }
    }
    s
}

/// The rules write in the web's lower case; the phone starts every sentence with a capital.
pub fn sentence_case(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut start = true;
    let mut chars = s.chars().peekable();
    while let Some(c) = chars.next() {
        if start && c.is_alphabetic() && !(c == 'e' && chars.peek() == Some(&'1')) {
            out.extend(c.to_uppercase());
            start = false;
            continue;
        }
        out.push(c);
        if matches!(c, '.' | '!' | '?') && chars.peek() == Some(&' ') && !out.ends_with("e.g.") && !out.ends_with("i.e.") && !out.ends_with("vs.") {
            start = true;
        } else if !c.is_whitespace() {
            start = false;
        }
    }
    out
}

pub fn text_without_weight(s: &CoachSuggestion) -> String {
    sentence_case(&reworded(s))
}

fn reworded(s: &CoachSuggestion) -> String {
    let m = s.message.clone();
    if !names_a_weight(&m) {
        return m;
    }
    match s.rule_id {
        CoachRuleId::C2cProgress if m.contains("smallest step") => swap(m, " on ", "", ""),
        CoachRuleId::C2cProgress => "top of the range two sessions running. ready for a small step up whenever you are.".into(),
        CoachRuleId::C2cOvershoot if m.contains("smallest step") => swap(m, " on ", "", ""),
        CoachRuleId::C2cOvershoot => "last time went past the top of the range. ready for a small step up whenever you are.".into(),
        CoachRuleId::C2 => swap(m, "drop to ", "", "go lighter"),
        CoachRuleId::C2cStall => swap(swap(m, "keeping ", "; ", ""), " at ", "", ""),
        CoachRuleId::C9d => swap(swap(m, " at ", "", " where it was"), "so ", " again today", "so same weight as last time"),
        CoachRuleId::C9b => swap(m, "", " set this morning", "light set this morning"),
        CoachRuleId::C10 => swap(m, " at ", "", ""),
        CoachRuleId::C14 => swap(m, " of ", "", ""),
        CoachRuleId::C15 => {
            let head = m.split(" start at ").next().unwrap_or_default().to_string();
            format!("{head} start lighter than your old top weight and build back up. no need to go heavy yet.")
        }
        _ => m,
    }
}

/// "restart near 80-90%", "step is about 2.5%": a share of a weight is a weight to lift too. Shares that describe what
/// already happened (a drop, logged sets) are fine.
pub fn names_a_share_of_weight(s: &str) -> bool {
    let l = s.to_lowercase();
    l.contains('%') && ["restart", "step is", "previous load", "old top", "of your old"].iter().any(|k| l.contains(k))
}

/// The line under the title: the first reason that names no weight and no share of one.
pub fn why_without_weight(s: &CoachSuggestion) -> String {
    if s.rule_id == CoachRuleId::C15 {
        return "Earlier sessions are not compared across the break.".into();
    }
    s.why.iter().map(|w| &w.text).find(|t| !names_a_weight(t) && !names_a_share_of_weight(t)).map(|t| sentence_case(t)).unwrap_or_default()
}
