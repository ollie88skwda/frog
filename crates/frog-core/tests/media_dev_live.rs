//! Live DEV check (ignored by default): needs FROG_DEV_JWT (a Clerk DEV user's "convex" token) and the DEV Convex URL.
//! Runs: upload a photo through the real engine -> storage id; fetch it back through /files/<id>; delete account.
use frog_core::engine::{self, wiring};
use frog_core::sync::transport::{FileRequest, HttpResponse, HttpTransport, TransportError, TransportErrorKind};
use std::process::Command;

/// curl-backed transport (the ureq test transport has no TLS backend).
struct Curl;
fn run(args: Vec<String>) -> Result<HttpResponse, TransportError> {
    let o = Command::new("curl").args(["-sS", "-w", "\n%{http_code}"]).args(args).output().map_err(|e| TransportError { kind: TransportErrorKind::Other, message: e.to_string() })?;
    if !o.status.success() {
        return Err(TransportError { kind: TransportErrorKind::Offline, message: String::from_utf8_lossy(&o.stderr).into() });
    }
    let t = String::from_utf8_lossy(&o.stdout).into_owned();
    let (body, code) = t.rsplit_once('\n').unwrap();
    Ok(HttpResponse { status: code.trim().parse().unwrap(), body: body.into() })
}
impl HttpTransport for Curl {
    fn post(&self, url: &str, bearer: &str, body: &str, _t: u64) -> Result<HttpResponse, TransportError> {
        let mut a = vec!["-X".into(), "POST".into(), "-H".into(), "Content-Type: application/json".into()];
        if !bearer.is_empty() {
            a.extend(["-H".into(), format!("Authorization: Bearer {bearer}")]);
        }
        a.extend(["--data-binary".into(), body.into(), url.into()]);
        run(a)
    }
    fn send_file(&self, r: &FileRequest) -> Result<HttpResponse, TransportError> {
        let mut a = vec!["-X".into(), r.method.clone()];
        if !r.content_type.is_empty() {
            a.extend(["-H".into(), format!("Content-Type: {}", r.content_type)]);
        }
        if !r.bearer.is_empty() {
            a.extend(["-H".into(), format!("Authorization: Bearer {}", r.bearer)]);
        }
        if let Some(f) = &r.upload_file {
            a.extend(["--data-binary".into(), format!("@{f}")]);
        }
        if let Some(p) = &r.save_to {
            a.extend(["-o".into(), p.clone()]);
        }
        a.push(r.url.clone());
        run(a)
    }
}
use serde_json::{json, Value};
use std::sync::Arc;

fn call(m: &str, a: Value) -> Value {
    serde_json::from_str(&engine::call(m, &a.to_string())).unwrap()
}
fn acall(m: &str, a: Value) -> Value {
    serde_json::from_str(&engine::call_async(m, &a.to_string())).unwrap()
}

#[test]
#[ignore]
fn dev_upload_fetch_delete() {
    let jwt = std::env::var("FROG_DEV_JWT").expect("FROG_DEV_JWT");
    let sub = std::env::var("FROG_DEV_SUB").expect("FROG_DEV_SUB");
    let url = std::env::var("FROG_DEV_URL").unwrap_or("https://bright-corgi-983.convex.cloud".into());
    let dir = std::env::temp_dir().join(format!("frog-media-dev-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    *wiring().transport.lock().unwrap() = Some(Arc::new(Curl));
    *wiring().server_url.lock().unwrap() = Some(url);
    let b: Value = serde_json::from_str(&engine::boot(&json!({"dbDir": dir, "timeZone": "UTC", "firstWeekday": 0}).to_string())).unwrap();
    assert_eq!(b["ok"], true, "{b}");
    call("auth.signIn", json!({"sub": sub}));
    let st = engine::sync_run(&jwt);
    eprintln!("first sync: {st}");

    let f = dir.join("pic.png");
    // 1x1 png
    std::fs::write(&f, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 0x1f, 0x15, 0xc4, 0x89, 0, 0, 0, 0x0d, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0xf8, 0xcf, 0xc0, 0xf0, 0x1f, 0, 5, 0, 1, 0xff, 0x89, 0x99, 0x3d, 0x1d, 0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]).unwrap();
    let m = call("measure.upsert", json!({"measuredOn": "2026-12-01", "patch": {"bodyweightKg": 80}}));
    let mid = m["value"]["id"].as_str().unwrap().to_string();
    let r = acall("media.put", json!({"target": "progress", "id": mid, "fileUri": format!("file://{}", f.display())}));
    eprintln!("media.put: {r}");
    assert_eq!(r["value"]["queued"], false, "{r}");
    let sid = r["value"]["path"].as_str().unwrap().to_string();
    assert!(!sid.starts_with("local:"));
    let st = engine::sync_run(&jwt);
    eprintln!("push sync: {st}");
    assert_eq!(serde_json::from_str::<Value>(&st).unwrap()["value"]["pending"].as_i64().unwrap_or(0), 0, "outbox drained");

    // drop the local cache, fetch from the server
    std::fs::remove_dir_all(dir.join("files")).unwrap();
    assert!(call("media.url", json!({"path": sid}))["value"].is_null());
    let fe = acall("media.fetch", json!({"path": sid}));
    assert_eq!(fe["value"]["cached"], true, "{fe}");
    let got = call("media.url", json!({"path": sid}));
    let p = got["value"].as_str().unwrap().trim_start_matches("file://").to_string();
    assert_eq!(std::fs::read(&p).unwrap(), std::fs::read(&f).unwrap(), "bytes round-trip");

    // session photo
    let s = call("session.start", json!({}));
    let ssid = s["value"]["id"].as_str().unwrap().to_string();
    let sp = acall("media.putSessionPhoto", json!({"sessionId": ssid, "fileUri": format!("file://{}", f.display()), "position": 0}));
    assert_eq!(sp["ok"], true, "{sp}");
    assert!(!sp["value"]["path"].as_str().unwrap().starts_with("local:"), "{sp}");
    let _ = engine::sync_run(&jwt);

    if std::env::var("FROG_DEV_DELETE").is_ok() {
        let d = acall("account.delete", json!({}));
        eprintln!("account.delete: {d}");
        assert_eq!(d["value"]["deleted"], true, "{d}");
    }
}
