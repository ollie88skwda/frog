//! Behavior: every ASYNC_METHODS entry answers through callAsync over the HTTP transport + the JWT from syncRun
//! (token.create/revoke, exercise.publish, account.delete, media.put); offline maps to OFFLINE_ONLY.
use frog_core::engine::{self, wiring};
use frog_core::sync::transport::{HttpResponse, HttpTransport, TransportError, TransportErrorKind};
use serde_json::{json, Value};
use std::sync::{Arc, Mutex};

#[derive(Default)]
struct Mock {
    calls: Mutex<Vec<(String, String, Value)>>,
    offline: Mutex<bool>,
}
impl HttpTransport for Mock {
    fn post(&self, url: &str, bearer: &str, body: &str, _t: u64) -> Result<HttpResponse, TransportError> {
        if *self.offline.lock().unwrap() {
            return Err(TransportError { kind: TransportErrorKind::Offline, message: "no route".into() });
        }
        let b: Value = serde_json::from_str(body).unwrap();
        self.calls.lock().unwrap().push((url.into(), bearer.into(), b.clone()));
        let path = b["path"].as_str().unwrap();
        let value = match path {
            "user:createToken" => json!({"id": b["args"]["id"], "createdAt": 1, "lastUsedAt": null, "revokedAt": null, "name": b["args"]["name"]}),
            "exercises:publish" => json!("pub-1"),
            "exercises:get" => json!({"id": "pub-1", "name": "Shared Curl"}),
            "account:deleteMyAccount" => json!({"deleted": true}),
            _ => Value::Null,
        };
        Ok(HttpResponse { status: 200, body: json!({"status": "success", "value": value}).to_string() })
    }
}

fn call(m: &str, a: Value) -> Value {
    serde_json::from_str(&engine::call_async(m, &a.to_string())).unwrap()
}

#[test]
fn async_methods_over_transport() {
    let dir = std::env::temp_dir().join(format!("frog-wp16-async-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    let mock = Arc::new(Mock::default());
    *wiring().transport.lock().unwrap() = Some(mock.clone());
    *wiring().server_url.lock().unwrap() = Some("https://dev.example.convex.cloud".into());
    let b: Value = serde_json::from_str(&engine::boot(&json!({"dbDir": dir, "timeZone": "UTC", "firstWeekday": 0}).to_string())).unwrap();
    assert_eq!(b["ok"], true, "{b}");
    engine::call("auth.signIn", &json!({"sub": "user_1"}).to_string());

    // no JWT yet -> AUTH_REQUIRED, nothing sent
    let r = call("token.create", json!({"name": "ci"}));
    assert_eq!(r["error"]["code"], "AUTH_REQUIRED");
    assert!(mock.calls.lock().unwrap().is_empty());

    // syncRun hands over the JWT (sub user_1); the sync itself may fail, the token stays for online calls
    let jwt = format!("h.{}.s", "eyJzdWIiOiJ1c2VyXzEiLCJleHAiOjF9");
    let _ = engine::sync_run(&jwt);
    mock.calls.lock().unwrap().clear();

    let r = call("token.create", json!({"name": "ci"}));
    assert_eq!(r["ok"], true, "{r}");
    let token = r["value"]["token"].as_str().unwrap();
    assert!(token.starts_with("frog_") && token.len() == 5 + 43);
    let c = mock.calls.lock().unwrap().last().cloned().unwrap();
    assert_eq!(c.0, "https://dev.example.convex.cloud/api/mutation");
    assert_eq!(c.1, jwt);
    assert_eq!(c.2["args"]["tokenHash"].as_str().unwrap().len(), 64);
    assert_ne!(c.2["args"]["tokenHash"], token, "only the hash leaves the device");
    let listed: Value = serde_json::from_str(&engine::call("token.list", "{}")).unwrap();
    assert_eq!(listed["value"].as_array().unwrap().len(), 1);
    let id = r["value"]["row"]["id"].as_str().unwrap();
    assert_eq!(call("token.revoke", json!({"id": id}))["ok"], true);
    let listed: Value = serde_json::from_str(&engine::call("token.list", "{}")).unwrap();
    assert!(listed["value"][0]["revokedAt"].is_number());

    // exercise.publish of an own private exercise
    let ex: Value = serde_json::from_str(&engine::call("exercise.create", &json!({"input": {"name": "Shared Curl"}}).to_string())).unwrap();
    let p = call("exercise.publish", json!({"id": ex["value"]["id"]}));
    assert_eq!(p["value"]["id"], "pub-1", "{p}");

    // media.put keeps the file locally and reports queued
    let f = dir.join("pic.jpg");
    std::fs::write(&f, b"x").unwrap();
    let m = call("media.put", json!({"target": "progress", "id": "m1", "fileUri": format!("file://{}", f.display())}));
    assert_eq!(m["value"]["queued"], true, "{m}");
    assert!(dir.join("files").read_dir().unwrap().count() == 1);
    // session photo upload is not wired (binary transport): clear, actionable error
    assert_eq!(call("media.putSessionPhoto", json!({"sessionId": "s", "fileUri": "file:///x", "position": 0}))["error"]["kind"], "invalid");

    // offline -> OFFLINE_ONLY (retry safe)
    *mock.offline.lock().unwrap() = true;
    let o = call("token.revoke", json!({"id": id}));
    assert_eq!(o["error"]["code"], "OFFLINE_ONLY");
    assert_eq!(o["error"]["retrySafe"], true);
    *mock.offline.lock().unwrap() = false;

    // account.delete wipes local data after the server confirms
    let d = call("account.delete", json!({}));
    assert_eq!(d["value"]["deleted"], true, "{d}");
    let boot: Value = serde_json::from_str(&engine::boot("{}")).unwrap();
    assert!(boot["value"]["userId"].is_null(), "wiped: {boot}");
}
