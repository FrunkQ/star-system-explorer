//! MG1: what built things do to a world's starlight. A sheet in front of the
//! world (a sunshade) takes a share of the star's light; one behind it (a
//! soletta) sends light onto it that would have gone past; collectors round
//! its star take light from every world beyond them and glow with the heat of
//! it. All come through
//! the light door (LD1), so the climate, the temperature and the panels read
//! one light.
//!
//! A world's own past is not touched: the sheets count from the date the
//! world is read at, never in the ages before anyone built them.

use crate::Body;
use serde::{Deserialize, Serialize};
use sse_light_door::{Added, Band, Between, Door};

/// One built thing's part in a world's starlight.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct BuiltLight {
    /// What it is called, for the climate's reasons.
    pub label: String,
    /// Its address; empty for one only tried.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub by: String,
    /// Which of the world's stars it is about: none, its own; else that place
    /// in its other lights ([`crate::Climate::Star`]'s `others`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub of: Option<usize>,
    /// Share of that star's light on the world that it takes, 0 to 1.
    #[serde(default, skip_serializing_if = "zero")]
    pub takes: f64,
    /// Light it sends onto the world, over the star's own light there.
    #[serde(default, skip_serializing_if = "zero")]
    pub adds: f64,
    /// Heat it glows onto the world in the far infrared, over the star's own
    /// light there: warmth, and nothing to see by.
    #[serde(default, skip_serializing_if = "zero")]
    pub glows: f64,
}

/// Where something at a few hundred degrees glows, m.
const GLOW: Band = Band::new(3.0e-6, 1.0e-3);

fn zero(x: &f64) -> bool {
    *x == 0.0
}

/// How much of the stars' light on a world is each one's `at` that age: its
/// own star's first, then its other lights in their order.
fn shares(b: &Body, at: f64) -> Vec<f64> {
    let each = crate::starlight::each_w_m2(b, at).unwrap_or_default();
    let all: f64 = each.iter().sum();
    if each.len() < 2 || all <= 0.0 {
        return vec![1.0];
    }
    each.iter().map(|x| x / all).collect()
}

/// What some of these take, add and glow, as shares of all the starlight on
/// the world now.
pub fn of_all_light(b: &Body, built: &[BuiltLight]) -> [f64; 3] {
    let shares = shares(b, b.now());
    built.iter().fold([0.0; 3], |[t, a, g], x| {
        let s = shares
            .get(x.of.map_or(0, |i| i + 1))
            .copied()
            .unwrap_or(0.0);
        [t + s * x.takes, a + s * x.adds, g + s * x.glows]
    })
}

/// How the light falling on a world changes `at` its age (thousand million
/// years) with what is built
/// there: `direct_w_m2` in, what arrives out.
pub fn arriving_w_m2(b: &Body, at: f64, direct_w_m2: f64) -> f64 {
    if b.built.is_empty() || at < b.now() {
        return direct_w_m2;
    }
    let shares = shares(b, at);
    let names: Vec<String> = (0..shares.len()).map(|i| i.to_string()).collect();
    let mut door = Door::open();
    for x in &b.built {
        let k = x.of.map_or(0, |i| i + 1);
        let Some(share) = shares.get(k) else { continue };
        if x.takes > 0.0 {
            door = door.with_between(Between {
                source: Some(names[k].clone()),
                band: Band::ALL,
                transmission: (1.0 - x.takes).max(0.0),
                why: x.label.clone(),
            });
        }
        for (over, band) in [(x.adds, Band::ALL), (x.glows, GLOW)] {
            if over > 0.0 {
                door = door.with_added(Added {
                    band,
                    w_m2: over * share * direct_w_m2,
                    why: x.label.clone(),
                });
            }
        }
    }
    // The stars' light is already spread to the world: it goes through as it is.
    let here: Vec<_> = (shares.iter().zip(&names))
        .map(|(s, n)| sse_light_door::Source::named(n, s * direct_w_m2, 1.0))
        .collect();
    door.whole_w_m2(&here, &|l, _| Some(l))
}

/// The world's mean temperature with what is built there, K, from the one it
/// has without (`t_k`): moved as its bare temperature moves (and a giant's
/// with its own heat), the air's warming held.
pub fn warmed_k(b: &Body, albedo: f64, at: f64, t_k: f64) -> f64 {
    if b.built.is_empty() || at < b.now() {
        return t_k;
    }
    // A world whose star is not described still answers to a share of its light.
    let direct = crate::starlight::direct_w_m2(b, at)
        .filter(|f| *f > 0.0)
        .unwrap_or(sse_physics::constant_or_base("S_sun").unwrap_or(0.0));
    let heat = crate::giant_field::own_heat_w_m2(b, at);
    let glow = |f| sse_physics::warmth::glow_k(f, albedo, heat);
    let was = glow(direct);
    if was > 0.0 {
        t_k * glow(arriving_w_m2(b, at, direct)) / was
    } else {
        t_k
    }
}

/// Each built thing's part in the light falling on the world now, W/m².
pub fn parts_w_m2(b: &Body) -> Vec<sse_climate::BuiltFlux> {
    let Some(direct) = crate::starlight::direct_w_m2(b, b.now()) else {
        return vec![];
    };
    // What each takes is of the light the ones before it let through, as the
    // door runs them, so the parts add up to the change.
    let each: Vec<f64> = (shares(b, b.now()).iter()).map(|s| s * direct).collect();
    let mut left = each.clone();
    b.built
        .iter()
        .filter(|x| x.of.map_or(0, |i| i + 1) < each.len())
        .map(|x| {
            let k = x.of.map_or(0, |i| i + 1);
            let kept = left[k] * (1.0 - x.takes).max(0.0);
            let w_m2 = (x.adds + x.glows) * each[k] - (left[k] - kept);
            left[k] = kept;
            sse_climate::BuiltFlux {
                label: x.label.clone(),
                w_m2,
            }
        })
        .collect()
}
