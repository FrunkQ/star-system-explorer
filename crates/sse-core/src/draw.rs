//! Keyed draws (H5.3): every random number is a pure function of
//! `(universe seed, address, stream name, counter)`. There is no generator
//! object to share or advance, so the order in which anything is resolved can
//! never change a result.
//!
//! Algorithm `sse.draw.v2` (pinned; docs/adr/0004-keyed-draws.md). One rule:
//! **SHA-256 names a thing, an integer mix fills its field.**
//! - The key: `SHA-256(len(domain) ‖ "sse.draw.v2" ‖ seed[32] ‖ len(address) ‖
//!   address text below the universe root ([`keyed_text`]) ‖ len(stream) ‖
//!   stream)`, every `len` a u64 big-endian byte
//!   count; `k0` and `k1` are its first and second 8 bytes, big-endian. Worked
//!   out once per `Draws`, so the length prefixes still make collisions between
//!   (address, stream) pairs impossible by construction.
//! - The draw: `u64(i) = mix64(mix64(i ^ k1) ^ k0)`, where `mix64` is
//!   SplitMix64's finaliser (Steele, Lea and Flood 2014). Both steps are
//!   bijections, so no two counters of one stream ever give the same number.
//!   Integer-only, so identical on every target, and about a hundred times
//!   cheaper than one SHA-256 per number (speed audit item 3, 6 Dec 2026).
//!
//! `v1` (one SHA-256 per counter) is gone, not kept beside it: SSE4 keeps no
//! backward compatibility for its own universes (Alex, 2 Dec 2026).
//!
//! The 32-bit lane ([`lane32`]) is the second and only other draw family: the
//! whole-number place hash a GPU shader must repeat bit for bit.

use crate::address::Address;
use crate::hash::Hasher;
use serde::{Deserialize, Serialize};
use std::fmt;

pub const DRAW_ALGORITHM: &str = "sse.draw.v2";

/// The universe's master seed (32 bytes). Made from any text with [`Seed::from_text`].
#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Debug, Serialize, Deserialize)]
pub struct Seed(pub crate::hash::ContentHash);

impl Seed {
    /// A seed from user text (what a GM types). SHA-256 of "sse.seed.v1:" + text.
    pub fn from_text(text: &str) -> Self {
        let mut h = Hasher::new("sse.seed.v1");
        h.update(text.as_bytes());
        Seed(h.finish())
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct StreamError(pub String);
impl fmt::Display for StreamError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(
            f,
            "stream name {:?} must look like `name.parts.v<N>`",
            self.0
        )
    }
}
impl std::error::Error for StreamError {}

/// A stream name such as `planets.count.v1`. The trailing version lets a pack
/// change an algorithm without silently changing old universes.
#[derive(Clone, PartialEq, Eq, PartialOrd, Ord, Hash, Debug, Serialize, Deserialize)]
#[serde(try_from = "String", into = "String")]
pub struct Stream(String);

impl Stream {
    pub fn new(s: &str) -> Result<Self, StreamError> {
        let parts: Vec<&str> = s.split('.').collect();
        let ok_part = |p: &&str| {
            !p.is_empty()
                && p.bytes()
                    .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'_')
        };
        let ver = parts
            .last()
            .and_then(|v| v.strip_prefix('v'))
            .filter(|n| !n.is_empty() && n.bytes().all(|c| c.is_ascii_digit()));
        if parts.len() < 2 || ver.is_none() || !parts.iter().all(ok_part) {
            return Err(StreamError(s.into()));
        }
        Ok(Stream(s.into()))
    }
    pub fn as_str(&self) -> &str {
        &self.0
    }
}
impl TryFrom<String> for Stream {
    type Error = StreamError;
    fn try_from(s: String) -> Result<Self, StreamError> {
        Stream::new(&s)
    }
}
impl From<Stream> for String {
    fn from(s: Stream) -> String {
        s.0
    }
}

/// SplitMix64's finaliser (Steele, Lea and Flood 2014): the one 64-bit integer
/// mix. A bijection on u64, integer-only, the same on every machine.
#[inline]
pub fn mix64(mut z: u64) -> u64 {
    z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
    z ^ (z >> 31)
}

/// Fold three whole numbers (a node's path, a slot, a sub-slot) into one draw
/// counter below 2^60, so `normal`'s `2i + 1` stays in range.
#[inline]
pub fn counter3(a: u64, b: u64, c: u64) -> u64 {
    mix64(
        a.wrapping_mul(0x9e37_79b9_7f4a_7c15)
            .wrapping_add(b.wrapping_mul(0xc2b2_ae3d_27d4_eb4f))
            .wrapping_add(c.wrapping_mul(0x1656_67b1_9e37_79f9)),
    ) & ((1u64 << 60) - 1)
}

/// The address text a draw is keyed on: everything below the universe root
/// (`u:kestrel/sys:3/p:1` is keyed as `sys:3/p:1`; the root itself as the empty
/// text). The seed is a universe's identity and its id only a label, so a
/// campaign re-rooted under a new id keeps every draw (launch review 3.2,
/// Alex 7 Dec 2026).
pub fn keyed_text(address: &Address) -> String {
    let t = address.to_string();
    match t.split_once('/') {
        Some((_, below)) => below.to_string(),
        None => String::new(),
    }
}

/// The key of one (seed, address, stream): the only SHA-256 a field costs.
fn key_of(seed: &Seed, address: &Address, stream: &Stream) -> (u64, u64) {
    let a = keyed_text(address);
    let mut h = Hasher::new(DRAW_ALGORITHM);
    h.update(&seed.0 .0)
        .update(&(a.len() as u64).to_be_bytes())
        .update(a.as_bytes())
        .update(&(stream.0.len() as u64).to_be_bytes())
        .update(stream.0.as_bytes());
    let d = h.finish().0;
    (
        u64::from_be_bytes(d[..8].try_into().unwrap()),
        u64::from_be_bytes(d[8..16].try_into().unwrap()),
    )
}

/// The field's number at one counter.
#[inline]
fn fill(k0: u64, k1: u64, counter: u64) -> u64 {
    mix64(mix64(counter ^ k1) ^ k0)
}

/// The raw draw. Costs one SHA-256: a caller drawing more than one number from
/// the same (seed, address, stream) holds a [`Draws`] instead.
pub fn draw(seed: &Seed, address: &Address, stream: &Stream, counter: u64) -> u64 {
    let (k0, k1) = key_of(seed, address, stream);
    fill(k0, k1, counter)
}

/// Draws for one (seed, address, stream). Indexed, not stateful: `unit(5)`
/// is the same whether or not `unit(0..5)` were ever asked for.
#[derive(Clone)]
pub struct Draws {
    seed: Seed,
    address: Address,
    stream: Stream,
    /// The field's key, from one SHA-256 of everything but the counter.
    k0: u64,
    k1: u64,
}

impl fmt::Debug for Draws {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("Draws")
            .field("seed", &self.seed)
            .field("address", &self.address)
            .field("stream", &self.stream)
            .finish()
    }
}

impl Draws {
    pub fn new(seed: Seed, address: Address, stream: Stream) -> Self {
        let (k0, k1) = key_of(&seed, &address, &stream);
        Draws {
            seed,
            address,
            stream,
            k0,
            k1,
        }
    }
    #[inline]
    fn at(&self, counter: u64) -> u64 {
        fill(self.k0, self.k1, counter)
    }
    pub fn u64(&self, i: u64) -> u64 {
        self.at(i)
    }
    /// Uniform in [0, 1), exact from the top 53 bits.
    pub fn unit(&self, i: u64) -> f64 {
        (self.u64(i) >> 11) as f64 * (1.0 / (1u64 << 53) as f64)
    }
    /// Uniform in [lo, hi).
    pub fn uniform(&self, i: u64, lo: f64, hi: f64) -> f64 {
        lo + (hi - lo) * self.unit(i)
    }
    /// Uniform integer in [0, n) without modulo bias (Lemire's method; the
    /// rare retry uses counters `i + k * 2^32`, still a pure function of `i`).
    pub fn below(&self, i: u64, n: u64) -> u64 {
        assert!(n > 0);
        let mut k: u64 = 0;
        loop {
            let x = self.at(i.wrapping_add(k << 32));
            let m = (x as u128) * (n as u128);
            let low = m as u64;
            if low >= n.wrapping_neg() % n {
                return (m >> 64) as u64;
            }
            k += 1;
        }
    }
    /// Standard normal from draws `2i` and `2i+1` (Box-Muller, pinned maths).
    pub fn normal(&self, i: u64) -> f64 {
        let u1 = 1.0 - self.unit(2 * i); // (0, 1]
        let u2 = self.unit(2 * i + 1);
        crate::math::sqrt(-2.0 * crate::math::ln(u1)) * crate::math::cos(crate::math::TAU * u2)
    }
    /// A direction drawn evenly over the sphere, from normals `i` to `i + 2`.
    pub fn direction(&self, i: u64) -> [f64; 3] {
        crate::sphere::unit([self.normal(i), self.normal(i + 1), self.normal(i + 2)])
    }
    /// How many of a thing there are where `mean` are expected (Poisson).
    /// Below a mean of 30 it is read off `unit(i)` ([`poisson`], at most
    /// 400); from 30 up it is a bell curve from `normal(i)`, rounded.
    pub fn poisson(&self, i: u64, mean: f64) -> u64 {
        if mean <= 0.0 {
            0
        } else if mean < 30.0 {
            poisson(mean, self.unit(i), 400)
        } else {
            crate::math::round(mean + crate::math::sqrt(mean) * self.normal(i)).max(0.0) as u64
        }
    }
}

/// The Poisson count a uniform draw `u` in [0, 1) falls at where `mean` are
/// expected, at most `cap` (the cumulative chance turned round, one step a
/// count). For small means: past about 700 the chance of none is no longer a
/// number, and the answer is `cap`.
pub fn poisson(mean: f64, u: f64, cap: u64) -> u64 {
    let mut p = crate::math::exp(-mean);
    let mut c = p;
    let mut k = 0;
    while u > c && k < cap {
        k += 1;
        p *= mean / k as f64;
        c += p;
    }
    k
}

/// The 32-bit lane: the whole-number place hash shared by the kernel and the
/// GPU (ground design 3, "keyed to place by integers"; the collapse engine's
/// `place32` key family).
///
/// Every drawn thing below the fact floor is seeded from the body's address
/// and its own cell numbers on the cube face, hashed with 32-bit wrapping
/// multiplies and xor-shifts only, so a WGSL shader and this processor give
/// the same bits. The mixer is Wellons's lowbias32 (2018, public domain);
/// the seed is FNV-1a 32 of the body address. The renderer's copy is
/// `packages/renderer/src/place-noise.ts` (GU2); the test vectors in
/// `sse-surface`'s `the_place_hash_matches_its_vectors` hold the two to the
/// same numbers.
///
/// A unit number in [0, 1) takes the top 24 bits, so it is exact in a
/// shader's 32-bit float too.
pub mod lane32 {
    /// Wellons's lowbias32 mixer.
    pub fn mix(mut x: u32) -> u32 {
        x ^= x >> 16;
        x = x.wrapping_mul(0x7feb_352d);
        x ^= x >> 15;
        x = x.wrapping_mul(0x846c_a68b);
        x ^= x >> 16;
        x
    }

    /// FNV-1a 32 of a text (the body address).
    pub fn fnv1a32(text: &str) -> u32 {
        let mut h: u32 = 0x811c_9dc5;
        for b in text.bytes() {
            h ^= b as u32;
            h = h.wrapping_mul(0x0100_0193);
        }
        h
    }

    /// Fold a key of whole numbers into one hash: `mix(seed ^ 0x9e3779b9)`,
    /// then `mix(h ^ n)` for each number in order.
    pub fn fold(seed: u32, key: &[u32]) -> u32 {
        let mut h = mix(seed ^ 0x9e37_79b9);
        for &n in key {
            h = mix(h ^ n);
        }
        h
    }

    /// A unit number in [0, 1) from a hash's top 24 bits.
    pub fn unit(h: u32) -> f64 {
        (h >> 8) as f64 / 16_777_216.0
    }

    /// The lane's seed for one thing in one universe: FNV-1a 32 of the
    /// address below the universe root ([`super::keyed_text`]), folded with
    /// the universe seed's first two words. So place detail follows the seed
    /// (a universe's identity), never the id (its label).
    pub fn place_seed(seed: &super::Seed, address: &super::Address) -> u32 {
        let w = |i: usize| u32::from_be_bytes(seed.0 .0[i..i + 4].try_into().expect("4 bytes"));
        fold(fnv1a32(&super::keyed_text(address)), &[w(0), w(4)])
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use proptest::prelude::*;

    fn addr(n: u64) -> Address {
        Address::universe("t").unwrap().child("sys", n).unwrap()
    }

    #[test]
    fn a_draws_object_gives_the_free_function_s_values() {
        let (seed, a, st) = (
            Seed::from_text("tarn"),
            addr(7),
            Stream::new("x.v1").unwrap(),
        );
        let d = Draws::new(seed, a.clone(), st.clone());
        for i in [0, 1, 7, 1 << 40, u64::MAX] {
            assert_eq!(d.u64(i), draw(&seed, &a, &st, i));
        }
    }

    #[test]
    fn the_universe_id_is_a_label_and_the_seed_its_identity() {
        // Launch review 3.2: a campaign re-rooted under a new id keeps every
        // draw; a new seed changes them.
        let st = Stream::new("planets.count.v1").unwrap();
        let at = |root: &str| Address::universe(root).unwrap().child("sys", 3).unwrap();
        let s = Seed::from_text("tarn");
        assert_eq!(keyed_text(&at("kestrel")), "sys:3");
        assert_eq!(keyed_text(&Address::universe("kestrel").unwrap()), "");
        assert_eq!(
            draw(&s, &at("kestrel"), &st, 0),
            draw(&s, &at("c7f2q"), &st, 0)
        );
        assert_ne!(
            draw(&s, &at("kestrel"), &st, 0),
            draw(&Seed::from_text("tarn2"), &at("kestrel"), &st, 0)
        );
        // Below the root the address still keys: two systems differ.
        let other = Address::universe("kestrel")
            .unwrap()
            .child("sys", 4)
            .unwrap();
        assert_ne!(draw(&s, &at("kestrel"), &st, 0), draw(&s, &other, &st, 0));
    }

    #[test]
    fn golden_values_are_stable() {
        let d = Draws::new(
            Seed::from_text("tarn"),
            addr(7),
            Stream::new("planets.count.v1").unwrap(),
        );
        // If these change, every universe changes: never edit without a new algorithm version.
        assert_eq!(d.u64(0), GOLDEN_U64_0, "{:#x}", d.u64(0));
        assert_eq!(d.below(1, 10), GOLDEN_BELOW_1_10);
        assert_eq!(d.below(2, 1_000_000), d.below(2, 1_000_000));
    }
    const GOLDEN_U64_0: u64 = 0x409f_0ed9_172f_bed1;
    const GOLDEN_BELOW_1_10: u64 = 9;

    #[test]
    fn counts_and_directions_are_drawn_fairly() {
        let d = Draws::new(
            Seed::from_text("tarn"),
            addr(7),
            Stream::new("counts.v1").unwrap(),
        );
        let n = 20_000u64;
        // A Poisson count's mean and variance are both the mean asked for,
        // on both sides of the change of method at 30.
        for mean in [0.3, 4.0, 29.0, 31.0, 200.0] {
            let xs: Vec<f64> = (0..n).map(|i| d.poisson(i, mean) as f64).collect();
            let mu = xs.iter().sum::<f64>() / n as f64;
            let var = xs.iter().map(|x| (x - mu) * (x - mu)).sum::<f64>() / n as f64;
            let sd = (mean / n as f64).sqrt();
            assert!((mu - mean).abs() < 5.0 * sd, "{mean}: {mu}");
            assert!((var / mean - 1.0).abs() < 0.08, "{mean}: {var}");
        }
        assert_eq!((d.poisson(0, 0.0), d.poisson(0, -1.0)), (0, 0));
        assert_eq!((poisson(2.0, 0.0, 9), poisson(900.0, 0.5, 9)), (0, 9));
        // Directions favour no axis.
        let mut s = [0.0; 3];
        for i in 0..n {
            let v = d.direction(3 * i);
            assert!((crate::sphere::dot(v, v) - 1.0).abs() < 1e-14);
            for k in 0..3 {
                s[k] += v[k] * v[k] / n as f64;
            }
        }
        assert!(s.iter().all(|x| (x - 1.0 / 3.0).abs() < 0.01), "{s:?}");
    }

    #[test]
    fn the_place_lane_keeps_its_bits() {
        // lane32 moved here from sse-surface bit for bit: the renderer's shader
        // copy (place-noise.ts) is held to these by sse-surface's vectors too.
        assert_eq!(lane32::mix(0), 0);
        assert_eq!(lane32::fnv1a32(""), 0x811c_9dc5);
        assert_eq!(lane32::unit(u32::MAX), 16_777_215.0 / 16_777_216.0);
    }

    /// The statistical gates, written against any 64-bit field so a bad one can
    /// be shown to fail them (the gates are trusted only after going red).
    mod quality {
        /// Chi-square of the top 8 bits over 256 bins and, per bit, how far
        /// its frequency is from a half (in standard deviations).
        pub fn spread(f: &dyn Fn(u64) -> u64, n: u64) -> (f64, f64) {
            let mut bins = [0u64; 256];
            let mut ones = [0u64; 64];
            for i in 0..n {
                let x = f(i);
                bins[(x >> 56) as usize] += 1;
                for (b, o) in ones.iter_mut().enumerate() {
                    *o += (x >> b) & 1;
                }
            }
            let e = n as f64 / 256.0;
            let chi = bins
                .iter()
                .map(|&c| (c as f64 - e) * (c as f64 - e) / e)
                .sum();
            let sd = (n as f64 * 0.25).sqrt();
            let worst = ones
                .iter()
                .map(|&o| (o as f64 - n as f64 / 2.0).abs() / sd)
                .fold(0.0, f64::max);
            (chi, worst)
        }
        /// No lattice: neighbouring counters must not move together. The
        /// correlation of unit(i) with unit(i + lag), worst over a few lags,
        /// and the worst bit-flip bias when one counter bit flips (avalanche).
        pub fn independence(f: &dyn Fn(u64) -> u64, n: u64) -> (f64, f64) {
            let u = |x: u64| (x >> 11) as f64 / (1u64 << 53) as f64 - 0.5;
            let mut worst_r: f64 = 0.0;
            for lag in [1u64, 2, 3, 64, 1 << 20] {
                let (mut sxy, mut sxx) = (0.0, 0.0);
                for i in 0..n {
                    let (a, b) = (u(f(i)), u(f(i + lag)));
                    sxy += a * b;
                    sxx += a * a;
                }
                worst_r = worst_r.max((sxy / sxx).abs());
            }
            let mut flips = [[0u64; 64]; 16];
            let m = n;
            for i in 0..m {
                let base = f(i * 7919);
                for (k, row) in flips.iter_mut().enumerate() {
                    let d = base ^ f((i * 7919) ^ (1 << k));
                    for (b, c) in row.iter_mut().enumerate() {
                        *c += (d >> b) & 1;
                    }
                }
            }
            let worst_flip = flips
                .iter()
                .flatten()
                .map(|&c| (c as f64 / m as f64 - 0.5).abs())
                .fold(0.0, f64::max);
            (worst_r, worst_flip)
        }
        /// The gate itself: true when a field passes all four.
        pub fn passes(f: &dyn Fn(u64) -> u64) -> bool {
            let n = 1 << 16;
            let (chi, bit) = spread(f, n);
            let (r, flip) = independence(f, n);
            // chi-square with 255 degrees of freedom: 99.99% below about 350.
            // 5 sd on a bit; |r| below 0.02 (about 5 sd at n = 65,536);
            // a flipped counter bit flips each output bit 50% +- 1.2% (about
            // 6 sd over 1,024 bit pairs).
            chi < 350.0 && bit < 5.0 && r < 0.02 && flip < 0.012
        }
    }

    #[test]
    fn the_field_draw_passes_the_quality_gates() {
        for (text, a, s) in [
            ("tarn", 7, "planets.count.v1"),
            ("x", 0, "a.v1"),
            ("", 99, "w.z.v3"),
        ] {
            let d = Draws::new(Seed::from_text(text), addr(a), Stream::new(s).unwrap());
            assert!(quality::passes(&|i| d.u64(i)), "{text} {a} {s}");
        }
    }

    #[test]
    fn the_quality_gates_catch_bad_fields() {
        // Each of these is a plausible mistake; every one must fail the gate.
        let (k0, k1) = (0x1234_5678_9abc_def0u64, 0x0fed_cba9_8765_4321u64);
        type Field = Box<dyn Fn(u64) -> u64>;
        let bad: [(&str, Field); 5] = [
            ("counter plus key", Box::new(move |i| i.wrapping_add(k0))),
            (
                "one multiply",
                Box::new(move |i| (i ^ k1).wrapping_mul(0x9e37_79b9_7f4a_7c15)),
            ),
            (
                "half a finaliser",
                Box::new(move |i| {
                    let z = i ^ k1;
                    (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9)
                }),
            ),
            (
                "low half only",
                Box::new(move |i| mix64(i ^ k1) & 0xffff_ffff),
            ),
            ("key xor after", Box::new(move |i| (i ^ k1) ^ k0)),
        ];
        for (name, f) in bad.iter() {
            assert!(
                !quality::passes(f.as_ref()),
                "the gate let `{name}` through"
            );
        }
        assert!(quality::passes(&|i| fill(k0, k1, i)));
    }

    #[test]
    fn streams_of_one_address_do_not_track_each_other() {
        // Two streams (and two neighbouring addresses) must not be offsets of
        // one sequence: no counter of one equals the same counter of the other.
        let seed = Seed::from_text("pairs");
        let a = Draws::new(seed, addr(1), Stream::new("a.v1").unwrap());
        let b = Draws::new(seed, addr(1), Stream::new("b.v1").unwrap());
        let c = Draws::new(seed, addr(2), Stream::new("a.v1").unwrap());
        let mut r = (0.0, 0.0, 0.0);
        let u = |x: u64| (x >> 11) as f64 / (1u64 << 53) as f64 - 0.5;
        for i in 0..65_536 {
            r.0 += u(a.u64(i)) * u(b.u64(i));
            r.1 += u(a.u64(i)) * u(c.u64(i));
            r.2 += u(a.u64(i)) * u(a.u64(i));
            assert_ne!(a.u64(i), b.u64(i));
        }
        assert!(
            (r.0 / r.2).abs() < 0.02 && (r.1 / r.2).abs() < 0.02,
            "{r:?}"
        );
    }

    #[test]
    fn stream_names_need_versions() {
        for ok in ["planets.count.v1", "a.v10", "stars.decor_2.v3"] {
            assert!(Stream::new(ok).is_ok(), "{ok}");
        }
        for bad in [
            "planets",
            "planets.count",
            "planets.v",
            "Planets.v1",
            "a..v1",
            "a.v1x",
            ".v1",
        ] {
            assert!(Stream::new(bad).is_err(), "{bad}");
        }
    }

    proptest! {
        #[test]
        fn independent_of_call_order(keys in proptest::collection::vec((0u64..50, 0u64..3, 0u64..100), 1..40), rot in 0usize..40) {
            let seed = Seed::from_text("order");
            let streams = ["a.v1", "b.v1", "c.v2"].map(|s| Stream::new(s).unwrap());
            let f = |(a, s, c): (u64, u64, u64)| draw(&seed, &addr(a), &streams[s as usize], c);
            let forward: Vec<u64> = keys.iter().copied().map(f).collect();
            let mut shuffled: Vec<(usize, (u64, u64, u64))> = keys.iter().copied().enumerate().collect();
            let len = shuffled.len();
            shuffled.rotate_left(rot % len);
            shuffled.reverse();
            for (i, k) in shuffled {
                prop_assert_eq!(f(k), forward[i]);
            }
        }

        #[test]
        fn adding_a_stream_changes_nothing_else(c in 0u64..1000) {
            let seed = Seed::from_text("x");
            let planets = Draws::new(seed, addr(1), Stream::new("planets.count.v1").unwrap());
            let before = planets.u64(c);
            let _decor = Draws::new(seed, addr(1), Stream::new("stars.decor.v1").unwrap()).u64(c);
            prop_assert_eq!(planets.u64(c), before);
        }

        #[test]
        fn ranges_hold(i in 0u64..10_000, n in 1u64..1_000_000) {
            let d = Draws::new(Seed::from_text("r"), addr(2), Stream::new("r.v1").unwrap());
            let u = d.unit(i);
            prop_assert!((0.0..1.0).contains(&u));
            prop_assert!(d.below(i, n) < n);
            prop_assert!(d.normal(i).is_finite());
        }
    }
}
