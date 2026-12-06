//! GU3: the whole-number place hash shared by the kernel and the GPU bake
//! (ground design 3, "keyed to place by integers").
//!
//! Every drawn thing below the fact floor is seeded from the body's address
//! and its own cell numbers on the cube face, hashed with 32-bit wrapping
//! multiplies and xor-shifts only, so a WGSL shader and this processor give
//! the same bits. The mixer is Wellons's lowbias32 (2018, public domain);
//! the seed is FNV-1a 32 of the body address. The renderer's copy is
//! `packages/renderer/src/place-noise.ts` (GU2); the test vectors in
//! `place_hash_tests` hold the two to the same numbers.
//!
//! A unit number in [0, 1) takes the top 24 bits, so it is exact in a
//! shader's 32-bit float too.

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
