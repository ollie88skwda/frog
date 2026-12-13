//! Port of domain/numeric.ts (numeric-only text entry sanitizer).
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct NumericOpts {
    pub decimal: Option<bool>,
    pub max_decimals: Option<i64>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum InputMode {
    Decimal,
    Numeric,
}

/// JS `s.slice(0, n)` for an ASCII digit string (n may be negative).
fn slice_to(s: &str, n: i64) -> String {
    let len = s.len() as i64;
    let end = if n < 0 { (len + n).max(0) } else { n.min(len) };
    s.chars().take(end as usize).collect()
}

pub fn sanitize_numeric(raw: &str, opts: &NumericOpts) -> String {
    if !opts.decimal.unwrap_or(false) {
        return raw.chars().filter(|c| c.is_ascii_digit()).collect();
    }
    let max_decimals = opts.max_decimals.unwrap_or(2);
    let text: String = if raw.contains('.') { raw.to_string() } else { raw.replacen(',', ".", 1) };
    let cleaned: String = text.chars().filter(|c| c.is_ascii_digit() || *c == '.').collect();
    match cleaned.find('.') {
        None => cleaned,
        Some(dot) => {
            let whole = &cleaned[..dot];
            let frac: String = cleaned[dot + 1..].chars().filter(|c| *c != '.').collect();
            format!("{}.{}", whole, slice_to(&frac, max_decimals))
        }
    }
}

pub fn numeric_input_mode(decimal: bool) -> InputMode {
    if decimal {
        InputMode::Decimal
    } else {
        InputMode::Numeric
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn d() -> NumericOpts { NumericOpts { decimal: Some(true), max_decimals: None } }
    fn s(raw: &str) -> String { sanitize_numeric(raw, &NumericOpts::default()) }
    fn sd(raw: &str) -> String { sanitize_numeric(raw, &d()) }
    #[test]
    fn ported_ts_cases() {
        assert_eq!(s("12"), "12");
        assert_eq!(s("1a2b"), "12");
        assert_eq!(s("-5"), "5");
        assert_eq!(s("8.5"), "85");
        assert_eq!(s("1 2e3"), "123");
        assert_eq!(s(""), "");
        assert_eq!(sd(" 80 kg "), "80");
        assert_eq!(sd("+1e5"), "15");
        assert_eq!(s("abc"), "");
        assert_eq!(sd("82.5"), "82.5");
        assert_eq!(sd("1.2.3"), "1.23");
        assert_eq!(sd("..5"), ".5");
        assert_eq!(sd("7."), "7.");
        assert_eq!(sd("82,5"), "82.5");
        assert_eq!(sd("82.5,1"), "82.51");
        assert_eq!(sd("1.2345"), "1.23");
        assert_eq!(sanitize_numeric("1.2345", &NumericOpts { decimal: Some(true), max_decimals: Some(1) }), "1.2");
        assert_eq!(numeric_input_mode(true), InputMode::Decimal);
        assert_eq!(numeric_input_mode(false), InputMode::Numeric);
    }
}
