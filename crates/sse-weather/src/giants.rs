//! W3: giants (weather design section 3). Belts and zones between alternating
//! jets, storm families drawn from pack rates, and the polar regime chosen by
//! rule from the Burger number.
//!
//! - **Bands**: the S6 cloud deck's layout (`sse-surface` `regimes::cloud_deck`):
//!   jets = round(½ sqrt(a Ω / U)) from the Rhines scale, 2 × jets bands of
//!   one Rhines width each, evenly spaced in latitude. Here the bands are mirrored about
//!   the equator: an equatorial zone, then belt, zone, ... poleward, so the
//!   prograde jets sit on the poleward edge of each zone.
//! - **Polar jet**: one polar Rhines length from the pole, L = (U a² / 2Ω)^⅓
//!   (Rhines arrest on the polar γ-plane f = 2Ω(1 − r²/2a²)).
//! - **Polar regime**: Burger number Bu = (L_d / a)², L_d = N H / 2Ω.
//!   Low Bu: a ring of cyclones; middle: one compact polar vortex; high Bu:
//!   a large cyclonic polar vortex, drawn as a broad cap (Brueshaber,
//!   Sayanagi and Dowling 2019). Weak internal heat also gives the broad
//!   cap: moist convection drives the polar cyclone (O'Neill, Emanuel and
//!   Flierl 2015), but the W/m² cut is ours.
//! - **Polygon jet**: a rule fitted to Saturn's hexagon. Sides
//!   n = round(2π a cos φ_jet / (k L_d(φ_jet))), clamped to the pack's range.
//! - **Storms**: great ovals and strings of ovals in zones (gas giants), dark
//!   spots (ice giants), planet-circling outbreaks (cool gas giants). Each
//!   family is drawn per era window keyed by the window's index, so a storm
//!   alive on a day has the same id, track and position whichever date asks.
//!   Storms drift with the local zonal wind: Δλ = u Δt / (a cos φ).

use crate::conditions::Conditions;
use crate::contract::*;
use crate::settings::Reference;
use serde::{Deserialize, Serialize};
use sse_core::draw::{Draws, Seed, Stream};
use sse_core::math as m;
use sse_core::order::Order as _;
use sse_core::sphere;
use sse_surface::atlas::TileKey;
use std::collections::BTreeMap;

const G: f64 = sse_core::sheet::G;
const M_EARTH_KG: f64 = sse_core::sheet::M_EARTH;
const DAY_S: f64 = sse_core::sheet::DAY;
pub(crate) const YEAR_D: f64 = sse_core::sheet::YR_JULIAN / sse_core::sheet::DAY;
pub(crate) const DEG: f64 = 180.0 / m::PI;

/// Keyed stream for storms (ovals, strings, dark spots, outbreaks).
pub const STORMS_STREAM: &str = "weather.giants.storms.v1";
/// Keyed stream for the polar features (ring counts, transition, orientation).
pub const POLES_STREAM: &str = "weather.giants.poles.v1";
/// `born` of a permanent feature (the contract's `ends` uses `f64::MAX`).
pub const ALWAYS: f64 = f64::MIN;

// ---------------------------------------------------------------- settings

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Bands {
    /// Jet speed scale, m/s: the bands' winds and the polar jet.
    pub wind_gas_m_s: f64,
    pub wind_ice_m_s: f64,
    /// Local eddy speed the Rhines scale reads, m/s (not the jet speed).
    pub eddy_gas_m_s: f64,
    pub eddy_ice_m_s: f64,
    pub ice_giant_mass_earth: f64,
    /// Retrograde jets are this fraction of the prograde (S6: 0.5).
    pub retrograde_ratio: f64,
    /// Equatorial wind as a fraction of the wind scale.
    pub equator_gas: f64,
    pub equator_ice: f64,
    /// Bands (from the equator) the equatorial jet spans.
    pub equatorial_bands_gas: u32,
    pub equatorial_bands_ice: u32,
    /// How fast a band's air must rise or sink (`sse.weather.band_overturning`), m/s, to give the full difference
    /// between a zone and a belt; slower air gives a share of it. Zero: every band has the full difference.
    #[serde(default)]
    pub overturning_full_m_s: f64,
    #[serde(default)]
    pub overturning_source: String,
    pub source: String,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Stratification {
    /// Brunt-Väisälä frequency, s⁻¹.
    pub brunt_s: f64,
    pub source: String,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Polar {
    /// Bu at or below: ring of cyclones (a / L_d ≥ 40).
    pub ring_bu_max: f64,
    /// Bu at or above: one polar vortex (a / L_d ≤ 30). Between: drawn.
    pub single_bu_min: f64,
    /// Bu at or above: diffuse cap.
    pub diffuse_bu_min: f64,
    /// Internal heat below this: diffuse cap (weak convective forcing).
    pub diffuse_internal_max_w_m2: f64,
    pub ring_counts: Vec<u32>,
    /// Ring cyclone diameter in deformation radii, and the gap between them.
    pub ring_cyclone_ld: f64,
    pub ring_gap: f64,
    /// Polar vortex diameter in deformation radii.
    pub vortex_ld: f64,
    /// The ring of sinking air round each polar cyclone: how far out (in its radii), how wide, and the share of the
    /// cloud it clears.
    #[serde(default)]
    pub shield_r: f64,
    #[serde(default)]
    pub shield_width: f64,
    #[serde(default)]
    pub shield_clear: f64,
    /// Polar jet speed as a fraction of the wind scale.
    pub polar_jet_u: f64,
    pub source: String,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct PolarJet {
    pub source: String,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Polygon {
    /// Polar regimes that keep a coherent circumpolar jet.
    pub regimes: Vec<String>,
    pub min_lat_deg: f64,
    /// k: one polygon side is k deformation radii (at the jet) long.
    pub wavelength_ld: f64,
    pub min_sides: u32,
    pub max_sides: u32,
    pub min_jet_m_s: f64,
    pub source: String,
}

/// A family of drawn storms.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Family {
    /// Contract kind (`oval`, `dark-spot`).
    pub kind: String,
    /// `gas` or `ice`.
    pub applies: String,
    /// New systems per Earth year on the whole giant.
    pub per_year: f64,
    /// Era window, days: storms are drawn per window, keyed by its index.
    pub window_days: f64,
    /// Life, years, log-uniform between the two.
    pub life_years: [f64; 2],
    /// Size as a fraction of the zone's width, when nonzero.
    pub size_band: [f64; 2],
    /// `size_band` is the storm's north–south extent, not its mean width: it can be wider than its zone, pushing
    /// the jets either side aside (as the Great Red Spot does), and its east–west length then follows from its shape
    /// in the shear (`sheared_aspect`).
    #[serde(default, skip_serializing_if = "is_false")]
    pub size_band_north_south: bool,
    /// The least Rossby number a long-lived vortex of this family keeps, its core's vorticity over the planet's
    /// f: a vortex larger than its winds can hold against the spin is not drawn that large (zero: no limit).
    #[serde(default)]
    pub min_rossby: f64,
    /// It wears down from its edge as the eddies round it strip it (`sse.weather.vortex_width_left`), so its life
    /// follows from how large it was born (`sse.weather.vortex_wear_life`), held between `life_years`, and it is
    /// born in a zone by how hard that zone's shear can roll up (`sse.weather.zone_roll_up`). Off: the life is
    /// drawn, the size is kept and every zone is as likely.
    #[serde(default, skip_serializing_if = "is_false")]
    pub wears: bool,
    /// Size in km, when `size_band` is zero.
    #[serde(default)]
    pub size_km: [f64; 2],
    /// Peak wind as a fraction of the wind scale.
    pub strength_u: [f64; 2],
    /// Members per system (strings), inclusive.
    pub members: [u32; 2],
    /// |latitude| range; zero: inside a zone poleward of the equatorial one.
    pub lat_deg: [f64; 2],
    pub because: String,
    pub source: String,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Outbreaks {
    pub chance_per_cycle: f64,
    pub duration_days: f64,
    /// Days for the disturbance to wrap the planet.
    pub encircle_days: f64,
    /// The bright head's width, in deformation radii.
    pub head_ld: f64,
    /// Width of the disturbed band, in deformation radii.
    pub band_ld: f64,
    pub lat_max_deg: f64,
    pub strength_m_s: f64,
    pub because: String,
    pub source: String,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Chemistry {
    pub max_k: f64,
    /// Condensates of the low, middle and high layer.
    pub layers: [String; 3],
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct GiantClouds {
    pub zone_cover: f64,
    pub belt_cover: f64,
    pub zone_tau: f64,
    pub belt_tau: f64,
    pub mid_cover: f64,
    pub mid_tau: f64,
    pub low_cover: f64,
    pub low_tau: f64,
    /// Haze optical depth in a diffuse polar cap.
    pub cap_tau: f64,
    pub chemistry: Vec<Chemistry>,
    /// Typical effective radius of each condensate's deck, µm (K-c); a
    /// condensate not listed has no measured size held.
    #[serde(default)]
    pub particle_radius_um: BTreeMap<String, f64>,
    /// What colours the air beyond its gases and clouds (TC1): hazes and stains made from its trace gases, each
    /// formed by the air's state (`crate::colourants`).
    #[serde(default)]
    pub colourants: Vec<crate::colourants::Colourant>,
    /// Under this share of anything but hydrogen and helium, by molecules, the air is too poor in heavy
    /// material to make much cloud or colour, and the world says so (TC1).
    #[serde(default)]
    pub metal_poor_share: f64,
    /// How the decks' heights are worked out (W-heights).
    #[serde(default)]
    pub heights: Option<DeckHeights>,
    /// Decks from the air's own mix (P1); without it every giant takes the temperature table.
    #[serde(default)]
    pub mix: Option<MixClouds>,
    /// A thick cloud layer that retrievals see and no condensation model yet explains (P3); without it there is
    /// none.
    #[serde(default)]
    pub main_layer: Option<MainLayer>,
    /// The hazes held where a gas condenses (L4: Uranus's and Neptune's Aerosol-2 at the methane deck, Aerosol-1
    /// at the hydrogen sulphide deck); none: no such haze.
    #[serde(default)]
    pub condensation_hazes: Vec<CondensationHaze>,
    pub source: String,
}

/// The haze an ice giant holds where its methane condenses (L4), as Irwin et al. 2022 retrieve it: photochemical
/// haze settling from the stratosphere, coated by the condensing gas and held in the stable layer there, the
/// layer whose depth sets how pale the world is. Where it reaches, it is what that level shows, so it takes the
/// place of the condensing gas's own deck: the same height, the haze's optics, the retrieved depth. An observed,
/// cited stand-in (fudge row L4-condensation-haze) until a haze model (made by sunlight, swept out by the gas's
/// snow) replaces it.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CondensationHaze {
    /// The gas whose deck it sits at.
    pub condenses: String,
    /// Its name on the layout, and the data sheet's row for its optics.
    pub material: String,
    /// The particles' effective radius, µm.
    pub particle_um: f64,
    /// The retrieved worlds, by their own heat from inside: between them the depth follows the heat on a log scale,
    /// beyond them it holds the nearer world's.
    pub anchors: Vec<HazeAnchor>,
    /// The sheet's row for the same haze darkened, drawn for a share of it inside a dark spot (Irwin et al. 2022:
    /// dark spots are this layer's particles darkened); none: a dark spot thins the top deck instead.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub darkened: Option<String>,
    pub source: String,
}

/// One retrieved world's haze.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct HazeAnchor {
    pub world: String,
    /// Its own heat from inside, W/m².
    pub heat_w_m2: f64,
    /// Optical depth as retrieved, and the wavelength, nm.
    pub tau: f64,
    pub at_nm: f64,
    /// The same depth at 550 nm, where a deck's depth is given (the sheet's index through the Mie series; a test
    /// holds the two together).
    pub tau_550: f64,
}

impl CondensationHaze {
    // plumbing: reads the pack's table between its rows, evenly in the log of the heat.
    /// The haze's depth at 550 nm for a giant with this heat from inside.
    pub fn tau_550(&self, heat_w_m2: f64) -> Option<f64> {
        let mut a: Vec<&HazeAnchor> = self.anchors.iter().collect();
        a.order_by(|x, y| x.heat_w_m2.total_cmp(&y.heat_w_m2));
        let (lo, hi) = (*a.first()?, *a.last()?);
        if heat_w_m2 <= lo.heat_w_m2 || a.len() == 1 {
            return Some(lo.tau_550);
        }
        if heat_w_m2 >= hi.heat_w_m2 {
            return Some(hi.tau_550);
        }
        let w = a.windows(2).find(|w| heat_w_m2 <= w[1].heat_w_m2)?;
        let f = (m::ln(heat_w_m2) - m::ln(w[0].heat_w_m2))
            / (m::ln(w[1].heat_w_m2) - m::ln(w[0].heat_w_m2));
        Some(w[0].tau_550 + (w[1].tau_550 - w[0].tau_550) * f)
    }
}

/// The main cloud as telescopes retrieve it (P3): an observed, cited stand-in for a layer that equilibrium
/// condensation does not make (Jupiter's thick cloud near 1.4 bar, under the ammonia ice). Drawn with the block
/// `sse.weather.cloud_layer_seen`. Where it applies is the one switch: `reach`.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct MainLayer {
    /// `state`: any giant whose air is in the observed state (`needs`, `t1_range_k`) and reaches `base_k`.
    /// `catalogued`: the same, and only where the world's air comes from its own record (an observed world).
    pub reach: String,
    /// What it is called on the layout (and looked up on the data sheet for its colour).
    pub condensate: String,
    /// The gases the layer forms with, each with the least share of the air the retrieved giants hold: an air
    /// holding less draws the layer thinner in proportion, and none of it draws none.
    pub needs: BTreeMap<String, f64>,
    /// The 1 bar temperatures of the retrieved giants, K: the state the observations cover.
    pub t1_range_k: [f64; 2],
    /// Beyond that range the layer fades to nothing over this many kelvin (outside what was observed).
    pub fade_k: f64,
    /// Temperature at its base, K: it sits where the giant's profile reaches this temperature.
    pub base_k: f64,
    /// Its depth as a deck, in pressure scale heights (where it is placed; its optical depth comes from the
    /// retrieved profile below).
    pub depth_h: f64,
    /// The retrieval as published: optical depth per bar at the profile's peak over a zone, at `at_nm`.
    pub per_bar: f64,
    pub at_nm: f64,
    /// The same at 550 nm, the colour column's reference, and the particles' extinction efficiency there: both
    /// from the sheet's `main-cloud` index by Mie over the size spread (a kernel test holds them to it).
    pub per_bar_550: f64,
    pub extinction_550: f64,
    /// The profile's width in ln p (it is Gaussian in ln p, peaking at the layer's base).
    pub width_ln_p: f64,
    /// The particles' effective radius, µm, and density, kg/m³.
    pub particle_um: f64,
    pub particle_kg_m3: f64,
    /// Its depth over a belt as a share of a zone's (zones thicker, Braude et al. 2020 section 5.2), from the
    /// retrievals that give both, not the table decks' ratio; absent: the same everywhere.
    #[serde(default = "whole")]
    pub belt_share: f64,
    pub source: String,
}

fn whole() -> f64 {
    1.0
}

/// Clouds from the air's own mix (P1): every substance on the data sheet that can condense, tested on the giant's
/// temperature profile; the cloud held and its particles from Ackerman and Marley 2001 (the blocks
/// `sse.weather.cloud_particle_size` and `sse.weather.cloud_column`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct MixClouds {
    /// How fast the particles fall against how fast the air mixes them (Ackerman and Marley's f_sed).
    pub f_sed: f64,
    pub source: String,
}

/// Something on the data sheet that can make a cloud on a giant (P1): one gas condensing on its own vapour curve,
/// or two gases reacting into a solid where their partial pressures' product passes an equilibrium constant.
#[derive(Clone, PartialEq, Debug, Default)]
pub struct Condensable {
    /// The sheet's substance id (`nh3`, `nh4sh`).
    pub id: String,
    /// The sheet's plain name.
    pub name: String,
    /// The gas it condenses from, or the two that react.
    pub gases: Vec<String>,
    pub molar_kg: f64,
    pub solid_kg_m3: f64,
    pub liquid_kg_m3: f64,
    /// A gas with a vapour curve (the climate's own volatile).
    pub vapour: Option<sse_climate::settings::Substance>,
    /// log10 K = A − B / T, K in atm² (two gases reacting into a solid).
    pub log10_kp_atm2: Option<[f64; 2]>,
    /// One atmosphere in bar, read from the sheet (the unit of `log10_kp_atm2`).
    pub atm_bar: f64,
    /// Heat given out as a kilogram forms, J/kg: as ice and as liquid. A vapour reads the sheet's latent heats
    /// (else its curve's own slope); a pair reads its reaction's enthalpy from the fit's slope, ΔH = B ln 10 R.
    pub latent_solid_j_kg: f64,
    pub latent_liquid_j_kg: f64,
}

/// Everything on the stack's data sheet that can make a giant's cloud: the volatiles with a vapour curve
/// (`sse.volatile.species`), then the solids made from two gases (`phases.condenses_from`).
pub fn condensables(stack: &[sse_pack::PackManifest]) -> Result<Vec<Condensable>, String> {
    let sheet = sse_climate::settings::sheet(stack)?;
    // The reaction fits are in atmospheres; the sheet says how many bar that is.
    let atm_bar = sheet
        .constant("atm")
        .ok_or("master data sheet: no constant atm")?
        / 1e5;
    let dens = |id: &str, k: &str| -> Option<f64> {
        sheet
            .row("substances", id)?
            .get("phases")?
            .get(k)?
            .get("v")?
            .as_f64()
    };
    let mut out = vec![];
    for v in sse_climate::settings::volatile_species(stack)? {
        out.push(Condensable {
            id: v.gas.clone(),
            name: v.name.clone(),
            gases: vec![v.gas.clone()],
            molar_kg: v.molar_kg,
            solid_kg_m3: dens(&v.gas, "density_solid").unwrap_or(v.condensed_kg_m3),
            liquid_kg_m3: dens(&v.gas, "density_liquid").unwrap_or(v.condensed_kg_m3),
            latent_solid_j_kg: dens(&v.gas, "latent_sublimation").unwrap_or(v.latent_j_kg),
            latent_liquid_j_kg: dens(&v.gas, "latent_vaporisation").unwrap_or(v.latent_j_kg),
            vapour: Some(v),
            log10_kp_atm2: None,
            atm_bar,
        });
    }
    if let Some(rows) = sheet.tables.get("substances") {
        for (id, row) in rows {
            let Some(cf) = row.get("phases").and_then(|p| p.get("condenses_from")) else {
                continue;
            };
            let gases: Vec<String> = cf
                .get("gases")
                .and_then(|g| g.as_array())
                .map(|a| {
                    a.iter()
                        .filter_map(|x| x.as_str().map(String::from))
                        .collect()
                })
                .unwrap_or_default();
            let coeffs: Vec<f64> = cf
                .get("coeffs")
                .and_then(|g| g.as_array())
                .map(|a| a.iter().filter_map(|x| x.as_f64()).collect())
                .unwrap_or_default();
            if cf.get("fit").and_then(|f| f.as_str()) != Some("log10-kp-atm2")
                || gases.len() != 2
                || coeffs.len() != 2
            {
                return Err(format!(
                    "substance {id}: condenses_from needs two gases and a log10-kp-atm2 fit [A, B]"
                ));
            }
            let mk = sheet
                .molar_mass_kg_mol(id)
                .ok_or_else(|| format!("substance {id}: no molar mass"))?;
            let solid = dens(id, "density_solid").ok_or_else(|| {
                format!("substance {id}: a solid made from two gases needs its density")
            })?;
            let name = row
                .get("names")
                .and_then(|n| n.get("plain"))
                .and_then(|v| v.as_str())
                .unwrap_or(id)
                .to_string();
            // The reaction's heat, from its fit's slope.
            let latent_j_kg =
                sse_physics::run("sse.weather.condensation_latent_heat", &[coeffs[1], mk])
                    .map_err(|e| format!("substance {id}: {e}"))?[0];
            out.push(Condensable {
                id: id.clone(),
                name,
                gases,
                molar_kg: mk,
                solid_kg_m3: solid,
                liquid_kg_m3: solid,
                vapour: None,
                log10_kp_atm2: Some([coeffs[0], coeffs[1]]),
                atm_bar,
                latent_solid_j_kg: latent_j_kg,
                latent_liquid_j_kg: latent_j_kg,
            });
        }
    }
    Ok(out)
}

/// A deck's base is where its vapour saturates on the giant's adiabat
/// (W-heights): x p = p_sat(T(p)), with T = T₁ (p / 1 bar)^κ below the
/// tropopause and isothermal above it.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct DeckHeights {
    pub tropopause_bar: f64,
    /// Deck thickness in pressure scale heights.
    pub thickness_h: f64,
    /// Base pressure of the low, middle and high deck where no vapour curve
    /// or abundance is held, bar.
    pub fallback_bar: [f64; 3],
    pub source: String,
}

/// The weather pack's giant settings (`provides.other.weather_giants`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct GiantSettings {
    pub bands: Bands,
    pub stratification: Stratification,
    pub polar: Polar,
    pub polar_jet: PolarJet,
    pub polygon: Polygon,
    pub ovals: Family,
    pub strings: Family,
    pub dark_spots: Family,
    pub outbreaks: Outbreaks,
    pub clouds: GiantClouds,
    pub stirring: Stirring,
    pub references: Vec<Reference>,
    /// What on the stack's data sheet can condense (P1), filled from the stack, never from the pack's own text.
    #[serde(skip)]
    pub condensables: Vec<Condensable>,
}

/// How a giant's eddies are drawn (WS2, `weather_giants.stirring`). Their speed comes from the blocks
/// `sse.weather.eddy_power` and `sse.weather.cascade_speed`, their fate in shear from `sse.weather.torn_by_shear`.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Stirring {
    /// Pressure at the base of the weather layer, bar: the layer whose mass the heat stirs.
    pub weather_layer_bar: f64,
    /// Share of a band's area covered by eddies of each doubling of size.
    pub eddy_area_share_per_octave: f64,
    /// How many of its own turns an eddy that the shear does not tear lives.
    pub eddy_life_turns: f64,
    /// A deck's particle radius where the pack holds none, µm (WS3, the renewal time).
    pub fallback_particle_um: f64,
    /// The deepest deck's gas share of the air below its cloud where the world's air holds none, by
    /// molecules (WS3b, the overturn time): solar water's.
    pub fallback_deep_mole_fraction: f64,
    /// The picture's reads of young cloud: how many ages along each path back to the stir horizon (JB3).
    pub stir_reads: u32,
    /// The picture width the stir horizon is worked out for, pixels round the equator (JB3).
    pub stir_face_px: f64,
    /// Seconds of screen time an eddy one deformation radius wide takes to turn once at the clock's rolling rate
    /// (JB6, design 12.4).
    pub roll_screen_s: f64,
    /// Each eddy lifts cloud or clears it, as a small zone or belt of its own ([`crate::eddies::lifts`]).
    #[serde(default)]
    pub eddies_lift: bool,
    /// How many of the widest lasting spots and barges the stirring carries whole, as it does the great ovals; the
    /// narrower ones ride as eddies. Each costs every stirred pixel a look.
    #[serde(default)]
    pub spots_whole: u32,
    #[serde(default)]
    pub eddies_lift_source: String,
    pub source: String,
}

impl GiantSettings {
    /// The last pack in the stack that provides `weather_giants` wins.
    pub fn from_packs(stack: &[sse_pack::PackManifest]) -> Result<Self, String> {
        let v = stack
            .iter()
            .rev()
            .find_map(|p| p.provides.other.get("weather_giants"))
            .ok_or("no pack provides weather_giants settings")?;
        let mut s: GiantSettings = serde_json::to_value(v)
            .and_then(serde_json::from_value)
            .map_err(|e| format!("weather_giants settings: {e}"))?;
        if s.references
            .iter()
            .any(|r| r.doi.is_none() && r.url.is_none())
        {
            return Err("every weather_giants reference needs a DOI or a URL".into());
        }
        let p = &s.polygon;
        if p.wavelength_ld <= 0.0 || p.min_sides < 3 || p.max_sides < p.min_sides {
            return Err("polygon needs wavelength_ld > 0 and 3 <= min_sides <= max_sides".into());
        }
        if s.polar.ring_counts.is_empty() || s.clouds.chemistry.is_empty() {
            return Err("ring_counts and chemistry must not be empty".into());
        }
        if !(s.polar.ring_bu_max <= s.polar.single_bu_min
            && s.polar.single_bu_min <= s.polar.diffuse_bu_min)
        {
            return Err("polar Burger thresholds must rise: ring <= single <= diffuse".into());
        }
        for f in [&s.ovals, &s.strings, &s.dark_spots] {
            if f.window_days <= 0.0 || f.life_years[0] <= 0.0 || f.life_years[1] < f.life_years[0] {
                return Err(format!("storm family {}: bad window or life", f.kind));
            }
        }
        if let Some(mx) = &s.clouds.mix {
            if !(mx.f_sed >= 0.0 && mx.f_sed.is_finite()) {
                return Err("clouds.mix.f_sed must be zero or more".into());
            }
        }
        if let Some(ml) = &s.clouds.main_layer {
            if ml.reach != "state" && ml.reach != "catalogued" {
                return Err(format!(
                    "clouds.main_layer.reach must be state or catalogued, got {}",
                    ml.reach
                ));
            }
            let pos = [
                ml.base_k,
                ml.depth_h,
                ml.particle_um,
                ml.particle_kg_m3,
                ml.fade_k,
                ml.at_nm,
                ml.extinction_550,
                ml.width_ln_p,
            ];
            let bad_needs = ml.needs.values().any(|v| !(*v > 0.0 && v.is_finite()));
            if pos.iter().any(|v| !(*v > 0.0 && v.is_finite()))
                || [ml.per_bar, ml.per_bar_550]
                    .iter()
                    .any(|v| !(*v >= 0.0 && v.is_finite()))
                || bad_needs
                || ml.t1_range_k[0] > ml.t1_range_k[1]
                || ml.t1_range_k.iter().any(|t| !t.is_finite())
            {
                return Err("clouds.main_layer: temperatures, depth, fade, shares and particles must be more than zero, the range low to high".into());
            }
        }
        for h in &s.clouds.condensation_hazes {
            let bad = h.anchors.iter().any(|a| {
                !(a.heat_w_m2 > 0.0 && a.tau >= 0.0 && a.tau_550 >= 0.0 && a.at_nm > 0.0)
                    || !(a.heat_w_m2.is_finite() && a.tau_550.is_finite())
            });
            if h.anchors.is_empty() || bad || h.particle_um <= 0.0 || h.particle_um.is_nan() {
                return Err("clouds.condensation_hazes: at least one anchor, each with heat above zero and depths zero or more, and particles above zero".into());
            }
        }
        s.condensables = condensables(stack)?;
        Ok(s)
    }
}

/// The base weather pack's giant settings.
pub fn base_settings() -> GiantSettings {
    GiantSettings::from_packs(&[crate::scenario::base_weather_pack()]).expect("giant settings")
}

impl sse_physics::Settings for GiantSettings {
    const KEY: &'static str = "weather_giants";
    fn from_stack(stack: &[sse_pack::PackManifest]) -> Result<Self, String> {
        GiantSettings::from_packs(stack)
    }
}

// ---------------------------------------------------------------- layout

/// One pole's regime and features.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Pole {
    pub north: bool,
    /// `cyclone-ring`, `single-vortex` or `diffuse-cap`.
    pub regime: String,
    /// `rule`, or `drawn` when the Burger number sits in the transition.
    pub evidence: String,
    /// Cyclones in the ring (0 unless a ring).
    pub ring_count: u32,
    /// Longitude of the first ring cyclone or polygon vertex.
    pub orient_lon_deg: f64,
    /// Polygon sides (0: no polygon).
    pub polygon_sides: u32,
    pub why: Vec<String>,
}

/// Everything about a giant's bands and poles, from the conditions alone.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct GiantLayout {
    /// From gravity and radius: g a² / G.
    pub mass_earth: f64,
    pub ice: bool,
    pub wind_scale_m_s: f64,
    /// Local eddy speed the Rhines scale reads, m/s.
    #[serde(default)]
    pub eddy_m_s: f64,
    pub jets: u32,
    /// Band edges pole to pole (the S6 cloud deck's).
    pub band_edges_deg: Vec<f64>,
    /// Where the equator's own stream ends: the bands inside it, and its latitude, degrees
    /// (`sse.climate.equatorial_jet_edge`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub band_edge: Option<(u32, f64)>,
    /// How much of the full zone-to-belt difference each band has, 0 to 1, from the equator: its air's rise or fall
    /// (`sse.weather.band_overturning`) against the speed that gives all of it.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub band_strength: Vec<f64>,
    pub scale_height_km: f64,
    /// Deformation radius at the pole, km.
    pub deformation_km: f64,
    pub burger: f64,
    pub a_over_ld: f64,
    pub polar_jet_lat_deg: f64,
    pub polar_jet_m_s: f64,
    /// Deformation radius at the polar jet's latitude, km.
    pub jet_deformation_km: f64,
    /// Waves the jet's latitude circle holds: 2π a cos φ / (k L_d), unrounded.
    pub polygon_waves: f64,
    /// The condition for a polygon, apart from the pole's regime.
    pub polygon_jet_ok: bool,
    pub polygon_why: String,
    /// North, then south.
    pub poles: Vec<Pole>,
    /// Each deck's condensate, deepest first (the same order as `decks`).
    pub layers: Vec<String>,
    /// The cloud decks, deepest first (P1): from the air's own mix where anything in it condenses, else the
    /// temperature table's three.
    #[serde(default)]
    pub decks: Vec<Deck>,
    /// The colourants the air makes (TC1), and why each of the rest does not form.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub colourants: Vec<crate::colourants::Made>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub colour_why_not: Vec<crate::colourants::NotMade>,
    pub why: Vec<String>,
    /// Spins backwards: every wind and vortex is mirrored, as the Coriolis
    /// term's sign is (visual polish check 10).
    #[serde(default, skip_serializing_if = "is_false")]
    pub retrograde: bool,
}

impl GiantLayout {
    /// How its bands lie over latitude.
    pub fn bands(&self) -> sse_climate::circulation::GiantBands {
        sse_climate::circulation::GiantBands {
            jets: self.jets,
            edge: self.band_edge,
        }
    }
}

fn is_false(b: &bool) -> bool {
    !*b
}

/// +1 for a world spinning forwards, -1 backwards: the sign of f = 2Ω sin φ
/// in the northern hemisphere, which every wind and vortex sense follows.
pub(crate) fn spin_sign(l: &GiantLayout) -> f64 {
    if l.retrograde {
        -1.0
    } else {
        1.0
    }
}

pub(crate) fn draws(c: &Conditions, stream: &str) -> Draws {
    Draws::new(
        Seed::from_text(&c.address.to_string()),
        c.address.clone(),
        Stream::new(stream).expect("stream name"),
    )
}

/// Mass in Earth masses from surface gravity and radius.
pub fn mass_earth(c: &Conditions) -> f64 {
    c.gravity_m_s2 * c.radius_m * c.radius_m / G / M_EARTH_KG
}

/// Jets from the Rhines scale and the eddy speed, as the S6 cloud deck (the
/// one count, W7a).
pub fn jets(a: f64, omega: f64, eddy: f64) -> u32 {
    sse_climate::circulation::giant_jets(a, omega, eddy)
}

/// The S6 band edges, pole to pole: −90 + 180 i / 2J degrees.
/// How much of the full zone-to-belt difference each band has, equatorward first ([`GiantLayout::band_strength`]),
/// read at each band's middle.
fn band_strengths(
    gs: &GiantSettings,
    c: &Conditions,
    b: &sse_climate::circulation::GiantBands,
    eddy_m_s: f64,
) -> Vec<f64> {
    let full = gs.bands.overturning_full_m_s;
    if full <= 0.0 {
        return vec![];
    }
    let at = |x: f64| b.lat(x) / DEG;
    (0..b.jets)
        .map(|k| {
            let k = k as f64;
            sse_physics::run(
                "sse.weather.band_overturning",
                &[
                    // plumbing: the eddies slacken poleward with the band winds' own envelope, as the bands' spacing has it
                    eddy_m_s * m::cos(at(k + 0.5)),
                    c.scale_height_m(),
                    c.spin_rate(),
                    at(k + 0.5),
                    (at(k + 1.0) - at(k)) * c.radius_m,
                ],
            )
            // plumbing: a share of the full difference, never more than all of it
            .map_or(1.0, |v| (v[0] / full).min(1.0))
        })
        .collect()
}

/// A band's strength at a band coordinate, evenly between the bands' middles; whole where none are held.
fn strength_at(l: &GiantLayout, x: f64) -> f64 {
    let s = &l.band_strength;
    let Some(last) = s.len().checked_sub(1) else {
        return 1.0;
    };
    let y = (x - 0.5).clamp(0.0, last as f64);
    let i = (y as usize).min(last);
    let t = y - i as f64;
    s[i] + (s[(i + 1).min(last)] - s[i]) * t
}

/// Deformation radius N H / f at a latitude, m (`sse.weather.deformation_radius`); without end on a world that
/// does not turn.
pub fn deformation_m(gs: &GiantSettings, c: &Conditions, lat_deg: f64) -> f64 {
    sse_physics::run(
        "sse.weather.deformation_radius",
        &[
            gs.stratification.brunt_s,
            c.scale_height_m(),
            c.spin_rate(),
            lat_deg.abs().max(1.0) / DEG,
        ],
    )
    .map_or(f64::INFINITY, |v| v[0])
}

/// One cloud deck on a giant (P1), as the layout works it out once for the whole world.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Deck {
    /// What it is made of: the sheet's plain name, with " ice" when it forms below the substance's triple point.
    pub condensate: String,
    /// The gas it condenses from, or the two that react (empty for a table deck).
    pub gases: Vec<String>,
    pub base_bar: f64,
    pub top_bar: f64,
    pub base_k: f64,
    /// The share of the air below the base it draws on, by molecules (the scarcer gas of a pair).
    pub share: f64,
    /// Cloud kept above each square metre on average, kg/m² (`sse.weather.cloud_held`): the smaller of a fresh
    /// updraft's cloud and what the giant's own heat can keep making against snow-out.
    pub column_kg_m2: f64,
    /// The cloud a fresh updraft would hold, kg/m², and its optical depth (`sse.weather.cloud_column`): the
    /// supply-limited cloud of a storm, where rising air brings the gas faster than the mean heat flux allows.
    #[serde(default)]
    pub supply_column_kg_m2: f64,
    #[serde(default)]
    pub supply_optical_depth: f64,
    /// The particles' effective radius, µm (`sse.weather.cloud_particle_size`).
    pub particle_um: f64,
    /// Optical depth over the whole world before rising and sinking air shares it into zones and belts.
    pub optical_depth: f64,
    /// From the air's own mix (true) or the temperature table (false).
    pub from_mix: bool,
    /// The observed main cloud (P3), not a condensation result.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub observed: bool,
    /// What shows at this deck's level when it is not the deck itself (L4: the haze an ice giant holds where its
    /// methane condenses). The deck stays as it is for everything its condensation drives (renewal, stirring,
    /// the heat limit); only the drawn layer is this.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub seen: Option<SeenAs>,
    /// What falls out of it, kg/m²/s over the whole world (`sse.weather.cloud_held`); 0 where that is not worked out.
    #[serde(skip)]
    pub snow_kg_m2_s: f64,
    pub why: String,
}

/// The layer drawn at a deck's level in its place (L4).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct SeenAs {
    /// Its name, and the data sheet's row for its optics.
    pub condensate: String,
    /// Optical depth at 550 nm, the same over zones and belts (retrieved as one layer over the world).
    pub optical_depth: f64,
    pub particle_um: f64,
    /// The sheet's row for it darkened, which a dark spot draws for a share of it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub darkened: Option<String>,
    pub why: String,
}

/// A giant's temperature with height (W-heights, P1): the dry adiabat T = T₁ (p / 1 bar)^κ until it meets the
/// skin temperature of the heat the world sends out (`sse.weather.skin_temperature`), isothermal above. A world
/// that sends out no heat the conditions know of keeps the pack's fixed tropopause pressure instead.
#[derive(Clone, Debug)]
pub struct Profile {
    pub t1_k: f64,
    pub kappa: f64,
    pub skin_k: Option<f64>,
    pub tropopause_bar: f64,
    /// The adiabat's block, held: the searches for a deck's base read it at hundreds of levels.
    adiabat: Option<sse_physics::Law>,
}

impl Profile {
    pub fn of(gs: &GiantSettings, c: &Conditions) -> Self {
        let trop = gs
            .clouds
            .heights
            .as_ref()
            .map(|h| h.tropopause_bar)
            .unwrap_or(0.1);
        let f = crate::eddies::heat_out_w_m2(c);
        let skin_k = if f > 0.0 {
            sse_physics::run("sse.weather.skin_temperature", &[f])
                .ok()
                .map(|v| v[0])
                .filter(|t| *t > 0.0 && t.is_finite())
        } else {
            None
        };
        Profile {
            t1_k: c.t_surface_k,
            kappa: kappa(c),
            skin_k,
            tropopause_bar: trop,
            adiabat: sse_physics::law("sse.weather.adiabat_temperature").ok(),
        }
    }

    /// Temperature at `p_bar`, K (`sse.weather.adiabat_temperature`).
    pub fn t_at(&self, p_bar: f64) -> f64 {
        let (coldest_k, least_bar) = match self.skin_k {
            Some(ts) => (ts, 0.0),
            None => (0.0, self.tropopause_bar),
        };
        let x = [self.t1_k, p_bar, self.kappa, coldest_k, least_bar];
        match &self.adiabat {
            Some(l) => l.run1(&x).unwrap_or(f64::NAN),
            None => f64::NAN,
        }
    }

    /// Where the air stops cooling going up, bar (`sse.weather.adiabat_top`).
    pub fn top_bar(&self) -> f64 {
        match self.skin_k {
            Some(ts) if ts < self.t1_k => {
                sse_physics::run("sse.weather.adiabat_top", &[ts, self.t1_k, self.kappa])
                    .map_or(f64::NAN, |v| v[0])
            }
            Some(_) => 1.0,
            None => self.tropopause_bar,
        }
    }
}

const BAR_PA: f64 = 1.0e5;

/// The pressure at the top of a deck `thick_h` scale heights thick, bar (`sse.weather.deck_top`).
pub(crate) fn deck_top_bar(base_bar: f64, thick_h: f64) -> f64 {
    sse_physics::run("sse.weather.deck_top", &[base_bar, thick_h]).map_or(f64::NAN, |v| v[0])
}

/// The deepest level the column is worked out to, bar: decks are searched for going up from here, and the air
/// below it is taken as the dry adiabat of an ideal gas no further ("From here" reads it as where checked physics
/// ends).
pub const COLUMN_BOTTOM_BAR: f64 = 1000.0;

// plumbing: a search, steps and halvings in pressure; the laws are in the test it is given.
/// Where `test` first holds going up from 1000 bar to the top of the profile, bar: steps of a twentieth of a
/// scale height of pressure, then 40 halvings. None when it never starts to hold (or already holds at the bottom).
fn first_saturation(top: f64, test: &dyn Fn(f64) -> bool) -> Option<f64> {
    let mut p = COLUMN_BOTTOM_BAR;
    if test(p) {
        return None;
    }
    while p > top {
        let q = (p * m::exp(-0.05)).max(top);
        if test(q) {
            let (mut lo, mut hi) = (q, p);
            for _ in 0..40 {
                let mid = m::sqrt(lo * hi);
                if test(mid) {
                    lo = mid;
                } else {
                    hi = mid;
                }
            }
            return Some(m::sqrt(lo * hi));
        }
        if q <= top {
            break;
        }
        p = q;
    }
    None
}

/// The decks the air's own mix makes (P1), deepest first; empty when nothing in it condenses.
///
/// Every condensable on the sheet whose gases the air holds is tested on the profile; the deepest base forms
/// first. A gas that has made its own deck is held to its vapour curve above it; a solid made from two gases
/// takes the scarcer one away from both above its base, so Jupiter's ammonium hydrosulphide uses up its
/// hydrogen sulphide and leaves the rest of the ammonia for the ice above (Lewis 1969). The cloud held and its
/// particles are Ackerman and Marley 2001's.
pub fn mix_decks(gs: &GiantSettings, c: &Conditions) -> Vec<Deck> {
    let Some(mx) = &gs.clouds.mix else {
        return vec![];
    };
    let prof = Profile::of(gs, c);
    let top = prof.top_bar();
    let ks = &gs.condensables;
    let mut share: BTreeMap<String, f64> = c.gases.clone();
    // A gas held to its own vapour curve above its deck: the condensable that made it.
    let mut held: BTreeMap<String, usize> = BTreeMap::new();
    let mut done = vec![false; ks.len()];
    let mut out = vec![];
    loop {
        let x_at =
            |g: &str, p_bar: f64, share: &BTreeMap<String, f64>, held: &BTreeMap<String, usize>| {
                let x = share.get(g).copied().unwrap_or(0.0);
                match held.get(g).and_then(|i| ks[*i].vapour.as_ref()) {
                    Some(sub) => {
                        x.min(sse_climate::ebm::p_sat(sub, prof.t_at(p_bar)) / (p_bar * BAR_PA))
                    }
                    None => x,
                }
            };
        let mut best: Option<(usize, f64)> = None;
        for (i, k) in ks.iter().enumerate() {
            if done[i]
                || k.gases
                    .iter()
                    .any(|g| share.get(g).copied().unwrap_or(0.0) <= 0.0)
            {
                continue;
            }
            let base = if let Some(sub) = &k.vapour {
                let g = &k.gases[0];
                first_saturation(top, &|p| {
                    x_at(g, p, &share, &held) * p * BAR_PA
                        >= sse_climate::ebm::p_sat(sub, prof.t_at(p))
                })
            } else if let Some([a, b]) = k.log10_kp_atm2 {
                let (ga, gb) = (&k.gases[0], &k.gases[1]);
                first_saturation(top, &|p| {
                    let pa = x_at(ga, p, &share, &held) * p / k.atm_bar;
                    let pb = x_at(gb, p, &share, &held) * p / k.atm_bar;
                    m::log10((pa * pb).max(1e-300)) >= a - b / prof.t_at(p)
                })
            } else {
                None
            };
            if let Some(pb) = base {
                if best.is_none_or(|(_, q)| pb > q) {
                    best = Some((i, pb));
                }
            }
        }
        let Some((i, pb)) = best else {
            break;
        };
        done[i] = true;
        let k = &ks[i];
        let tb = prof.t_at(pb);
        let q = k
            .gases
            .iter()
            .map(|g| x_at(g, pb, &share, &held))
            .fold(f64::INFINITY, f64::min);
        let ice = match &k.vapour {
            Some(sub) => tb < sub.triple_k,
            None => true,
        };
        let rho = if ice { k.solid_kg_m3 } else { k.liquid_kg_m3 };
        let condensate = if k.vapour.is_some() && ice {
            format!("{} ice", k.name)
        } else {
            k.name.clone()
        };
        let size = sse_physics::run(
            "sse.weather.cloud_particle_size",
            &[
                c.internal_flux_w_m2.max(0.0),
                tb,
                c.mean_molar_kg,
                pb * BAR_PA,
                c.gravity_m_s2,
                prof.kappa,
                rho,
                mx.f_sed,
            ],
        );
        let col = size.as_ref().ok().and_then(|v| {
            sse_physics::run(
                "sse.weather.cloud_column",
                &[
                    q,
                    k.molar_kg,
                    c.mean_molar_kg,
                    pb * BAR_PA,
                    c.gravity_m_s2,
                    rho,
                    v[3],
                    mx.f_sed,
                ],
            )
            .ok()
        });
        let latent = if ice {
            k.latent_solid_j_kg
        } else {
            k.latent_liquid_j_kg
        };
        let kept = match (&size, &col) {
            (Ok(sz), Some(cv)) => sse_physics::run(
                "sse.weather.cloud_held",
                &[cv[0], c.internal_flux_w_m2.max(0.0), latent, rho, sz[3]],
            )
            .ok(),
            _ => None,
        };
        if let (Ok(sz), Some(cv), Some(kv)) = (size, col, kept) {
            let gases = k.gases.join(" and ");
            let why = format!(
                "{condensate}: the air's {:.3}% {gases} {} at {pb:.2} bar and {tb:.0} K on the profile. A fresh updraft would hold {:.3} kg of cloud over each square metre (f_sed {}, Ackerman and Marley 2001); the giant's own heat, {:.3} W/m², can keep {:.4} kg against snow-out (Ge et al. 2024), so the mean cloud is optical depth {:.2}, particles about {:.0} µm in radius.",
                100.0 * q,
                if k.vapour.is_some() { "saturates" } else { "react into a solid" },
                cv[0],
                mx.f_sed,
                c.internal_flux_w_m2.max(0.0),
                kv[0],
                kv[1],
                sz[3] * 1e6,
            );
            out.push(Deck {
                condensate,
                gases: k.gases.clone(),
                base_bar: pb,
                top_bar: deck_top_bar(pb, cv[2]),
                base_k: tb,
                share: q,
                column_kg_m2: kv[0],
                supply_column_kg_m2: cv[0],
                supply_optical_depth: cv[1],
                particle_um: sz[3] * 1e6,
                optical_depth: kv[1],
                from_mix: true,
                snow_kg_m2_s: kv.get(2).copied().unwrap_or(0.0),
                observed: false,
                seen: None,
                why,
            });
        }
        // Above the base: a gas is held to its own curve; a pair takes the scarcer gas away from both.
        if k.vapour.is_some() {
            held.insert(k.gases[0].clone(), i);
        } else {
            for g in &k.gases {
                if let Some(x) = share.get_mut(g) {
                    *x = (*x - q).max(0.0);
                }
            }
        }
    }
    out.order_by(|a, b| b.base_bar.total_cmp(&a.base_bar));
    out
}

/// The haze held where its gas condenses (L4) is what shows at that gas's deck: same height, the haze's optics and
/// depth. The deck itself is kept for what its condensation drives.
fn haze_at_condensation(h: &CondensationHaze, c: &Conditions, decks: &mut [Deck]) {
    let heat = c.internal_flux_w_m2.max(0.0);
    let Some(tau) = h.tau_550(heat.max(1e-6)) else {
        return;
    };
    let Some(d) = decks
        .iter_mut()
        .find(|d| d.from_mix && d.gases.len() == 1 && d.gases[0] == h.condenses)
    else {
        return;
    };
    let names: Vec<String> = h
        .anchors
        .iter()
        .map(|a| {
            format!(
                "{} {:.1} at {:.0} nm with {:.3} W/m² from inside",
                a.world, a.tau, a.at_nm, a.heat_w_m2
            )
        })
        .collect();
    let why = format!(
        "At the {} deck's level the {} is what shows (fudge row L4-condensation-haze): haze from the stratosphere held where the {} condenses on it (Irwin et al. 2022), drawn with the sheet's retrieved index at {:.1} µm and optical depth {tau:.2} at 550 nm, following this giant's {heat:.3} W/m² from inside between the retrieved worlds ({}).",
        d.condensate,
        h.material,
        h.condenses,
        h.particle_um,
        names.join("; ")
    );
    d.seen = Some(SeenAs {
        condensate: h.material.clone(),
        optical_depth: tau,
        particle_um: h.particle_um,
        darkened: h.darkened.clone(),
        why,
    });
}

/// The temperature table's three decks (the cited fallback where nothing in the air condenses): base where the
/// deck's vapour first saturates on the profile, else the pack's fallback pressure, kept in order low to high.
// plumbing: levels evenly spaced in the log of pressure; the vapour curve and the adiabat are laws of their own.
/// A gas held to its own vapour curve above its deck (L4): above the deck's base the gas can hold no more than
/// saturates, x = p_sat(T) / p, and none of it rises past the coldest level below (the cold trap), so above the
/// tropopause it stays at that level's share. Returned for each gas that makes a deck from the mix by itself:
/// the gas and its share at pressures falling from the deck's base to a thousandth of a bar, `(p_bar, x)`.
/// The colour column counts the gas above the deck at these shares, not at its deep share.
pub fn held_shares(gs: &GiantSettings, c: &Conditions) -> Vec<(String, Vec<(f64, f64)>)> {
    let prof = Profile::of(gs, c);
    let mut out: Vec<(String, Vec<(f64, f64)>)> = vec![];
    for d in mix_decks(gs, c)
        .iter()
        .filter(|d| d.from_mix && d.gases.len() == 1)
    {
        let g = &d.gases[0];
        let Some(sub) = gs
            .condensables
            .iter()
            .find(|k| k.gases.len() == 1 && &k.gases[0] == g)
            .and_then(|k| k.vapour.as_ref())
        else {
            continue;
        };
        if out.iter().any(|(h, _)| h == g) {
            continue;
        }
        let deep = c.gases.get(g).copied().unwrap_or(0.0);
        let (p_hi, p_lo) = (d.base_bar, 1e-3_f64);
        if p_hi <= p_lo || p_hi.is_nan() || deep <= 0.0 {
            continue;
        }
        const STEPS: usize = 32;
        let mut x_min = deep;
        let rows = (0..=STEPS)
            .map(|i| {
                let p = p_hi * m::pow(p_lo / p_hi, i as f64 / STEPS as f64);
                let x = sse_climate::ebm::p_sat(sub, prof.t_at(p)) / (p * BAR_PA);
                x_min = x_min.min(x.max(0.0));
                (p, x_min)
            })
            .collect();
        out.push((g.clone(), rows));
    }
    out
}

/// The observed main cloud (P3) where the pack's `clouds.main_layer` reaches this giant: its air holds every
/// gas the layer needs (and, with reach `catalogued`, comes from the world's own record), and the profile
/// reaches the layer's base temperature. None otherwise.
pub fn main_layer_deck(gs: &GiantSettings, c: &Conditions) -> Option<Deck> {
    let ml = gs.clouds.main_layer.as_ref()?;
    if ml.reach == "catalogued" && !c.air_on_record {
        return None;
    }
    // How far the air is inside the observed state, 0 to 1: the scarcest gas against its least observed share,
    // and the 1 bar temperature fading linearly to nothing over fade_k beyond the observed range.
    let gas_w = ml
        .needs
        .iter()
        .map(|(g, lo)| (c.gases.get(g).copied().unwrap_or(0.0) / lo).min(1.0))
        .fold(1.0_f64, f64::min);
    let t1 = c.t_surface_k;
    let [t_lo, t_hi] = ml.t1_range_k;
    let off = (t_lo - t1).max(t1 - t_hi).max(0.0);
    let t_w = (1.0 - off / ml.fade_k).max(0.0);
    let w = gas_w * t_w;
    if w <= 0.0 || w.is_nan() {
        return None;
    }
    let prof = Profile::of(gs, c);
    let top = prof.top_bar();
    let base = first_saturation(top, &|p| prof.t_at(p) <= ml.base_k)?;
    let v = sse_physics::run(
        "sse.weather.cloud_layer_seen",
        &[
            w * ml.per_bar_550 / 1e5,
            base * 1e5,
            ml.width_ln_p,
            ml.particle_kg_m3,
            ml.particle_um * 1e-6,
            ml.extinction_550,
        ],
    )
    .ok()?;
    let top_bar = deck_top_bar(base, ml.depth_h);
    Some(Deck {
        condensate: ml.condensate.clone(),
        gases: ml.needs.keys().cloned().collect(),
        base_bar: base,
        top_bar,
        base_k: ml.base_k,
        share: 0.0,
        column_kg_m2: v[0],
        supply_column_kg_m2: 0.0,
        supply_optical_depth: 0.0,
        particle_um: ml.particle_um,
        optical_depth: v[1],
        from_mix: false,
        snow_kg_m2_s: 0.0,
        observed: true,
        seen: None,
        why: format!(
            "{}: an observed layer that no condensation model here explains (fudge row P3-main-cloud): the air is {:.0}% inside the state Jupiter's and Saturn's retrievals cover, so it peaks at {:.2} bar where it reaches {:.0} K with optical depth {:.1} per bar at {:.0} nm ({:.1} at 550 nm) over a zone, a profile {:.2} wide in ln p: optical depth {:.1} at 550 nm, {:.3} kg/m² of {:.0} µm particles (`sse.weather.cloud_layer_seen`).",
            ml.condensate, 100.0 * w, base, ml.base_k, w * ml.per_bar, ml.at_nm, w * ml.per_bar_550, ml.width_ln_p, v[1], v[0], ml.particle_um
        ),
    })
}

pub fn table_decks(gs: &GiantSettings, c: &Conditions) -> Vec<Deck> {
    let t = c.t_surface_k;
    let names = gs
        .clouds
        .chemistry
        .iter()
        .find(|x| t < x.max_k)
        .or(gs.clouds.chemistry.last())
        .expect("chemistry")
        .layers
        .clone();
    let Some(dh) = gs.clouds.heights.as_ref() else {
        return names
            .iter()
            .map(|n| table_deck(n, f64::NAN, f64::NAN, f64::NAN))
            .collect();
    };
    let prof = Profile::of(gs, c);
    let top = prof.top_bar();
    let mut base = dh.fallback_bar;
    for (i, d) in names.iter().enumerate() {
        let name = d.trim_end_matches(" ice");
        let Some(sub) = gs
            .condensables
            .iter()
            .filter_map(|k| k.vapour.as_ref())
            .find(|s| s.name == name)
        else {
            continue;
        };
        let Some(x) = c.gases.get(&sub.gas).copied().filter(|x| *x > 0.0) else {
            continue;
        };
        if let Some(p) = first_saturation(top, &|p| {
            x * p * BAR_PA >= sse_climate::ebm::p_sat(sub, prof.t_at(p))
        }) {
            base[i] = p;
        }
    }
    // Keep the decks in order, low deepest: a deck below one that sits deeper than it goes half again deeper.
    for k in (0..2).rev() {
        if base[k] <= base[k + 1] {
            base[k] = 1.5 * base[k + 1];
        }
    }
    names
        .iter()
        .zip(base)
        .map(|(n, b)| table_deck(n, b, deck_top_bar(b, dh.thickness_h), prof.t_at(b)))
        .collect()
}

fn table_deck(name: &str, base: f64, top: f64, t: f64) -> Deck {
    Deck {
        condensate: name.into(),
        gases: vec![],
        base_bar: base,
        top_bar: top,
        base_k: t,
        share: 0.0,
        column_kg_m2: 0.0,
        supply_column_kg_m2: 0.0,
        supply_optical_depth: 0.0,
        particle_um: 0.0,
        optical_depth: 0.0,
        from_mix: false,
        snow_kg_m2_s: 0.0,
        observed: false,
        seen: None,
        why: String::new(),
    }
}

/// Polar jet latitude: one polar Rhines length L = (U a² / 2Ω)^⅓ from the pole.
pub fn polar_jet_lat(a: f64, omega: f64, u: f64) -> f64 {
    sse_climate::circulation::polar_jet_lat(a, omega, u)
}

/// Whether a world's weather is a giant's (BV6): its air has no ground under
/// it, which is its computed envelope depth (`Conditions::solid_surface`,
/// from the one rule on the body view, `sse_core::body::deep_envelope`).
/// The circulation's "banded-giant" label is read off the same facts for the
/// reader; nothing chooses this pipeline by the label.
pub fn is_giant(c: &Conditions) -> bool {
    !c.solid_surface
}

pub fn layout(gs: &GiantSettings, c: &Conditions) -> GiantLayout {
    let b = &gs.bands;
    let a = c.radius_m;
    let omega = c.spin_rate();
    let me = mass_earth(c);
    let ice = me > 0.0 && me < b.ice_giant_mass_earth;
    let u = if ice { b.wind_ice_m_s } else { b.wind_gas_m_s };
    let eddy = if ice { b.eddy_ice_m_s } else { b.eddy_gas_m_s };
    let rhines = jets(a, omega, eddy);
    // A hydrogen giant's winds reach down to where it conducts, and that depth sets how wide the equator's own
    // stream is. An ice giant's do not (its equator blows the other way), so its bands stay even.
    let edge = (!ice)
        .then(|| sse_climate::circulation::equatorial_edge_deg(a, c.gravity_m_s2))
        .flatten();
    let bands = sse_climate::circulation::GiantBands::new(rhines, edge);
    let nj = bands.jets;
    let edges = bands.edges();
    let h = c.scale_height_m();
    let ld = deformation_m(gs, c, 90.0);
    let bu = (ld / a) * (ld / a);
    let lat_p = polar_jet_lat(a, omega, u);
    let up = gs.polar.polar_jet_u * u;
    let ld_jet = deformation_m(gs, c, lat_p);
    let pg = &gs.polygon;
    let waves = sse_physics::run(
        "sse.weather.polygon_waves",
        &[a, lat_p / DEG, pg.wavelength_ld, ld_jet],
    )
    .map_or(0.0, |v| v[0]);
    let lo = pg.min_sides as f64 - 0.5;
    let hi = pg.max_sides as f64 + 0.5;
    let jet_ok = lat_p >= pg.min_lat_deg && up >= pg.min_jet_m_s && waves >= lo && waves < hi;
    let polygon_why = if jet_ok {
        format!(
            "Rule (fitted to Saturn's hexagon): the circumpolar jet at {lat_p:.1}° runs at {up:.0} m/s and its latitude circle holds {waves:.2} waves of {:.0} deformation radii ({:.0} km each), so it can settle into a polygon of {} sides.",
            pg.wavelength_ld,
            ld_jet / 1000.0,
            sides(gs, waves)
        )
    } else if lat_p < pg.min_lat_deg {
        format!(
            "No polygon: the circumpolar jet sits at {lat_p:.1}°, below the {:.0}° the rule needs.",
            pg.min_lat_deg
        )
    } else if up < pg.min_jet_m_s {
        format!(
            "No polygon: the circumpolar jet runs at {up:.0} m/s, below the {:.0} m/s the rule needs.",
            pg.min_jet_m_s
        )
    } else {
        format!(
            "No polygon: the jet's latitude circle holds {waves:.2} deformation-scale waves, outside the {} to {} a stable polygon needs (too {}).",
            pg.min_sides,
            pg.max_sides,
            if waves < lo { "broad for its circle" } else { "narrow: it breaks into eddies" }
        )
    };
    let mut decks = mix_decks(gs, c);
    let from_mix = !decks.is_empty();
    if !from_mix {
        decks = table_decks(gs, c);
    } else if let Some(seen) = main_layer_deck(gs, c) {
        // Deepest first: in before the first deck whose base is shallower.
        let at = decks
            .iter()
            .position(|d| d.base_bar < seen.base_bar)
            .unwrap_or(decks.len());
        decks.insert(at, seen);
    }
    for h in &gs.clouds.condensation_hazes {
        haze_at_condensation(h, c, &mut decks);
    }
    let chem: Vec<String> = decks.iter().map(|d| d.condensate.clone()).collect();
    let (colourants, colour_why_not) = crate::colourants::made(gs, c, &decks);
    let d = draws(c, POLES_STREAM);
    let poles = [true, false]
        .iter()
        .map(|&north| pole(gs, c, &d, north, bu, jet_ok, waves))
        .collect();
    let why = vec![
        format!(
            "{rhines} jets from the Rhines scale, round(½ sqrt(a Ω / U)), with a {:.0} km, a {:.2} h day and winds of {u:.0} m/s ({} giant of {me:.0} Earth masses); {} bands, {}, as the S6 cloud deck.",
            a / 1000.0,
            c.rotation_hours,
            if ice { "an ice" } else { "a gas" },
            2 * nj,
            match bands.edge {
                Some((k, e)) => format!("{k} a side inside the equator's own stream, which ends at {e:.1}° where the winds' deep cylinders touch conducting hydrogen, and one Rhines width each beyond it"),
                None => "one Rhines width each, evenly spaced in latitude".into(),
            }
        ),
        format!(
            "Deformation radius at the pole {:.0} km (N H / 2Ω, N {} s⁻¹, H {:.1} km): Burger number {bu:.2e}, a / L_d {:.0}.",
            ld / 1000.0,
            gs.stratification.brunt_s,
            h / 1000.0,
            a / ld
        ),
        format!(
            "Circumpolar jet at {lat_p:.1}°, one polar Rhines length (U a² / 2Ω)^⅓ from the pole."
        ),
        polygon_why.clone(),
    ];
    let mut why = why;
    if from_mix {
        why.push(format!(
            "Clouds from the air's own mix, deepest first: {}.",
            decks
                .iter()
                .map(|d| d.condensate.as_str())
                .collect::<Vec<_>>()
                .join(", ")
        ));
        why.extend(decks.iter().map(|d| d.why.clone()));
        why.extend(
            decks
                .iter()
                .filter_map(|d| d.seen.as_ref().map(|v| v.why.clone())),
        );
    } else {
        why.push(format!(
            "Nothing on the data sheet in this air condenses, so the decks ({}) are the temperature table's (Sudarsky et al. 2000), a cited fallback.",
            chem.join(", ")
        ));
    }
    GiantLayout {
        mass_earth: me,
        ice,
        wind_scale_m_s: u,
        eddy_m_s: eddy,
        jets: nj,
        band_edges_deg: edges,
        band_edge: bands.edge,
        band_strength: band_strengths(gs, c, &bands, eddy),
        scale_height_km: h / 1000.0,
        deformation_km: ld / 1000.0,
        burger: bu,
        a_over_ld: a / ld,
        polar_jet_lat_deg: lat_p,
        polar_jet_m_s: up,
        jet_deformation_km: ld_jet / 1000.0,
        polygon_waves: waves,
        polygon_jet_ok: jet_ok,
        polygon_why,
        poles,
        layers: chem,
        decks,
        colourants,
        colour_why_not,
        why,
        retrograde: c.retrograde(),
    }
}

/// Polygon sides from the unrounded wave count: round, clamped to the pack range.
pub fn sides(gs: &GiantSettings, waves: f64) -> u32 {
    (m::round(waves) as i64).clamp(gs.polygon.min_sides as i64, gs.polygon.max_sides as i64) as u32
}

fn pole(
    gs: &GiantSettings,
    c: &Conditions,
    d: &Draws,
    north: bool,
    bu: f64,
    jet_ok: bool,
    waves: f64,
) -> Pole {
    let p = &gs.polar;
    let base = if north { 0 } else { 16 };
    let name = if north { "north" } else { "south" };
    let mut evidence = "rule";
    let (regime, why) = if c.internal_flux_w_m2 < p.diffuse_internal_max_w_m2 {
        (
            "diffuse-cap",
            format!(
                "Rule: internal heat of {:.2} W/m² is below {:.2} W/m², too weak a convective forcing to spin up a compact polar cyclone, so the {name} pole is a broad cap. Moist convection drives polar cyclones (O'Neill, Emanuel and Flierl 2015); the W/m² cut is SSE4's own.",
                c.internal_flux_w_m2, p.diffuse_internal_max_w_m2
            ),
        )
    } else if bu >= p.diffuse_bu_min {
        (
            "diffuse-cap",
            format!(
                "Rule: Burger number {bu:.2e} is at or above {:.1e}, ice-giant-like, so the {name} pole holds one large cyclonic polar vortex, drawn as a broad cap (Brueshaber, Sayanagi and Dowling 2019; Bu alone does not cleanly split this from the Saturn regime, Brueshaber and Sayanagi 2021).",
                p.diffuse_bu_min
            ),
        )
    } else if bu <= p.ring_bu_max {
        (
            "cyclone-ring",
            format!(
                "Rule: Burger number {bu:.2e} is at or below {:.2e} (a / L_d ≥ 40), so storms at the {name} pole stay small against the planet and gather as a ring of cyclones around a central one, as on Jupiter (Brueshaber, Sayanagi and Dowling 2019).",
                p.ring_bu_max
            ),
        )
    } else if bu >= p.single_bu_min {
        (
            "single-vortex",
            format!(
                "Rule: Burger number {bu:.2e} is at or above {:.2e} (a / L_d ≤ 30), so storms drifting to the {name} pole merge into one strong polar vortex, as on Saturn (Brueshaber, Sayanagi and Dowling 2019).",
                p.single_bu_min
            ),
        )
    } else {
        evidence = "drawn";
        let ring = d.unit(base) < 0.5;
        (
            if ring { "cyclone-ring" } else { "single-vortex" },
            format!(
                "Rule with a draw: Burger number {bu:.2e} lies in the transition between a ring of cyclones and one polar vortex (a / L_d between 30 and 40, SSE4's split of Brueshaber, Sayanagi and Dowling's transitional regime); the {name} pole drew {}.",
                if ring { "a ring" } else { "one vortex" }
            ),
        )
    };
    let ring_count = if regime == "cyclone-ring" {
        evidence = "drawn";
        p.ring_counts[d.below(base + 1, p.ring_counts.len() as u64) as usize]
    } else {
        0
    };
    let polygon = jet_ok && gs.polygon.regimes.iter().any(|r| r == regime);
    let mut why = vec![why];
    if ring_count > 0 {
        why.push(format!(
            "The ring holds {ring_count} cyclones, drawn from {:?} (Juno saw 8 around Jupiter's north pole and 5 around its south: Adriani et al. 2018).",
            p.ring_counts
        ));
    }
    if polygon {
        why.push(format!(
            "Rule (fitted to Saturn): the coherent circumpolar jet carries a polygon of {} sides.",
            sides(gs, waves)
        ));
    }
    Pole {
        north,
        regime: regime.into(),
        evidence: evidence.into(),
        ring_count,
        orient_lon_deg: 360.0 * d.unit(base + 2) - 180.0,
        polygon_sides: if polygon { sides(gs, waves) } else { 0 },
        why,
    }
}

/// Fractional band coordinate from the equator: x = |φ| / 90° × jets.
fn band_x(l: &GiantLayout, lat: f64) -> f64 {
    l.bands().x(lat)
}

// code block: sse.weather.sky
/// Zone (1) or belt (0) weight: zones at even bands from the equator.
///
/// Where the equator superrotates, the band either side of it is one equatorial zone: the wind rises poleward
/// across the whole of it (anticyclonic shear in each hemisphere, `band_wind`), and the air rises at its middle
/// (Jupiter's equatorial ammonia plume, Li et al. 2017, Science 356, 821, doi 10.1126/science.aal2108), so its
/// middle is the brightest cloud, not the edge between two zones the plain alternation would put there. Beyond the
/// zone's crest the bands alternate as before, so nothing changes poleward of it.
///
/// Away from the equator the air of each band rises or sinks more slowly (`sse.weather.band_overturning`), so both
/// draw towards the air between them, half zone and half belt, by the band's share of the full difference.
pub fn zone_weight(gs: &GiantSettings, l: &GiantLayout, lat: f64) -> f64 {
    let x = band_x(l, lat);
    let eq = if l.ice {
        gs.bands.equator_ice
    } else {
        gs.bands.equator_gas
    };
    let crest = if eq > 0.0 && x < 0.5 {
        1.0
    } else {
        m::sin(m::PI * x)
    };
    0.5 + 0.5 * strength_at(l, x) * crest
}

// code block: sse.weather.giant_wind
/// The banded wind without the polar jet, m/s eastward.
fn band_wind(gs: &GiantSettings, l: &GiantLayout, lat: f64) -> f64 {
    let b = &gs.bands;
    let x = band_x(l, lat);
    let eb = if l.ice {
        b.equatorial_bands_ice
    } else {
        b.equatorial_bands_gas
    }
    .clamp(1, l.jets) as f64;
    let eq = if l.ice { b.equator_ice } else { b.equator_gas };
    let p = if x < eb {
        eq + (1.0 - eq) * 0.5 * (1.0 - m::cos(m::PI * x / eb))
    } else {
        let g = -m::cos(m::PI * x);
        if g < 0.0 {
            g * b.retrograde_ratio
        } else {
            g
        }
    };
    l.wind_scale_m_s * m::cos(lat / DEG) * p
}

// code block: sse.weather.giant_wind
fn blend_jet(l: &GiantLayout, base: f64, dist_km: f64) -> f64 {
    let w = l.jet_deformation_km.max(1.0);
    let g = m::exp(-(dist_km / w) * (dist_km / w));
    base + (l.polar_jet_m_s - base) * g
}

/// Eastward wind at a latitude, m/s: bands plus the circumpolar jet.
pub fn zonal_wind(gs: &GiantSettings, l: &GiantLayout, a_m: f64, lat: f64) -> f64 {
    let dist = (lat.abs() - l.polar_jet_lat_deg).abs() / DEG * a_m / 1000.0;
    spin_sign(l) * blend_jet(l, band_wind(gs, l, lat), dist)
}

// code block: sse.weather.giant_carry
/// Relative vorticity of the zonal wind at a latitude, s⁻¹ (anticlockwise
/// seen from above the north pole positive): ζ = -(1 / a cos φ) d(u cos φ)/dφ.
pub fn zonal_vorticity(gs: &GiantSettings, l: &GiantLayout, a_m: f64, lat: f64) -> f64 {
    let h = 0.1;
    let uc = |p: f64| zonal_wind(gs, l, a_m, p) * m::cos(p / DEG);
    let c = m::cos(lat / DEG).max(1e-6);
    -(uc(lat + h) - uc(lat - h)) / (2.0 * h / DEG) / (a_m * c)
}

/// The east-west over north-south extent of a vortex patch in the zonal
/// wind's shear, from the steady elliptical patch in shear (Moore and Saffman
/// 1971, as Marcus 1993 applies it to Jupiter's ovals; worked here from the
/// Kirchhoff ellipse's inner flow, papers not re-read: unverified):
/// ζ / ω = λ (λ - 1) / (λ + 1), ζ the background's vorticity and ω the
/// vortex's. Shear of the vortex's own sense stretches it along the wind
/// (λ > 1); the other sense squeezes it (λ < 1), and past ζ / ω = 2√2 - 3 no
/// steady patch exists: it is drawn at that edge, λ = √2 - 1. The vortex's
/// vorticity is its core's, 2 √e v / R, for the weather block's Gaussian
/// vortex v(r) = v_peak (r / R) exp((1 - r²/R²) / 2).
#[allow(clippy::too_many_arguments)]
pub fn sheared_aspect(
    gs: &GiantSettings,
    l: &GiantLayout,
    a_m: f64,
    lat: f64,
    size_km: f64,
    strength: f64,
    cyclonic: bool,
) -> f64 {
    let r = 0.5 * size_km * 1000.0;
    if r <= 0.0 || strength <= 0.0 || r.is_nan() || strength.is_nan() {
        return 0.0;
    }
    let h = if lat >= 0.0 { 1.0 } else { -1.0 };
    let sense = if cyclonic { 1.0 } else { -1.0 };
    // RB5: block `sse.weather.vortex_core_vorticity`; no shape where it refuses.
    let Ok(core) = sse_physics::run("sse.weather.vortex_core_vorticity", &[strength, r]) else {
        return 0.0;
    };
    let omega = sense * h * spin_sign(l) * core[0];
    crate::eddies::torn_by_shear(zonal_vorticity(gs, l, a_m, lat), omega).aspect
}

/// A vortex's size (the weather block's mean width, `storm_r`) from its north–south extent: the ellipse is
/// size·√λ long and size/√λ across, λ its shape in the shear, which itself depends on the size; three fixed steps
/// from a round start settle it (λ changes by under 1 % after the second on the pack's ovals). `least_core_s`
/// (f times the family's least Rossby number, s⁻¹) caps it: the core's vorticity 2 √e v / R of the weather block's
/// Gaussian vortex must stay at or above it, so R ≤ 2 √e v / least_core_s (Mitchell et al. 1981 measured 0.45 and
/// 0.33 for the Great Red Spot and white oval BC).
pub fn north_south_to_size(
    gs: &GiantSettings,
    l: &GiantLayout,
    a_m: f64,
    lat: f64,
    north_south_km: f64,
    strength: f64,
    least_core_s: f64,
) -> f64 {
    let cap_km = if least_core_s > 0.0 {
        // RB5: block `sse.weather.vortex_largest_size`.
        sse_physics::run("sse.weather.vortex_largest_size", &[strength, least_core_s])
            .map_or(f64::INFINITY, |v| v[0] / 1000.0)
    } else {
        f64::INFINITY
    };
    let mut size = north_south_km.min(cap_km);
    for _ in 0..3 {
        let lam = sheared_aspect(gs, l, a_m, lat, size, strength, false);
        size = (north_south_km * if lam > 0.0 { m::sqrt(lam) } else { 1.0 }).min(cap_km);
    }
    size
}

/// The jets by latitude, for drawing the curls and drift (visual polish
/// K-a): one entry per band, at its centre.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct JetProfile {
    /// Band centres, south to north, degrees.
    pub lat_deg: Vec<f64>,
    /// Eastward wind at the band centre, m/s (+ eastward).
    pub jet_speed_m_s: Vec<f64>,
    /// Change in eastward wind from the band's south edge to its north
    /// edge, m/s per band.
    pub jet_shear_m_s: Vec<f64>,
    /// Local eddy speed, m/s: one value per giant kind for now.
    pub eddy_speed_m_s: Vec<f64>,
    /// Rhines width of one jet, π sqrt(2U/β), U the eddy speed, m.
    pub rhines_scale_m: Vec<f64>,
    /// Deformation radius N H / f, m.
    pub deformation_radius_m: Vec<f64>,
    pub source: String,
}

pub fn jet_profile(gs: &GiantSettings, c: &Conditions, l: &GiantLayout) -> JetProfile {
    let a = c.radius_m;
    let omega = c.spin_rate();
    let e = &l.band_edges_deg;
    let mut p = JetProfile {
        lat_deg: vec![],
        jet_speed_m_s: vec![],
        jet_shear_m_s: vec![],
        eddy_speed_m_s: vec![],
        rhines_scale_m: vec![],
        deformation_radius_m: vec![],
        source: "Band winds of the S6 layout; Rhines width pi sqrt(2U/beta) with U the eddy speed (Rhines 1975; Gastine et al. 2014 take U from the whole flow, and find the factor of 2 not settled); deformation radius N H / f.".into(),
    };
    for w in e.windows(2) {
        let lat = 0.5 * (w[0] + w[1]);
        p.lat_deg.push(lat);
        p.jet_speed_m_s.push(zonal_wind(gs, l, a, lat));
        p.jet_shear_m_s
            .push(zonal_wind(gs, l, a, w[1]) - zonal_wind(gs, l, a, w[0]));
        p.eddy_speed_m_s.push(l.eddy_m_s);
        p.rhines_scale_m
            .push(sse_climate::circulation::rhines_width_m(
                a, omega, l.eddy_m_s, lat,
            ));
        p.deformation_radius_m.push(deformation_m(gs, c, lat));
    }
    p
}

/// The heat-capacity ratio κ = R / c_p of the gas mix: monatomic gases
/// c_p = 5/2 R, diatomic 7/2 R, others 4 R (ideal gases near room
/// temperature).
pub fn kappa(c: &Conditions) -> f64 {
    let (mut x, mut cp) = (0.0, 0.0);
    for (g, f) in &c.gases {
        let k = match g.as_str() {
            "he" | "ne" | "ar" | "kr" | "xe" => 2.5,
            "h2" | "n2" | "o2" | "co" => 3.5,
            _ => 4.0,
        };
        x += f;
        cp += f * k;
    }
    if cp > 0.0 {
        x / cp
    } else {
        2.0 / 7.0
    }
}

/// How long the heat from inside takes to recharge the air above the deepest cloud for another great storm, s
/// (`sse.weather.outbreak_interval`); `None` where no heat comes or the deck's depth is not known.
pub(crate) fn recharge_s(c: &Conditions, l: &GiantLayout) -> Option<f64> {
    let base_pa = l.decks.iter().map(|d| d.base_bar).fold(0.0, f64::max) * crate::eddies::BAR_PA;
    let cp = sse_physics::constant_or_base("R_gas")? / (kappa(c) * c.mean_molar_kg);
    if base_pa <= 0.0 || c.internal_flux_w_m2 <= 0.0 {
        return None;
    }
    sse_physics::run(
        "sse.weather.outbreak_interval",
        &[cp, base_pa, c.gravity_m_s2, c.internal_flux_w_m2],
    )
    .ok()
    .map(|v| v[0])
}

/// Each deck's base and top above the 1 bar level, m (`sse.weather.pressure_level_height`), in the order of the
/// layout's decks: worked out once for a world, read by every cell. None for a deck with no pressures; empty where
/// the pack gives no heights.
pub fn deck_heights(gs: &GiantSettings, c: &Conditions, l: &GiantLayout) -> Vec<Option<[f64; 2]>> {
    if gs.clouds.heights.is_none() {
        return vec![];
    }
    let h = c.scale_height_m();
    let z = |p: f64| {
        sse_physics::run("sse.weather.pressure_level_height", &[h, p]).map_or(f64::NAN, |v| v[0])
    };
    l.decks
        .iter()
        .map(|d| (d.base_bar > 0.0 && d.top_bar > 0.0).then(|| [z(d.base_bar), z(d.top_bar)]))
        .collect()
}

/// A cell's layers at their decks' heights ([`deck_heights`]).
pub fn set_heights(l: &GiantLayout, heights: &[Option<[f64; 2]>], cell: &mut Cell) {
    if heights.is_empty() {
        return;
    }
    for (layer, z) in cell.layers.iter_mut().zip(heights) {
        if let Some([base, top]) = z {
            layer.base_m = *base;
            layer.top_m = *top;
        }
    }
    // A darkened share of a haze (a dark spot, L4) sits where the haze does.
    let n = l.decks.len().min(cell.layers.len());
    for i in n..cell.layers.len() {
        let name = cell.layers[i].condensate.clone();
        let k = l.decks.iter().position(|d| {
            d.seen
                .as_ref()
                .is_some_and(|v| v.darkened.as_deref() == Some(name.as_str()))
        });
        if let Some([base, top]) = k.and_then(|k| heights[k]) {
            cell.layers[i].base_m = base;
            cell.layers[i].top_m = top;
        }
    }
}

// plumbing: geometry, how far round its latitude circle a thing drifting at a given wind has gone.
/// Longitude at `day` of something at `lat` that was at `lon0` on `born`,
/// drifting with the local wind: Δλ = u Δt / (a cos φ).
pub fn drift_lon(u: f64, a_m: f64, lat: f64, lon0: f64, born: f64, day: f64) -> f64 {
    let r = a_m * m::cos(lat / DEG).max(1e-6);
    wrap(lon0 + u * (day - born) * DAY_S / r * DEG)
}

pub(crate) fn wrap(lon: f64) -> f64 {
    let x = m::fmod(lon + 180.0, 360.0);
    (if x < 0.0 { x + 360.0 } else { x }) - 180.0
}

// ---------------------------------------------------------------- systems

/// Counter for (family, window, slot): windows are keyed by index.
fn ctr(fam: u64, window: i64, slot: u64) -> u64 {
    let w = (window.wrapping_add(1 << 40) as u64) & ((1u64 << 44) - 1);
    (fam << 56) | (w << 12) | (slot & 0xfff)
}

fn track(u: f64, a: f64, lat: f64, lon0: f64, born: f64, ends: f64) -> Vec<[f64; 3]> {
    (0..12)
        .map(|i| {
            let t = born + (ends - born) * i as f64 / 11.0;
            [t, lat, drift_lon(u, a, lat, lon0, born, t)]
        })
        .collect()
}

fn applies(f: &str, l: &GiantLayout) -> bool {
    match f {
        "ice" => l.ice,
        "gas" => !l.ice,
        _ => true,
    }
}

/// Zones poleward of the equatorial one and wholly equatorward of the circumpolar jet: (band index from the
/// equator). The polar jet and what lies inside it are the polar regime's (a polygon, a ring of cyclones, a cap),
/// not a band's.
pub(crate) fn zones(l: &GiantLayout) -> Vec<u32> {
    (2..l.jets)
        .step_by(2)
        .filter(|&k| l.bands().lat((k + 1) as f64) <= l.polar_jet_lat_deg)
        .collect()
}

// code block: sse.weather.storms
#[allow(clippy::too_many_arguments)]
fn family(
    gs: &GiantSettings,
    c: &Conditions,
    l: &GiantLayout,
    f: &Family,
    fam: u64,
    name: &str,
    day: f64,
    d: &Draws,
    out: &mut Vec<Drawn>,
) {
    if !applies(&f.applies, l) || f.per_year <= 0.0 {
        return;
    }
    let zs = zones(l);
    let by_zone = f.lat_deg[1] <= 0.0;
    if by_zone && zs.is_empty() {
        return;
    }
    let a = c.radius_m;
    let odds = if f.wears {
        zone_odds(gs, l, a, &zs)
    } else {
        vec![]
    };
    let w = f.window_days;
    let now = m::floor(day / w) as i64;
    let back = m::ceil(f.life_years[1] * YEAR_D / w) as i64;
    let lam = f.per_year * w / YEAR_D;
    // Every vortex whose life can touch today's, or a neighbour's that merges with it (`merge_vortices`): drawn from
    // two lives back to one ahead; the draws are keyed by window, so drawing more changes none of them.
    for i in (now - 2 * back)..=(now + back) {
        let n = sse_core::draw::poisson(lam, d.unit(ctr(fam, i, 0)), 15);
        for j in 0..n {
            let u = |k: u64| d.unit(ctr(fam, i, 1 + 32 * j + k));
            let born = (i as f64 + u(0)) * w;
            if born > day {
                continue;
            }
            let drawn_life =
                f.life_years[0] * m::exp(u(1) * m::ln(f.life_years[1] / f.life_years[0]));
            let hemi = if u(2) < 0.5 { 1.0 } else { -1.0 };
            let (lat, band_km) = if by_zone {
                let k = match odds.iter().position(|&o| u(3) < o) {
                    Some(i) => zs[i],
                    None => zs[(u(3) * zs.len() as f64) as usize % zs.len()],
                } as f64;
                let at = |x: f64| l.bands().lat(x);
                let wkm = (at(k + 1.0) - at(k)) / DEG * a / 1000.0;
                (hemi * at(k + 0.3 + 0.4 * u(4)), wkm)
            } else {
                (
                    hemi * (f.lat_deg[0] + (f.lat_deg[1] - f.lat_deg[0]) * u(4)),
                    0.0,
                )
            };
            let strength =
                l.wind_scale_m_s * (f.strength_u[0] + (f.strength_u[1] - f.strength_u[0]) * u(6));
            let anticyclone = f.kind == "oval" || f.kind == "dark-spot";
            let size = if f.size_band[1] > 0.0 {
                let drawn = band_km * (f.size_band[0] + (f.size_band[1] - f.size_band[0]) * u(5));
                if f.size_band_north_south && anticyclone {
                    let f_cor = 2.0 * c.spin_rate() * m::sin(lat.abs().max(1.0) / DEG);
                    north_south_to_size(gs, l, a, lat, drawn, strength, f_cor * f.min_rossby)
                } else {
                    drawn
                }
            } else {
                f.size_km[0] + (f.size_km[1] - f.size_km[0]) * u(5)
            };
            let members = f.members[0]
                + (u(7) * (f.members[1] - f.members[0] + 1) as f64) as u32
                    % (f.members[1] - f.members[0] + 1);
            let life = if f.wears {
                wear_life_years(c, l, gs, lat, size).clamp(f.life_years[0], f.life_years[1])
            } else {
                drawn_life
            };
            let ends = born + life * YEAR_D;
            if ends < day - back as f64 * w {
                continue;
            }
            let wind = zonal_wind(gs, l, a, lat);
            let lon_first = 360.0 * u(8) - 180.0;
            // Members of a string sit about three sizes apart along the zone.
            let step = 3.0 * size * 1000.0 / (a * m::cos(lat / DEG).max(1e-6)) * DEG;
            for k in 0..members {
                let lon0 = wrap(lon_first + step * k as f64);
                let id = if members > 1 {
                    format!("{name}:{i}:{j}:{k}")
                } else {
                    format!("{name}:{i}:{j}")
                };
                out.push(Drawn { lon0, wind, wears: f.wears, last: born + f.life_years[1] * YEAR_D, s: WeatherSystem {
                    id,
                    kind: f.kind.clone(),
                    lat_deg: lat,
                    lon_deg: lon0,
                    track: vec![],
                    size_km: size,
                    strength,
                    born,
                    formed: None,
                    ends,
                    // Ovals and dark spots are anticyclones (giant_cell spins them so).
                    aspect: if anticyclone {
                        sheared_aspect(gs, l, a, lat, size, strength, false)
                    } else {
                        0.0
                    },
                    count: if members > 1 { members } else { 0 },
                    why: format!(
                        "Rule: {}. This one sits at {:.0}°{} and drifts {:+.0} m/s with the local wind; drawn from the pack's rate of {} a year, it lasts {:.1} years.",
                        f.because,
                        lat.abs(),
                        if lat >= 0.0 { "N" } else { "S" },
                        wind,
                        f.per_year,
                        life
                    ),
                    evidence: "drawn".into(),
                }});
            }
        }
    }
}

/// Where a great vortex is likeliest to form: each zone's running share, equatorward first, of how hard the zones'
/// shear can roll up (`sse.weather.zone_roll_up`).
fn zone_odds(gs: &GiantSettings, l: &GiantLayout, a: f64, zs: &[u32]) -> Vec<f64> {
    let at = |x: f64| l.bands().lat(x);
    let w: Vec<f64> = zs
        .iter()
        .map(|&k| {
            let (lo, hi) = (at(k as f64), at(k as f64 + 1.0));
            let across = (hi - lo) / DEG * a;
            let shear = (zonal_wind(gs, l, a, hi) - zonal_wind(gs, l, a, lo)).abs() / across;
            sse_physics::run(
                "sse.weather.zone_roll_up",
                &[shear, across, a, 0.5 * (lo + hi) / DEG],
            )
            .map_or(0.0, |v| v[0])
        })
        .collect();
    let all: f64 = w.iter().sum();
    if all <= 0.0 {
        return vec![];
    }
    let mut run = 0.0;
    w.iter()
        .map(|x| {
            run += x / all;
            run
        })
        .collect()
}

/// How long a great vortex of this width lasts, years, before it is worn down to the deformation radius there and
/// is an eddy among eddies (`sse.weather.vortex_wear_life`).
pub(crate) fn wear_life_years(
    c: &Conditions,
    l: &GiantLayout,
    gs: &GiantSettings,
    lat: f64,
    size_km: f64,
) -> f64 {
    let least = deformation_m(gs, c, lat.abs());
    sse_physics::run(
        "sse.weather.vortex_wear_life",
        &[size_km * 1000.0, least, l.eddy_m_s],
    )
    .map_or(0.0, |v| v[0] / (YEAR_D * DAY_S))
}

/// A drawn vortex before merging: its record (its size as it was born), where it stood when born, and the wind that
/// drifts it.
struct Drawn {
    s: WeatherSystem,
    lon0: f64,
    wind: f64,
    /// It wears down with age ([`Family::wears`]).
    wears: bool,
    /// The latest day it or anything it goes on as can last to, so every date's reading draws the same storms.
    last: f64,
}

impl Drawn {
    /// Its width on a day, km.
    fn size_on(&self, l: &GiantLayout, day: f64) -> f64 {
        if !self.wears || day <= self.s.born {
            return self.s.size_km;
        }
        let worn = (day - self.s.born) * DAY_S;
        sse_physics::run(
            "sse.weather.vortex_width_left",
            &[self.s.size_km * 1000.0, l.eddy_m_s, worn],
        )
        .map_or(self.s.size_km, |v| v[0] / 1000.0)
    }
    fn lon_at(&self, a: f64, day: f64) -> f64 {
        drift_lon(self.wind, a, self.s.lat_deg, self.lon0, self.s.born, day)
    }
    /// Its half extents along and across its zone, km (the ellipse `storm_r_at` reads).
    fn half_km(&self) -> (f64, f64) {
        let k = stretch(self.s.aspect);
        (0.5 * self.s.size_km * k, 0.5 * self.s.size_km / k)
    }
}

/// When two drawn vortices first touch, if they do while both live: like-signed, in one hemisphere and one band of
/// the jets, their ellipses' extents added (each drifting with its own latitude's wind).
fn contact(l: &GiantLayout, a: f64, p: &Drawn, q: &Drawn) -> Option<f64> {
    if spin_sense(&p.s.kind)? != spin_sense(&q.s.kind)?
        || (p.s.lat_deg >= 0.0) != (q.s.lat_deg >= 0.0)
    {
        return None;
    }
    let band = |lat: f64| m::floor(band_x(l, lat));
    if band(p.s.lat_deg) != band(q.s.lat_deg) {
        return None;
    }
    let t0 = p.s.born.max(q.s.born);
    let t1 = p.s.ends.min(q.s.ends);
    if t0 >= t1 {
        return None;
    }
    let ((xp, yp), (xq, yq)) = (p.half_km(), q.half_km());
    let dy = (p.s.lat_deg - q.s.lat_deg).abs() / DEG * a / 1000.0;
    if dy >= yp + yq {
        return None;
    }
    // RB5: block `sse.weather.vortex_contact`.
    let along = sse_physics::run("sse.weather.vortex_contact", &[xp, xq, yp, yq, dy]).ok()?[0];
    let cos = m::cos(0.5 * (p.s.lat_deg + q.s.lat_deg) / DEG).max(1e-6);
    let reach = (along * 1000.0 / (a * cos) * DEG).min(180.0);
    let gap = wrap(p.lon_at(a, t0) - q.lon_at(a, t0));
    if gap.abs() <= reach {
        return Some(t0);
    }
    // The gap closes at the difference of their drifts, degrees a day.
    let rate = |d: &Drawn| d.wind * DAY_S / (a * m::cos(d.s.lat_deg / DEG).max(1e-6)) * DEG;
    let dr = rate(p) - rate(q);
    if dr == 0.0 {
        return None;
    }
    let target = if dr > 0.0 {
        if gap < -reach {
            -reach
        } else {
            360.0 - reach
        }
    } else if gap > reach {
        reach
    } else {
        reach - 360.0
    };
    let t = t0 + (target - gap) / dr;
    (t < t1).then_some(t)
}

/// Like-signed vortices that meet in one zone merge (Sánchez-Lavega et al. 2001: two of Jupiter's long-lived white
/// ovals merged on contact in 1998, and the third joined them in 2000 to make Oval BA; Youssef and Marcus 2003 find
/// like-signed vortices in a zone merge whenever they meet). In order of meeting: both records end there, and one
/// vortex goes on under the larger's name from its place and drift, its area the two together, its strength the
/// larger's, its shape from the shear again (a new record, born at the merger). No number is fitted.
fn merge_vortices(gs: &GiantSettings, c: &Conditions, l: &GiantLayout, drawn: &mut Vec<Drawn>) {
    let a = c.radius_m;
    loop {
        let mut first: Option<(f64, usize, usize)> = None;
        for i in 0..drawn.len() {
            for j in (i + 1)..drawn.len() {
                if let Some(t) = contact(l, a, &drawn[i], &drawn[j]) {
                    if first.is_none_or(|(ft, _, _)| t < ft) {
                        first = Some((t, i, j));
                    }
                }
            }
        }
        let Some((t, i, j)) = first else {
            return;
        };
        // A great vortex takes in a small passing one without growing: how fast it wears is fitted on the Great Red
        // Spot's own record, which has every small vortex it ate in it.
        if drawn[i].wears != drawn[j].wears {
            let (great, small) = if drawn[i].wears { (i, j) } else { (j, i) };
            let name = drawn[great].s.id.clone();
            drawn[small].s.ends = t;
            drawn[small].s.why.push_str(&format!(
                " On day {t:.0} it met {name} in its zone and was taken in."
            ));
            continue;
        }
        // The larger goes on; between equals, the elder.
        let (big, small) = {
            let (p, q) = (&drawn[i].s, &drawn[j].s);
            if q.size_km > p.size_km || (q.size_km == p.size_km && q.born < p.born) {
                (j, i)
            } else {
                (i, j)
            }
        };
        let b = &drawn[big];
        let sm = &drawn[small].s;
        // RB5: block `sse.weather.vortex_merger` (the areas add).
        let (wide, narrow) = (b.size_on(l, t), drawn[small].size_on(l, t));
        let size =
            sse_physics::run("sse.weather.vortex_merger", &[wide, narrow]).map_or(wide, |v| v[0]);
        let lat = b.s.lat_deg;
        let aspect = if b.s.aspect > 0.0 {
            sheared_aspect(gs, l, a, lat, size, b.s.strength, false)
        } else {
            0.0
        };
        let merged = Drawn {
            lon0: b.lon_at(a, t),
            wind: b.wind,
            wears: b.wears,
            last: b.last,
            s: WeatherSystem {
                id: b.s.id.clone(),
                size_km: size,
                aspect,
                born: t,
                // What it holds is as old as its parents' air, each by its area.
                formed: Some({
                    let (p, q) = (wide * wide, narrow * narrow);
                    let of = |x: &WeatherSystem| x.formed.unwrap_or(x.born);
                    (p * of(&b.s) + q * of(sm)) / (p + q).max(1e-9)
                }),
                ends: if b.wears {
                    (t + wear_life_years(c, l, gs, lat, size) * YEAR_D).clamp(t, b.last.max(t))
                } else {
                    b.s.ends
                },
                count: 0,
                why: format!(
                    "{} It formed on day {t:.0} when {} met {} in their zone and the two merged (like-signed vortices in one zone merge when they meet, as Oval BA formed), so it holds both their areas.",
                    b.s.why, b.s.id, sm.id
                ),
                ..b.s.clone()
            },
        };
        let (pi, pj) = (drawn[i].s.id.clone(), drawn[j].s.id.clone());
        for (k, other) in [(i, pj), (j, pi)] {
            drawn[k].s.ends = t;
            drawn[k].s.why.push_str(&format!(
                " On day {t:.0} it met {other} in its zone and the two merged, going on as {}.",
                merged.s.id
            ));
        }
        drawn.push(merged);
    }
}

fn outbreaks(
    gs: &GiantSettings,
    c: &Conditions,
    l: &GiantLayout,
    day: f64,
    d: &Draws,
    out: &mut Vec<WeatherSystem>,
) {
    let o = &gs.outbreaks;
    // Where the air recharges sooner than an outbreak ends there is no waiting, only its everyday plumes.
    let y = match recharge_s(c, l) {
        Some(t) if !l.ice && t / DAY_S > o.duration_days => t / DAY_S,
        _ => return,
    };
    let a = c.radius_m;
    // At middle latitudes whichever latitude it breaks out at: N H / f has no end at the equator.
    let mid_ld_km = deformation_m(gs, c, 45.0) / 1000.0;
    let now = m::floor(day / y) as i64;
    let back = m::ceil(o.duration_days / y) as i64;
    // The equator's stream and each hemisphere's middle latitudes recharge on their own (Li and Ingersoll 2015: one
    // period for "either mid-latitudes or the equator").
    let edge = l.band_edge.map_or(0.0, |(_, e)| e.min(o.lat_max_deg));
    let places = [
        (0u64, -edge, edge),
        (1, edge, o.lat_max_deg),
        (2, -edge, -o.lat_max_deg),
    ];
    // plumbing: every place, over the spans that can still be seen today
    for (i, (place, from, to)) in ((now - back)..=now).flat_map(|i| places.map(|p| (i, p))) {
        if from == to {
            continue;
        }
        let u = |k: u64| d.unit(ctr(9, i, 8 * place + k));
        if u(0) >= o.chance_per_cycle {
            continue;
        }
        let born = (i as f64 + u(1)) * y;
        let ends = born + o.duration_days;
        if day < born || day >= ends {
            continue;
        }
        let lat = from + (to - from) * u(3);
        let lon0 = 360.0 * u(4) - 180.0;
        let wind = zonal_wind(gs, l, a, lat);
        out.push(WeatherSystem {
            id: format!("outbreak:{i}:{place}"),
            kind: "outbreak".into(),
            lat_deg: lat,
            lon_deg: drift_lon(wind, a, lat, lon0, born, day),
            track: track(wind, a, lat, lon0, born, ends),
            size_km: o.head_ld * mid_ld_km,
            strength: o.strength_m_s,
            born,
            formed: None,
            ends,
            aspect: 0.0,
            count: 0,
            why: format!(
                "Rule: {}; the heat from inside takes {:.1} years to recharge the air down to its deepest cloud, so at most one in each such span in the equator's stream and in each hemisphere beyond it, onset and latitude drawn; it wraps the planet in about {:.0} days.",
                o.because, y / YEAR_D, o.encircle_days
            ),
            evidence: "drawn".into(),
        });
    }
}

fn polar_systems(gs: &GiantSettings, c: &Conditions, l: &GiantLayout) -> Vec<WeatherSystem> {
    let a = c.radius_m;
    let ld = l.deformation_km;
    let mut out = vec![];
    for p in &l.poles {
        let h = if p.north { 1.0 } else { -1.0 };
        let tag = if p.north { "n" } else { "s" };
        let why = p.why.join(" ");
        let sys = |id: String,
                   kind: &str,
                   lat: f64,
                   lon: f64,
                   size: f64,
                   strength: f64,
                   count: u32,
                   ev: &str| {
            WeatherSystem {
                id,
                kind: kind.into(),
                lat_deg: lat,
                lon_deg: lon,
                track: vec![],
                size_km: size,
                strength,
                born: ALWAYS,
                formed: None,
                ends: f64::MAX,
                aspect: 0.0,
                count,
                why: why.clone(),
                evidence: ev.into(),
            }
        };
        match p.regime.as_str() {
            "cyclone-ring" => {
                let dkm = gs.polar.ring_cyclone_ld * ld;
                let n = p.ring_count as f64;
                let r = n * dkm * (1.0 + gs.polar.ring_gap) / (2.0 * m::PI);
                let lat = h * (90.0 - r * 1000.0 / a * DEG);
                out.push(sys(
                    format!("pole:{tag}:ring"),
                    "cyclone-ring",
                    h * 90.0,
                    0.0,
                    2.0 * r + dkm,
                    l.polar_jet_m_s,
                    p.ring_count,
                    &p.evidence,
                ));
                out.push(sys(
                    format!("pole:{tag}:centre"),
                    "cyclone",
                    h * 90.0,
                    0.0,
                    dkm,
                    l.polar_jet_m_s,
                    0,
                    &p.evidence,
                ));
                for k in 0..p.ring_count {
                    let lon = wrap(p.orient_lon_deg + 360.0 * k as f64 / n);
                    out.push(sys(
                        format!("pole:{tag}:ring:{k}"),
                        "cyclone",
                        lat,
                        lon,
                        dkm,
                        l.polar_jet_m_s,
                        0,
                        &p.evidence,
                    ));
                }
            }
            "single-vortex" => {
                out.push(sys(
                    format!("pole:{tag}:vortex"),
                    "polar-vortex",
                    h * 90.0,
                    0.0,
                    gs.polar.vortex_ld * ld,
                    l.polar_jet_m_s,
                    0,
                    &p.evidence,
                ));
            }
            _ => {
                let r = (90.0 - l.polar_jet_lat_deg) / DEG * a / 1000.0;
                out.push(sys(
                    format!("pole:{tag}:cap"),
                    "diffuse-cap",
                    h * 90.0,
                    0.0,
                    2.0 * r,
                    0.0,
                    0,
                    &p.evidence,
                ));
            }
        }
        if p.polygon_sides > 0 {
            let r = (90.0 - l.polar_jet_lat_deg) / DEG * a / 1000.0;
            let mut s = sys(
                format!("pole:{tag}:polygon"),
                "polygon-jet",
                h * l.polar_jet_lat_deg,
                p.orient_lon_deg,
                2.0 * r,
                l.polar_jet_m_s,
                p.polygon_sides,
                "rule",
            );
            s.why = format!("{} {}", l.polygon_why, p.why[0]);
            out.push(s);
        }
    }
    out
}

/// The nameable systems of a giant alive on `date`: polar features
/// (permanent), then great ovals, strings, dark spots and outbreaks. Keyed on
/// the world's address: the same on every device.
pub fn giant_systems(gs: &GiantSettings, c: &Conditions, date: Date) -> Vec<WeatherSystem> {
    systems_for(gs, c, &layout(gs, c), date)
}

fn systems_for(
    gs: &GiantSettings,
    c: &Conditions,
    l: &GiantLayout,
    date: Date,
) -> Vec<WeatherSystem> {
    let d = draws(c, STORMS_STREAM);
    let mut out = polar_systems(gs, c, l);
    let mut drawn = vec![];
    family(gs, c, l, &gs.ovals, 1, "oval", date.day, &d, &mut drawn);
    family(gs, c, l, &gs.strings, 2, "string", date.day, &d, &mut drawn);
    family(
        gs,
        c,
        l,
        &gs.dark_spots,
        3,
        "dark-spot",
        date.day,
        &d,
        &mut drawn,
    );
    let a = c.radius_m;
    merge_vortices(gs, c, l, &mut drawn);
    for x in drawn {
        if date.day < x.s.born || date.day >= x.s.ends {
            continue;
        }
        let lon = x.lon_at(a, date.day);
        let size = x.size_on(l, date.day);
        out.push(WeatherSystem {
            lon_deg: lon,
            size_km: size,
            aspect: if x.wears {
                sheared_aspect(gs, l, a, x.s.lat_deg, size, x.s.strength, false)
            } else {
                x.s.aspect
            },
            track: track(x.wind, a, x.s.lat_deg, x.lon0, x.s.born, x.s.ends),
            ..x.s
        });
    }
    outbreaks(gs, c, l, date.day, &d, &mut out);
    out
}

// ---------------------------------------------------------------- cells

/// A giant worked out once per date, for many cells.
#[derive(Clone, PartialEq, Debug)]
pub struct GiantPrepared {
    pub layout: GiantLayout,
    pub systems: Vec<WeatherSystem>,
    /// Plumes rising on the day (WS3): counted by the heat from inside, not named.
    pub plumes: Vec<crate::eddies::Plume>,
    pub day: f64,
    /// L4: each colourant's sunlight by latitude on the date, over its particles' life
    /// ([`crate::colourants::sun_table`]), in the order of the layout's colourants; empty where it is even.
    pub colourant_sun: Vec<Vec<f64>>,
    /// Each deck's base and top, m ([`deck_heights`]).
    pub deck_heights: Vec<Option<[f64; 2]>>,
    /// The lasting spots on the day ([`crate::eddies::spots_between`]), filed by the degree of latitude they reach.
    pub spots: crate::eddies::Spots,
    /// What its eddies do to the cloud on the day ([`crate::eddies::lifts`]), worked out when a cell first asks.
    pub lifts: std::cell::OnceCell<crate::eddies::Lifts>,
}

pub fn prepare(gs: &GiantSettings, c: &Conditions, date: Date) -> GiantPrepared {
    let l = layout(gs, c);
    let systems = systems_for(gs, c, &l, date);
    let plumes = crate::eddies::plumes_between(gs, c, &l, date.day, date.day);
    let spots = crate::eddies::Spots::on(gs, c, &l, &systems, date.day);
    let phase = crate::rules::year_phase(c, date);
    let colourant_sun = l
        .colourants
        .iter()
        .map(|k| {
            let made = crate::colourants::sun_table(c, k, phase);
            match k.life_years {
                Some(years) if !made.is_empty() => {
                    crate::mixing::spread_by_eddies(gs, c, &l, &made, years * YEAR_D * DAY_S)
                }
                _ => made,
            }
        })
        .collect();
    let deck_heights = deck_heights(gs, c, &l);
    GiantPrepared {
        layout: l,
        systems,
        plumes,
        spots,
        day: date.day,
        colourant_sun,
        deck_heights,
        lifts: std::cell::OnceCell::new(),
    }
}

/// The place at a latitude and longitude, degrees.
pub(crate) fn unit(lat: f64, lon: f64) -> [f64; 3] {
    sphere::from_lat_lon_rad(lat / DEG, lon / DEG)
}

/// East and north at a latitude and longitude, degrees.
pub(crate) fn frame(lat: f64, lon: f64) -> ([f64; 3], [f64; 3]) {
    sphere::east_north_rad(lat / DEG, lon / DEG)
}

/// Distance between two places on the giant, km.
pub fn distance_km(a_m: f64, lat1: f64, lon1: f64, lat2: f64, lon2: f64) -> f64 {
    sphere::angle(unit(lat1, lon1), unit(lat2, lon2)) * a_m / 1000.0
}

// plumbing: geometry, the straight side of a regular polygon seen from its middle.
/// Distance from the pole to the polygon's edge along longitude `lon`, km.
/// Vertices sit on the jet circle (azimuthal equidistant).
pub fn polygon_edge_km(r_jet_km: f64, n: u32, orient_deg: f64, lon: f64) -> f64 {
    let seg = 2.0 * m::PI / n as f64;
    let t = m::fmod(((lon - orient_deg) / DEG).rem_euclid(2.0 * m::PI), seg);
    r_jet_km * m::cos(m::PI / n as f64) / m::cos(t - m::PI / n as f64)
}

// plumbing: geometry, the slope of that side.
/// How fast the polygon's edge moves outward with longitude, km per radian:
/// d(polygon_edge_km)/d(lon).
pub fn polygon_edge_slope_km(r_jet_km: f64, n: u32, orient_deg: f64, lon: f64) -> f64 {
    let seg = 2.0 * m::PI / n as f64;
    let t = m::fmod(((lon - orient_deg) / DEG).rem_euclid(2.0 * m::PI), seg) - m::PI / n as f64;
    let c = m::cos(t);
    r_jet_km * m::cos(m::PI / n as f64) * m::sin(t) / (c * c)
}

// code block: sse.weather.sky
/// The winds of the bands and the circumpolar jet from one stream function (WS1, design 3.1), m/s
/// [east, north]. ψ = h Ψ(ρ), with Ψ' the zonal wind at the latitude whose polar distance is ρ, and u = −(1/a)
/// ∂ψ/∂φ, v = (1/(a cos φ)) ∂ψ/∂λ, which has no divergence whatever ρ is. With no polygon ρ is the distance
/// from the pole and this is `zonal_wind`. With one, ρ = r + (r_jet − E(λ)) T, E the polygon's edge along this
/// longitude and T a taper that is 1 on the edge (so the jet's contour is the polygon and its wind runs along the
/// sides), falls to nothing at the pole as (2x² − x⁴), x = r / E, and outside over two jet deformation radii as a
/// Gaussian, the reach of the jet's pull on the cloud.
#[allow(clippy::too_many_arguments)]
fn banded_wind(
    gs: &GiantSettings,
    l: &GiantLayout,
    a_m: f64,
    lat: f64,
    r_jet: f64,
    r: f64,
    edge: f64,
    slope: f64,
) -> [f64; 2] {
    if slope == 0.0 && edge == r_jet {
        return [zonal_wind(gs, l, a_m, lat), 0.0];
    }
    let h = if lat >= 0.0 { 1.0 } else { -1.0 };
    let a_km = a_m / 1000.0;
    let ln = 2.0 * l.jet_deformation_km.max(1.0);
    let (t, t_r, t_e) = if r < edge {
        let x = r / edge;
        let q = 1.0 - x * x;
        let t_r = 4.0 * x * q / edge;
        (1.0 - q * q, t_r, -x * t_r)
    } else {
        let z = (r - edge) / ln;
        let t = m::exp(-z * z);
        let t_r = -2.0 * z / ln * t;
        (t, t_r, -t_r)
    };
    let off = r_jet - edge;
    let rho = r + off * t;
    let rho_r = 1.0 + off * t_r;
    let rho_l = -slope * t + off * t_e * slope;
    let lat_rho = h * (90.0 - (rho / a_km * DEG).clamp(0.0, 180.0));
    let u = zonal_wind(gs, l, a_m, lat_rho);
    [
        u * rho_r,
        h * u * rho_l / (a_km * m::cos(lat / DEG).max(1e-9)),
    ]
}

// plumbing: geometry, a flat map round a storm's centre.
/// A place in a storm's own frame, km east and north of its centre along the great circle (azimuthal
/// equidistant about the storm), so the frame is one function of place and its axes are the storm's.
pub(crate) fn storm_xy(a_m: f64, lat: f64, lon: f64, lat_s: f64, lon_s: f64) -> (f64, f64) {
    let p = unit(lat, lon);
    let c = unit(lat_s, lon_s);
    let (e, n) = frame(lat_s, lon_s);
    let (pe, pn) = (sphere::dot(p, e), sphere::dot(p, n));
    let len = m::sqrt(pe * pe + pn * pn);
    if len < 1e-15 {
        return (0.0, 0.0);
    }
    let d = sphere::angle(p, c) * a_m / 1000.0;
    (d * pe / len, d * pn / len)
}

/// A storm's distance in its own radii, measured in its ellipse (east-west over north-south `aspect`, same area).
fn storm_r(a_m: f64, s: &WeatherSystem, lat: f64, lon: f64) -> f64 {
    storm_r_at(a_m, &Vortex::of(s), lat, lon)
}

/// A storm's shape and place, as its winds need them: one for a storm where it stands on any date.
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct Vortex {
    pub lat_deg: f64,
    pub lon_deg: f64,
    pub size_km: f64,
    pub aspect: f64,
    /// Peak wind, m/s.
    pub strength: f64,
}

impl Vortex {
    pub(crate) fn of(s: &WeatherSystem) -> Self {
        Vortex {
            lat_deg: s.lat_deg,
            lon_deg: s.lon_deg,
            size_km: s.size_km,
            aspect: s.aspect,
            strength: s.strength,
        }
    }
}

// plumbing: geometry, the axes of an ellipse of a given area.
/// How much longer than a round storm's radius an ellipse of the same area is along its zone, from its length over
/// its width (0: round); its width is as much shorter.
pub(crate) fn stretch(aspect: f64) -> f64 {
    if aspect > 0.0 {
        m::sqrt(aspect)
    } else {
        1.0
    }
}

// plumbing: geometry, a distance measured in an ellipse's own radii.
/// [`storm_r`] for a storm at any place.
pub(crate) fn storm_r_at(a_m: f64, s: &Vortex, lat: f64, lon: f64) -> f64 {
    let rr = 0.5 * s.size_km.max(1.0);
    let k = stretch(s.aspect);
    let (x, y) = storm_xy(a_m, lat, lon, s.lat_deg, s.lon_deg);
    m::sqrt((x / k) * (x / k) + (y * k) * (y * k)) / rr
}

/// Which way a storm kind turns: −1 anticyclones (ovals, dark spots), +1 cyclones and polar vortices; `None` for
/// kinds with no winds of their own.
pub(crate) fn spin_sense(kind: &str) -> Option<f64> {
    match kind {
        "oval" | "dark-spot" => Some(-1.0),
        "cyclone" | "polar-vortex" => Some(1.0),
        _ => None,
    }
}

// code block: sse.weather.sky
/// A storm's own winds at a place, m/s [east, north], from its stream function written in its ellipse (WS1, design
/// 3.1): Φ = −q v R exp((1 − r²) / 2) has radial slope q v r exp((1 − r²) / 2), the Gaussian vortex's speed, and
/// the wind u = −(1/a) ∂Φ/∂φ, v = (1/(a cos φ)) ∂Φ/∂λ runs along the ellipse with no divergence. The slopes are
/// taken across a hundred-thousandth of the storm's radius. `None` beyond three radii.
pub(crate) fn storm_wind(
    a: f64,
    s: &Vortex,
    turn: f64,
    sense: f64,
    lat: f64,
    lon: f64,
) -> Option<[f64; 2]> {
    let rr = 0.5 * s.size_km.max(1.0);
    if storm_r_at(a, s, lat, lon) > 3.0 {
        return None;
    }
    let h = if s.lat_deg >= 0.0 { 1.0 } else { -1.0 };
    let q = sense * h * turn * s.strength * rr * 1000.0;
    let phi = |la: f64, lo: f64| {
        let x = storm_r_at(a, s, la, lo);
        -q * m::exp(0.5 * (1.0 - x * x))
    };
    let dd = 1e-5 * rr * 1000.0 / a * DEG;
    let cp = m::cos(lat / DEG);
    if cp < 1e-6 {
        return None;
    }
    let dphi = (phi(lat + dd, lon) - phi(lat - dd, lon)) / (2.0 * dd / DEG);
    let dlam = (phi(lat, lon + dd / cp) - phi(lat, lon - dd / cp)) / (2.0 * dd / cp / DEG);
    Some([-dphi / a, dlam / (a * cp)])
}

/// The pole's polygon edge and its slope along a longitude, or the jet circle where the pole has none: (km, km
/// per radian).
fn polygon_at(l: &GiantLayout, north: bool, r_jet: f64, lon: f64) -> (f64, f64) {
    match l.poles.iter().find(|q| q.north == north) {
        Some(q) if q.polygon_sides > 0 => (
            polygon_edge_km(r_jet, q.polygon_sides, q.orient_lon_deg, lon),
            polygon_edge_slope_km(r_jet, q.polygon_sides, q.orient_lon_deg, lon),
        ),
        _ => (r_jet, 0.0),
    }
}

/// The bands' and the circumpolar jet's wind at a place, m/s [east, north], as [`giant_cell`] has it.
pub(crate) fn band_wind_at(
    gs: &GiantSettings,
    l: &GiantLayout,
    a: f64,
    lat: f64,
    lon: f64,
) -> [f64; 2] {
    let r_jet = (90.0 - l.polar_jet_lat_deg) / DEG * a / 1000.0;
    let r_pole = (90.0 - lat.abs()) / DEG * a / 1000.0;
    let (edge, slope) = polygon_at(l, lat >= 0.0, r_jet, lon);
    banded_wind(gs, l, a, lat, r_jet, r_pole, edge, slope)
}

// code block: sse.weather.sky
/// Where a place sits in the bands' stream function ψ = h Ψ(ρ) ([`banded_wind`]): the hemisphere h and ρ, km.
pub(crate) fn band_rho_km(l: &GiantLayout, a: f64, lat: f64, lon: f64) -> (f64, f64) {
    let h = if lat >= 0.0 { 1.0 } else { -1.0 };
    let r_jet = (90.0 - l.polar_jet_lat_deg) / DEG * a / 1000.0;
    let r = (90.0 - lat.abs()) / DEG * a / 1000.0;
    let (edge, slope) = polygon_at(l, lat >= 0.0, r_jet, lon);
    if slope == 0.0 && edge == r_jet {
        return (h, r);
    }
    let ln = 2.0 * l.jet_deformation_km.max(1.0);
    let t = if r < edge {
        let x = r / edge;
        let q = 1.0 - x * x;
        1.0 - q * q
    } else {
        let z = (r - edge) / ln;
        m::exp(-z * z)
    };
    (h, r + (r_jet - edge) * t)
}

// code block: sse.weather.giant_carry
/// How firmly a pole's polygon holds the cloud at a place: 1 inside its edge, falling as a Gaussian over two jet
/// deformation radii outside (the taper of [`banded_wind`]); 0 at a pole with no polygon. The polygon stands still,
/// so cloud it holds is not carried round with the rows.
pub(crate) fn polygon_hold(l: &GiantLayout, a: f64, lat: f64, lon: f64) -> f64 {
    let north = lat >= 0.0;
    if !matches!(l.poles.iter().find(|q| q.north == north), Some(q) if q.polygon_sides > 0) {
        return 0.0;
    }
    let r_jet = (90.0 - l.polar_jet_lat_deg) / DEG * a / 1000.0;
    let r_pole = (90.0 - lat.abs()) / DEG * a / 1000.0;
    let (edge, _) = polygon_at(l, north, r_jet, lon);
    if r_pole < edge {
        return 1.0;
    }
    let z = (r_pole - edge) / (2.0 * l.jet_deformation_km.max(1.0));
    m::exp(-z * z)
}

fn add_cover(l: &mut Layer, g: f64, tau: f64) {
    l.cloud_cover += (1.0 - l.cloud_cover) * g.clamp(0.0, 1.0);
    l.optical_depth += tau * g;
}

// code block: sse.weather.sky
/// A colourant over a long-lived anticyclone: the vortex holds its air, so what is made over its cloud tops
/// builds up towards the row's held depth with its fill time, rather than being mixed away (TC1; for Jupiter's red
/// chromophore, the Great Red Spot). How near it comes follows how high the vortex holds its top in the sunlight
/// (`sse.weather.vortex_lift`, whole at the row's `held_lift_m`), so a small slow oval stays white. The air is held
/// out to the ring of strongest wind (`r` one), where the colour ends.
fn held_colourants(
    gs: &GiantSettings,
    c: &Conditions,
    l: &GiantLayout,
    aerosols: &mut [Aerosol],
    s: &WeatherSystem,
    r: f64,
    day: f64,
) {
    let age_days = day - s.formed.unwrap_or(s.born);
    if age_days <= 0.0 || r > 1.6 {
        return;
    }
    let r2 = r * r;
    let inside = m::exp(-(r2 * r2 * r2));
    let lift = sse_physics::run(
        "sse.weather.vortex_lift",
        &[
            c.spin_rate(),
            s.lat_deg / DEG,
            s.strength,
            0.5 * s.size_km * 1000.0,
            gs.stratification.brunt_s,
            c.scale_height_m(),
        ],
    )
    .map_or(0.0, |v| v[0]);
    for c in l
        .colourants
        .iter()
        .filter(|c| c.held_tau > 0.0 && c.held_fill_years > 0.0)
    {
        let Some(a) = aerosols.iter_mut().find(|a| a.kind == c.material) else {
            continue;
        };
        let high = if c.held_lift_m > 0.0 {
            (lift / c.held_lift_m).min(1.0)
        } else {
            1.0
        };
        let fill = high * (1.0 - m::exp(-age_days / (c.held_fill_years * YEAR_D)));
        a.optical_depth += (c.held_tau - a.optical_depth).max(0.0) * fill * inside;
        a.particle_radius_um += (c.radius_belt_um - a.particle_radius_um).max(0.0) * fill * inside;
    }
}

// code block: sse.weather.sky
/// The weather at one place on a giant: belts and zones by latitude, winds
/// from the jets, and the storms and polar features darkening or brightening
/// the cloud around them.
pub fn giant_cell(
    gs: &GiantSettings,
    c: &Conditions,
    p: &GiantPrepared,
    lat: f64,
    lon: f64,
) -> Cell {
    let l = &p.layout;
    let cl = &gs.clouds;
    let a = c.radius_m;
    // The circumpolar jet is a prograde jet like the others, so it too sits on the poleward edge of a zone, with a
    // belt poleward of it (Vasavada and Showman 2005, as the bands): following its polygon where it has one. The
    // edge is a quarter of the jet's deformation radius wide and its pull fades over two of them.
    let north = lat >= 0.0;
    let pole = l.poles.iter().find(|q| q.north == north);
    let r_jet = (90.0 - l.polar_jet_lat_deg) / DEG * a / 1000.0;
    let r_pole = (90.0 - lat.abs()) / DEG * a / 1000.0;
    let (edge, slope) = polygon_at(l, north, r_jet, lon);
    let belt_share = if cl.zone_tau > 0.0 {
        cl.belt_tau / cl.zone_tau
    } else {
        1.0
    };
    let w = {
        let ld = l.jet_deformation_km.max(1.0);
        let sgn = r_pole - edge;
        let side = 0.5 + 0.5 * m::tanh(sgn / (0.25 * ld));
        let pull = m::exp(-(sgn / (2.0 * ld)) * (sgn / (2.0 * ld)));
        let band = zone_weight(gs, l, lat);
        // Where a ring of cyclones holds the pole there are no belts and zones inside the jet: the space between
        // the storms is low, belt-like cloud (Juno: Adriani et al. 2018; Fletcher et al. 2025).
        let band = match pole {
            Some(q) if q.ring_count > 0 => band * side,
            _ => band,
        };
        let eddies = p
            .lifts
            .get_or_init(|| crate::eddies::lifts(gs, c, l, p.day))
            .at(a, lat, lon);
        // Half the whole difference either side of the air between a zone and a belt, as the bands' own. A belt's
        // cloud is an average round the planet, so sinking air goes on past it until no cloud is left (barges, hot
        // spots), and rising air as far past a zone's: the bands keep their averages.
        let share = cl
            .main_layer
            .as_ref()
            .filter(|ml| {
                l.decks
                    .iter()
                    .any(|d| d.observed && d.condensate == ml.condensate)
            })
            .map_or(belt_share, |ml| ml.belt_share);
        let past = if share < 1.0 {
            share / (1.0 - share)
        } else {
            0.0
        };
        (band + (side - band) * pull + 0.5 * eddies).clamp(-past, 1.0 + past)
    };
    let deck = |cover: f64, cond: &str, tau: f64, r_um: f64| Layer {
        cloud_cover: cover,
        cloud_type: "deck".into(),
        condensate: cond.into(),
        optical_depth: tau,
        wind_m_s: [0.0, 0.0],
        turbulence: 0.0,
        particle_radius_um: cl.particle_radius_um.get(cond).copied().unwrap_or(r_um),
        base_m: 0.0,
        top_m: 0.0,
    };
    // Decks from the mix: rising air (zones) holds the cloud the column gives, sinking air (belts) a share of it,
    // at the pack's belt-to-zone ratios. Table decks keep the table's covers and depths.
    let band_cover = cl.belt_cover + (cl.zone_cover - cl.belt_cover) * w;
    let band_tau = belt_share + (1.0 - belt_share) * w;
    let n = l.decks.len();
    let mut ly: Vec<Layer> = l
        .decks
        .iter()
        .enumerate()
        .map(|(k, d)| {
            if d.observed {
                // The main cloud is global (Braude et al. 2020: "thick, global", its base the same in zones and
                // belts); zones hold more of it than belts by the observed layer's own belt share (the retrievals'
                // zone and belt depths, not the table decks' ratio), and its cover is whole.
                // Only the main cloud is thinner over belts; a haze held at a condensation level is retrieved as one
                // layer over the whole world (L4), so it keeps its depth everywhere.
                let share = cl
                    .main_layer
                    .as_ref()
                    .filter(|ml| ml.condensate == d.condensate)
                    .map_or(1.0, |ml| ml.belt_share);
                deck(
                    1.0,
                    &d.condensate,
                    d.optical_depth * (share + (1.0 - share) * w),
                    d.particle_um,
                )
            } else if let Some(v) = d.seen.as_ref() {
                // What shows at the deck's level (L4): one layer over the whole world, its depth everywhere.
                deck(1.0, &v.condensate, v.optical_depth, v.particle_um)
            } else if d.from_mix {
                deck(
                    band_cover,
                    &d.condensate,
                    d.optical_depth * band_tau,
                    d.particle_um,
                )
            } else if k + 1 == n {
                deck(
                    band_cover,
                    &d.condensate,
                    cl.belt_tau + (cl.zone_tau - cl.belt_tau) * w,
                    0.0,
                )
            } else if k + 2 == n {
                deck(cl.mid_cover, &d.condensate, cl.mid_tau, 0.0)
            } else {
                deck(cl.low_cover, &d.condensate, cl.low_tau, 0.0)
            }
        })
        .collect();
    // The top deck and the one below it, which the storms and polar features work on.
    let top = n.saturating_sub(1);
    let mid = n.saturating_sub(2);
    if ly.is_empty() {
        ly.push(deck(0.0, "", 0.0, 0.0));
    }
    // The circumpolar jet follows the polygon where this pole has one.
    if matches!(pole, Some(q) if q.polygon_sides > 0) && r_pole < edge {
        // Inside the polygon the high cloud thins (Saturn's hexagon interior).
        let thin = cl.belt_cover;
        ly[top].cloud_cover = ly[top].cloud_cover.min(thin);
        ly[top].optical_depth = ly[top].optical_depth.min(match l.decks.get(top) {
            Some(d) if d.from_mix => d.optical_depth * belt_share,
            _ => cl.belt_tau,
        });
    }
    let mut wind = banded_wind(gs, l, a, lat, r_jet, r_pole, edge, slope);
    let mut turb = 0.1 + 0.15 * (1.0 - w);
    let mut aerosols = vec![];
    // The colourants the air makes (TC1): those on the cloud tops more over belts (w 0) than zones (w 1), a high
    // layer evenly.
    // L4: one made by sunlight is as much as the sunlight here over its particles' life, and darkens with it.
    // Read along the winds' own lines, so a polar polygon's jet parts the haze along its sides.
    let haze_lat = {
        let (h, rho) = band_rho_km(l, a, lat, lon);
        h * (90.0 - rho * 1000.0 / a * DEG)
    };
    for (i, c) in l.colourants.iter().enumerate() {
        // Sinking air past a belt's average carries its colour on with it; rising air past a zone's is no whiter,
        // because nothing seen says that it is.
        let k = if c.sits == "cloud_top" {
            w.min(1.0)
        } else {
            0.0
        };
        let sun =
            crate::colourants::sun_at(p.colourant_sun.get(i).map_or(&[][..], |v| v), haze_lat);
        let (amount, absorption) = c.local(sun);
        aerosols.push(Aerosol {
            kind: c.material.clone(),
            optical_depth: (c.tau_belt + (c.tau_zone - c.tau_belt) * k) * amount,
            colour: c.colour,
            particle_radius_um: c.radius_belt_um
                + (c.radius_zone_um - c.radius_belt_um) * k.clamp(0.0, 1.0),
            at_nm: c.at_nm,
            // In steps of 1/32, so a face's cells share a few materials.
            absorption: m::round(absorption * 32.0) / 32.0,
            // Between its belt and zone levels as its amount is, evenly in ln p, in steps of 1/32 of the way.
            at_bar: c.at_bar.map(|[b, z]| {
                let f = m::round(k.clamp(0.0, 1.0) * 32.0) / 32.0;
                m::exp(m::ln(b) + (m::ln(z) - m::ln(b)) * f)
            }),
            width_ln_p: c.width_ln_p,
        });
    }
    let mut precip = "none";
    let turn = spin_sign(l);
    // The deck whose haze a dark spot darkens (L4), and how much of it is darkened here.
    let darkenable = l
        .decks
        .iter()
        .enumerate()
        .find_map(|(k, d)| Some((k, d.seen.as_ref()?.darkened.clone()?)))
        .filter(|(k, _)| *k < ly.len());
    let mut dark = 0.0_f64;
    for s in &p.systems {
        let rr = 0.5 * s.size_km.max(1.0);
        let r = storm_r(a, s, lat, lon);
        let g = m::exp(-r * r);
        let spin = |sense: f64, wind: &mut [f64; 2]| {
            if let Some(w) = storm_wind(a, &Vortex::of(s), turn, sense, lat, lon) {
                wind[0] += w[0];
                wind[1] += w[1];
            }
        };
        match s.kind.as_str() {
            "oval" => {
                add_cover(&mut ly[top], g, 4.0);
                held_colourants(gs, c, l, &mut aerosols, s, r, p.day);
                turb += 0.3 * g;
                spin(-1.0, &mut wind);
            }
            "dark-spot" => {
                // Irwin et al. 2022: a dark spot is the deep haze's particles darkened, a share of them following
                // the spot's own Gaussian; a giant without that layer has its top deck thinned instead (the
                // clearing they find a poorer fit).
                if darkenable.is_some() {
                    dark = dark.max(g);
                } else {
                    ly[top].optical_depth *= 1.0 - 0.85 * g;
                    ly[top].cloud_cover *= 1.0 - 0.6 * g;
                }
                // Bright companion clouds on the poleward side.
                let h = if s.lat_deg >= 0.0 { 1.0 } else { -1.0 };
                let lat_c = (s.lat_deg + h * 0.8 * rr * 1000.0 / a * DEG).clamp(-90.0, 90.0);
                let dc = distance_km(a, lat, lon, lat_c, s.lon_deg) / (0.35 * rr);
                let gc = m::exp(-dc * dc);
                if gc > 0.05 {
                    ly[top].cloud_type = "cirrus".into();
                }
                add_cover(&mut ly[top], gc, 3.0);
                turb += 0.2 * g;
                spin(-1.0, &mut wind);
            }
            "cyclone" => {
                // The ring of sinking air that shields it and keeps its neighbours from merging with it (Li et al.
                // 2020), where the cloud clears.
                let z = (r - gs.polar.shield_r) / gs.polar.shield_width.max(1e-6);
                let clear = 1.0 - gs.polar.shield_clear * m::exp(-z * z);
                for k in [mid, top] {
                    ly[k].cloud_cover *= clear;
                    ly[k].optical_depth *= clear;
                }
                add_cover(&mut ly[mid], g, 2.0);
                add_cover(&mut ly[top], 0.5 * g, 2.0);
                turb += 0.4 * g;
                spin(1.0, &mut wind);
            }
            "polar-vortex" => {
                let eye = m::exp(-(r / 0.3) * (r / 0.3));
                ly[top].cloud_cover *= 1.0 - 0.9 * eye;
                ly[top].optical_depth *= 1.0 - 0.9 * eye;
                let wall = m::exp(-((r - 0.5) / 0.2) * ((r - 0.5) / 0.2));
                add_cover(&mut ly[mid], wall, 3.0);
                turb += 0.4 * wall;
                spin(1.0, &mut wind);
            }
            "diffuse-cap" if (s.lat_deg >= 0.0) == north => {
                let x = r_pole / rr;
                let cap = m::exp(-x * x * x * x);
                if cap > 0.01 {
                    aerosols.push(Aerosol {
                        kind: "haze".into(),
                        optical_depth: cl.cap_tau * cap,
                        colour: [0.85, 0.9, 0.95],
                        particle_radius_um: 0.0,
                        at_nm: 0.0,
                        absorption: 1.0,
                        at_bar: None,
                        width_ln_p: 0.0,
                    });
                }
            }
            "outbreak" => {
                let o = &gs.outbreaks;
                let dy = (lat - s.lat_deg).abs() / DEG * a
                    / 1000.0
                    / (0.5 * o.band_ld / o.head_ld * s.size_km);
                let age = p.day - s.born;
                let reach = 180.0 * (age / o.encircle_days).min(1.0);
                let dl = wrap(lon - s.lon_deg).abs();
                let gb = m::exp(-dy * dy) * if dl <= reach { 1.0 } else { 0.0 };
                let gg = gb.max(g);
                if gg > 0.05 {
                    ly[top].cloud_type = "cumulonimbus".into();
                    precip = "virga";
                }
                add_cover(&mut ly[top], gg, 15.0);
                turb += 0.5 * gg;
            }
            _ => {}
        }
    }
    if let Some((k, name)) = &darkenable {
        let dark = dark.clamp(0.0, 1.0);
        if dark > 0.01 {
            let tau = ly[*k].optical_depth;
            ly[*k].optical_depth = tau * (1.0 - dark);
            let mut dl = ly[*k].clone();
            dl.condensate = name.clone();
            dl.optical_depth = tau * dark;
            ly.push(dl);
        }
    }
    // The lasting spots: a zone's are small ovals of high cloud, as a great one, too young and low to redden; a belt's
    // are barges, whose sinking air has already thinned the cloud (`crate::eddies::lifts`).
    for s in p.spots.near(lat) {
        let (v, fade) = (&s.vortex, s.fade);
        let r = storm_r_at(a, v, lat, lon);
        if r > 3.0 {
            continue;
        }
        let g = fade * m::exp(-r * r);
        if s.sense < 0.0 {
            add_cover(&mut ly[top], g, 4.0);
        }
        turb += 0.3 * g;
        if let Some(w) = storm_wind(a, v, turn, s.sense, lat, lon) {
            wind[0] += fade * w[0];
            wind[1] += fade * w[1];
        }
    }
    // Plumes from inside (WS3): fresh bright cloud on the top deck, as an outbreak's head, at their own size.
    for pl in &p.plumes {
        let lon_p = pl.lon_at(a, p.day);
        let dd = distance_km(a, lat, lon, pl.lat_deg, lon_p) / (0.5 * pl.size_km.max(1.0));
        if dd > 3.0 {
            continue;
        }
        let g = m::exp(-dd * dd) * pl.fade_at(p.day);
        if g > 0.05 {
            ly[top].cloud_type = "cumulonimbus".into();
        }
        add_cover(&mut ly[top], g, 15.0);
        turb += 0.5 * g;
    }
    for (k, layer) in ly.iter_mut().enumerate() {
        // Deep winds on a giant: a little weaker below the top layer.
        let f = (1.0 - 0.1 * (top.saturating_sub(k)) as f64).max(0.5);
        layer.wind_m_s = [wind[0] * f, wind[1] * f];
        layer.turbulence = turb.clamp(0.0, 1.0);
        layer.cloud_cover = layer.cloud_cover.clamp(0.0, 1.0);
        layer.optical_depth = layer.optical_depth.max(0.0);
    }
    Cell {
        lat_deg: lat,
        lon_deg: lon,
        layers: ly,
        precip_kind: precip.into(),
        precip_mm_day: 0.0,
        temp_offset_k: 0.0,
        lightning_km2_yr: 0.0,
        aerosols,
        wind10_m_s: 0.0,
    }
}

/// A field tile on a giant (the shape `RuleBlock::field` returns).
pub fn giant_tile(
    gs: &GiantSettings,
    c: &Conditions,
    date: Date,
    key: TileKey,
    n: u32,
) -> FieldTile {
    let p = prepare(gs, c, date);
    let cells = crate::rules::cell_dirs(key, n)
        .into_iter()
        .map(|d| {
            let (lat, lon) = crate::rules::lat_lon(d);
            giant_cell(gs, c, &p, lat, lon)
        })
        .collect();
    FieldTile { key, n, cells }
}

// ---------------------------------------------------------------- fixtures

#[derive(Clone, Debug, Deserialize)]
pub struct GiantFixture {
    /// The expected north polar regime.
    pub expect: String,
    pub conditions: Conditions,
}

pub fn fixtures() -> Vec<GiantFixture> {
    #[derive(Deserialize)]
    struct F {
        worlds: Vec<GiantFixture>,
    }
    let f: F = sse_core::json::from_text(sse_builtin::text("tests/fixtures/weather/giants.json"))
        .expect("giant fixtures");
    f.worlds
}

pub fn fixture(label: &str) -> Conditions {
    fixtures()
        .into_iter()
        .find(|f| f.conditions.label == label)
        .unwrap_or_else(|| panic!("no giant fixture {label}"))
        .conditions
}

#[cfg(test)]
#[path = "giants_tests.rs"]
mod tests;
