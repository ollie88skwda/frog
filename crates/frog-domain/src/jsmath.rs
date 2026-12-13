//! JS-semantics numeric helpers. Use these instead of Rust equivalents wherever TS uses the JS builtin.

/// JS `Math.round`: ties go toward +Infinity (so -2.5 -> -2), unlike `f64::round`.
pub fn round(x: f64) -> f64 {
    if !x.is_finite() {
        return x;
    }
    let f = x.floor();
    if x - f >= 0.5 {
        f + 1.0
    } else {
        f
    }
}

/// JS `Number.prototype.toString()` for the ranges Frog produces (no exponent forms below 1e21 / above 1e-7).
pub fn num_to_string(x: f64) -> String {
    if x.is_nan() {
        return "NaN".into();
    }
    if x.is_infinite() {
        return if x > 0.0 { "Infinity".into() } else { "-Infinity".into() };
    }
    if x == 0.0 {
        return "0".into();
    }
    let a = x.abs();
    if (1e-6..1e21).contains(&a) {
        format!("{}", x) // Rust prints shortest round-trip, no trailing ".0"
    } else {
        // fall back to exponent form JS-style: 1e+21, 1e-7
        let s = format!("{:e}", x);
        match s.split_once('e') {
            Some((m, e)) => {
                let sign = if e.starts_with('-') { "" } else { "+" };
                format!("{}e{}{}", m, sign, e)
            }
            None => s,
        }
    }
}

/// JS `x.toFixed(d)`: round-half-away on the exact binary value (matches Rust's `{:.d}` which rounds the exact value half-to-even on exact ties; ties are only possible for exactly-representable values).
pub fn to_fixed(x: f64, d: usize) -> String {
    // JS: "let n be an integer for which n/10^d - x is as close to zero as possible; if two such n, pick the larger n".
    let scale = 10f64.powi(d as i32);
    let scaled = x * scale;
    let exact_tie = (scaled - scaled.floor() - 0.5).abs() == 0.0 && ((scaled.floor() + 0.5) / scale) == x;
    if exact_tie && x >= 0.0 {
        format!("{:.*}", d, (scaled.floor() + 1.0) / scale)
    } else {
        format!("{:.*}", d, x)
    }
}

/// `Math.sign`-free median etc. live in their modules; keep this file for JS builtins only.
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn round_ties_up() {
        assert_eq!(round(2.5), 3.0);
        assert_eq!(round(-2.5), -2.0);
        assert_eq!(round(-0.4), 0.0);
        assert_eq!(round(1.4999999), 1.0);
    }
    #[test]
    fn num_fmt() {
        assert_eq!(num_to_string(5.0), "5");
        assert_eq!(num_to_string(0.1 + 0.2), "0.30000000000000004");
        assert_eq!(num_to_string(-12.5), "-12.5");
    }
}
