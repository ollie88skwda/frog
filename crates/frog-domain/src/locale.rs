//! `String.prototype.localeCompare` parity: ICU root collation, tertiary strength, non-ignorable
//! punctuation (what V8/Hermes `localeCompare` does with no locale/options in en-US).
use icu_collator::options::CollatorOptions;
use icu_collator::{Collator, CollatorBorrowed, CollatorPreferences};
use std::cmp::Ordering;

thread_local! {
    // Collator holds Rc data (not Sync): one per thread.
    static COLLATOR: Option<CollatorBorrowed<'static>> =
        Collator::try_new(CollatorPreferences::default(), CollatorOptions::default()).ok();
}

pub fn locale_cmp(a: &str, b: &str) -> Ordering {
    COLLATOR.with(|c| match c {
        Some(c) => c.compare(a, b),
        None => a.cmp(b), // compiled data cannot fail to load; byte order as a last resort
    })
}

/// JS `a.localeCompare(b)` as -1/0/1.
pub fn locale_compare(a: &str, b: &str) -> i64 {
    match locale_cmp(a, b) {
        Ordering::Less => -1,
        Ordering::Equal => 0,
        Ordering::Greater => 1,
    }
}
