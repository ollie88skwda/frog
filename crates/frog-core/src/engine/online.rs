//! WP16: the online-only methods behind `callAsync` (API.md §6): `token.create/revoke`, `exercise.publish`,
//! `account.delete`, `media.put`, `media.putSessionPhoto`. They call Convex over the same `HttpTransport` the sync
//! engine uses (Swift URLSession), with the Clerk JWT the JS side last handed to `syncRun` (kept in memory only,
//! never persisted; API.md §3). A call may also carry `jwt` in its args to override it. A 401 cannot be refreshed
//! from here (no Clerk in Rust): it fails `AUTH_REQUIRED` with a hint to run `syncRun` (which refreshes the token).
use super::{ServerUrlTransport, BASE};
use crate::store::db::{meta_get, meta_set};
use crate::store::{EngineError, Store};
use crate::sync::transport::{HttpTransport, TransportErrorKind};
use serde_json::{json, Value};
use std::sync::Mutex;

static LAST_JWT: Mutex<Option<String>> = Mutex::new(None);
const TIMEOUT_MS: u64 = 30_000;

pub fn remember_jwt(jwt: &str) {
    if !jwt.is_empty() {
        *LAST_JWT.lock().unwrap() = Some(jwt.to_string());
    }
}
pub fn forget_jwt() {
    *LAST_JWT.lock().unwrap() = None;
}

type R<T> = Result<T, EngineError>;

fn jwt_for(a: &Value) -> R<String> {
    a.get("jwt").and_then(Value::as_str).map(String::from).or_else(|| LAST_JWT.lock().unwrap().clone()).ok_or_else(|| {
        EngineError::new("AUTH_REQUIRED", "no Clerk token available for an online call").with_next("sign in and run syncRun (it hands Rust a fresh token), then retry")
    })
}

/// `POST {base}/api/{query|mutation|action}`; maps failures to stable engine codes.
fn convex(kind: &str, path: &str, args: Value, jwt: &str, op: &str) -> R<Value> {
    let url = format!("{BASE}/api/{kind}");
    let body = json!({"path": path, "format": "json", "args": args}).to_string();
    let resp = ServerUrlTransport.post(&url, jwt, &body, TIMEOUT_MS).map_err(|e| match e.kind {
        TransportErrorKind::Offline => {
            let mut x = EngineError::new("OFFLINE_ONLY", format!("{op} needs the network")).with_op(op);
            x.cause = Some(e.message);
            x
        }
        TransportErrorKind::Other => {
            let mut x = EngineError::new("NETWORK", format!("{op}: request could not be sent")).with_op(op);
            x.cause = Some(e.message);
            x.next = Some("check the server URL (engineSetServerUrl / FrogConvexURL) and the transport".into());
            x
        }
    })?;
    let parsed: Option<Value> = serde_json::from_str(&resp.body).ok();
    if let Some(v) = &parsed {
        match v.get("status").and_then(Value::as_str) {
            Some("success") => return Ok(v.get("value").cloned().unwrap_or(Value::Null)),
            Some("error") => {
                let msg = v.get("errorMessage").and_then(Value::as_str).unwrap_or("").to_string();
                let data = v.get("errorData").and_then(Value::as_str).unwrap_or("");
                if msg.contains("Not signed in") || data == "Not signed in" {
                    return Err(EngineError::new("AUTH_REQUIRED", format!("{op}: the server rejected the token")).with_op(op).with_next("run syncRun to refresh the token, then retry"));
                }
                let mut x = EngineError::new("SERVER_REJECTED", if data.is_empty() { format!("{op} was rejected by the server") } else { data.to_string() }).with_op(op);
                x.kind = "invalid".into();
                x.retry_safe = false;
                x.cause = Some(msg.chars().take(300).collect());
                x.next = Some("fix the input or retry later; check the cause".into());
                return Err(x);
            }
            _ => {}
        }
    }
    let body300: String = resp.body.chars().take(200).collect();
    Err(match resp.status {
        401 | 403 => EngineError::new("AUTH_REQUIRED", format!("{op}: http {}", resp.status)).with_op(op).with_next("run syncRun to refresh the token, then retry"),
        s => {
            let mut x = EngineError::new("NETWORK", format!("{op}: http {s}")).with_op(op);
            x.cause = Some(body300);
            x.kind = if s == 429 || s >= 500 { "transient" } else { "unknown" }.into();
            x.retry_safe = false;
            x.next = Some("inspect before retrying: the server may have applied the call".into());
            x
        }
    })
}

// ── SHA-256 (the token hash the server stores; no extra dependency) ──
pub fn sha256_hex(data: &[u8]) -> String {
    const K: [u32; 64] = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
        0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
        0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
        0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ];
    let mut h: [u32; 8] = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    let mut msg = data.to_vec();
    msg.push(0x80);
    while msg.len() % 64 != 56 {
        msg.push(0);
    }
    msg.extend_from_slice(&((data.len() as u64) * 8).to_be_bytes());
    for chunk in msg.chunks(64) {
        let mut w = [0u32; 64];
        for i in 0..16 {
            w[i] = u32::from_be_bytes([chunk[4 * i], chunk[4 * i + 1], chunk[4 * i + 2], chunk[4 * i + 3]]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16].wrapping_add(s0).wrapping_add(w[i - 7]).wrapping_add(s1);
        }
        let mut v = h;
        for i in 0..64 {
            let s1 = v[4].rotate_right(6) ^ v[4].rotate_right(11) ^ v[4].rotate_right(25);
            let ch = (v[4] & v[5]) ^ (!v[4] & v[6]);
            let t1 = v[7].wrapping_add(s1).wrapping_add(ch).wrapping_add(K[i]).wrapping_add(w[i]);
            let s0 = v[0].rotate_right(2) ^ v[0].rotate_right(13) ^ v[0].rotate_right(22);
            let maj = (v[0] & v[1]) ^ (v[0] & v[2]) ^ (v[1] & v[2]);
            let t2 = s0.wrapping_add(maj);
            v = [t1.wrapping_add(t2), v[0], v[1], v[2], v[3].wrapping_add(t1), v[4], v[5], v[6]];
        }
        for i in 0..8 {
            h[i] = h[i].wrapping_add(v[i]);
        }
    }
    h.iter().map(|x| format!("{x:08x}")).collect()
}

fn b64url(bytes: &[u8]) -> String {
    const T: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    let mut out = String::new();
    for c in bytes.chunks(3) {
        let n = (c[0] as u32) << 16 | (*c.get(1).unwrap_or(&0) as u32) << 8 | *c.get(2).unwrap_or(&0) as u32;
        for i in 0..=c.len() {
            out.push(T[((n >> (18 - 6 * i)) & 63) as usize] as char);
        }
    }
    out
}

fn random_bytes(st: &Store, n: usize) -> R<Vec<u8>> {
    st.with_reader(|c| Ok(c.query_row("SELECT randomblob(?1)", [n as i64], |r| r.get::<_, Vec<u8>>(0))?))
}

fn read_tokens(st: &Store) -> R<Vec<Value>> {
    Ok(st.with_reader(|c| meta_get(c, "apiTokens"))?.and_then(|s| serde_json::from_str::<Vec<Value>>(&s).ok()).unwrap_or_default())
}
fn write_tokens(st: &Store, t: &[Value]) -> R<()> {
    st.with_writer(|c| meta_set(c, "apiTokens", &serde_json::to_string(t).unwrap_or_else(|_| "[]".into())))
}
fn arg<'a>(a: &'a Value, k: &str) -> R<&'a str> {
    a.get(k).and_then(Value::as_str).filter(|x| !x.is_empty()).ok_or_else(|| EngineError::invalid(format!("{k} (string) is required")).with_detail(json!({"arg": k})))
}

fn token_create(st: &Store, a: &Value) -> R<Value> {
    let name = arg(a, "name")?.trim().to_string();
    let jwt = jwt_for(a)?;
    let token = format!("frog_{}", b64url(&random_bytes(st, 32)?));
    let id = st.with_reader(|c| crate::store::db::new_uuid(c))?;
    let row = convex("mutation", "user:createToken", json!({"id": id, "name": name, "tokenHash": sha256_hex(token.as_bytes())}), &jwt, "token.create")?;
    let mut list = read_tokens(st)?;
    list.insert(0, row.clone());
    write_tokens(st, &list)?;
    Ok(json!({"token": token, "row": row}))
}

fn token_revoke(st: &Store, a: &Value) -> R<Value> {
    let id = arg(a, "id")?;
    let jwt = jwt_for(a)?;
    convex("mutation", "user:revokeToken", json!({"id": id}), &jwt, "token.revoke")?;
    let mut list = read_tokens(st)?;
    for r in list.iter_mut().filter(|r| r["id"].as_str() == Some(id)) {
        r["revokedAt"] = json!(st.now());
    }
    write_tokens(st, &list)?;
    Ok(Value::Null)
}

const PUBLISH_FIELDS: &[&str] = &["name", "tags", "jointActions", "muscleTargets", "exerciseType", "equipment", "instructions", "imageUrls", "mechanic", "movementPattern", "laterality", "defaultRepsMin", "defaultRepsMax", "defaultRestSec", "notes", "aliases"];

fn exercise_publish(st: &Store, a: &Value) -> R<Value> {
    use crate::store::{RowQuery, RowSource};
    let id = arg(a, "id")?;
    let jwt = jwt_for(a)?;
    let ex = st.get_live("exercises", id)?.ok_or_else(|| EngineError::not_found("exercises", id))?;
    if ex.get("machineId").map_or(false, |m| !m.is_null()) {
        return Err(EngineError::invalid("an exercise linked to a machine stays private").with_detail(json!({"arg": "id"})).with_next("unlink the machine first"));
    }
    let _ = RowQuery::table("exercises");
    let mut args = serde_json::Map::new();
    // The server dedupes by id against the caller's private row, so publish under a fresh id (the private row stays local).
    args.insert("id".into(), json!(st.with_reader(|c| crate::store::db::new_uuid(c))?));
    for k in PUBLISH_FIELDS {
        if let Some(v) = ex.get(*k).filter(|v| !v.is_null()) {
            args.insert((*k).into(), v.clone());
        }
    }
    let canonical = convex("mutation", "exercises:publish", Value::Object(args), &jwt, "exercise.publish")?;
    let cid = canonical.as_str().ok_or_else(|| EngineError::new("SERVER_REJECTED", "exercises:publish returned no id").with_op("exercise.publish"))?;
    let row = convex("query", "exercises:get", json!({"id": cid}), &jwt, "exercise.publish")?;
    if row.is_null() {
        return Err(EngineError::new("SERVER_REJECTED", "the published exercise could not be read back").with_op("exercise.publish"));
    }
    Ok(row)
}

fn account_delete(st: &Store, a: &Value) -> R<Value> {
    let jwt = jwt_for(a)?;
    convex("action", "account:deleteMyAccount", json!({}), &jwt, "account.delete")?;
    st.wipe()?;
    forget_jwt();
    Ok(json!({"deleted": true}))
}

/// Binary upload needs a byte transport; the sync transport only carries JSON strings. Keep the file locally
/// (`<db dir>/files/<name>`) and report `queued:true` (API.md §6); `media.url` serves it from there.
fn media_put(st: &Store, a: &Value) -> R<Value> {
    let target = arg(a, "target")?;
    if !matches!(target, "machine" | "machineSetting" | "exercise" | "progress") {
        return Err(EngineError::invalid("target must be machine|machineSetting|exercise|progress").with_detail(json!({"arg": "target"})));
    }
    let uri = arg(a, "fileUri")?;
    let src = std::path::PathBuf::from(uri.strip_prefix("file://").unwrap_or(uri));
    let name = format!("{}-{}", arg(a, "id")?, src.file_name().and_then(|n| n.to_str()).unwrap_or("file"));
    let dir = st.dir.join("files");
    std::fs::create_dir_all(&dir).map_err(|e| {
        let mut x = EngineError::new("DB_ERROR", "cannot create the file cache");
        x.cause = Some(e.to_string());
        x
    })?;
    std::fs::copy(&src, dir.join(&name)).map_err(|e| {
        let mut x = EngineError::invalid("cannot read the file to store");
        x.cause = Some(e.to_string());
        x.detail = Some(json!({"fileUri": uri}));
        x
    })?;
    Ok(json!({"path": null, "queued": true}))
}

fn not_supported(op: &str) -> EngineError {
    let mut x = EngineError::new("INTERNAL", format!("{op}: binary upload is not available in this engine build"));
    x.kind = "invalid".into();
    x.retry_safe = true;
    x.next = Some("the Swift transport must carry raw bytes (a PUT/POST of the file) before photos can upload; use media.put to keep the file locally".into());
    x
}

pub fn call(st: &Store, method: &str, a: &Value) -> R<Value> {
    match method {
        "token.create" => token_create(st, a),
        "token.revoke" => token_revoke(st, a),
        "exercise.publish" => exercise_publish(st, a),
        "account.delete" => account_delete(st, a),
        "media.put" => media_put(st, a),
        "media.putSessionPhoto" => Err(not_supported(method)),
        _ => Err(EngineError::new("UNKNOWN_METHOD", format!("no online-only method {method}"))),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn sha256_known_vectors() {
        assert_eq!(sha256_hex(b""), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
        assert_eq!(sha256_hex(b"abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    }
    #[test]
    fn b64url_matches_js() {
        assert_eq!(b64url(&[0xfb, 0xff, 0xfe]), "-__-");
        assert_eq!(b64url(b"ab"), "YWI");
    }
}
