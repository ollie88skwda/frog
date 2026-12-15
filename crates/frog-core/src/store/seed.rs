//! Bundled global seed (m4): a prebuilt `migrations/seed.sqlite` (exercises 889, metrics 7, machine_catalog 867) is
//! written next to the DB, ATTACHed and copied with INSERT..SELECT on the columns both sides share, so first launch
//! parses no JSON. Re-imported after a wipe. `build_seed` regenerates the file from scripts/convex/global-seed.json.
use super::db::{meta_get, meta_set, Store};
use super::error::{EngineError, R};
use super::rowconv::to_sql;
use super::schema::{self, Schema};
use rusqlite::{params_from_iter, Connection};
use serde_json::Value;
use std::path::Path;

pub const SEED_BYTES: &[u8] = include_bytes!("../../migrations/seed.sqlite");
pub const SEED_TABLES: [&str; 3] = ["exercises", "metrics", "machine_catalog"];

pub fn seed_version() -> String {
    format!("seed-v1-{}", SEED_BYTES.len())
}

pub fn import_if_needed(store: &Store) -> R<()> {
    let have = store.with_writer(|c| meta_get(c, "seedVersion"))?;
    if have.as_deref() == Some(seed_version().as_str()) {
        return Ok(());
    }
    import(store)
}

pub fn import(store: &Store) -> R<()> {
    if SEED_BYTES.is_empty() {
        return Ok(()); // dev build without a bundled seed
    }
    let tmp = store.dir.join("seed-import.sqlite");
    std::fs::write(&tmp, SEED_BYTES).map_err(|e| {
        let mut x = EngineError::new("DB_ERROR", "cannot stage the bundled seed");
        x.cause = Some(e.to_string());
        x
    })?;
    let res = store.with_writer(|c| {
        c.execute("ATTACH DATABASE ?1 AS seed", [tmp.to_string_lossy().as_ref()])?;
        let r = (|| -> R<()> {
            let tx = c.unchecked_transaction()?;
            for t in SEED_TABLES {
                let m = store.schema.table(t)?;
                let seed_cols: Vec<String> = tx.prepare(&format!("PRAGMA seed.table_info(\"{t}\")"))?.query_map([], |r| r.get::<_, String>(1))?.collect::<Result<_, _>>()?;
                let cols: Vec<String> = m.cols.iter().map(|c| c.name.clone()).filter(|n| seed_cols.contains(n)).map(|n| format!("\"{n}\"")).collect();
                let list = cols.join(",");
                // global rows only; never clobber a row a sync pull already refreshed locally (updatedAt wins)
                tx.execute(&format!("INSERT INTO main.\"{t}\" ({list}) SELECT {list} FROM seed.\"{t}\" WHERE true ON CONFLICT(id) DO UPDATE SET {} WHERE excluded.updatedAt > main.\"{t}\".updatedAt", cols.iter().filter(|c| *c != "\"id\"").map(|c| format!("{c}=excluded.{c}")).collect::<Vec<_>>().join(",")), [])?;
            }
            meta_set(&tx, "seedVersion", &seed_version())?;
            tx.commit()?;
            Ok(())
        })();
        let _ = c.execute("DETACH DATABASE seed", []);
        r
    });
    let _ = std::fs::remove_file(&tmp);
    res
}

/// Builds a seed file from the web repo's global-seed.json (`{exercises:[],metrics:[],machine_catalog:[]}`).
pub fn build_seed(json_path: &Path, out_path: &Path) -> R<usize> {
    let raw = std::fs::read_to_string(json_path).map_err(|e| EngineError::invalid(format!("read {}: {e}", json_path.display())))?;
    let doc: Value = serde_json::from_str(&raw)?;
    let _ = std::fs::remove_file(out_path);
    let mut conn = Connection::open(out_path)?;
    schema::migrate(&mut conn, schema::MIGRATIONS)?;
    let sch = Schema::load(&conn)?;
    let tx = conn.transaction()?;
    let mut n = 0;
    for t in SEED_TABLES {
        let m = sch.table(t)?;
        let cols = m.cols.iter().map(|c| format!("\"{}\"", c.name)).collect::<Vec<_>>().join(",");
        let sql = format!("INSERT INTO \"{t}\" ({cols}) VALUES ({})", vec!["?"; m.cols.len()].join(","));
        let mut st = tx.prepare(&sql)?;
        for r in doc[t].as_array().ok_or_else(|| EngineError::invalid(format!("seed json missing {t}")))? {
            let args = m.cols.iter().map(|c| to_sql(c.kind, r.get(&c.name).unwrap_or(&Value::Null)));
            st.execute(params_from_iter(args))?;
            n += 1;
        }
    }
    tx.commit()?;
    conn.execute_batch("PRAGMA journal_mode=DELETE; VACUUM;")?;
    Ok(n)
}
