//! The light of a build's engines in a vacuum (TV12): for each, how hot its
//! bell and its throat are, the grains or gas it throws out that glow, and
//! for a drive of light its beam. The sums are blocks (`sse.jet.*`); what
//! each mix's exhaust is made of is the parts pack's (`jets`), and what is
//! not known is left out, so nothing is drawn for it.

use crate::part::Part;
use crate::sums::run;
use serde::{Deserialize, Serialize};

/// What one kind of exhaust is like (`palette.jets.exhausts`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Exhaust {
    /// The mixes it comes of; one heated or driven by something else is found by what it carries.
    pub mixes: Vec<String>,
    /// Its particles' mean mass, unified atomic mass units (not needed of one that shines in lines).
    #[serde(default)]
    pub u: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub heat_ratio: Option<f64>,
    /// The temperature it burns at, K; none: a heater made it as hot as its speed says.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub burns_k: Option<f64>,
    /// The hot gas's own light, as a share of a black body's.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub gas_share: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub grains: Option<Grains>,
    /// Driven as charged gas, which shines in these lines: nm, and each one's share.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub lines: Vec<(f64, f64)>,
    pub src: String,
}

/// The grains in an exhaust.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Grains {
    /// What they are, a mixture on the data sheet: its density, and its melting where `molten`.
    pub of: String,
    pub share: f64,
    pub radius_m: f64,
    pub blocks: f64,
    pub albedo: f64,
    pub emissivity: f64,
    pub heat: f64,
    /// What melts in the chamber leaves no colder than it freezes at, giving up its heat of freezing.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub molten: bool,
}

/// `palette.jets`.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct JetRules {
    #[serde(default)]
    pub exhausts: Vec<Exhaust>,
    /// Hotter than this a gas is a plasma no wall holds, whose light is not known: none is claimed. K; 0, no limit.
    #[serde(default)]
    pub gas_to_k: f64,
    /// A drive of light's beam, its half-angle where the part gives none, degrees.
    #[serde(default)]
    pub beam_half_deg: f64,
}

impl JetRules {
    /// A later pack's table over the ones below it: its kinds are looked at first.
    pub fn over(mut self, below: JetRules) -> JetRules {
        self.exhausts.extend(below.exhausts);
        if self.gas_to_k <= 0.0 {
            self.gas_to_k = below.gas_to_k;
        }
        if self.beam_half_deg <= 0.0 {
            self.beam_half_deg = below.beam_half_deg;
        }
        self
    }
}

#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Throat {
    pub k: f64,
    pub share: f64,
}
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Glowing {
    pub tau: f64,
    pub k: f64,
    pub fade_m: f64,
    pub albedo: f64,
}
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Lines {
    pub w: f64,
    pub at: Vec<(f64, f64)>,
}
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Beam {
    pub w: f64,
    pub um: f64,
    pub half_deg: f64,
    pub stray: f64,
}
/// One engine's light at full thrust.
#[derive(Clone, PartialEq, Debug, Default, Serialize)]
pub struct Jet {
    pub key: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub wall_k: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub throat: Option<Throat>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub grains: Option<Glowing>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lines: Option<Lines>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub beam: Option<Beam>,
}

const HEATED_CHAMBER: &str = "sse.jet.heated_chamber";
const EXIT_TEMPERATURE: &str = "sse.jet.exit_temperature";
const WALL_TEMPERATURE: &str = "sse.jet.wall_temperature";
const GRAIN_DEPTH: &str = "sse.jet.grain_depth";
const GRAIN_FADE: &str = "sse.jet.grain_fade";
const MIRROR_STRAY: &str = "sse.jet.mirror_stray";
const PLUME_LIGHT: &str = "sse.fog.plume_light";
const JET_POWER: &str = "sse.ship.jet_power";

/// The blocks these sums run, for the "how" beside them.
pub const BLOCKS: [&str; 6] = [
    HEATED_CHAMBER,
    EXIT_TEMPERATURE,
    WALL_TEMPERATURE,
    GRAIN_DEPTH,
    GRAIN_FADE,
    MIRROR_STRAY,
];

/// The gas's heat ratio where its row gives none: a simple gas's.
const HEAT_RATIO: f64 = 5.0 / 3.0;

fn good(x: f64) -> Option<f64> {
    (x.is_finite() && x > 0.0).then_some(x)
}

/// The bell as the picture draws it (builder-shapes.ts, `nozzleOf`): its
/// lip's and throat's radii, and its length, metres.
fn bell(p: &Part) -> (f64, f64, f64) {
    let (r, l) = (p.shape.radius_m, p.shape.length_m);
    // A flat-sided nozzle: the body with its mouth at the stern.
    let wide = |s: &crate::part::Station| {
        s.corners.iter().fold(0.0, |a: f64, c| {
            a.max(crate::kepler::norm([c[0], c[1], 0.0]))
        })
    };
    for b in p.shape.solids.iter().flatten() {
        if let (Some(lip), Some(end)) = (b.stations.first(), b.stations.last()) {
            if lip.at == 0.0 && wide(end) < wide(lip) {
                return (r * wide(lip), r * wide(end), l * end.at);
            }
        }
    }
    let (throat, long) = match p.shape.profile.as_deref() {
        Some(f) if f.len() > 2 => (f[f.len() - 2][1] * 0.75, f[f.len() - 2][0]),
        Some(f) if f.len() == 2 => (0.3, 0.7),
        _ => (0.45 * 0.75, 0.7),
    };
    (r, r * throat, l * long)
}

/// The light of one engine of this thrust and exhaust speed, or none where
/// nothing about it is known to shine.
pub fn shine(
    key: &str,
    p: &Part,
    thrust_n: f64,
    exhaust_m_s: f64,
    rules: &JetRules,
) -> Option<Jet> {
    let (f, v) = (good(thrust_n)?, good(exhaust_m_s)?);
    let mut out = Jet {
        key: key.into(),
        ..Jet::default()
    };
    // Light thrown is no gas, and warms no bell.
    if let Some(um) = p.figures.get("beam_um").and_then(|x| good(x.v)) {
        let [stray] = run(MIRROR_STRAY, &[um * 1e-6]);
        out.beam = Some(Beam {
            w: f * v,
            um,
            half_deg: p
                .figures
                .get("beam_half_deg")
                .map_or(rules.beam_half_deg, |x| x.v),
            stray,
        });
        return Some(out);
    }
    let c = sse_physics::constant_or_shipped("c")?;
    if v >= 0.999 * c {
        return None;
    }
    let (r, rt, long) = bell(p);
    // What comes out is what it carries past its reactor, else what it burns.
    let of = |m: &String| rules.exhausts.iter().find(|e| e.mixes.contains(m));
    let gas = p
        .carries
        .iter()
        .find_map(of)
        .or(p.mix.as_ref().and_then(of));
    let glows = gas.is_some_and(|g| !g.lines.is_empty());
    // An engine that burns its fuel cools its bell with it, or lines it,
    // unless its part says it doesn't.
    let cooled = p.cooled.unwrap_or(gas.is_some_and(|g| g.burns_k.is_some()));
    if !cooled && !glows {
        // It sheds heat out of its mouth and off its outside, each side its share.
        let slope = sse_core::math::hypot(r - rt, long);
        let side = std::f64::consts::PI * (r + rt) * slope;
        let [t] = run(WALL_TEMPERATURE, &[f, v, side]);
        out.wall_k = good(t);
    }
    if let Some(g) = gas {
        let [w] = run(JET_POWER, &[f, v]);
        if glows {
            let [light] = run(PLUME_LIGHT, &[w]);
            out.lines = good(light).map(|w| Lines {
                w,
                at: g.lines.clone(),
            });
        } else {
            let u = sse_physics::constant_or_shipped("m_u")?;
            let (m, ratio) = (g.u * u, g.heat_ratio.unwrap_or(HEAT_RATIO));
            let chamber = match g.burns_k {
                Some(k) => k,
                None => {
                    let [k] = run(HEATED_CHAMBER, &[v, m, ratio]);
                    k
                }
            };
            if rules.gas_to_k > 0.0 && chamber > rules.gas_to_k {
                return Some(out);
            }
            let [lip] = run(EXIT_TEMPERATURE, &[chamber, v, m, ratio]);
            let mut share = g.gas_share.unwrap_or(0.0);
            if let Some(s) = &g.grains {
                let sheet = sse_physics::row("mixtures", &s.of)?;
                let read = |k: &str| sse_physics::row_number(&sheet, &[k]);
                let density = read("density")?;
                let (freezes, freezing) = if s.molten {
                    (read("melting_point_k")?, read("latent_fusion")?)
                } else {
                    (0.0, 0.0)
                };
                let [tau, dirty] = run(
                    GRAIN_DEPTH,
                    &[s.share, s.radius_m, density, s.blocks, f, v, r, rt],
                );
                share = share.max(dirty * s.emissivity.max(1.0 - s.albedo));
                let k = lip.max(freezes);
                let [fade] = run(
                    GRAIN_FADE,
                    &[v, s.radius_m, density, s.heat, freezing, s.emissivity, k],
                );
                out.grains = good(tau).zip(good(fade)).map(|(tau, fade_m)| Glowing {
                    tau,
                    k,
                    fade_m,
                    albedo: s.albedo,
                });
            }
            out.throat = good(chamber)
                .filter(|_| share > 0.0)
                .map(|k| Throat { k, share });
        }
    }
    Some(out)
}

#[cfg(test)]
#[path = "jets_tests.rs"]
mod tests;
