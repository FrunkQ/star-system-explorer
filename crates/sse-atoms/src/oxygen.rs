//! L2-feed: the blocks of a world's oxygen and sulfur budget, for the life
//! suite's air box (`sse_life::feedback`). The blocks are Equations in
//! `packs/base-physics/formulas/redox.json` (and the escape block in
//! `atmosphere.json`); these are the same sums for the box, which runs them
//! inside its step solve, and a test holds the two together.
//!
//! Oxygen is a balance, not a date: organic burial and hydrogen escape make
//! it; volcanic gases, oxidative weathering and pyrite weathering take it;
//! pyrite burial gives back what sulfate reduction took. Every number here
//! is a block parameter with its source; the box's settings come from the
//! life pack (`provides.other.life_feedback`).

use sse_core::math as m;

/// Diffusion-limited hydrogen escape per unit area and unit f_T, mol m^-2
/// s^-1: 2.5e13 molecules cm^-2 s^-1 over Avogadro's number.
pub const ESCAPE_LIMIT: f64 = 2.5e17 / sse_core::sheet::N_A;

/// Organic burial efficiency against today's, at O2 `o` (relative to PAL):
/// `1 + h (a exp(-b o) - 1)`; 1 at today's air when `a exp(-b) = 1`.
pub fn burial_efficiency(o: f64, a: f64, b: f64, h: f64) -> f64 {
    1.0 + h * (a * m::exp(-b * o) - 1.0)
}

/// COPSE's fire factor on land biomass at O2 mixing ratio `r`; 1 when `k` is 0 (no fire).
pub fn fire_factor(r: f64, slope: f64, offset: f64, max: f64, k: f64) -> f64 {
    if k <= 0.0 {
        return 1.0;
    }
    let ignition = (slope * r - offset).clamp(0.0, max);
    k / (k - 1.0 + ignition)
}

/// Land production against today's as photorespiration rises with O2 `o` (relative to PAL).
pub fn photorespiration(o: f64, a: f64) -> f64 {
    (1.0 + a * (1.0 - o)).max(0.0)
}

/// Organic carbon buried, mol a year (each mole leaves one O2), from
/// production `prod_g_yr` (g C a year), carbon's molar mass (g/mol), the
/// buried share at today's air, and the factor the air puts on it.
pub fn organic_burial(prod_g_yr: f64, m_c_g: f64, fraction: f64, factor: f64) -> f64 {
    fraction * prod_g_yr / m_c_g * factor
}

/// Diffusion-limited hydrogen escape, mol H2 a year, and its O2
/// equivalent, from the total hydrogen mixing ratio `f_t` and the world's
/// area (m²).
pub fn diffusion_limited_escape(f_t: f64, area_m2: f64, limit: f64) -> (f64, f64) {
    let h2 = limit * f_t * area_m2 * sse_core::sheet::YR_JULIAN;
    (h2, 0.5 * h2)
}

/// Oxidative weathering, mol O2 a year, at O2 `o` (relative to PAL).
pub fn oxidative_weathering(o: f64, k: f64, beta: f64) -> f64 {
    k * m::pow(o.max(0.0), beta)
}

/// Oxygen at the end of a step when weathering `k sqrt(O2/PAL)` is taken at
/// the step's end: `c` is the oxygen after the step's other sources and
/// sinks (mol), `dt` in years. Returns (O2, weathered), both mol.
pub fn oxygen_after_weathering(c: f64, k: f64, dt: f64, pal: f64) -> (f64, f64) {
    if c <= 0.0 {
        return (0.0, 0.0);
    }
    let q = c / pal;
    let b = k * dt / pal;
    let y = (m::sqrt(b * b + 4.0 * q) - b) / 2.0;
    (pal * (y * y), c - pal * (y * y))
}

/// A reservoir after a step with steady supply `supply` (per year) and
/// losses proportional to its size at rate `rate` (per year), taken at the
/// step's end (stable at any step).
pub fn reservoir_step(amount: f64, supply: f64, rate: f64, dt: f64) -> f64 {
    (amount + supply * dt) / (1.0 + rate * dt)
}

/// Pyrite burial, mol S a year (COPSE's O2-dependent form): sulfate `s`
/// and O2 `o` against today's, marine organic burial `mocb` (mol C a
/// year); `o` is read no lower than `o_floor`.
pub fn pyrite_burial(s: f64, o: f64, mocb: f64, k: f64, k2_mocb: f64, o_floor: f64) -> f64 {
    k * s / o.max(o_floor) * (mocb / k2_mocb)
}

/// Pyrite weathering, mol S a year: pyrite `p` and O2 `o` against today's.
pub fn pyrite_weathering(p: f64, o: f64, k: f64, a: f64) -> f64 {
    k * p * m::pow(o.max(0.0), a)
}

/// Gypsum burial (calcium held at today's) and weathering (carbonate
/// weathering held at today's), mol S a year.
pub fn gypsum_burial(s: f64, k: f64) -> f64 {
    k * s
}

pub fn gypsum_weathering(g: f64, k: f64) -> f64 {
    k * g
}

/// F2, the redox half (Claire, Catling and Zahnle 2006): the crust's oxygen
/// fugacity against the quartz-fayalite-magnetite buffer, in log units, from
/// the share `x` of its iron that is ferrous. Eq. 27 is linear in
/// log(Fe3+/Fe2+) at a fixed rock and temperature; its slope and offset are
/// pinned by the paper's two worked values (ratio `r0` at log fO2 `l0`,
/// `r1` at `l1`) and its reading that today's crust (`r1`) sits at QFM.
/// Clamped to the range the gas fits cover, `lo` to `hi`.
#[allow(clippy::too_many_arguments)]
pub fn crust_fo2(x: f64, r0: f64, r1: f64, l0: f64, l1: f64, lo: f64, hi: f64) -> f64 {
    let x = x.clamp(1.0e-6, 1.0 - 1.0e-6);
    let rr = (1.0 - x) / x;
    let d = (l1 - l0) * m::ln(rr / r1) / m::ln(r1 / r0);
    d.clamp(lo, hi)
}

/// Three fitted exponentials `A exp(-k d)` joined by linear blends over
/// `[p1, q1]` and `[p2, q2]` (Claire et al. 2006 Table 1, the metamorphic gas
/// ratios against ΔfO2 `d`). `c` is (A1, k1, A2, k2, A3, k3, p1, q1, p2, q2).
pub fn joined_exponentials(d: f64, c: &[f64; 10]) -> f64 {
    let ya = c[0] * m::exp(-c[1] * d);
    let yb = c[2] * m::exp(-c[3] * d);
    let yc = c[4] * m::exp(-c[5] * d);
    let w1 = ((d - c[6]) / (c[7] - c[6])).clamp(0.0, 1.0);
    let w2 = ((d - c[8]) / (c[9] - c[8])).clamp(0.0, 1.0);
    ya * (1.0 - w1) + yb * w1 * (1.0 - w2) + yc * w2
}

/// Reducing gases out of the metamorphosed crust, mol O2-equivalent a year
/// (Claire et al. 2006 eqs 29 and 30): `km Q F_C/(1 + χCH4) (χH2 + χCH4)`,
/// each χ the mean of the graphite-saturated and low-graphite fits.
pub fn metamorphic_reductants(q: f64, h: (f64, f64), c: (f64, f64), km: f64, fc: f64) -> f64 {
    let xh = (h.0 + h.1) / 2.0;
    let xc = (c.0 + c.1) / 2.0;
    km * q * fc / (1.0 + xc) * (xh + xc)
}

/// Volcanic reducing gases, mol O2-equivalent a year, following the
/// interior's heat `q` (today's Earth 1).
pub fn volcanic_reductants(q: f64, today: f64) -> f64 {
    today * q
}

/// Crustal mixing, mol a year carried from the upper crust into the lower:
/// one rock flow that turns the upper crust over in `tau` years and carries
/// each box's reductant share (`u`/`fu`, `l`/`fl`), so it is conserved.
pub fn crust_exchange(u: f64, l: f64, fu: f64, fl: f64, tau: f64) -> f64 {
    if fu <= 0.0 || fl <= 0.0 || tau <= 0.0 {
        return 0.0;
    }
    (u / fu - l / fl) * fu / tau
}

/// The old organic carbon uplift brings up to be weathered, against today's:
/// the upper crust's reductant beyond its starting ferrous iron (mol Fe2+
/// equivalents, four to each carbon) over today's sedimentary carbon `c0`
/// (mol). Oxidative weathering scales with it (COPSE's C/C0; Daines, Mills
/// and Lenton 2017: weathering is the supply of reduced matter times how
/// completely the air oxidises it).
pub fn weatherable_carbon(upper: f64, upper_start: f64, c0: f64) -> f64 {
    if c0 <= 0.0 {
        return 0.0;
    }
    (upper - upper_start).max(0.0) / 4.0 / c0
}

/// Old organic carbon carried down subduction zones into the mantle, mol a
/// year: first order in the sedimentary carbon `c` (mol), with the time
/// `tau` (years) today's flux takes to subduct today's inventory (Plank and
/// Malinverno 2026: 5.5 Mt C a year against 1.5e10 Mt, 2.7 Gyr). The one
/// way buried reductant leaves the planet's surface for good.
pub fn carbon_subduction(c: f64, tau: f64) -> f64 {
    if tau <= 0.0 {
        return 0.0;
    }
    c.max(0.0) / tau
}
