//! Port of domain/voice-parse.ts. The three JS regexes (FULL_RE, REPS_ONLY_RE, EATEN_CONNECTOR_RE, all /i)
//! are hand-matched with exact backtracking priority (no regex crate): ASCII-only case folding, `\d` ASCII.
use crate::domain::units::WeightUnit;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParsedSetUtterance {
    pub name: String,
    pub weight_display: Option<f64>,
    pub unit: WeightUnit,
    pub unit_explicit: bool,
    pub reps: Option<f64>,
}

fn is_js_ws(c: char) -> bool {
    matches!(c, '\t' | '\n' | '\u{0B}' | '\u{0C}' | '\r' | ' ' | '\u{A0}' | '\u{1680}' | '\u{2000}'..='\u{200A}' | '\u{2028}' | '\u{2029}' | '\u{202F}' | '\u{205F}' | '\u{3000}' | '\u{FEFF}')
}

fn unit_word(w: &str) -> Option<WeightUnit> {
    match w {
        "lb" | "lbs" | "pound" | "pounds" => Some(WeightUnit::Lb),
        "kg" | "kgs" | "kilo" | "kilos" => Some(WeightUnit::Kg),
        _ => None,
    }
}

type Span = (usize, usize);

/// Matches over a char slice.
struct M<'a> {
    c: &'a [char],
}

impl M<'_> {
    fn ws_run(&self, p: usize) -> usize {
        let mut e = p;
        while self.c.get(e).map_or(false, |x| is_js_ws(*x)) {
            e += 1;
        }
        e
    }
    /// `\s*` ends, greedy first (backtracking order).
    fn ws_star(&self, p: usize) -> Vec<usize> {
        (p..=self.ws_run(p)).rev().collect()
    }
    /// `\s+` ends, greedy first.
    fn ws_plus(&self, p: usize) -> Vec<usize> {
        let m = self.ws_run(p);
        if m == p { vec![] } else { (p + 1..=m).rev().collect() }
    }
    fn digit_run(&self, p: usize) -> usize {
        let mut e = p;
        while self.c.get(e).map_or(false, |x| x.is_ascii_digit()) {
            e += 1;
        }
        e
    }
    /// `\d+(?:\.\d+)?` ends in priority order.
    fn num(&self, p: usize) -> Vec<usize> {
        let dmax = self.digit_run(p);
        if dmax == p {
            return vec![];
        }
        let mut out = vec![];
        // k = dmax: fraction attempts first
        if self.c.get(dmax) == Some(&'.') {
            let fmax = self.digit_run(dmax + 1);
            for e in (dmax + 2..=fmax).rev() {
                out.push(e);
            }
        }
        for e in (p + 1..=dmax).rev() {
            out.push(e);
        }
        out
    }
    /// Case-insensitive literal at p.
    fn lit(&self, p: usize, s: &str) -> Option<usize> {
        let mut i = p;
        for ch in s.chars() {
            if self.c.get(i).map(|x| x.to_ascii_lowercase()) != Some(ch) {
                return None;
            }
            i += 1;
        }
        Some(i)
    }
    /// `base s?` greedy: ends in priority order.
    fn word_s(&self, p: usize, base: &str) -> Vec<usize> {
        match self.lit(p, base) {
            None => vec![],
            Some(e) => {
                let mut v = vec![];
                if let Some(e2) = self.lit(e, "s") {
                    v.push(e2);
                }
                v.push(e);
                v
            }
        }
    }
    /// `(lbs?|pounds?|kgs?|kilos?)` ends in priority order.
    fn unit(&self, p: usize) -> Vec<usize> {
        let mut v = vec![];
        for base in ["lb", "pound", "kg", "kilo"] {
            v.extend(self.word_s(p, base));
        }
        v
    }
    fn s(&self, a: usize, b: usize) -> String {
        self.c.get(a..b).map(|x| x.iter().collect()).unwrap_or_default()
    }
}

struct Full {
    name_end: usize,
    w: Span,
    unit: Option<Span>,
    reps: Option<Span>,
}

/// FULL_RE, first match in regex priority order.
fn full_re(m: &M) -> Option<Full> {
    let n = m.c.len();
    for name_end in 1..=n {
        for p1 in m.ws_plus(name_end) {
            for w_end in m.num(p1) {
                for p2 in m.ws_star(w_end) {
                    // (unit)? greedy: each unit end, then skip
                    let mut unit_opts: Vec<(usize, Option<Span>)> = m.unit(p2).into_iter().map(|e| (e, Some((p2, e)))).collect();
                    unit_opts.push((p2, None));
                    for (p3, unit) in unit_opts {
                        // optional group
                        let mut group_opts: Vec<(usize, Option<Span>)> = vec![];
                        // connector alt A: \s*(for|x|by)\s*
                        let mut conns: Vec<usize> = vec![];
                        for a in m.ws_star(p3) {
                            for word in ["for", "x", "by"] {
                                if let Some(e) = m.lit(a, word) {
                                    conns.extend(m.ws_star(e));
                                }
                            }
                        }
                        // alt B: \s+
                        conns.extend(m.ws_plus(p3));
                        for c_end in conns {
                            for r_end in m.num(c_end) {
                                for p4 in m.ws_star(r_end) {
                                    for p5 in m.word_s(p4, "rep") {
                                        group_opts.push((p5, Some((c_end, r_end))));
                                    }
                                    group_opts.push((p4, Some((c_end, r_end))));
                                }
                            }
                        }
                        group_opts.push((p3, None));
                        for (p6, reps) in group_opts {
                            for p7 in m.ws_star(p6) {
                                if p7 == n {
                                    return Some(Full { name_end, w: (p1, w_end), unit, reps });
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    None
}

struct RepsOnly {
    name_end: usize,
    has_conn: bool,
    reps: Span,
    has_word: bool,
}

/// REPS_ONLY_RE, first match in priority order.
fn reps_only_re(m: &M) -> Option<RepsOnly> {
    let n = m.c.len();
    for name_end in 1..=n {
        for p1 in m.ws_plus(name_end) {
            // (?:(for|x|by)\s*)? greedy: with connector first, then without
            let mut starts: Vec<(usize, bool)> = vec![];
            for word in ["for", "x", "by"] {
                if let Some(e) = m.lit(p1, word) {
                    for q in m.ws_star(e) {
                        starts.push((q, true));
                    }
                }
            }
            starts.push((p1, false));
            for (q, has_conn) in starts {
                for r_end in m.num(q) {
                    for p2 in m.ws_star(r_end) {
                        let mut word_opts: Vec<(usize, bool)> = m.word_s(p2, "rep").into_iter().map(|e| (e, true)).collect();
                        word_opts.push((p2, false));
                        for (p3, has_word) in word_opts {
                            for p4 in m.ws_star(p3) {
                                if p4 == n {
                                    return Some(RepsOnly { name_end, has_conn, reps: (q, r_end), has_word });
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    None
}

/// `/\s+(?:for|x|by)$/i` on `name`: returns the name with that suffix removed, if it matched.
fn strip_eaten_connector(name: &str) -> Option<String> {
    let chars: Vec<char> = name.chars().collect();
    let m = M { c: &chars };
    let n = chars.len();
    // leftmost match start: first position i where \s+ then word then end
    for i in 0..n {
        for ws_end in m.ws_plus(i) {
            for word in ["for", "x", "by"] {
                if m.lit(ws_end, word) == Some(n) {
                    return Some(m.s(0, i));
                }
            }
        }
    }
    None
}

fn parse_int(s: &str) -> f64 {
    let digits: String = s.chars().take_while(|c| c.is_ascii_digit()).collect();
    digits.parse::<f64>().unwrap_or(f64::NAN)
}
fn parse_float(s: &str) -> f64 {
    s.parse::<f64>().unwrap_or(f64::NAN)
}
fn js_trim(s: &str) -> &str {
    s.trim_matches(is_js_ws)
}

pub fn parse_set_utterance(text: &str, default_unit: WeightUnit) -> Option<ParsedSetUtterance> {
    // text.trim().replace(/\s+/g, " ")
    let mut cleaned = String::new();
    let mut in_ws = false;
    for ch in js_trim(text).chars() {
        if is_js_ws(ch) {
            if !in_ws {
                cleaned.push(' ');
            }
            in_ws = true;
        } else {
            in_ws = false;
            cleaned.push(ch);
        }
    }
    if cleaned.is_empty() {
        return None;
    }
    let chars: Vec<char> = cleaned.chars().collect();
    let m = M { c: &chars };

    if let Some(f) = full_re(&m) {
        let raw_name = js_trim(&m.s(0, f.name_end)).to_string();
        let stripped = strip_eaten_connector(&raw_name);
        let ate = stripped.is_some();
        let name = js_trim(&stripped.unwrap_or_else(|| raw_name.clone())).to_string();
        if name.is_empty() {
            return None;
        }
        let w_txt = m.s(f.w.0, f.w.1);
        if ate && f.unit.is_none() && f.reps.is_none() {
            return Some(ParsedSetUtterance { name, weight_display: None, unit: default_unit, unit_explicit: false, reps: Some(parse_int(&w_txt)) });
        }
        let unit_txt = f.unit.map(|(a, b)| m.s(a, b).to_ascii_lowercase());
        return Some(ParsedSetUtterance {
            name,
            weight_display: Some(parse_float(&w_txt)),
            unit: unit_txt.as_deref().and_then(unit_word).unwrap_or(default_unit),
            unit_explicit: f.unit.is_some(),
            reps: f.reps.map(|(a, b)| parse_int(&m.s(a, b))),
        });
    }

    if let Some(r) = reps_only_re(&m) {
        if r.has_conn || r.has_word {
            let raw = js_trim(&m.s(0, r.name_end)).to_string();
            let name = js_trim(&strip_eaten_connector(&raw).unwrap_or(raw.clone())).to_string();
            if name.is_empty() {
                return None;
            }
            return Some(ParsedSetUtterance { name, weight_display: None, unit: default_unit, unit_explicit: false, reps: Some(parse_int(&m.s(r.reps.0, r.reps.1))) });
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use WeightUnit::*;
    fn p(t: &str, u: WeightUnit) -> Option<ParsedSetUtterance> { parse_set_utterance(t, u) }
    fn exp(name: &str, w: Option<f64>, unit: WeightUnit, ue: bool, reps: Option<f64>) -> Option<ParsedSetUtterance> {
        Some(ParsedSetUtterance { name: name.into(), weight_display: w, unit, unit_explicit: ue, reps })
    }
    #[test]
    fn ported_ts_cases() {
        assert_eq!(p("rear delt flies 250 lbs for 5 reps", Lb), exp("rear delt flies", Some(250.0), Lb, true, Some(5.0)));
        assert_eq!(p("deadlift 100 kilos for 3", Lb), exp("deadlift", Some(100.0), Kg, true, Some(3.0)));
        assert_eq!(p("squat 225 for 3", Kg), exp("squat", Some(225.0), Kg, false, Some(3.0)));
        assert_eq!(p("bench press 225 8", Lb), exp("bench press", Some(225.0), Lb, false, Some(8.0)));
        assert_eq!(p("bench press 225 lbs 8 reps", Kg), exp("bench press", Some(225.0), Lb, true, Some(8.0)));
        assert_eq!(p("squat 5 x 5", Kg), exp("squat", Some(5.0), Kg, false, Some(5.0)));
        assert_eq!(p("bicep curl 25 lbs", Kg), exp("bicep curl", Some(25.0), Lb, true, None));
        assert_eq!(p("pull ups for 10 reps", Kg), exp("pull ups", None, Kg, false, Some(10.0)));
        for (u, n, r) in [("pull ups for 10", "pull ups", 10.0), ("pull ups x 10", "pull ups", 10.0), ("dips by 12", "dips", 12.0), ("bench press for 8", "bench press", 8.0)] {
            assert_eq!(p(u, Lb), exp(n, None, Lb, false, Some(r)), "{u}");
        }
        assert_eq!(p("bench press for 225 lbs", Kg), exp("bench press", Some(225.0), Lb, true, None));
        assert_eq!(p("pull ups 10 reps", Kg), exp("pull ups", None, Kg, false, Some(10.0)));
        assert_eq!(p("bench press 225 reps", Kg), exp("bench press", None, Kg, false, Some(225.0)));
        assert_eq!(p("bench press 225 things", Kg), None);
        assert_eq!(p("how much wood would a woodchuck chuck", Kg), None);
        assert_eq!(p("   ", Kg), None);
    }
}
