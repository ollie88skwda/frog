//! Port of domain/changelog.ts (parses docs/DECISIONS.md's dated bullet log).
//! Hand-rolled equivalents of ENTRY_RE / HEADING_RE (no regex crate), JS `\s`/`trim` whitespace set.
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ChangelogEntry {
    /// YYYY-MM-DD
    pub date: String,
    pub title: Option<String>,
    pub section: String,
    pub body: String,
    /// 1-based source line of the bullet.
    pub line: usize,
}

/// JS `\s` (and `String.prototype.trim` set).
fn is_js_ws(c: char) -> bool {
    matches!(c, '\t' | '\n' | '\u{0B}' | '\u{0C}' | '\r' | ' ' | '\u{A0}' | '\u{1680}' | '\u{2000}'..='\u{200A}' | '\u{2028}' | '\u{2029}' | '\u{202F}' | '\u{205F}' | '\u{3000}' | '\u{FEFF}')
}
fn js_trim(s: &str) -> &str {
    s.trim_matches(is_js_ws)
}
/// JS `.` excludes line terminators.
fn is_line_term(c: char) -> bool {
    matches!(c, '\n' | '\r' | '\u{2028}' | '\u{2029}')
}

/// `/^## (.+)$/` -> capture 1.
fn heading(line: &str) -> Option<&str> {
    let rest = line.strip_prefix("## ")?;
    if rest.is_empty() || rest.chars().any(is_line_term) {
        return None;
    }
    Some(rest)
}

struct Bullet<'a> {
    date: &'a str,
    title: Option<&'a str>,
    body: &'a str,
}

/// `/^- \*\*(\d{4}-\d{2}-\d{2})(?:\s*\(([^)]+)\))?\*\*\s*—\s*(.*)$/`
fn entry(line: &str) -> Option<Bullet<'_>> {
    let rest = line.strip_prefix("- **")?;
    let bytes = rest.as_bytes();
    if bytes.len() < 10 {
        return None;
    }
    let d = &bytes[..10];
    let ok = d.iter().enumerate().all(|(i, b)| if i == 4 || i == 7 { *b == b'-' } else { b.is_ascii_digit() });
    if !ok {
        return None;
    }
    let date = &rest[..10];
    let mut after = &rest[10..];
    let mut title = None;
    // optional group: \s*\(([^)]+)\)
    let t = after.trim_start_matches(is_js_ws);
    if let Some(inner) = t.strip_prefix('(') {
        if let Some(close) = inner.find(')') {
            if close > 0 {
                title = Some(&inner[..close]);
                after = &inner[close + 1..];
            }
        }
    }
    let after = after.strip_prefix("**")?;
    let after = after.trim_start_matches(is_js_ws);
    let after = after.strip_prefix('—')?;
    let body = after.trim_start_matches(is_js_ws);
    if body.chars().any(is_line_term) {
        return None;
    }
    Some(Bullet { date, title, body })
}

/// Parses the dated bullet log into structured entries, newest first (ties keep file order).
pub fn parse_decisions_log(markdown: &str) -> Vec<ChangelogEntry> {
    let mut entries: Vec<ChangelogEntry> = Vec::new();
    let mut section = String::new();
    let mut current: Option<usize> = None;
    for (i, line) in markdown.split('\n').enumerate() {
        if let Some(h) = heading(line) {
            section = js_trim(h).to_string();
            current = None;
            continue;
        }
        if let Some(b) = entry(line) {
            entries.push(ChangelogEntry {
                date: b.date.to_string(),
                title: b.title.map(|s| s.to_string()),
                section: section.clone(),
                body: js_trim(b.body).to_string(),
                line: i + 1,
            });
            current = Some(entries.len() - 1);
            continue;
        }
        if let Some(idx) = current {
            let t = js_trim(line);
            if !t.is_empty() {
                if let Some(e) = entries.get_mut(idx) {
                    e.body.push('\n');
                    e.body.push_str(t);
                }
            }
        }
    }
    // Stable sort, newest date first (dates are ASCII digits, so byte order == UTF-16 order).
    entries.sort_by(|a, b| b.date.cmp(&a.date));
    entries
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn plain_entry() {
        let md = "# DECISIONS.md\n\n## Product\n\n- **2026-01-01** — First decision.\n";
        let e = parse_decisions_log(md);
        assert_eq!(e, vec![ChangelogEntry { date: "2026-01-01".into(), title: None, section: "Product".into(), body: "First decision.".into(), line: 5 }]);
    }
    #[test]
    fn titled_entry() {
        let e = parse_decisions_log("## Design\n\n- **2026-02-03 (rest stopwatch)** — Narrows the trigger.\n");
        assert_eq!(e[0].title.as_deref(), Some("rest stopwatch"));
        assert_eq!((e[0].line, e[0].section.as_str(), e[0].body.as_str()), (3, "Design", "Narrows the trigger."));
    }
    #[test]
    fn continuation_lines_fold() {
        let md = ["## Product", "", "- **2026-03-01 (custom exercise adder)** — Users can create exercises.", "  **Extend `exercises`, no new table.** Nullable columns.", "  **Muscle role, not just array order.** Second detail.", "- **2026-03-02** — Next entry starts a fresh bullet."].join("\n");
        let e = parse_decisions_log(&md);
        assert_eq!(e.len(), 2);
        assert_eq!(e[1].body, "Users can create exercises.\n**Extend `exercises`, no new table.** Nullable columns.\n**Muscle role, not just array order.** Second detail.");
        assert_eq!(e[0].body, "Next entry starts a fresh bullet.");
    }
    #[test]
    fn ignores_backlog_checklist() {
        let md = ["## Product", "- **2026-01-01** — Real decision.", "## Backlog — lesson content", "- [ ] `rpe` — ______ (some placeholder line)", "- [ ] `rest-between-sets` — ______"].join("\n");
        let e = parse_decisions_log(&md);
        assert_eq!(e.len(), 1);
        assert_eq!(e[0].body, "Real decision.");
    }
    #[test]
    fn sorts_newest_first_stable() {
        let md = ["## Product", "- **2026-01-01** — Oldest.", "- **2026-03-01** — Newest.", "- **2026-02-01** — Middle.", "- **2026-02-01 (same day, second)** — Middle, second entry."].join("\n");
        let e = parse_decisions_log(&md);
        let dates: Vec<&str> = e.iter().map(|x| x.date.as_str()).collect();
        assert_eq!(dates, ["2026-03-01", "2026-02-01", "2026-02-01", "2026-01-01"]);
        assert_eq!(e[1].body, "Middle.");
        assert_eq!(e[2].body, "Middle, second entry.");
    }
    #[test]
    fn distinct_lines_and_empty() {
        let md = ["## Product", "- **2026-07-30 (session-page cleanup)** — First pass.", "- **2026-07-30 (session-page cleanup)** — Second pass."].join("\n");
        assert_eq!(parse_decisions_log(&md).iter().map(|e| e.line).collect::<Vec<_>>(), vec![2, 3]);
        assert!(parse_decisions_log("# DECISIONS.md\n\nJust prose, no bullets.\n").is_empty());
    }
}
