//! Stage 3, the disc and its material bands (design section 3, row 3).
//!
//! A viscous disc on the Lynden-Bell and Pringle similarity solution
//! (Hartmann et al. 1998, gamma = 1): it spreads, feeds the star and thins,
//! until photoevaporation clears it. Midplane temperature combines starlight
//! on a flared disc (Chiang and Goldreich 1997) and accretion heating under an optically thick column
//! (Mori et al. 2019, after Hubeny 1990). Condensation lines (rock, soot, water, CO2,
//! CO) are where that temperature crosses each condensation temperature, so
//! they sweep inward as the disc cools. Between them lie the material bands.
//!
//! Units: AU, solar masses, Myr, kelvin. Budgets are integers of `MASS_UNIT`
//! solar masses so they close exactly (H6 no double counting).

use crate::laws::DiscLaws;
use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_core::{Address, Draws, Seed, Stream};

pub const REF_HARTMANN: &str = "Hartmann, L. et al. 1998, ApJ 495, 385: similarity-solution discs, accretion about 1e-8 solar masses a year at 1 Myr";
pub const REF_CG97: &str = "Chiang, E. I. and Goldreich, P. 1997, ApJ 490, 368, eq. 12a: passive flared disc interior, T = 150 K (r / 1 AU)^-3/7 (L / L_sun)^2/7 (M / M_sun)^-1/7";
pub const REF_MORI: &str = "Mori, S. et al. 2019: midplane temperature of an accreting, irradiated disc (after Hubeny 1990). https://arxiv.org/abs/1901.06921";
pub const REF_OBERG: &str = "Oberg, K. I., Murray-Clay, R. and Bergin, E. A. 2011, ApJL 743, L16: H2O 135 K, CO2 47 K, CO 20 K";
pub const REF_LODDERS: &str = "Lodders, K. 2003, ApJ 591, 1220: condensation temperatures (forsterite and iron about 1350 to 1400 K) and protosolar abundances";
pub const REF_LI_SOOT: &str =
    "Li, J. et al. 2021, Science Advances 7, eabd3632: the soot line near 500 K; soot lost to heat does not come back";
pub const REF_ANDREWS: &str = "Andrews, S. M. et al. 2010, ApJ 723, 1241 (characteristic radii 14 to 200 AU); Andrews et al. 2013, ApJ 771, 129 (disc mass scales with stellar mass)";
pub const REF_LIFETIME: &str = "Haisch, Lada and Lada 2001, ApJL 553, L153; Mamajek 2009, AIP Conf. Proc. 1158, 3: half of discs gone by about 3 Myr, e-folding about 2.5 Myr";
pub const REF_OWEN: &str = "Owen, J. E., Clarke, C. J. and Ercolano, B. 2012, MNRAS 422, 1880: X-ray photoevaporation, about 1e-9 to 1e-8 solar masses a year";
pub const REF_AL94: &str = "Artymowicz, P. and Lubow, S. H. 1994, ApJ 421, 651: circumstellar discs truncated near a third of the binary separation, circumbinary inner edge near 2 to 3 separations";

/// One budget unit: 1e-12 solar masses (about 2e18 kg; a u64 holds 1.8e7 solar masses).
pub const MASS_UNIT: f64 = 1.0e-12;

const AU_M: f64 = sse_core::sheet::AU;
const MSUN_KG: f64 = sse_core::sheet::M_SUN;
const MYR_S: f64 = 1e6 * sse_core::sheet::YR_JULIAN;

/// Condensation lines, hottest first: (key, name, temperature K, the group that freezes out there).
pub const LINES: [(&str, &str, f64, Group); 5] = [
    ("rock", "rock line", 1400.0, Group::Rock),
    ("soot", "soot line", 500.0, Group::Carbon),
    ("water", "water ice line", 135.0, Group::Water),
    ("co2", "CO2 ice line", 47.0, Group::Co2),
    ("co", "CO ice line", 20.0, Group::Co),
];

/// Element groups the budgets track (design principle 4).
#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Debug, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Group {
    /// Iron and nickel.
    Metal,
    /// Silicates and oxides (Mg, Si, O and the rest).
    Rock,
    /// Refractory carbon and organics.
    Carbon,
    Water,
    Co2,
    Co,
}

pub const GROUPS: [Group; 6] = [
    Group::Metal,
    Group::Rock,
    Group::Carbon,
    Group::Water,
    Group::Co2,
    Group::Co,
];

impl Group {
    /// Condensation temperature (metal condenses with rock).
    pub fn condenses_below(self) -> f64 {
        match self {
            Group::Metal | Group::Rock => 1400.0,
            Group::Carbon => 500.0,
            Group::Water => 135.0,
            Group::Co2 => 47.0,
            Group::Co => 20.0,
        }
    }
    /// Whether its vapour freezes back out as the disc cools. Soot does not: heat
    /// breaks it into light gases, which stay gas at soot's own temperatures
    /// (irreversible sublimation, `REF_LI_SOOT`).
    pub fn returns_from_vapour(self) -> bool {
        self != Group::Carbon
    }
}

/// The system's mix, `GROUPS` order (block `sse.disc.solids_mix`): the Sun's
/// (protosolar Z = 0.0142 as in Asplund et al. 2009, split by carrier as in
/// Oberg et al. 2011) scaled by the metals, the alpha elements and C/O. The rest
/// of Z (nitrogen, noble gases, sulphur in gas) is not tracked as solids.
pub fn mix(feh: f64, alpha_fe: f64, c_o: f64) -> [f64; 6] {
    DiscLaws::held().solids_mix.get(&[feh, alpha_fe, c_o])
}

/// The Sun's share of dust that blocks heat (metal and rock), from the same block.
fn solar_dust() -> f64 {
    let of = |name| sse_physics::setting("sse.disc.solids_mix", name).expect("the solids mix");
    of("solar_metal") + of("solar_rock")
}

/// Disc parameters drawn or fixed at birth.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct DiscParams {
    /// Solar masses at t = 0.
    pub mass0: f64,
    /// Characteristic radius at t = 0, AU.
    pub rc0: f64,
    /// Shakura-Sunyaev viscosity.
    pub alpha: f64,
    /// Mass of the star(s) it orbits, and their luminosity (solar units).
    pub host_mass: f64,
    pub host_luminosity: f64,
    /// Rosseland mean opacity for the accretion term, cm^2/g, at solar dust.
    pub kappa: f64,
    /// Mass fractions by group (`GROUPS` order).
    pub mix: [f64; 6],
    /// Photoevaporation that ends the disc: internal (X-ray) plus external (FUV).
    pub mdot_pe: f64,
    /// Inner edge (circumbinary discs), AU; 0 for a disc round one star.
    pub inner_edge: f64,
    /// Truncation by a companion, AU (None if untruncated).
    pub truncation: Option<f64>,
    pub circumbinary: bool,
}

/// What changes with time, at one moment.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct DiscSlice {
    pub t_myr: f64,
    /// Gas mass left, solar masses.
    pub mass: f64,
    /// Accretion onto the star, solar masses a year.
    pub mdot: f64,
    pub rc: f64,
    /// Condensation-line radii, AU, `LINES` order.
    pub lines: [f64; 5],
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Band {
    pub key: String,
    /// Edges at t = 0, AU (inner edge of the disc, then the condensation lines).
    pub inner_au: f64,
    pub outer_au: f64,
    /// Budget units of gas, and of each group as solid and as vapour.
    pub gas: u64,
    pub solid: [u64; 6],
    pub vapour: [u64; 6],
    /// Midplane temperature at the band's middle at t = 0.
    pub temperature: f64,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Ledger {
    pub gas_initial: u64,
    pub gas_accreted: u64,
    pub gas_dispersed: u64,
    pub groups_initial: [u64; 6],
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Disc {
    pub params: DiscParams,
    /// Viscous time at rc0, Myr.
    pub t_visc: f64,
    /// When photoevaporation clears the gas, Myr.
    pub t_disperse: f64,
    pub bands: Vec<Band>,
    pub ledger: Ledger,
}

/// Passive irradiated temperature of a flared disc's interior (CG97, block
/// `sse.disc.irradiation_temperature`).
pub fn irradiation_temperature(p: &DiscParams, r_au: f64) -> f64 {
    DiscLaws::held()
        .starlight
        .one(&[r_au, p.host_luminosity, p.host_mass])
}

/// A disc at one moment, with its laws held: what is the same at every radius
/// is worked out once.
pub(crate) struct Moment<'a> {
    p: &'a DiscParams,
    laws: std::sync::Arc<DiscLaws>,
    mass: f64,
    rc: f64,
    pub(crate) mdot: f64,
    solar_dust: f64,
}

/// How near the line search closes in before halving, in log radius: far
/// wider than the temperature's rounding (about 1e-15).
const CLOSE: f64 = 1.0e-11;

/// A surface density in solar masses per square astronomical unit, in g/cm^2.
// plumbing: a change of units
fn grams_per_cm2(s: f64) -> f64 {
    s * MSUN_KG * 1000.0 / (AU_M * AU_M * 1.0e4)
}

impl Moment<'_> {
    /// Gas surface density, g/cm^2 (zero inside a circumbinary cavity).
    pub(crate) fn sigma(&self, r: f64) -> f64 {
        let s = self
            .laws
            .surface_density
            .one(&[self.mass, self.rc, r, self.p.inner_edge]);
        grams_per_cm2(s)
    }
    /// Midplane temperature from starlight and accretion heating, K.
    pub(crate) fn temperature(&self, r: f64) -> f64 {
        let p = self.p;
        let t_irr = self
            .laws
            .starlight
            .one(&[r, p.host_luminosity, p.host_mass]);
        self.laws.midplane.one(&[
            r,
            t_irr,
            p.host_mass,
            self.mdot,
            self.sigma(r),
            p.kappa,
            p.mix[0] + p.mix[1],
            self.solar_dust,
        ])
    }
    /// Half thickness over radius, and the orbital rate (1/s), at `r`.
    pub(crate) fn thickness(&self, r: f64) -> (f64, f64) {
        let [_, h, w] = self
            .laws
            .local_gas
            .get(&[self.temperature(r), self.p.host_mass, r]);
        (h, w)
    }
    /// Radius where the midplane temperature falls to `temp`, AU: bisection in
    /// log radius over 0.005 to 10,000 AU, until the halves meet. In a disc
    /// with no cavity the temperature only falls outwards, so a few straight
    /// line steps in the logarithms first close in on the radius, and a middle
    /// outside what they showed needs no asking: the same halves, so the same
    /// radius to the last bit.
    // plumbing: a root search; the temperature is the block's
    pub(crate) fn line(&self, temp: f64) -> f64 {
        let (mut lo, mut hi) = (m::ln(0.005), m::ln(10_000.0));
        // Only the radius changes from step to step (`temperature`'s three
        // blocks, everything else fixed).
        let (p, laws) = (self.p, &self.laws);
        let density =
            laws.surface_density
                .fixed(&[Some(self.mass), Some(self.rc), None, Some(p.inner_edge)]);
        let starlight = laws
            .starlight
            .fixed(&[None, Some(p.host_luminosity), Some(p.host_mass)]);
        let midplane = laws.midplane.fixed(&[
            None,
            None,
            Some(p.host_mass),
            Some(self.mdot),
            None,
            Some(p.kappa),
            Some(p.mix[0] + p.mix[1]),
            Some(self.solar_dust),
        ]);
        let warmth = |x: f64| {
            let r = m::exp(x);
            let s = grams_per_cm2(density.one(&[r]));
            midplane.one(&[r, starlight.one(&[r]), s])
        };
        let (at_lo, at_hi) = (warmth(lo), warmth(hi));
        if at_lo < temp {
            return m::exp(lo);
        }
        if at_hi > temp {
            return m::exp(hi);
        }
        // Known warmer than `temp` up to here, and no warmer from here on.
        let (mut warm, mut cool) = (lo, hi);
        if p.inner_edge == 0.0 {
            let height = |t: f64| m::ln(t / temp);
            let (mut a, mut b) = ((lo, height(at_lo)), (hi, height(at_hi)));
            let mut ask = |x: f64| {
                let t = warmth(x);
                if t > temp {
                    warm = warm.max(x);
                } else {
                    cool = cool.min(x);
                }
                (x, height(t))
            };
            for _ in 0..8 {
                let x = b.0 - b.1 * (b.0 - a.0) / (b.1 - a.1);
                if !(x > lo && x < hi) || (x - b.0).abs() < CLOSE {
                    break;
                }
                a = b;
                b = ask(x);
            }
            ask(b.0 - CLOSE);
            ask(b.0 + CLOSE);
        }
        for _ in 0..80 {
            let mid = 0.5 * (lo + hi);
            if mid == lo || mid == hi {
                break;
            }
            if mid <= warm || (mid < cool && warmth(mid) > temp) {
                lo = mid;
            } else {
                hi = mid;
            }
        }
        m::exp(0.5 * (lo + hi))
    }
}

impl Disc {
    /// Viscous time at rc0 (Myr): rc0^2 / (3 nu), nu = alpha c_s^2 / Omega with
    /// the irradiation temperature there.
    pub fn viscous_time(p: &DiscParams) -> f64 {
        let laws = DiscLaws::held();
        let t = irradiation_temperature(p, p.rc0);
        let [cs2, _, omega] = laws.local_gas.get(&[t, p.host_mass, p.rc0]);
        laws.viscous_time.one(&[p.alpha, cs2, omega, p.rc0 * AU_M]) / MYR_S
    }

    pub fn new(p: DiscParams) -> Self {
        let t_visc = Self::viscous_time(&p);
        let t_disperse = DiscLaws::held()
            .clearing_time
            .one(&[p.mass0, t_visc, p.mdot_pe]);
        let mut d = Disc {
            params: p,
            t_visc,
            t_disperse,
            bands: vec![],
            ledger: Ledger {
                gas_initial: 0,
                gas_accreted: 0,
                gas_dispersed: 0,
                groups_initial: [0; 6],
            },
        };
        d.claim_bands();
        d
    }

    /// The disc at `t` Myr, its laws held.
    pub(crate) fn moment(&self, t: f64) -> Moment<'_> {
        let laws = DiscLaws::held();
        let p = &self.params;
        let [mass, rc, mdot] =
            laws.spreading
                .get(&[p.mass0, p.rc0, self.t_visc, self.t_disperse, t]);
        Moment {
            p,
            laws,
            mass,
            rc,
            mdot,
            solar_dust: solar_dust(),
        }
    }
    pub fn mass_at(&self, t: f64) -> f64 {
        self.moment(t).mass
    }
    pub fn rc_at(&self, t: f64) -> f64 {
        self.moment(t).rc
    }
    pub fn mdot_at(&self, t: f64) -> f64 {
        self.moment(t).mdot
    }
    /// Gas surface density, g/cm^2 (zero inside a circumbinary cavity).
    pub fn sigma_at(&self, r: f64, t: f64) -> f64 {
        self.moment(t).sigma(r)
    }
    pub fn temperature_at(&self, r: f64, t: f64) -> f64 {
        self.moment(t).temperature(r)
    }
    /// Radius where the midplane temperature falls to `temp`, AU.
    pub fn line_at(&self, temp: f64, t: f64) -> f64 {
        self.moment(t).line(temp)
    }

    pub fn slice(&self, t: f64) -> DiscSlice {
        let tq = t.min(self.t_disperse * (1.0 - 1e-12));
        let (now, then) = (self.moment(t), self.moment(tq));
        DiscSlice {
            t_myr: t,
            mass: now.mass,
            mdot: now.mdot,
            rc: now.rc,
            lines: LINES.map(|(_, _, temp, _)| then.line(temp)),
        }
    }

    /// Fraction of the gas inside `r` at t = 0: 1 - exp(-r / rc0) for gamma = 1,
    /// renormalised for a circumbinary cavity. Solids were claimed by the same
    /// profile, so it also places a band's solids by radius.
    pub fn cum(&self, r: f64) -> f64 {
        let p = &self.params;
        let [inside, _] = DiscLaws::held().share_inside.get(&[r, p.rc0, p.inner_edge]);
        inside
    }

    /// The radius inside which a share `c` (0 to 1) of the t = 0 gas lies: `cum`'s inverse.
    pub fn radius_at_share(&self, c: f64) -> f64 {
        let p = &self.params;
        DiscLaws::held()
            .radius_of_share
            .one(&[c.clamp(0.0, 1.0 - 1e-12), p.rc0, p.inner_edge])
    }

    /// Claim the budgets into bands at t = 0, exactly: each band takes the floor
    /// of its share, the outermost band takes what is left.
    // plumbing: books in whole units of mass; the lines, shares and warmth are the disc's blocks
    fn claim_bands(&mut self) {
        let p = &self.params;
        // The disc's own gas mass is its budget (it never held more than mass0).
        let gas_total = m::round(p.mass0 / MASS_UNIT) as u64;
        let groups: [u64; 6] =
            std::array::from_fn(|g| m::round(p.mass0 * p.mix[g] / MASS_UNIT) as u64);
        let birth = self.moment(0.0);
        let lines0: Vec<f64> = LINES
            .iter()
            .map(|(_, _, temp, _)| birth.line(*temp))
            .collect();
        let mut edges = vec![p.inner_edge];
        edges.extend(lines0.iter().map(|x| x.max(p.inner_edge)));
        let keys = ["vapour", "rock", "carbon", "water-ice", "co2-ice", "co-ice"];
        let n = keys.len();
        let mut bands = vec![];
        let (mut gas_left, mut g_left) = (gas_total, groups);
        for (k, key) in keys.iter().enumerate() {
            let inner = edges[k];
            let outer = if k + 1 < n {
                edges[k + 1]
            } else {
                f64::INFINITY
            };
            let share = if outer.is_finite() {
                self.cum(outer) - self.cum(inner)
            } else {
                1.0
            };
            let take = |total: u64, left: u64| -> u64 {
                if k + 1 == n {
                    left
                } else {
                    (m::floor(total as f64 * share.max(0.0)) as u64).min(left)
                }
            };
            let gas = take(gas_total, gas_left);
            gas_left -= gas;
            let mid = if outer.is_finite() {
                m::sqrt(inner.max(0.05 * outer) * outer)
            } else {
                2.0 * inner
            };
            let temperature = birth.temperature(mid);
            let (mut solid, mut vapour) = ([0u64; 6], [0u64; 6]);
            for (g, grp) in GROUPS.iter().enumerate() {
                let x = take(groups[g], g_left[g]);
                g_left[g] -= x;
                // Condensed in this band if the band lies beyond the group's line.
                if temperature < grp.condenses_below() {
                    solid[g] = x;
                } else {
                    vapour[g] = x;
                }
            }
            bands.push(Band {
                key: key.to_string(),
                inner_au: inner,
                outer_au: if outer.is_finite() { outer } else { f64::MAX },
                gas,
                solid,
                vapour,
                temperature,
            });
        }
        // Gas: what the star swallowed before the disc cleared, the rest blown away.
        let accreted =
            m::round((p.mass0 - self.mass_at(self.t_disperse * (1.0 - 1e-12))) / MASS_UNIT) as u64;
        let accreted = accreted.min(gas_total);
        self.ledger = Ledger {
            gas_initial: gas_total,
            gas_accreted: accreted,
            gas_dispersed: gas_total - accreted,
            groups_initial: groups,
        };
        self.bands = bands;
    }
}

/// A system's two disc draws: the young disc's mass as a share of the
/// star(s) it forms round, and its characteristic radius (AU).
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct DiscDraws {
    pub frac: f64,
    pub rc0: f64,
}

/// Draw a system's disc share and radius (one draw per system, whatever its stars).
pub fn disc_draws(seed: &Seed, system: &Address) -> DiscDraws {
    let d = Draws::new(
        *seed,
        system.clone(),
        Stream::new("formation.disc.v1").expect("valid"),
    );
    let z = |i: u64| sse_resolve::dist::std_normal_quantile(d.unit(i).clamp(1e-12, 1.0 - 1e-12));
    // Young (class 0/I) discs: about 3 percent of the star, 0.4 dex scatter,
    // capped near gravitational instability (0.15).
    let [frac, rc0, _, _] = DiscLaws::held().young_disc.get(&[z(0), z(1)]);
    DiscDraws { frac, rc0 }
}

/// Where a disc sits: round one star (no cavity), or round a pair (a cavity
/// inside `inner_edge`), and the companion's cut on its outside, if any.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct DiscShape {
    pub mass0: f64,
    pub rc0: f64,
    pub inner_edge: f64,
    pub truncation: Option<f64>,
    pub circumbinary: bool,
}

/// The disc's parameters from its shape and the system's mix and light.
pub fn params_for(
    shape: DiscShape,
    host_mass: f64,
    host_luminosity: f64,
    mix: [f64; 6],
    fuv_g0: f64,
) -> DiscParams {
    let laws = DiscLaws::held();
    // Every disc rubs and blocks heat alike: the young disc's own settings.
    let [_, _, alpha, kappa] = laws.young_disc.get(&[0.0, 0.0]);
    DiscParams {
        mass0: shape.mass0,
        rc0: shape.rc0,
        alpha,
        host_mass,
        host_luminosity,
        kappa,
        mix,
        mdot_pe: laws.boil_off.one(&[host_mass, fuv_g0, shape.rc0]),
        inner_edge: shape.inner_edge,
        truncation: shape.truncation,
        circumbinary: shape.circumbinary,
    }
}

/// Draws and rules that set a lone star's disc (stage 3 inputs). Discs in a
/// system of several stars come from `multiple::discs`, from the same draws.
#[allow(clippy::too_many_arguments)]
pub fn disc_params(
    seed: &Seed,
    system: &Address,
    host_mass: f64,
    host_luminosity: f64,
    feh: f64,
    alpha_fe: f64,
    c_o: f64,
    fuv_g0: f64,
) -> DiscParams {
    let dd = disc_draws(seed, system);
    params_for(
        DiscShape {
            mass0: dd.frac * host_mass,
            rc0: dd.rc0,
            inner_edge: 0.0,
            truncation: None,
            circumbinary: false,
        },
        host_mass,
        host_luminosity,
        mix(feh, alpha_fe, c_o),
        fuv_g0,
    )
}
