//! Exponential backoff with jitter: 1 s, 2 s, 4 s ... capped at 5 min, reset on success.

pub struct Backoff {
    attempt: u32,
    base_ms: u64,
    cap_ms: u64,
    rng: u64,
}

impl Backoff {
    pub fn new(seed: u64) -> Self {
        Self { attempt: 0, base_ms: 1_000, cap_ms: 300_000, rng: seed | 1 }
    }
    fn rand01(&mut self) -> f64 {
        self.rng ^= self.rng << 13;
        self.rng ^= self.rng >> 7;
        self.rng ^= self.rng << 17;
        (self.rng >> 11) as f64 / (1u64 << 53) as f64
    }
    /// Next delay; the nominal step doubles each call, jitter adds 0..25 %, never above the cap.
    pub fn next_delay_ms(&mut self) -> u64 {
        let nominal = self.base_ms.saturating_mul(1u64 << self.attempt.min(20)).min(self.cap_ms);
        self.attempt = self.attempt.saturating_add(1);
        let j = (nominal as f64 * 0.25 * self.rand01()) as u64;
        (nominal + j).min(self.cap_ms)
    }
    pub fn reset(&mut self) {
        self.attempt = 0;
    }
    pub fn attempts(&self) -> u32 {
        self.attempt
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn doubles_caps_resets() {
        let mut b = Backoff::new(7);
        let d: Vec<u64> = (0..12).map(|_| b.next_delay_ms()).collect();
        assert!((1000..=1250).contains(&d[0]) && (2000..=2500).contains(&d[1]) && (4000..=5000).contains(&d[2]));
        assert!(d.iter().all(|x| *x <= 300_000) && d[11] >= 300_000 - 1);
        b.reset();
        assert!(b.next_delay_ms() <= 1250);
    }
}
