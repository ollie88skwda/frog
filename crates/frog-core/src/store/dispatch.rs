//! `Store::call(method, args)`: the Rust side of the JSON dispatch (API.md §1). This module routes the **write**
//! methods and the auth/meta/dead-op methods implemented by the store; WP4 registers read view-model handlers with
//! `Store::register` (same table), WP3 registers sync methods. Unknown names -> UNKNOWN_METHOD.
use super::db::{Handler, Store};
use super::error::{EngineError, R};
use super::rowconv::Row;
use serde_json::{json, Value};
use std::sync::Arc;

pub fn s<'a>(a: &'a Value, k: &str) -> R<&'a str> {
    a.get(k).and_then(Value::as_str).filter(|x| !x.is_empty()).ok_or_else(|| EngineError::invalid(format!("{k} (string) is required")).with_detail(json!({"arg": k})))
}
pub fn so<'a>(a: &'a Value, k: &str) -> Option<&'a str> {
    a.get(k).and_then(Value::as_str)
}
pub fn num_o(a: &Value, k: &str) -> Option<f64> {
    a.get(k).and_then(Value::as_f64)
}
pub fn obj<'a>(a: &'a Value, k: &str) -> R<&'a Row> {
    a.get(k).and_then(Value::as_object).ok_or_else(|| EngineError::invalid(format!("{k} (object) is required")).with_detail(json!({"arg": k})))
}
pub fn bool_(a: &Value, k: &str) -> R<bool> {
    a.get(k).and_then(Value::as_bool).ok_or_else(|| EngineError::invalid(format!("{k} (boolean) is required")))
}
pub fn ids(a: &Value, k: &str) -> R<Vec<String>> {
    a.get(k).and_then(Value::as_array).map(|v| v.iter().filter_map(|x| x.as_str().map(String::from)).collect()).ok_or_else(|| EngineError::invalid(format!("{k} (string[]) is required")))
}

macro_rules! w {
    ($reg:expr, $name:expr, $f:expr) => {{
        let h: Handler = Arc::new($f);
        $reg.register($name, h);
    }};
}

pub fn register_all(st: &Store) {
    super::ops_session::register(st);
    super::ops_library::register(st);
    super::ops_routine::register(st);
    super::ops_misc::register(st);
    w!(st, "meta.version", |st, _| Ok(json!({"engine": env!("CARGO_PKG_VERSION"), "schema": super::schema::SCHEMA_VERSION, "seed": super::seed::seed_version(), "boot": st.boot_info()?})));
    w!(st, "auth.check", |st, a| st.auth_check(s(a, "sub")?));
    w!(st, "auth.signIn", |st, a| st.auth_sign_in(s(a, "sub")?));
    w!(st, "auth.signOut", |st, a| st.auth_sign_out(a.get("force").and_then(Value::as_bool).unwrap_or(false)));
    w!(st, "sync.deadOps", |st, _| st.dead_ops());
    w!(st, "sync.retryDead", |st, a| st.retry_dead(so(a, "opId")));
    w!(st, "sync.discardDead", |st, a| st.discard_dead(so(a, "opId")));
}

impl Store {
    /// Synchronous engine call. Errors carry `op` = method.
    pub fn call(&self, method: &str, args: &Value) -> R<Value> {
        let h = self.handlers.lock().expect("handlers").get(method).cloned();
        match h {
            Some(h) => h(self, args).map_err(|e| e.with_op(method)),
            None => Err(EngineError::new("UNKNOWN_METHOD", format!("no handler for {method}")).with_op(method)),
        }
    }

    /// Entry for widget/intent writes: same code path, change events tagged `widget`.
    pub fn call_widget(&self, method: &str, args: &Value) -> R<Value> {
        super::db::SOURCE.with(|c| c.set(Some("widget")));
        let r = self.call(method, args);
        super::db::SOURCE.with(|c| c.set(None));
        r
    }

    /// JSON envelope `{ok,value}|{ok:false,error}` exactly as types.ts `Envelope`.
    pub fn call_json(&self, method: &str, args_json: &str) -> String {
        let r = serde_json::from_str::<Value>(if args_json.is_empty() { "{}" } else { args_json }).map_err(EngineError::from).and_then(|a| self.call(method, &a));
        match r {
            Ok(v) => json!({"ok": true, "value": v}).to_string(),
            Err(e) => json!({"ok": false, "error": e.with_op(method)}).to_string(),
        }
    }

    pub fn dead_ops(&self) -> R<Value> {
        self.with_reader(|c| {
            let ops = super::outbox::list(c, "dead", 1000)?;
            Ok(Value::Array(ops.into_iter().map(|o| json!({"opId": o.op_id, "table": o.table, "rowId": o.row_id, "kind": o.kind, "attempts": o.attempts, "lastError": "", "ts": o.ts})).collect()))
        })
    }
    pub fn retry_dead(&self, op: Option<&str>) -> R<Value> {
        let n = self.with_writer(|c| Ok(c.execute("UPDATE outbox SET status='pending', attempts=0 WHERE status='dead' AND (?1 IS NULL OR opId=?1)", [op])?))?;
        Ok(json!({"requeued": n}))
    }
    pub fn discard_dead(&self, op: Option<&str>) -> R<Value> {
        let n = self.with_writer(|c| Ok(c.execute("DELETE FROM outbox WHERE status='dead' AND (?1 IS NULL OR opId=?1)", [op])?))?;
        Ok(json!({"discarded": n}))
    }
}
