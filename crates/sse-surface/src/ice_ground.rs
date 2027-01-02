//! IG1: ice ground. Whether a world's bare ground is ice: it has water (its
//! typed makeup, or, for a small world, its mean density read as rock and
//! ice mixed by volume), the ground is below ice's melting point, and open
//! ice lasts its age. On an airless world open ice sublimes and part of each
//! molecule's hops is lost to starlight or to space (Watson, Murray and
//! Brown 1961), so the warm Moon keeps none while Jupiter's moons keep all of
//! theirs. Under air the vapour stays in the air and comes down again. The
//! sums are the `sse.surface.ice_share_from_density` and
//! `sse.surface.open_ice_loss` blocks.

use crate::weathering::{AIR_STOPS_BAR, STAR_MSUN};
use crate::{Body, SurfaceEnvelope, SurfaceSettings};
use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_core::sheet::{
    mixture_density, photo_lifetime_1au, G, M_EARTH, R_EARTH_MEAN, T0C, YR_JULIAN,
};

/// Read a world's ice from its density only below this mass, Earth masses:
/// above it self-compression makes rock look denser than it is at low
/// pressure, so a low density no longer means ice. A stand-in in the fudge
/// register.
pub const DENSITY_ICE_BELOW_MEARTH: f64 = 0.1;

/// Smallest ice share the density reading is trusted for: below it a world
/// a little lighter than rock is as likely to have a small core (the Moon
/// reads about 2% ice) as any ice. A stand-in in the fudge register.
pub const DENSITY_ICE_MIN_SHARE: f64 = 0.05;

/// Whether a world's bare ground is ice, and why.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct IceGround {
    pub ice: bool,
    /// Share of the mass that is ice (typed, or from the density).
    pub ice_share: f64,
    /// Thickness that ice would make spread over the surface, km.
    pub shell_km: f64,
    /// Depth of open ice lost over the world's age, km (0 under air).
    pub lost_km: f64,
    pub why: Vec<String>,
}

/// A world's share of ice and water by mass: its typed makeup (or
/// formation's share), or, for a small world (below
/// [`DENSITY_ICE_BELOW_MEARTH`]) whose makeup nothing set, its mean
/// density read as rock and ice mixed by volume (Showman and Malhotra 1999,
/// the `sse.surface.ice_share_from_density` block). The one door for
/// "how icy is it": the regime rules, rounding by gravity, plumes and ice
/// ground all read it, so a catalogued moon that carries only its mass and
/// radius is as icy to all of them.
///
/// Gaps make a world light as well as ice does. Where rock with as many gaps
/// as its weight leaves open (`sse.surface.void_share`) is light enough by
/// itself, as in Phobos and Deimos, the density says nothing of ice: 0 here,
/// and "not known" in the makeup ([`crate::composition::Bulk::of_body`]).
pub fn water_share(b: &Body) -> f64 {
    if b.water_fraction > 0.0 || !b.water_from_density {
        return b.water_fraction;
    }
    if b.deep_envelope {
        return 0.0;
    }
    share_from_density(b.mass_earth * M_EARTH, b.radius_earth * R_EARTH_MEAN)
}

/// The same reading from a mass, kg, and a radius, m, alone: what a body
/// added by hand carries before anyone says what it is made of.
// plumbing: runs one block where it holds.
pub fn share_from_density(mass: f64, r: f64) -> f64 {
    let w = lightness(mass, r, 0.0);
    if w < DENSITY_ICE_MIN_SHARE {
        return 0.0;
    }
    // What lies between its gaps must itself be lighter than rock.
    let gaps = sse_physics::run("sse.surface.void_share", &[mass, r]).map_or(0.0, |v| v[0]);
    if lightness(mass, r, gaps) < DENSITY_ICE_MIN_SHARE {
        0.0
    } else {
        w
    }
}

/// How weak a world is for its weight, as a share of ice: its ice where that is known. Where only its density is, its
/// whole lightness, because a heap full of gaps gives way as easily as ice and neither holds out what sound rock does.
/// So what it can hold up changes smoothly with its size, whether it is hollow or icy.
pub fn weak_share(b: &Body) -> f64 {
    if b.water_fraction > 0.0 || !b.water_from_density || b.deep_envelope {
        return water_share(b);
    }
    let w = lightness(b.mass_earth * M_EARTH, b.radius_earth * R_EARTH_MEAN, 0.0);
    if w < DENSITY_ICE_MIN_SHARE {
        0.0
    } else {
        w
    }
}

/// The ice its density reads as once `gaps` of it are taken to be empty; none past where the reading holds.
fn lightness(mass: f64, r: f64, gaps: f64) -> f64 {
    if mass <= 0.0 || r <= 0.0 || mass >= DENSITY_ICE_BELOW_MEARTH * M_EARTH {
        return 0.0;
    }
    let rho = mass / (4.0 / 3.0 * m::PI * r * r * r) / (1.0 - gaps).max(0.01);
    let x = [
        rho,
        mixture_density::SURFACE_ROCK,
        mixture_density::SURFACE_ICE,
    ];
    sse_physics::run("sse.surface.ice_share_from_density", &x).map_or(0.0, |v| v[0])
}

/// How deep a world's ground is ice, km: its whole layer of water where the
/// surface is frozen (a sea under the ice bears no more than the ice does),
/// none where it is not.
pub fn ice_depth_km(b: &Body, e: &SurfaceEnvelope) -> f64 {
    if e.t_surface_now_k >= crate::core::Ice::in_force().melts {
        return 0.0;
    }
    crate::water_layer_m(b) / 1000.0
}

/// The thickness, m, of a spherical shell of `volume_m3` laid on the outside
/// of a world of radius `r`: r - cbrt(r³ - 3V/4π). (A thin sheet, V / 4πr²,
/// overshoots once the shell is a fair share of the radius.)
// plumbing: sphere geometry: the depth of a shell of a given volume on a ball of radius r
pub fn shell_thickness_m(volume_m3: f64, r: f64) -> f64 {
    let inner3 = r * r * r - 3.0 * volume_m3 / (4.0 * m::PI);
    if inner3 <= 0.0 {
        return r;
    }
    r - m::pow(inner3, 1.0 / 3.0)
}

/// `b`'s ice ground; None for a world with no ground.
pub fn ice_ground(
    s: &SurfaceSettings,
    b: &Body,
    e: &SurfaceEnvelope,
    star_au: Option<f64>,
) -> Option<IceGround> {
    if b.deep_envelope {
        return None;
    }
    let mass = b.mass_earth * M_EARTH;
    let r = b.radius_earth * R_EARTH_MEAN;
    if mass <= 0.0 || r <= 0.0 {
        return None;
    }
    let mut why = vec![];
    let ri = mixture_density::SURFACE_ICE;
    let share = water_share(b);
    if b.water_fraction > 0.0 {
        why.push(format!(
            "its makeup is {:.0}% ice and water",
            100.0 * b.water_fraction
        ));
    } else if share > 0.0 {
        let rho = mass / (4.0 / 3.0 * m::PI * r * r * r);
        why.push(format!("its mean density of {rho:.0} kg/m³ is lighter than rock: about {:.0}% of it is ice (Showman and Malhotra 1999)", 100.0 * share));
    }
    let shell_m = shell_thickness_m(share * mass / ri, r);
    let t = e.t_surface_now_k;
    let mut lost_m = 0.0;
    let ice = if share <= 0.0 {
        false
    } else if t >= T0C {
        why.push(format!(
            "its ground is above ice's melting point ({t:.0} K), so its water is not ice"
        ));
        false
    } else if b.pressure_bar >= AIR_STOPS_BAR {
        why.push(format!(
            "under its air ({:.3} bar) the ice's vapour stays in the air and comes down again",
            b.pressure_bar
        ));
        true
    } else {
        let d_au = star_au
            .or(b
                .orbit
                .as_ref()
                .filter(|o| o.host_msun >= STAR_MSUN)
                .map(|o| o.a_au))
            .unwrap_or(0.0);
        let water = s.climate.substances.iter().find(|x| x.gas == "h2o");
        let p = water.map_or(0.0, |w| sse_climate::ebm::p_sat(w, t));
        let mw = water.map_or(sse_core::sheet::molar_mass::H2O, |w| w.molar_kg);
        let g = G * mass / (r * r);
        let ve = m::sqrt(2.0 * G * mass / r);
        let age_s = b.age_gyr.max(0.0) * 1.0e9 * YR_JULIAN;
        let d_m = d_au * sse_physics::constant_or_base("au").unwrap_or(f64::NAN);
        lost_m = sse_physics::run(
            "sse.surface.open_ice_loss",
            &[p, t, mw, g, ve, d_m, age_s, ri, photo_lifetime_1au::H2O],
        )
        .ok()?[0];
        let keeps = lost_m < shell_m;
        why.push(if keeps {
            format!("at {t:.0} K open ice sublimes so slowly that only about {lost_m:.0} m of its {:.0} km is lost to starlight and to space over its age, so its ground is ice", shell_m / 1000.0)
        } else {
            format!("at {t:.0} K open ice sublimes away: over its age it would lose about {:.0} km against the {:.1} km it has, so its ground is rock (ice only in cold traps)", lost_m / 1000.0, shell_m / 1000.0)
        });
        keeps
    };
    Some(IceGround {
        ice,
        ice_share: share,
        shell_km: shell_m / 1000.0,
        lost_km: lost_m / 1000.0,
        why,
    })
}

/// Fresh reflectance at 550 nm of the bare ground materials whose optics the
/// master data sheet carries, read with its Look up: basalt from immature
/// mare soil, regolith from mature highland soil over SW1's mature-over-fresh
/// factor, ice from fine-grained water ice (MP37, Stephan et al. 2021: open
/// ice is taken as fresh fine grains, since grain growth is not modelled; the
/// sheet's `water-ice-coarse` is the sintered end), and the dark lag on old
/// ice from mature mare soil.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct GroundOptics {
    pub basalt: f64,
    pub regolith: f64,
    pub ice: f64,
    pub dust: f64,
    /// L5: fresh unweathered rock (the sheet's `basalt-fresh`): new lava,
    /// never gardened into soil nor matured by space.
    pub rock: f64,
    /// L5: the palest measured mature mare soil over the darkest (Apollo 15
    /// low-titanium 15041 over Apollo 11 high-titanium 10084, 550 nm): the
    /// span a mare unit's own lava takes its tone from.
    pub basalt_pale_ratio: f64,
}

fn table_at(row: &serde_json::Map<String, serde_json::Value>, nm: f64) -> Option<f64> {
    let t = row.get("optical")?.get("reflectance")?;
    let l: Vec<f64> = t
        .get("lambda_nm")?
        .as_array()?
        .iter()
        .filter_map(|x| x.as_f64())
        .collect();
    let r: Vec<f64> = t
        .get("r")?
        .as_array()?
        .iter()
        .filter_map(|x| x.as_f64())
        .collect();
    if l.is_empty() || l.len() != r.len() {
        return None;
    }
    if nm <= l[0] {
        return Some(r[0]);
    }
    for i in 0..l.len() - 1 {
        if nm <= l[i + 1] {
            let f = (nm - l[i]) / (l[i + 1] - l[i]);
            return Some(r[i] + (r[i + 1] - r[i]) * f);
        }
    }
    r.last().copied()
}

/// The rows one material reads, fresh and fully weathered (either may be missing).
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct GroundRow {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fresh: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mature: Option<String>,
    /// FeO's share by mass of the samples behind the rows: how much iron
    /// the measured soil carries, so a world's own iron can be set against it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub feo: Option<f64>,
}

/// PQ6b: which data sheet rows each bare ground material reads (base-surface
/// `ground`). An airless world's bare ground is soil gardened by
/// micrometeorites and matured by space weathering; under air small
/// impactors burn up and nothing weathers it by space, so it is rock.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct GroundRows {
    #[serde(default)]
    pub note: String,
    #[serde(default)]
    pub airless: std::collections::BTreeMap<String, GroundRow>,
    #[serde(default)]
    pub under_air: std::collections::BTreeMap<String, GroundRow>,
}

impl GroundRows {
    /// The rows a world's bare ground reads: airless or under air.
    pub fn for_world(&self, airless: bool) -> &std::collections::BTreeMap<String, GroundRow> {
        if airless {
            &self.airless
        } else {
            &self.under_air
        }
    }
}

/// Mercury's colour (L5): how far an airless world's lava plains are from
/// the low-iron highland soil towards the iron-rich mare soil, 0 to 1, by
/// its rock's FeO against the FeO of the samples behind the two rows
/// (base-surface `ground.airless`: regolith and basalt). Mare soil is dark
/// for its iron (and the titanium that goes with it, not counted): plains
/// melted from iron-poor rock (Mercury's) are not, so they reflect as the
/// highland soil does. 1 (the mare rows, as before) when either row has no
/// FeO.
pub fn plains_iron_share(rows: &GroundRows, rock_feo: f64) -> f64 {
    let feo = |m: &str| rows.airless.get(m).and_then(|r| r.feo);
    match (feo("regolith"), feo("basalt")) {
        (Some(lo), Some(hi)) if hi > lo => ((rock_feo - lo) / (hi - lo)).clamp(0.0, 1.0),
        _ => 1.0,
    }
}

/// PQ6b: the reflectance at 550 nm of bare ground under air, by material
/// index into `atlas::MATERIALS`, for each material whose fresh row on the
/// data sheet is a measured spectrum. Air stops space weathering, so the
/// fresh row is the ground. A material left out keeps its regime's number.
pub fn under_air_optics(rows: &GroundRows) -> Vec<(u8, f64)> {
    let mut out = vec![];
    for (mat, r) in &rows.under_air {
        let Some(i) = crate::atlas::MATERIALS.iter().position(|x| x == mat) else {
            continue;
        };
        let at = r
            .fresh
            .as_deref()
            .and_then(|id| sse_physics::row("mixtures", id))
            .and_then(|row| table_at(&row, 550.0));
        if let Some(a) = at {
            out.push((i as u8, a));
        }
    }
    out
}

/// The ground optics from the shipped data sheet (read once).
pub fn ground_optics() -> GroundOptics {
    static ONCE: std::sync::OnceLock<GroundOptics> = std::sync::OnceLock::new();
    *ONCE.get_or_init(|| {
        let sheet = sse_reference::Reference::base();
        let mix = |id: &str| sheet.row("mixtures", id).and_then(|r| table_at(r, 550.0));
        // The shipped block's own green factor, as the sheet here is the shipped one.
        let k = sse_physics::shipped()
            .blocks()
            .run("sse.surface.weathered_reflectance", &[1.0])
            .map_or(1.0, |f| f[1]);
        GroundOptics {
            basalt: mix("lunar-soil-immature-mare").unwrap_or(0.14),
            regolith: mix("lunar-soil-mature-highland").map_or(0.25, |x| x / k),
            ice: mix("water-ice-fine").unwrap_or(0.98),
            dust: mix("lunar-soil-mature-mare").unwrap_or(0.057),
            rock: mix("basalt-fresh").unwrap_or(0.092),
            basalt_pale_ratio: match (
                mix("lunar-soil-mature-mare-low-ti"),
                mix("lunar-soil-mature-mare"),
            ) {
                (Some(p), Some(d)) if d > 0.0 => p / d,
                _ => 1.0,
            },
        }
    })
}

#[cfg(test)]
mod tests {
    #[test]
    fn an_ice_shell_is_a_spherical_shell_not_a_sheet() {
        use sse_core::math as m;
        let r = 2.0e6;
        let ball = 4.0 / 3.0 * m::PI * r * r * r;
        // All of the world's volume is the shell: it reaches the centre.
        assert!((super::shell_thickness_m(ball, r) - r).abs() < 1.0e-4 * r);
        // Seven eighths of the volume leaves a core of half the radius.
        assert!((super::shell_thickness_m(0.875 * ball, r) - 0.5 * r).abs() < 1.0);
        // A thin shell is the sheet: V / 4πr².
        let v = 4.0 * m::PI * r * r * 10.0;
        let d = super::shell_thickness_m(v, r);
        assert!((d - 10.0).abs() < 0.01, "{d}");
    }

    /// Gaps or ice: a light heap small enough to be hollow says nothing of ice,
    /// and a world too light even for a heap, or too heavy to keep gaps, does.
    #[test]
    fn a_hollow_heap_of_rock_is_not_read_as_ice() {
        let share = |kg: f64, km: f64| {
            let mut b = crate::scenario::fixtures()
                .into_iter()
                .find(|f| f.body.label == "Moon")
                .expect("the Moon")
                .body;
            b.mass_earth = kg / super::M_EARTH;
            b.radius_earth = km * 1e3 / super::R_EARTH_MEAN;
            b.water_from_density = true;
            super::water_share(&b)
        };
        // Phobos, and Deimos at the base pack's mass and at a later, lighter one.
        for (kg, km) in [(1.06e16, 11.17), (2.4e15, 6.3), (1.48e15, 6.3)] {
            assert_eq!(share(kg, km), 0.0, "{kg} kg");
        }
        // Amalthea, Janus, Mimas, Enceladus, Ceres, Europa.
        for (kg, km, least) in [
            (2.08e18, 83.5, 0.9),
            (1.9e18, 90.3, 0.9),
            (3.79e19, 198.6, 0.7),
            (1.08e20, 252.0, 0.4),
            (9.38e20, 469.7, 0.2),
            (4.8e22, 1560.8, 0.05),
        ] {
            assert!(share(kg, km) > least, "{kg} kg: {}", share(kg, km));
        }
    }

    #[test]
    fn ice_ground_reads_the_sheets_measured_ice() {
        // MP37: ice's reflectance comes from the sheet's measured fine-grained
        // ice at 550 nm (0.982, Stephan et al. 2021), no longer from water's
        // authored condensed colour (0.95).
        let sheet = sse_reference::Reference::base();
        let row = sheet
            .row("mixtures", "water-ice-fine")
            .expect("on the sheet");
        let go = super::ground_optics();
        assert_eq!(super::table_at(row, 550.0), Some(go.ice));
        assert!(go.ice > 0.95 && go.ice < 1.0, "{}", go.ice);
    }
}
