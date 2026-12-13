//! Offline-first local store (spike). One SQLite file in the App Group
//! container so the app and the widget extension share it. Every write lands
//! in its table and in `outbox` in one transaction; the sync engine drains the
//! outbox to Convex with the row's client uuid (server upserts on it).
use rusqlite::{params, Connection, OptionalExtension};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Debug, thiserror::Error, uniffi::Error)]
pub enum StoreError {
    #[error("sqlite: {msg}")]
    Sqlite { msg: String },
    #[error("invalid input: {msg}")]
    Invalid { msg: String },
}

impl From<rusqlite::Error> for StoreError {
    fn from(e: rusqlite::Error) -> Self {
        StoreError::Sqlite { msg: e.to_string() }
    }
}

fn now_ms() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)
}

/// Mirrors the Convex `set_logs` row (convex/schema.ts), the fields the logger writes.
#[derive(Debug, Clone, PartialEq, uniffi::Record)]
pub struct SetLog {
    pub id: String,
    pub session_exercise_id: String,
    pub set_no: u32,
    pub set_type: String,
    pub side: Option<String>,
    pub weight_kg: Option<f64>,
    pub reps: Option<f64>,
    pub rir: Option<f64>,
    pub completed: bool,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, PartialEq, uniffi::Record)]
pub struct OutboxItem {
    pub seq: i64,
    pub table_name: String,
    pub row_id: String,
    pub payload_json: String,
}

#[derive(Debug, Clone, PartialEq, uniffi::Record)]
pub struct LogResult {
    pub set: SetLog,
    /// Sets in this session exercise after the write (what the UI re-renders).
    pub sets: Vec<SetLog>,
    pub pending: u32,
    /// Microseconds spent inside Rust (transaction + read-back).
    pub rust_us: u64,
}

#[derive(uniffi::Object)]
pub struct FrogStore {
    conn: Mutex<Connection>,
}

const SCHEMA: &str = r#"
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
CREATE TABLE IF NOT EXISTS set_logs (
  id TEXT PRIMARY KEY,
  session_exercise_id TEXT NOT NULL,
  set_no INTEGER NOT NULL,
  set_type TEXT NOT NULL,
  side TEXT,
  weight_kg REAL, reps REAL, rir REAL,
  completed INTEGER NOT NULL,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER
);
CREATE INDEX IF NOT EXISTS set_logs_se ON set_logs(session_exercise_id, set_no);
CREATE TABLE IF NOT EXISTS outbox (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  table_name TEXT NOT NULL,
  row_id TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);
"#;

fn row_to_set(r: &rusqlite::Row) -> rusqlite::Result<SetLog> {
    Ok(SetLog {
        id: r.get(0)?,
        session_exercise_id: r.get(1)?,
        set_no: r.get(2)?,
        set_type: r.get(3)?,
        side: r.get(4)?,
        weight_kg: r.get(5)?,
        reps: r.get(6)?,
        rir: r.get(7)?,
        completed: r.get::<_, i64>(8)? != 0,
        created_at: r.get(9)?,
        updated_at: r.get(10)?,
    })
}

const SELECT: &str = "SELECT id, session_exercise_id, set_no, set_type, side, weight_kg, reps, rir, completed, created_at, updated_at FROM set_logs";

impl FrogStore {
    fn list_inner(conn: &Connection, se: &str) -> Result<Vec<SetLog>, StoreError> {
        let mut st = conn.prepare_cached(&format!(
            "{SELECT} WHERE session_exercise_id = ?1 AND deleted_at IS NULL ORDER BY set_no, side"
        ))?;
        let rows = st.query_map([se], row_to_set)?.collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }
}

#[uniffi::export]
impl FrogStore {
    /// Opens (or creates) the store at `path`; ":memory:" for tests.
    #[uniffi::constructor]
    pub fn open(path: String) -> Result<std::sync::Arc<Self>, StoreError> {
        let conn = Connection::open(&path)?;
        conn.execute_batch(SCHEMA)?;
        Ok(std::sync::Arc::new(Self { conn: Mutex::new(conn) }))
    }

    /// Optimistic, idempotent set log: upsert on the client uuid and enqueue the
    /// Convex write in the same transaction. Returns the session exercise's sets.
    pub fn log_set(&self, set: SetLog) -> Result<LogResult, StoreError> {
        let t0 = std::time::Instant::now();
        if set.id.len() != 36 {
            return Err(StoreError::Invalid { msg: format!("set id must be a uuid, got {:?}", set.id) });
        }
        let mut conn = self.conn.lock().expect("store mutex poisoned");
        let tx = conn.transaction()?;
        let now = now_ms();
        tx.execute(
            "INSERT INTO set_logs (id, session_exercise_id, set_no, set_type, side, weight_kg, reps, rir, completed, created_at, updated_at)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?10)
             ON CONFLICT(id) DO UPDATE SET weight_kg=excluded.weight_kg, reps=excluded.reps, rir=excluded.rir,
               completed=excluded.completed, side=excluded.side, set_no=excluded.set_no, updated_at=excluded.updated_at",
            params![set.id, set.session_exercise_id, set.set_no, set.set_type, set.side, set.weight_kg, set.reps, set.rir, set.completed as i64, now],
        )?;
        let payload = serde_json::json!({
            "id": set.id, "sessionExerciseId": set.session_exercise_id, "setNo": set.set_no,
            "setType": set.set_type, "side": set.side, "weightKg": set.weight_kg, "reps": set.reps,
            "rir": set.rir, "completed": set.completed,
        })
        .to_string();
        // Collapse repeated edits of one row into a single pending write.
        tx.execute("DELETE FROM outbox WHERE table_name='set_logs' AND row_id=?1 AND attempts=0", [&set.id])?;
        tx.execute("INSERT INTO outbox (table_name, row_id, payload_json) VALUES ('set_logs', ?1, ?2)", params![set.id, payload])?;
        tx.commit()?;
        let saved = conn
            .query_row(&format!("{SELECT} WHERE id = ?1"), [&set.id], row_to_set)
            .optional()?
            .ok_or_else(|| StoreError::Invalid { msg: "row vanished after write".into() })?;
        let sets = Self::list_inner(&conn, &set.session_exercise_id)?;
        let pending: u32 = conn.query_row("SELECT COUNT(*) FROM outbox", [], |r| r.get(0))?;
        Ok(LogResult { set: saved, sets, pending, rust_us: t0.elapsed().as_micros() as u64 })
    }

    pub fn list_sets(&self, session_exercise_id: String) -> Result<Vec<SetLog>, StoreError> {
        let conn = self.conn.lock().expect("store mutex poisoned");
        Self::list_inner(&conn, &session_exercise_id)
    }

    /// Oldest-first pending writes for the sync engine.
    pub fn pending(&self, limit: u32) -> Result<Vec<OutboxItem>, StoreError> {
        let conn = self.conn.lock().expect("store mutex poisoned");
        let mut st = conn.prepare_cached("SELECT seq, table_name, row_id, payload_json FROM outbox ORDER BY seq LIMIT ?1")?;
        let rows = st
            .query_map([limit], |r| Ok(OutboxItem { seq: r.get(0)?, table_name: r.get(1)?, row_id: r.get(2)?, payload_json: r.get(3)? }))?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    /// Removes outbox entries the server confirmed.
    pub fn ack(&self, seqs: Vec<i64>) -> Result<u32, StoreError> {
        let conn = self.conn.lock().expect("store mutex poisoned");
        let mut n = 0;
        for s in seqs {
            n += conn.execute("DELETE FROM outbox WHERE seq = ?1", [s])? as u32;
        }
        Ok(n)
    }
}
