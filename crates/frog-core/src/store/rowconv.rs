//! Rows as camelCase JSON objects <-> SQLite columns.
use super::schema::{Kind, TableMeta};
use rusqlite::types::{Value as Sql, ValueRef};
use serde_json::{Map, Number, Value};

pub type Row = Map<String, Value>;

pub fn num(f: f64) -> Value {
    if f.is_finite() && f.fract() == 0.0 && f.abs() < 9.0e15 {
        Value::Number(Number::from(f as i64))
    } else {
        Number::from_f64(f).map(Value::Number).unwrap_or(Value::Null)
    }
}

pub fn row_from_sql(meta: &TableMeta, r: &rusqlite::Row) -> rusqlite::Result<Row> {
    let mut m = Map::with_capacity(meta.cols.len());
    for (i, c) in meta.cols.iter().enumerate() {
        let v = match r.get_ref(i)? {
            ValueRef::Null | ValueRef::Blob(_) => Value::Null,
            ValueRef::Integer(n) => match c.kind {
                Kind::Bool => Value::Bool(n != 0),
                _ => Value::Number(n.into()),
            },
            ValueRef::Real(f) => match c.kind {
                Kind::Bool => Value::Bool(f != 0.0),
                _ => num(f),
            },
            ValueRef::Text(t) => {
                let s = std::str::from_utf8(t).unwrap_or("");
                match c.kind {
                    Kind::Json => serde_json::from_str(s).unwrap_or(Value::Null),
                    _ => Value::String(s.to_string()),
                }
            }
        };
        m.insert(c.name.clone(), v);
    }
    Ok(m)
}

pub fn to_sql(kind: Kind, v: &Value) -> Sql {
    match v {
        Value::Null => Sql::Null,
        Value::Bool(b) => Sql::Integer(*b as i64),
        Value::Number(n) => match kind {
            Kind::Json => Sql::Text(n.to_string()),
            _ => Sql::Real(n.as_f64().unwrap_or(0.0)),
        },
        Value::String(s) => match kind {
            Kind::Json => Sql::Text(serde_json::to_string(v).unwrap_or_default()),
            _ => Sql::Text(s.clone()),
        },
        _ => Sql::Text(v.to_string()),
    }
}

/// Bind a filter value for comparison against a column of `kind` (json columns are not filterable).
pub fn param(kind: Kind, v: &Value) -> Sql {
    match v {
        Value::Bool(b) => Sql::Integer(*b as i64),
        Value::Number(n) if kind != Kind::Text => Sql::Real(n.as_f64().unwrap_or(0.0)),
        Value::Number(n) => Sql::Text(n.to_string()),
        Value::String(s) => Sql::Text(s.clone()),
        Value::Null => Sql::Null,
        other => Sql::Text(other.to_string()),
    }
}
