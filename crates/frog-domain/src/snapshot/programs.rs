//! Port of `routines:activeProgram` / `createProgram` single-active rule (convex/routines.ts).
use serde_json::Value;

fn live(r: &Value) -> bool {
    r.get("deletedAt").map_or(true, |d| d.is_null())
}
fn truthy(v: Option<&Value>) -> bool {
    match v {
        None | Some(Value::Null) => false,
        Some(Value::Bool(b)) => *b,
        Some(Value::Number(n)) => n.as_f64().map_or(false, |x| x != 0.0 && !x.is_nan()),
        Some(Value::String(s)) => !s.is_empty(),
        Some(_) => true,
    }
}

/// `programs:active`: first live row with `active` in `rows` (callers pass owner rows newest first, like `.order("desc")`).
pub fn active_program(rows: &[Value]) -> Option<&Value> {
    rows.iter().filter(|r| live(r)).find(|r| truthy(r.get("active")))
}

/// Ids of programs that `createProgram` must set `active = false` (every program of the owner currently active; deletion state is not checked, like `updateRows`).
pub fn programs_to_deactivate(rows: &[Value]) -> Vec<String> {
    rows.iter().filter(|r| r.get("active").and_then(|a| a.as_bool()) == Some(true)).filter_map(|r| r.get("id").and_then(|i| i.as_str()).map(String::from)).collect()
}
