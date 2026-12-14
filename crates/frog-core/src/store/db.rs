//! `Store`: one writer connection (all writes, one transaction each) + one separate read-only connection
//! (UI reads never wait behind a snapshot-page write, M9). `Tx` is the write-side handle with the row primitives
//! every write method is built from: row write + `_dirty` + outbox op, in the caller's single transaction.
use super::error::{EngineError, R};
use super::outbox;
use super::read::{RowQuery, RowSource};
use super::rowconv::{param, row_from_sql, to_sql, Row};
use super::schema::{self, Migration, Schema, TableMeta};
use crate::views::source::Change;
use rusqlite::{params_from_iter, types::Value as Sql, Connection, OpenFlags, OptionalExtension};
use serde_json::{json, Value};
use std::cell::RefCell;
use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};

#[derive(Clone, Debug, PartialEq)]
pub struct ChangeEvent {
    pub seq: u64,
    pub tables: Vec<String>,
    /// local | sync | widget | wipe
    pub source: &'static str,
    /// Every row written, `(table, id)`, when the writer could say (insert, patch, soft/cascade delete, server apply,
    /// sync pull). `None` = unknown (wipe, snapshot, a table without recorded rows): consumers reload whole tables.
    pub rows: Option<Vec<(String, String)>>,
    /// One view [`Change`] per written row, with the parents the row had at write time (children first on cascades).
    pub changes: Vec<Change>,
}

/// Rows written since the last event, with their view changes.
#[derive(Default, Debug)]
pub(crate) struct Rec {
    pub rows: Vec<(String, String)>,
    pub changes: Vec<Change>,
}
impl Rec {
    /// Notes `table`/`id`; `before`/`after` are the row's states around the write (parents are read from them).
    pub(crate) fn note(&mut self, c: &Connection, sch: &Schema, table: &str, id: &str, before: Option<&Row>, after: Option<&Row>) {
        self.rows.push((table.to_string(), id.to_string()));
        let mut seen: Vec<Change> = vec![];
        for r in [before, after].into_iter().flatten() {
            let ch = match table {
                "sessions" => Change::Session { session_id: id.to_string() },
                "session_exercises" => match r.get("sessionId").and_then(Value::as_str) {
                    Some(sid) if !sid.is_empty() => Change::Block { block_id: id.to_string(), session_id: sid.to_string() },
                    _ => Change::Other,
                },
                "set_logs" => {
                    let block_id = r.get("sessionExerciseId").and_then(Value::as_str).unwrap_or_default().to_string();
                    let session = sch
                        .table("session_exercises")
                        .ok()
                        .and_then(|m| get_row(c, m, &block_id).ok().flatten())
                        .and_then(|b| b.get("sessionId").and_then(Value::as_str).map(String::from))
                        .filter(|s| !s.is_empty());
                    match session {
                        Some(session_id) => Change::Set { block_id, session_id },
                        None => Change::Other, // parent not visible yet (set pulled before its block): full rebuild
                    }
                }
                _ => Change::Other,
            };
            if !seen.contains(&ch) {
                seen.push(ch);
            }
        }
        self.changes.extend(seen);
    }
}

pub type Listener = Arc<dyn Fn(&ChangeEvent) + Send + Sync>;
pub type Clock = Arc<dyn Fn() -> i64 + Send + Sync>;
pub type Handler = Arc<dyn Fn(&Store, &Value) -> R<Value> + Send + Sync>;

thread_local! {
    /// Change-event source override for the current call (widget/intent entry points set "widget").
    pub(crate) static SOURCE: std::cell::Cell<Option<&'static str>> = const { std::cell::Cell::new(None) };
}

pub struct Store {
    pub(crate) writer: Mutex<Connection>,
    pub(crate) reader: Mutex<Connection>,
    pub(crate) schema: Schema,
    pub(crate) path: PathBuf,
    pub(crate) dir: PathBuf,
    pub(crate) clock: Clock,
    seq: AtomicU64,
    /// Rows written by paths that emit later without row info (sync pull's `SyncTx`); drained by the next `emit`.
    rec: Mutex<Rec>,
    listeners: Mutex<Vec<Listener>>,
    pub(crate) handlers: Mutex<std::collections::HashMap<String, Handler>>,
    pub warmup_ms: u64,
}

pub fn system_clock() -> Clock {
    Arc::new(|| std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0))
}

pub struct OpenOpts {
    pub migrations: &'static [Migration],
    pub clock: Clock,
    pub seed: bool,
}
impl Default for OpenOpts {
    fn default() -> Self {
        OpenOpts { migrations: schema::MIGRATIONS, clock: system_clock(), seed: true }
    }
}

fn tune(conn: &Connection, readonly: bool) -> R<()> {
    conn.busy_timeout(std::time::Duration::from_millis(3000))?;
    if !readonly {
        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.pragma_update(None, "synchronous", "NORMAL")?;
    }
    conn.pragma_update(None, "temp_store", "MEMORY")?;
    conn.set_prepared_statement_cache_capacity(128);
    Ok(())
}

impl Store {
    /// Opens `<dir>/frog.sqlite`: migrations, seed import on first open, statement warm-up. Never touches the network.
    pub fn open(dir: &Path, opts: OpenOpts) -> R<Store> {
        let t0 = std::time::Instant::now();
        std::fs::create_dir_all(dir).map_err(|e| {
            let mut x = EngineError::new("DB_ERROR", "cannot create the database directory");
            x.cause = Some(e.to_string());
            x
        })?;
        let path = dir.join("frog.sqlite");
        let mut w = Connection::open(&path)?;
        tune(&w, false)?;
        schema::migrate(&mut w, opts.migrations)?;
        let sch = Schema::load(&w)?;
        let r = Connection::open_with_flags(&path, OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX)?;
        tune(&r, true)?;
        let store = Store {
            writer: Mutex::new(w),
            reader: Mutex::new(r),
            schema: sch,
            path,
            dir: dir.to_path_buf(),
            clock: opts.clock,
            seq: AtomicU64::new(0),
            rec: Mutex::new(Rec::default()),
            listeners: Mutex::new(vec![]),
            handlers: Mutex::new(Default::default()),
            warmup_ms: 0,
        };
        if opts.seed {
            super::seed::import_if_needed(&store)?;
        }
        store.warm_up()?;
        let mut store = store;
        store.warmup_ms = t0.elapsed().as_millis() as u64;
        super::dispatch::register_all(&store);
        Ok(store)
    }

    /// Prepares the hot statements on both connections so the first log in a session doesn't pay for parsing.
    pub fn warm_up(&self) -> R<()> {
        for (conn, _) in [(&self.writer, true), (&self.reader, false)] {
            let c = conn.lock().expect("store lock");
            for t in ["set_logs", "session_exercises", "sessions", "exercises", "user_prefs"] {
                if let Ok(m) = self.schema.table(t) {
                    c.prepare_cached(&format!("SELECT {} FROM \"{t}\" WHERE id=?1", m.select))?;
                }
            }
            c.prepare_cached("SELECT value FROM sync_meta WHERE key=?1")?;
            c.prepare_cached("SELECT count(*) FROM outbox WHERE status!='dead'")?;
        }
        // Touch the pages hot queries use (page cache) without scanning the whole file.
        let c = self.reader.lock().expect("store lock");
        let _: i64 = c.query_row("SELECT count(*) FROM sessions WHERE endedAt IS NULL", [], |r| r.get(0))?;
        Ok(())
    }

    pub fn now(&self) -> i64 {
        (self.clock)()
    }
    pub fn schema(&self) -> &Schema {
        &self.schema
    }
    pub fn path(&self) -> &Path {
        &self.path
    }

    pub fn on_change(&self, f: Listener) {
        self.listeners.lock().expect("listeners").push(f);
    }
    /// Notes a written row for the next event (paths that emit separately from the write, e.g. sync pull).
    pub(crate) fn record_row(&self, c: &Connection, table: &str, id: &str, before: Option<&Row>, after: Option<&Row>) {
        self.rec.lock().expect("rec").note(c, &self.schema, table, id, before, after);
    }
    pub(crate) fn emit(&self, tables: Vec<String>, source: &'static str) {
        self.emit_rows(tables, source, Rec::default());
    }
    /// Emits one event; `rec` is merged with rows recorded via `record_row`. A table with no recorded row (or `*`)
    /// makes the event row-less, so consumers reload that table instead of patching.
    pub(crate) fn emit_rows(&self, tables: Vec<String>, source: &'static str, mut rec: Rec) {
        {
            let mut g = self.rec.lock().expect("rec");
            rec.rows.append(&mut g.rows);
            rec.changes.append(&mut g.changes);
        }
        if tables.is_empty() {
            return;
        }
        let covered = !tables.iter().any(|t| t == "*") && tables.iter().all(|t| rec.rows.iter().any(|(rt, _)| rt == t));
        let ev = ChangeEvent { seq: self.seq.fetch_add(1, Ordering::SeqCst) + 1, tables, source, rows: covered.then_some(rec.rows), changes: rec.changes };
        let ls = self.listeners.lock().expect("listeners").clone();
        for l in ls {
            l(&ev);
        }
    }

    pub fn register(&self, method: &str, h: Handler) {
        self.handlers.lock().expect("handlers").insert(method.into(), h);
    }

    /// Runs `f` in one write transaction on the writer connection (owner stamped, outbox ops written).
    /// Commits and emits one change event on success; rolls back and emits nothing on error.
    pub fn write<T>(&self, source: &'static str, f: impl FnOnce(&Tx) -> R<T>) -> R<T> {
        let (out, tables, rows) = {
            let mut conn = self.writer.lock().expect("store writer lock");
            let t = conn.transaction()?;
            let user = meta_get(&t, "userId")?;
            let tx = Tx { t: &t, schema: &self.schema, now: self.now(), user, changed: RefCell::new(BTreeSet::new()), rows: RefCell::new(Rec::default()) };
            let out = f(&tx)?;
            let tables: Vec<String> = tx.changed.into_inner().into_iter().collect();
            let rows = tx.rows.into_inner();
            t.commit()?;
            (out, tables, rows)
        };
        self.emit_rows(tables, SOURCE.with(|s| s.get()).unwrap_or(source), rows);
        Ok(out)
    }

    pub fn with_reader<T>(&self, f: impl FnOnce(&Connection) -> R<T>) -> R<T> {
        let c = self.reader.lock().expect("store reader lock");
        f(&c)
    }
    pub fn with_writer<T>(&self, f: impl FnOnce(&mut Connection) -> R<T>) -> R<T> {
        let mut c = self.writer.lock().expect("store writer lock");
        f(&mut c)
    }

    pub fn user_id(&self) -> R<Option<String>> {
        self.with_reader(|c| meta_get(c, "userId"))
    }
}

pub fn meta_get(c: &Connection, key: &str) -> R<Option<String>> {
    Ok(c.prepare_cached("SELECT value FROM sync_meta WHERE key=?1")?.query_row([key], |r| r.get(0)).optional()?)
}
pub fn meta_set(c: &Connection, key: &str, v: &str) -> R<()> {
    c.prepare_cached("INSERT INTO sync_meta(key,value) VALUES(?1,?2) ON CONFLICT(key) DO UPDATE SET value=excluded.value")?.execute([key, v])?;
    Ok(())
}

// ───────────────────────── reads (shared by Store, Tx) ─────────────────────────

pub(crate) fn get_row(c: &Connection, m: &TableMeta, id: &str) -> R<Option<Row>> {
    Ok(c.prepare_cached(&format!("SELECT {} FROM \"{}\" WHERE id=?1", m.select, m.name))?
        .query_row([id], |r| row_from_sql(m, r))
        .optional()?)
}

pub(crate) fn find_rows(c: &Connection, sch: &Schema, q: &RowQuery) -> R<Vec<Row>> {
    let m = sch.table(&q.table)?;
    let mut sql = format!("SELECT {} FROM \"{}\"", m.select, m.name);
    let mut args: Vec<Sql> = vec![];
    let mut wh: Vec<String> = vec![];
    let colk = |name: &str| -> R<super::schema::Kind> { m.col(name).map(|c| c.kind).ok_or_else(|| EngineError::invalid(format!("unknown column {}.{name}", m.name))) };
    if !q.include_deleted && m.has("deletedAt") {
        wh.push("\"deletedAt\" IS NULL".into());
    }
    for (c, v) in &q.eq {
        let k = colk(c)?;
        if v.is_null() {
            wh.push(format!("\"{c}\" IS NULL"));
        } else {
            wh.push(format!("\"{c}\" = ?"));
            args.push(param(k, v));
        }
    }
    for (c, vs) in &q.is_in {
        let k = colk(c)?;
        if vs.is_empty() {
            wh.push("0".into());
            continue;
        }
        wh.push(format!("\"{c}\" IN ({})", vec!["?"; vs.len()].join(",")));
        args.extend(vs.iter().map(|v| param(k, v)));
    }
    for (c, v) in &q.gte {
        let k = colk(c)?;
        wh.push(format!("\"{c}\" >= ?"));
        args.push(param(k, v));
    }
    for (c, v) in &q.lte {
        let k = colk(c)?;
        wh.push(format!("\"{c}\" <= ?"));
        args.push(param(k, v));
    }
    if !wh.is_empty() {
        sql += &format!(" WHERE {}", wh.join(" AND "));
    }
    let mut ord: Vec<String> = vec![];
    for (c, d) in &q.order {
        colk(c)?;
        ord.push(format!("\"{c}\" {}", if *d { "DESC" } else { "ASC" }));
    }
    ord.push("id ASC".into());
    sql += &format!(" ORDER BY {}", ord.join(","));
    if let Some(n) = q.limit {
        sql += &format!(" LIMIT {n} OFFSET {}", q.offset);
    } else if q.offset > 0 {
        sql += &format!(" LIMIT -1 OFFSET {}", q.offset);
    }
    let mut st = c.prepare_cached(&sql)?;
    let rows = st.query_map(params_from_iter(args), |r| row_from_sql(m, r))?.collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

impl RowSource for Store {
    fn get(&self, table: &str, id: &str) -> R<Option<Row>> {
        let m = self.schema.table(table)?;
        self.with_reader(|c| get_row(c, m, id))
    }
    fn find(&self, q: &RowQuery) -> R<Vec<Row>> {
        self.with_reader(|c| find_rows(c, &self.schema, q))
    }
}

// ───────────────────────── Tx ─────────────────────────

pub struct Tx<'a> {
    pub(crate) t: &'a rusqlite::Transaction<'a>,
    pub(crate) schema: &'a Schema,
    pub now: i64,
    pub user: Option<String>,
    pub(crate) changed: RefCell<BTreeSet<String>>,
    pub(crate) rows: RefCell<Rec>,
}

impl RowSource for Tx<'_> {
    fn get(&self, table: &str, id: &str) -> R<Option<Row>> {
        get_row(self.t, self.schema.table(table)?, id)
    }
    fn find(&self, q: &RowQuery) -> R<Vec<Row>> {
        find_rows(self.t, self.schema, q)
    }
}

impl<'a> Tx<'a> {
    pub fn user(&self) -> R<&str> {
        self.user.as_deref().ok_or_else(|| EngineError::new("NO_USER", "no signed-in user; sign in before writing"))
    }
    pub fn conn(&self) -> &Connection {
        self.t
    }
    pub fn meta(&self, t: &str) -> R<&TableMeta> {
        self.schema.table(t)
    }
    pub fn mark(&self, table: &str) {
        self.changed.borrow_mut().insert(table.to_string());
    }
    /// Marks the table changed and notes the written row (for the views' change feed).
    pub fn mark_row(&self, table: &str, id: &str, before: Option<&Row>, after: Option<&Row>) {
        self.mark(table);
        self.rows.borrow_mut().note(self.t, self.schema, table, id, before, after);
    }
    pub fn new_id(&self) -> R<String> {
        new_uuid(self.t)
    }

    fn check_fk(&self, table: &str, row: &Row) -> R<()> {
        for (col, parent, readable) in schema::fks(table) {
            let Some(v) = row.get(*col).and_then(Value::as_str) else { continue };
            let pm = self.schema.table(parent)?;
            match get_row(self.t, pm, v)? {
                Some(p) => {
                    let owner = p.get("ownerId");
                    let ok = match owner {
                        Some(Value::String(o)) => Some(o.as_str()) == self.user.as_deref(),
                        _ => *readable,
                    };
                    if !ok {
                        return Err(parent_missing(table, col, parent, v));
                    }
                }
                None => return Err(parent_missing(table, col, parent, v)),
            }
        }
        Ok(())
    }

    fn natural_key(&self, table: &str, row: &Row) -> Option<(&'static str, Option<Value>)> {
        match table {
            "tracked_conditions" => Some(("metricId", row.get("metricId").cloned())),
            "exercise_favorites" | "exercise_prefs" => Some(("exerciseId", row.get("exerciseId").cloned())),
            "measurements" => Some(("measuredOn", row.get("measuredOn").cloned())),
            "user_prefs" => Some(("", None)),
            _ => None,
        }
    }

    /// Insert-or-update by client id (idempotent). New row: defaults + ownerId + FK checks, outbox `put` with the full row.
    /// Existing own row: the given fields become a patch (never a whole-row replace, M1). Returns the stored row.
    pub fn put(&self, table: &str, input: Row) -> R<Row> {
        let user = self.user()?.to_string();
        let m = self.schema.table(table)?;
        let id = match input.get("id").and_then(Value::as_str) {
            Some(s) if !s.is_empty() => s.to_string(),
            _ => self.new_id()?,
        };
        if let Some(existing) = get_row(self.t, m, &id)? {
            if existing.get("ownerId").and_then(Value::as_str) != Some(user.as_str()) {
                return Err(EngineError::new("UNIQUE_CONFLICT", format!("{table} id {id} belongs to another owner")).with_detail(json!({"table": table, "rowId": id})));
            }
            let mut patch = input;
            patch.remove("id");
            return self.patch(table, &id, patch);
        }
        let mut row = Row::new();
        for c in &m.cols {
            row.insert(c.name.clone(), Value::Null);
        }
        for (k, v) in schema::defaults(table) {
            row.insert(k.into(), v);
        }
        for (k, v) in input {
            if m.has(&k) {
                row.insert(k, v);
            }
        }
        row.insert("id".into(), json!(id));
        row.insert("ownerId".into(), json!(user));
        for k in ["createdAt", "updatedAt"] {
            if row.get(k).map_or(true, Value::is_null) {
                row.insert(k.into(), json!(self.now));
            }
        }
        for c in &m.cols {
            if c.required && row.get(&c.name).map_or(true, Value::is_null) {
                return Err(EngineError::invalid(format!("{table}.{} is required", c.name)).with_detail(json!({"table": table, "column": c.name})));
            }
        }
        self.check_fk(table, &row)?;
        if let Some((col, key)) = self.natural_key(table, &row) {
            let mut q = RowQuery::table(table).eq("ownerId", user.as_str()).with_deleted();
            if !col.is_empty() {
                q = q.eq(col, key.unwrap_or(Value::Null));
            }
            if !find_rows(self.t, self.schema, &q.limit(1))?.is_empty() {
                return Err(EngineError::new("UNIQUE_CONFLICT", format!("{table}: duplicate natural key")).with_detail(json!({"table": table, "key": col})));
            }
        }
        let cols = m.cols.iter().map(|c| format!("\"{}\"", c.name)).collect::<Vec<_>>().join(",");
        let ph = vec!["?"; m.cols.len()].join(",");
        let sql = format!("INSERT INTO \"{table}\" ({cols}, _dirty) VALUES ({ph},1)");
        let args: Vec<Sql> = m.cols.iter().map(|c| to_sql(c.kind, row.get(&c.name).unwrap_or(&Value::Null))).collect();
        self.t.prepare_cached(&sql)?.execute(params_from_iter(args))?;
        outbox::enqueue(self.t, &user, self.now, "put", table, &id, &Value::Object(row.clone()))?;
        self.mark_row(table, &id, None, Some(&row));
        Ok(row)
    }

    /// Patches fields of an existing own row (immutable columns ignored), sets updatedAt = now, marks dirty, queues a patch op.
    pub fn patch(&self, table: &str, id: &str, mut fields: Row) -> R<Row> {
        let user = self.user()?.to_string();
        let m = self.schema.table(table)?;
        let mut row = get_row(self.t, m, id)?.ok_or_else(|| EngineError::not_found(table, id))?;
        if row.get("ownerId").and_then(Value::as_str) != Some(user.as_str()) {
            return Err(EngineError::new("READONLY_ROW", format!("{table} {id} is not yours to edit")).with_detail(json!({"table": table, "rowId": id})).with_next("use exercise.fork to copy it"));
        }
        for k in schema::IMMUTABLE {
            fields.remove(*k);
        }
        fields.retain(|k, _| m.has(k));
        fields.insert("updatedAt".into(), json!(self.now));
        let before = row.clone();
        for (k, v) in &fields {
            row.insert(k.clone(), v.clone());
        }
        self.check_fk(table, &Row::from_iter(fields.iter().filter(|(k, _)| schema::fks(table).iter().any(|f| f.0 == k.as_str())).map(|(k, v)| (k.clone(), v.clone()))))?;
        // only changed columns hit SQLite and the outbox (updatedAt always)
        let changed: Vec<&String> = fields.keys().filter(|k| k.as_str() == "updatedAt" || before.get(*k) != row.get(*k)).collect();
        let set = changed.iter().map(|k| format!("\"{k}\"=?")).collect::<Vec<_>>().join(",");
        let mut args: Vec<Sql> = changed.iter().map(|k| to_sql(m.col(k).map(|c| c.kind).unwrap_or(super::schema::Kind::Text), &fields[*k])).collect();
        args.push(Sql::Text(id.to_string()));
        self.t.prepare_cached(&format!("UPDATE \"{table}\" SET {set}, _dirty=1 WHERE id=?"))?.execute(params_from_iter(args))?;
        let body: Row = changed.iter().map(|k| ((*k).clone(), fields[*k].clone())).collect();
        outbox::enqueue(self.t, &user, self.now, "patch", table, id, &Value::Object(body))?;
        self.mark_row(table, id, Some(&before), Some(&row));
        Ok(row)
    }

    /// Soft delete (deletedAt = updatedAt = now) with a `delete` op. No cascade here; callers cascade children first.
    pub fn soft_delete(&self, table: &str, id: &str) -> R<()> {
        let user = self.user()?.to_string();
        let m = self.schema.table(table)?;
        let row = get_row(self.t, m, id)?.ok_or_else(|| EngineError::not_found(table, id))?;
        if row.get("ownerId").and_then(Value::as_str) != Some(user.as_str()) {
            return Err(EngineError::new("READONLY_ROW", format!("{table} {id} is not yours to delete")).with_detail(json!({"table": table, "rowId": id})));
        }
        if !row.get("deletedAt").map_or(true, Value::is_null) {
            return Ok(()); // idempotent
        }
        self.t.prepare_cached(&format!("UPDATE \"{table}\" SET deletedAt=?1, updatedAt=?1, _dirty=1 WHERE id=?2"))?.execute(rusqlite::params![self.now as f64, id])?;
        outbox::enqueue(self.t, &user, self.now, "delete", table, id, &json!({"deletedAt": self.now, "updatedAt": self.now}))?;
        self.mark_row(table, id, Some(&row), Some(&row));
        Ok(())
    }

    /// Live rows of `table` where `col` equals `val` (own rows only).
    pub fn children(&self, table: &str, col: &str, val: &str) -> R<Vec<Row>> {
        find_rows(self.t, self.schema, &RowQuery::table(table).eq(col, val).eq("ownerId", self.user()?))
    }

    /// Upsert by natural key (tracked_conditions/favorites/prefs/measurements/user_prefs): reuses the local row
    /// (undeleting it) so two devices converge on one id; otherwise creates it.
    pub fn upsert_by(&self, table: &str, key: &[(&str, Value)], mut patch: Row) -> R<Row> {
        let user = self.user()?.to_string();
        let mut q = RowQuery::table(table).eq("ownerId", user.as_str()).with_deleted().limit(1);
        for (c, v) in key {
            q = q.eq(c, v.clone());
        }
        if let Some(ex) = find_rows(self.t, self.schema, &q)?.pop() {
            patch.insert("deletedAt".into(), Value::Null);
            let id = ex["id"].as_str().unwrap_or_default().to_string();
            return self.patch(table, &id, patch);
        }
        for (c, v) in key {
            patch.insert((*c).into(), v.clone());
        }
        self.put(table, patch)
    }
}

fn parent_missing(table: &str, col: &str, parent: &str, v: &str) -> EngineError {
    EngineError::new("PARENT_MISSING", format!("{table}.{col}: {parent} {v} not found")).with_detail(json!({"table": table, "column": col, "parent": parent, "parentId": v}))
}

/// uuid v4 from SQLite's CSPRNG (no extra dependency).
pub fn new_uuid(c: &Connection) -> R<String> {
    Ok(c.query_row(
        "SELECT lower(hex(randomblob(4)))||'-'||lower(hex(randomblob(2)))||'-4'||substr(lower(hex(randomblob(2))),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(lower(hex(randomblob(2))),2)||'-'||lower(hex(randomblob(6)))",
        [],
        |r| r.get(0),
    )?)
}
