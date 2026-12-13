# frog-domain

Pure-Rust port of Frog's `packages/core` domain logic (no I/O, no panics on user data). TS is the oracle.

## Conventions
- One Rust module per TS file, same name in snake_case (`domain/e1rm.ts` -> `src/domain/e1rm.rs`); folders mirror TS (`src/domain`, `src/coach`, `src/program`, `src/findings`, `src/evidence`).
- Function names: TS camelCase -> snake_case. Types: same names. Constants: SCREAMING_SNAKE as in TS.
- serde types mirror the TS JSON shape EXACTLY: `#[serde(rename_all = "camelCase")]` on structs; TS `T | null` -> `Option<T>` (serialize `null`), TS `x?: T` -> `Option<T>` with `#[serde(default, skip_serializing_if = "Option::is_none")]`; string unions -> enums with `#[serde(rename_all = ...)]` matching the literal values; numbers: f64 for anything that can be fractional, i64 for ms timestamps/counts that are integral in TS. Unknown/open-ended TS objects (jsonb) -> `serde_json::Value`.
- Math identical incl. rounding: use `crate::jsmath::round` (JS Math.round, ties to +inf), never `f64::round`. Preserve operation order for floats. TS `NaN`/`Infinity` handling must be preserved; JSON cannot carry them, so fixtures normalize via JSON.stringify (NaN -> null).
- Sorting must be stable and match TS comparator semantics (`localeCompare` on ASCII ids ~ byte order; document any divergence).
- Dates: TS `new Date(ms)` local-time getters depend on TZ; port with an explicit tz-offset parameter only if the TS function needs it, fixtures run with TZ=UTC.
- Never `unwrap()/expect()/index[]` on user-derived data; use Option/get/checked math.

## Parity
`bun crates/frog-domain/parity/run.ts [module]` -> `parity/gen/<module>.ts` (default export `(rng) => Record<fn, {input, output}[]>`; calls the REAL TS functions from packages/core/src; include the TS test inputs verbatim + seeded random ones via `rng`) -> `parity/fixtures/<module>.json`. Rust: `tests/<module>.rs` uses `tests/common/mod.rs` (`load`, `check`) to feed fixture inputs into the Rust function and compare (exact ints/strings, 1e-9 floats). Also port the TS `*.test.ts` cases as plain Rust `#[test]`s (in-module or tests/). Run TS with `TZ=UTC`.
Run all: `cd crates/frog-domain && cargo test`. Fixtures are committed and trimmed by run.ts (first HEAD + evenly sampled cases, CAP bytes per function; total < 2 MB). DST cases (gen/dst.ts) run TS under real IANA TZs; tests pass `Tz::iana(..)`. Median of [] returns Err(EmptyMedian) (TS NaN). localeCompare is ICU (icu_collator, root locale).

## WP2 modules (records, stats, generator, snapshot, export, share_data)
- `records/`, `stats/` (aggregate, monthly_report, year_review), `generator/`, `share_data/` (= TS `share/`), `export/`, `snapshot/` (convex `buildSnapshot`, `routines:updateValues` planner, `programs.active`).
- Parity generators: `parity/gen/{records,aggregate,generator,share_data,snapshot,export}.ts` (shared random builders in `parity/hist_common.ts`). Run with `TZ=UTC bun parity/run.ts <module>`; date-dependent functions (stats, reports) take a `Tz` and their fixtures carry the zone id per case.
- JS `Map` outputs (`computeRecords.byExercise`, `setRecords`) are ordered `Vec`s in Rust. Convex-only logic (`updateValues`, `programs.active`) is ported as pure planners over rows; the store applies the patches.
- Known divergence: month-card eyebrow is fixed en-US month names (TS used device locale `Intl`).
