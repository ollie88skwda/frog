//! Port of share/format.ts.
use crate::jsmath;

/// JS `Math.max(0, x)`: NaN propagates.
fn max0(x: f64) -> f64 {
    if x.is_nan() { x } else { x.max(0.0) }
}

fn pad2(x: f64) -> String {
    if x.is_nan() { "NaN".into() } else { format!("{:02}", x as i64) }
}

/// ms -> "H:MM".
pub fn format_hm(ms: f64) -> String {
    let total_min = max0(jsmath::round(ms / 60_000.0));
    let h = (total_min / 60.0).floor();
    let m = total_min % 60.0;
    format!("{}:{}", jsmath::num_to_string(h), pad2(m))
}

/// Whole seconds -> "m:ss".
pub fn format_set_mmss(total_sec: f64) -> String {
    let s = max0(jsmath::round(total_sec));
    format!("{}:{}", jsmath::num_to_string((s / 60.0).floor()), pad2(s % 60.0))
}

/// "@Display Name" -> "displayname" (trim, lowercase, strip non [a-z0-9]).
pub fn slugify_handle(display_name: &str) -> String {
    display_name.trim_matches(|c: char| c.is_whitespace() || c == '\u{feff}').to_lowercase().chars().filter(|c| c.is_ascii_lowercase() || c.is_ascii_digit()).collect()
}
