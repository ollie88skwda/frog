//! Shared by the engine_* integration tests: a fresh SQLite store loaded with the WP4 parity "demo" dataset.
#![allow(dead_code)]
use frog_core::store::db::{OpenOpts, Store};
use frog_core::views::MemSource;
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::Arc;

pub const NOW: i64 = 1797174000000;
pub const USER: &str = "dev";

pub fn fixture(rel: &str) -> Value {
    let p = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("src/views/parity/fixtures").join(rel);
    serde_json::from_str(&std::fs::read_to_string(p).unwrap()).unwrap()
}

pub fn tmp(name: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("frog-wp16-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&d);
    d
}

const TABLES: [(&str, &str); 18] = [
    ("exercises", "exercises"), ("machines", "machines"), ("metrics", "metrics"), ("trackedConditions", "tracked_conditions"),
    ("exerciseFavorites", "exercise_favorites"), ("exercisePrefs", "exercise_prefs"), ("routineFolders", "routine_folders"),
    ("routines", "routines"), ("routineExercises", "routine_exercises"), ("routineSets", "routine_sets"), ("programs", "programs"),
    ("sessions", "sessions"), ("sessionExercises", "session_exercises"), ("setLogs", "set_logs"), ("measurements", "measurements"),
    ("userPrefs", "user_prefs"), ("coachEvents", "coach_events"), ("sessionMedia", "session_media"),
];

/// Fresh store (no bundled seed, fixed clock) signed in as `dev`, loaded with demo.<zone>.json, views registered.
pub fn boot_demo(name: &str, zone: &str) -> (Arc<Store>, Value) {
    let data = fixture(&format!("demo.{zone}.json"));
    let opts = OpenOpts { seed: false, clock: Arc::new(|| NOW), ..Default::default() };
    let store = Arc::new(Store::open(&tmp(name), opts).unwrap());
    store.call("auth.signIn", &json!({"sub": USER})).unwrap();
    store.set_locale("UTC", 0).unwrap();
    for (k, table) in TABLES {
        let rows: Vec<_> = data[k]
            .as_array()
            .cloned()
            .unwrap_or_default()
            .into_iter()
            .map(|mut r| {
                let o = r.as_object_mut().unwrap();
                if !o.contains_key("ownerId") && !matches!(table, "tracked_conditions") {
                    o.insert("ownerId".into(), json!(USER));
                }
                if table == "tracked_conditions" {
                    o.insert("ownerId".into(), json!(USER));
                }
                o.clone()
            })
            .collect();
        for chunk in rows.chunks(400) {
            store.apply_server_rows(table, chunk).unwrap();
        }
    }
    frog_core::engine::views::register(&store);
    (store, data)
}

pub fn mem(data: &Value) -> MemSource {
    MemSource::from_json(data).unwrap()
}
