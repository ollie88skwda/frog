//! `RowSource`: the read interface WP4 view builders consume. Documented contract:
//!
//! * Rows are camelCase JSON objects with exactly the server columns of the table (types.ts row types);
//!   `_dirty` never appears. Booleans are `bool`, json columns are parsed, absent == `null`.
//! * `find` returns **live rows only** (`deletedAt IS NULL`) unless `include_deleted`. Soft-deleted rows stay in the table
//!   because sync needs the tombstones; views almost never want them.
//! * Result order is the order of `RowQuery::order` (stable tie-break by `id`), so views are deterministic.
//! * Implementations: [`crate::store::Store`] (uses the dedicated **read connection**, never blocks on a writer in
//!   progress under WAL), [`crate::store::Tx`] (read-your-writes inside a write), and [`MemSource`] (in-memory fixtures
//!   so views can be unit-tested and parity-tested without SQLite).
//! * All reads are local; nothing here touches the network. Views must call `find` with the narrowest filter
//!   (`eq`/`is_in` use indexes: sessionExerciseId, sessionId, exerciseId+createdAt, startedAt, ...).
//! * Global rows (seed exercises/metrics/machine_catalog have `ownerId: null`) and own rows live in the same tables.
use super::error::R;
use super::rowconv::Row;
use serde_json::Value;
use std::collections::HashMap;

#[derive(Clone, Debug, Default)]
pub struct RowQuery {
    pub table: String,
    pub eq: Vec<(String, Value)>,
    pub is_in: Vec<(String, Vec<Value>)>,
    pub gte: Vec<(String, Value)>,
    pub lte: Vec<(String, Value)>,
    /// (column, descending)
    pub order: Vec<(String, bool)>,
    pub limit: Option<usize>,
    pub offset: usize,
    pub include_deleted: bool,
}

impl RowQuery {
    pub fn table(t: &str) -> Self {
        RowQuery { table: t.into(), ..Default::default() }
    }
    pub fn eq(mut self, c: &str, v: impl Into<Value>) -> Self {
        self.eq.push((c.into(), v.into()));
        self
    }
    pub fn is_in(mut self, c: &str, v: Vec<Value>) -> Self {
        self.is_in.push((c.into(), v));
        self
    }
    pub fn gte(mut self, c: &str, v: impl Into<Value>) -> Self {
        self.gte.push((c.into(), v.into()));
        self
    }
    pub fn lte(mut self, c: &str, v: impl Into<Value>) -> Self {
        self.lte.push((c.into(), v.into()));
        self
    }
    pub fn asc(mut self, c: &str) -> Self {
        self.order.push((c.into(), false));
        self
    }
    pub fn desc(mut self, c: &str) -> Self {
        self.order.push((c.into(), true));
        self
    }
    pub fn limit(mut self, n: usize) -> Self {
        self.limit = Some(n);
        self
    }
    pub fn with_deleted(mut self) -> Self {
        self.include_deleted = true;
        self
    }
}

pub trait RowSource {
    /// Row by id (live or soft-deleted), `None` when absent.
    fn get(&self, table: &str, id: &str) -> R<Option<Row>>;
    fn find(&self, q: &RowQuery) -> R<Vec<Row>>;
    fn count(&self, q: &RowQuery) -> R<usize> {
        Ok(self.find(q)?.len())
    }
    /// Live row by id.
    fn get_live(&self, table: &str, id: &str) -> R<Option<Row>> {
        Ok(self.get(table, id)?.filter(|r| r.get("deletedAt").map_or(true, Value::is_null)))
    }
}

/// In-memory source for view tests (tables keyed by name, rows in insertion order).
#[derive(Default, Clone)]
pub struct MemSource {
    pub tables: HashMap<String, Vec<Row>>,
}

impl MemSource {
    pub fn with(mut self, table: &str, rows: Vec<Value>) -> Self {
        let t = self.tables.entry(table.into()).or_default();
        for r in rows {
            if let Value::Object(m) = r {
                t.push(m);
            }
        }
        self
    }
}

fn cmp(a: &Value, b: &Value) -> std::cmp::Ordering {
    use std::cmp::Ordering::*;
    match (a, b) {
        (Value::Null, Value::Null) => Equal,
        (Value::Null, _) => Less,
        (_, Value::Null) => Greater,
        (Value::Number(x), Value::Number(y)) => x.as_f64().partial_cmp(&y.as_f64()).unwrap_or(Equal),
        (Value::String(x), Value::String(y)) => x.cmp(y),
        (Value::Bool(x), Value::Bool(y)) => x.cmp(y),
        _ => Equal,
    }
}
fn same(a: &Value, b: &Value) -> bool {
    cmp(a, b) == std::cmp::Ordering::Equal && std::mem::discriminant(a) == std::mem::discriminant(b)
}

impl RowSource for MemSource {
    fn get(&self, table: &str, id: &str) -> R<Option<Row>> {
        Ok(self.tables.get(table).and_then(|t| t.iter().find(|r| r.get("id").and_then(Value::as_str) == Some(id))).cloned())
    }
    fn find(&self, q: &RowQuery) -> R<Vec<Row>> {
        let null = Value::Null;
        let mut out: Vec<Row> = self
            .tables
            .get(&q.table)
            .map(|t| t.iter().cloned().collect())
            .unwrap_or_default();
        out.retain(|r| {
            (q.include_deleted || r.get("deletedAt").map_or(true, Value::is_null))
                && q.eq.iter().all(|(c, v)| same(r.get(c).unwrap_or(&null), v))
                && q.is_in.iter().all(|(c, vs)| vs.iter().any(|v| same(r.get(c).unwrap_or(&null), v)))
                && q.gte.iter().all(|(c, v)| cmp(r.get(c).unwrap_or(&null), v).is_ge())
                && q.lte.iter().all(|(c, v)| cmp(r.get(c).unwrap_or(&null), v).is_le())
        });
        out.sort_by(|a, b| {
            for (c, desc) in &q.order {
                let o = cmp(a.get(c).unwrap_or(&null), b.get(c).unwrap_or(&null));
                let o = if *desc { o.reverse() } else { o };
                if o != std::cmp::Ordering::Equal {
                    return o;
                }
            }
            cmp(a.get("id").unwrap_or(&null), b.get("id").unwrap_or(&null))
        });
        let it = out.into_iter().skip(q.offset);
        Ok(match q.limit {
            Some(n) => it.take(n).collect(),
            None => it.collect(),
        })
    }
}
