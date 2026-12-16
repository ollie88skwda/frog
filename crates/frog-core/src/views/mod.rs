//! WP4 read view models, computed from in-memory rows through [`source::ViewSource`].
//! Entry points are free functions per view (`today::get`, `session::get`, ...); the integrator wires them
//! to `call("today.get", ..)` JSON dispatch. See `API.md` and `apps/mobile/src/engine/types.ts`.
pub mod common;
pub mod exercise;
pub mod history;
pub mod incr;
pub mod progress;
pub mod reports;
pub mod session;
pub mod source;
pub mod stats;
pub mod today;
pub mod types;

pub use source::{MemSource, ViewEnv, ViewSource};
pub use types::*;
