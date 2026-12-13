//! JWT payload decoding for the B1 `sub` check. Signature is NOT verified here
//! (Convex does that); this only reads who the token claims to be.

fn b64url_decode(s: &str) -> Option<Vec<u8>> {
    let mut out = Vec::with_capacity(s.len() * 3 / 4);
    let (mut acc, mut bits) = (0u32, 0u32);
    for c in s.bytes() {
        let v = match c {
            b'A'..=b'Z' => c - b'A',
            b'a'..=b'z' => c - b'a' + 26,
            b'0'..=b'9' => c - b'0' + 52,
            b'-' | b'+' => 62,
            b'_' | b'/' => 63,
            b'=' => break,
            _ => return None,
        } as u32;
        acc = (acc << 6) | v;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((acc >> bits) as u8);
            acc &= (1 << bits) - 1;
        }
    }
    Some(out)
}

/// `sub` claim of a JWT, or None when malformed.
pub fn subject(jwt: &str) -> Option<String> {
    let payload = jwt.split('.').nth(1)?;
    let v: serde_json::Value = serde_json::from_slice(&b64url_decode(payload)?).ok()?;
    v.get("sub")?.as_str().map(|s| s.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reads_sub() {
        // {"sub":"user_123","exp":1} -> base64url
        let p = "eyJzdWIiOiJ1c2VyXzEyMyIsImV4cCI6MX0";
        assert_eq!(subject(&format!("h.{p}.s")).as_deref(), Some("user_123"));
        assert_eq!(subject("garbage"), None);
    }
}
