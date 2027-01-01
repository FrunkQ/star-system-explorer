//! VE3: one eruption for every liquid and ice, whatever heats it. What starts
//! a vent is one of three flows, each publishing the same things of its gas
//! and its grains under its own name: `sse.base.eruption-lava` (a volcano's lava, `vents.rs`),
//! `sse.base.eruption-ocean` (a sea under cracked ice, `plumes.rs`) and
//! `sse.base.eruption-sunlit` (ice warmed by sunlight, here). What comes of it
//! is one flow for all of them, `sse.base.eruption`: how fast the gas leaves,
//! whether the air stops it, how high it stands, where it lands and how its
//! dust catches the light. `sse.base.eruption-spell` says when it throws.
//!
//! Sunlit geysers (Triton; Soderblom et al. 1990, Brown et al. 1990): where a
//! world's air is the breath of its own ice (`frozen_air.rs`), sunlight that
//! gets through a clear layer of that ice warms the ground under it until the
//! ice's own vapour breaks out. That the Sun drives Triton's is the favoured
//! reading, not proven (Hofgartner et al. 2021, doi:10.1016/j.icarus.2021.114835).
//! Nothing here reads a world's name.

use crate::atlas::Atlas;
use crate::place_hash::{fold, unit};
use crate::vents::Spell;
use sse_climate::conditions::Conditions;
use sse_climate::ebm;
use sse_core::{math as m, sphere};
use sse_physics::starts::{self, Run, VENT_WORKED};
use std::collections::BTreeMap;

const SPELL: &str = "surface.eruption-spell";

/// What each way of starting says of its gas and grains, by the names the
/// plume's flow takes them by.
const SAYS: [&str; 11] = [
    "style",
    "gas_temperature",
    "held_pressure",
    "gas_in_jet",
    "gas_flow",
    "dust_share",
    "grain_radius",
    "grain_bends",
    "grain_density",
    "grain_lag",
    "cone",
];

/// The ways a vent starts: each flow publishes under its own name.
pub const BY_LAVA: &str = "lava_vent";
pub const BY_SEA: &str = "sea_vent";
pub const BY_SUN: &str = "sunlit_vent";

/// What a vent throws, before anything stands over it.
#[derive(Clone, Debug)]
pub struct Source {
    given: BTreeMap<String, f64>,
    pub style: f64,
    pub gas_kg_s: f64,
    /// Radians from straight up, and the share of light a grain throws on.
    pub cone: f64,
    pub whiteness: f64,
}

impl Source {
    /// From the flow that started it, one of [`BY_LAVA`], [`BY_SEA`] and
    /// [`BY_SUN`]; None where it lacks something.
    pub fn of(run: &Run, way: &str) -> Option<Source> {
        let of = |k: &str| {
            run.published(&format!("{way}.{k}"))
                .filter(|x| x.is_finite())
        };
        let given: BTreeMap<String, f64> = (SAYS.iter())
            .map(|k| Some((k.to_string(), of(k)?)))
            .collect::<Option<_>>()?;
        Some(Source {
            style: given["style"],
            gas_kg_s: given["gas_flow"],
            cone: given["cone"],
            whiteness: of("whiteness")?,
            given,
        })
    }
}

/// The world over the vent.
#[derive(Clone, Copy, Debug)]
pub struct Over {
    pub radius_m: f64,
    pub gravity_m_s2: f64,
    pub pressure_pa: f64,
    pub air_k: f64,
    /// The air's mean molar mass, kg/mol.
    pub air_molar_kg: f64,
}

/// What stands over a vent: the flow `sse.base.eruption`'s answers.
#[derive(Clone, Copy, PartialEq, Debug, Default)]
pub struct Plume {
    pub height_m: f64,
    /// How far out it lands, or how wide it has grown where the air holds it.
    pub ring_m: f64,
    pub flight_s: f64,
    /// The air holds it up and the wind takes it.
    pub adrift: bool,
    /// The gas alone into nothing, the jet as it leaves, and its grains, m/s.
    pub gas_m_s: f64,
    pub jet_m_s: f64,
    pub dust_m_s: f64,
    pub dust_kg: f64,
    pub veil: [f64; 3],
    /// How strongly its grains throw light onward, 0 to 1.
    pub onward: f64,
}

/// What a source throws into the sky over it, its gas `molar_kg` a mole; None
/// where it throws nothing.
pub fn plume(s: &Source, molar_kg: f64, w: &Over) -> Option<Plume> {
    let n_a = sse_physics::constant_or_base("N_A")?;
    let mut given = s.given.clone();
    for (k, v) in [
        ("molar_mass", molar_kg),
        ("air_temperature", w.air_k.max(1.0)),
        ("air_molecule", w.air_molar_kg.max(1e-3) / n_a),
        ("gravity", w.gravity_m_s2),
        ("pressure", w.pressure_pa.max(0.0)),
        ("radius", w.radius_m),
    ] {
        given.insert(k.into(), v);
    }
    let flow = starts::base("surface.eruption", VENT_WORKED, "eruption.plume_height");
    let run = flow.run(&given, &[], "").ok()?;
    let height_m = run.published("eruption.plume_height")?;
    let n = |k: &str| run.published(k).filter(|x| x.is_finite()).unwrap_or(0.0);
    Some(Plume {
        height_m: if height_m.is_finite() { height_m } else { 0.0 },
        ring_m: n("eruption.plume_ring"),
        flight_s: n("eruption.flight_time"),
        adrift: n("eruption.adrift") > 0.5,
        gas_m_s: n("plume.gas_speed"),
        jet_m_s: n("surface.vent_gas_speed"),
        dust_m_s: n("eruption.dust_speed"),
        dust_kg: n("eruption.dust_aloft"),
        veil: ["red", "green", "blue"].map(|c| n(&format!("eruption.veil_{c}"))),
        onward: n("eruption.onward"),
    })
}

/// Whether a vent of this style throws `from_present_s` seconds after the
/// universe's present, in spells of `spell_s`, its round begun at `round` (0
/// to 1); None where its flow gives nothing.
pub fn spell(from_present_s: f64, spell_s: f64, round: f64, style: f64, id: &str) -> Option<Spell> {
    let flow = starts::base(SPELL, VENT_WORKED, "eruption.throwing");
    let given = [
        ("date", from_present_s),
        ("spell", spell_s.max(1.0)),
        ("round_draw", round),
        ("style", style),
    ];
    let given = given.map(|(k, v)| (k.to_string(), v)).into();
    let run = flow.run(&given, &[], id).ok()?;
    Some(Spell {
        throwing: run.published("eruption.throwing")? > 0.5,
        since_s: run.published("eruption.since")?,
        until_s: run.published("eruption.until")?,
    })
}

/// A vent of cold gas: one jet of an ice moon's sea, or one sunlit geyser.
#[derive(Clone, Debug)]
pub struct ColdVent {
    pub id: String,
    /// `ocean` or `sunlit`.
    pub kind: &'static str,
    pub dir: [f64; 3],
    pub source: Source,
    pub plume: Plume,
    /// Whether it throws at the date, since when and until when; None for a
    /// vent that never rests.
    pub spell: Option<Spell>,
    /// How much warmer the ground under its ice is, K (sunlit).
    pub warming_k: f64,
}

/// How many jets a sea's vents are drawn as, along how many cracks.
/// Cassini told about a hundred apart along four (Porco et al. 2014,
/// doi:10.1088/0004-6256/148/3/45); these each stand for several.
const JETS: u32 = 16;
const CRACKS: u32 = 4;
/// Half a crack's length and the way from one to the next, as shares of the
/// angle the focused heat reaches (Enceladus: 130 km long, 35 km apart).
const CRACK_HALF: f64 = 0.36;
const CRACK_APART: f64 = 0.19;
/// How uneven the jets are: the strongest over the weakest.
const JET_RANGE: f64 = 4.0;

/// The jets of a world's sea ([`crate::plumes::plumes`]): its one plume
/// shared out along its cracks.
// plumbing: lays the jets along lines round the pole and shares the plume out.
pub fn sea_jets(p: &crate::plumes::Plumes, work: &crate::plumes::Work, body: u32) -> Vec<ColdVent> {
    let draw = |k: u32, n: u32| unit(fold(body, &[u32::from_be_bytes(*b"JETS"), k, n]));
    let cap = p.cap_deg * m::PI / 180.0;
    let turn = m::TAU * draw(0, 9);
    let share: Vec<f64> = (0..JETS).map(|k| m::pow(JET_RANGE, draw(k, 2))).collect();
    let all: f64 = share.iter().sum();
    (0..JETS)
        .map(|k| {
            let crack = k % CRACKS;
            let x = (crack as f64 - (CRACKS - 1) as f64 / 2.0) * CRACK_APART * cap;
            // Evenly along the crack, each moved within its own stretch.
            let n = (JETS / CRACKS) as f64;
            let y = (2.0 * ((k / CRACKS) as f64 + draw(k, 1)) / n - 1.0) * CRACK_HALF * cap;
            let (s, c) = (m::sin(turn), m::cos(turn));
            let (x, y) = (x * c - y * s, x * s + y * c);
            let off = m::sqrt(x * x + y * y);
            let k_in = if off > 0.0 { m::sin(off) / off } else { 1.0 };
            let part = share[k as usize] / all;
            let mut source = work.source.clone();
            source.gas_kg_s *= part;
            let mut plume = work.plume;
            plume.dust_kg *= part;
            plume.veil = plume.veil.map(|v| v * part);
            ColdVent {
                id: format!("jet@{crack}.{}", k / CRACKS),
                kind: "ocean",
                dir: [x * k_in, y * k_in, p.pole as f64 * m::cos(off)],
                source,
                plume,
                spell: None,
                warming_k: 0.0,
            }
        })
        .collect()
}

/// How far apart the places are where a vent might open, m: about as far as
/// two of the widest patches that can feed one. With [`SPELL_YR`]'s long rests
/// some hundred places lie on Triton's sunlit ice and a few throw at once:
/// Voyager saw about 120 dark streaks laid by old plumes and two to four
/// throwing (Smith et al. 1989, Hansen et al. 1990,
/// doi:10.1126/science.250.4979.421), a year or more each (Soderblom et al. 1990).
const APART_M: f64 = 4.0e4;
const MOST_PLACES: f64 = 60_000.0;
const SPELL_YR: f64 = 5.0;
/// The style sunlight's flow publishes (`eruption.style`).
const SUNLIT: f64 = 4.0;
/// Bands of latitude the Sun's reach is asked in before any place is.
const BANDS: usize = 180;
/// The floor's level of ground a place's height is read at.
pub const GROUND_LEVEL: u8 = 4;

/// What sunlight throws out of a world's ice `from_present_s` seconds after
/// the universe's present: every place that throws then, and those that start
/// or stop within `soon_s` of it (the ground under the rest is not read). `mean_anomaly`: where the world is in
/// its year (none: an equinox); `turned`: its map's north is the other end of
/// the axis its climate counts from (a world whose named north spins it
/// backwards).
// plumbing: lays the places out, asks the blocks of each, and keeps those that throw.
pub fn sunlit(
    s: &crate::SurfaceSettings,
    a: &Atlas,
    c: &Conditions,
    mean_anomaly: Option<f64>,
    turned: bool,
    body: u32,
    [from_present_s, soon_s]: [f64; 2],
) -> Vec<ColdVent> {
    let (Some(fa), Some((gas, frost_k))) = (a.frozen_air(), ebm::main_gas_freezes(&s.climate, c))
    else {
        return vec![];
    };
    let (decl, near) = mean_anomaly.map_or((0.0, 1.0), |x| {
        let p = ebm::year_phase_at(c, x);
        let decl = ebm::declination_deg(c, p);
        (if turned { -decl } else { decl }, ebm::orbit_at(c, p).1)
    });
    // The heat that turns this ice to gas, from its own vapour curve.
    let boil = sse_reference::sublimation_latent_j_mol(&gas.phases, frost_k)
        .map_or(gas.latent_j_kg, |l| l / gas.molar_kg);
    let flow = starts::base("surface.eruption-sunlit", VENT_WORKED, "eruption.warming");
    let over = Over {
        radius_m: a.radius_m,
        gravity_m_s2: c.gravity_m_s2,
        pressure_pa: c.pressure_bar.max(0.0) * 1.0e5,
        air_k: c.t_surface_k,
        air_molar_kg: c.mean_molar_kg,
    };
    let draw = |k: u32, n: u32| unit(fold(body, &[u32::from_be_bytes(*b"GEYS"), k, n]));
    let sun = |lat: f64| ebm::insolation(c.flux_w_m2 * near, lat, decl).max(0.0);
    // What sunlight at a latitude throws out of ice this deep.
    let throw = |lat: f64, ice_m: f64, draw: f64| {
        let given = [
            ("sunlight", sun(lat)),
            ("ice_depth", ice_m),
            ("ice_temperature", frost_k),
            ("boil_heat", boil),
            ("molar_mass", gas.molar_kg),
            ("pressure", over.pressure_pa),
            ("catch_draw", draw),
        ];
        let given = given.map(|(k, v)| (k.to_string(), v)).into();
        let run = flow.run(&given, &[], "").ok()?;
        let warming_k = run.published("eruption.warming")?;
        Some((
            Source::of(&run, BY_SUN).filter(|s| s.style > 0.0)?,
            warming_k,
        ))
    };
    // Most latitudes get too little sunlight however deep their ice: no
    // ground is read there.
    let band = |lat: f64| (((lat + 90.0) / 180.0 * BANDS as f64) as usize).min(BANDS - 1);
    let reached: Vec<bool> = (0..BANDS)
        .map(|k| {
            let lat = (k as f64 + 0.5) * 180.0 / BANDS as f64 - 90.0;
            throw(lat, 1.0e3, 0.5).is_some()
        })
        .collect();
    let area = 4.0 * m::PI * over.radius_m * over.radius_m;
    let places = (area / (APART_M * APART_M)).min(MOST_PLACES) as u32;
    (0..places)
        .filter_map(|k| {
            let z = 2.0 * draw(k, 0) - 1.0;
            let (r, lon) = (m::sqrt(1.0 - z * z), m::TAU * draw(k, 1));
            let dir = [r * m::cos(lon), r * m::sin(lon), z];
            let lat = sphere::lat_lon(dir).0;
            if !reached[band(lat)] {
                return None;
            }
            let id = format!("geyser@{k}");
            let spell_s = SPELL_YR * crate::creep::YR_S;
            // (Noted once for the world, not for each of thousands of places.)
            let spell = spell(from_present_s, spell_s, draw(k, 3), SUNLIT, "")?;
            if !spell.throwing && spell.since_s.min(spell.until_s) > soon_s {
                return None;
            }
            let deep = fa.ice_kg_m2(dir, a.height_at(dir, GROUND_LEVEL), a.seen_rough(dir));
            if deep <= 0.0 {
                return None;
            }
            let (source, warming_k) = throw(lat, deep / gas.condensed_kg_m3, draw(k, 2))?;
            let plume = plume(&source, gas.molar_kg, &over).filter(|p| p.height_m > 0.0)?;
            Some(ColdVent {
                id,
                kind: "sunlit",
                dir,
                source,
                plume,
                spell: Some(spell),
                warming_k,
            })
        })
        .collect()
}

#[cfg(test)]
#[path = "eruption_tests.rs"]
mod tests;
