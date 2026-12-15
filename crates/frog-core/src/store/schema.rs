//! Migrations (PRAGMA user_version) and column metadata read back from the schema itself.
//! Declared types in migrations: TEXT, REAL, BOOLEAN, TEXT_JSON (JSON stored as text).
use super::error::{EngineError, R};
use rusqlite::Connection;
use std::collections::HashMap;

pub struct Migration {
    pub version: i64,
    pub sql: &'static str,
}

pub const MIGRATIONS: &[Migration] = &[Migration { version: 1, sql: include_str!("../../migrations/0001_init.sql") }];
pub const SCHEMA_VERSION: i64 = 1;

/// Runs every migration above `user_version`, each in its own transaction (data and outbox are kept).
pub fn migrate(conn: &mut Connection, migrations: &[Migration]) -> R<i64> {
    let mut cur: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0))?;
    let from = cur;
    for m in migrations.iter().filter(|m| m.version > from) {
        let tx = conn.transaction()?;
        let res = tx.execute_batch(m.sql).and_then(|_| tx.execute_batch(&format!("PRAGMA user_version = {}", m.version)));
        if let Err(e) = res {
            let mut x = EngineError::new("MIGRATION_FAILED", format!("migration to v{} failed", m.version));
            x.cause = Some(e.to_string());
            return Err(x);
        }
        tx.commit()?;
        cur = m.version;
    }
    Ok(cur)
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Kind {
    Text,
    Real,
    Bool,
    Json,
}

#[derive(Clone, Debug)]
pub struct Col {
    pub name: String,
    pub kind: Kind,
    pub required: bool,
}

#[derive(Clone, Debug)]
pub struct TableMeta {
    pub name: String,
    /// Server columns (everything except `_dirty`), in select order.
    pub cols: Vec<Col>,
    pub select: String,
}

impl TableMeta {
    pub fn col(&self, name: &str) -> Option<&Col> {
        self.cols.iter().find(|c| c.name == name)
    }
    pub fn has(&self, name: &str) -> bool {
        self.col(name).is_some()
    }
}

#[derive(Clone, Debug, Default)]
pub struct Schema {
    pub tables: HashMap<String, TableMeta>,
    pub order: Vec<String>,
}

impl Schema {
    pub fn load(conn: &Connection) -> R<Schema> {
        let names: Vec<String> = conn
            .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY rowid")?
            .query_map([], |r| r.get(0))?
            .collect::<Result<_, _>>()?;
        let mut s = Schema::default();
        for n in names {
            if matches!(n.as_str(), "sync_meta" | "outbox") {
                continue;
            }
            let mut cols = vec![];
            let mut st = conn.prepare(&format!("PRAGMA table_info(\"{n}\")"))?;
            let rows = st.query_map([], |r| Ok((r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get::<_, i64>(3)?)))?;
            for r in rows {
                let (cn, ty, nn) = r?;
                if cn == "_dirty" {
                    continue;
                }
                let kind = match ty.as_str() {
                    "REAL" => Kind::Real,
                    "BOOLEAN" => Kind::Bool,
                    "TEXT_JSON" => Kind::Json,
                    _ => Kind::Text,
                };
                cols.push(Col { name: cn, kind, required: nn != 0 });
            }
            if cols.is_empty() {
                continue;
            }
            let select = cols.iter().map(|c| format!("\"{}\"", c.name)).collect::<Vec<_>>().join(",");
            s.order.push(n.clone());
            s.tables.insert(n.clone(), TableMeta { name: n, cols, select });
        }
        Ok(s)
    }
    pub fn table(&self, t: &str) -> R<&TableMeta> {
        self.tables.get(t).ok_or_else(|| EngineError::invalid(format!("unknown table {t}")))
    }
}

/// Tables that sync both ways (machine_catalog is read-only seed data; api_tokens/push_subscriptions/files are not mirrored).
pub const SYNCED: &[&str] = &[
    "machines", "exercises", "metrics", "tracked_conditions", "exercise_favorites", "routine_folders", "routines", "routine_exercises",
    "routine_sets", "programs", "sessions", "session_exercises", "set_logs", "measurements", "exercise_prefs", "user_prefs",
    "coach_events", "session_media",
];

/// Foreign keys checked locally on insert/patch: (column, parent table, mode). `readable` parents may be global rows.
pub fn fks(table: &str) -> &'static [(&'static str, &'static str, bool)] {
    match table {
        "exercises" => &[("machineId", "machines", false)],
        "tracked_conditions" => &[("metricId", "metrics", true)],
        "exercise_favorites" | "exercise_prefs" => &[("exerciseId", "exercises", true)],
        "routines" => &[("folderId", "routine_folders", false)],
        "routine_exercises" => &[("routineId", "routines", false), ("exerciseId", "exercises", true)],
        "routine_sets" => &[("routineExerciseId", "routine_exercises", false)],
        "programs" => &[("folderId", "routine_folders", false)],
        "sessions" => &[("routineId", "routines", false)],
        "session_exercises" => &[("sessionId", "sessions", false), ("exerciseId", "exercises", true), ("routineExerciseId", "routine_exercises", false)],
        "set_logs" => &[("sessionExerciseId", "session_exercises", false)],
        "session_media" => &[("sessionId", "sessions", false)],
        "coach_events" => &[("sessionId", "sessions", false)],
        _ => &[],
    }
}

/// Non-null column defaults (convex/tables.ts DEFAULTS).
pub fn defaults(table: &str) -> Vec<(&'static str, serde_json::Value)> {
    use serde_json::json;
    match table {
        "exercises" => vec![("isCustom", json!(true)), ("exerciseType", json!("weight_reps"))],
        "tracked_conditions" => vec![("tracked", json!(true))],
        "exercise_favorites" => vec![("favorite", json!(true))],
        "routine_folders" | "routines" => vec![("position", json!(0))],
        "routine_sets" => vec![("setType", json!("normal"))],
        "programs" => vec![("active", json!(true))],
        "sessions" => vec![("pausedMs", json!(0))],
        "set_logs" => vec![("setType", json!("normal")), ("completed", json!(false))],
        "exercise_prefs" => vec![("generatorExcluded", json!(false))],
        "user_prefs" => vec![("includeWarmupsInStats", json!(false)), ("previousValuesScope", json!("any")), ("bodyDiagram", json!("neutral"))],
        "session_media" => vec![("position", json!(0)), ("mediaType", json!("photo"))],
        _ => vec![],
    }
}

pub const IMMUTABLE: &[&str] = &["id", "ownerId", "createdBy", "createdAt"];
