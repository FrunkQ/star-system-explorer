//! The one climate on the ground (W7a). A body's climate conditions are
//! built here, once, and every surface stage that needs weather (S3 wear's
//! rain and glaciers, S7 cover's temperature, wetness and winds) reads the
//! same [`WorldClimate`]. The weather blocks build their conditions with the
//! same function, so the rain that cuts the valleys is the rain on the
//! weather map.

use crate::cover::Air;
use crate::laws;
use crate::{Body, Climate as Source, SurfaceEnvelope, SurfaceSettings};
use serde::{Deserialize, Serialize};
use sse_climate::{Conditions, Extra};
use sse_core::{math as m, sphere};
use std::collections::BTreeMap;

const R_EARTH_M: f64 = sse_core::sheet::R_EARTH_MEAN;
const M_EARTH_KG: f64 = sse_core::sheet::M_EARTH;

/// A world's own heat `later_s` after today (before it when negative), W/m²
/// over its sphere (`giant_field::own_heat_w_m2`); 0 for a world with none.
pub fn own_heat_after(b: &Body, later_s: f64) -> f64 {
    crate::giant_field::own_heat_w_m2(b, b.age_gyr + later_s / crate::GYR_S)
}

/// Climate conditions for a body: the facts it has, the inputs given (spin,
/// tilt and so on) and, for anything still missing, the climate pack's
/// defaults, listed in the second value.
///
/// A sea is there while any of it is open: a world whose mean is below its sea's freezing point keeps the sea if, frozen
/// over, its own climate would melt some band of it (`sse_climate::ebm::frozen_sea_melts`), and the climate freezes the
/// rest band by band. Judged by the mean alone, a world cooling past that line lost its whole sea at once, and its rain
/// and clouds with it, while its equator was still 7 K above freezing.
pub fn conditions(
    s: &SurfaceSettings,
    b: &Body,
    env: &SurfaceEnvelope,
    x: &Extra,
) -> (Conditions, Vec<String>) {
    let (c, assumed, below) = conditions_with(s, b, env, x, true);
    if below && !sse_climate::ebm::frozen_sea_melts(&s.climate, &c) {
        let (c, assumed, _) = conditions_with(s, b, env, x, false);
        return (c, assumed);
    }
    (c, assumed)
}

/// [`conditions`], its sea allowed (or not) to be liquid at a mean below its freezing point; the third value says it is
/// there on that allowance.
fn conditions_with(
    s: &SurfaceSettings,
    b: &Body,
    env: &SurfaceEnvelope,
    x: &Extra,
    below_freezing: bool,
) -> (Conditions, Vec<String>, bool) {
    let d = &s.climate.defaults;
    let mut assumed = vec![];
    let r = b.radius_earth * R_EARTH_M;
    // G in force (ER).
    let g = sse_core::constants::g() * b.mass_earth * M_EARTH_KG / (r * r);
    // CS1: the year is once round the star; a moon's planet carries it.
    let place = crate::starlight::star_place(b);
    let year_days = x.year_days.unwrap_or_else(|| match place {
        Some(p) => {
            let (y, fell_back) = crate::starlight::year_days(b, &p);
            if fell_back {
                assumed
                    .push("year by Kepler's law in AU and years (no data sheet in force)".into());
            }
            y
        }
        None => {
            assumed.push("a year of 1 AU round a sun-like star (no orbit)".into());
            365.256_363
        }
    });
    let locked = env.locked;
    let src = b.spin_source.as_deref().unwrap_or("authored");
    let rotation_hours = x.rotation_hours.unwrap_or_else(|| {
        if locked {
            // Locked to what it orbits: a moon's day is its month.
            crate::starlight::orbit_days(b).map_or(year_days, |d| d.0) * 24.0
        } else if let Some(h) = b.spin_hours {
            if src != "authored" {
                assumed.push(format!("spin {h:.2} h ({src})"));
            }
            h
        } else {
            assumed.push(format!(
                "spin {} h (not yet published for this body)",
                d.rotation_hours
            ));
            d.rotation_hours
        }
    });
    let obliquity_deg = x.obliquity_deg.unwrap_or_else(|| match b.obliquity_deg {
        Some(o) => {
            if src != "authored" {
                assumed.push(format!("tilt {o:.1}° ({src})"));
            }
            o
        }
        None => {
            assumed.push(format!("tilt {}° (not yet published)", d.obliquity_deg));
            d.obliquity_deg
        }
    });
    // A moon's own orbit is round its planet: its sunlight is read at the
    // planet's distance from the star (HV2c; before, a moon at 0.0026 AU from
    // Earth got 150,000 times Earth's sunlight).
    // CS1: the star's own light at the world's place round it, now.
    let flux =
        x.flux_w_m2
            .unwrap_or_else(|| match crate::starlight::starlight_w_m2(b, b.age_gyr) {
                Some(f) => f,
                None => {
                    assumed.push(
                    "sunlight from a sun-like star at the orbit (the star's light is not known, or no data sheet is in force)"
                        .into(),
                );
                    let d = b
                        .star_au
                        .or(place.map(|p| p.d_au))
                        .or(b.orbit.as_ref().map(|o| o.a_au))
                        .unwrap_or(1.0);
                    sse_core::sheet::S_SUN / (d * d)
                }
            });
    let gases = x.gases.clone().unwrap_or_else(|| {
        if b.deep_envelope && !d.giant_gases.is_empty() {
            let (mix, said) = giant_air(d, b);
            assumed.push(said);
            mix
        } else {
            assumed.push("air of the default mix".into());
            d.gases.clone()
        }
    });
    let t = env.t_surface_now_k;
    // The sea: its liquid and what is dissolved in it, read through the one
    // substance door (melting line lowered by the solutes, boiling line,
    // critical point), so water, methane or ammonia-water go the same way.
    let (sea_sub, sea_dissolved) = sea_make_up(s, b);
    let mut below = false;
    // TS2: hollows of a world with no ocean on record are the liquid the air's own gases can be.
    let lakes = x
        .ocean_fraction
        .filter(|f| *f > 0.0 && b.oceans <= 0.0 && !b.deep_envelope)
        .and_then(|f| {
            let p = b.pressure_bar * 1e5;
            what_fills(&s.climate, &gases, t, p, f, &b.address.to_string())
        });
    let liquid = x
        .liquid
        .clone()
        .or_else(|| {
            let sub = sea_sub?;
            let p = b.pressure_bar * 1e5;
            let f = sse_climate::ebm::freezing_of(&s.climate, sub, &sea_dissolved);
            let boils = sub.boiling_k(p).unwrap_or(f64::INFINITY);
            let stable = b.oceans > 0.0
                && !b.deep_envelope
                && p >= sub.triple_pa
                && (t > f.t_k || below_freezing)
                && t < boils
                && sub.critical_k.is_none_or(|c| t < c);
            below = stable && t <= f.t_k;
            stable.then(|| sub.name.clone())
        })
        .or_else(|| {
            let l = liquid_by_phase(&s.climate, &gases, t, b.pressure_bar * 1e5)
                .filter(|_| b.oceans > 0.0 && !b.deep_envelope)?;
            assumed.push(format!(
                "the sea is liquid {l}: the one gas of the air whose liquid is stable at {t:.2} K and {:.3} bar (master data sheet)",
                b.pressure_bar
            ));
            Some(l)
        })
        .or_else(|| lakes.as_ref().map(|(l, _)| l.clone()));
    // Earth's 1 ocean covers 71 % of its surface; a fuller ocean drowns more.
    let ocean_fraction = x
        .ocean_fraction
        .filter(|_| b.oceans > 0.0 || liquid.is_some())
        .map(|f| lakes.as_ref().map_or(f, |(_, sea)| *sea))
        .unwrap_or(if liquid.is_some() {
            laws::run("sse.surface.sea_cover", &[b.oceans])
        } else {
            0.0
        });
    let air = Air::of(s, env, b, x.gases.as_ref());
    // CS1: the world's own Bond albedo (measured or typed) before any
    // estimate; formation's worlds carry one in their climate.
    let albedo = x
        .albedo
        .or(b.bond_albedo)
        .unwrap_or_else(|| match &b.climate {
            Source::Star { albedo, .. } => *albedo,
            Source::Fixed { .. } => {
                assumed.push(format!(
                    "Bond albedo {} (the surface pack's default; none measured)",
                    s.albedo_default
                ));
                s.albedo_default
            }
        });
    let wet = liquid.is_some();
    // GH1: a giant's own heat, measured or from its cooling.
    let own_heat = own_heat_after(b, 0.0);
    if x.internal_flux_w_m2.is_none() && own_heat > 0.0 {
        assumed.push(match b.own_heat_w_m2 {
            Some(_) => format!("own heat {own_heat:.3} W/m² (measured)"),
            None => format!(
                "own heat {own_heat:.3} W/m² (left from its formation, by the cooling law at its mass and age)"
            ),
        });
    }
    let c = Conditions {
        address: b.address.clone(),
        label: b.label.clone(),
        radius_m: r,
        gravity_m_s2: g,
        solid_surface: !b.deep_envelope,
        rotation_hours,
        // A moon locked to its planet still turns to its star once a month:
        // only a world whose own orbit is round the star has an endless day.
        star_locked: locked && b.orbit.is_some() && b.star_au.is_none(),
        obliquity_deg,
        year_days,
        eccentricity: place.map(|p| p.e).unwrap_or(0.0),
        perihelion_lon_deg: x.perihelion_lon_deg.or(b.perihelion_ls_deg).unwrap_or(0.0),
        flux_w_m2: flux,
        albedo,
        t_surface_k: t,
        pressure_bar: if b.deep_envelope { 1.0 } else { b.pressure_bar },
        mean_molar_kg: x.mean_molar_kg.unwrap_or(air.molar_kg),
        gases,
        colourants: x.colourants.clone().unwrap_or_default(),
        sea_dissolved: if liquid.is_some() {
            sea_dissolved
        } else {
            Default::default()
        },
        liquid,
        ocean_fraction,
        internal_flux_w_m2: x.internal_flux_w_m2.unwrap_or(own_heat),
        ground_ice_kg_m2: Default::default(),
        land_by_lat: if wet {
            let mut land = x.land_by_lat.clone().unwrap_or_default();
            if lakes.is_some() {
                let filled = laws::held("sse.surface.hollows_filled");
                for l in &mut land {
                    *l = 1.0 - laws::ask(&filled, &[1.0 - *l, 1.0]);
                }
            }
            land
        } else {
            Vec::new()
        },
        coasts_by_lat: if wet {
            x.coasts_by_lat.clone().unwrap_or_default()
        } else {
            Vec::new()
        },
        deep_by_lat: if wet {
            x.deep_by_lat.clone().unwrap_or_default()
        } else {
            Vec::new()
        },
        open_by_lat: if wet {
            x.open_by_lat.clone().unwrap_or_default()
        } else {
            Vec::new()
        },
        shade: b.shade.clone(),
        built: crate::built::parts_w_m2(b),
        air_on_record: x.gases.is_some(),
    };
    // SH1: how much of the year's light gets past what is in the way.
    let mut c = c;
    if !c.shade.is_empty() {
        c.shade.kept = Some(sse_climate::shade::year_kept(&s.climate, &c));
    }
    (c, assumed, below)
}

/// TC1: a grown giant's own air: the protosolar mix with every gas but hydrogen and helium scaled by the giant's
/// enrichment (`sse.atmosphere.giant_enrichment`: the Solar System giants' trend with mass, its star's metals, and
/// how much richer formation made it than a typical giant of its mass), hydrogen and helium keeping their ratio in
/// the rest. Shares are the deep air's, below the clouds. Returns the mix and a sentence on where it came from.
pub fn giant_air(d: &sse_climate::settings::Defaults, b: &Body) -> (BTreeMap<String, f64>, String) {
    giant_air_of(
        &d.giant_gases,
        &d.giant_gases_source,
        b.mass_earth * M_EARTH_KG,
        b.star_z,
        b.heavy_share,
    )
}

/// [`giant_air`] from the giant's mass, kg, its star's metal share (none: the Sun's) and its formed heavy share
/// (none: typical for its mass).
pub fn giant_air_of(
    protosolar: &BTreeMap<String, f64>,
    source: &str,
    mass_kg: f64,
    star_z: Option<f64>,
    heavy_share: Option<f64>,
) -> (BTreeMap<String, f64>, String) {
    // The Sun's birth share, which formation's stars and the block's fit are measured against.
    let z_sun = sse_formation::hurley::Z_SUN;
    let zs = star_z.filter(|z| *z > 0.0).unwrap_or(z_sun);
    let typical = sse_physics::run("sse.composition.heavy_element_share", &[zs, mass_kg])
        .map_or(0.0, |v| v[0]);
    let own = match heavy_share {
        Some(z) if typical > 0.0 && z > 0.0 => (z / typical).clamp(0.01, 100.0),
        _ => 1.0,
    };
    let e = sse_physics::run("sse.atmosphere.giant_enrichment", &[mass_kg, zs, own])
        .ok()
        .map(|v| v[0])
        .filter(|e| e.is_finite() && *e > 0.0);
    let Some(e) = e else {
        return (
            protosolar.clone(),
            format!("air of the protosolar mix ({source})"),
        );
    };
    let light = |g: &str| matches!(g, "h2" | "he" | "h");
    let heavy: f64 = protosolar
        .iter()
        .filter(|(g, _)| !light(g))
        .map(|(_, x)| *x)
        .sum();
    // Heavy gases scaled, but never more than the whole air: at most nine tenths of it.
    let k = if heavy * e > 0.9 { 0.9 / heavy } else { e };
    let rest: f64 = protosolar
        .iter()
        .filter(|(g, _)| light(g))
        .map(|(_, x)| *x)
        .sum();
    let left = 1.0 - heavy * k;
    let mix = protosolar
        .iter()
        .map(|(g, x)| {
            let v = if light(g) {
                if rest > 0.0 {
                    x / rest * left
                } else {
                    0.0
                }
            } else {
                x * k
            };
            (g.clone(), v)
        })
        .collect();
    let said = format!(
        "the giant's own air: the protosolar mix ({}) with its heavy gases {k:.1} times richer, from the Solar System giants' trend with mass (Welbanks et al. 2019), its star's metals ({:.2} times the Sun's) and {}",
        source,
        zs / z_sun,
        match heavy_share {
            Some(z) => format!("formation's heavy share, {:.2}, against {typical:.2} for a typical giant of its mass (Thorngren et al. 2016)", z),
            None => "a typical heavy share for its mass (not known from formation)".to_string(),
        }
    );
    (mix, said)
}

/// The one climate a surveyed world's ground reads: the Orbit-level energy
/// balance plus the lapse rate of its air, so a temperature can be read at
/// any height.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct WorldClimate {
    pub climate: sse_climate::Climate,
    /// Cooling with height above the datum, K per km.
    pub lapse_k_km: f64,
    /// Facts the climate assumed because the body does not publish them.
    pub assumed: Vec<String>,
    /// W9 part 2: the ice-age response to the orbit's secular history, when
    /// the world has one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ice_ages: Option<sse_climate::forcing::IceAgeModel>,
    /// The world's sea as the substance door reads it, liquid or frozen.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sea: Option<Sea>,
}

/// A sea's phase lines at the world's surface pressure: where it freezes
/// (its liquid's melting line lowered by what is dissolved), where it boils,
/// and the least pressure a liquid of it can stand under.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Sea {
    /// The liquid's sheet substance id.
    pub liquid: String,
    pub freeze_k: f64,
    pub boil_k: f64,
    pub triple_pa: f64,
    pub why: String,
}

/// The sea of `b` (stated, or water with the pack's default make-up).
pub fn sea_of(s: &SurfaceSettings, b: &Body) -> Option<Sea> {
    let (sub, dissolved) = sea_make_up(s, b);
    let sub = sub?;
    let f = sse_climate::ebm::freezing_of(&s.climate, sub, &dissolved);
    Some(Sea {
        liquid: sub.gas.clone(),
        freeze_k: f.t_k,
        boil_k: sub
            .boiling_k(b.pressure_bar.max(1e-12) * 1e5)
            .unwrap_or(f64::INFINITY),
        triple_pa: sub.triple_pa,
        why: f.why,
    })
}

/// Why a world with a sea on its record has no liquid one in this climate `c`, in a sentence or two and with what would
/// bring it back; none where its sea is liquid, or it has none, or no ground to hold it. One rule for every liquid: its
/// own phase lines, as the climate judged them.
pub fn sea_gone(s: &SurfaceSettings, b: &Body, c: &Conditions) -> Option<String> {
    if b.oceans <= 0.0 || b.deep_envelope || c.liquid.is_some() {
        return None;
    }
    let sub = sea_make_up(s, b).0?;
    let sea = sea_of(s, b)?;
    let (name, t, pa) = (&sub.name, c.t_surface_k, b.pressure_bar * 1e5);
    let zero_c = sse_physics::constant_or_shipped("T0C")?;
    let said = |k: f64| {
        let deg = m::round(k - zero_c);
        // No minus zero.
        format!("{:.0} °C", if deg == 0.0 { 0.0 } else { deg })
    };
    if t <= sea.freeze_k {
        return Some(format!(
            "Its {name} is frozen: the ground averages {}, and this sea freezes at {}. Closer to its star, or under air that holds more warmth, it would melt.",
            said(t),
            said(sea.freeze_k)
        ));
    }
    if pa < sub.triple_pa {
        return Some(format!(
            "Its {name} can't lie as a liquid: {}. Under more air it could.",
            if pa > 0.0 {
                "the air over it is too thin"
            } else {
                "there is no air over it"
            }
        ));
    }
    let mut why = format!(
        "Its {name} has boiled away: the ground is at {}, and {name} boils at {} under its {:.2} bar of air.",
        said(t),
        said(sea.boil_k.min(sub.critical_k.unwrap_or(f64::INFINITY))),
        b.pressure_bar
    );
    // Water's own limit: more light than a wet sky can shed.
    let earth = sse_physics::constant_or_shipped("S_sun").filter(|e| *e > 0.0);
    let mass_kg = b.mass_earth * M_EARTH_KG;
    if let (Some(earth), Some(light)) = (earth, sse_air::boils_in(c.flux_w_m2, mass_kg)) {
        if let (true, Ok(most)) = (sub.gas == "h2o", sse_air::runaway_flux(mass_kg)) {
            why += &format!(
                " It gets {:.2} times the light Earth does, and past about {most:.2} times a world of its mass can lose its sea to steam.",
                light / earth
            );
        }
    }
    why += " Further from its star, or in less light, the sea would come back.";
    Some(why)
}

impl WorldClimate {
    /// Mean temperature at latitude (radians) and height above the datum (m).
    pub fn t_at(&self, lat: f64, h_m: f64) -> f64 {
        self.climate.t_at(lat * 180.0 / m::PI) - self.lapse_k_km * h_m.max(0.0) / 1000.0
    }

    /// Rain and snow reaching the ground at a latitude (radians), m a year.
    pub fn precip_m_yr(&self, lat: f64) -> f64 {
        self.climate.precip_at(lat * 180.0 / m::PI)
    }

    /// W9: the water a place at `lat_deg` and `height_m` above the datum
    /// receives (rain, snow, melt, evaporation, runoff, ice balance).
    pub fn water_at(
        &self,
        cs: &sse_climate::ClimateSettings,
        lat_deg: f64,
        height_m: f64,
    ) -> sse_climate::water::WaterSupply {
        sse_climate::water::water_at(cs, &self.climate, self.lapse_k_km, lat_deg, height_m)
    }

    /// [`Self::water_at`] for a place that gets `rain_share` of its band's
    /// rain (`rain::on_cells`).
    pub fn water_with(
        &self,
        cs: &sse_climate::ClimateSettings,
        lat_deg: f64,
        height_m: f64,
        rain_share: f64,
    ) -> sse_climate::water::WaterSupply {
        let cool = self.lapse_k_km * height_m.max(0.0) / 1000.0;
        let temps: Vec<f64> = self
            .climate
            .seasons
            .iter()
            .map(|x| self.climate.lerp(&x.t_k, lat_deg) - cool)
            .collect();
        sse_climate::water::water_from(cs, &self.climate, lat_deg, &temps, rain_share)
    }

    /// Rain relative to the wettest band, 0 to 1, at a latitude (radians).
    pub fn wetness(&self, lat: f64) -> f64 {
        self.climate.wetness_at(lat * 180.0 / m::PI)
    }

    /// Whether the prevailing surface wind blows from the east (radians).
    pub fn easterly(&self, lat: f64) -> bool {
        self.climate.circulation.easterly(lat * 180.0 / m::PI)
    }
}

/// W7c part 2: land and coasts in `strips` equal strips of latitude, south
/// to north, read off a height map on `grid` (`elevation_m` above sea
/// level; land is above zero).
///
/// - Land: the share of the strip's cells above sea level (the cube grid's
///   cells are near enough equal in area).
/// - Coasts: the mean number a line round the strip crosses. Each land-sea
///   pair of neighbours holds a piece of coast about a cell wide, at right
///   angles to the step between them; its north-south extent is the cell
///   size times the step's eastward share, and the crossings a strip's
///   lines make sum those extents over the strip's width (Cauchy-Crofton).
// plumbing: counts land and coast cells by latitude.
pub fn land_strips(
    grid: &crate::plates::Grid,
    elevation_m: &[f64],
    strips: usize,
) -> (Vec<f64>, Vec<f64>) {
    let k = strips.max(1);
    let n = grid.len().min(elevation_m.len());
    let strip_of = |d: [f64; 3]| {
        let lat = sphere::latitude(d);
        (((lat / m::PI + 0.5) * k as f64) as usize).min(k - 1)
    };
    let mut cells = vec![0.0; k];
    let mut land = vec![0.0; k];
    let mut extent = vec![0.0; k];
    // Cell size on the unit sphere.
    let size = m::sqrt(4.0 * m::PI / n.max(1) as f64);
    for c in 0..n {
        let d = grid.dirs[c];
        let i = strip_of(d);
        cells[i] += 1.0;
        let up = elevation_m[c] > 0.0;
        if up {
            land[i] += 1.0;
        }
        for b in grid.neighbours(c) {
            // Each pair once.
            if b <= c || b >= n || (elevation_m[b] > 0.0) == up {
                continue;
            }
            let e = grid.dirs[b];
            let step = [e[0] - d[0], e[1] - d[1], e[2] - d[2]];
            let len = m::sqrt(step[0] * step[0] + step[1] * step[1] + step[2] * step[2]).max(1e-12);
            let rho = m::sqrt(d[0] * d[0] + d[1] * d[1]).max(1e-12);
            let east = (-d[1] * step[0] + d[0] * step[1]) / (rho * len);
            extent[i] += size * east.abs();
        }
    }
    let width = m::PI / k as f64;
    let frac = (0..k)
        .map(|i| {
            if cells[i] > 0.0 {
                land[i] / cells[i]
            } else {
                0.0
            }
        })
        .collect();
    let coasts = extent.iter().map(|x| x / width).collect();
    (frac, coasts)
}

/// EW1: the share of each latitude strip's cells deeper than `deep_m`
/// below the sea (as [`land_strips`]).
// plumbing: counts map cells by latitude strip and longitude sector; no law of its own.
pub fn deep_strips(
    grid: &crate::plates::Grid,
    elevation_m: &[f64],
    strips: usize,
    deep_m: f64,
) -> (Vec<f64>, Vec<f64>) {
    let k = strips.max(1);
    let n = grid.len().min(elevation_m.len());
    // Longitude sectors about as wide as a strip is tall.
    let sectors = 2 * k;
    let (mut cells, mut deep) = (vec![0.0; k], vec![0.0; k]);
    let mut through = vec![false; k * sectors];
    for (d, e) in grid.dirs.iter().zip(elevation_m).take(n) {
        let lat = m::asin(d[2].clamp(-1.0, 1.0));
        let i = (((lat / m::PI + 0.5) * k as f64) as usize).min(k - 1);
        cells[i] += 1.0;
        if *e < -deep_m {
            deep[i] += 1.0;
            let lon = m::atan2(d[1], d[0]);
            let s = (((lon / (2.0 * m::PI) + 0.5) * sectors as f64) as usize).min(sectors - 1);
            through[i * sectors + s] = true;
        }
    }
    let share = (0..k)
        .map(|i| {
            if cells[i] > 0.0 {
                deep[i] / cells[i]
            } else {
                0.0
            }
        })
        .collect();
    let open = (0..k)
        .map(|i| {
            through[i * sectors..(i + 1) * sectors]
                .iter()
                .filter(|x| **x)
                .count() as f64
                / sectors as f64
        })
        .collect();
    (share, open)
}

/// W7c part 2: `x` with land and coasts by strip from a height map, and the
/// ocean fraction they imply, so the climate's sea is the map's sea.
pub fn with_land(
    x: &Extra,
    grid: &crate::plates::Grid,
    elevation_m: &[f64],
    strips: usize,
    deep_m: f64,
) -> Extra {
    let (land, coasts) = land_strips(grid, elevation_m, strips);
    let n = grid.len().min(elevation_m.len()).max(1);
    let sea = elevation_m.iter().take(n).filter(|h| **h <= 0.0).count() as f64 / n as f64;
    let mut y = x.clone();
    y.land_by_lat = Some(land);
    y.coasts_by_lat = Some(coasts);
    let (deep, open) = deep_strips(grid, elevation_m, strips, deep_m);
    y.deep_by_lat = Some(deep);
    y.open_by_lat = Some(open);
    y.ocean_fraction = Some(sea);
    y
}

/// W7c part 2a: `x` with the world's land and coasts by latitude, read off
/// the Orbit-level (S16 guide) plate run's heights before wear, with sea
/// level for `oceans` Earth oceans. Every detail level, the survey and the
/// weather op read the same strips, so they keep one climate. `run` hands
/// over the Orbit-level plate run (the store's, or one already in hand); it
/// carries its own date, and is asked for only when needed. A world with no
/// sea on record has the seas its regime lays as landforms at `epoch_s`
/// ([`LandformSeas`]); a dry world, or one without a surface, gets `x` back
/// unchanged.
#[allow(clippy::too_many_arguments)]
pub fn land_extra(
    s: &SurfaceSettings,
    env: &SurfaceEnvelope,
    seed: &sse_core::draw::Seed,
    oceans: f64,
    epoch_s: f64,
    x: &Extra,
    run: &dyn Fn() -> std::sync::Arc<crate::plates::PlateHistory>,
    measured: Option<&crate::measured::Measured>,
) -> Extra {
    if env.kind == "cloud-deck" {
        return x.clone();
    }
    if oceans <= 0.0 {
        let seas = LandformSeas::of(s, env, seed, oceans, epoch_s);
        return with_landform_seas(&seas, s.climate.bands as usize, x);
    }
    let h = run();
    let (grid, elev) = match measured {
        // L7: a real world's land and sea by latitude are its measured map's (its datum is sea level).
        Some(mw) => {
            let grid = crate::plates::grid_for(&h);
            let elev = grid
                .dirs
                .iter()
                .map(|&d| mw.height(d, 1) - mw.water_m(d, 1))
                .collect();
            (grid, elev)
        }
        None => broad_heights(s, env, seed, oceans, &h),
    };
    with_land(x, &grid, &elev, s.climate.bands as usize, deep_sea_m(s))
}

/// TS2: `x` with a world's landform seas ([`LandformSeas`]) as its share of sea, by latitude. Unchanged where its
/// regime lays none.
fn with_landform_seas(seas: &LandformSeas, strips: usize, x: &Extra) -> Extra {
    let sea = seas.by_latitude(strips);
    let all: f64 = sea.iter().map(|(area, _)| area).sum::<f64>() / (4.0 * m::PI);
    if all <= 0.0 {
        return x.clone();
    }
    let land = |(area, strip): &(f64, f64)| (1.0 - area / strip).clamp(0.0, 1.0);
    let mut y = x.clone();
    y.land_by_lat = Some(sea.iter().map(land).collect());
    y.ocean_fraction = Some(all.min(1.0));
    y
}

/// TS2: the seas and lakes a world's regime lays as landforms (Titan's methane), as its climate and weather read them:
/// the discs their liquid fills. They stand at their own levels on ground the plates never heard of, so a height map
/// can't show them. What they are filled with is [`conditions`]'s to say, from the world's own air.
#[derive(Clone, Default, PartialEq, Debug)]
pub struct LandformSeas {
    /// Each one's middle and how far its shore is from it, an angle.
    discs: Vec<([f64; 3], f64)>,
}

impl LandformSeas {
    /// Those of a world whose sea on record is `oceans` Earth oceans: none where it has one, for that is the climate's
    /// sea.
    pub fn of(
        s: &SurfaceSettings,
        env: &SurfaceEnvelope,
        seed: &sse_core::draw::Seed,
        oceans: f64,
        epoch_s: f64,
    ) -> Self {
        if oceans > 0.0 || env.kind == "cloud-deck" {
            return Self::default();
        }
        let rs = crate::regimes::regime_surface(
            s,
            env,
            seed,
            &Default::default(),
            epoch_s / crate::GYR_S,
        );
        let pools = rs.landforms.iter();
        let discs = pools
            .filter(|l| crate::atlas::pools::liquid_of(l).is_some())
            .map(|l| (l.dir, 500.0 * l.width_km / env.reference_radius_m))
            .collect();
        LandformSeas { discs }
    }

    /// Whether a place lies in one.
    pub fn holds(&self, d: [f64; 3]) -> bool {
        self.discs.iter().any(|(c, r)| sphere::angle(*c, d) < *r)
    }

    /// Their area in each of `strips` equal strips of latitude, south to north, and the strip's own, on a sphere of
    /// radius 1.
    // plumbing: adds up discs by latitude strip; no law of its own.
    fn by_latitude(&self, strips: usize) -> Vec<(f64, f64)> {
        const CUTS: usize = 16;
        let k = strips.max(1);
        let edge = |j: usize| m::sin((j as f64 / k as f64 - 0.5) * m::PI);
        let mut out: Vec<(f64, f64)> = (0..k)
            .map(|i| (0.0, m::TAU * (edge(i + 1) - edge(i))))
            .collect();
        for (c, r) in &self.discs {
            // The disc in thin slices across its latitudes, each as wide as the disc is there.
            for i in 0..CUTS {
                let y = (i as f64 + 0.5) / CUTS as f64 * 2.0 - 1.0;
                let at = (sphere::latitude(*c) + r * y) / m::PI + 0.5;
                let strip = ((at.clamp(0.0, 1.0) * k as f64) as usize).min(k - 1);
                out[strip].0 += 2.0 * r * m::sqrt(1.0 - y * y) * 2.0 * r / CUTS as f64;
            }
        }
        out
    }
}

/// A grown world's heights before wear on the grid of its Orbit-level plate run `h`, above the sea that `oceans`
/// Earth oceans fill (above its datum where it has none), m: what its climate's land and coasts, and the weather over
/// it, are read from.
pub fn broad_heights(
    s: &SurfaceSettings,
    env: &SurfaceEnvelope,
    seed: &sse_core::draw::Seed,
    oceans: f64,
    h: &crate::plates::PlateHistory,
) -> (crate::plates::Grid, Vec<f64>) {
    let mut elev = crate::wear::base_heights(&crate::detail::orbit_settings(s), env, seed, h);
    if let Some(sl) = crate::plates::sea_level(&elev, env.reference_radius_m, oceans) {
        elev.iter_mut().for_each(|z| *z -= sl);
    }
    (crate::plates::grid_for(h), elev)
}

/// EW1: the shelf break the climate's ocean block names (deep water below
/// it), or 0 without an ocean block.
pub fn deep_sea_m(s: &SurfaceSettings) -> f64 {
    s.climate.ocean.as_ref().map_or(0.0, |o| o.deep_sea_m)
}

/// The climate of `b` at `epoch_myr`, with the given extra facts.
pub fn world_climate(
    s: &SurfaceSettings,
    b: &Body,
    env: &SurfaceEnvelope,
    x: &Extra,
    epoch_myr: f64,
) -> WorldClimate {
    let (c, assumed) = conditions(s, b, env, x);
    let air = Air::of(s, env, b, x.gases.as_ref());
    WorldClimate {
        climate: sse_climate::orbit(&s.climate, &c, epoch_myr),
        lapse_k_km: air.lapse_k_km(&s.cover, env.gravity_m_s2.max(1e-6)),
        assumed,
        ice_ages: None,
        sea: sea_of(s, b),
    }
}

/// The climate of the epochs when the world had surface water, which is the
/// rain that wear reads. A world wet now with the same water is simply the
/// present climate. A world wet only in the past (early Mars) gets its water
/// back: liquid water at the history's volume and pressure, and a mean
/// temperature of at least `wet_floor_k`, because a sea that rains needs one
/// (a registered fudge until the atmosphere history publishes past
/// temperatures).
pub fn wet_climate(
    s: &SurfaceSettings,
    b: &Body,
    env: &SurfaceEnvelope,
    water: &crate::wear::WaterHistory,
    x: &Extra,
    epoch_myr: f64,
) -> WorldClimate {
    let wet_now =
        b.oceans > 0.0 && b.oceans == water.oceans && b.pressure_bar == water.pressure_bar;
    if wet_now || water.oceans <= 0.0 {
        return world_climate(s, b, env, x, epoch_myr);
    }
    let mut b2 = b.clone();
    b2.oceans = water.oceans;
    b2.pressure_bar = water.pressure_bar;
    let mut e2 = env.clone();
    e2.t_surface_now_k = env.t_surface_now_k.max(s.wear.wet_floor_k);
    let mut x2 = x.clone();
    if x2.liquid.is_none() {
        x2.liquid = Some("water".into());
    }
    let mut w = world_climate(s, &b2, &e2, &x2, epoch_myr);
    w.assumed.push(format!(
        "while wet: {} oceans under {} bar, at least {} K",
        water.oceans, water.pressure_bar, s.wear.wet_floor_k
    ));
    w
}

/// W9 part 2: the ice-age model of a world's climate under an orbit track:
/// the spin axis precessing from the body's tilt and perihelion now, with the
/// star's and moons' torques on its bulge.
pub fn ice_ages(
    s: &SurfaceSettings,
    b: &Body,
    w: &WorldClimate,
    track: &sse_climate::forcing::OrbitTrack,
    moons: &[sse_climate::forcing::MoonPull],
    epoch_myr: f64,
) -> sse_climate::forcing::IceAgeModel {
    let (a_au, host_msun) = b
        .orbit
        .as_ref()
        .map(|o| (o.a_au, o.host_msun))
        .unwrap_or((1.0, 1.0));
    // Kept in the store (stage `climate.ice_ages`, speed audit item 5).
    sse_climate::forcing::ice_ages(&sse_climate::forcing::IceAgeAsk {
        settings: &s.climate,
        climate: &w.climate,
        a_au,
        host_msun,
        track,
        moons,
        epoch_myr,
    })
}

/// A world's sea as stated (`sea.liquid`, `sea.dissolved.<solute>`), else
/// water; with nothing stated as dissolved, the climate pack's default
/// make-up for its liquid: the liquid's substance on the sheet and what is
/// dissolved in it.
pub fn sea_make_up<'a>(
    s: &'a SurfaceSettings,
    b: &Body,
) -> (
    Option<&'a sse_climate::settings::Substance>,
    BTreeMap<String, f64>,
) {
    let id = b.sea_liquid.as_deref().unwrap_or("h2o");
    let sub = s
        .climate
        .substances
        .iter()
        .find(|x| x.gas == id || x.name == id);
    // Nothing stated as dissolved: the pack's default make-up for this liquid
    // (the same rule as `sse_climate::ebm::sea_freezing`).
    let dissolved = if !b.sea_dissolved.is_empty() {
        b.sea_dissolved.clone()
    } else {
        s.climate
            .defaults
            .sea_dissolved
            .get(id)
            .cloned()
            .unwrap_or_default()
    };
    (sub, dissolved)
}

/// The sea's liquid picked by phase: of the air's gases other than water,
/// the most abundant whose liquid is stable at `t_k` and `p_pa` (above its
/// triple point (helium has none), below its critical point, and boiling no lower
/// than the air's pressure), by the sheet's plain name.
pub fn liquid_by_phase(
    cs: &sse_climate::ClimateSettings,
    gases: &BTreeMap<String, f64>,
    t_k: f64,
    p_pa: f64,
) -> Option<String> {
    lying(cs, gases, t_k, p_pa).map(|l| l.name.clone())
}

/// The numbers `sse.surface.lies_liquid` asks of a substance at `t_k`: the coldest and the warmest it is ever a
/// liquid (helium stays one down to 0 K; one with no critical point known has no warmest), and its vapour's pressure.
fn liquid_span(sub: &sse_climate::settings::Substance, t_k: f64) -> [f64; 3] {
    const NO_CRITICAL_POINT_K: f64 = 1.0e9;
    [
        if sub.liquid_only { 0.0 } else { sub.triple_k },
        sub.critical_k.unwrap_or(NO_CRITICAL_POINT_K),
        sse_climate::ebm::p_sat(sub, t_k),
    ]
}

/// The most abundant gas of the air other than water that can lie liquid.
fn lying<'a>(
    cs: &'a sse_climate::ClimateSettings,
    gases: &BTreeMap<String, f64>,
    t_k: f64,
    p_pa: f64,
) -> Option<&'a sse_climate::settings::Substance> {
    let lies = laws::held("sse.surface.lies_liquid");
    let mut best: Option<(f64, &sse_climate::settings::Substance)> = None;
    for sub in &cs.substances {
        let x = gases.get(&sub.gas).copied().unwrap_or(0.0);
        if sub.gas == "h2o" || x <= 0.0 || best.is_some_and(|(bx, _)| x <= bx) {
            continue;
        }
        let [low, critical, vapour] = liquid_span(sub, t_k);
        if laws::ask(&lies, &[t_k, low, critical, vapour, p_pa]) > 0.0 {
            best = Some((x, sub));
        }
    }
    best.map(|(_, sub)| sub)
}

/// TS2: what fills the hollows that are `share` of a world's ground, and the share of the world it covers: the flow
/// that starts when a world's climate is worked out (shipped: `sse.base.landform-seas`), asked of the gas of the air
/// that lies liquid there. None where none does, or where the flow does not start.
fn what_fills(
    cs: &sse_climate::ClimateSettings,
    gases: &BTreeMap<String, f64>,
    t_k: f64,
    p_pa: f64,
    share: f64,
    thing: &str,
) -> Option<(String, f64)> {
    use sse_physics::starts;
    const SEA: &str = "planet.ocean_fraction";
    let sub = lying(cs, gases, t_k, p_pa)?;
    let [low, critical, vapour] = liquid_span(sub, t_k);
    let ins = BTreeMap::from(
        [
            ("hollow_share", share),
            ("temperature", t_k),
            ("air_pressure", p_pa),
            ("lowest_liquid", low),
            ("critical_temperature", critical),
            ("vapour_pressure", vapour),
        ]
        .map(|(k, v)| (k.to_string(), v)),
    );
    starts::base("sse-surface.landform_seas", starts::CLIMATE_ASKED, SEA)
        .run(&ins, &[], thing)
        .ok()
        .and_then(|ran| ran.published(SEA))
        .filter(|f| *f > 0.0)
        .map(|f| (sub.name.clone(), f))
}

#[cfg(test)]
#[path = "landform_seas_tests.rs"]
mod landform_seas_tests;
