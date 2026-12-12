//! What stains a world's surface (TRUE4, third audit R15 and R16): the
//! coatings that give a ground its colour over the rock or ice beneath, each a
//! process strength read off the world's own air, water, light and heat, never
//! a class gate (processes, not classes). The colour itself comes from each
//! stain's data-sheet optics in the renderer (sheet-optics.ts); this names the
//! material and how much of the surface it coats.
//!
//! 1. **Oxidised iron.** Iron in surface rock rusts where it meets liquid
//!    water, or an oxidising air: free oxygen, or carbon dioxide and water
//!    vapour that sunlight splits into oxidants (Mars's dust is coated in
//!    nanophase ferric oxide this way; Bibring et al. 2006, Science 312, 400;
//!    Morris et al. 2000, JGR 105, 1757). Reducing gases (methane, hydrogen)
//!    in the air cancel it. Rock worlds only. How red fully rusted ground
//!    goes follows the iron its rock holds (`sse.surface.rust_iron_share`):
//!    the iron the core did not take, against the measured rusty soil whose
//!    optics colour the stain (PQ6). A big core leaves little iron, so the
//!    ground goes tan or orange; a small core leaves a lot, so it goes red.
//! 2. **Tholin.** Methane in the air or on the ground, broken by ultraviolet
//!    and charged particles, builds red-brown organics that settle out (Khare
//!    et al. 1984; Grundy et al. 2016, Science 351, aad9189 on Pluto). The
//!    dose is the methane's partial pressure times the starlight times age.
//! 3. **Sulphur and SO₂ frost.** A dry world whose heat flow is high enough
//!    to keep volcanoes going paints itself with sulphur and freezes SO₂ gas
//!    (Io: Carlson et al. 2007, Io after Galileo, ch. 9). Strength from the
//!    heat flow over a reference flow, on a world without oceans.
//! 4. **Frost.** The climate's own exchange of a volatile (sse-climate
//!    exchange.rs): the share of the surface whose bands hold its ice all
//!    year, at least a millimetre deep.
//!
//! Each rate constant is a calibration and is in the fudge register.

use crate::{Body, SurfaceEnvelope};
use serde::{Deserialize, Serialize};
use sse_core::math as m;

pub const STAINS_VERSION: &str = "surface-stains-v3";

/// Oxidising partial pressure, bar, that rusts a surface in a billion years
/// (calibrated: Mars's 6 mbar of CO2 over 4 Gyr leaves its dust fully
/// oxidised, a world with none leaves none). Fudge register.
pub const OXIDISE_BAR_GYR: f64 = 1e-3;
/// Years of standing water, Gyr, that rust a surface (calibrated). Fudge register.
pub const OXIDISE_WET_GYR: f64 = 0.1;
/// Methane partial pressure, bar, times starlight, W/m², that coats a surface
/// in tholin in a billion years (calibrated so Pluto's 50 nbar under 0.9 W/m²
/// stains most of it and Triton's few nbar a little). Fudge register.
pub const THOLIN_BAR_W_GYR: f64 = 3e-8;
/// Methane to oxidant ratio (CH4 over CO2 plus O2) at which organic haze
/// forms at half its yield: Trainer et al. 2006, PNAS 103, 18035, find haze
/// from CH4/CO2 of about 0.1 upward in laboratory early-Earth air. Oxygen is
/// counted with CO2 as an oxidant (fudge register), so Earth's trace methane
/// makes no tholin.
pub const THOLIN_MIN_CH4_PER_OX: f64 = 0.1;
/// How sharply the haze's yield rises through that ratio: the yield is
/// r^n / (r^n + 0.1^n). Authored (fudge register): Trainer et al. see haze
/// appear over a factor of a few in the ratio, not at one value.
pub const THOLIN_HILL: f64 = 4.0;

/// Share of the full tholin yield an air gives, 0 to 1, from its methane and
/// oxidant (CO2 plus O2) mixing ratios: 1 with no oxidant, half at
/// [`THOLIN_MIN_CH4_PER_OX`].
pub fn haze_yield(ch4: f64, oxidant: f64) -> f64 {
    if oxidant <= 0.0 {
        return 1.0;
    }
    if ch4 <= 0.0 {
        return 0.0;
    }
    let x = m::pow(ch4 / (THOLIN_MIN_CH4_PER_OX * oxidant), THOLIN_HILL);
    x / (1.0 + x)
}
/// Heat flow, W/m², at which a dry world's volcanism coats half of it with
/// sulphur (Io's 2 to 3 W/m² coats nearly all; Veeder et al. 2012). Fudge register.
pub const SULPHUR_HALF_W_M2: f64 = 0.5;
/// Below this share a stain is not reported.
pub const STAIN_FLOOR: f64 = 0.02;
/// Ice a band must hold all year to count as frosted, kg/m² (a millimetre).
pub const FROST_KG_M2: f64 = 1.0;

/// The data-sheet row whose measured optics colour rust (PQ6): the MMS-2
/// simulant, the one of three Mars analogs whose reflectance matches the
/// Martian regolith seen from orbit (Martikainen et al. 2023, section 5.3;
/// MGS-1, used before, is grey, their section 2). One measured soil stands
/// for every rusted world (fudge register).
pub const RUST_ROW: &str = "mms-2";

/// FeO's share of a world's rock by mass and how strongly its fully rusted
/// ground takes the rust row's colour (0 to 1), from its core's share of
/// the rock and metal: the `sse.surface.rust_iron_share` block.
pub fn rust_iron(core_mass_fraction: f64) -> (f64, f64) {
    // Atomic weights from the sheet in force, kg/mol (FeO is one iron and one oxygen).
    let aw = |id: &str| {
        sse_physics::row("elements", id)
            .and_then(|r| sse_physics::row_number(&r, &["atomic_weight"]))
            .expect("the sheet has the element's atomic weight")
            / 1000.0
    };
    let (fe, o) = (aw("fe"), aw("o"));
    let out = sse_physics::run(
        "sse.surface.rust_iron_share",
        &[core_mass_fraction.clamp(0.0, 1.0), fe, fe + o],
    )
    .expect("rust iron block");
    (out[0], out[1])
}

/// One stain on a world's surface.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Stain {
    /// What it is: "ferric-oxide", "tholin", "sulphur", "frost".
    pub kind: String,
    /// The data-sheet row its colour comes from (a mixture or substance id).
    pub material_id: String,
    /// 0 to 1: the share of the surface it coats (frost), or how thoroughly
    /// it coats the ground it reaches (the rest).
    pub share: f64,
    /// PQ19: the share it keeps on bare rock the wind sweeps clean of dust,
    /// when that differs from `share`: a stain the air lays on fine dust
    /// shows where the dust mantle lies (tiles' `dust`) and fades to this on
    /// swept rock. None: the same everywhere.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bare_share: Option<f64>,
    /// L5: the tile channel that says where it lies, sample by sample (0 to
    /// 255 of full cover), for a stain laid in places rather than all over:
    /// a plume's deposit ring (`plume_s`, `plume_so2`). `share` is then the
    /// share of the world it reaches. None: everywhere at `share`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub channel: Option<String>,
    pub why: String,
}

/// What the stains read from the world's climate (the survey's one climate).
pub struct StainInputs<'a> {
    /// Volume mixing ratios of the air's gases, by formula.
    pub gases: &'a std::collections::BTreeMap<String, f64>,
    pub pressure_bar: f64,
    /// Starlight at the world, W/m².
    pub flux_w_m2: f64,
    /// The volatile exchange, when the climate runs one.
    pub exchange: Option<&'a sse_climate::exchange::Exchange>,
    /// Band latitudes, degrees (for the frost's area).
    pub lat_deg: &'a [f64],
    /// The air's make-up is the pack's default mix, not the world's own: then
    /// nothing is read off it (no rust or tholin from a guessed air).
    pub gases_assumed: bool,
}

/// A world's stains, strongest first (none: bare rock or ice).
pub fn stains(b: &Body, env: &SurfaceEnvelope, i: &StainInputs) -> Vec<Stain> {
    let mut out = vec![];
    let age = b.age_gyr.max(0.0);
    let x = |g: &str| {
        if i.gases_assumed {
            0.0
        } else {
            i.gases.get(g).copied().unwrap_or(0.0).max(0.0)
        }
    };
    let rocky = !b.deep_envelope && b.water_fraction < 0.5;
    let q = env
        .timeline
        .last()
        .map(|s| s.heat_flow_w_m2[1])
        .unwrap_or(0.0)
        .max(0.0);
    // 1. Oxidised iron.
    if rocky {
        // Oxygen, and the oxidants sunlight makes from carbon dioxide and water vapour.
        let ox_bar = i.pressure_bar * (x("o2") + x("co2") + x("h2o"));
        let red_bar = i.pressure_bar * (x("ch4") + x("h2"));
        let net_bar = (ox_bar - 4.0 * red_bar).max(0.0);
        let wet_gyr = if b.oceans > 0.0 { age } else { 0.0 };
        let dose = net_bar / OXIDISE_BAR_GYR * age + wet_gyr / OXIDISE_WET_GYR;
        let coat = 1.0 - m::exp(-dose);
        let (feo, strength) = rust_iron(b.core_mass_fraction);
        let share = coat * strength;
        // PQ19: rust from the air forms on fine grains, the dust (Mars's
        // nanophase ferric oxide is in its dust; the dark swept basalt is
        // little altered, Bibring et al. 2006); standing water rusts the
        // rock itself. So on rock the wind keeps swept only water's rust
        // shows.
        let wet_coat = 1.0 - m::exp(-wet_gyr / OXIDISE_WET_GYR);
        let bare = (wet_coat * strength).min(share);
        if share >= STAIN_FLOOR {
            out.push(Stain {
                kind: "ferric-oxide".into(),
                material_id: RUST_ROW.into(),
                share,
                bare_share: (bare < share - 1e-9).then_some(bare),
                channel: None,
                why: format!(
                    "Iron in its rock has rusted: {:.2} mbar of oxidising air{} over {age:.1} Gyr (coating {:.0}%); its rock holds {:.0}% FeO, so the rust shows at {:.0}% of the measured rusty soil's colour{}.",
                    net_bar * 1e3,
                    if wet_gyr > 0.0 { " and standing water" } else { "" },
                    coat * 100.0,
                    feo * 100.0,
                    strength * 100.0,
                    if bare < share - 1e-9 {
                        format!(
                            " where dust lies; the air's rust is on the dust, so rock the wind sweeps clean shows {:.0}%",
                            bare * 100.0
                        )
                    } else {
                        String::new()
                    }
                ),
            });
        }
    }
    // 2. Tholin.
    let ch4_bar = i.pressure_bar * x("ch4");
    let oxidant = x("co2") + x("o2");
    let dose =
        haze_yield(x("ch4"), oxidant) * ch4_bar * i.flux_w_m2.max(0.0) * age / THOLIN_BAR_W_GYR;
    let share = 1.0 - m::exp(-dose);
    if !b.deep_envelope && share >= STAIN_FLOOR {
        out.push(Stain {
            kind: "tholin".into(),
            material_id: "titan-tholin".into(),
            share,
            bare_share: None,
            channel: None,
            why: format!(
                "Methane in its air ({:.3} µbar) broken by {:.2} W/m² of starlight over {age:.1} Gyr has built red-brown tholin (coating {:.0}%).",
                ch4_bar * 1e6,
                i.flux_w_m2,
                share * 100.0
            ),
        });
    }
    // 3. Sulphur on a hot, dry world.
    if rocky && b.oceans <= 0.0 && q > 0.0 {
        let share = q / (q + SULPHUR_HALF_W_M2);
        let s = share * share;
        if s >= STAIN_FLOOR {
            out.push(Stain {
                kind: "sulphur".into(),
                material_id: "sulfur".into(),
                share: s,
                // L5: the coat settles from plumes onto older ground; new
                // lava in the vents (tiles' mantle 0) has none yet.
                bare_share: Some(0.0),
                channel: None,
                why: format!(
                    "Its heat flow of {q:.2} W/m² keeps dry volcanoes going that paint it with sulphur (coating {:.0}%); the newest lava in its vents is not coated yet.",
                    s * 100.0
                ),
            });
        }
    }
    // 4. Frost from the climate's exchange.
    if let Some(ex) = i.exchange {
        let (mut iced, mut all) = (0.0, 0.0);
        for (k, lat) in i.lat_deg.iter().enumerate() {
            let w = m::cos(lat.to_radians()).max(0.0);
            all += w;
            let ice = ex.ice_mean_kg_m2.get(k).copied().unwrap_or(0.0);
            if ex.perennial.get(k).copied().unwrap_or(false) && ice >= FROST_KG_M2 {
                iced += w;
            }
        }
        let share = if all > 0.0 { iced / all } else { 0.0 };
        if share >= STAIN_FLOOR {
            out.push(Stain {
                kind: "frost".into(),
                material_id: ex.gas.clone(),
                share,
                bare_share: None,
                channel: None,
                why: format!(
                    "{} frost lies all year over {:.0}% of it (the climate's exchange).",
                    ex.name,
                    share * 100.0
                ),
            });
        }
    }
    out.sort_by(|a, b| b.share.total_cmp(&a.share));
    out
}

/// A world's stains from its surveyed atlas (the one climate's air, light and
/// exchange), or none when the atlas has no layers (no ground).
pub fn stains_of(b: &Body, env: &SurfaceEnvelope, atlas: &crate::atlas::Atlas) -> Vec<Stain> {
    let Some(l) = atlas.layers() else {
        return vec![];
    };
    let k = &l.climate.world.climate;
    let mut out = stains(
        b,
        env,
        &StainInputs {
            gases: &k.conditions.gases,
            pressure_bar: k.conditions.pressure_bar,
            flux_w_m2: k.conditions.flux_w_m2,
            exchange: k.exchange.as_ref(),
            lat_deg: &k.lat_deg,
            gases_assumed: l
                .climate
                .world
                .assumed
                .iter()
                .any(|a| a.contains("default mix")),
        },
    );
    if let Some(v) = atlas.vents() {
        out.extend(plume_stains(v, env.reference_radius_m));
    }
    out
}

/// L5: the deposits active plumes lay round their vents (`vents.rs`): red
/// short-chain sulphur where Pele-type plumes fall (S2 condensing,
/// Spencer et al. 2000), white SO2 frost where Prometheus-type plumes fall
/// (McEwen and Soderblom 1983). Laid in places by the tiles' `plume_s` and
/// `plume_so2` channels; each stain's share is the part of the world inside
/// its rings.
pub fn plume_stains(v: &crate::vents::Vents, radius_m: f64) -> Vec<Stain> {
    let mut out = vec![];
    for (kind, row, channel, what) in [
        (
            "pele",
            "sulfur-short-chain",
            "plume_s",
            "red sulphur its Pele-type plumes lay",
        ),
        (
            "prometheus",
            "so2-frost",
            "plume_so2",
            "SO₂ frost its Prometheus-type plumes lay",
        ),
    ] {
        let rings: Vec<&crate::vents::Vent> = v
            .vents
            .iter()
            .filter(|x| x.kind == kind && x.ring_radius_m > 0.0)
            .collect();
        if rings.is_empty() || radius_m <= 0.0 {
            continue;
        }
        // The cap inside each ring, as a share of the sphere: (1 − cos θ) / 2.
        let share = rings
            .iter()
            .map(|x| 0.5 * (1.0 - m::cos((x.ring_radius_m / radius_m).min(m::PI))))
            .sum::<f64>()
            .min(1.0);
        out.push(Stain {
            kind: format!("plume-{}", if kind == "pele" { "sulphur" } else { "frost" }),
            material_id: row.into(),
            share,
            bare_share: None,
            channel: Some(channel.into()),
            why: format!(
                "{} vents ring the ground with the {what} ({:.0}% of it lies inside their rings); new lava on the vents' floors is not coated yet.",
                rings.len(),
                share * 100.0
            ),
        });
    }
    out
}

#[cfg(test)]
#[path = "stains_tests.rs"]
mod tests;
