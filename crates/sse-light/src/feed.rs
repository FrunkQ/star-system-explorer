//! XO2: the feed, matter falling onto anything through a disc (exotic
//! objects design 2.2). One descriptor on any body that is gaining matter;
//! it never asks what kind of body it is.
//!
//! - **Where the matter comes from**: a stated rate, a companion's overflow
//!   (with the companion's pull cutting the disc off,
//!   `sse.feed.disc_outer_edge`), or gas swept up from the surroundings
//!   (`sse.feed.capture_from_surroundings`).
//! - **Where the disc ends inside**: the largest of the surface, the last
//!   stable orbit and the magnetic field's reach (`sse.feed.inner_edge`).
//! - **How much comes out as light** (`sse.feed.efficiency`) and the
//!   Eddington rate it is measured against (`sse.feed.eddington`).
//! - **Which flow the gas takes**: thin, hot and thick strengths from the
//!   Eddington share (`sse.feed.flow_strengths`), blended, not classes.
//!
//! The maths is in those formula blocks (`packs/base-physics/formulas/feed.json`)
//! and the gravity blocks; this module only wires them and assembles the
//! light: the thin share as the Shakura and Sunyaev disc (`Part::Disc`, or
//! traced from a stated tilt by [`crate::disc_image`]), the hot share as a
//! glow of stated slope (`Part::PowerLaw`, a logged stand-in).

use crate::*;
use serde::{Deserialize, Serialize};

/// The formula blocks the feed runs, in order.
pub const BLOCKS: &[&str] = &[
    "sse.gravity.gravitational_radius",
    "sse.gravity.horizon",
    "sse.gravity.last_stable_orbit",
    "sse.feed.capture_from_surroundings",
    "sse.feed.disc_outer_edge",
    "sse.feed.inner_edge",
    "sse.feed.efficiency",
    "sse.feed.eddington",
    "sse.feed.flow_strengths",
    "sse.feed.spherisation",
];

/// The hot flow's glow: from hard X-rays (0.01 nm) to radio at 1 cm, equal
/// power in every decade (F_ν ∝ ν⁻¹). Stand-in, design section 9.
pub const HOT_FROM_M: f64 = 1e-11;
pub const HOT_TO_M: f64 = 1e-2;
pub const HOT_ALPHA: f64 = 1.0;
pub const HOT_STAND_IN: &str = "the hot thin flow is drawn as a glow of stated slope (equal power per decade from 0.01 nm X-rays to 1 cm radio), not a computed gas (fudge register: exotic objects, hot flow)";
pub const THICK_STAND_IN: &str = "a disc fed past what it can swallow is thick inside its spherisation radius and blows the rest away as a round wind at the escape speed from there (Shakura and Sunyaev 1973, Poutanen et al. 2007): its light is the limit's, L_Edd (1 + ln m), not traced through the funnel and wind (fudge register F-GP6)";
pub const NEWTONIAN_DISC: &str = "the thin disc's brightness follows the Newtonian law of Shakura and Sunyaev, not the relativistic one of Novikov and Thorne (fudge register: exotic objects)";

/// A block from the physics in force, run on numbers (its settings in
/// force; outside a call the shipped ones).
pub(crate) fn run_block(id: &str, inputs: &[f64]) -> Result<Vec<f64>, String> {
    sse_physics::run(id, inputs)
}

/// Where the matter comes from.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "from", rename_all = "kebab-case")]
pub enum FeedSource {
    /// A stated rate, with a stated outer edge (the reason in `why`).
    Given {
        rate_kg_s: f64,
        outer_m: f64,
        why: String,
    },
    /// A companion overflowing onto the body: its rate, the separation and
    /// its mass (the disc's outer edge follows from those).
    Companion {
        rate_kg_s: f64,
        separation_m: f64,
        donor_mass_kg: f64,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        donor: Option<String>,
    },
    /// Gas swept up from the surroundings.
    Surroundings {
        gas_density_kg_m3: f64,
        sound_speed_m_s: f64,
        #[serde(default)]
        relative_speed_m_s: f64,
    },
}

/// A compact body as the light near it is read: the one shape the feed, the
/// light paths (`paths::PathsAsk`) and a pair's disc (`sse_time::flow::DiscAsk`)
/// share (track BV, BV5). Its numbers are the body's own, in SI; flattened
/// into each ask, so a request names them beside its other fields.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Compact {
    pub mass_kg: f64,
    /// Its surface; 0 for a black hole (the horizon stands in).
    #[serde(default)]
    pub radius_m: f64,
    /// Black hole spin a, −1 to 1; 0 until XO7 draws it.
    #[serde(default)]
    pub spin: f64,
    #[serde(default)]
    pub magnetic_moment_a_m2: f64,
}

/// A body that is (or may be) gaining matter.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct FeedAsk {
    #[serde(flatten)]
    pub body: Compact,
    pub source: FeedSource,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FlowKind {
    Thin,
    Hot,
    Thick,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Flow {
    pub kind: FlowKind,
    pub strength: f64,
}

/// What set the disc's inner edge.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum InnerSetBy {
    Surface,
    LastStableOrbit,
    MagneticField,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct DiscEdges {
    pub inner_m: f64,
    pub inner_set_by: InnerSetBy,
    pub outer_m: f64,
    pub magnetospheric_m: f64,
    /// The disc's plane is the body's equator (a tilted feed is later, XO16).
    pub plane: String,
}

/// The feed descriptor (design 3.5's `feed`).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Feed {
    pub rate_kg_s: f64,
    pub eddington_rate_kg_s: f64,
    pub eddington_luminosity_w: f64,
    pub eddington_share: f64,
    pub efficiency: f64,
    /// Which block supplied the matter.
    pub source: String,
    pub flows: Vec<Flow>,
    /// How well the hot flow shines against a thin disc fed as fast.
    pub hot_lit_share: f64,
    pub disc: DiscEdges,
    /// Light given off by the feed, W: thin and thick share at the
    /// disc's own law, hot share at its reduced efficiency.
    pub luminosity_w: f64,
    /// GP6: the thick disc and its wind, when fed past what it can swallow.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub thick: Option<Thick>,
    pub why: Vec<String>,
    pub stand_ins: Vec<String>,
    pub blocks: Vec<String>,
}

/// GP6: a disc fed past the Eddington rate (`sse.feed.spherisation`): thick
/// inside its spherisation radius, the excess blown away as a wind.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Thick {
    pub spherisation_m: f64,
    /// Rate reaching the inner edge, kg/s.
    pub swallowed_kg_s: f64,
    pub wind_kg_s: f64,
    pub wind_m_s: f64,
    /// Where the wind turns see-through, m, and the temperature it shines at
    /// there (its light over that sphere, `sse.star.effective_temperature`).
    pub photosphere_m: f64,
    pub photosphere_k: f64,
    pub luminosity_w: f64,
}

/// Sizes every compact body has (gravity blocks), in metres.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Sizes {
    pub gravitational_radius_m: f64,
    pub horizon_m: f64,
    pub last_stable_orbit_m: f64,
}

pub fn sizes(mass_kg: f64, spin: f64) -> Result<Sizes, String> {
    let rg = run_block("sse.gravity.gravitational_radius", &[mass_kg])?[0];
    let horizon = run_block("sse.gravity.horizon", &[rg, spin.abs()])?[0];
    let isco = run_block("sse.gravity.last_stable_orbit", &[rg, spin])?[0];
    Ok(Sizes {
        gravitational_radius_m: rg,
        horizon_m: horizon,
        last_stable_orbit_m: isco,
    })
}

/// Work out the feed for a body.
pub fn describe(ask: &FeedAsk) -> Result<Feed, String> {
    if ask.body.mass_kg <= 0.0 {
        return Err("a feed needs a mass above zero".into());
    }
    let s = sizes(ask.body.mass_kg, ask.body.spin)?;
    let rg = s.gravitational_radius_m;
    let surface = if ask.body.radius_m > 0.0 {
        ask.body.radius_m
    } else {
        s.horizon_m
    };
    let mut why = vec![];
    let mut stand_ins = vec![];
    let mut blocks: Vec<String> = vec![
        "sse.gravity.gravitational_radius".into(),
        "sse.gravity.horizon".into(),
        "sse.gravity.last_stable_orbit".into(),
    ];
    // A body with a surface outside its last stable orbit has no use for
    // the orbit (it is inside the body); the surface wins in the block.
    let (rate, outer, source) = match &ask.source {
        FeedSource::Given {
            rate_kg_s,
            outer_m,
            why: w,
        } => {
            why.push(w.clone());
            (*rate_kg_s, *outer_m, "given".to_string())
        }
        FeedSource::Companion {
            rate_kg_s,
            separation_m,
            donor_mass_kg,
            donor,
        } => {
            let q = donor_mass_kg / ask.body.mass_kg;
            let rout = run_block("sse.feed.disc_outer_edge", &[*separation_m, q])?[0];
            blocks.push("sse.feed.disc_outer_edge".into());
            why.push(format!(
                "Fed by {} at {rate_kg_s:.3e} kg/s across {separation_m:.3e} m; the companion's pull cuts the disc off at {rout:.3e} m.",
                donor.as_deref().unwrap_or("a companion")
            ));
            (*rate_kg_s, rout, "sse.feed.disc_outer_edge".to_string())
        }
        FeedSource::Surroundings {
            gas_density_kg_m3,
            sound_speed_m_s,
            relative_speed_m_s,
        } => {
            let out = run_block(
                "sse.feed.capture_from_surroundings",
                &[
                    ask.body.mass_kg,
                    *gas_density_kg_m3,
                    *sound_speed_m_s,
                    *relative_speed_m_s,
                ],
            )?;
            blocks.push("sse.feed.capture_from_surroundings".into());
            why.push(format!(
                "Sweeps up gas of {gas_density_kg_m3:.2e} kg/m³ from within {:.3e} m at {:.3e} kg/s (Bondi capture: an upper limit, most of it is blown out again before it reaches the middle).",
                out[1], out[0]
            ));
            (
                out[0],
                out[1],
                "sse.feed.capture_from_surroundings".to_string(),
            )
        }
    };
    let edge = run_block(
        "sse.feed.inner_edge",
        &[
            ask.body.mass_kg,
            surface,
            s.last_stable_orbit_m,
            rate,
            ask.body.magnetic_moment_a_m2,
        ],
    )?;
    blocks.push("sse.feed.inner_edge".into());
    let (rm, rin) = (edge[0], edge[1]);
    let inner_set_by = if rin == rm && rm > 0.0 {
        InnerSetBy::MagneticField
    } else if surface >= s.last_stable_orbit_m {
        InnerSetBy::Surface
    } else {
        InnerSetBy::LastStableOrbit
    };
    let eta = run_block("sse.feed.efficiency", &[rg, rin])?[0];
    blocks.push("sse.feed.efficiency".into());
    let edd = run_block("sse.feed.eddington", &[ask.body.mass_kg, eta])?;
    blocks.push("sse.feed.eddington".into());
    let (l_edd, mdot_edd) = (edd[0], edd[1]);
    let share = if mdot_edd > 0.0 { rate / mdot_edd } else { 0.0 };
    let f = run_block("sse.feed.flow_strengths", &[share])?;
    blocks.push("sse.feed.flow_strengths".into());
    let (thin, hot, thick, lit) = (f[0], f[1], f[2], f[3]);
    let outer = outer.max(rin);
    // GP6: fed past the limit, thick inside the spherisation radius.
    let sph = run_block(
        "sse.feed.spherisation",
        &[
            rate,
            mdot_edd.max(1e-300),
            rin,
            ask.body.mass_kg,
            l_edd.max(1e-300),
        ],
    )?;
    blocks.push("sse.feed.spherisation".into());
    let thick_disc = (sph[5] > 0.0).then(|| {
        let (rph, lum) = (sph[4], sph[5]);
        let t = run_block("sse.star.effective_temperature", &[lum, rph]).map_or(0.0, |v| v[0]);
        Thick {
            spherisation_m: sph[0],
            swallowed_kg_s: sph[1],
            wind_kg_s: sph[2],
            wind_m_s: sph[3],
            photosphere_m: rph,
            photosphere_k: t,
            luminosity_w: lum,
        }
    });
    if thick_disc.is_some() {
        blocks.push("sse.star.effective_temperature".into());
    }
    let thick_power = thick_disc
        .as_ref()
        .map_or(rate * eta * C * C, |t| t.luminosity_w);
    let disc_power = thin * rate * eta * C * C + thick * thick_power;
    let hot_power = hot * rate * eta * C * C * lit;
    why.push(format!(
        "The disc ends inside at {rin:.3e} m ({}), {:.1} gravitational radii; {:.2}% of the infalling mass comes out as light.",
        match inner_set_by {
            InnerSetBy::Surface => "the surface",
            InnerSetBy::LastStableOrbit => "the last stable orbit",
            InnerSetBy::MagneticField => "where the magnetic field takes over",
        },
        rin / rg,
        eta * 100.0
    ));
    why.push(format!(
        "Fed at {share:.2e} of the Eddington rate ({mdot_edd:.3e} kg/s): thin disc {thin:.2}, hot flow {hot:.2}, thick disc {thick:.2}."
    ));
    if hot > 0.01 {
        stand_ins.push(HOT_STAND_IN.into());
    }
    if let Some(t) = &thick_disc {
        stand_ins.push(THICK_STAND_IN.into());
        why.push(format!(
            "Fed {share:.0} times faster than its own light lets it swallow, the disc swells thick inside {:.3e} m and blows {:.0}% of the gas away as a wind at {:.0} km/s, opaque out to {:.3e} m where it shines at {:.0} K.",
            t.spherisation_m,
            100.0 * t.wind_kg_s / rate.max(1e-300),
            t.wind_m_s / 1e3,
            t.photosphere_m,
            t.photosphere_k
        ));
    }
    if thin + thick > 0.01 {
        stand_ins.push(NEWTONIAN_DISC.into());
    }
    if ask.body.spin != 0.0 {
        stand_ins.push("the hole's spin moves the inner edge and the efficiency here, but its light paths are drawn with the no-spin table until XO7".into());
    }
    Ok(Feed {
        rate_kg_s: rate,
        eddington_rate_kg_s: mdot_edd,
        eddington_luminosity_w: l_edd,
        eddington_share: share,
        efficiency: eta,
        source,
        flows: vec![
            Flow {
                kind: FlowKind::Thin,
                strength: thin,
            },
            Flow {
                kind: FlowKind::Hot,
                strength: hot,
            },
            Flow {
                kind: FlowKind::Thick,
                strength: thick,
            },
        ],
        hot_lit_share: lit,
        disc: DiscEdges {
            inner_m: rin,
            inner_set_by,
            outer_m: outer,
            magnetospheric_m: rm,
            plane: "equator".into(),
        },
        luminosity_w: disc_power + hot_power,
        thick: thick_disc,
        why,
        stand_ins,
        blocks,
    })
}

impl Feed {
    /// The rate the thin disc carries (thin and thick shares).
    pub fn disc_rate_kg_s(&self) -> f64 {
        let s = |k| {
            self.flows
                .iter()
                .find(|f| f.kind == k)
                .map_or(0.0, |f| f.strength)
        };
        (s(FlowKind::Thin) + s(FlowKind::Thick)) * self.rate_kg_s
    }

    /// The hot flow's glow, W.
    pub fn hot_power_w(&self) -> f64 {
        let hot = self
            .flows
            .iter()
            .find(|f| f.kind == FlowKind::Hot)
            .map_or(0.0, |f| f.strength);
        hot * self.rate_kg_s * self.efficiency * C * C * self.hot_lit_share
    }
}

/// GP6: the surroundings a jet pushes into.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Surroundings {
    pub density_kg_m3: f64,
    pub sound_m_s: f64,
}

/// GP6: the jets of anything that feeds (`sse.outflow.jet`), from its feed.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct FeedJet {
    /// Share of the feed's flow that launches jets: the hot and thick flows,
    /// and a thin disc held off by a magnetic field.
    pub launching_share: f64,
    pub launch_m: f64,
    pub mass_rate_kg_s: f64,
    pub speed_m_s: f64,
    pub lorentz: f64,
    pub power_w: f64,
    pub opening_rad: f64,
    /// How far each jet reaches, m, and the bubble it blows, m, at `age_s`.
    pub length_m: f64,
    pub bubble_m: f64,
    pub age_s: f64,
    /// Each beam's light (synchrotron, flat from radio to the near infrared)
    /// and the light where the jets strike the gas (hydrogen alpha), by sheet
    /// band, W, both jets together.
    pub beam_bands: Vec<BandPower>,
    pub head_bands: Vec<BandPower>,
    /// How much brighter a beam looks seen at an angle (relativistic beaming,
    /// `Shift::doppler`, a steady jet): `[cos of the angle from its direction
    /// to the eye, factor]`, -1 to 1.
    pub boost: Vec<[f64; 2]>,
    pub why: Vec<String>,
    pub stand_ins: Vec<String>,
}

/// The beam's synchrotron light: flat (F_ν ∝ ν⁰) from the near infrared break
/// to metre radio waves (Fender 2001).
pub const BEAM_FROM_M: f64 = 3e-6;
pub const BEAM_TO_M: f64 = 1.0;
pub const JET_STAND_IN: &str = "a jet is one steady beam each way along the disc's axis, its head pushing into gas of one density and its bubble round, its beam's light a flat synchrotron spectrum at a stated share of its power; launched by the hot and thick flows and by a disc held off by a field, quenched where a thin disc reaches in (Fender, Belloni and Gallo 2004): fudge F-GP6";

/// GP6: the jets a feed launches, `None` when no flow launches any.
pub fn jet(
    feed: &Feed,
    mass_kg: f64,
    around: Surroundings,
    age_s: f64,
    table: &LightTable,
) -> Result<Option<FeedJet>, String> {
    let st = |k| {
        feed.flows
            .iter()
            .find(|f| f.kind == k)
            .map_or(0.0, |f| f.strength)
    };
    let (thin, hot, thick) = (st(FlowKind::Thin), st(FlowKind::Hot), st(FlowKind::Thick));
    let held_off = if feed.disc.inner_set_by == InnerSetBy::MagneticField {
        1.0
    } else {
        0.0
    };
    let into_middle = feed
        .thick
        .as_ref()
        .map_or(feed.rate_kg_s, |t| t.swallowed_kg_s);
    let launching = (hot + thin * held_off) * feed.rate_kg_s + thick * into_middle;
    if launching.is_nan() || launching <= 0.0 || feed.disc.inner_m <= 0.0 {
        return Ok(None);
    }
    let o = run_block("sse.outflow.jet", &[launching, mass_kg, feed.disc.inner_m])?;
    let (mj, vj, pj, ls, g, lr, opening) = (o[0], o[1], o[2], o[3], o[4], o[5], o[6]);
    let r = run_block(
        "sse.outflow.jet_reach",
        &[
            mj,
            vj,
            pj,
            opening,
            around.density_kg_m3.max(0.0),
            around.sound_m_s,
            age_s.max(0.0),
        ],
    )?;
    let (lj, rb, tb) = (r[0], r[1], r[2]);
    let mut beam = LightDescription::new("jet beam");
    beam.parts.push(Part::PowerLaw {
        power_w: lr,
        from_m: BEAM_FROM_M,
        to_m: BEAM_TO_M,
        alpha: 0.0,
        cause: "synchrotron light along the jets".into(),
    });
    let mut head = LightDescription::new("jet head");
    head.lines.push(LineEmission {
        line: "ha".into(),
        power_w: ls,
        cause: "shocks where the jets strike the gas round them".into(),
        zone: None,
    });
    let beta = vj / C;
    let boost = (0..=8)
        .map(|i| {
            let c = -1.0 + 0.25 * f64::from(i);
            [c, crate::shift::Shift::doppler(beta, c, true).boost()]
        })
        .collect();
    let why = vec![
        format!(
            "{:.0}% of the feed comes in through a flow that launches jets (hot {hot:.2}, thick {thick:.2}{}); {:.0}% of it leaves in two jets at {:.3} of light speed (the escape speed from {:.3e} m), carrying {pj:.2e} W.",
            100.0 * launching / feed.rate_kg_s.max(1e-300),
            if held_off > 0.0 { ", and a disc held off by its field" } else { "" },
            100.0 * mj / launching,
            beta,
            feed.disc.inner_m
        ),
        format!(
            "Pushing into gas of {:.1e} kg/m³ each jet reaches {:.3e} m after {:.2e} years, and blows a bubble {:.3e} m across; they shine mostly in radio ({lr:.2e} W), and in hydrogen alpha where they strike the gas ({ls:.2e} W).",
            around.density_kg_m3,
            lj,
            tb / sse_core::sheet::YR_JULIAN,
            2.0 * rb
        ),
    ];
    Ok(Some(FeedJet {
        launching_share: launching / feed.rate_kg_s.max(1e-300),
        launch_m: feed.disc.inner_m,
        mass_rate_kg_s: mj,
        speed_m_s: vj,
        lorentz: g,
        power_w: pj,
        opening_rad: opening,
        length_m: lj,
        bubble_m: rb,
        age_s: tb,
        beam_bands: band_powers(&beam, &table.bands, table),
        head_bands: band_powers(&head, &table.bands, table),
        boost,
        why,
        stand_ins: vec![JET_STAND_IN.into()],
    }))
}
