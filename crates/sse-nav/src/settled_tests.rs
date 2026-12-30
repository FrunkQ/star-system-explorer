//! A bisection that stops once it has settled answers as one that runs every
//! step, to the bit (`kepler::settled`).

use crate::kepler::settled;

fn bisect(steps: u32, stop: bool, ends: (f64, f64), high: impl Fn(f64) -> bool) -> [u64; 3] {
    let (mut lo, mut hi) = ends;
    let mut taken = 0;
    for _ in 0..steps {
        let mid = 0.5 * (lo + hi);
        if stop && settled(mid, lo, hi) {
            break;
        }
        taken += 1;
        if high(mid) {
            hi = mid;
        } else {
            lo = mid;
        }
    }
    // What `lambert` reads (the middle) and what `powered_pass` reads (the low end).
    [(0.5 * (lo + hi)).to_bits(), lo.to_bits(), taken]
}

#[test]
fn stopping_a_settled_bisection_changes_no_bit() {
    let draws = sse_core::Draws::new(
        sse_core::Seed::from_text("settled"),
        sse_core::Address::universe("settled").unwrap(),
        sse_core::Stream::new("test.settled.v1").unwrap(),
    );
    let (mut stopped, mut ran_out) = (0, 0);
    for i in 0..20_000_u64 {
        let u = |k: u64| draws.unit(i * 8 + k);
        // Lambert's own span about nought, and a pass's from one radius to thousands.
        let (lo, hi) = if i % 2 == 0 {
            (-40.0 * (1.0 + 1.0e3 * u(0)), 39.4)
        } else {
            (6.0e6 * (0.1 + u(0)), 6.0e9 * (0.1 + u(1)))
        };
        let root = match i % 10 {
            0 => 0.0,
            1 => lo,
            2 => hi,
            3 => lo - 1.0,
            4 => hi + 1.0,
            5 => f64::NAN,
            _ => lo + (hi - lo) * u(2),
        };
        let high = |x: f64| x > root;
        let full = bisect(200, false, (lo, hi), high);
        let short = bisect(200, true, (lo, hi), high);
        assert_eq!(full[0], short[0], "case {i}: {lo} to {hi}, root {root}");
        // `powered_pass` reads the low end, having tested both ends first.
        if !high(lo) && high(hi) {
            assert_eq!(full[1], short[1], "case {i}: {lo} to {hi}, root {root}");
        }
        if short[2] < 200 {
            stopped += 1;
        } else {
            ran_out += 1;
        }
    }
    // Most settle; one closing on nought never does, and runs every step.
    assert!(stopped > 15_000 && ran_out > 0, "{stopped} {ran_out}");
}
