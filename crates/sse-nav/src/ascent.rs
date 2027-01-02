//! LP1: a rocket's climb from its pad to orbit, the landing's mirror
//! ([`crate::descent`]). The engines light and are held, the rocket is let go
//! if they lift it, rises clear of its tower, tips over and lets gravity turn
//! it while the air is thick, then steers itself to its orbit, dropping each
//! stage as it runs dry. Every law is a block of `sse.launch.*`
//! (`packs/base-physics/formulas/launch.json`), held for the loop; this file
//! only steps them.
//!
//! The climb is flown in one plane, seen from the stars: the ground's spin
//! along the heading is what it starts with, and the air turns with the world.
//! What the crew chooses, how far to tip over, is found by flying the climb
//! at several tips and keeping the one that arrives with most left in its
//! tanks. Nothing is matched to a known flight.

use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_core::order::Order as _;
use sse_physics::Law;

use crate::descent::{level, Hazard};
use crate::{sums, G0};

/// Some engines of one kind on a stage.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Engines {
    pub count: u32,
    /// Each engine's thrust and specific impulse as quoted at one atmosphere.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub thrust_n: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub isp_s: Option<f64>,
    /// The same with no air round it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub vacuum_thrust_n: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub vacuum_isp_s: Option<f64>,
    /// Width of the nozzle's mouth, m.
    #[serde(default)]
    pub exit_width_m: f64,
    /// Shut down on purpose this long after the stage is let go or lit, s.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stop_s: Option<f64>,
    /// Eased to another setting part way through its burn.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ease: Option<Ease>,
}

/// An engine's second setting: from `after_s`, this share of its thrust at
/// this vacuum specific impulse (the J-2's shift of its mixture).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Ease {
    pub after_s: f64,
    pub share: f64,
    pub vacuum_isp_s: f64,
}

/// Something dropped in flight that is not a stage: an escape tower, a nose
/// cone, a ring between stages.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Shed {
    pub name: String,
    pub mass_kg: f64,
    /// Seconds after its stage lights. Left out: once the air no longer heats
    /// what it covers.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub after_s: Option<f64>,
}

#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Stage {
    pub name: String,
    /// What falls away when it is dropped: the empty stage and what is left in it.
    pub dry_kg: f64,
    pub propellant_kg: f64,
    /// Of that, kept back on the way up: a stage that flies home stops its
    /// climb with this much still aboard, kg.
    #[serde(default, skip_serializing_if = "none_kept")]
    pub keep_kg: f64,
    pub engines: Vec<Engines>,
    /// It burns beside the next stage and is dropped alone (a strap-on).
    #[serde(default, skip_serializing_if = "core::ops::Not::not")]
    pub beside: bool,
    #[serde(default)]
    pub length_m: f64,
    #[serde(default)]
    pub width_m: f64,
    /// Dropped while this stage burns.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub sheds: Vec<Shed>,
    /// From the stage below running dry to this one at full thrust, s.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub gap_s: Option<f64>,
}

fn none_kept(kg: &f64) -> bool {
    *kg == 0.0
}

/// A length of the rocket over which it widens, tip side first.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Taper {
    pub from_m: f64,
    pub to_m: f64,
    pub length_m: f64,
}

/// A rocket on its pad.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Rocket {
    #[serde(default)]
    pub name: String,
    /// In the order they burn.
    pub stages: Vec<Stage>,
    /// All that rides above the last stage and stays, kg.
    #[serde(default)]
    pub payload_kg: f64,
    /// Whole height and greatest width, m.
    pub length_m: f64,
    pub width_m: f64,
    /// Every place it widens, from its tip down (default one nose twice as
    /// long as it is wide).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub tapers: Vec<Taper>,
    /// Most push its load may feel, g (default the pack's).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub g_limit: Option<f64>,
    /// How far its lowest engines' mouths stand below its closed hull, m
    /// (default as far as the widest of them is wide).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bell_m: Option<f64>,
}

impl Rocket {
    /// The hull it would float on: its stages one on another from its engines'
    /// mouths up, and what rides above them narrowing to its tip. Its bells
    /// are open and hold nothing up; its tanks are full from end to end.
    // plumbing: stacks the stages' lengths, and takes the middle of their masses.
    pub fn hull(&self) -> crate::float::Hull {
        let bell = self.bell_m.unwrap_or_else(|| {
            let low = self.stages.iter().take_while(|s| s.beside).count() + 1;
            let mouths = self.stages.iter().take(low).flat_map(|s| &s.engines);
            mouths.map(|e| e.exit_width_m).fold(0.0, f64::max)
        });
        let at = |at_m: f64, width_m: f64| crate::float::Station {
            at_m,
            width_m,
            depth_m: None,
            up_m: 0.0,
        };
        let (mut x, mut stations) = (bell, vec![]);
        // Mass, where its middle is, and how long it is.
        let mut parts: Vec<[f64; 3]> = vec![];
        let mut beside: Vec<(f64, f64)> = vec![];
        for s in &self.stages {
            let kg = s.dry_kg + s.propellant_kg + s.sheds.iter().map(|x| x.mass_kg).sum::<f64>();
            if s.beside {
                beside.push((kg, s.length_m));
                parts.push([kg, x + 0.5 * s.length_m, s.length_m]);
                continue;
            }
            let wide = if s.width_m > 0.0 {
                s.width_m
            } else {
                self.width_m
            };
            // Strap-ons widen the stage they stand beside to the whole's width.
            let wide = if beside.is_empty() {
                wide
            } else {
                self.width_m
            };
            beside.clear();
            stations.push(at(x, wide));
            stations.push(at(x + s.length_m, wide));
            parts.push([kg, x + 0.5 * s.length_m, s.length_m]);
            x += s.length_m;
        }
        let top = self.length_m.max(x);
        if top > x {
            let wide = stations.last().map_or(self.width_m, |s| s.width_m);
            stations.push(at(0.5 * (x + top), wide));
            stations.push(at(top, 0.1 * wide));
        }
        parts.push([self.payload_kg, 0.5 * (x + top), top - x]);
        let kg: f64 = parts.iter().map(|p| p[0]).sum();
        let mid = parts.iter().map(|p| p[0] * p[1]).sum::<f64>() / kg;
        let turn: f64 = parts
            .iter()
            .map(|p| p[0] * ((p[1] - mid) * (p[1] - mid) + p[2] * p[2] / 12.0))
            .sum();
        crate::float::Hull {
            name: self.name.clone(),
            mass_kg: kg,
            mass_at_m: mid,
            spread_m: Some(m::sqrt(turn / kg).max(0.01)),
            stations,
            ..Default::default()
        }
    }

    /// The stage that carries on after `core`: the next that burns alone or
    /// has the strap-ons beside it.
    fn next_core(&self, core: usize) -> usize {
        (core + 1..self.stages.len())
            .find(|k| !self.stages[*k].beside)
            .unwrap_or(core)
    }

    pub fn check(&self) -> Result<(), String> {
        let ok = |v: f64| v.is_finite() && v >= 0.0;
        if self.stages.is_empty() || self.stages.len() > 16 {
            return Err("rocket: 1 to 16 stages".into());
        }
        if self.stages.last().is_some_and(|s| s.beside) {
            return Err("rocket: a stage that burns beside the next needs a next".into());
        }
        if !(ok(self.payload_kg) && ok(self.length_m) && ok(self.width_m)) || self.width_m <= 0.0 {
            return Err("rocket: payload_kg, length_m and width_m are zero or more".into());
        }
        for s in &self.stages {
            if !(ok(s.dry_kg) && ok(s.propellant_kg)) || s.dry_kg + s.propellant_kg <= 0.0 {
                return Err(format!("stage {}: needs a mass", s.name));
            }
            if !(ok(s.keep_kg) && s.keep_kg <= s.propellant_kg) {
                return Err(format!(
                    "stage {}: keep_kg is from nothing to all its propellant",
                    s.name
                ));
            }
            for e in &s.engines {
                let any = e.thrust_n.or(e.vacuum_thrust_n);
                let isp = e.isp_s.or(e.vacuum_isp_s);
                let good = |v: Option<f64>| v.is_some_and(|v| v.is_finite() && v > 0.0);
                if e.count == 0 || !good(any) || !good(isp) {
                    return Err(format!(
                        "stage {}: an engine needs a count, a thrust and a specific impulse",
                        s.name
                    ));
                }
            }
        }
        Ok(())
    }
    /// All of it on the pad, kg.
    pub fn mass_kg(&self) -> f64 {
        self.payload_kg
            + self
                .stages
                .iter()
                .map(|s| {
                    s.dry_kg + s.propellant_kg + s.sheds.iter().map(|x| x.mass_kg).sum::<f64>()
                })
                .sum::<f64>()
    }
}

/// The air at one height.
#[derive(Clone, Copy, PartialEq, Debug, Default)]
pub struct AirAt {
    pub density_kg_m3: f64,
    pub sound_m_s: f64,
    pub pressure_pa: f64,
}

/// The place it leaves from.
pub struct Site<'a> {
    pub name: String,
    pub radius_m: f64,
    pub gravity_m_s2: f64,
    /// Ground at the pad above the reference radius, m.
    pub ground_m: f64,
    /// The ground's own speed along the way the rocket heads, m/s.
    pub spin_m_s: f64,
    pub air: &'a dyn Fn(f64) -> AirAt,
}

/// The ground's own speed along a heading (degrees east of north), m/s.
// plumbing: geometry of a turning ball: how fast a place on it goes round, and the share along a bearing.
pub fn spin_along(radius_m: f64, day_s: f64, lat_deg: f64, heading_deg: f64) -> f64 {
    if day_s == 0.0 || !day_s.is_finite() {
        return 0.0;
    }
    m::TAU * radius_m / day_s * m::cos(lat_deg.to_radians()) * m::sin(heading_deg.to_radians())
}

/// A ship as a rocket of one stage, on its own numbers: its drive is taken as
/// just as strong in air as out of it, for no nozzle is known.
// plumbing: the width of a round face of the ship's own area.
pub fn ship_as_rocket(
    s: &crate::entry::EntrySettings,
    ship: &crate::Ship,
) -> Result<Rocket, String> {
    let l = crate::entry::ship_as_lander(s, ship);
    let e = l
        .engine
        .ok_or_else(|| format!("{} has no drive to lift it", ship.name))?;
    let width_m = 2.0 * m::sqrt(l.area_m2 / core::f64::consts::PI);
    Ok(Rocket {
        name: ship.name.clone(),
        stages: vec![Stage {
            name: ship.name.clone(),
            dry_kg: l.mass_kg - e.propellant_kg,
            propellant_kg: e.propellant_kg,
            engines: vec![Engines {
                count: 1,
                thrust_n: Some(e.thrust_n),
                isp_s: Some(e.isp_s),
                ..Default::default()
            }],
            length_m: SHIP_LENGTHS * width_m,
            width_m,
            ..Default::default()
        }],
        length_m: SHIP_LENGTHS * width_m,
        width_m,
        g_limit: Some(l.g_limit),
        ..Default::default()
    })
}

/// How long a ship of unknown length is, in its own widths (fudge register LP1-ship-length).
const SHIP_LENGTHS: f64 = 3.0;

/// Pack settings for climbs (`nav.ascent`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct AscentPack {
    pub step_s: f64,
    /// Step of the trial flights that choose the tip.
    pub trial_step_s: f64,
    pub max_s: f64,
    /// A telemetry line this often, s.
    pub telemetry_s: f64,
    /// Engines lit this long before the rocket is let go, s; they take
    /// `build_s` to come to full thrust and are watched for `watch_s`.
    pub lead_s: f64,
    pub build_s: f64,
    pub watch_s: f64,
    /// It rises straight up for this many of its own lengths.
    pub clear_lengths: f64,
    /// Fastest its nose swings sideways as it turns, m/s: a tall rocket turns
    /// slowly, a small ship at once. Never faster than ten degrees a second.
    pub nose_swing_m_s: f64,
    /// Side load its body is built for: the air's push times the angle it
    /// meets the air at, Pa (radians). Past the hardest push it steers itself
    /// as far out of the wind as this lets it.
    pub side_load_pa: f64,
    /// Below this push of the air it steers itself to orbit, Pa. A rocket of
    /// several stages does so from the second on, whatever the air.
    pub steer_q_pa: f64,
    /// Heating below which a nose cone is dropped, W/m².
    pub shed_heat_w_m2: f64,
    /// Between stages, unless the stage says, s.
    pub gap_s: f64,
    /// Most push the load feels, g.
    pub g_limit: f64,
    /// An orbit is clear of the air where it is thinner than this, kg/m³.
    pub orbit_density: f64,
    /// Height of a low orbit where there is no air, m.
    pub airless_orbit_m: f64,
    /// Least and widest tip tried, degrees.
    pub tips_deg: [f64; 2],
    /// Most of gravity's turning it may hold off.
    pub loft_max: f64,
    /// Drag over its own weight at which its engines begin to ease off.
    pub ease_from: f64,
    /// Drag of a tumbling empty stage, over its side's area.
    pub tumble_cd: f64,
    /// The jet: Mach number at the nozzle's mouth and ratio of heat capacities.
    pub exit_mach: f64,
    pub exhaust_gamma: f64,
    /// Least pressure at the mouth of an engine lit on the ground, over the
    /// air's: under it the flow tears off the nozzle, so none is built wider.
    pub exit_least: f64,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct AscentEvent {
    #[serde(rename = "t_s")]
    pub t: f64,
    /// ignition, release, clear, tip, mach-1, max-q, engine-out, cutoff,
    /// staging, lit, shed, steer, orbit, dry, holds.
    pub kind: String,
    pub text: String,
}

/// One moment of the climb. Times count from the release: the engines light
/// before zero.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct AscentTelemetry {
    #[serde(rename = "t_s")]
    pub t: f64,
    /// Above the pad.
    pub altitude_m: f64,
    /// Over the ground.
    pub speed_m_s: f64,
    pub vertical_m_s: f64,
    pub downrange_km: f64,
    /// As seen from the stars.
    pub orbit_speed_m_s: f64,
    /// What the crew feels.
    pub accel_g: f64,
    /// Where the rocket points above level, degrees.
    pub pitch_deg: f64,
    pub mass_kg: f64,
    pub q_pa: f64,
    pub mach: f64,
    pub air_pa: f64,
    /// 0 up: the stage that burns (or is about to).
    pub stage: usize,
    pub engines: u32,
    /// Share of the lit engines' full thrust.
    pub thrust: f64,
    /// Width each jet opens to, m, and the angle its edge turns out by.
    pub jet_m: f64,
    pub jet_deg: f64,
    pub phase: String,
}

/// How a stage was moving as it was let go: where its own flight starts.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct LetGo {
    /// Above the pad, and from it along the climb's heading.
    pub altitude_m: f64,
    pub downrange_km: f64,
    /// Over the ground, which turns with the world: forward along the climb's
    /// heading, and up.
    pub level_m_s: f64,
    pub vertical_m_s: f64,
    /// Where its nose points above level, degrees.
    pub pitch_deg: f64,
    /// All that fell away, and how much of that is propellant, kg.
    pub mass_kg: f64,
    pub propellant_kg: f64,
}

/// A dropped stage's way down, with no engine lit.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Dropped {
    pub stage: usize,
    pub name: String,
    /// Let go at, s.
    #[serde(rename = "t_s")]
    pub t: f64,
    pub let_go: LetGo,
    /// (s, m above the pad, km downrange), thinned.
    pub track: Vec<[f64; 3]>,
    /// (s, km downrange, m/s): None when it does not come down in the time flown.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub impact: Option<[f64; 3]>,
}

#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct AscentOutcome {
    /// orbit, short-of-orbit, stays-on-the-pad, stays-afloat.
    pub result: String,
    /// Release to cut-off, s.
    pub duration_s: f64,
    pub thrust_to_weight: f64,
    pub max_q_pa: f64,
    pub max_q_s: f64,
    pub peak_g: f64,
    pub target_m: f64,
    /// The orbit reached, m above the reference radius.
    pub lowest_m: f64,
    pub highest_m: f64,
    pub orbit_speed_m_s: f64,
    pub propellant_used_kg: f64,
    /// Left in the last stage, kg.
    pub propellant_left_kg: f64,
    pub mass_in_orbit_kg: f64,
    pub downrange_km: f64,
    /// How far it tipped over at the tower, degrees, and the share of
    /// gravity's turning it held off while the air was thick.
    pub tip_deg: f64,
    pub loft: f64,
    /// It stopped its engines on the way and lit them again at its orbit.
    pub drifts: bool,
    /// Where the rocket's push went, m/s: what its engines would give in empty
    /// space, and what gravity, drag and the air on the nozzles took of it.
    pub ideal_m_s: f64,
    pub gravity_loss_m_s: f64,
    pub drag_loss_m_s: f64,
    pub back_pressure_loss_m_s: f64,
    /// Launched afloat: when its engines' mouths came clear of the surface, and how fast.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub left_liquid_s: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub left_liquid_m_s: Option<f64>,
    pub why: Vec<String>,
}

#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Ascent {
    pub outcome: AscentOutcome,
    pub events: Vec<AscentEvent>,
    pub telemetry: Vec<AscentTelemetry>,
    pub dropped: Vec<Dropped>,
}

/// The blocks a climb runs, held for the loop.
pub(crate) struct Laws {
    pub(crate) thrust: Law,
    push: Law,
    drag: Law,
    rates: Law,
    ease: Law,
    steer: Law,
    pub(crate) orbit: Law,
    jet: Law,
}

/// Run a held law; NaN for each answer when it refuses.
pub(crate) fn ask<const N: usize>(l: &Law, x: &[f64]) -> [f64; N] {
    let mut out = [f64::NAN; N];
    if l.outputs() != N || l.run_into(x, &mut out).is_err() {
        return [f64::NAN; N];
    }
    out
}

impl Laws {
    pub(crate) fn take() -> Result<Laws, String> {
        let l = |n: &str| sse_physics::law(&format!("sse.launch.{n}"));
        Ok(Laws {
            thrust: l("thrust_in_air")?,
            push: l("air_push")?,
            drag: l("rocket_drag")?,
            rates: l("climb_rates")?,
            ease: l("ease_off")?,
            steer: l("steer_to_orbit")?,
            orbit: l("orbit_reached")?,
            jet: l("jet_width")?,
        })
    }
}

/// The air read once on even heights, so a trial flight asks a table.
pub(crate) struct AirTable {
    dz: f64,
    pub(crate) rows: Vec<AirAt>,
}

/// Steps of the air's table, and how high air is looked for, m.
const AIR_STEP_M: f64 = 250.0;
const AIR_TOP_M: f64 = 2.0e6;

impl AirTable {
    pub(crate) fn read(air: &dyn Fn(f64) -> AirAt, ground: f64, least: f64) -> AirTable {
        let mut rows = vec![];
        let mut z = 0.0;
        while z < AIR_TOP_M {
            let a = air(ground + z);
            rows.push(a);
            if a.density_kg_m3 < least {
                break;
            }
            z += AIR_STEP_M;
        }
        AirTable {
            dz: AIR_STEP_M,
            rows,
        }
    }
    /// The air at height `z` over the pad: straight between rows in the
    /// logarithm, none above the last.
    // plumbing: reading between two rows of a table already worked out.
    pub(crate) fn at(&self, z: f64) -> AirAt {
        let f = (z / self.dz).max(0.0);
        let k = f as usize;
        let (Some(a), Some(b)) = (self.rows.get(k), self.rows.get(k + 1)) else {
            return AirAt::default();
        };
        let f = f - k as f64;
        let mix = |a: f64, b: f64| {
            if a > 0.0 && b > 0.0 {
                a * m::exp(f * m::ln(b / a))
            } else {
                a * (1.0 - f)
            }
        };
        AirAt {
            density_kg_m3: mix(a.density_kg_m3, b.density_kg_m3),
            sound_m_s: a.sound_m_s + (b.sound_m_s - a.sound_m_s) * f,
            pressure_pa: mix(a.pressure_pa, b.pressure_pa),
        }
    }
    /// Height over the pad where the air is thinner than `least`.
    fn clear(&self, least: f64) -> f64 {
        self.rows
            .iter()
            .position(|a| a.density_kg_m3 < least)
            .unwrap_or(self.rows.len()) as f64
            * self.dz
    }
}

/// One kind of engine as flown.
#[derive(Clone, Debug)]
pub(crate) struct Lit {
    pub(crate) count: u32,
    pub(crate) vacuum_n: f64,
    pub(crate) ground_n: f64,
    pub(crate) flow: f64,
    exit_m: f64,
    stop_s: f64,
    ease: Option<(f64, f64, f64)>,
}

/// One atmosphere, the air engines' ground figures are quoted in, Pa.
fn quoted_pressure() -> f64 {
    sse_physics::constant_or_base("atm").unwrap_or(f64::NAN)
}

pub(crate) fn lit(p: &AscentPack, e: &Engines) -> Lit {
    let area = core::f64::consts::PI * e.exit_width_m * e.exit_width_m / 4.0;
    // Only the ground figures given: the outside air's push on the mouth comes
    // back as it thins, on the same flow, up to the widest mouth that works there.
    let widest = p.exit_least * (1.0 + p.exhaust_gamma * p.exit_mach * p.exit_mach);
    let freed = |ground: f64| {
        let most = if widest > 1.0 {
            ground * widest / (widest - 1.0)
        } else {
            f64::INFINITY
        };
        (ground + quoted_pressure() * area).min(most)
    };
    let vac = e.vacuum_thrust_n.or(e.thrust_n.map(freed)).unwrap_or(0.0);
    let isp = e.vacuum_isp_s.unwrap_or_else(|| {
        e.isp_s.unwrap_or(1.0)
            * e.thrust_n
                .map_or(1.0, |g| if g > 0.0 { vac / g } else { 1.0 })
    });
    // Only the vacuum figures given: what the outside air takes follows from the mouth's size.
    let ground = e
        .thrust_n
        .unwrap_or_else(|| (vac - quoted_pressure() * area).max(0.0));
    Lit {
        count: e.count,
        vacuum_n: vac,
        ground_n: ground,
        flow: sums::propellant_flow(vac, isp * G0),
        exit_m: e.exit_width_m,
        stop_s: e.stop_s.unwrap_or(f64::INFINITY),
        ease: e.ease.as_ref().map(|x| {
            (
                x.after_s,
                x.share,
                sums::propellant_flow(x.share * vac, x.vacuum_isp_s * G0),
            )
        }),
    }
}

impl Lit {
    /// (vacuum thrust, ground thrust, flow) of one engine `t` after lighting.
    pub(crate) fn now(&self, t: f64) -> (f64, f64, f64) {
        match self.ease {
            Some((after, share, flow)) if t >= after => (
                self.vacuum_n * share,
                (self.ground_n - self.vacuum_n * (1.0 - share)).max(0.0),
                flow,
            ),
            _ => (self.vacuum_n, self.ground_n, self.flow),
        }
    }
}

struct Live {
    /// What it may still burn on the way up: what it keeps back is not in it.
    fuel: f64,
    engines: Vec<Lit>,
    sheds: Vec<Shed>,
    lit_at: f64,
    gone: bool,
}

/// Seen from the stars, in the plane of the climb.
#[derive(Clone, Copy)]
pub(crate) struct State {
    pub(crate) h: f64,
    pub(crate) u: f64,
    pub(crate) w: f64,
    pub(crate) x: f64,
}

/// What the crew chooses before it leaves: how far it tips over once clear of
/// the tower, the share of gravity's turning it holds off on the way up, and
/// whether it stops its engines once it will drift to its orbit's height, to
/// light them again there (a strong rocket does better so) or burns on.
#[derive(Clone, Copy, Default)]
struct Way {
    tip_deg: f64,
    loft: f64,
    drift: bool,
    /// It climbs straight up until the air is thinner than this, Pa: 0 tips as soon as it is clear of its tower.
    thin_pa: f64,
}

/// Where a climb that drifts has got to.
#[derive(Clone, Copy, PartialEq)]
enum Drift {
    Climbing,
    Drifting,
    Closing,
}

/// A rocket that leaves from the liquid it floats in: no pad, no hold.
pub struct Wet<'a> {
    pub liquid: &'a crate::float::Liquid,
    /// Its hull from the mouths of its engines up, full, its ballast let go.
    pub hull: &'a crate::float::Hull,
    /// How deep the mouths are as they light, m.
    pub mouth_m: f64,
    pub float: &'a crate::float::FloatPack,
}

/// The same, read once: how much of it is under at each depth of its mouths.
pub(crate) struct WetRun {
    laws: crate::float::Laws,
    density: f64,
    mouth_m: f64,
    /// Volume under and wetted sides by depth, evenly from none to the start's.
    rows: Vec<[f64; 2]>,
    face_m2: f64,
    with_kg: f64,
    drags: [f64; 2],
}

/// Rows of that table.
const WET_ROWS: usize = 240;

impl WetRun {
    fn read(w: &Wet) -> Result<WetRun, String> {
        w.hull.check()?;
        if !(w.mouth_m > 0.0 && w.mouth_m.is_finite()) {
            return Err("a launch afloat starts with its engines under the surface".into());
        }
        let laws = crate::float::Laws::take()?;
        let wide = w.hull.widest_m();
        let face_m2 = core::f64::consts::PI * wide * wide / 4.0;
        // Deep enough for one that sinks back under its own start.
        let rows = crate::float::by_depth(w.float, w.hull, 1.5 * w.mouth_m, WET_ROWS)?;
        Ok(WetRun {
            density: w.liquid.density_kg_m3,
            mouth_m: w.mouth_m,
            rows,
            face_m2,
            with_kg: laws.with_it(w.liquid.density_kg_m3, face_m2, 0.5 * wide),
            drags: [w.float.face_drag, w.float.skin_drag],
            laws,
        })
    }
    /// Volume under and wetted sides with the mouths this deep.
    fn at(&self, deep: f64) -> [f64; 2] {
        let f = (deep / (1.5 * self.mouth_m)).clamp(0.0, 1.0) * (WET_ROWS - 1) as f64;
        let k = (f as usize).min(WET_ROWS - 2);
        let (a, b, f) = (self.rows[k], self.rows[k + 1], f - k as f64);
        [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]
    }
    /// The push it feels, m/s², with this thrust and mass, its mouths `deep` under and rising at `w`.
    fn push(&self, thrust: f64, mass: f64, deep: f64, w: f64, g: f64) -> f64 {
        let [volume, sides] = self.at(deep);
        let [d] = ask(
            &self.laws.drag,
            &[
                self.density,
                w,
                self.face_m2,
                sides,
                self.drags[0],
                self.drags[1],
            ],
        );
        let [p] = ask(
            &self.laws.push,
            &[
                thrust,
                self.density,
                volume,
                mass,
                self.with_kg,
                if w < 0.0 { -d } else { d },
                g,
            ],
        );
        p
    }
    fn pressure(&self, deep: f64, air_pa: f64, g: f64) -> f64 {
        let [p] = ask(&self.laws.press, &[self.density, g, deep, air_pa]);
        p
    }
}

pub(crate) struct Flight<'a> {
    pub(crate) wet: Option<&'a WetRun>,
    pub(crate) p: &'a AscentPack,
    pub(crate) s: &'a Site<'a>,
    pub(crate) v: &'a Rocket,
    pub(crate) laws: &'a Laws,
    pub(crate) air: &'a AirTable,
    pub(crate) target_m: f64,
}

/// What a step needs of the air round the rocket.
pub(crate) struct Around {
    pub(crate) air: AirAt,
    pub(crate) va: f64,
    pub(crate) path: f64,
    pub(crate) q: f64,
    pub(crate) mach: f64,
    pub(crate) heat: f64,
}

impl Flight<'_> {
    /// The place, its air and the rocket's way through it.
    // plumbing: geometry of moving over a turning ball: the way through its air, and that way's slant.
    pub(crate) fn around(&self, c: State) -> Around {
        let air = self.air.at(c.h - self.s.ground_m);
        // The air turns with the world, faster the higher it is.
        let r = self.s.radius_m + c.h;
        let ua = c.u - self.s.spin_m_s * r / self.s.radius_m;
        let va = m::hypot(ua, c.w);
        let [q, mach, heat] = ask(&self.laws.push, &[air.density_kg_m3, va, air.sound_m_s]);
        Around {
            air,
            va,
            path: if va > 0.5 {
                m::atan2(c.w, ua)
            } else {
                core::f64::consts::FRAC_PI_2
            },
            q,
            mach,
            heat,
        }
    }

    /// One RK4 step at a steady push and drag.
    pub(crate) fn step(
        &self,
        c: State,
        dt: f64,
        push: f64,
        pitch: f64,
        slow: f64,
        path: f64,
    ) -> State {
        let (g, r) = (self.s.gravity_m_s2, self.s.radius_m);
        let d = |c: State| -> [f64; 4] {
            let [du, dw, x] = ask(
                &self.laws.rates,
                &[push, pitch, slow, path, g, r, c.h, c.u, c.w],
            );
            [c.w, du, dw, x]
        };
        let go = |k: [f64; 4], f: f64| State {
            h: c.h + f * k[0],
            u: c.u + f * k[1],
            w: c.w + f * k[2],
            x: c.x + f * k[3],
        };
        let k1 = d(c);
        let k2 = d(go(k1, 0.5 * dt));
        let k3 = d(go(k2, 0.5 * dt));
        let k4 = d(go(k3, dt));
        let sum = core::array::from_fn(|i| (k1[i] + 2.0 * k2[i] + 2.0 * k3[i] + k4[i]) / 6.0);
        go(sum, dt)
    }

    /// Let something fall from here: tumbling, no push, until it meets the ground.
    /// `pitch`: where its nose points; `mass`, all of it, `fuel` of it propellant.
    // plumbing: how fast the turning ground goes by under it, as `around` has it.
    fn fall(
        &self,
        from: State,
        t0: f64,
        stage: usize,
        pitch: f64,
        [mass, fuel]: [f64; 2],
    ) -> Dropped {
        let st = &self.v.stages[stage];
        let r = self.s.radius_m + from.h;
        let let_go = LetGo {
            altitude_m: from.h - self.s.ground_m,
            downrange_km: (from.x - self.s.spin_m_s * t0) / 1000.0,
            level_m_s: from.u - self.s.spin_m_s * r / self.s.radius_m,
            vertical_m_s: from.w,
            pitch_deg: pitch.to_degrees(),
            mass_kg: mass,
            propellant_kg: fuel,
        };
        let side = st.length_m * st.width_m * self.p.tumble_cd;
        let mut c = from;
        let mut t = t0;
        let mut track = vec![];
        let mut next = t0;
        let ranged = |c: State, t: f64| (c.x - self.s.spin_m_s * t) / 1000.0;
        let mut impact = None;
        while t - t0 < self.p.max_s {
            if t >= next {
                track.push([t, c.h - self.s.ground_m, ranged(c, t)]);
                next += 5.0 * self.p.telemetry_s;
            }
            let a = self.around(c);
            let slow = a.q * side / mass;
            // Short steps where the air bites hard.
            let dt = (0.05 * a.va / slow.max(1e-9)).clamp(0.02, 0.5);
            c = self.step(c, dt, 0.0, 0.0, slow, a.path);
            t += dt;
            if c.h <= self.s.ground_m || !c.h.is_finite() {
                impact = Some([t, ranged(c, t), a.va]);
                track.push([t, 0.0, ranged(c, t)]);
                break;
            }
        }
        Dropped {
            stage,
            name: st.name.clone(),
            t: t0,
            let_go,
            track,
            impact,
        }
    }

    /// Burn time left and to the wanted speed: walk the stages still to burn.
    fn time_to_go(&self, live: &[Live], mass: f64, t: f64, need: f64) -> f64 {
        self.burn_to(live, mass, t, need).0
    }

    /// That time, and the speed still missing once all of it has burned.
    fn burn_to(&self, live: &[Live], mass: f64, t: f64, need: f64) -> (f64, f64) {
        let (mut left, mut time, mut mass) = (need, 0.0, mass);
        for (k, l) in live.iter().enumerate() {
            if l.gone {
                continue;
            }
            let on = if l.lit_at.is_finite() {
                t - l.lit_at
            } else {
                0.0
            };
            let (mut f, mut flow) = (0.0, 0.0);
            for e in l.engines.iter().filter(|e| on < e.stop_s) {
                let n = e.now(on);
                f += n.0 * f64::from(e.count);
                flow += n.2 * f64::from(e.count);
            }
            if flow > 0.0 && l.fuel > 0.0 {
                let ve = f / flow;
                let dv = sums::stage_dv(ve, mass, mass - l.fuel);
                if dv >= left {
                    return (time + sums::burn_time(left, ve, mass, f), 0.0);
                }
                left -= dv;
                time += l.fuel / flow;
            }
            mass -= l.fuel + self.v.stages[k].keep_kg + self.v.stages[k].dry_kg;
            time += self.gap(k + 1);
        }
        (time, left)
    }

    /// Whether all its propellant, burned with no air and no weight, would take it to its orbit's speed: if not, no way up can.
    // plumbing: the stages' own speeds added up by the block for each, against the speed the ground gives it.
    fn could_reach(&self) -> bool {
        let r = self.s.radius_m + self.target_m;
        let mu = self.s.gravity_m_s2 * self.s.radius_m * self.s.radius_m;
        let [_, _, wanted] = ask(&self.laws.orbit, &[r, self.s.spin_m_s.max(1.0), 0.0, mu]);
        let need = wanted - self.s.spin_m_s;
        self.burn_to(&self.full(), self.v.mass_kg(), 0.0, need).1 <= 0.0
    }

    /// Its stages before the engines light.
    fn full(&self) -> Vec<Live> {
        let of = |x: &Stage| Live {
            fuel: x.propellant_kg - x.keep_kg,
            engines: x.engines.iter().map(|e| lit(self.p, e)).collect(),
            sheds: x.sheds.clone(),
            lit_at: f64::INFINITY,
            gone: false,
        };
        self.v.stages.iter().map(of).collect()
    }

    fn gap(&self, k: usize) -> f64 {
        self.v
            .stages
            .get(k)
            .map_or(0.0, |s| s.gap_s.unwrap_or(self.p.gap_s))
    }

    /// Fly it once with this tip. `log`: keep the telemetry and the falls.
    fn fly(&self, way: Way, dt0: f64, log: bool) -> Ascent {
        let (p, s, v) = (self.p, self.s, self.v);
        let mut out = Ascent::default();
        let mut live = self.full();
        let face = core::f64::consts::PI * v.width_m * v.width_m / 4.0;
        let point = [Taper {
            from_m: 0.0,
            to_m: v.width_m,
            length_m: 2.0 * v.width_m,
        }];
        let tapers = if v.tapers.is_empty() {
            &point[..]
        } else {
            &v.tapers
        };
        let nose: f64 = tapers
            .iter()
            .filter(|t| t.to_m > t.from_m && t.length_m >= 0.0)
            .map(|t| {
                let [n] = sums::run(
                    "sse.launch.nose_shape",
                    &[t.from_m, t.to_m, t.length_m, v.width_m],
                );
                n
            })
            .sum();
        let limit = v.g_limit.unwrap_or(p.g_limit) * G0;
        let mu = s.gravity_m_s2 * s.radius_m * s.radius_m;
        let [_, _, wanted] = ask(
            &self.laws.orbit,
            &[s.radius_m + self.target_m, s.spin_m_s.max(1.0), 0.0, mu],
        );
        let full_mass = v.mass_kg();
        let fuel0: f64 = v.stages.iter().map(|x| x.propellant_kg).sum();
        let mut mass = full_mass;
        // Afloat, its mouths start under the surface the heights count from.
        let below = self.wet.map_or(0.0, |w| w.mouth_m);
        let mut c = State {
            h: s.ground_m - below,
            u: s.spin_m_s,
            w: 0.0,
            x: 0.0,
        };
        let up = core::f64::consts::FRAC_PI_2;
        let loft = way.loft;
        let (tip, turn) = (
            way.tip_deg.to_radians(),
            (p.nose_swing_m_s / v.length_m.max(1.0)).min(10.0_f64.to_radians()),
        );
        let clear = p.clear_lengths * v.length_m.max(10.0);
        // Nothing holds a floating rocket: it moves as its engines build.
        let mut t = if self.wet.is_some() { 0.0 } else { -p.lead_s };
        let mut next = t;
        // The first group: strap-ons and the stage they stand beside.
        let mut core = 0;
        while v.stages[core].beside {
            core += 1;
        }
        let base = core;
        live[..=core].iter_mut().for_each(|l| l.lit_at = 0.0);
        let mut lights_at = f64::NEG_INFINITY;
        let mut pitch = up;
        let mut held = self.wet.is_none();
        // Read on the way out: the push it leaves the surface with.
        let mut weigh = self.wet.is_some();
        let mut phase = if held { "hold" } else { "wet" };
        let mut following = false;
        let mut drift = Drift::Climbing;
        let (mut said_mach, mut said_q) = (false, false);
        let (mut best_q, mut best_q_s) = (0.0, 0.0);
        let mut say = |t: f64, kind: &str, text: String| {
            if log {
                out.events.push(AscentEvent {
                    t,
                    kind: kind.into(),
                    text,
                });
            }
        };
        say(
            t,
            "ignition",
            match self.wet {
                Some(w) => format!("engines lit {:.0} m below the surface", w.mouth_m),
                None => "engines lit, held on the pad".into(),
            },
        );
        let mut tel = vec![];
        let mut dropped = vec![];
        let o = &mut out.outcome;
        o.tip_deg = way.tip_deg;
        o.drifts = way.drift;
        o.loft = loft;
        o.target_m = self.target_m;
        o.result = "short-of-orbit".into();
        while t < p.max_s {
            let a = self.around(c);
            let z = c.h - s.ground_m;
            // Still in the liquid: its mouths push out against that much more.
            let wet = self.wet.filter(|_| z < 0.0);
            let around_pa = wet.map_or(a.air.pressure_pa, |w| {
                w.pressure(-z, a.air.pressure_pa, s.gravity_m_s2)
            });
            if self.wet.is_some() && wet.is_none() && phase == "wet" {
                phase = "rise";
                o.left_liquid_s = Some(t);
                o.left_liquid_m_s = Some(c.w);
                weigh = true;
                say(
                    t,
                    "clear-of-liquid",
                    format!("clear of the surface at {:.0} m/s", c.w),
                );
            }
            // What burns now, and how hard.
            let build = if held {
                ((t + p.watch_s + p.build_s) / p.build_s).clamp(0.0, 1.0)
            } else if self.wet.is_some() {
                (t / p.build_s).clamp(0.0, 1.0)
            } else {
                1.0
            };
            let burning = t >= lights_at && drift != Drift::Drifting;
            let first = live.iter().position(|l| !l.gone).unwrap_or(core);
            let (mut f, mut f_vac, mut mouths, mut n) = (0.0, 0.0, 0.0, 0);
            let mut dt = dt0;
            let mut flows = [0.0; 16];
            let mut jet_of = None;
            if burning {
                for k in first..=core {
                    let l = &live[k];
                    if l.gone || l.fuel <= 0.0 {
                        continue;
                    }
                    let on = t - l.lit_at;
                    for e in l.engines.iter().filter(|e| e.count > 0 && on < e.stop_s) {
                        let (vac, gnd, flow) = e.now(on);
                        let [one] = ask(&self.laws.thrust, &[vac, gnd, around_pa]);
                        let k_n = f64::from(e.count);
                        f += one * k_n * build;
                        f_vac += vac * k_n * build;
                        flows[k] += flow * k_n * build;
                        mouths += e.exit_m * e.exit_m * k_n;
                        n += e.count;
                        jet_of = jet_of.or(Some((vac, e.exit_m)));
                        if e.stop_s > on {
                            dt = dt.min(e.stop_s - on + 1e-6);
                        }
                    }
                    if flows[k] > 0.0 {
                        dt = dt.min(l.fuel / flows[k]);
                    }
                }
            } else if t < lights_at {
                dt = dt.min(lights_at - t);
            }
            if held {
                dt = dt.min(-t).max(1e-6);
            }
            if weigh && f > 0.0 && build >= 1.0 {
                o.thrust_to_weight = f / (mass * s.gravity_m_s2);
                weigh = wet.is_some();
            }
            // The load may feel only so much: engines are shut in balance, the last throttled.
            let mut ease = 1.0;
            if !held && f / mass > limit {
                let l = &mut live[core];
                let on = t - l.lit_at;
                let running = l
                    .engines
                    .iter()
                    .filter(|e| on < e.stop_s)
                    .map(|e| e.count)
                    .sum::<u32>();
                let shut = if running % 2 == 1 { 1 } else { 2 };
                let pick = l
                    .engines
                    .iter_mut()
                    .filter(|e| on < e.stop_s && e.count >= shut)
                    .min_by_key(|e| e.count);
                match pick {
                    Some(e) if running > shut => {
                        e.count -= shut;
                        say(
                            t,
                            "engine-out",
                            format!(
                                "{shut} of {running} engines shut to keep the push under {:.1} g",
                                limit / G0
                            ),
                        );
                        continue;
                    }
                    _ => ease = limit * mass / f,
                }
            }
            f *= ease;
            f_vac *= ease;
            flows.iter_mut().for_each(|x| *x *= ease);
            let push = match wet {
                Some(w) => w.push(f, mass, -z, c.w, s.gravity_m_s2),
                None => f / mass,
            };
            // How far the burning mouths fill its foot.
            let filled = (mouths / (v.width_m * v.width_m)).min(1.0);
            let [cd] = ask(
                &self.laws.drag,
                &[a.mach, a.q, v.length_m, v.width_m, nose, filled],
            );
            let slow = if held || wet.is_some() {
                0.0
            } else {
                a.q * cd * face / mass
            };
            // Past the speed at which the air holds it back as hard as its own weight, more push only heats the air:
            // its engines ease off. Below the share they ease from, nothing is asked.
            let pull = s.radius_m / (s.radius_m + c.h);
            let weight = s.gravity_m_s2 * pull * pull;
            let push = if slow > p.ease_from * weight && push > 0.0 {
                let [less] = ask(&self.laws.ease, &[push, slow, weight, p.ease_from]);
                let share = less / push;
                f *= share;
                f_vac *= share;
                ease *= share;
                flows.iter_mut().for_each(|x| *x *= share);
                less
            } else {
                push
            };
            // Where to point.
            let want = if held || z < clear || way.thin_pa > 0.0 && a.air.pressure_pa > way.thin_pa
            {
                up
            } else if drift == Drift::Drifting {
                // Nose brought level while it drifts, as far off the wind as it can
                // bear: a long rocket swings slowly, and one lit again while still
                // pointing up would climb hard past its orbit.
                let off = p.side_load_pa / a.q.max(1.0);
                0.0_f64.clamp(a.path - off, a.path + off)
            } else if way.drift && drift == Drift::Climbing && said_q && a.q < p.steer_q_pa {
                m::atan2(c.w, c.u)
            } else if drift == Drift::Closing
                || !way.drift
                    && (a.air.density_kg_m3 <= 0.0
                        || (said_q && (core > base || a.q < p.steer_q_pa)))
            {
                if phase != "steer" {
                    phase = "steer";
                    say(
                        t,
                        "steer",
                        format!("steering itself to orbit from {:.0} km", z / 1000.0),
                    );
                }
                let need = (wanted - c.u).max(0.0) / m::cos(pitch).clamp(0.5, 1.0);
                let go = self.time_to_go(&live, mass, t, need);
                let aim = if go > 10.0 && push > 0.0 {
                    let [sine] = ask(
                        &self.laws.steer,
                        &[
                            self.target_m - c.h,
                            c.w,
                            go,
                            push,
                            s.gravity_m_s2,
                            s.radius_m,
                            c.h,
                            c.u,
                        ],
                    );
                    m::atan2(sine, m::sqrt((1.0 - sine * sine).max(0.0)))
                } else {
                    pitch
                };
                let off = p.side_load_pa / a.q.max(1.0);
                aim.clamp(a.path - off, a.path + off)
            } else if following {
                // Along the wind, but for the share of gravity's turning it holds off.
                let hold = loft * s.gravity_m_s2 * m::cos(a.path) / push.max(1e-3);
                let off = p.side_load_pa / a.q.max(1.0);
                a.path + hold.min(off).min(0.5)
            } else {
                if phase == "rise" {
                    phase = "tip";
                    say(
                        t,
                        "clear",
                        if way.thin_pa > 0.0 {
                            format!(
                                "straight up through the thick air, tipping over at {:.0} km and {:.0} m/s",
                                z / 1000.0,
                                a.va
                            )
                        } else if self.wet.is_some() {
                            format!("well clear at {:.0} m/s, tipping over", a.va)
                        } else {
                            format!("clear of the tower at {:.0} m/s, tipping over", a.va)
                        },
                    );
                }
                if a.path <= up - tip {
                    following = true;
                    phase = "turn";
                }
                if way.thin_pa > 0.0 {
                    // Fast by now: it leans out of the wind only as far as its body can bear.
                    let off = p.side_load_pa / a.q.max(1.0);
                    (up - tip).clamp(a.path - off, a.path + off)
                } else {
                    up - tip
                }
            };
            pitch += (want - pitch).clamp(-turn * dt, turn * dt);
            // Marks along the way.
            if !held {
                if a.mach >= 1.0 && !said_mach && a.air.density_kg_m3 > 0.0 {
                    said_mach = true;
                    say(
                        t,
                        "mach-1",
                        format!("faster than sound at {:.1} km", z / 1000.0),
                    );
                }
                if a.q > best_q {
                    (best_q, best_q_s) = (a.q, t);
                } else if !said_q && a.q < 0.95 * best_q && best_q > 1000.0 {
                    said_q = true;
                    say(
                        best_q_s,
                        "max-q",
                        format!("the air pushes hardest: {:.1} kPa", best_q / 1000.0),
                    );
                }
            }
            if log && (t >= next || held && t + dt >= 0.0) {
                next = t + if t < 30.0 {
                    p.telemetry_s.min(1.0)
                } else {
                    p.telemetry_s
                };
                let (jet_m, jet_deg) = match jet_of {
                    Some((vac, w)) if w > 0.0 => {
                        let [_, wide, turn] = ask(
                            &self.laws.jet,
                            &[
                                vac,
                                w,
                                p.exit_mach,
                                p.exhaust_gamma,
                                a.air.pressure_pa.max(1e-3),
                            ],
                        );
                        (wide, turn.to_degrees())
                    }
                    _ => (0.0, 0.0),
                };
                tel.push(AscentTelemetry {
                    t,
                    altitude_m: z,
                    speed_m_s: a.va,
                    vertical_m_s: c.w,
                    downrange_km: (c.x - s.spin_m_s * t.max(0.0)) / 1000.0,
                    orbit_speed_m_s: m::hypot(c.u, c.w),
                    accel_g: if held {
                        s.gravity_m_s2 / G0
                    } else {
                        (push - slow).abs() / G0
                    },
                    pitch_deg: pitch.to_degrees(),
                    mass_kg: mass,
                    q_pa: a.q,
                    mach: a.mach,
                    air_pa: a.air.pressure_pa,
                    stage: core,
                    engines: if build > 0.0 { n } else { 0 },
                    thrust: build * ease * f64::from(u8::from(n > 0)),
                    jet_m,
                    jet_deg,
                    phase: if burning {
                        phase.into()
                    } else {
                        "coast".into()
                    },
                });
            }
            // Cut off once it goes as fast as a circle here needs.
            if !held {
                let r = s.radius_m + c.h;
                let [low, high, circle] = ask(&self.laws.orbit, &[r, c.u, c.w, mu]);
                let short = circle - m::hypot(c.u, c.w);
                if !low.is_finite() {
                    o.why
                        .push("the physics in force cannot fly this climb".into());
                    break;
                }
                o.lowest_m = low - s.radius_m;
                o.highest_m = high - s.radius_m;
                if way.drift && drift == Drift::Climbing {
                    let near = self.target_m - o.highest_m;
                    if near <= 0.0 && o.highest_m > 0.0 {
                        drift = Drift::Drifting;
                        say(
                            t,
                            "drift",
                            format!(
                                "engines stopped, drifting up to {:.0} km",
                                o.highest_m / 1000.0
                            ),
                        );
                        continue;
                    }
                    // Its high point runs away fast near the end.
                    if near < 0.3 * self.target_m {
                        dt = dt.min(0.02);
                    }
                } else if drift == Drift::Drifting {
                    let down = self.s.gravity_m_s2 * (self.s.radius_m / r) * (self.s.radius_m / r)
                        - c.u * c.u / r;
                    let go = self.time_to_go(&live, mass, t, (wanted - c.u).max(0.0));
                    // Not before its nose has come round, or the burn starts by climbing.
                    let round = pitch <= want + turn * dt;
                    if c.w <= 0.0 || round && c.w / down.max(1e-6) <= 0.5 * go {
                        drift = Drift::Closing;
                        say(t, "lit", "engines lit again to close the orbit".into());
                    }
                } else if short <= 1e-3 {
                    if o.lowest_m > s.ground_m + 0.8 * (self.target_m - s.ground_m) {
                        o.result = "orbit".into();
                        say(
                            t,
                            "orbit",
                            format!(
                                "cut-off in orbit, {:.0} by {:.0} km",
                                o.lowest_m / 1000.0,
                                o.highest_m / 1000.0
                            ),
                        );
                    } else {
                        o.why.push(format!(
                            "its engines stopped with its low point only {:.0} km up",
                            o.lowest_m / 1000.0
                        ));
                    }
                    break;
                }
                if push > 0.0 && short > 0.0 {
                    dt = dt.min((short / push).max(1e-3));
                }
            }
            // Step.
            let used: f64 = flows.iter().sum::<f64>() * dt;
            if held {
                t += dt;
                if t >= -1e-5 {
                    t = 0.0;
                    held = false;
                    phase = "rise";
                    o.thrust_to_weight = f / ((mass - used) * s.gravity_m_s2);
                    if o.thrust_to_weight <= 1.0 {
                        o.result = "stays-on-the-pad".into();
                        o.why.push(format!(
                            "its engines push {:.2} times its weight here: it cannot leave the pad",
                            o.thrust_to_weight
                        ));
                        say(t, "holds", "engines shut: too weak to lift it".into());
                        for (l, x) in live.iter_mut().zip(flows) {
                            l.fuel = (l.fuel - x * dt).max(0.0);
                        }
                        break;
                    }
                    say(
                        t,
                        "release",
                        format!("let go, pushing {:.2} times its weight", o.thrust_to_weight),
                    );
                }
            } else {
                let mid = mass - 0.5 * used;
                let (push, slow) = match wet {
                    Some(w) => (w.push(f, mid, -z, c.w, s.gravity_m_s2), 0.0),
                    None => (f / mid, slow * mass / mid),
                };
                let sine = c.w / m::hypot(c.u, c.w).max(1e-9);
                let pull = s.radius_m / (s.radius_m + c.h);
                o.ideal_m_s += f_vac / mid * dt;
                o.back_pressure_loss_m_s += (f_vac - f) / mid * dt;
                o.drag_loss_m_s += slow * dt;
                o.gravity_loss_m_s += s.gravity_m_s2 * pull * pull * sine * dt;
                o.peak_g = o.peak_g.max((push - slow).abs() / G0);
                c = self.step(c, dt, push, pitch, slow, a.path);
                t += dt;
                if let Some(w) = wet {
                    if w.mouth_m + z < -0.5 * w.mouth_m || t > p.build_s && c.w <= 0.0 {
                        o.result = "stays-afloat".into();
                        o.why.push(format!(
                            "its engines push {:.2} times its weight here: it cannot leave the surface",
                            o.thrust_to_weight
                        ));
                        say(t, "holds", "engines shut: too weak to lift it out".into());
                        break;
                    }
                } else if self.wet.is_some()
                    && phase == "rise"
                    && o.thrust_to_weight <= 1.0
                    && c.w <= 0.0
                {
                    // Its lift threw it up out of the liquid, and its engines cannot keep it there.
                    o.result = "stays-afloat".into();
                    o.why.push(format!(
                        "its engines push {:.2} times its weight here: it bobs up and falls back",
                        o.thrust_to_weight
                    ));
                    say(t, "holds", "engines shut: too weak to lift it".into());
                    break;
                } else if c.h < s.ground_m {
                    o.why.push("it fell back to the ground".into());
                    say(t, "crash", "fell back to the ground".into());
                    break;
                }
            }
            for (l, x) in live.iter_mut().zip(flows) {
                l.fuel -= x * dt;
                if l.fuel < 1e-6 {
                    l.fuel = 0.0;
                }
            }
            mass -= used;
            // Drop what is not wanted any more.
            let on = t - live[core].lit_at;
            if burning && !held {
                let heat = a.heat;
                let sheds = &mut live[core].sheds;
                let mut k = 0;
                while k < sheds.len() {
                    let due = match sheds[k].after_s {
                        Some(x) => on >= x,
                        None => said_q || a.air.density_kg_m3 <= 0.0,
                    } && (sheds[k].after_s.is_some() || heat < p.shed_heat_w_m2);
                    if due {
                        let x = sheds.remove(k);
                        mass -= x.mass_kg;
                        say(t, "shed", format!("{} dropped", x.name));
                    } else {
                        k += 1;
                    }
                }
            }
            let last = core;
            for k in first..=last {
                let on = t - live[k].lit_at;
                let done = live[k].fuel <= 0.0
                    || live[k]
                        .engines
                        .iter()
                        .all(|e| e.count == 0 || on >= e.stop_s);
                if held || !burning || live[k].gone || !done {
                    continue;
                }
                let st = &v.stages[k];
                if k == core && core + 1 == live.len() {
                    let kept = if st.keep_kg > 0.0 {
                        "has only what it keeps back"
                    } else {
                        "is empty"
                    };
                    say(t, "dry", format!("{} {kept}", st.name));
                    o.why.push(format!(
                        "it ran dry {:.0} m/s short of orbit",
                        wanted - m::hypot(c.u, c.w)
                    ));
                    lights_at = f64::INFINITY;
                    continue;
                }
                // What the stage carried and never dropped goes with it.
                let aboard = live[k].fuel + st.keep_kg;
                let falls =
                    st.dry_kg + aboard + live[k].sheds.iter().map(|x| x.mass_kg).sum::<f64>();
                live[k].gone = true;
                mass -= falls;
                say(
                    t,
                    "staging",
                    format!(
                        "{} {} at {:.0} km",
                        st.name,
                        if st.keep_kg > 0.0 {
                            format!(
                                "is let go with {:.0} t of propellant kept back",
                                aboard / 1000.0
                            )
                        } else {
                            "is empty and falls away".into()
                        },
                        (c.h - s.ground_m) / 1000.0
                    ),
                );
                if log {
                    dropped.push(self.fall(c, t, k, pitch, [falls, aboard]));
                }
                if k == last {
                    core = v.next_core(core);
                    lights_at = t + self.gap(core);
                    for l in live.iter_mut().filter(|l| !l.gone).take(1) {
                        l.lit_at = lights_at;
                    }
                    live[core].lit_at = lights_at;
                    say(lights_at, "lit", format!("{} lit", v.stages[core].name));
                    break;
                }
            }
            if lights_at == f64::INFINITY {
                break;
            }
        }
        o.duration_s = t.max(0.0);
        (o.max_q_pa, o.max_q_s) = (best_q, best_q_s);
        o.orbit_speed_m_s = m::hypot(c.u, c.w);
        o.downrange_km = (c.x - s.spin_m_s * t.max(0.0)) / 1000.0;
        // What a dropped stage still had fell with it: not left, and not used.
        let still = |gone: bool| -> f64 {
            let these = live.iter().zip(&v.stages).filter(|(l, _)| l.gone == gone);
            these.map(|(l, x)| l.fuel + x.keep_kg).sum()
        };
        o.propellant_left_kg = still(false);
        o.propellant_used_kg = fuel0 - o.propellant_left_kg - still(true);
        o.mass_in_orbit_kg = mass;
        out.telemetry = tel;
        out.dropped = dropped;
        out.events.order_by(|a, b| a.t.total_cmp(&b.t));
        out
    }
}

/// How good a trial's ending is: in orbit with more left is better, then the
/// nearer to orbit the better.
fn worth(o: &AscentOutcome, full: f64) -> f64 {
    if o.result == "orbit" {
        return 1.0 + o.mass_in_orbit_kg / full;
    }
    // Speed counts for most, but a path that dives back into the air is no use.
    let depth = (o.lowest_m / o.target_m.max(1.0)).clamp(-100.0, 1.0);
    -1.0 + 0.01 * depth
}

/// Fly a rocket from its pad to orbit. `target_m`: the orbit's height above
/// the reference radius (default the lowest one clear of the air).
// plumbing: a search: trial climbs, each flown by the blocks, and the best of them kept.
pub fn ascend(
    p: &AscentPack,
    s: &Site,
    v: &Rocket,
    target_m: Option<f64>,
) -> Result<Ascent, String> {
    ascend_from(p, s, None, v, target_m)
}

/// The same from a pad, or from the liquid it floats in (FL2).
// plumbing: a search: trial climbs, each flown by the blocks, and the best of them kept.
pub fn ascend_from(
    p: &AscentPack,
    s: &Site,
    wet: Option<&Wet>,
    v: &Rocket,
    target_m: Option<f64>,
) -> Result<Ascent, String> {
    v.check()?;
    let wet = wet.map(WetRun::read).transpose()?;
    let laws = Laws::take()?;
    let air = AirTable::read(s.air, s.ground_m, p.orbit_density * 0.01);
    let airy = air.rows[0].density_kg_m3 > 0.0;
    let target_m = target_m.unwrap_or_else(|| {
        s.ground_m
            + if airy {
                air.clear(p.orbit_density)
            } else {
                p.airless_orbit_m
            }
    });
    let f = Flight {
        wet: wet.as_ref(),
        p,
        s,
        v,
        laws: &laws,
        air: &air,
        target_m,
    };
    let full = v.mass_kg();
    let first = f.fly(Way::default(), p.trial_step_s, false);
    if matches!(
        first.outcome.result.as_str(),
        "stays-on-the-pad" | "stays-afloat"
    ) {
        return Ok(f.fly(Way::default(), p.step_s, true));
    }
    // The way up: a coarse look over tips (by their logarithm: a hair's tip at
    // the tower grows into a wide one), lofts and drifting or not, then
    // closing in on the best.
    let ends = p.tips_deg.map(m::ln);
    let way = |x: [f64; 2], drift: bool, thin_pa: f64| Way {
        tip_deg: m::exp(ends[0] + x[0].clamp(0.0, 1.0) * (ends[1] - ends[0])),
        loft: x[1].clamp(0.0, 1.0) * p.loft_max,
        drift,
        thin_pa,
    };
    // Every trial that got there, so that one that only just did can give way.
    let mut there: Vec<(f64, [f64; 2], bool)> = vec![];
    let mut try_at = |x: [f64; 2], d: bool, thin_pa: f64| {
        let w = worth(
            &f.fly(way(x, d, thin_pa), p.trial_step_s, false).outcome,
            full,
        );
        if w > 1.0 {
            there.push((w, x, d));
        }
        w
    };
    // The best that burns all the way, and the best that drifts.
    let mut look = |thin_pa: f64| {
        let mut tops = [([0.0, 0.0], f64::NEG_INFINITY); 2];
        for d in [false, true] {
            for i in 0..=LOOK[0] {
                for k in 0..=LOOK[1] {
                    let x = [
                        f64::from(i) / f64::from(LOOK[0]),
                        f64::from(k) / f64::from(LOOK[1]),
                    ];
                    let w = try_at(x, d, thin_pa);
                    if w > tops[usize::from(d)].1 {
                        tops[usize::from(d)] = (x, w);
                    }
                }
            }
        }
        tops
    };
    let got = |tops: &[([f64; 2], f64); 2]| tops[0].1.max(tops[1].1);
    let mut tops = look(0.0);
    // From deep in thick air the turn has to wait: gravity would have it over on its side before it is out.
    // So where nothing that tips at once gets there, it looks at going straight up first, until the air is this thin.
    let mut thin_pa = 0.0;
    if airy && got(&tops) < 1.0 && f.could_reach() {
        for k in THINNER {
            let pa = air.rows[0].pressure_pa * m::exp(-k);
            let t = look(pa);
            if got(&t) > got(&tops) {
                (tops, thin_pa) = (t, pa);
            }
        }
    }
    let place = |x: [f64; 2], drift: bool| way(x, drift, thin_pa);
    let mut close_in = |drift: bool| -> [f64; 2] {
        let (mut best, mut score) = tops[usize::from(drift)];
        let mut step = LOOK.map(|n| 0.5 / f64::from(n));
        for _ in 0..CLOSER {
            let at = best;
            // Tip and loft trade against each other, so it looks along the slants too.
            const WAYS: [[f64; 2]; 8] = [
                [1.0, 0.0],
                [-1.0, 0.0],
                [0.0, 1.0],
                [0.0, -1.0],
                [1.0, 1.0],
                [-1.0, -1.0],
                [1.0, -1.0],
                [-1.0, 1.0],
            ];
            for d in WAYS {
                let x = core::array::from_fn(|i| (at[i] + d[i] * step[i]).clamp(0.0, 1.0));
                let w = try_at(x, drift, thin_pa);
                if w > score {
                    (best, score) = (x, w);
                }
            }
            if best == at {
                step = step.map(|s| 0.5 * s);
            }
        }
        best
    };
    let drift = tops[1].1 > tops[0].1;
    let best = close_in(drift);
    let flown = f.fly(place(best, drift), p.step_s, true);
    if flown.outcome.result == "orbit" || tops[usize::from(drift)].1 < 1.0 {
        return Ok(flown);
    }
    // The best path can lie at the very edge of falling back, where the real
    // flight's finer steps tip it over. Then it looks as closely at the other
    // kind of path, and takes the best that still gets there when it is
    // steered a hair to either side: no one flies on a knife's edge.
    close_in(!drift);
    there.sort_by(|a, b| b.0.total_cmp(&a.0));
    let gets_there = |x: [f64; 2], d: bool| {
        let o = f.fly(place(x, d), p.step_s, false).outcome;
        o.result == "orbit"
    };
    let steady = |x: [f64; 2], d: bool| {
        let hairs = [[HAIR, 0.0], [-HAIR, 0.0], [0.0, HAIR], [0.0, -HAIR]];
        hairs
            .iter()
            .all(|h| gets_there([x[0] + h[0], x[1] + h[1]], d))
    };
    let mut there: Vec<_> = there.into_iter().map(|(_, x, d)| (x, d)).collect();
    there.dedup();
    there.retain(|(x, d)| gets_there(*x, *d));
    let pick = there.iter().find(|(x, d)| steady(*x, *d)).or(there.first());
    if let Some((x, d)) = pick {
        return Ok(f.fly(place(*x, *d), p.step_s, true));
    }
    Ok(flown)
}

/// The coarse look's steps over tips and lofts, and how often it then closes in.
const LOOK: [u32; 2] = [12, 4];
const CLOSER: u32 = 12;
/// How much thinner than at the start the air is where a climb straight up may tip over, as powers of e.
const THINNER: [f64; 6] = [1.0, 2.0, 3.0, 4.0, 6.0, 8.0];
/// A hair's difference in steering: a sixteenth of the coarse look's step over tips.
const HAIR: f64 = 1.0 / 192.0;

/// The climb's own hazards, in the one shape every hazard has.
pub fn hazards(p: &AscentPack, v: &Rocket, o: &AscentOutcome) -> Vec<Hazard> {
    let limit = v.g_limit.unwrap_or(p.g_limit);
    let h = |kind: &str, level: &str, why: String| Hazard {
        kind: kind.into(),
        level: level.into(),
        source: "ascent".into(),
        why,
    };
    let mut out = vec![h(
        "thrust",
        match o.thrust_to_weight {
            x if x <= 1.0 => "danger",
            x if x < 1.1 => "caution",
            _ => "ok",
        },
        format!(
            "pushes {:.2} times its weight as it is let go",
            o.thrust_to_weight
        ),
    )];
    if o.result != "stays-on-the-pad" && o.result != "stays-afloat" {
        out.push(h(
            "acceleration",
            level(o.peak_g, limit * 1.02),
            format!("peak {:.1} g against a limit of {limit:.1} g", o.peak_g),
        ));
        out.push(h(
            "orbit",
            if o.result == "orbit" { "ok" } else { "danger" },
            o.why.first().cloned().unwrap_or_else(|| {
                format!(
                    "reaches {:.0} by {:.0} km with {:.0} t of propellant left",
                    o.lowest_m / 1000.0,
                    o.highest_m / 1000.0,
                    o.propellant_left_kg / 1000.0
                )
            }),
        ));
    }
    out
}
