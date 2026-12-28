//! L5: a world's active volcanic vents and the plumes they throw (Io's
//! hot spots, Pele and Prometheus), drawn from the heat the world's interior
//! carries out by eruption, never by its name or class (processes, not
//! classes). Each vent is a level row of the one collapse engine (`vent` in
//! `packs/base-surface/levels.json`, plug-in `surface.vents.heat`): drawn on
//! demand, kept as a record once named, visited, scanned or edited, and read
//! back from then on.
//!
//! The chain, each link a number the card and the picture can show:
//! 1. **The budget.** The heat the interior loses through erupted lava at the
//!    date (`CoreStep::heat_erupted`, W/m²) over the whole surface. A world
//!    that conducts its heat away (the Moon now, Mars) has no budget and no
//!    vents; a heat-pipe world (Io: 1.77 W/m², about 7e13 W) has hundreds.
//! 2. **The vents.** Places on a cube-face grid (the key `[face, i, j]`), each
//!    with a power from a truncated power law (a few large lava lakes carry a
//!    large share; Loki is about a tenth of Io's), taken until their powers
//!    add up to the budget. Everything a vent is comes from its own place
//!    hash, so a vent is the same whichever was looked at first.
//! 3. **What its gas does.** Where the erupted gas is sulphurous (a dry rock
//!    world, the same test as the sulphur stain), a powerful vent degasses at
//!    the vent like Pele (S2 and SO2 from the magma, about 1 km/s, a red ring
//!    of short-chain sulphur); a weaker one may push lava over SO2 frost and
//!    boil it like Prometheus (about 0.5 km/s, a white ring of new frost),
//!    where frost can lie (McEwen and Soderblom 1983). The rest are quiet.
//! 4. **How high and how far.** The gas flies ballistically where its own
//!    ram pressure beats the air's on the way up (a thick air stifles it): it
//!    rises h = R v² / (v_esc² − v²) and lands as far as 2R asin(ν / (2 − ν)),
//!    ν = v² R / GM (the longest range on a sphere; v²/g on flat ground). The
//!    deposit piles up in a ring there (the canopy's fall-back), thinner
//!    inside it.
//! 5. **Its floor.** An active patera's floor radiates its power at the mean
//!    flux of a foundering lava lake's crust, so its radius is √(P / πF):
//!    Loki at 1e13 W is about 100 km, a 1e10 W vent about 3 km. The floor is
//!    new lava, uncoated.
//!
//! Each constant is in the pack (`vents` in base-surface) with its source and
//! a fudge register row.

use crate::atlas::{direction, face_of};
use crate::place_hash::{fold, unit};
use serde::{Deserialize, Serialize};
use sse_core::draw::{Draws, Seed, Stream};
use sse_core::math as m;
use sse_core::Address;

pub const VENTS_VERSION: &str = "surface-vents-v1";

/// The place32 salt of the vent level's key (`levels.json`).
pub const SALT: &str = "VENT";

/// The kinds a vent is, as `vent.kind` records them.
pub const KINDS: [&str; 3] = ["pele", "prometheus", "quiet"];

/// The vents' settings, from the pack's `vents` block (base-surface). A stack
/// without one draws no vents ([`VentSettings::off`]).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct VentSettings {
    /// Grid cells along a cube face's side: the key of every vent.
    pub grid: u32,
    /// Smallest and largest vent power, W.
    pub power_w: [f64; 2],
    /// Cumulative power law exponent: N(>P) ∝ P^(−slope).
    pub power_slope: f64,
    /// Power at which half of the vents on a sulphurous world degas at the
    /// vent (Pele type), W.
    pub pele_half_w: f64,
    /// Share of the other vents whose flows boil frost into a plume.
    pub flow_plume_share: f64,
    /// Ground colder than this keeps SO2 frost for a flow to boil, K.
    pub frost_below_k: f64,
    /// Gas speeds at the vent, m/s: Pele type and Prometheus type.
    pub pele_speed_m_s: f64,
    pub prometheus_speed_m_s: f64,
    /// Mean flux an active patera floor radiates, W/m².
    pub floor_flux_w_m2: f64,
    /// Heat a kilogram of erupted lava gives up, J/kg, and the gas share of
    /// its mass (the plume's mass flux, for the air test).
    pub lava_j_kg: f64,
    pub gas_share: f64,
    /// Median life of a vent's activity, years, by kind, and the log-normal
    /// sigma.
    pub life_median_yr: [f64; 3],
    pub life_sigma: f64,
    /// The ring's width (sigma) over its radius, and the deposit inside it
    /// over the ring's peak.
    pub ring_width: f64,
    pub ring_fill: f64,
    /// Most vents a world holds, and candidate places tried per vent.
    pub max_vents: u32,
    pub tries_per_vent: u32,
}

impl VentSettings {
    /// No vents at all: what a stack without a `vents` block reads.
    pub fn off() -> Self {
        VentSettings {
            grid: 1,
            power_w: [0.0, 0.0],
            power_slope: 1.0,
            pele_half_w: 0.0,
            flow_plume_share: 0.0,
            frost_below_k: 0.0,
            pele_speed_m_s: 0.0,
            prometheus_speed_m_s: 0.0,
            floor_flux_w_m2: 1.0,
            lava_j_kg: 1.0,
            gas_share: 0.0,
            life_median_yr: [0.0; 3],
            life_sigma: 0.0,
            ring_width: 0.0,
            ring_fill: 0.0,
            max_vents: 0,
            tries_per_vent: 0,
        }
    }
}

/// What the vents read from the world.
#[derive(Clone, Copy, Debug)]
pub struct VentInputs {
    pub radius_m: f64,
    pub gravity_m_s2: f64,
    /// Heat lost through erupted lava at the date, W/m² of surface.
    pub erupted_w_m2: f64,
    /// The erupted gas is sulphurous: a dry rock world.
    pub sulphurous: bool,
    pub t_surface_k: f64,
    /// The air at the ground: pressure, Pa, and mean molar mass, kg/mol.
    pub pressure_pa: f64,
    pub air_molar_kg: f64,
}

/// What the vents read off a world at `epoch_gyr` (its age): its size, the
/// heat it erupts then (the core history's step), whether its gas is
/// sulphurous (a dry rock world, as the sulphur stain reads it) and the air
/// at its ground (the one climate's conditions).
pub fn inputs(
    b: &crate::Body,
    env: &crate::SurfaceEnvelope,
    c: &sse_climate::conditions::Conditions,
    epoch_gyr: f64,
) -> VentInputs {
    VentInputs {
        radius_m: env.reference_radius_m,
        gravity_m_s2: env.gravity_m_s2,
        erupted_w_m2: env
            .core
            .as_ref()
            .map_or(0.0, |h| read_at(h, epoch_gyr, |x| x.heat_erupted)),
        sulphurous: !b.deep_envelope && b.water_fraction < 0.5 && b.oceans <= 0.0,
        t_surface_k: c.t_surface_k,
        pressure_pa: c.pressure_bar.max(0.0) * 1.0e5,
        air_molar_kg: c.mean_molar_kg,
    }
}

/// A figure of the core history at `t_gyr`, read between its steps.
pub fn read_at(
    h: &crate::core::CoreHistory,
    t_gyr: f64,
    of: impl Fn(&crate::core::CoreStep) -> f64,
) -> f64 {
    let st = &h.steps;
    match st.iter().position(|x| x.t_gyr >= t_gyr) {
        None => st.last().map_or(0.0, of),
        Some(0) => of(&st[0]),
        Some(k) => {
            let (a, b) = (&st[k - 1], &st[k]);
            let f = ((t_gyr - a.t_gyr) / (b.t_gyr - a.t_gyr).max(1e-12)).clamp(0.0, 1.0);
            of(a) + f * (of(b) - of(a))
        }
    }
    .max(0.0)
}

/// How fast melt builds up a world's crust when it is `age_s` seconds old,
/// and how fast the lava that gets out alone does, m/s.
pub fn melt_m_s(h: &crate::core::CoreHistory, age_s: f64) -> [f64; 2] {
    let at = |of: fn(&crate::core::CoreStep) -> f64| {
        // The history counts metres in a million years.
        read_at(h, age_s / crate::GYR_S, of) / (crate::GYR_S / 1000.0)
    };
    [at(|x| x.melt_made), at(|x| x.melt_erupted)]
}

/// One vent: its key, place and what it does.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Vent {
    /// `vent@{face}.{i}.{j}`, the body child `feature:<id>`.
    pub id: String,
    pub key: [u32; 3],
    pub dir: [f64; 3],
    pub lat_deg: f64,
    pub lon_deg: f64,
    pub power_w: f64,
    /// One of [`KINDS`].
    pub kind: String,
    /// How high its gas rises, m (0: no plume, or the gas escapes).
    pub plume_height_m: f64,
    /// Where its deposit ring lies from the vent, m along the ground (0: none).
    pub ring_radius_m: f64,
    pub patera_radius_m: f64,
    /// How long its activity lasts, years, and how long it has run at the
    /// date read.
    pub life_yr: f64,
    pub age_yr: f64,
    /// Read back from a kept record rather than drawn.
    #[serde(default)]
    pub kept: bool,
}

impl Vent {
    /// How long it has been active and how long it will be in all, s.
    pub fn span_s(&self) -> [f64; 2] {
        [self.age_yr, self.life_yr].map(|y| y * crate::creep::YR_S)
    }
}

/// A kept vent's record, as the kernel reads it back (`vent.*` facts).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct KeptVent {
    pub key: [u32; 3],
    pub power_w: f64,
    pub kind: String,
    pub plume_height_m: f64,
    pub ring_radius_m: f64,
    pub patera_radius_m: f64,
}

/// A world's vents at a date.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Vents {
    /// The heat erupted, W, and what the drawn vents carry of it.
    pub budget_w: f64,
    pub drawn_w: f64,
    pub vents: Vec<Vent>,
    pub why: Vec<String>,
}

fn salt() -> u32 {
    u32::from_be_bytes(*b"VENT")
}

/// The vent's id from its key.
pub fn id_of(key: [u32; 3]) -> String {
    format!("vent@{}.{}.{}", key[0], key[1], key[2])
}

/// The key in a vent id (`vent@f.i.j`), if it is one.
pub fn key_of(id: &str) -> Option<[u32; 3]> {
    let rest = id.strip_prefix("vent@")?;
    let p: Vec<u32> = rest
        .split('.')
        .map(|x| x.parse().ok())
        .collect::<Option<_>>()?;
    (p.len() == 3 && p[0] < 6).then(|| [p[0], p[1], p[2]])
}

/// A unit number of the vent's own place hash, for draw `n`.
fn draw(body: u32, key: [u32; 3], n: u32) -> f64 {
    unit(fold(body, &[salt(), key[0], key[1], key[2], n]))
}

/// The vent's place: inside its cell, where its own hash puts it.
/// (`b`: the world's place seed).
pub fn place(s: &VentSettings, b: u32, key: [u32; 3]) -> [f64; 3] {
    let g = s.grid.max(1) as f64;
    let u = -1.0 + 2.0 * (key[1] as f64 + draw(b, key, 0)) / g;
    let v = -1.0 + 2.0 * (key[2] as f64 + draw(b, key, 1)) / g;
    direction(key[0] as u8, u.clamp(-1.0, 1.0), v.clamp(-1.0, 1.0))
}

/// The gas's flight: whether it flies through the air (its ram pressure
/// against the air's, at the height where the air presses hardest relative to
/// the spreading plume), how high it rises and where it lands, m.
fn flight(i: &VentInputs, s: &VentSettings, power_w: f64, v: f64) -> (bool, f64, f64) {
    let r = i.radius_m;
    if r <= 0.0 || i.gravity_m_s2 <= 0.0 || v <= 0.0 {
        return (false, 0.0, 0.0);
    }
    // RB5: the air's push against the plume's own (`sse.surface.plume_stifling`),
    // where there is air at all.
    let mdot = s.gas_share * power_w / s.lava_j_kg.max(1.0);
    if i.pressure_pa > 0.0 {
        let n_a = sse_physics::constant_or_base("N_A").expect("the sheet's Avogadro number");
        let molecule = i.air_molar_kg.max(1e-3) / n_a;
        let stifled = sse_physics::run(
            "sse.air.scale_height",
            &[i.t_surface_k.max(1.0), molecule, i.gravity_m_s2],
        )
        .and_then(|h| {
            sse_physics::run(
                "sse.surface.plume_stifling",
                &[i.pressure_pa, h[0], mdot, v],
            )
        })
        .map_or(true, |x| x[0] >= 1.0);
        if stifled {
            return (false, 0.0, 0.0);
        }
    }
    // Its flight (`sse.surface.plume_flight`): no height and no ring where it
    // escapes (a torus along the orbit).
    match sse_physics::run("sse.surface.plume_flight", &[v, r, i.gravity_m_s2]) {
        Ok(o) => (true, o[0], o[1]),
        Err(_) => (false, 0.0, 0.0),
    }
}

/// A vent's kind and plume from its power and the world.
fn behave(
    s: &VentSettings,
    i: &VentInputs,
    power_w: f64,
    u_kind: f64,
    u_flow: f64,
) -> (String, f64, f64) {
    if !i.sulphurous {
        return ("quiet".into(), 0.0, 0.0);
    }
    let (kind, v) = if u_kind
        < sse_physics::run(
            "sse.surface.vent_degassing_chance",
            &[power_w, s.pele_half_w],
        )
        .map_or(0.0, |v| v[0])
    {
        ("pele", s.pele_speed_m_s)
    } else if i.t_surface_k < s.frost_below_k && u_flow < s.flow_plume_share {
        ("prometheus", s.prometheus_speed_m_s)
    } else {
        return ("quiet".into(), 0.0, 0.0);
    };
    let (flies, h, ring) = flight(i, s, power_w, v);
    if !flies {
        return ("quiet".into(), 0.0, 0.0);
    }
    (kind.into(), h, ring)
}

/// One vent from its key, the world and the upper end of its power law.
fn vent_at(s: &VentSettings, i: &VentInputs, b: u32, key: [u32; 3], hi: f64) -> Vent {
    let (lo, a) = (s.power_w[0], s.power_slope.max(1e-6));
    // RB5: each law is a block; one that refuses gives the least of its kind.
    let run = |id: &str, x: &[f64], or: f64| sse_physics::run(id, x).map_or(or, |v| v[0]);
    let power_w = run("sse.surface.vent_power", &[draw(b, key, 2), lo, hi, a], lo);
    let (kind, plume_height_m, ring_radius_m) =
        behave(s, i, power_w, draw(b, key, 3), draw(b, key, 4));
    let k = KINDS.iter().position(|x| *x == kind).unwrap_or(2);
    // Log-normal life (Box-Muller from two of the vent's draws).
    let (u1, u2) = (draw(b, key, 5).max(1e-12), draw(b, key, 6));
    let z = m::sqrt(-2.0 * m::ln(u1)) * m::cos(m::TAU * u2);
    let life_yr = run(
        "sse.surface.vent_life",
        &[s.life_median_yr[k], s.life_sigma, z],
        0.0,
    );
    let dir = place(s, b, key);
    let (lat_deg, lon_deg) = lat_lon(dir);
    Vent {
        id: id_of(key),
        key,
        dir,
        lat_deg,
        lon_deg,
        power_w,
        kind,
        plume_height_m,
        ring_radius_m,
        patera_radius_m: run(
            "sse.surface.lava_lake_radius",
            &[power_w, s.floor_flux_w_m2.max(1e-9)],
            0.0,
        ),
        life_yr,
        age_yr: draw(b, key, 7) * life_yr,
        kept: false,
    }
}

fn lat_lon(d: [f64; 3]) -> (f64, f64) {
    (
        m::asin(d[2].clamp(-1.0, 1.0)).to_degrees(),
        m::atan2(d[1], d[0]).to_degrees(),
    )
}

/// The grid cell a direction falls in.
pub fn cell_of(s: &VentSettings, d: [f64; 3]) -> [u32; 3] {
    let (f, u, v) = face_of(d);
    let g = s.grid.max(1);
    let c = |x: f64| (m::floor((x + 1.0) * 0.5 * g as f64) as i64).clamp(0, g as i64 - 1) as u32;
    [f as u32, c(u), c(v)]
}

/// A world's vents now: drawn from its erupted heat, with its kept vents
/// read back in place of the drawn ones at the same key (and kept vents the
/// draw no longer makes added).
pub fn vents(
    s: &VentSettings,
    address: &Address,
    seed: &Seed,
    i: &VentInputs,
    kept: &[KeptVent],
) -> Vents {
    // The place lane follows the universe's seed, never its label.
    let body = sse_core::draw::lane32::place_seed(seed, address);
    let r = i.radius_m;
    let budget_w = 4.0 * m::PI * r * r * i.erupted_w_m2.max(0.0);
    let (lo, top) = (s.power_w[0], s.power_w[1]);
    let mut out = Vents {
        budget_w,
        ..Default::default()
    };
    if budget_w >= lo {
        let hi = top.min(budget_w).max(lo);
        let d = Draws::new(
            *seed,
            address.clone(),
            Stream::new("surface.vents.v1").expect("stream name"),
        );
        let mut seen = std::collections::BTreeSet::new();
        let tries = s.max_vents as u64 * s.tries_per_vent.max(1) as u64;
        let mut sum = 0.0;
        for t in 0..tries {
            if budget_w - sum < lo || out.vents.len() >= s.max_vents as usize {
                break;
            }
            let v = [d.normal(3 * t), d.normal(3 * t + 1), d.normal(3 * t + 2)];
            let l = m::sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).max(1e-300);
            let key = cell_of(s, [v[0] / l, v[1] / l, v[2] / l]);
            if !seen.insert(key) {
                continue;
            }
            let vent = vent_at(s, i, body, key, hi);
            // Taken while the heat left can feed it: never more than is
            // erupted, and the smaller vents fill what the large ones leave.
            if sum + vent.power_w <= budget_w {
                sum += vent.power_w;
                out.vents.push(vent);
            }
        }
    }
    for k in kept {
        let dir = place(s, body, k.key);
        let (lat_deg, lon_deg) = lat_lon(dir);
        let at = out.vents.iter().position(|v| v.key == k.key);
        let ran = at.map_or((0.0, 0.0), |p| (out.vents[p].life_yr, out.vents[p].age_yr));
        let v = Vent {
            id: id_of(k.key),
            key: k.key,
            dir,
            lat_deg,
            lon_deg,
            power_w: k.power_w,
            kind: k.kind.clone(),
            plume_height_m: k.plume_height_m,
            ring_radius_m: k.ring_radius_m,
            patera_radius_m: k.patera_radius_m,
            life_yr: ran.0,
            age_yr: ran.1,
            kept: true,
        };
        match at {
            Some(p) => out.vents[p] = v,
            None => out.vents.push(v),
        }
    }
    out.vents.sort_by_key(|a| a.key);
    out.drawn_w = out.vents.iter().map(|v| v.power_w).sum();
    let plumes = |k: &str| {
        out.vents
            .iter()
            .filter(|v| v.kind == k && v.ring_radius_m > 0.0)
            .count()
    };
    if budget_w <= 0.0 {
        out.why
            .push("Its interior loses no heat by eruption now, so it has no active vents.".into());
    } else if out.vents.is_empty() {
        out.why.push(format!(
            "It erupts {:.1e} W, less than the smallest vent counted ({lo:.0e} W).",
            budget_w
        ));
    } else {
        out.why.push(format!(
            "Its interior loses {:.2} W/m² by eruption ({:.1e} W), carried by {} active vents ({:.1e} W drawn).",
            i.erupted_w_m2,
            budget_w,
            out.vents.len(),
            out.drawn_w
        ));
        if i.sulphurous {
            out.why.push(format!(
                "Its erupted gas is sulphurous: {} vents throw Pele-type plumes that lay red sulphur rings, {} Prometheus-type plumes that lay white SO₂ frost.",
                plumes("pele"),
                plumes("prometheus")
            ));
        } else {
            out.why.push("Its erupted gas is not sulphurous (its water takes the sulphur), so its plumes lay no coloured rings.".into());
        }
    }
    out
}

/// The deposit a vent's plume lays at a place, 0 to 1: a ring at its fall-back
/// radius (a Gaussian of width `ring_width` of the radius) over a thinner fill
/// inside it (`law`: block `sse.surface.plume_deposit`, held by the caller).
pub fn deposit_at(
    law: Option<&sse_physics::Law>,
    s: &VentSettings,
    v: &Vent,
    d: [f64; 3],
    radius_m: f64,
) -> f64 {
    let Some(law) = law.filter(|_| v.ring_radius_m > 0.0) else {
        return 0.0;
    };
    let x = m::acos(crate::sketch::dot(v.dir, d).clamp(-1.0, 1.0)) * radius_m;
    let w = (s.ring_width * v.ring_radius_m).max(1.0);
    law.run1(&[x, v.ring_radius_m, w, s.ring_fill])
        .unwrap_or(0.0)
}

/// How far a vent's marks reach from it, m: its ring and three widths past
/// it, or its patera floor.
pub fn reach_m(s: &VentSettings, v: &Vent) -> f64 {
    (v.ring_radius_m * (1.0 + 3.0 * s.ring_width)).max(v.patera_radius_m)
}

#[cfg(test)]
#[path = "vents_tests.rs"]
mod tests;
