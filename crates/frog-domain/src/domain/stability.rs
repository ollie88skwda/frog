//! Port of domain/stability.ts (equipment -> stability rank).
//! `compare_by_stability` name tiebreak: JS `localeCompare` (ICU) is approximated for ASCII:
//! punctuation/space < digits < letters, letters case-insensitive first, then lowercase before uppercase.
//! Diverges from ICU for non-ASCII and for exotic punctuation ordering.
use serde::{Deserialize, Serialize};
use std::cmp::Ordering;

/// STABILITY_RANK lookup (None = unknown).
pub fn stability_rank_of(equipment: &str) -> Option<i64> {
    Some(match equipment {
        "machine" => 5,
        "cable" => 4,
        "plate" => 3,
        "dumbbell" => 3,
        "ez_bar" => 2,
        "barbell" => 2,
        "bodyweight" => 1,
        "other" => 2,
        "suspension" => 0,
        "band" => 2,
        "kettlebell" => 1,
        _ => return None,
    })
}

/// Rank for an equipment string; unknown or None is the middle (2).
pub fn stability_rank(equipment: Option<&str>) -> i64 {
    equipment.and_then(stability_rank_of).unwrap_or(2)
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct StabilityItem {
    pub equipment: Option<String>,
    pub name: Option<String>,
}

fn class_rank(c: char) -> (u8, char) {
    if c.is_alphabetic() {
        (3, c.to_lowercase().next().unwrap_or(c))
    } else if c.is_ascii_digit() {
        (2, c)
    } else if c.is_whitespace() {
        (0, c)
    } else {
        (1, c)
    }
}

/// Approximation of `a.localeCompare(b)` returning -1/0/1.
pub fn locale_compare(a: &str, b: &str) -> i64 {
    let ka = a.chars().map(class_rank);
    let kb = b.chars().map(class_rank);
    let primary = ka.cmp(kb);
    let ord = if primary != Ordering::Equal {
        primary
    } else {
        // tertiary: lowercase before uppercase at first difference
        let mut o = Ordering::Equal;
        for (x, y) in a.chars().zip(b.chars()) {
            if x != y {
                o = if x.is_lowercase() && y.is_uppercase() { Ordering::Less } else if x.is_uppercase() && y.is_lowercase() { Ordering::Greater } else { x.cmp(&y) };
                break;
            }
        }
        o
    };
    match ord {
        Ordering::Less => -1,
        Ordering::Equal => 0,
        Ordering::Greater => 1,
    }
}

/// Comparator: most stable first, then by name. Returns the JS comparator number (rank diff, else -1/0/1).
pub fn compare_by_stability(a: &StabilityItem, b: &StabilityItem) -> i64 {
    let d = stability_rank(b.equipment.as_deref()) - stability_rank(a.equipment.as_deref());
    if d != 0 {
        return d;
    }
    locale_compare(a.name.as_deref().unwrap_or(""), b.name.as_deref().unwrap_or(""))
}

#[cfg(test)]
mod tests {
    use super::*;
    fn it(e: &str, n: &str) -> StabilityItem { StabilityItem { equipment: Some(e.into()), name: Some(n.into()) } }
    #[test]
    fn ported_ts_cases() {
        let r = |e| stability_rank(Some(e));
        assert!(r("machine") > r("cable") && r("cable") > r("dumbbell") && r("dumbbell") > r("barbell") && r("barbell") > r("bodyweight"));
        assert_eq!(stability_rank(None), 2);
        assert_eq!(stability_rank(Some("zzz")), 2);
        let mut l = vec![it("barbell", "Squat"), it("machine", "Leg press"), it("dumbbell", "Lunge"), it("dumbbell", "Goblet")];
        l.sort_by(|a, b| compare_by_stability(a, b).cmp(&0));
        let names: Vec<_> = l.iter().map(|x| x.name.clone().unwrap_or_default()).collect();
        assert_eq!(names, ["Leg press", "Goblet", "Lunge", "Squat"]);
    }
    #[test]
    fn locale_basics() {
        assert_eq!(locale_compare("a", "B"), -1);
        assert_eq!(locale_compare("a", "A"), -1);
        assert_eq!(locale_compare("x", "x"), 0);
    }
}
