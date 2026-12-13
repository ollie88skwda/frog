//! Port of packages/core/src/share (session / PR / streak / month / year / records / measurement share-card data).
//! Output shapes are the TS card objects (camelCase, `kind` discriminator).
//! Divergence: `buildMonthCard`'s eyebrow uses `Intl.DateTimeFormat(undefined, ...)` (device locale); here it is fixed en-US ("JULY 2026").
pub mod builders;
pub mod format;
pub mod types;
