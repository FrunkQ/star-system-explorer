//! IF1: dark dust from a planet's outer small moons. Dust from space knocks
//! ground off them (the flow `sse.base.moon-dust`);
//! starlight drags it slowly inward until a large moon sweeps it up
//! (`sse.icy.dust_caught`). Dust on a backward orbit meets that moon's front
//! head on. The small moons are the ones the record holds, and the swarm too
//! small to draw where the planet's record counts one
//! (`sse.icy.swarm_area`), thrown onto the orbit of the drawn moon that
//! throws off the most. Nothing here reads a world's name.

use crate::laws::{ask, ask_all, held};
use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_physics::starts;
use std::collections::BTreeMap;

/// A moon as its planet's dust sees it: the world, and how far its orbit
/// tips from the planet's equator, radians.
#[derive(Clone, Copy, Debug)]
pub struct DustMoon<'a> {
    pub body: &'a crate::Body,
    pub tilt_rad: f64,
}

impl DustMoon<'_> {
    /// How far from the planet it goes round, m; 0 when nothing says.
    pub fn distance_m(&self) -> f64 {
        self.body
            .orbit
            .as_ref()
            .map_or(0.0, |o| o.a_au * crate::AU_M)
    }
    pub fn radius_m(&self) -> f64 {
        self.body.radius_earth * crate::R_EARTH_M
    }
    pub fn mass_kg(&self) -> f64 {
        self.body.mass_earth * crate::M_EARTH_KG
    }
}

/// A swarm of small outer moons: how many are at least `width_m` wide.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Swarm {
    pub count: f64,
    pub width_m: f64,
}

/// The dust that lands on one moon, kg m⁻² s⁻¹.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct OuterDust {
    /// Dust from space, gathered by the planet's pull.
    pub infall_kg_m2_s: f64,
    /// Dust from outer moons: met by the front, and all round.
    pub front_kg_m2_s: f64,
    pub even_kg_m2_s: f64,
    /// The part of that the swarm gives: it gave more when it was younger
    /// (`sse.icy.swarm_past`).
    #[serde(default)]
    pub swarm_share: f64,
    /// Ground its own impacts throw about.
    pub stirred_kg_m2_s: f64,
    /// Clean ice brought up from below its dusty top by deeper impacts.
    pub dug_up_kg_m2_s: f64,
    /// How fast it goes round its planet, m/s.
    pub orbit_speed_m_s: f64,
    /// How far its pole leans from its star's path, for a moon that keeps one
    /// face: its orbit's lean and its planet's, averaged round.
    #[serde(default)]
    pub sun_tilt_rad: f64,
    pub why: Vec<String>,
}

/// The dust landing on `me` from space and from `others` that go round the
/// same planet (mass `host_kg`) further out.
pub fn outer_dust(
    me: &DustMoon,
    others: &[DustMoon],
    host_kg: f64,
    swarm: Option<Swarm>,
) -> Option<OuterDust> {
    let pull = sse_physics::constant_or_base("G")? * host_kg;
    let good = |x: &DustMoon| x.distance_m() > 0.0 && x.radius_m() > 0.0 && x.mass_kg() > 0.0;
    if !good(me) || pull <= 0.0 {
        return None;
    }
    let infall = crate::top_layer::dark_infall();
    let caught = held("sse.icy.dust_caught");
    let density = |x: &DustMoon| {
        x.mass_kg()
            / (4.0 / 3.0 * core::f64::consts::PI * x.radius_m() * x.radius_m() * x.radius_m())
    };
    // What a target of `area` at a moon's distance loses: the flow of base
    // physics that starts when a world's facts are worked out
    // (`sse.base.moon-dust`).
    let flow = starts::base(
        "sse-surface.moon-dust",
        starts::WORLD_RESOLVED,
        starts::MOON_DUST,
    );
    let loses = |x: &DustMoon, area: f64, escape: f64| {
        let ins = BTreeMap::from(
            [
                ("host_pull", pull),
                ("distance", x.distance_m()),
                ("density", density(x)),
                ("area", area),
                ("escape_speed", escape),
                ("infall", infall),
            ]
            .map(|(k, v)| (k.to_string(), v)),
        );
        flow.run(&ins, &[], "")
            .ok()
            .and_then(|ran| ran.published(starts::MOON_DUST))
            .unwrap_or(0.0)
    };
    let mut outer: Vec<&DustMoon> = others
        .iter()
        .filter(|x| good(x) && x.distance_m() > me.distance_m())
        .collect();
    outer.sort_by(|a, b| b.distance_m().total_cmp(&a.distance_m()));
    let mut off: Vec<f64> = outer
        .iter()
        .map(|x| {
            let face = core::f64::consts::PI * x.radius_m() * x.radius_m();
            let escape =
                crate::laws::run("sse.planet.escape_velocity", &[x.mass_kg(), x.radius_m()]);
            loses(x, face, escape)
        })
        .collect();
    // The swarm joins the drawn moon that throws off the most.
    let chief = (0..off.len()).max_by(|a, b| off[*a].total_cmp(&off[*b]).then(b.cmp(a)));
    let mut swarm_part = 0.0;
    if let (Some(k), Some(s)) = (chief, swarm.filter(|s| s.count > 0.0 && s.width_m > 0.0)) {
        let face = ask(&held("sse.icy.swarm_area"), &[s.count, s.width_m]);
        let more = loses(outer[k], face, 0.0);
        off[k] += more;
        swarm_part = if off[k] > 0.0 { more / off[k] } else { 0.0 };
    }
    let [speed, focus] = ask_all::<2>(&held("sse.icy.dust_arrival"), &[pull, me.distance_m()]);
    let y = ask(&held("sse.icy.ejecta_yield"), &[density(me), speed]);
    let mut out = OuterDust {
        infall_kg_m2_s: infall * focus,
        stirred_kg_m2_s: infall * focus * y,
        dug_up_kg_m2_s: crate::laws::run("sse.icy.dug_up", &[infall * focus, infall]),
        orbit_speed_m_s: m::sqrt(pull / me.distance_m()),
        ..OuterDust::default()
    };
    let mut from_swarm = 0.0;
    for (k, src) in outer.iter().enumerate() {
        let mut rate = off[k];
        // What a moon loses still crosses its own orbit: a big one sweeps it up again.
        for between in &outer[k..] {
            rate = ask_all::<3>(&caught, &[rate, between.radius_m(), 0.0])[2];
        }
        // Two planes' usual angle, whichever way round each is turned.
        let c = (m::cos(src.tilt_rad) * m::cos(me.tilt_rad)).clamp(-1.0, 1.0);
        let tip = m::atan2(m::sqrt(1.0 - c * c), c);
        let [front, even, _] = ask_all::<3>(&caught, &[rate, me.radius_m(), tip]);
        out.front_kg_m2_s += front;
        out.even_kg_m2_s += even;
        if Some(k) == chief {
            from_swarm = (front + even) * swarm_part;
        }
        if front + even > 0.05 * out.infall_kg_m2_s {
            out.why.push(format!(
                "Dust knocked off {}{} drifts inward and lands here, {:.0}% of it head on to the front.",
                src.body.label,
                if Some(k) == chief && swarm.is_some() { " and the swarm of small moons that share its orbit" } else { "" },
                100.0 * front / (front + even)
            ));
        }
    }
    let all = out.front_kg_m2_s + out.even_kg_m2_s;
    out.swarm_share = if all > 0.0 { from_swarm / all } else { 0.0 };
    Some(out)
}

#[cfg(test)]
#[path = "outer_dust_tests.rs"]
mod tests;
