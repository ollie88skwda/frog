//! Port of domain/ids.ts. `new_id` (random uuid v4 via crypto/Math.random) is deliberately skipped;
//! only the format check from ids.test.ts is ported.

/// v4-shaped uuid: `^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$` (case-insensitive).
pub fn is_v4_uuid(s: &str) -> bool {
    let b = s.as_bytes();
    if b.len() != 36 {
        return false;
    }
    b.iter().enumerate().all(|(i, c)| match i {
        8 | 13 | 18 | 23 => *c == b'-',
        14 => *c == b'4',
        19 => matches!(c.to_ascii_lowercase(), b'8' | b'9' | b'a' | b'b'),
        _ => c.is_ascii_hexdigit(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn shape() {
        assert!(is_v4_uuid("00000000-0000-4000-8000-0000000000a1"));
        assert!(is_v4_uuid("ABCDEF01-2345-4678-B9AB-0123456789AB"));
        assert!(!is_v4_uuid("00000000-0000-1000-8000-0000000000a1"));
        assert!(!is_v4_uuid("00000000-0000-4000-c000-0000000000a1"));
        assert!(!is_v4_uuid("nope"));
    }
}
