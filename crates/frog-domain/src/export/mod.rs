//! Port of export/csv.ts plus the bundle assembly + JSON of `Repo.exportAll()` / settings.tsx.
//! Rows are `serde_json::Value` (insertion order preserved) so unknown columns round-trip exactly like the web export.
//! Divergences: an invalid `startedAt` (TS `toISOString` throws RangeError) yields "" here; numbers use Rust's shortest
//! round-trip formatting (same as JS except exponent forms beyond 1e21, which never occur in set data).
use crate::jsmath;
use crate::locale::locale_cmp;
use serde_json::{Map, Value};
use std::collections::HashMap;

pub const EXPORT_SCHEMA_VERSION: i64 = 3;

/// JS `String(v)` for JSON values.
fn js_string(v: &Value) -> String {
    match v {
        Value::Null => "null".into(),
        Value::Bool(b) => b.to_string(),
        Value::Number(n) => jsmath::num_to_string(n.as_f64().unwrap_or(f64::NAN)),
        Value::String(s) => s.clone(),
        Value::Array(a) => a.iter().map(|x| if x.is_null() { String::new() } else { js_string(x) }).collect::<Vec<_>>().join(","),
        Value::Object(_) => "[object Object]".into(),
    }
}

/// CSV cell: null/undefined -> "", quote when it contains `"`, `,` or `\n`.
fn esc(v: Option<&Value>) -> String {
    let Some(v) = v.filter(|v| !v.is_null()) else { return String::new() };
    let s = js_string(v);
    if s.contains(['"', ',', '\n']) { format!("\"{}\"", s.replace('"', "\"\"")) } else { s }
}
fn esc_str(s: &str) -> String {
    esc(Some(&Value::String(s.to_string())))
}
/// `x ?? ""` then escape.
fn cell(row: &Value, key: &str) -> String {
    esc(row.get(key))
}
fn id_of(row: &Value) -> Option<&str> {
    row.get("id").and_then(|v| v.as_str())
}
fn arr<'a>(bundle: &'a Value, key: &str) -> &'a [Value] {
    bundle.get(key).and_then(|v| v.as_array()).map_or(&[], |v| v.as_slice())
}
fn is_live(row: &Value) -> bool {
    row.get("deletedAt").map_or(true, |d| d.is_null())
}

/// `new Date(ms).toISOString()`.
pub fn iso_string(ms: i64) -> Option<String> {
    if ms.abs() > 8_640_000_000_000_000 {
        return None;
    }
    let days = ms.div_euclid(86_400_000);
    let rem = ms.rem_euclid(86_400_000);
    let (y, m, d) = crate::domain::streak::civil(days);
    let year = if (0..=9999).contains(&y) { format!("{y:04}") } else { format!("{}{:06}", if y < 0 { '-' } else { '+' }, y.abs()) };
    Some(format!("{year}-{m:02}-{d:02}T{:02}:{:02}:{:02}.{:03}Z", rem / 3_600_000, rem / 60_000 % 60, rem / 1000 % 60, rem % 1000))
}

/// Flat sets.csv: one row per logged set + one column per session-scope metric.
pub fn sets_csv(bundle: &Value) -> String {
    let ex: HashMap<&str, &Value> = arr(bundle, "exercises").iter().filter_map(|e| Some((id_of(e)?, e))).collect();
    let ses: HashMap<&str, &Value> = arr(bundle, "sessions").iter().filter_map(|e| Some((id_of(e)?, e))).collect();
    let se: HashMap<&str, &Value> = arr(bundle, "sessionExercises").iter().filter_map(|e| Some((id_of(e)?, e))).collect();
    let metrics: Vec<&Value> = arr(bundle, "metrics").iter().filter(|m| m.get("scope").and_then(|s| s.as_str()) == Some("session")).collect();

    let mut header: Vec<String> = ["session_started_at", "session_title", "exercise", "set_no", "side", "set_type", "weight_kg", "reps", "duration_sec", "distance_m", "rir", "rir_min", "rir_max", "rpe", "rest_sec", "note"].iter().map(|s| esc_str(s)).collect();
    header.extend(metrics.iter().map(|m| esc(m.get("name"))));
    let mut lines = vec![header.join(",")];
    for sl in arr(bundle, "setLogs").iter().filter(|s| is_live(s)) {
        let se_row = sl.get("sessionExerciseId").and_then(|v| v.as_str()).and_then(|k| se.get(k)).copied();
        let session = se_row.and_then(|r| r.get("sessionId")).and_then(|v| v.as_str()).and_then(|k| ses.get(k)).copied();
        let exercise = se_row.and_then(|r| r.get("exerciseId")).and_then(|v| v.as_str()).and_then(|k| ex.get(k)).copied();
        let started = session.and_then(|s| s.get("startedAt")).and_then(|v| v.as_f64()).and_then(|ms| iso_string(ms as i64)).unwrap_or_default();
        let mut row = vec![
            esc_str(&started),
            session.map_or(String::new(), |s| cell(s, "title")),
            exercise.map_or(String::new(), |e| cell(e, "name")),
        ];
        for k in ["setNo", "side", "setType", "weightKg", "reps", "durationSec", "distanceM", "rir", "rirMin", "rirMax", "rpe", "restSec", "note"] {
            row.push(cell(sl, k));
        }
        let conditions = session.and_then(|s| s.get("conditionValues")).filter(|c| c.is_object());
        for m in &metrics {
            let v = m.get("id").and_then(|i| i.as_str()).and_then(|i| conditions.and_then(|c| c.get(i)));
            row.push(esc(v));
        }
        lines.push(row.join(","));
    }
    lines.join("\n")
}

/// measurements.csv: one row per day's entry (canonical kg/cm units).
pub fn measurements_csv(measurements: &[Value]) -> String {
    const COLS: [(&str, &str); 17] = [
        ("measured_on", "measuredOn"), ("bodyweight_kg", "bodyweightKg"), ("bodyfat_pct", "bodyfatPct"), ("neck_cm", "neckCm"), ("shoulders_cm", "shouldersCm"), ("chest_cm", "chestCm"), ("waist_cm", "waistCm"), ("abdomen_cm", "abdomenCm"), ("hips_cm", "hipsCm"),
        ("bicep_l_cm", "bicepLCm"), ("bicep_r_cm", "bicepRCm"), ("forearm_l_cm", "forearmLCm"), ("forearm_r_cm", "forearmRCm"), ("thigh_l_cm", "thighLCm"), ("thigh_r_cm", "thighRCm"), ("calf_l_cm", "calfLCm"), ("calf_r_cm", "calfRCm"),
    ];
    let mut rows: Vec<&Value> = measurements.iter().filter(|m| is_live(m)).collect();
    rows.sort_by(|a, b| locale_cmp(a.get("measuredOn").and_then(|v| v.as_str()).unwrap_or(""), b.get("measuredOn").and_then(|v| v.as_str()).unwrap_or("")));
    let mut lines = vec![COLS.iter().map(|(h, _)| esc_str(h)).collect::<Vec<_>>().join(",")];
    for m in rows {
        lines.push(COLS.iter().map(|(_, k)| cell(m, k)).collect::<Vec<_>>().join(","));
    }
    lines.join("\n")
}

/// `byCreated`: createdAt, then id by localeCompare (stable).
pub fn sort_by_created(rows: &mut [Value]) {
    rows.sort_by(|a, b| {
        let (x, y) = (a.get("createdAt").and_then(|v| v.as_f64()).unwrap_or(f64::NAN), b.get("createdAt").and_then(|v| v.as_f64()).unwrap_or(f64::NAN));
        // NaN compares as 0 in the TS subtraction, then falls to the id tiebreak.
        let d = x - y;
        if d > 0.0 { std::cmp::Ordering::Greater } else if d < 0.0 { std::cmp::Ordering::Less } else { locale_cmp(id_of(a).unwrap_or(""), id_of(b).unwrap_or("")) }
    });
}

/// `Repo.exportAll()` result: `{schemaVersion, exportedAt, <11 tables>}` with each table sorted by `byCreated`.
/// `tables` keys: exercises, machines, metrics, sessions, sessionExercises, setLogs, measurements, routineFolders, routines, routineExercises, routineSets
/// (exercises/metrics = own rows then global rows, concatenated by the caller before this sort).
pub fn build_export_bundle(tables: &Map<String, Value>, exported_at: i64) -> Value {
    let mut out = Map::new();
    out.insert("schemaVersion".into(), Value::from(EXPORT_SCHEMA_VERSION));
    out.insert("exportedAt".into(), Value::from(exported_at));
    for k in ["exercises", "machines", "metrics", "sessions", "sessionExercises", "setLogs", "measurements", "routineFolders", "routines", "routineExercises", "routineSets"] {
        let mut rows: Vec<Value> = tables.get(k).and_then(|v| v.as_array()).cloned().unwrap_or_default();
        sort_by_created(&mut rows);
        out.insert(k.into(), Value::Array(rows));
    }
    Value::Object(out)
}

/// `JSON.stringify(bundle, null, 2)`.
pub fn export_json(bundle: &Value) -> String {
    serde_json::to_string_pretty(bundle).unwrap_or_default()
}

/// Download file names: `<app>-export-<stamp>.json`, `<app>-sets-<stamp>.csv`, `<app>-measurements-<stamp>.csv`; stamp = UTC `YYYY-MM-DD`.
pub fn export_file_name(app: &str, kind: &str, now_ms: i64) -> String {
    let stamp = iso_string(now_ms).map(|s| s[..10].to_string()).unwrap_or_default();
    let (what, ext) = match kind {
        "json" => ("export", "json"),
        "csv" => ("sets", "csv"),
        _ => ("measurements", "csv"),
    };
    format!("{}-{what}-{stamp}.{ext}", app.to_lowercase())
}
