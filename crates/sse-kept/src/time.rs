//! Time enters a record in one form only: a snapped date (design 3.3).
//!
//! The ladder is powers of two seconds: rung `n` is 2^n s, n from 0 to 62.
//! Each rung divides the next, so grains nest. Its zero is the universe's
//! present, so a campaign that starts at the present starts on the edge of
//! every grain. Snapping is whole-number arithmetic, never a float.

use serde::Serialize;

/// The highest rung: 2^62 s, about 146 Gyr.
pub const TOP_RUNG: u8 = 62;

/// Rung `n` in seconds (n past [`TOP_RUNG`] is the top rung).
pub fn rung_seconds(n: u8) -> i64 {
    1i64 << n.min(TOP_RUNG)
}

/// The largest rung no longer than `seconds`: a stage's grain is
/// `rung_at_most(fraction * tau)`. Less than a second (or not a number) is
/// rung 0, one second.
pub fn rung_at_most(seconds: f64) -> u8 {
    if seconds.is_nan() || seconds < 2.0 {
        return 0;
    }
    let mut n = 0u8;
    while n < TOP_RUNG && ((1u64 << (n + 1)) as f64) <= seconds {
        n += 1;
    }
    n
}

/// A date snapped to the start of its grain. Only [`snap`] makes one, so a
/// stage that takes a `Snapped` cannot be handed the unsnapped date.
#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Debug, Serialize)]
pub struct Snapped {
    at_s: i64,
    rung: u8,
}

impl Snapped {
    /// The snapped date, seconds on the campaign clock.
    pub fn at_s(&self) -> i64 {
        self.at_s
    }

    /// The rung it was snapped to.
    pub fn rung(&self) -> u8 {
        self.rung
    }

    /// The next grain edge: the answer for this snapped date is good until
    /// then (design 3.6, "good until"). Saturates at the end of the clock.
    pub fn until_s(&self) -> i64 {
        self.at_s.saturating_add(rung_seconds(self.rung))
    }
}

/// Snap `at_s` to the latest edge at or before it of rung `rung`, counting
/// edges from `zero_s` (the universe's present) on either side.
pub fn snap(at_s: i64, rung: u8, zero_s: i64) -> Snapped {
    let rung = rung.min(TOP_RUNG);
    let g = rung_seconds(rung) as i128;
    let off = at_s as i128 - zero_s as i128;
    let edge = zero_s as i128 + off.div_euclid(g) * g;
    let at_s = edge.clamp(i64::MIN as i128, i64::MAX as i128) as i64;
    Snapped { at_s, rung }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rungs_nest_and_snap_either_side_of_the_present() {
        let zero = 1_000_000;
        // The present is on every edge.
        for n in [0, 10, 25, 44, TOP_RUNG] {
            assert_eq!(snap(zero, n, zero).at_s(), zero);
        }
        // Before the present snaps further back, never towards it.
        assert_eq!(snap(zero - 1, 4, zero).at_s(), zero - 16);
        assert_eq!(snap(zero + 17, 4, zero).at_s(), zero + 16);
        assert_eq!(snap(zero + 17, 4, zero).until_s(), zero + 32);
        // Snapping fine then coarse is snapping coarse.
        for at in [-123_456_789i64, -1, 0, 7, 99_999_999_999] {
            let fine = snap(at, 10, zero).at_s();
            assert_eq!(snap(fine, 20, zero), snap(at, 20, zero), "{at}");
        }
        // The ends of the clock do not overflow.
        let s = snap(i64::MIN, TOP_RUNG, i64::MAX);
        assert!(s.at_s() <= i64::MIN / 2 + rung_seconds(TOP_RUNG));
        assert_eq!(snap(i64::MAX, 3, 0).until_s(), i64::MAX);
    }

    #[test]
    fn the_grain_is_the_largest_rung_not_past_the_time_asked() {
        assert_eq!(rung_at_most(0.3), 0);
        assert_eq!(rung_at_most(f64::NAN), 0);
        assert_eq!(rung_at_most(2.0), 1);
        assert_eq!(rung_at_most(3.9), 1);
        assert_eq!(rung_at_most(4.0), 2);
        // A year is between rungs 24 and 25.
        assert_eq!(rung_at_most(31_557_600.0), 24);
        assert_eq!(rung_at_most(f64::INFINITY), TOP_RUNG);
    }
}
