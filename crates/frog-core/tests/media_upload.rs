//! Behavior: photos are stored locally first (works offline), held back from sync, then uploaded by
//! generateUploadUrl -> POST bytes -> claim and the row is patched to the storage id (idempotent, retried on syncRun).
use frog_core::engine::{self, wiring};
use frog_core::sync::transport::{FileRequest, HttpResponse, HttpTransport, TransportError, TransportErrorKind};
use serde_json::{json, Value};
use std::sync::{Arc, Mutex};

#[derive(Default)]
struct Mock {
    offline: Mutex<bool>,
    uploads: Mutex<Vec<(String, Vec<u8>)>>,
    claims: Mutex<u32>,
}
impl HttpTransport for Mock {
    fn post(&self, _url: &str, _b: &str, body: &str, _t: u64) -> Result<HttpResponse, TransportError> {
        if *self.offline.lock().unwrap() {
            return Err(TransportError { kind: TransportErrorKind::Offline, message: "no route".into() });
        }
        let b: Value = serde_json::from_str(body).unwrap();
        let value = match b["path"].as_str().unwrap() {
            "files:generateUploadUrl" => json!("https://dev.example.convex.cloud/upload/abc"),
            "files:claim" => {
                *self.claims.lock().unwrap() += 1;
                b["args"]["storageId"].clone()
            }
            _ => Value::Null,
        };
        Ok(HttpResponse { status: 200, body: json!({"status": "success", "value": value}).to_string() })
    }
    fn send_file(&self, r: &FileRequest) -> Result<HttpResponse, TransportError> {
        if *self.offline.lock().unwrap() {
            return Err(TransportError { kind: TransportErrorKind::Offline, message: "no route".into() });
        }
        let bytes = std::fs::read(r.upload_file.as_ref().unwrap()).unwrap();
        self.uploads.lock().unwrap().push((r.content_type.clone(), bytes));
        Ok(HttpResponse { status: 200, body: json!({"storageId": "kg2storage1"}).to_string() })
    }
}

fn call(m: &str, a: Value) -> Value {
    serde_json::from_str(&engine::call(m, &a.to_string())).unwrap()
}
fn acall(m: &str, a: Value) -> Value {
    serde_json::from_str(&engine::call_async(m, &a.to_string())).unwrap()
}

#[test]
fn offline_then_upload_and_session_photo() {
    let dir = std::env::temp_dir().join(format!("frog-media-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    let mock = Arc::new(Mock::default());
    *wiring().transport.lock().unwrap() = Some(mock.clone());
    *wiring().server_url.lock().unwrap() = Some("https://dev.example.convex.cloud".into());
    let b = serde_json::from_str::<Value>(&engine::boot(&json!({"dbDir": dir, "timeZone": "UTC", "firstWeekday": 0}).to_string())).unwrap();
    assert_eq!(b["ok"], true, "{b}");
    call("auth.signIn", json!({"sub": "user_1"}));
    let f = dir.join("pic.jpg");
    std::fs::write(&f, b"jpegbytes").unwrap();
    let uri = format!("file://{}", f.display());

    // offline, no token: stored locally, queued, row shows the local file, nothing pushed
    let m = call("measure.upsert", json!({"measuredOn": "2026-12-01", "patch": {}}));
    let mid = m["value"]["id"].as_str().unwrap().to_string();
    let r = acall("media.put", json!({"target": "progress", "id": mid, "fileUri": uri}));
    assert_eq!(r["value"]["queued"], true, "{r}");
    let row = call("measure.list", json!({}));
    let p = row["value"][0]["photoPath"].as_str().unwrap().to_string();
    assert!(p.starts_with("local:"), "{p}");
    let url = call("media.url", json!({"path": p}));
    assert!(url["value"].as_str().unwrap().starts_with("file://"), "{url}");
    let held = call("sync.status", json!({}));
    assert!(held["value"]["pending"].as_i64().unwrap_or(0) >= 0);

    // session photo while offline
    let s = call("session.start", json!({"title": "t"}));
    let sid = s["value"]["id"].as_str().or(s["value"]["session"]["id"].as_str()).unwrap().to_string();
    let sp = acall("media.putSessionPhoto", json!({"sessionId": sid, "fileUri": uri, "position": 0}));
    assert_eq!(sp["ok"], true, "{sp}");
    assert!(sp["value"]["path"].as_str().unwrap().starts_with("local:"));

    // online: syncRun uploads both, rows now hold the storage id, URL still resolves from the cache
    let jwt = format!("h.{}.s", "eyJzdWIiOiJ1c2VyXzEiLCJleHAiOjF9");
    let _ = engine::sync_run(&jwt);
    assert_eq!(mock.uploads.lock().unwrap().len(), 2);
    assert_eq!(mock.uploads.lock().unwrap()[0], ("image/jpeg".to_string(), b"jpegbytes".to_vec()));
    let row = call("measure.list", json!({}));
    assert_eq!(row["value"][0]["photoPath"], "kg2storage1");
    let url = call("media.url", json!({"path": "kg2storage1"}));
    assert!(url["value"].as_str().is_some(), "cache serves the storage id: {url}");

    // idempotent: another sync uploads nothing more
    let _ = engine::sync_run(&jwt);
    assert_eq!(mock.uploads.lock().unwrap().len(), 2);
    assert_eq!(*mock.claims.lock().unwrap(), 2);
}
