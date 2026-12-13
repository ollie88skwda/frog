//! Port of generator/parse-routine.ts (freeform "paste a workout" parser). Hand-written matcher for the TS regexes.
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParsedExercise {
    pub raw_name: String,
    pub sets: f64,
    pub reps: Option<f64>,
    pub reps_max: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ParsedRoutine {
    pub name: Option<String>,
    pub exercises: Vec<ParsedExercise>,
    pub unparsed: Vec<String>,
}

/// JS `\s` / `String.prototype.trim` whitespace (differs from Rust's: has U+FEFF, lacks U+0085).
fn js_ws(c: char) -> bool {
    matches!(c, '\u{9}'..='\u{d}' | ' ' | '\u{a0}' | '\u{1680}' | '\u{2000}'..='\u{200a}' | '\u{2028}' | '\u{2029}' | '\u{202f}' | '\u{205f}' | '\u{3000}' | '\u{feff}')
}
fn js_trim(s: &str) -> &str {
    s.trim_matches(js_ws)
}
fn edge_punct(c: char) -> bool {
    js_ws(c) || matches!(c, ':' | '-' | '–' | '—' | ',')
}
fn clean_name_side(s: &str) -> String {
    s.trim_matches(edge_punct).trim_matches(js_ws).to_string()
}
fn has_letter(s: &str) -> bool {
    s.chars().any(|c| c.is_ascii_alphabetic())
}
fn name_from_sides(before: &str, after: &str) -> Option<String> {
    let b = clean_name_side(before);
    if has_letter(&b) {
        return Some(b);
    }
    let a = clean_name_side(after);
    if has_letter(&a) {
        return Some(a);
    }
    None
}

/// BULLET_RE `^(?:[-*•]|\d+[.)])\s*` removed once.
fn strip_bullet(line: &str) -> &str {
    let cs: Vec<(usize, char)> = line.char_indices().collect();
    let mut end = 0usize; // byte index after bullet
    match cs.first() {
        Some((_, '-' | '*' | '•')) => end = cs[0].0 + cs[0].1.len_utf8(),
        Some((_, c)) if c.is_ascii_digit() => {
            let mut i = 0;
            while i < cs.len() && cs[i].1.is_ascii_digit() {
                i += 1;
            }
            if let Some((p, '.' | ')')) = cs.get(i) {
                end = p + 1;
            }
        }
        _ => {}
    }
    if end == 0 {
        return line;
    }
    line[end..].trim_start_matches(js_ws)
}

struct SetRep {
    start: usize,
    end: usize, // char indexes
    sets: f64,
    reps: f64,
    reps_max: Option<f64>,
}

fn num(cs: &[char]) -> f64 {
    cs.iter().collect::<String>().parse::<f64>().unwrap_or(f64::NAN)
}

/// SET_REP_RE `(\d+)\s*[x×]\s*(\d+)(?:\s*[-–]\s*(\d+))?` (i flag), first match.
fn find_set_rep(cs: &[char]) -> Option<SetRep> {
    let digits = |mut i: usize| -> usize {
        while i < cs.len() && cs[i].is_ascii_digit() {
            i += 1;
        }
        i
    };
    let ws = |mut i: usize| -> usize {
        while i < cs.len() && js_ws(cs[i]) {
            i += 1;
        }
        i
    };
    for s in 0..cs.len() {
        let d1 = digits(s);
        if d1 == s {
            continue;
        }
        let x = ws(d1);
        if !matches!(cs.get(x), Some('x' | 'X' | '×')) {
            continue;
        }
        let d2s = ws(x + 1);
        let d2 = digits(d2s);
        if d2 == d2s {
            continue;
        }
        let (mut end, mut reps_max) = (d2, None);
        let d = ws(d2);
        if matches!(cs.get(d), Some('-' | '–')) {
            let d3s = ws(d + 1);
            let d3 = digits(d3s);
            if d3 > d3s {
                end = d3;
                reps_max = Some(num(&cs[d3s..d3]));
            }
        }
        return Some(SetRep { start: s, end, sets: num(&cs[s..d1]), reps: num(&cs[d2s..d2]), reps_max });
    }
    None
}

pub fn parse_routine_text(text: &str) -> ParsedRoutine {
    let mut name: Option<String> = None;
    let mut exercises = Vec::new();
    let mut unparsed = Vec::new();
    // split(/\r?\n/)
    for raw in text.split('\n') {
        let raw = raw.strip_suffix('\r').unwrap_or(raw);
        let line = js_trim(strip_bullet(js_trim(raw)));
        if line.is_empty() {
            continue;
        }
        let cs: Vec<char> = line.chars().collect();
        if let Some(m) = find_set_rep(&cs) {
            let before: String = cs[..m.start].iter().collect();
            let after: String = cs[m.end..].iter().collect();
            match name_from_sides(&before, &after) {
                Some(raw_name) => exercises.push(ParsedExercise { raw_name, sets: m.sets, reps: Some(m.reps), reps_max: m.reps_max }),
                None => unparsed.push(line.to_string()),
            }
            continue;
        }
        if name.is_none() && exercises.is_empty() && has_letter(line) {
            name = Some(clean_name_side(line));
            continue;
        }
        unparsed.push(line.to_string());
    }
    ParsedRoutine { name, exercises, unparsed }
}
