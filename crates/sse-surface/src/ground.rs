//! GU3: ground character, what the ground is *like* below the fact floor
//! (ground design 3.1).
//!
//! A few statistics per tile sample, each a closed sum from layers the
//! kernel already holds: the tile's own material, age, slope, wetness,
//! flow, dust and snow, and the world's gravity, air, climate and impact
//! history. Nothing is simulated and nothing iterates; every rule is
//! switched on by the state of the place, never by the kind of world.
//! The constants live in pack data (`packs/base-surface/ground.json`),
//! cited, with their stand-ins in the fudge register.
//!
//! These are facts (on the card, read by a landing verdict); the particular
//! pebble is drawn by the GPU from them, keyed to place. They ride their own
//! read, so no tile hash moves.
//!
//! - **Roughness** at the floor: a self-affine law, RMS height σ(L) =
//!   σ₁ L^H at baseline L metres (Shepard et al. 2001), from the material's
//!   fresh σ₁ and H, faded by the same creep that fades craters
//!   (`creep.rs`): e^(−K t / (c L²)), down to a residual the ground keeps
//!   from what still roughens it. Dust and snow smooth it; steep ground is
//!   rougher.
//! - **Loose layer**: impact gardening on airless ground, a power of the
//!   surface age (lunar regolith, McKay et al. 1991); with air, a soil that
//!   saturates with age and wetness, plus the dust mantle and lying snow;
//!   none held above the angle of repose.
//! - **Rocks**: the share of ground under rocks starts at the material's
//!   fresh share, breaks down with age (faster with air and water), is
//!   buried by the loose layer, and gains talus on steep ground. The
//!   largest block follows Golombek and Rapp's (1997) law,
//!   F(D) = k e^(−q D), q = 1.79 + 0.152 / k: the size at which the share of
//!   ground under bigger rocks falls to `rocks.top_share`.
//! - **Small craters**: the impact history's own count at 10 m
//!   (`CraterField::small_craters`): air cut, saturation and creep wear
//!   included.
//! - **Bedforms**: where loose grains lie and the near-ground wind (W10)
//!   moves them (`saltation::at`): ripples about `ripple_grains` grains
//!   apart; dunes in deep sand at `dune_drag_lengths` drag lengths
//!   (ρ_grain / ρ_air) d (Claudin and Andreotti 2006); sastrugi in snow.
//!   Crests run across the prevailing wind.
//! - **Cracks**: frost polygons where ground ice meets a yearly swing
//!   (spacing a few annual skin depths, Mellon 1997); cooling joints in
//!   young lava; mud cracks where wet ground dries; joints in bare hard rock.
//! - **Grain**: what laid the top down: dust, wind-sorted sand, river
//!   gravel, else the material's own.
//! - **Swing**: the ground's daily skin swing, W10's daytime balance
//!   (`wind::daytime_for`), the same balance with no air on an airless world.
//! - **Rills**: channels finer than the river layer, a drainage density
//!   from rain, slope and how erodible the top is; relict where the flow
//!   layer ran but nothing falls now.

use crate::atlas::{direction, Atlas, Tile, COVERS, MATERIALS};
use crate::survey::Survey;
use crate::SurfaceSettings;
use serde::{Deserialize, Serialize};
use sse_climate::Climate;
use sse_core::math as m;
use std::collections::BTreeMap;

pub const GROUND_VERSION: &str = "surface-ground-v1";

/// Per material (by [`MATERIALS`] name).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct GroundMaterial {
    /// Fresh RMS height at a 1 m baseline, m.
    pub rough_1m: f64,
    /// Fresh Hurst exponent (how fast bumps shrink with size).
    pub hurst: f64,
    /// Share of fresh ground under rocks.
    pub rock_share: f64,
    /// Median grain where nothing sorted it, m.
    pub grain_m: f64,
    /// Joint or cooling-crack spacing, m (none: no joints).
    #[serde(default)]
    pub crack_m: Option<f64>,
    /// Whether the material is hard rock (joints, no loose layer of its own).
    #[serde(default)]
    pub hard: bool,
    /// Loose material of its own (sediment, regolith), m.
    #[serde(default)]
    pub loose_m: f64,
    /// How easily running liquid cuts it, 0 to 1.
    pub erodibility: f64,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Roughness {
    /// Creep fading: e^(−K t / (fade_coeff L²)) (the crater fading's coefficient).
    pub fade_coeff: f64,
    /// Share of fresh roughness worn ground keeps.
    pub residual: f64,
    /// Slope at which roughness doubles, degrees.
    pub slope_ref_deg: f64,
    /// Share of roughness a full dust mantle hides, and how much it lifts H.
    pub dust_smooth: f64,
    pub dust_hurst: f64,
    /// Share of roughness full snow hides.
    pub snow_smooth: f64,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Loose {
    /// Airless gardening: depth = garden_m × (age in Gyr)^garden_power.
    pub garden_m: f64,
    pub garden_power: f64,
    /// Soil with air: soil_m × wetness × (1 − e^(−age / soil_myr)).
    pub soil_m: f64,
    pub soil_myr: f64,
    /// A full dust mantle, and full snow, m deep.
    pub dust_m: f64,
    pub snow_m: f64,
    /// Steepest slope loose material rests on, degrees.
    pub repose_deg: f64,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Rocks {
    /// e-folding of rock breakdown on airless ground, Myr.
    pub break_myr: f64,
    /// The same with air, Myr, shortened by wetness (× 1 / (1 + wet_speedup × wetness)).
    pub air_break_myr: f64,
    pub wet_speedup: f64,
    /// Share of rocks left on old ground (later impacts keep bringing some up).
    pub floor_share: f64,
    /// Loose depth that hides half the rocks, m.
    pub bury_m: f64,
    /// Slope where talus starts, and its share at the angle of repose.
    pub talus_from_deg: f64,
    pub talus_share: f64,
    /// Most of the ground rocks can cover.
    pub max_share: f64,
    /// The largest block: where the share under bigger rocks falls to this.
    pub top_share: f64,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Bedforms {
    /// Ripple spacing, grain diameters.
    pub ripple_grains: f64,
    /// Dune spacing, drag lengths (ρ_grain / ρ_air) d.
    pub dune_drag_lengths: f64,
    /// Least share of the time sand moves for bedforms to form.
    pub min_transport: f64,
    /// Least loose depth for ripples, and for dunes, m.
    pub min_loose_m: f64,
    pub dune_loose_m: f64,
    /// Sastrugi: least snow share, least mean 10 m wind (m/s), spacing (m).
    pub sastrugi_snow: f64,
    pub sastrugi_wind_m_s: f64,
    pub sastrugi_m: f64,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Cracks {
    /// Frost polygons: spacing in annual skin depths, and the least
    /// warmest-to-coldest season swing that cracks ground ice, K.
    pub polygon_skin_depths: f64,
    pub polygon_min_swing_k: f64,
    /// Cooling joints show on lava younger than this, Myr.
    pub cooling_myr: f64,
    /// Mud cracks: spacing (m), and the wetness range where ground dries and cracks.
    pub mud_m: f64,
    pub mud_wet: [f64; 2],
    /// Joints show where hard rock lies under less loose material than this, m.
    pub joint_loose_m: f64,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Grains {
    /// Settled airborne dust, m.
    pub dust_m: f64,
    /// River gravel at the reference slope, m, and that slope, degrees.
    pub gravel_m: f64,
    pub gravel_slope_deg: f64,
    /// Lying snow, m.
    pub snow_m: f64,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Rills {
    /// Drainage density at 1 m a year of rain on fully erodible ground at the reference slope, per km.
    pub per_km: f64,
    pub precip_power: f64,
    pub slope_ref_deg: f64,
    /// Share left as dry channels where the flow layer ran but nothing falls now.
    pub relict_share: f64,
}

/// GU3c running rivers (ground design 4.2): the lookups that turn the
/// wear's routed drainage into channels. See `crate::atlas::rivers`.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct RiverSettings {
    #[serde(default)]
    pub about: String,
    /// WORKAROUND (docs/fudges.md, `GU3c-bankfull`): the channel-forming
    /// (bankfull) discharge as a multiple of the mean the wear gives.
    pub bankfull_over_mean: f64,
    /// Parker et al. 2007: B g^0.2 / Q^0.4 = width_coeff Q̂^width_shape,
    /// H g^0.2 / Q^0.4 = depth_coeff Q̂^depth_shape, Q̂ = Q / (√(g D) D²).
    pub width_coeff: f64,
    pub width_shape: f64,
    pub depth_coeff: f64,
    pub depth_shape: f64,
    /// Leopold and Maddock 1953 at a station: below bankfull the water's
    /// width and depth fall as these powers of Q / Q_bankfull.
    pub station_width_power: f64,
    pub station_depth_power: f64,
    /// Leopold and Wolman 1957: braided above S = braid_coeff Q_bf^braid_power.
    pub braid_coeff: f64,
    pub braid_power: f64,
    /// WORKAROUND (`GU3c-style`): below this share of the braid slope a
    /// channel meanders; between, it runs straight.
    pub meander_share: f64,
    /// Steep (step-pool, bouldery) above this slope.
    pub steep_slope: f64,
    /// The Shields stress at which the bed's grains start to move.
    pub shields_threshold: f64,
    /// Bed grain density by ground ("rock", "ice"), kg/m³.
    pub grain_density_kg_m3: BTreeMap<String, f64>,
    /// Narrower bankfull channels are left to the rills (ground
    /// character), m.
    pub least_width_m: f64,
    /// WORKAROUND (`GU3c-snap`): how far either side of the straight line
    /// between two drainage cells a channel looks for the lowest floor
    /// ground, m.
    pub snap_m: f64,
    /// Vertex spacing along a channel, in floor spacings.
    pub step_floors: f64,
    /// Most rivers one site read returns.
    pub most_rivers: usize,
}

/// The ground character settings (pack data).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct GroundSettings {
    pub format: String,
    /// Below this surface pressure the ground is airless, bar.
    pub air_min_bar: f64,
    /// Craters are counted from this size, m.
    pub crater_d_m: f64,
    /// The daily skin swing never passes this share of the mean temperature
    /// (the linear balance overshoots on cold ground and in the thinnest air).
    pub swing_max_share: f64,
    pub materials: BTreeMap<String, GroundMaterial>,
    pub roughness: Roughness,
    pub loose: Loose,
    pub rocks: Rocks,
    pub bedforms: Bedforms,
    pub cracks: Cracks,
    pub grains: Grains,
    pub rills: Rills,
    /// Materials a surface liquid dissolves, by liquid name (the "soluble"
    /// lookup on broad geology, design 4.0 and 4.1).
    pub soluble: BTreeMap<String, Vec<String>>,
    pub rivers: RiverSettings,
    /// Rock layers as a fact (research item 3): bedding per material.
    #[serde(default)]
    pub layers: LayerSettings,
    #[serde(default)]
    pub references: Vec<String>,
}

/// How one material is bedded (a stand-in until rock columns, S9, say which
/// rock lies where; fudge GU3e-layers).
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Layering {
    /// Typical bed thickness at standard gravity (the sheet's g0), m.
    pub bed_m: f64,
    /// Thickness grows as (g0 / g)^power: 1 for lava, whose flows stop
    /// where the yield strength holds them (Hulme 1974, h = τ_y / ρ g sin θ).
    #[serde(default)]
    pub gravity_power: f64,
    /// How much softer the soft beds are than the hard ones, 0 to 1.
    pub contrast: f64,
    /// Share of the column in hard beds.
    pub hard_share: f64,
    /// Share of beds the world's surface liquid dissolves, where the
    /// material is soluble in it (the `soluble` lookup).
    #[serde(default)]
    pub soluble_share: f64,
    /// Dip of young beds, and of old ones on a world whose plates moved, degrees.
    pub dip_young_deg: f64,
    pub dip_old_deg: f64,
}

#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct LayerSettings {
    /// e-folding age of the tilt from young to old dip, Myr.
    #[serde(default)]
    pub dip_myr: f64,
    /// Lattice points per unit of direction for the dip-direction field
    /// (about the world's radius over this, between points).
    #[serde(default)]
    pub dir_lattice: f64,
    /// By material name; a material not listed is unbedded.
    #[serde(default)]
    pub materials: BTreeMap<String, Layering>,
}

/// How fast the share of ground under rocks falls with their width, 1/m, for
/// a share `k` in all: F(D) = k e^(-q D) (Golombek and Rapp 1997).
pub(crate) fn rock_fall(k: f64) -> f64 {
    1.79 + 0.152 / k
}

impl GroundSettings {
    pub fn from_json(text: &str) -> Result<Self, String> {
        let s: GroundSettings = sse_core::json::from_text(text).map_err(|e| e.to_string())?;
        if s.format != "sse.ground/1" {
            return Err(format!("ground settings: format {:?}", s.format));
        }
        for name in MATERIALS {
            if name != "cloud" && !s.materials.contains_key(name) {
                return Err(format!("ground settings: no row for material {name}"));
            }
        }
        Ok(s)
    }
}

/// SD3: the ground character settings through the settings door (key
/// `ground`, floor the built-in file `base-surface/ground.json`).
impl sse_physics::Settings for GroundSettings {
    const KEY: &'static str = "ground";
    fn from_stack(stack: &[sse_pack::PackManifest]) -> Result<Self, String> {
        let v = stack
            .iter()
            .rev()
            .find_map(|p| p.provides.other.get("ground"))
            .ok_or("no pack provides ground settings")?;
        let text = serde_json::to_string(v).map_err(|e| format!("ground settings: {e}"))?;
        GroundSettings::from_json(&text)
    }
}

/// The ground settings in force (the settings door): the stack's `ground`
/// block where a pack provides one, else the built-in file. Parsed once per
/// physics.
pub fn settings() -> std::sync::Arc<GroundSettings> {
    sse_physics::read::<GroundSettings>()
}

pub const BEDFORMS: [&str; 4] = ["none", "ripples", "dunes", "sastrugi"];
pub const CRACKS: [&str; 5] = ["none", "frost-polygons", "cooling", "mud-cracks", "joints"];

/// One sample's ground character. NaN, or a kind of 0, is "none worked out":
/// draw nothing.
#[derive(Clone, Copy, PartialEq, Debug, Default)]
pub struct Character {
    pub roughness_m: f64,
    pub hurst: f64,
    pub loose_m: f64,
    pub rock_share: f64,
    pub rock_max_m: f64,
    pub crater_density: f64,
    pub crater_slope: f64,
    /// Index into [`BEDFORMS`].
    pub bedform: u8,
    pub bedform_wavelength_m: f64,
    /// Heading the wind drives the bedforms toward, radians from east,
    /// counter-clockwise; the crests run across it.
    pub bedform_dir_rad: f64,
    /// |mean wind| / (|mean wind| + gust spread), 0 to 1 (steady winds make
    /// crescent and transverse dunes, shifting ones star dunes).
    pub bedform_steadiness: f64,
    /// Index into [`CRACKS`].
    pub crack: u8,
    pub crack_m: f64,
    pub grain_m: f64,
    pub swing_k: f64,
    pub rill_per_km: f64,
    /// The top dissolves in the world's surface liquid.
    pub soluble: bool,
    /// Share of the time the wind moves sand here.
    pub transport: f64,
    /// Rock layers: typical bed thickness, m (NaN: unbedded).
    pub layer_m: f64,
    /// How much softer soft beds are than hard ones, 0 to 1.
    pub layer_contrast: f64,
    /// Share of the column in hard beds.
    pub hard_share: f64,
    /// Share of beds the surface liquid dissolves.
    pub bed_soluble: f64,
    /// Dip of the beds, degrees, and the heading they dip toward, radians
    /// from east, counter-clockwise (NaN until a place is known).
    pub dip_deg: f64,
    pub dip_dir_rad: f64,
}

impl Character {
    fn none() -> Self {
        Character {
            roughness_m: f64::NAN,
            hurst: f64::NAN,
            loose_m: f64::NAN,
            rock_share: f64::NAN,
            rock_max_m: f64::NAN,
            crater_density: f64::NAN,
            crater_slope: f64::NAN,
            bedform: 0,
            bedform_wavelength_m: f64::NAN,
            bedform_dir_rad: f64::NAN,
            bedform_steadiness: f64::NAN,
            crack: 0,
            crack_m: f64::NAN,
            grain_m: f64::NAN,
            swing_k: f64::NAN,
            rill_per_km: f64::NAN,
            soluble: false,
            transport: 0.0,
            layer_m: f64::NAN,
            layer_contrast: f64::NAN,
            hard_share: f64::NAN,
            bed_soluble: f64::NAN,
            dip_deg: f64::NAN,
            dip_dir_rad: f64::NAN,
        }
    }
}

/// What one sample of a tile holds, as numbers.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Sample {
    pub material: u8,
    pub cover: u8,
    pub height_m: f64,
    pub slope_deg: f64,
    pub age_myr: f64,
    /// 0 to 1; None where the tile has no wetness layer.
    pub wetness: Option<f64>,
    pub flow: u8,
    /// 0 to 1; None where the tile carries no dust layer.
    pub dust: Option<f64>,
    pub snow: f64,
}

impl Sample {
    /// Sample `k` of a tile.
    pub fn of(t: &Tile, k: usize) -> Sample {
        let byte = |v: &[u8]| v.get(k).map(|x| *x as f64 / 255.0);
        Sample {
            material: t.material[k],
            cover: t.cover[k],
            height_m: t.elevation_dm[k] as f64 / 10.0,
            slope_deg: t.slope_ddeg[k] as f64 / 10.0,
            age_myr: t.surface_age_myr[k] as f64,
            wetness: byte(&t.wetness),
            flow: t.flow.get(k).copied().unwrap_or(0),
            dust: byte(&t.dust),
            snow: byte(&t.snow).unwrap_or(0.0),
        }
    }
}

/// What the climate says at one latitude, worked out once per tile.
#[derive(Clone, Debug)]
pub struct Band {
    pub lat_deg: f64,
    pub t_k: f64,
    /// Warmest minus coldest season, K.
    pub year_swing_k: f64,
    pub precip_m_yr: f64,
    pub wind_u_m_s: f64,
    pub gust_m_s: f64,
    pub speed_m_s: f64,
    pub grain_m: f64,
    /// Drag length (ρ_grain / ρ_air) d, m (NaN without air).
    pub drag_m: f64,
    pub transport: f64,
    pub swing_k: f64,
}

/// A world's ground, ready for samples to be read against it.
pub struct GroundWorld<'a> {
    pub atlas: &'a Atlas,
    /// The key the store keeps the atlas under (stage `surface.atlas`), so
    /// the floor tiles a reader cuts are the store's (stage `surface.tile`);
    /// none outside a kernel call, where tiles are cut fresh.
    pub from: Option<sse_kept::Key>,
    pub gs: &'a GroundSettings,
    pub surf: &'a SurfaceSettings,
    pub gravity: f64,
    pub pressure_bar: f64,
    pub airless: bool,
    pub liquid: Option<String>,
    /// Largest relief this world's rock holds up at its gravity, m.
    pub max_relief_m: f64,
    pub floor_m: f64,
    pub floor_level: u8,
    climate: Option<&'a Climate>,
    /// W10's daytime swing per climate band (air worlds).
    daytime: Vec<f64>,
    /// The laws the small landforms ask in every cell.
    pub(crate) laws: crate::laws::LandLaws,
}

impl<'a> GroundWorld<'a> {
    /// The ground of a surveyed world; None where it has no ground.
    pub fn of(sv: &'a Survey, gs: &'a GroundSettings) -> Option<Self> {
        Self::new(&sv.atlas, &sv.settings, sv.envelope.gravity_m_s2, gs)
    }

    /// The ground of a world's kept atlas (stage `surface.atlas`): its floor
    /// tiles are read from the store under the atlas's key.
    pub fn of_kept(
        sv: &'a sse_kept::Keyed<Result<Survey, String>>,
        gs: &'a GroundSettings,
    ) -> Option<Self> {
        let s = sv.as_ref().ok()?;
        let mut w = Self::of(s, gs)?;
        w.from = sv.key();
        Some(w)
    }

    /// The ground of an atlas surveyed under `surf`; None where it has no ground.
    pub fn new(
        atlas: &'a Atlas,
        surf: &'a SurfaceSettings,
        gravity: f64,
        gs: &'a GroundSettings,
    ) -> Option<Self> {
        let layers = atlas.layers()?;
        if !layers.solid {
            return None;
        }
        let floor_level = atlas.level_for(surf.atlas.fact_floor_m);
        let floor_m = atlas.spacing_m(floor_level);
        let pressure_bar = layers.climate.pressure_bar.max(0.0);
        let climate = Some(&layers.climate.world.climate);
        let daytime = climate
            .map(|cl| {
                sse_climate::wind::daytime_for(&surf.climate, cl, &cl.t_k, &cl.annual.absorbed_w_m2)
                    .iter()
                    .map(|d| d.swing_k)
                    .collect()
            })
            .unwrap_or_default();
        Some(GroundWorld {
            atlas,
            from: None,
            gs,
            gravity,
            pressure_bar,
            airless: pressure_bar < gs.air_min_bar,
            liquid: layers.climate.liquid.clone(),
            max_relief_m: layers.max_relief_m,
            floor_m,
            floor_level,
            climate,
            daytime,
            surf,
            laws: crate::laws::LandLaws::take(),
        })
    }

    /// The climate at a latitude.
    /// The largest a band field can be anywhere on this world, where the
    /// climate bounds it (precipitation: the wettest band's); `None` for a
    /// field nothing here bounds. Read by the stamps' early test (audit
    /// `slow-work-2026-12-06` item 11).
    pub fn field_most(&self, field: &str) -> Option<f64> {
        match field {
            "precip_m_yr" => Some(self.climate.map(|c| c.precip_peak()).unwrap_or(0.0)),
            "abs_lat_deg" => Some(90.0),
            _ => None,
        }
    }

    pub fn band(&self, lat_deg: f64) -> Band {
        let mut b = Band {
            lat_deg,
            t_k: f64::NAN,
            year_swing_k: 0.0,
            precip_m_yr: 0.0,
            wind_u_m_s: 0.0,
            gust_m_s: 0.0,
            speed_m_s: 0.0,
            grain_m: f64::NAN,
            drag_m: f64::NAN,
            transport: 0.0,
            swing_k: f64::NAN,
        };
        let Some(cl) = self.climate else { return b };
        let cs = &self.surf.climate;
        b.t_k = cl.t_at(lat_deg);
        b.year_swing_k = (cl.lerp(&cl.t_max_k, lat_deg) - cl.lerp(&cl.t_min_k, lat_deg)).max(0.0);
        b.precip_m_yr = cl.precip_at(lat_deg).max(0.0);
        let grain = sse_climate::saltation::grain_for(&cs.saltation, b.t_k);
        b.grain_m = grain.diameter_m;
        if !self.airless {
            let (u, s) = cl.land_wind10_at(lat_deg);
            b.wind_u_m_s = u;
            b.gust_m_s = s;
            b.speed_m_s = cl.land_speed10_at(lat_deg);
            let salt = sse_climate::saltation::at(&cs.saltation, cl, lat_deg, grain);
            b.transport = salt.transport_share;
            if salt.air_kg_m3 > 0.0 {
                b.drag_m = grain.density_kg_m3 / salt.air_kg_m3 * grain.diameter_m;
            }
            if self.daytime.len() == cl.lat_deg.len() {
                b.swing_k = cl.lerp(&self.daytime, lat_deg);
            }
        } else {
            b.swing_k = airless_swing(cs, cl, lat_deg);
        }
        b.swing_k = b.swing_k.min(self.gs.swing_max_share * b.t_k);
        b
    }

    /// The ground character of one sample at direction `d`: [`Self::character`], and on a real world never
    /// smoother at the floor than the measured ground's own fill there (L7): a Himalayan face drawn finer than the
    /// kernel's floor stays as rough as the fill rule makes its heights, not a material's bumps.
    pub fn character_at(&self, s: &Sample, b: &Band, d: [f64; 3]) -> Character {
        let mut c = self.character(s, b);
        if c.roughness_m.is_finite() {
            if let Some((rms, hurst)) = self.atlas.fill_rms_at(d, self.floor_m.max(1.0)) {
                if rms > c.roughness_m {
                    c.roughness_m = rms;
                    c.hurst = hurst.clamp(0.3, 0.95);
                }
            }
        }
        c
    }

    /// The ground character of one sample.
    pub fn character(&self, s: &Sample, b: &Band) -> Character {
        let gs = self.gs;
        let mat_name = MATERIALS.get(s.material as usize).copied().unwrap_or("");
        let cover = COVERS.get(s.cover as usize).copied().unwrap_or("none");
        // Under a liquid there is no ground to stand on; under an ice sheet
        // the ground is the ice.
        if matches!(cover, "water" | "magma" | "hydrocarbon") {
            return Character::none();
        }
        let mat_name = if cover == "ice" { "ice" } else { mat_name };
        let Some(mat) = gs.materials.get(mat_name) else {
            return Character::none();
        };
        let mut c = Character::none();
        let wet = if self.liquid.is_some() {
            s.wetness.unwrap_or(0.0)
        } else {
            0.0
        };
        // An airless world lays no dust mantle; with air a missing layer
        // reads as fully mantled (the tile's own rule).
        let dust = if self.airless {
            0.0
        } else {
            s.dust.unwrap_or(1.0)
        };
        let snow = s.snow.clamp(0.0, 1.0);
        let age = s.age_myr.max(0.0);
        let slope = s.slope_deg.max(0.0);

        // Roughness: self-affine, faded by creep down to a residual.
        let r = &gs.roughness;
        let k = crate::creep::diffusivity(&self.surf.creep, wet, self.pressure_bar * 1.0e5);
        let l = self.floor_m.max(1.0);
        let fade = m::exp(-k * age * crate::creep::MYR_S / (r.fade_coeff * l * l));
        let keep = r.residual + (1.0 - r.residual) * fade;
        let h = (mat.hurst + r.dust_hurst * dust).clamp(0.3, 0.95);
        c.hurst = h;
        c.roughness_m = mat.rough_1m
            * m::pow(l, h)
            * keep
            * (1.0 - r.dust_smooth * dust)
            * (1.0 - r.snow_smooth * snow)
            * (1.0 + slope / r.slope_ref_deg.max(1e-6));

        // Loose layer.
        let lo = &gs.loose;
        let mut loose = mat.loose_m;
        if self.airless {
            loose += lo.garden_m * m::pow(age / 1000.0, lo.garden_power);
        } else {
            loose += lo.soil_m * wet * (1.0 - m::exp(-age / lo.soil_myr.max(1e-9)));
            loose += lo.dust_m * dust;
        }
        loose += lo.snow_m * snow;
        if mat.hard && !self.airless {
            // Bare hard rock keeps only what weathering and the air laid on it.
            loose = loose.min(lo.soil_m * wet + lo.dust_m * dust + lo.snow_m * snow);
        }
        loose *= ((lo.repose_deg - slope) / lo.repose_deg.max(1e-6)).clamp(0.0, 1.0);
        c.loose_m = loose;

        // Rocks: broken down with age, buried, plus talus.
        let rk = &gs.rocks;
        let tau = if self.airless {
            rk.break_myr
        } else {
            rk.air_break_myr / (1.0 + rk.wet_speedup * wet)
        };
        // The fresh rocks break down and are buried; later impacts and
        // weathering keep bringing a few to the top (the floor share).
        let mut share = mat.rock_share
            * m::exp(-age / tau.max(1e-9))
            * m::exp(-loose * std::f64::consts::LN_2 / rk.bury_m.max(1e-9))
            + rk.floor_share;
        if slope > rk.talus_from_deg {
            let span = (lo.repose_deg - rk.talus_from_deg).max(1e-6);
            share += rk.talus_share * ((slope - rk.talus_from_deg) / span).min(1.0);
        }
        let share = share.clamp(0.0, rk.max_share);
        c.rock_share = share;
        c.rock_max_m = if share > rk.top_share {
            let q = rock_fall(share);
            m::ln(share / rk.top_share) / q
        } else {
            0.0
        };

        // Small craters from the impact history.
        if let Some(cf) = self.atlas.crater_field() {
            let (n, slope_law) = cf.small_craters(gs.crater_d_m / 1000.0, age, wet);
            c.crater_density = n;
            c.crater_slope = slope_law;
        }

        // Bedforms.
        let bf = &gs.bedforms;
        c.transport = b.transport;
        let sandy = loose >= bf.min_loose_m && !mat.hard;
        if !self.airless && b.transport >= bf.min_transport {
            let dir = if b.wind_u_m_s >= 0.0 { 0.0 } else { m::PI };
            let steady = b.wind_u_m_s.abs() / (b.wind_u_m_s.abs() + b.gust_m_s).max(1e-9);
            let mut kind = 0u8;
            if snow >= bf.sastrugi_snow && b.speed_m_s >= bf.sastrugi_wind_m_s {
                kind = 3;
                c.bedform_wavelength_m = bf.sastrugi_m;
            } else if sandy && loose >= bf.dune_loose_m && b.drag_m.is_finite() {
                kind = 2;
                c.bedform_wavelength_m = bf.dune_drag_lengths * b.drag_m;
            } else if sandy && b.grain_m.is_finite() {
                kind = 1;
                c.bedform_wavelength_m = bf.ripple_grains * b.grain_m;
            }
            if kind > 0 {
                c.bedform = kind;
                c.bedform_dir_rad = dir;
                c.bedform_steadiness = steady;
            }
        }

        // Cracks.
        let cr = &gs.cracks;
        let ice_ground = mat_name == "ice" || snow >= 0.5;
        if ice_ground && b.year_swing_k >= cr.polygon_min_swing_k {
            c.crack = 1;
            c.crack_m = cr.polygon_skin_depths * self.annual_skin_m();
        } else if mat_name == "lava" && age < cr.cooling_myr {
            c.crack = 2;
            c.crack_m = mat.crack_m.unwrap_or(f64::NAN);
        } else if !mat.hard
            && mat.loose_m > 0.0
            && self.liquid.is_some()
            && (cr.mud_wet[0]..=cr.mud_wet[1]).contains(&wet)
        {
            c.crack = 3;
            c.crack_m = cr.mud_m;
        } else if mat.hard && loose < cr.joint_loose_m {
            if let Some(j) = mat.crack_m {
                c.crack = 4;
                c.crack_m = j;
            }
        }

        // Grain: what laid the top down.
        let g = &gs.grains;
        c.grain_m = if snow >= 0.5 {
            g.snow_m
        } else if !self.airless && dust >= 0.5 {
            g.dust_m
        } else if !self.airless && s.flow > 0 && self.liquid.is_some() {
            g.gravel_m * (slope / g.gravel_slope_deg.max(1e-6)).clamp(0.1, 10.0)
        } else if c.bedform == 1 || c.bedform == 2 {
            b.grain_m
        } else {
            mat.grain_m
        };

        c.swing_k = b.swing_k;

        // Rills below the river layer.
        let rl = &gs.rills;
        let slope_term = m::sqrt((slope / rl.slope_ref_deg.max(1e-6)).min(9.0));
        if self.liquid.is_some() && b.precip_m_yr > 0.0 {
            c.rill_per_km =
                rl.per_km * m::pow(b.precip_m_yr, rl.precip_power) * mat.erodibility * slope_term;
        } else if s.flow > 0 && !self.airless {
            c.rill_per_km = rl.per_km * rl.relict_share * mat.erodibility * slope_term;
        }

        c.soluble = self
            .liquid
            .as_ref()
            .and_then(|l| gs.soluble.get(l))
            .is_some_and(|ms| ms.iter().any(|x| x == mat_name));

        // Rock layers (fudge GU3e-layers): the material's bedding, thicker
        // at low gravity where it is set by a yield strength (lava), tilting
        // with age where the plates moved.
        let ls = &gs.layers;
        if let Some(l) = ls.materials.get(mat_name).filter(|l| l.bed_m > 0.0) {
            let g0 = sse_physics::constant_or_shipped("g0").expect("the data sheet's g0");
            let g = if self.gravity > 0.0 { self.gravity } else { g0 };
            c.layer_m = l.bed_m * m::pow(g0 / g, l.gravity_power);
            c.layer_contrast = l.contrast.clamp(0.0, 1.0);
            c.hard_share = l.hard_share.clamp(0.0, 1.0);
            c.bed_soluble = if c.soluble {
                l.soluble_share.clamp(0.0, 1.0)
            } else {
                0.0
            };
            let tilt = if self.atlas.plates_moved() {
                1.0 - m::exp(-age / ls.dip_myr.max(1e-9))
            } else {
                0.0
            };
            c.dip_deg = l.dip_young_deg + (l.dip_old_deg - l.dip_young_deg) * tilt;
        }
        c
    }

    /// Depth the yearly temperature wave reaches, m: √(κ P / π), with κ from
    /// the climate's seasonal ground inertia and the regolith's heat capacity
    /// (κ = I² / (ρc)²).
    fn annual_skin_m(&self) -> f64 {
        let cs = &self.surf.climate;
        let rc = cs.wind10.regolith.heat_j_m3_k.max(1e-9);
        let inertia = self
            .climate
            .map(|cl| sse_climate::ebm::seasonal_inertia(cs, &cl.conditions))
            .unwrap_or(cs.heat_capacity.ground_inertia_si);
        let kappa = inertia * inertia / (rc * rc);
        let year_s = self
            .climate
            .map(|cl| cl.conditions.year_days * sse_core::sheet::DAY)
            .unwrap_or(0.0);
        m::sqrt(kappa * year_s.max(0.0) / m::PI)
    }

    /// Every sample of a tile.
    pub fn tile(&self, t: &Tile) -> GroundTile {
        let n = (t.samples * t.samples) as usize;
        let (lat, _) = tile_centre(t);
        let band = self.band(lat);
        let mut out = GroundTile::new(t, n, self.gs.crater_d_m);
        let measured = self.atlas.measured().is_some();
        let seed = self.atlas.place_seed();
        let lattice = self.gs.layers.dir_lattice;
        for k in 0..n {
            let s = Sample::of(t, k);
            let mut c = if measured {
                self.character_at(&s, &band, sample_dir(t, k))
            } else {
                self.character(&s, &band)
            };
            if c.layer_m.is_finite() {
                c.dip_dir_rad = dip_dir_at(seed, sample_dir(t, k), lattice);
            }
            out.push(&c);
        }
        out.hash = sse_core::ContentHash::of(&out.digest_text())
            .expect("hash")
            .hex();
        out
    }
}

/// The Stefan-Boltzmann constant of the sheet in force (the shipped sheet's
/// outside a call).
fn stefan_boltzmann() -> f64 {
    sse_physics::constant_or_shipped("sigma_SB").expect("the data sheet's sigma_SB")
}

/// The ground's daily swing with no air: W10's balance with the air's term
/// taken out (the day's heating against the ground's inertia and its own
/// thermal radiation), ΔT = (π/2) F / √((I√(ω/2) + 4σT³)² + (I√(ω/2))²).
fn airless_swing(cs: &sse_climate::ClimateSettings, cl: &Climate, lat_deg: f64) -> f64 {
    let c = &cl.conditions;
    let t = cl.t_at(lat_deg).max(1.0);
    let day_s = if c.star_locked {
        f64::INFINITY
    } else {
        c.solar_day_hours() * 3600.0
    };
    let omega = if day_s.is_finite() && day_s > 0.0 {
        2.0 * m::PI / day_s
    } else {
        0.0
    };
    let iw = sse_climate::wind::diurnal_inertia(cs, c, t) * m::sqrt(omega) / m::sqrt(2.0);
    let sigma = stefan_boltzmann();
    let r = 4.0 * sigma * t * t * t;
    let sun = sse_climate::ebm::surface_sun_fraction(cs, c);
    let absorbed = sun * cl.lerp(&cl.annual.absorbed_w_m2, lat_deg).max(0.0);
    let z = m::sqrt((iw + r) * (iw + r) + iw * iw);
    if z <= 0.0 {
        return f64::NAN;
    }
    // The linear balance overshoots on cold ground; noon can be no hotter
    // than the ground in balance with the noon sun (about π times the day's
    // mean), where that is above the mean at all.
    let t_noon = m::pow(m::PI * absorbed / sigma, 0.25);
    let noon_cap = if t_noon > t {
        t_noon - t
    } else {
        f64::INFINITY
    };
    (m::PI / 2.0 * absorbed / z).min(noon_cap)
}

/// A tile's centre as latitude and longitude, degrees.
/// Direction of sample `k` (row by row, no border) of a tile, as the atlas
/// lays it.
pub fn sample_dir(t: &Tile, k: usize) -> [f64; 3] {
    let s = t.samples as u64;
    let total = (s * (1u64 << t.key.level)) as f64;
    let (i, j) = (k as u64 % s, k as u64 / s);
    direction(
        t.key.face,
        -1.0 + 2.0 * ((t.key.x as u64 * s + i) as f64 + 0.5) / total,
        -1.0 + 2.0 * ((t.key.y as u64 * s + j) as f64 + 0.5) / total,
    )
}

pub fn tile_centre(t: &Tile) -> (f64, f64) {
    let n = (1u64 << t.key.level) as f64;
    let d = direction(
        t.key.face,
        -1.0 + 2.0 * (t.key.x as f64 + 0.5) / n,
        -1.0 + 2.0 * (t.key.y as f64 + 0.5) / n,
    );
    (
        m::asin(d[2].clamp(-1.0, 1.0)).to_degrees(),
        m::atan2(d[1], d[0]).to_degrees(),
    )
}

/// Missing value in a 16-bit channel, and in an 8-bit one.
pub const NONE16: u16 = u16::MAX;
pub const NONE8: u8 = u8::MAX;

/// A tile's ground character, one value per sample in each channel, in
/// whole numbers (packed like the tiles, KR5). Units are in the names;
/// [`NONE16`] and [`NONE8`] are "none worked out".
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct GroundTile {
    pub version: String,
    pub key: crate::atlas::TileKey,
    pub samples: u32,
    pub spacing_m: f64,
    pub roughness_mm: Vec<u16>,
    pub hurst_pct: Vec<u8>,
    pub loose_cm: Vec<u16>,
    /// Thousandths of the ground.
    pub rock_share_pm: Vec<u16>,
    pub rock_max_cm: Vec<u16>,
    /// Craters at least `crater_d_m` across per km².
    pub crater_density: Vec<u16>,
    /// Tenths.
    pub crater_slope_d: Vec<u8>,
    /// Index into [`BEDFORMS`].
    pub bedform: Vec<u8>,
    pub bedform_cm: Vec<u16>,
    /// 0 to 255 for 0 to 2π.
    pub bedform_dir: Vec<u8>,
    /// 0 to 254 for 0 to 1.
    pub bedform_steady: Vec<u8>,
    /// Index into [`CRACKS`].
    pub crack: Vec<u8>,
    pub crack_cm: Vec<u16>,
    pub grain_um: Vec<u16>,
    /// Tenths of a kelvin.
    pub swing_dk: Vec<u16>,
    /// Tenths per km.
    pub rill_dkm: Vec<u16>,
    /// 1 where the top dissolves in the surface liquid.
    pub soluble: Vec<u8>,
    pub layer_dm: Vec<u16>,
    pub layer_contrast_pct: Vec<u8>,
    pub hard_share_pct: Vec<u8>,
    pub bed_soluble_pct: Vec<u8>,
    pub dip_deg: Vec<u8>,
    pub dip_dir: Vec<u8>,
    pub crater_d_m: f64,
    pub hash: String,
}

fn q16(x: f64, scale: f64) -> u16 {
    if x.is_finite() {
        m::round(x * scale).clamp(0.0, (NONE16 - 1) as f64) as u16
    } else {
        NONE16
    }
}

/// A heading in radians from east as 256ths of a turn (NONE8: none).
fn heading8(rad: f64) -> u8 {
    if rad.is_finite() {
        (m::round(rad.rem_euclid(m::TAU) / m::TAU * 256.0) as u32 % 256) as u8
    } else {
        NONE8
    }
}

fn q8(x: f64, scale: f64) -> u8 {
    if x.is_finite() {
        m::round(x * scale).clamp(0.0, (NONE8 - 1) as f64) as u8
    } else {
        NONE8
    }
}

/// The channels, with bytes per value, in packing order.
pub const CHANNELS: &[(&str, usize)] = &[
    ("roughness_mm", 2),
    ("hurst_pct", 1),
    ("loose_cm", 2),
    ("rock_share_pm", 2),
    ("rock_max_cm", 2),
    ("crater_density", 2),
    ("crater_slope_d", 1),
    ("bedform", 1),
    ("bedform_cm", 2),
    ("bedform_dir", 1),
    ("bedform_steady", 1),
    ("crack", 1),
    ("crack_cm", 2),
    ("grain_um", 2),
    ("swing_dk", 2),
    ("rill_dkm", 2),
    ("soluble", 1),
    ("layer_dm", 2),
    ("layer_contrast_pct", 1),
    ("hard_share_pct", 1),
    ("bed_soluble_pct", 1),
    ("dip_deg", 1),
    ("dip_dir", 1),
];

impl GroundTile {
    fn new(t: &Tile, n: usize, crater_d_m: f64) -> Self {
        GroundTile {
            version: GROUND_VERSION.into(),
            key: t.key,
            samples: t.samples,
            spacing_m: t.spacing_m,
            roughness_mm: Vec::with_capacity(n),
            hurst_pct: Vec::with_capacity(n),
            loose_cm: Vec::with_capacity(n),
            rock_share_pm: Vec::with_capacity(n),
            rock_max_cm: Vec::with_capacity(n),
            crater_density: Vec::with_capacity(n),
            crater_slope_d: Vec::with_capacity(n),
            bedform: Vec::with_capacity(n),
            bedform_cm: Vec::with_capacity(n),
            bedform_dir: Vec::with_capacity(n),
            bedform_steady: Vec::with_capacity(n),
            crack: Vec::with_capacity(n),
            crack_cm: Vec::with_capacity(n),
            grain_um: Vec::with_capacity(n),
            swing_dk: Vec::with_capacity(n),
            rill_dkm: Vec::with_capacity(n),
            soluble: Vec::with_capacity(n),
            layer_dm: Vec::with_capacity(n),
            layer_contrast_pct: Vec::with_capacity(n),
            hard_share_pct: Vec::with_capacity(n),
            bed_soluble_pct: Vec::with_capacity(n),
            dip_deg: Vec::with_capacity(n),
            dip_dir: Vec::with_capacity(n),
            crater_d_m,
            hash: String::new(),
        }
    }

    fn push(&mut self, c: &Character) {
        self.roughness_mm.push(q16(c.roughness_m, 1000.0));
        self.hurst_pct.push(q8(c.hurst, 100.0));
        self.loose_cm.push(q16(c.loose_m, 100.0));
        self.rock_share_pm.push(q16(c.rock_share, 1000.0));
        self.rock_max_cm.push(q16(c.rock_max_m, 100.0));
        self.crater_density.push(q16(c.crater_density, 1.0));
        self.crater_slope_d.push(q8(c.crater_slope, 10.0));
        self.bedform.push(c.bedform);
        self.bedform_cm.push(q16(c.bedform_wavelength_m, 100.0));
        self.bedform_dir.push(heading8(c.bedform_dir_rad));
        self.bedform_steady.push(q8(c.bedform_steadiness, 254.0));
        self.crack.push(c.crack);
        self.crack_cm.push(q16(c.crack_m, 100.0));
        self.grain_um.push(q16(c.grain_m, 1.0e6));
        self.swing_dk.push(q16(c.swing_k, 10.0));
        self.rill_dkm.push(q16(c.rill_per_km, 10.0));
        self.soluble.push(c.soluble as u8);
        self.layer_dm.push(q16(c.layer_m, 10.0));
        self.layer_contrast_pct.push(q8(c.layer_contrast, 100.0));
        self.hard_share_pct.push(q8(c.hard_share, 100.0));
        self.bed_soluble_pct.push(q8(c.bed_soluble, 100.0));
        self.dip_deg.push(q8(c.dip_deg, 1.0));
        self.dip_dir.push(heading8(c.dip_dir_rad));
    }

    /// The text the hash is taken of: every channel's numbers in order.
    fn digest_text(&self) -> String {
        let mut s = format!("{}|{}|{}", self.version, self.key.text(), self.samples);
        let w16 = |s: &mut String, v: &[u16]| {
            s.push('|');
            for x in v {
                s.push_str(&x.to_string());
                s.push(',');
            }
        };
        let w8 = |s: &mut String, v: &[u8]| {
            s.push('|');
            for x in v {
                s.push_str(&x.to_string());
                s.push(',');
            }
        };
        w16(&mut s, &self.roughness_mm);
        w8(&mut s, &self.hurst_pct);
        w16(&mut s, &self.loose_cm);
        w16(&mut s, &self.rock_share_pm);
        w16(&mut s, &self.rock_max_cm);
        w16(&mut s, &self.crater_density);
        w8(&mut s, &self.crater_slope_d);
        w8(&mut s, &self.bedform);
        w16(&mut s, &self.bedform_cm);
        w8(&mut s, &self.bedform_dir);
        w8(&mut s, &self.bedform_steady);
        w8(&mut s, &self.crack);
        w16(&mut s, &self.crack_cm);
        w16(&mut s, &self.grain_um);
        w16(&mut s, &self.swing_dk);
        w16(&mut s, &self.rill_dkm);
        w8(&mut s, &self.soluble);
        w16(&mut s, &self.layer_dm);
        w8(&mut s, &self.layer_contrast_pct);
        w8(&mut s, &self.hard_share_pct);
        w8(&mut s, &self.bed_soluble_pct);
        w8(&mut s, &self.dip_deg);
        w8(&mut s, &self.dip_dir);
        s
    }

    /// Channel bytes, little-endian, by name (for packing).
    pub fn channel_bytes(&self, name: &str) -> Option<Vec<u8>> {
        let le16 = |v: &[u16]| v.iter().flat_map(|x| x.to_le_bytes()).collect::<Vec<u8>>();
        Some(match name {
            "roughness_mm" => le16(&self.roughness_mm),
            "hurst_pct" => self.hurst_pct.clone(),
            "loose_cm" => le16(&self.loose_cm),
            "rock_share_pm" => le16(&self.rock_share_pm),
            "rock_max_cm" => le16(&self.rock_max_cm),
            "crater_density" => le16(&self.crater_density),
            "crater_slope_d" => self.crater_slope_d.clone(),
            "bedform" => self.bedform.clone(),
            "bedform_cm" => le16(&self.bedform_cm),
            "bedform_dir" => self.bedform_dir.clone(),
            "bedform_steady" => self.bedform_steady.clone(),
            "crack" => self.crack.clone(),
            "crack_cm" => le16(&self.crack_cm),
            "grain_um" => le16(&self.grain_um),
            "swing_dk" => le16(&self.swing_dk),
            "rill_dkm" => le16(&self.rill_dkm),
            "soluble" => self.soluble.clone(),
            "layer_dm" => le16(&self.layer_dm),
            "layer_contrast_pct" => self.layer_contrast_pct.clone(),
            "hard_share_pct" => self.hard_share_pct.clone(),
            "bed_soluble_pct" => self.bed_soluble_pct.clone(),
            "dip_deg" => self.dip_deg.clone(),
            "dip_dir" => self.dip_dir.clone(),
            _ => return None,
        })
    }
}

/// One point's character in the read's agreed names (GU2's `GroundDetail`):
/// absent fields are "none worked out".
pub fn character_json(c: &Character) -> serde_json::Value {
    let mut o = serde_json::Map::new();
    let mut put = |k: &str, v: f64| {
        if v.is_finite() {
            o.insert(k.into(), serde_json::json!(v));
        }
    };
    put("roughness_m", c.roughness_m);
    put("hurst", c.hurst);
    put("loose_m", c.loose_m);
    put("rock_share", c.rock_share);
    put("rock_max_m", c.rock_max_m);
    put("crater_density", c.crater_density);
    put("crater_slope", c.crater_slope);
    put("crack_m", c.crack_m);
    put("grain_m", c.grain_m);
    put("swing_k", c.swing_k);
    put("rill_per_km", c.rill_per_km);
    put("transport", c.transport);
    if c.bedform > 0 {
        o.insert(
            "bedform".into(),
            serde_json::json!({
                "kind": BEDFORMS[c.bedform as usize],
                "wavelength_m": c.bedform_wavelength_m,
                "dir_rad": c.bedform_dir_rad,
                "steadiness": c.bedform_steadiness,
            }),
        );
    }
    if c.crack > 0 {
        o.insert("crack_kind".into(), CRACKS[c.crack as usize].into());
    }
    o.insert("soluble".into(), c.soluble.into());
    if c.layer_m.is_finite() {
        o.insert(
            "layers".into(),
            serde_json::json!({
                "bed_m": c.layer_m,
                "contrast": c.layer_contrast,
                "hard_share": c.hard_share,
                "soluble_share": c.bed_soluble,
                "dip_deg": c.dip_deg,
                "dip_dir_rad": if c.dip_dir_rad.is_finite() { serde_json::json!(c.dip_dir_rad) } else { serde_json::Value::Null },
            }),
        );
    }
    serde_json::Value::Object(o)
}

/// One bed of a place's rock layers.
#[derive(Clone, Copy, PartialEq, Debug, Serialize)]
pub struct Bed {
    /// Which bed, counted up from the datum's (negative below it).
    pub index: i64,
    /// Its base and top along the bedding, m (see [`bed_at`]).
    pub base_m: f64,
    pub top_m: f64,
    /// 1 for a hard bed, 1 − contrast for a soft one.
    pub hardness: f64,
    /// The world's surface liquid dissolves it.
    pub soluble: bool,
}

/// The bed at stratigraphic height `s_m` of a world seeded `seed` (FNV-1a of
/// the body address, as every place hash): a pure function, mirrored by the
/// renderer, so the bake's ledges, the wall's bands and the caves' undercuts
/// agree on which bed is hard at a height. `s_m` is the height measured
/// along the bedding: a point `z` m up and `a` m along the dip heading has
/// `s = z + a tan(dip)` (beds sink toward the heading). Bed boundaries sit on
/// a grid of `bed_m`, each moved by up to ±17.5% of a bed by its own hash
/// (so beds differ in thickness and never cross); each bed is hard with
/// chance `hard_share` and soluble with chance `soluble_share`, by its index.
pub fn bed_at(
    seed: u32,
    s_m: f64,
    bed_m: f64,
    contrast: f64,
    hard_share: f64,
    soluble_share: f64,
) -> Bed {
    use crate::place_hash::{fold, unit};
    let key = |i: i64, salt: u32| fold(seed, &[i as u64 as u32, ((i as u64) >> 32) as u32, salt]);
    let edge = |i: i64| (i as f64 + 0.35 * (unit(key(i, 1)) - 0.5)) * bed_m;
    let mut i = m::floor(s_m / bed_m) as i64;
    if s_m < edge(i) {
        i -= 1;
    } else if s_m >= edge(i + 1) {
        i += 1;
    }
    let hard = unit(key(i, 2)) < hard_share;
    Bed {
        index: i,
        base_m: edge(i),
        top_m: edge(i + 1),
        hardness: if hard { 1.0 } else { 1.0 - contrast },
        soluble: unit(key(i, 3)) < soluble_share,
    }
}

/// The heading beds dip toward at a unit direction, radians from east,
/// counter-clockwise: a smooth keyed field, a random tangent vector at each
/// point of a lattice `lattice` points to the unit (3D, so it has no seam at
/// cube-face edges) blended trilinearly and laid on the ground's plane
/// (fudge GU3e-layers: stands in for the regional tilt rock columns, S9,
/// will give).
pub fn dip_dir_at(seed: u32, d: [f64; 3], lattice: f64) -> f64 {
    use crate::place_hash::{fold, unit};
    let q = [d[0] * lattice, d[1] * lattice, d[2] * lattice];
    let b = [m::floor(q[0]), m::floor(q[1]), m::floor(q[2])];
    let f = [q[0] - b[0], q[1] - b[1], q[2] - b[2]];
    let mut v = [0.0f64; 3];
    for c in 0..8u32 {
        let o = [(c & 1) as f64, ((c >> 1) & 1) as f64, ((c >> 2) & 1) as f64];
        let w = (0..3).fold(1.0, |w, k| w * if o[k] > 0.0 { f[k] } else { 1.0 - f[k] });
        let n = [b[0] + o[0], b[1] + o[1], b[2] + o[2]];
        let h = |salt: u32| {
            unit(fold(
                seed,
                &[
                    n[0] as i64 as u32,
                    n[1] as i64 as u32,
                    n[2] as i64 as u32,
                    salt,
                ],
            )) * 2.0
                - 1.0
        };
        for (k, x) in v.iter_mut().enumerate() {
            *x += w * h(10 + k as u32);
        }
    }
    // East and north at d.
    let east = {
        let e = [-d[1], d[0], 0.0];
        let l = m::sqrt(e[0] * e[0] + e[1] * e[1]);
        if l > 1e-12 {
            [e[0] / l, e[1] / l, 0.0]
        } else {
            [1.0, 0.0, 0.0]
        }
    };
    let north = [
        d[1] * east[2] - d[2] * east[1],
        d[2] * east[0] - d[0] * east[2],
        d[0] * east[1] - d[1] * east[0],
    ];
    let ve = v[0] * east[0] + v[1] * east[1] + v[2] * east[2];
    let vn = v[0] * north[0] + v[1] * north[1] + v[2] * north[2];
    m::atan2(vn, ve).rem_euclid(m::TAU)
}
