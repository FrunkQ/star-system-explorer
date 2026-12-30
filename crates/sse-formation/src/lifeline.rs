//! A star's whole life line, drawn once (H6 rule 6): every date is a read of it.
//!
//! Main sequence: Hurley, Pols and Tout 2000 (calculated, "standard" level).
//! Pre-main sequence, Hertzsprung gap, giant phases: simple rules on the same
//! fits ("sketch" level, replaced by F7's tabulated tracks and binary rules).
//! Remnants: published initial-final mass relation and cooling laws.

use crate::hurley::Fits;
use crate::laws::{row, StarLaws};
use serde::{Deserialize, Serialize};
use sse_core::math as m;

/// Solar effective temperature, K (IAU 2015 B3 nominal).
pub const TEFF_SUN: f64 = sse_core::sheet::T_SUN;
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
    /// What something took from the star while it lived (an engine that
    /// throws its gas away). Every reader of this line follows it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub drawn: Option<Box<DrawnLine>>,
}

/// A star something drew gas from, on its line's own ages.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct DrawnLine {
    /// The star at each age of the draw: at least two, in age order.
    pub rows: Vec<(f64, StarState)>,
    /// The line of the star that is left, and how much older it is there
    /// than by the calendar, Myr.
    pub left: Box<LifeLine>,
    pub shift: f64,
    /// Its mass at the date it is read, solar masses.
    pub mass: f64,
}

impl DrawnLine {
    /// The star at `t`; none before the draw began.
    // plumbing: a straight line between two kept rows.
    fn state_at(&self, fits: &Fits, t: f64) -> Option<StarState> {
        let r = &self.rows;
        let (first, last) = (r.first()?.0, r.last()?.0);
        if t <= first {
            return None;
        }
        if t >= last {
            return Some(self.left.state_at(fits, t + self.shift));
        }
        let i = r.partition_point(|x| x.0 <= t).clamp(1, r.len() - 1);
        let (a, b) = (&r[i - 1], &r[i]);
        let u = (t - a.0) / (b.0 - a.0);
        let mix = |x: f64, y: f64| x + (y - x) * u;
        Some(StarState {
            luminosity: mix(a.1.luminosity, b.1.luminosity),
            radius: mix(a.1.radius, b.1.radius),
            teff: mix(a.1.teff, b.1.teff),
            mass: mix(a.1.mass, b.1.mass),
            ..a.1.clone()
        })
    }
}

/// The brightest a cool supergiant can be, Suns (block
/// `sse.star.envelope_stripping`; Humphreys and Davidson 1979, ApJ 232, 409,
/// doi:10.1086/157301): a star brighter than this sheds its envelope and burns
/// on as a hot helium (Wolf-Rayet) star. Same value as the night sky's
/// `cool_limit_lsun` (sse-cosmos), which reads it from its pack.
pub fn brightest_cool_star() -> f64 {
    sse_physics::setting("sse.star.envelope_stripping", "brightest_cool_star")
        .expect("the stripping block")
}
/// Light of a giant whose burnt-out core weighs `core` solar masses, Suns
/// (block `sse.star.core_luminosity`, Paczynski 1970).
pub fn core_luminosity(core: f64) -> f64 {
    StarLaws::held().core_luminosity.one(&[core])
}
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
        let laws = StarLaws::held();
        let t_zams = laws.contraction_time.one(&[laws.settling_time.one(&[
            mass * row("M_sun"),
            0.0,
            r_zams * row("R_sun"),
            l_zams * row("L_sun"),
        ])]);
        let t_ms = fits.t_ms(mass);
        let [t_tms, t_bgb, t_end, giant] =
            laws.life_dates.get(&[mass, t_zams, t_ms, fits.t_bgb(mass)]);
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
        let l_tip = laws.giant_tip.one(&[
            mass,
            giant,
            fits.zpars[2],
            fits.zpars[6],
            remnant_mass,
            f64::from(u8::from(remnant == Phase::WhiteDwarf)),
            core_luminosity(remnant_mass),
            l_tms,
            l_bgb,
        ]);
        // A giant passing the Humphreys-Davidson limit is stripped there.
        let [t_strip, _] = laws.envelope_stripping.get(&[t_bgb, t_end, l_bgb, l_tip]);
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
            drawn: None,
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
            drawn: None,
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

    /// Its mass where the line is read, solar masses: what it was born with,
    /// less what was drawn from it by then.
    pub fn mass_now(&self) -> f64 {
        self.drawn.as_ref().map_or(self.initial_mass, |d| d.mass)
    }

    /// State at age `t` Myr from birth. Pure: the same call gives the same
    /// answer on every device, at any time, in any order.
    pub fn state_at(&self, fits: &Fits, t: f64) -> StarState {
        if let Some(s) = self.drawn.as_ref().and_then(|d| d.state_at(fits, t)) {
            return s;
        }
        let mass = self.initial_mass;
        let phase = self.phase_at(t);
        let laws = StarLaws::held();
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
                let climb = |from: f64, to: f64| {
                    laws.even_climb.one(&[from, to, self.t_tms, self.t_bgb, t])
                };
                let ends = [self.t_bgb, self.t_end, self.l_bgb, self.l_tip];
                let [_, crosses_to_red] = laws.envelope_stripping.get(&ends);
                let rg = if crosses_to_red > 0.0 {
                    fits.r_gb(mass, self.l_bgb).max(self.r_tms)
                } else {
                    self.r_tms
                };
                let l = climb(self.l_tms, self.l_bgb);
                let r = climb(self.r_tms, rg);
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
                // Radius from the mass-radius law, floored at a neutron star.
                let age = (t - self.t_end).max(0.0);
                let mr = self.remnant_mass;
                let l = white_dwarf_luminosity(mr, age);
                let r = white_dwarf_radius_rsun(mr);
                (l, r, Level::Standard, mr)
            }
            Phase::NeutronStar => {
                // HPT00 eq. 93, radius 10 km.
                let age = t - self.t_end;
                let mr = self.remnant_mass;
                let [l, r] = laws.neutron_star_glow.get(&[mr, age]);
                (l, r, Level::Sketch, mr)
            }
            Phase::BlackHole => {
                let mr = self.remnant_mass;
                // Its horizon, twice the gravitational radius (no spin).
                let r = 2.0 * laws.gravitational_radius.one(&[mr * row("M_sun")]) / row("R_sun");
                (1.0e-10, r, Level::Sketch, mr)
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
        StarLaws::held()
            .even_climb
            .one(&[self.l_bgb, self.l_tip, self.t_bgb, self.t_end, t])
    }
}

/// Zero-age helium star luminosity, L_sun (HPT00 eq. 77).
pub fn helium_star_luminosity(mhe: f64) -> f64 {
    StarLaws::held().helium_star_luminosity.one(&[mhe])
}

/// Zero-age helium star radius, R_sun (HPT00 eq. 78).
pub fn helium_star_radius(mhe: f64) -> f64 {
    StarLaws::held().helium_star_radius.one(&[mhe])
}

/// The helium star mass that shines at `l` (eq. 77 inverted by bisection in
/// log mass, fixed 60 steps; the luminosity rises with mass throughout).
// plumbing: a bisection; the luminosity is the block's
pub fn helium_star_mass(l: f64) -> f64 {
    let laws = StarLaws::held();
    let (mut lo, mut hi) = (m::ln(0.3), m::ln(300.0));
    for _ in 0..60 {
        let mid = 0.5 * (lo + hi);
        if laws.helium_star_luminosity.one(&[m::exp(mid)]) < l {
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

/// A white dwarf's radius (solar radii) from its mass (solar): the
/// mass-radius law, floored at a neutron star's (block
/// `sse.remnant.white_dwarf_radius`).
pub fn white_dwarf_radius_rsun(mr: f64) -> f64 {
    StarLaws::held().white_dwarf_radius.one(&[mr])
}
