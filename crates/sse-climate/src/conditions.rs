//! The facts a climate reads. Climate is keyed on **conditions**, never on
//! what kind of object a body is: the same energy balance runs on a planet, a
//! moon, a brown dwarf or anything else with an atmosphere.
//!
//! Spin is **signed**: a negative `rotation_hours` spins backwards against
//! its orbit (Venus, Uranus). The magnitude sets every rate; the sign sets
//! the sense of the Coriolis turn, so winds, storm spin and currents flip.

use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_core::Address;
use std::collections::BTreeMap;

pub const R_GAS: f64 = sse_core::sheet::R_GAS;
/// Earth's air column, kg/m² (1.01325 bar over 9.80665 m/s²).
pub const EARTH_COLUMN_KG_M2: f64 = sse_core::sheet::ATM / sse_core::sheet::G0;

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Conditions {
    pub address: Address,
    pub label: String,
    pub radius_m: f64,
    pub gravity_m_s2: f64,
    /// A surface the air sits on (false: the air goes down until it is no
    /// longer air, as on a giant; climate is then read at the 1 bar level).
    pub solid_surface: bool,
    /// Sidereal rotation period, hours. Negative: spins backwards (retrograde).
    pub rotation_hours: f64,
    /// Keeps one face to the star that lights it.
    #[serde(default)]
    pub star_locked: bool,
    #[serde(default)]
    pub obliquity_deg: f64,
    /// Orbital period around the star, days.
    pub year_days: f64,
    #[serde(default)]
    pub eccentricity: f64,
    /// Where the closest approach falls in the seasons: the planet's solar
    /// longitude at perihelion, degrees from the northern spring equinox.
    #[serde(default)]
    pub perihelion_lon_deg: f64,
    /// Stellar flux at the orbit's semi-major axis, W/m² (the flux at each
    /// moment is this times (a/r)²).
    pub flux_w_m2: f64,
    /// Bond albedo.
    pub albedo: f64,
    /// Mean temperature at the surface (or at 1 bar), K.
    pub t_surface_k: f64,
    /// At the surface (or the reference 1 bar on a giant).
    pub pressure_bar: f64,
    pub mean_molar_kg: f64,
    /// Volume mixing ratios of the air's gases, by formula (`n2`, `co2`, ...).
    #[serde(default)]
    pub gases: BTreeMap<String, f64>,
    /// TC1: the world's own factor on each colourant its air makes (`atmosphere.colourant.<id>`, the Air box),
    /// by the weather pack's colourant id; empty: as nature makes them.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub colourants: BTreeMap<String, f64>,
    /// The surface liquid (`water`, `methane`, ...) when there is one.
    #[serde(default)]
    pub liquid: Option<String>,
    /// What is dissolved in that liquid, solute key (`nacl`, `nh3`) to share
    /// of the liquid's mass: it lowers where the sea freezes.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub sea_dissolved: BTreeMap<String, f64>,
    /// Fraction of the surface under that liquid.
    #[serde(default)]
    pub ocean_fraction: f64,
    /// Heat from inside, W/m² (giants radiate several times what they absorb).
    #[serde(default)]
    pub internal_flux_w_m2: f64,
    /// Ice of the air's gases lying on the ground at the start, by gas,
    /// kg per m² of the whole surface (W8's exchange moves it between ground
    /// and air). Empty: the air is all there is (Mars's seasonal caps come
    /// out of its air).
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub ground_ice_kg_m2: BTreeMap<String, f64>,
    /// W7c: land fraction in equal strips of latitude, south to north,
    /// resampled onto the climate's bands. Empty: every band holds the
    /// world's own land fraction.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub land_by_lat: Vec<f64>,
    /// W7c: coasts crossed going once round each strip of latitude, as
    /// `land_by_lat`. Empty: the pack's `coasts_per_band`.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub coasts_by_lat: Vec<f64>,
    /// EW1: share of each strip (as `land_by_lat`) that is sea deeper than
    /// the shelf break (the ocean block's `deep_sea_m`): how far toward each
    /// pole deep water reaches, where sinking water can go down. Empty:
    /// not known, the sea is taken as deep wherever it is.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub deep_by_lat: Vec<f64>,
    /// EW1: share of each strip's longitudes (sectors about as wide as the
    /// strip is tall) with deep sea somewhere in them: 1 where deep water
    /// runs all the way round, a ring with no coast to hold a current back
    /// (Drake Passage). Empty: not known, a strip with no land is a ring.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub open_by_lat: Vec<f64>,
    /// SH1: bodies and rings that pass between the world and its star.
    #[serde(default, skip_serializing_if = "crate::shade::Shade::is_empty")]
    pub shade: crate::shade::Shade,
    /// MG1: what sunshades and mirrors people built do to the light, already
    /// in `flux_w_m2`: kept beside it so the climate can say why.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub built: Vec<BuiltFlux>,
    /// P3: the air came from the world's own record (a catalogued, measured air) rather than a pack's default,
    /// so a layer only observations explain can be limited to worlds that were observed.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub air_on_record: bool,
    /// A day the world's northern spring began on, counted as the weather counts its days (from the universe's
    /// origin): the weather's seasons are read from it. None: day 0, as for the fixtures. Never written out, because
    /// a climate is kept under its conditions and no climate depends on where day 0 falls.
    #[serde(skip)]
    pub spring_day: Option<f64>,
}

/// One built thing's part in the light falling on a world, W/m² facing the
/// star: more than nothing sent onto it, less than nothing kept off it.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct BuiltFlux {
    pub label: String,
    pub w_m2: f64,
}

impl BuiltFlux {
    /// It in a sentence.
    pub fn why(&self) -> String {
        if self.w_m2 >= 0.0 {
            format!(
                "{} sends {:.4} W/m² of starlight onto it that would have gone past",
                self.label, self.w_m2
            )
        } else {
            format!(
                "{} keeps {:.4} W/m² of its star's light off it",
                self.label, -self.w_m2
            )
        }
    }
}

impl Conditions {
    /// Spin rate, rad/s, signed: negative for a retrograde spin.
    pub fn omega(&self) -> f64 {
        2.0 * m::PI / (self.rotation_hours * 3600.0)
    }

    /// Spin rate, rad/s, always positive (for rates and lengths).
    pub fn spin_rate(&self) -> f64 {
        self.omega().abs()
    }

    /// Spins backwards against its orbit.
    pub fn retrograde(&self) -> bool {
        self.rotation_hours < 0.0
    }

    /// Length of the day under the star, hours: infinite when star-locked.
    /// A retrograde spin adds to the orbit's turn (Venus: 117 days).
    pub fn solar_day_hours(&self) -> f64 {
        if self.star_locked {
            return f64::INFINITY;
        }
        let year_h = self.year_days * 24.0;
        let f = 1.0 / self.rotation_hours - 1.0 / year_h;
        if f.abs() < 1e-12 {
            f64::INFINITY
        } else {
            (1.0 / f).abs()
        }
    }

    /// Pressure scale height at the surface, m: the block
    /// `sse.air.scale_height` in force (BE6c, H = k T / (m g), one writing
    /// for the sky, star activity and the climate), held once per physics.
    pub fn scale_height_m(&self) -> f64 {
        let held = sse_physics::memo("sse-climate.scale_height", || {
            let n_a = sse_physics::constant_or_base("N_A").unwrap_or(f64::NAN);
            (sse_physics::law("sse.air.scale_height").ok(), n_a)
        });
        let (law, n_a) = (&held.0, held.1);
        let molecule_kg = self.mean_molar_kg / n_a;
        law.as_ref()
            .and_then(|l| {
                l.run1(&[self.t_surface_k, molecule_kg, self.gravity_m_s2])
                    .ok()
            })
            .unwrap_or(0.0)
    }

    /// Mass of air above each square metre of ground, kg/m².
    pub fn column_kg_m2(&self) -> f64 {
        self.pressure_bar * 1.0e5 / self.gravity_m_s2
    }

    /// Sunlight absorbed, averaged over the sphere, W/m²: less what the
    /// bodies and rings in the way take over the year (SH1).
    pub fn absorbed_w_m2(&self) -> f64 {
        self.flux_w_m2 * self.shade.kept_share() * (1.0 - self.albedo) / 4.0
    }

    /// Sunlight arriving that the world keeps, W/m² facing the star: less
    /// what the bodies and rings in the way take over the year (SH1).
    pub fn kept_flux_w_m2(&self) -> f64 {
        self.flux_w_m2 * self.shade.kept_share()
    }

    /// How warm the world would be as a bare ball in its kept sunlight, K:
    /// the block in force (`sse_physics::warmth::bare_k`, BE6).
    pub fn t_eq_k(&self) -> f64 {
        sse_physics::warmth::bare_k(self.kept_flux_w_m2(), self.albedo)
    }

    /// Effective (emission) temperature from sunlight and internal heat, K:
    /// the bare temperature with its own heat on top, through the blocks in
    /// force (`sse_physics::warmth::glow_k`, BE6).
    pub fn t_eff_k(&self) -> f64 {
        sse_physics::warmth::glow_k(self.kept_flux_w_m2(), self.albedo, self.internal_flux_w_m2)
    }

    pub fn land_fraction(&self) -> f64 {
        if self.solid_surface {
            (1.0 - self.ocean_fraction).clamp(0.0, 1.0)
        } else {
            0.0
        }
    }
}

/// Facts beyond a body's surface envelope that the climate needs. Fixtures,
/// the chart, the formation run and V3 imports give them; whatever is still
/// missing takes the pack's stated defaults, and the reader is told which.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Extra {
    /// Signed: negative spins backwards.
    #[serde(default)]
    pub rotation_hours: Option<f64>,
    #[serde(default)]
    pub obliquity_deg: Option<f64>,
    #[serde(default)]
    pub year_days: Option<f64>,
    #[serde(default)]
    pub perihelion_lon_deg: Option<f64>,
    #[serde(default)]
    pub flux_w_m2: Option<f64>,
    #[serde(default)]
    pub albedo: Option<f64>,
    #[serde(default)]
    pub mean_molar_kg: Option<f64>,
    #[serde(default)]
    pub gases: Option<BTreeMap<String, f64>>,
    /// TC1: the world's own colourant factors (`atmosphere.colourant.<id>`).
    #[serde(default)]
    pub colourants: Option<BTreeMap<String, f64>>,
    #[serde(default)]
    pub liquid: Option<String>,
    #[serde(default)]
    pub ocean_fraction: Option<f64>,
    #[serde(default)]
    pub internal_flux_w_m2: Option<f64>,
    /// W7c: land fraction in equal latitude strips (see
    /// [`Conditions::land_by_lat`]).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub land_by_lat: Option<Vec<f64>>,
    /// W7c: coasts crossed going round each strip.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub coasts_by_lat: Option<Vec<f64>>,
    /// EW1: deep sea in equal latitude strips (see [`Conditions::deep_by_lat`]).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub deep_by_lat: Option<Vec<f64>>,
    /// EW1: deep sea all round, by strip (see [`Conditions::open_by_lat`]).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub open_by_lat: Option<Vec<f64>>,
}
