//! Boot info, auth/user stamping (B1), wipe. `boot` is synchronous and never touches the network (B2).
use super::db::{meta_get, meta_set, Store};
use super::error::{EngineError, R};
use super::outbox;
use super::schema::SCHEMA_VERSION;
use super::seed;
use serde_json::{json, Value};

impl Store {
    pub fn boot_info(&self) -> R<Value> {
        self.with_reader(|c| {
            let user = meta_get(c, "userId")?;
            let snap = meta_get(c, "snapshotDone")?.as_deref() == Some("1");
            let n: i64 = c.query_row("SELECT count(*) FROM sessions", [], |r| r.get(0))?;
            Ok(json!({
                "userId": user,
                "hasLocalData": snap || n > 0,
                "snapshotDone": snap,
                "schemaVersion": SCHEMA_VERSION,
                "seedVersion": seed::seed_version(),
                "pendingOps": outbox::pending_count(c)?,
                "warmupMs": self.warmup_ms,
            }))
        })
    }

    /// Stores the device zone/week start (sent on every boot; DST changes). Used by domain-aware writes (applySleep).
    pub fn set_locale(&self, time_zone: &str, first_weekday: i64) -> R<()> {
        self.with_writer(|c| {
            meta_set(c, "timeZone", time_zone)?;
            meta_set(c, "firstWeekday", &first_weekday.to_string())
        })
    }

    /// Ops a wipe would destroy: unsent ones and ones the server rejected.
    pub fn unpushed_ops(&self) -> R<i64> {
        self.with_reader(|c| outbox::unsynced_count(c))
    }

    pub fn auth_check(&self, sub: &str) -> R<Value> {
        let stored = self.user_id()?;
        Ok(json!({"mismatch": stored.as_deref().is_some_and(|u| u != sub), "storedUserId": stored, "unpushedOps": self.unpushed_ops()?}))
    }

    /// Record the signed-in owner. A different stored owner wipes everything first (never mix two users in one DB).
    pub fn auth_sign_in(&self, sub: &str) -> R<Value> {
        if sub.is_empty() {
            return Err(EngineError::invalid("sub is empty"));
        }
        let stored = self.user_id()?;
        let wiped = match stored.as_deref() {
            Some(u) if u != sub => {
                self.wipe()?;
                true
            }
            _ => false,
        };
        self.with_writer(|c| meta_set(c, "userId", sub))?;
        Ok(json!({"userId": sub, "wiped": wiped}))
    }

    pub fn auth_sign_out(&self, force: bool) -> R<Value> {
        let n = self.unpushed_ops()?;
        if n > 0 && !force {
            return Err(EngineError::invalid(format!("{n} changes are not synced yet"))
                .with_detail(json!({"unpushedOps": n}))
                .with_next("run syncRun and retry, or sign out with force:true to discard them"));
        }
        self.wipe()?;
        Ok(json!({"wiped": true, "droppedOps": n}))
    }

    /// Deletes every row, the outbox, sync_meta and the file cache, then re-imports the bundled seed. Emits `["*"]`/wipe.
    pub fn wipe(&self) -> R<()> {
        self.with_writer(|c| {
            let tx = c.transaction()?;
            for t in &self.schema.order {
                tx.execute(&format!("DELETE FROM \"{t}\""), [])?;
            }
            tx.execute("DELETE FROM outbox", [])?;
            tx.execute("DELETE FROM sync_meta", [])?;
            tx.commit()?;
            Ok(())
        })?;
        let _ = std::fs::remove_dir_all(self.dir.join("files"));
        if let Some(tz) = None::<String> {
            let _ = tz;
        }
        seed::import(self)?;
        self.emit(vec!["*".into()], "wipe");
        Ok(())
    }
}
