//! Port of convex/snapshot.ts (`buildSnapshot`) plus the pure planners behind `routines:updateValues`
//! and `routines:activeProgram` / `createProgram` (convex/routines.ts), so the phone can run them offline.
pub mod build;
pub mod programs;
pub mod update_values;
