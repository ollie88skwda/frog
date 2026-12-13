//! Time zones. TS used the runtime's local zone (`new Date(ms).getHours()`, `setHours(0,0,0,0)`);
//! Rust takes an explicit zone: a fixed UTC offset (`Tz::fixed`, what the coach's `prefs.tzOffsetMin`
//! means) or an IANA id (`Tz::iana`, DST-correct via chrono-tz).
use chrono::{Offset, TimeZone};

pub const DAY_MS: i64 = 86_400_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Tz {
    /// Minutes east of UTC; no DST.
    Fixed(i64),
    Iana(chrono_tz::Tz),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UnknownTz(pub String);
impl std::fmt::Display for UnknownTz {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "unknown IANA time zone id {:?}", self.0)
    }
}
impl std::error::Error for UnknownTz {}

impl Default for Tz {
    fn default() -> Self {
        Tz::Fixed(0)
    }
}

impl Tz {
    pub fn utc() -> Tz {
        Tz::Fixed(0)
    }
    pub fn fixed(offset_min: i64) -> Tz {
        Tz::Fixed(offset_min)
    }
    pub fn iana(id: &str) -> Result<Tz, UnknownTz> {
        id.parse::<chrono_tz::Tz>().map(Tz::Iana).map_err(|_| UnknownTz(id.to_string()))
    }

    /// UTC offset in minutes (east positive) in effect at the UTC instant `ms`.
    pub fn offset_min_at(&self, ms: i64) -> i64 {
        match self {
            Tz::Fixed(m) => *m,
            Tz::Iana(z) => {
                let secs = ms.div_euclid(1000);
                match chrono::DateTime::from_timestamp(secs, 0) {
                    Some(dt) => i64::from(z.offset_from_utc_datetime(&dt.naive_utc()).fix().local_minus_utc()) / 60,
                    None => 0,
                }
            }
        }
    }

    /// Wall-clock ms (as if UTC) for a UTC instant.
    pub fn local_ms(&self, ms: i64) -> i64 {
        ms + self.offset_min_at(ms) * 60_000
    }

    /// Days since 1970-01-01 of the local calendar day containing `ms`.
    pub fn local_day(&self, ms: i64) -> i64 {
        self.local_ms(ms).div_euclid(DAY_MS)
    }

    /// Minutes after local midnight.
    pub fn minute_of_day(&self, ms: i64) -> i64 {
        self.local_ms(ms).rem_euclid(DAY_MS) / 60_000
    }

    /// UTC instant of local midnight starting local day `day` (JS `setHours(0,0,0,0)`):
    /// ambiguous (fall-back) -> first occurrence; skipped (spring-forward midnight) -> first valid instant after.
    pub fn start_of_day(&self, day: i64) -> i64 {
        let local = day * DAY_MS;
        match self {
            Tz::Fixed(m) => local - m * 60_000,
            Tz::Iana(_) => {
                // Candidate offsets around the day: the offset before and after any transition within +-1 day.
                let o_before = self.offset_min_at(local - DAY_MS);
                let o_after = self.offset_min_at(local + DAY_MS);
                let a = local - o_before * 60_000;
                let b = local - o_after * 60_000;
                let valid = |u: i64| self.local_ms(u) == local;
                match (valid(a), valid(b)) {
                    (true, true) => a.min(b),
                    (true, false) => a,
                    (false, true) => b,
                    // Local midnight does not exist: the pre-transition offset lands just after the gap.
                    (false, false) => a.max(b),
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const H: i64 = 3_600_000;
    #[test]
    fn ny_spring_forward_day_is_23h() {
        let ny = Tz::iana("America/New_York").unwrap();
        let d = ny.local_day(1_772_971_200_000); // 2026-03-08
        assert_eq!(ny.start_of_day(d + 1) - ny.start_of_day(d), 23 * H);
    }
    #[test]
    fn berlin_fall_back_day_is_25h() {
        let b = Tz::iana("Europe/Berlin").unwrap();
        let d = b.local_day(1_792_929_600_000); // 2026-10-25
        assert_eq!(b.start_of_day(d + 1) - b.start_of_day(d), 25 * H);
    }
    #[test]
    fn unknown_id_errors() {
        assert!(Tz::iana("Mars/Olympus").is_err());
    }
}
