//! Pinned maths (H3). Every transcendental function used on a deterministic
//! path goes through here, and here only calls `libm` (exact version pinned in
//! the workspace). `+ - * /` and `sqrt` are correctly rounded by IEEE 754 on
//! every target, so they are used directly. Rust never contracts `a*b+c` into
//! a fused multiply-add on its own, and the workspace forbids `mul_add`.
//!
//! Clippy (clippy.toml) rejects the std `f64::sin` family so nothing bypasses
//! this module by accident.

macro_rules! unary {
    ($($name:ident),* $(,)?) => { $(
        #[inline] pub fn $name(x: f64) -> f64 { libm::$name(x) }
    )* };
}
unary!(
    sin, cos, tan, asin, acos, atan, exp, exp2, expm1, log, log2, log10, log1p, cbrt, sinh, cosh,
    tanh, asinh, acosh, atanh, erf, erfc, tgamma
);

// Floor, ceiling, truncation and rounding are exact: their answer is a whole
// number the input already holds, so every correct implementation gives the
// same bits, as `sqrt` does. The std ones are one instruction in wasm
// (f64.floor, f64.ceil, f64.trunc) where libm's are software bit twiddling
// (GA2: libm's `round` was 8 % of a surface tile's build). Test
// `exact_rounding_matches_libm` holds them to libm's answers.

/// Largest whole number not above `x`.
#[inline]
pub fn floor(x: f64) -> f64 {
    x.floor()
}
/// Smallest whole number not below `x`.
#[inline]
pub fn ceil(x: f64) -> f64 {
    x.ceil()
}
/// `x` with its fraction dropped (towards zero).
#[inline]
pub fn trunc(x: f64) -> f64 {
    x.trunc()
}
/// Nearest whole number, halves away from zero (C `round`, libm's). Built on
/// truncation: `x - trunc(x)` is exact, so no sum can carry a near-half over
/// (the `floor(x + 0.5)` fault).
#[inline]
pub fn round(x: f64) -> f64 {
    let t = x.trunc();
    if (x - t).abs() >= 0.5 {
        t + x.signum()
    } else {
        t
    }
}

/// Natural logarithm (alias of `log`, for readability in formulas).
#[inline]
pub fn ln(x: f64) -> f64 {
    libm::log(x)
}
#[inline]
pub fn pow(x: f64, y: f64) -> f64 {
    libm::pow(x, y)
}
#[inline]
pub fn atan2(y: f64, x: f64) -> f64 {
    libm::atan2(y, x)
}
#[inline]
pub fn hypot(x: f64, y: f64) -> f64 {
    libm::hypot(x, y)
}
#[inline]
pub fn fmod(x: f64, y: f64) -> f64 {
    libm::fmod(x, y)
}
/// Square root: IEEE correctly rounded on every target.
#[inline]
pub fn sqrt(x: f64) -> f64 {
    // The hardware square root: IEEE 754 requires it correctly rounded, so it
    // is bit for bit libm's on every target, and in wasm it is one instruction
    // (f64.sqrt) where libm's is a software loop.
    x.sqrt()
}

pub const PI: f64 = core::f64::consts::PI;
pub const TAU: f64 = core::f64::consts::TAU;

#[cfg(test)]
mod rounding_tests {
    /// GA2: the std floor, ceil and trunc and the truncation-built round
    /// give libm's bits on the awkward inputs (signed zeros, halves, the
    /// largest double below a half, the edges where the fraction runs out,
    /// infinities) and on a sweep of keyed values of every size.
    #[test]
    fn exact_rounding_matches_libm() {
        let mut xs: Vec<f64> = vec![
            0.0,
            -0.0,
            0.5,
            -0.5,
            1.5,
            -1.5,
            2.5,
            -2.5,
            0.499_999_999_999_999_94,
            -0.499_999_999_999_999_94,
            4_503_599_627_370_495.5,
            -4_503_599_627_370_495.5,
            4_503_599_627_370_497.0,
            2_251_799_813_685_248.5,
            9_007_199_254_740_993.0,
            1e300,
            -1e300,
            f64::MIN_POSITIVE,
            -f64::MIN_POSITIVE,
            5e-324,
            f64::MAX,
            f64::MIN,
            f64::INFINITY,
            f64::NEG_INFINITY,
        ];
        let mut h: u64 = 0x9e37_79b9_7f4a_7c15;
        for _ in 0..200_000 {
            h ^= h << 13;
            h ^= h >> 7;
            h ^= h << 17;
            let x = f64::from_bits(h);
            if x.is_finite() {
                xs.push(x);
            }
            // Values near whole numbers and halves, where rounding bites.
            let k = (h >> 11) as f64 / (1u64 << 53) as f64;
            let n = ((h >> 3) % 2_000_001) as f64 - 1_000_000.0;
            xs.push(n + k);
            xs.push(n + 0.5);
            xs.push(n * 0.25);
        }
        for x in xs {
            let bits = |f: fn(f64) -> f64| f(x).to_bits();
            assert_eq!(super::floor(x).to_bits(), bits(libm::floor), "floor {x:e}");
            assert_eq!(super::ceil(x).to_bits(), bits(libm::ceil), "ceil {x:e}");
            assert_eq!(super::trunc(x).to_bits(), bits(libm::trunc), "trunc {x:e}");
            assert_eq!(super::round(x).to_bits(), bits(libm::round), "round {x:e}");
        }
        assert!(super::round(f64::NAN).is_nan());
    }
}
