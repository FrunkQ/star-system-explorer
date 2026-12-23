//! A star's whole life line, drawn once (H6 rule 6): every date is a read of it.
//!
//! Main sequence: Hurley, Pols and Tout 2000 (calculated, "standard" level).
//! Pre-main sequence, Hertzsprung gap, giant phases: simple rules on the same
//! fits ("sketch" level, replaced by F7's tabulated tracks and binary rules).
//! Remnants: published initial-final mass relation and cooling laws.

use crate::hurley::Fits;
use serde::{Deserialize, Serialize};
use sse_core::math as m;

/// Solar effective temperature, K (IAU 2015 B3 nominal).
pub const TEFF_SUN: f64 = sse_core::sheet::T_SUN;
/// Chandrasekhar mass used by the white-dwarf radius law (HPT00).
pub const M_CH: f64 = sse_core::sheet::M_CH;
/// Stars: the hydrogen-burning limit (about 0.075, Chabrier et al. 2000) to
/// 100. HPT00 fit 0.1 to 100; 0.08 to 0.1 is a short, labelled extrapolation.
pub const MASS_RANGE: (f64, f64) = (0.08, 100.0);
/// Brown dwarfs: the deuterium-burning limit (13 Jupiter masses) up to the stars.
pub const BROWN_DWARF_MIN: f64 = 0.0124;

#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Debug, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Phase {
    PreMainSequence,
    MainSequence,
    HertzsprungGap,
    Giant,
    /// A massive star whose winds have stripped its hydrogen envelope: a hot,
    /// small helium star burning to its end (above the Humphreys-Davidson limit).
    WolfRayet,
    /// Below the hydrogen-burning limit: never a main-sequence star.
    BrownDwarf,
    WhiteDwarf,
    NeutronStar,
    BlackHole,
}

impl Phase {
    pub fn is_remnant(self) -> bool {
        matches!(
            self,
            Phase::WhiteDwarf | Phase::NeutronStar | Phase::BlackHole
        )
    }
    pub fn label(self) -> &'static str {
        match self {
            Phase::PreMainSequence => "pre-main-sequence",
            Phase::MainSequence => "main sequence",
            Phase::HertzsprungGap => "subgiant",
            Phase::Giant => "giant",
            Phase::WolfRayet => "Wolf-Rayet star",
            Phase::BrownDwarf => "brown dwarf",
            Phase::WhiteDwarf => "white dwarf",
            Phase::NeutronStar => "neutron star",
            Phase::BlackHole => "black hole",
        }
    }
}

/// How a value was obtained, and at which fidelity level (design section 4).
#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Level {
    Sketch,
    Standard,
    Detailed,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct StarState {
    pub phase: Phase,
    /// Solar luminosities.
    pub luminosity: f64,
    /// Solar radii.
    pub radius: f64,
    /// Kelvin.
    pub teff: f64,
    /// Solar masses (no wind mass loss before the remnant at this level).
    pub mass: f64,
    pub level: Level,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct LifeLine {
    pub initial_mass: f64,
    /// Measured metal mass fraction (Asplund et al. 2009 scale).
    pub z: f64,
    /// Birth to zero-age main sequence (Kelvin-Helmholtz time), Myr.
    pub t_zams: f64,
    /// Ages from birth, Myr.
    pub t_tms: f64,
    pub t_bgb: f64,
    /// Age from birth at which the envelope is stripped (a Wolf-Rayet star
    /// until `t_end`); equal to `t_end` for stars that stay giants.
    pub t_strip: f64,
    pub t_end: f64,
    pub remnant: Phase,
    pub remnant_mass: f64,
    /// Characteristic values kept for explain text and tables.
    pub l_zams: f64,
    pub r_zams: f64,
    pub l_tms: f64,
    pub r_tms: f64,
    pub l_bgb: f64,
    pub l_tip: f64,
}

/// Sketch: giant phases (red giant branch, helium burning, asymptotic giant
/// branch) last this fraction of the main-sequence life (HPT00 figure 4 gives
/// about 0.06 for 1 solar mass to about 0.1 for massive stars).
pub const GIANT_FRACTION: f64 = 0.1;
/// Sketch: luminosity at the tip of the red giant branch for stars with a
/// degenerate helium core (helium flash at a core of about 0.47 M_sun, about
/// 2500 L_sun). A star too small to grow that core stops below it (see
/// `LifeLine::new`).
pub const L_TIP_LOW_MASS: f64 = 2500.0;
/// Fully convective stars below this mass never become red giants: they mix
/// their whole hydrogen supply, brighten and heat as "blue dwarfs" and end as
/// helium white dwarfs of almost their whole mass (Laughlin, Bodenheimer and
/// Adams 1997, ApJ 482, 420; figure from memory, not yet checked).
pub const NO_GIANT_BELOW: f64 = 0.25;
/// Paczynski 1970 (Acta Astron. 20, 47) core mass-luminosity relation of the
/// asymptotic giant branch, L = A (Mc - B) in L_sun and M_sun: the tip
/// luminosity of a star that ends as a white dwarf of core mass Mc.
pub const PACZYNSKI_A: f64 = 59250.0;
pub const PACZYNSKI_B: f64 = 0.522;
/// Sketch: a massive star (no white dwarf) brightens by this factor from the
/// end of the main sequence to the end of core burning; the luminosity of a
/// massive star crossing to the red follows its core, which grows modestly
/// (Geneva tracks, Ekstrom et al. 2012, A&A 537, A146, give about 1.5 to 2.5
/// for 12 to 25 M_sun; from memory, not yet checked). The old sketch used 10,
/// which put a 25 M_sun star at 2 x 10^6 L_sun and 7,000 R_sun.
pub const MASSIVE_BRIGHTENING: f64 = 2.0;
/// Humphreys-Davidson limit (Humphreys and Davidson 1979, ApJ 232, 409,
/// doi:10.1086/157301): no cool supergiant is brighter than log L about 5.8.
/// A star brighter than this sheds its envelope (eruptions and winds) and
/// burns on as a hot helium (Wolf-Rayet) star. Same value as the night sky's
/// `cool_limit_lsun` (sse-cosmos), which reads it from its pack.
pub const L_HD: f64 = 6.3e5;
/// Sirius B check and older callers: the white dwarf a lone star of
/// `mi` solar masses leaves, through the remnant blocks (no Rust copy).
pub fn white_dwarf_mass(mi: f64) -> f64 {
    let ms = sse_physics::constant_or_base("M_sun").expect("the sheet has M_sun");
    sse_physics::run("sse.remnant.white_dwarf_mass", &[mi * ms]).expect("white dwarf block")[0] / ms
}

/// Error for masses outside the fits.
#[derive(Clone, PartialEq, Debug)]
pub struct OutOfRange(pub String);

impl LifeLine {
    pub fn new(fits: &Fits, mass: f64) -> Result<Self, OutOfRange> {
        if (BROWN_DWARF_MIN..MASS_RANGE.0).contains(&mass) {
            return Ok(Self::brown_dwarf(fits, mass));
        }
        if !(MASS_RANGE.0..=MASS_RANGE.1).contains(&mass) {
            return Err(OutOfRange(format!(
                "{mass} solar masses is outside the stars and brown dwarfs (0.0124 to 100); a planetary-mass object is placed by later stages"
            )));
        }
        let (l_zams, r_zams) = (fits.l_zams(mass), fits.r_zams(mass));
        // Kelvin-Helmholtz time G M^2 / (R L) = 31.4 Myr M^2 / (R L) in solar units.
        let t_zams = 31.4 * mass * mass / (r_zams * l_zams);
        let t_ms = fits.t_ms(mass);
        let t_bgb_ms = fits.t_bgb(mass).max(t_ms);
        let t_tms = t_zams + t_ms;
        let t_bgb = t_zams + t_bgb_ms;
        let no_giant = mass < NO_GIANT_BELOW;
        let (t_bgb, t_end) = if no_giant {
            // Straight from the main sequence to a helium white dwarf.
            (t_tms, t_tms)
        } else {
            (t_bgb, t_bgb + GIANT_FRACTION * t_ms)
        };
        let low = mass <= fits.zpars[3];
        let l_tms = fits.l_tms(mass);
        let l_bgb = if low {
            fits.l_bgb(mass).max(l_tms)
        } else {
            l_tms
        };
        // The one remnant rule (`sse_cosmos::death`), from the core this
        // star grows at its own metallicity.
        let end = sse_cosmos::death::lone(mass, m::log10(fits.z / crate::hurley::Z_SUN));
        let (remnant, remnant_mass) = match end.kind {
            sse_cosmos::death::Kind::WhiteDwarf => (Phase::WhiteDwarf, end.mass_msun),
            sse_cosmos::death::Kind::NeutronStar => (Phase::NeutronStar, end.mass_msun),
            sse_cosmos::death::Kind::BlackHole => (Phase::BlackHole, end.mass_msun),
        };
        // The giant phase ends where the core it has grown says it must.
        let l_tip = if no_giant {
            l_tms
        } else if mass <= fits.zpars[2] {
            // Degenerate helium core: the red giant branch tip, or lower when
            // the whole star is smaller than the flash core and the envelope
            // runs out first (HPT00 eq. 37, L = D Mc^6 at the final core).
            let d = m::pow(10.0, fits.zpars[6]);
            L_TIP_LOW_MASS.min(d * m::pow(remnant_mass, 6.0)).max(l_bgb)
        } else if remnant == Phase::WhiteDwarf {
            // Non-degenerate helium core, white dwarf end: the asymptotic
            // giant branch tip at the white dwarf's core mass.
            (PACZYNSKI_A * (remnant_mass - PACZYNSKI_B)).max(l_bgb)
        } else {
            MASSIVE_BRIGHTENING * l_bgb
        };
        // A giant passing the Humphreys-Davidson limit is stripped there.
        let t_strip = if l_tip > L_HD && t_end > t_bgb {
            let tau = if l_bgb >= L_HD {
                0.0
            } else {
                m::ln(L_HD / l_bgb) / m::ln(l_tip / l_bgb)
            };
            t_bgb + tau * (t_end - t_bgb)
        } else {
            t_end
        };
        Ok(LifeLine {
            initial_mass: mass,
            z: fits.z,
            t_zams,
            t_tms,
            t_bgb,
            t_strip,
            t_end,
            remnant,
            remnant_mass,
            l_zams,
            r_zams,
            l_tms,
            r_tms: fits.r_tms(mass),
            l_bgb,
            l_tip,
        })
    }

    fn brown_dwarf(fits: &Fits, mass: f64) -> Self {
        let never = f64::MAX;
        LifeLine {
            initial_mass: mass,
            z: fits.z,
            t_zams: never,
            t_tms: never,
            t_bgb: never,
            t_strip: never,
            t_end: never,
            remnant: Phase::BrownDwarf,
            remnant_mass: mass,
            l_zams: 0.0,
            r_zams: 0.1,
            l_tms: 0.0,
            r_tms: 0.1,
            l_bgb: 0.0,
            l_tip: 0.0,
        }
    }

    pub fn is_substellar(&self) -> bool {
        self.remnant == Phase::BrownDwarf
    }

    /// Phase boundaries from birth, Myr: where things change fast.
    pub fn boundaries(&self) -> [f64; 4] {
        [self.t_zams, self.t_tms, self.t_bgb, self.t_end]
    }

    pub fn phase_at(&self, t: f64) -> Phase {
        if self.is_substellar() {
            Phase::BrownDwarf
        } else if t < self.t_zams {
            Phase::PreMainSequence
        } else if t < self.t_tms {
            Phase::MainSequence
        } else if t < self.t_bgb {
            Phase::HertzsprungGap
        } else if t < self.t_strip {
            Phase::Giant
        } else if t < self.t_end {
            Phase::WolfRayet
        } else {
            self.remnant
        }
    }

    /// State at age `t` Myr from birth. Pure: the same call gives the same
    /// answer on every device, at any time, in any order.
    pub fn state_at(&self, fits: &Fits, t: f64) -> StarState {
        let mass = self.initial_mass;
        let phase = self.phase_at(t);
        let (l, r, level, mm) = match phase {
            Phase::PreMainSequence => (self.l_zams, self.r_zams, Level::Sketch, mass),
            Phase::MainSequence => {
                let (l, r) = fits
                    .ms_state(mass, t - self.t_zams)
                    .unwrap_or((self.l_tms, self.r_tms));
                (l, r, Level::Standard, mass)
            }
            Phase::HertzsprungGap => {
                // HPT00 eqs. 26-27: geometric from TMS to BGB. A star already
                // past the Humphreys-Davidson limit never crosses to the red:
                // it stays near its main-sequence size until it is stripped.
                let tau = (t - self.t_tms) / (self.t_bgb - self.t_tms);
                let l = self.l_tms * m::pow(self.l_bgb / self.l_tms, tau);
                let rg = if self.l_bgb >= L_HD {
                    self.r_tms
                } else {
                    fits.r_gb(mass, self.l_bgb).max(self.r_tms)
                };
                let r = self.r_tms * m::pow(rg / self.r_tms, tau);
                (l, r, Level::Sketch, mass)
            }
            Phase::Giant => {
                let l = self.giant_luminosity(t);
                let r = fits.r_gb(mass, l).max(self.r_tms);
                (l, r, Level::Sketch, mass)
            }
            Phase::WolfRayet => {
                // The bare helium core: a helium star of this luminosity
                // (HPT00 eqs. 77-78, helium zero-age main sequence; from
                // memory, check against the paper), so hot and small.
                let l = self.giant_luminosity(t);
                let mhe = helium_star_mass(l).min(mass);
                (l, helium_star_radius(mhe), Level::Sketch, mass)
            }
            Phase::BrownDwarf => {
                // Burrows et al. 2001 (Rev. Mod. Phys. 73, 719) eq. 1: cooling
                // with age (block `sse.light.giant_cooling`); radius about
                // 0.1 R_sun (sketch).
                let l = crate::body::cooling_luminosity(mass, t);
                (l, 0.1, Level::Sketch, mass)
            }
            Phase::WhiteDwarf => {
                // Mestel cooling with the core's own ions (blocks
                // `sse.remnant.core_ion_mass` and `sse.remnant.mestel_cooling`):
                // helium, carbon-oxygen or oxygen-neon by the core mass.
                // Radius from the Nauenberg-type law, floored at a neutron star.
                let age = (t - self.t_end).max(0.0);
                let mr = self.remnant_mass;
                let l = white_dwarf_luminosity(mr, age);
                let r = white_dwarf_radius_rsun(mr);
                (l, r, Level::Standard, mr)
            }
            Phase::NeutronStar => {
                // HPT00 eq. 93, radius 10 km.
                let age = (t - self.t_end).max(0.1);
                let mr = self.remnant_mass;
                (
                    0.02 * m::pow(mr, 2.0 / 3.0) / (age * age),
                    1.4e-5,
                    Level::Sketch,
                    mr,
                )
            }
            Phase::BlackHole => {
                let mr = self.remnant_mass;
                // Schwarzschild radius 2GM/c^2 = 4.24e-6 R_sun per solar mass.
                (1.0e-10, 4.24e-6 * mr, Level::Sketch, mr)
            }
        };
        StarState {
            phase,
            luminosity: l,
            radius: r,
            teff: teff(l, r),
            mass: mm,
            level,
        }
    }
}

impl LifeLine {
    /// Luminosity through the giant phases: geometric from the base of the
    /// giant branch to the tip.
    fn giant_luminosity(&self, t: f64) -> f64 {
        let tau = ((t - self.t_bgb) / (self.t_end - self.t_bgb)).clamp(0.0, 1.0);
        self.l_bgb * m::pow(self.l_tip / self.l_bgb, tau)
    }
}

/// Zero-age helium star luminosity, L_sun (HPT00 eq. 77).
pub fn helium_star_luminosity(mhe: f64) -> f64 {
    15262.0 * m::pow(mhe, 10.25)
        / (m::pow(mhe, 9.0) + 29.54 * m::pow(mhe, 7.5) + 31.18 * m::pow(mhe, 6.0) + 0.0469)
}

/// Zero-age helium star radius, R_sun (HPT00 eq. 78).
pub fn helium_star_radius(mhe: f64) -> f64 {
    0.2391 * m::pow(mhe, 4.6) / (m::pow(mhe, 4.0) + 0.162 * m::pow(mhe, 3.0) + 0.0065)
}

/// The helium star mass that shines at `l` (eq. 77 inverted by bisection in
/// log mass, fixed 60 steps; the luminosity rises with mass throughout).
pub fn helium_star_mass(l: f64) -> f64 {
    let (mut lo, mut hi) = (m::ln(0.3), m::ln(300.0));
    for _ in 0..60 {
        let mid = 0.5 * (lo + hi);
        if helium_star_luminosity(m::exp(mid)) < l {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    m::exp(0.5 * (lo + hi))
}

/// Effective temperature, K, from luminosity and radius in solar units (the
/// `sse.star.effective_temperature` block); 0 for a star that gives no light.
pub fn teff(l: f64, r: f64) -> f64 {
    if l <= 0.0 || r <= 0.0 {
        return 0.0;
    }
    let sheet = |id: &str| sse_physics::constant_or_base(id).unwrap_or_else(|| panic!("no {id}"));
    let id = "sse.star.effective_temperature";
    let x = [l * sheet("L_sun"), r * sheet("R_sun")];
    sse_physics::run(id, &x).unwrap_or_else(|e| panic!("{id}: {e}"))[0]
}

/// A white dwarf's radius (solar radii) from its mass (solar): the
/// Nauenberg-type law, floored at a neutron star's.
/// Solar luminosities of a white dwarf of `mr` solar masses `age_myr` after it
/// was born: the core's ion mass, then Mestel cooling (both blocks, run with
/// the settings in force).
pub fn white_dwarf_luminosity(mr: f64, age_myr: f64) -> f64 {
    let sheet = |id: &str| sse_physics::constant_or_base(id).unwrap_or_else(|| panic!("no {id}"));
    let (m_sun, l_sun, yr) = (sheet("M_sun"), sheet("L_sun"), sheet("yr_julian"));
    let run = |id: &str, inputs: &[f64]| {
        sse_physics::run(id, inputs).unwrap_or_else(|e| panic!("{id}: {e}"))
    };
    let mass = mr * m_sun;
    let a = run("sse.remnant.core_ion_mass", &[mass])[0];
    run("sse.remnant.mestel_cooling", &[mass, age_myr * 1e6 * yr, a])[0] / l_sun
}

pub fn white_dwarf_radius_rsun(mr: f64) -> f64 {
    let x = m::pow(M_CH / mr, 2.0 / 3.0) - m::pow(mr / M_CH, 2.0 / 3.0);
    (0.0115 * m::sqrt(x.max(0.0))).max(1.4e-5)
}
