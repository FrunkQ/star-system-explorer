//! Comets whole (track SB4, SB5): what starlight does to an icy body.
//!
//! The body's ices take in starlight and give it back as a glow of heat and
//! as gas (Cowan and A'Hearn 1979). Where the gas is enough and the body's
//! pull is weak enough, the chain `sse.base.comet` starts: gas streams off,
//! carries dust with it, and holds off the star's wind. Every law is a block
//! of the `comet` family, so any of them, and when the chain starts, can be
//! changed. What is Rust here is a search by halves for the ice's
//! temperature, and the adding up of several ices.
//!
//! No distance is typed anywhere: water wakes near 3 AU of a Sun, carbon
//! dioxide near 10 and carbon monoxide far out because of their vapour
//! curves, which are the sheet's. Nothing here is stored.
//!
//! Only ice still at the surface can wake. A member that has sat where its
//! surface is warmer than the pack's `ice.survives_below_k` for the system's
//! age has lost its surface ice (the same rule its type label reads), so it
//! has no activity however much ice its bulk makeup holds. A GM-made comet
//! nucleus is a fresh arrival and keeps its ice.

use crate::settings::{CometSettings, Settings, VolatileSettings};
use crate::{Host, Member};
use serde::{Deserialize, Serialize};
use sse_formation::leftovers::Cloud;
use sse_physics::{starts, Law};
use std::collections::BTreeMap;

/// One ice's part in the activity.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Volatile {
    /// The sheet's substance id.
    pub id: String,
    /// Its share of the nucleus's ice, by mass.
    pub share_of_ice: f64,
    /// Temperature of a surface of this ice in balance with the sunlight, K.
    pub temperature_k: f64,
    /// Mass sublimating per square metre of that ice, kg m^-2 s^-1.
    pub flux_kg_m2_s: f64,
    /// Molecules leaving the whole nucleus each second.
    pub production_per_s: f64,
    /// Share of the absorbed sunlight that goes into sublimation.
    pub sunlight_share: f64,
    /// Distance from the star inside which it takes over half the sunlight, AU.
    pub onset_au: f64,
}

/// What a nucleus is doing at one distance from its star.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Activity {
    pub r_au: f64,
    /// Whether the chain started: an ice awake, and its gas fast enough to leave.
    pub active: bool,
    /// Why it did not start, in words, where there is ice to ask about.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub waiting: Option<String>,
    /// The awake ice making the most gas.
    pub dominant: Option<String>,
    pub volatiles: Vec<Volatile>,
    pub gas_kg_s: f64,
    pub dust_kg_s: f64,
    /// How fast the gas leaves, m/s.
    pub gas_speed_m_s: f64,
    /// The dominant gas's scale length (outflow speed x lifetime), km.
    pub coma_km: f64,
    /// Radius of the largest grain the gas carries off, m.
    pub largest_grain_m: f64,
    /// How far out the star's wind is held off, km.
    pub standoff_km: f64,
    /// Half the width of the tail of ions, km, and how fast it is swept along.
    pub ion_half_width_km: f64,
    pub ion_speed_km_s: f64,
    /// Speed of the star's wind there, km/s.
    pub wind_km_s: f64,
}

/// An icy body as its comet chain sees it, whoever knows its numbers.
#[derive(Clone, PartialEq, Debug)]
pub struct Nucleus {
    /// Its address, for the note of what ran.
    pub thing: String,
    /// Its facts, SI: `body.radius`, `body.mass`, `body.albedo_geometric`,
    /// `body.active_fraction` (the share of the surface that gives off gas)
    /// and `makeup.ice` (over the whole body; 0 where none is left at the surface).
    pub facts: std::collections::BTreeMap<&'static str, f64>,
    /// Each of the settings' volatiles' share of that ice, by mass.
    pub shares: Vec<f64>,
}

impl Nucleus {
    pub fn of(member: &Member, shares: &[f64], s: &Settings) -> Nucleus {
        let ice = if keeps_surface_ice(member, s) {
            member.makeup.ice
        } else {
            0.0
        };
        Nucleus {
            thing: member.address.clone(),
            facts: [
                ("body.radius", member.diameter_km * 500.0),
                ("body.mass", member.mass_kg),
                ("body.albedo_geometric", member.albedo),
                ("body.active_fraction", s.comet.active_fraction),
                ("makeup.ice", ice),
            ]
            .into(),
            shares: shares.to_vec(),
        }
    }
    /// One of its facts; 0 where it has none.
    pub fn is(&self, fact: &str) -> f64 {
        self.facts.get(fact).copied().unwrap_or(0.0)
    }
    /// Its whole surface, m².
    pub fn surface_m2(&self) -> f64 {
        let r = self.is("body.radius");
        4.0 * std::f64::consts::PI * r * r
    }
}

/// The shares of water, CO2 and CO in a cloud's ice (formation's solid
/// groups 3, 4 and 5), in the order of the settings' volatiles.
pub fn ice_shares(cloud: &Cloud, s: &CometSettings) -> Vec<f64> {
    let kg: Vec<f64> = s
        .volatiles
        .iter()
        .map(|v| cloud.solid.get(v.group).copied().unwrap_or(0) as f64)
        .collect();
    shares_of(&kg)
}

/// Amounts as shares of their sum.
pub fn shares_of(kg: &[f64]) -> Vec<f64> {
    let t: f64 = kg.iter().sum();
    kg.iter()
        .map(|x| if t > 0.0 { x / t } else { 0.0 })
        .collect()
}

/// The chain's blocks, held for a run.
pub(crate) struct Laws {
    sunlight: Law,
    to_gas: Law,
    heat: Law,
    wakes: Law,
    sets_off: Law,
    trapped: Law,
    pub(crate) reach: Law,
    gas_speed: Law,
    escape: Law,
}

pub(crate) fn held(id: &str) -> Law {
    sse_physics::law(id).unwrap_or_else(|e| panic!("{e}"))
}

impl Laws {
    fn take() -> Laws {
        Laws {
            sunlight: held("sse.comet.sunlight_taken"),
            to_gas: held("sse.comet.ice_to_gas"),
            heat: held("sse.comet.heat_balance"),
            wakes: held("sse.comet.wake_distance"),
            sets_off: held("sse.comet.sets_off"),
            trapped: held("sse.comet.trapped_gas"),
            reach: held("sse.comet.gas_reach"),
            gas_speed: held("sse.surface.vent_gas_speed"),
            escape: held("sse.planet.escape_velocity"),
        }
    }
}

/// A block's first answer, 0 where it refuses what it is given.
pub(crate) fn told(l: &Law, x: &[f64]) -> f64 {
    l.run1(x).ok().filter(|v| v.is_finite()).unwrap_or(0.0)
}

/// What a surface of one ice at `t` K gives: gas leaving (kg m^-2 s^-1), heat
/// leaving (W m^-2), and the share of that heat the ice takes.
fn surface(l: &Laws, v: &VolatileSettings, t: f64, s: &CometSettings) -> (f64, f64, f64) {
    let p = sse_reference::sublimation_pa(&v.phases, t).unwrap_or(0.0);
    let z = told(&l.to_gas, &[p, v.molar_kg_mol, t]);
    let latent = sse_reference::sublimation_latent_j_mol(&v.phases, t).unwrap_or(0.0);
    let mut out = [0.0; 2];
    let asked = l
        .heat
        .run_into(&[t, z, latent / v.molar_kg_mol, s.emissivity], &mut out);
    match asked {
        Ok(()) => (z, out[0], out[1]),
        Err(_) => (z, 0.0, 0.0),
    }
}

/// The temperature at which `high` first says yes, between 2 and 600 K.
// plumbing: a search by halves.
fn warmest(high: impl Fn(f64) -> bool) -> f64 {
    let (mut lo, mut hi) = (2.0_f64, 600.0_f64);
    for _ in 0..60 {
        let mid = 0.5 * (lo + hi);
        if high(mid) {
            hi = mid;
        } else {
            lo = mid;
        }
    }
    0.5 * (lo + hi)
}

/// Where an ice's sublimation takes `onset_share` of the sunlight at the
/// subsolar point (`facing` 1: activity starts where the star is overhead),
/// AU. The share rises with temperature, so the temperature comes first and
/// the distance that gives it follows.
pub fn onset_au(
    v: &VolatileSettings,
    albedo: f64,
    host: &Host,
    s: &CometSettings,
    facing: f64,
) -> f64 {
    wakes_au(&Laws::take(), v, albedo, host, s, facing)
}

fn wakes_au(
    l: &Laws,
    v: &VolatileSettings,
    albedo: f64,
    host: &Host,
    s: &CometSettings,
    facing: f64,
) -> f64 {
    let t = warmest(|t| surface(l, v, t, s).2 >= s.onset_share);
    let (_, heat, _) = surface(l, v, t, s);
    let lum = host.luminosity_lsun * s.l_sun_w;
    told(&l.wakes, &[heat, lum, albedo, s.phase_integral, facing]) / s.au_m
}

/// Heat it takes to turn a kilogram of an ice to gas where it wakes, J/kg.
pub(crate) fn latent_awake_j_kg(v: &VolatileSettings, s: &CometSettings) -> f64 {
    let l = Laws::take();
    let t = warmest(|t| surface(&l, v, t, s).2 >= s.onset_share);
    sse_reference::sublimation_latent_j_mol(&v.phases, t).unwrap_or(0.0) / v.molar_kg_mol
}

/// Whether a member still has ice at its surface: it formed (or has sat
/// for the system's age) where its temperature (with its own albedo), read at the
/// distance it spends its time at, is below `ice.survives_below_k`; or it
/// is a GM-made comet nucleus, a fresh arrival.
pub fn keeps_surface_ice(member: &Member, s: &Settings) -> bool {
    member.makeup.ice > 0.0
        && (member.kind == "made-comet" || member.temperature_k < s.ice.survives_below_k)
}

/// A member's activity at `r_au` from its star; `shares` from [`ice_shares`].
pub fn activity(
    member: &Member,
    shares: &[f64],
    r_au: f64,
    host: &Host,
    settings: &Settings,
) -> Activity {
    let n = Nucleus::of(member, shares, settings);
    Waking::new(&n, host, &settings.comet).at(r_au)
}

/// A nucleus and its star, with what does not change as it goes round: the
/// distance each ice wakes at.
pub struct Waking<'a> {
    pub n: &'a Nucleus,
    pub host: &'a Host,
    pub s: &'a CometSettings,
    pub(crate) laws: Laws,
    onsets: Vec<f64>,
}

impl<'a> Waking<'a> {
    pub fn new(n: &'a Nucleus, host: &'a Host, s: &'a CometSettings) -> Waking<'a> {
        let laws = Laws::take();
        let icy = |i: usize| n.is("makeup.ice") > 0.0 && n.shares.get(i).is_some_and(|x| *x > 0.0);
        let onsets = (s.volatiles.iter().enumerate())
            .map(|(i, v)| {
                if icy(i) {
                    wakes_au(
                        &laws,
                        v,
                        n.is("body.albedo_geometric"),
                        host,
                        s,
                        s.onset_insolation_share,
                    )
                } else {
                    0.0
                }
            })
            .collect();
        Waking {
            n,
            host,
            s,
            laws,
            onsets,
        }
    }

    /// The star's light, W.
    pub(crate) fn light_w(&self) -> f64 {
        self.host.luminosity_lsun * self.s.l_sun_w
    }

    /// What it is doing at `r_au` from the star.
    // plumbing: adds up the ices, each by its block, and hands the sums to the chain.
    pub fn at(&self, r_au: f64) -> Activity {
        let (n, s, l) = (self.n, self.s, &self.laws);
        let r_au = r_au.max(1e-3);
        let mut out = Activity {
            r_au,
            ..Activity::default()
        };
        if n.is("makeup.ice") <= 0.0 {
            return out;
        }
        let (r_m, lum) = (r_au * s.au_m, self.light_w());
        let absorbed = told(
            &l.sunlight,
            &[
                lum,
                r_m,
                n.is("body.albedo_geometric"),
                s.phase_integral,
                s.insolation_share,
            ],
        );
        let area = n.surface_m2() * n.is("body.active_fraction");
        // The first ice (water) is the matrix: the others are trapped in it
        // and leave with it once it sublimates; on their own they sublimate
        // from under a dust mantle (fudge SB-comet-mantle).
        let mut carrier: Option<(f64, f64)> = None;
        let mut rows: Vec<(&VolatileSettings, Volatile, f64)> = vec![];
        for ((v, share), onset_au) in s.volatiles.iter().zip(&n.shares).zip(&self.onsets) {
            if *share <= 0.0 {
                continue;
            }
            let t = warmest(|t| surface(l, v, t, s).1 > absorbed);
            let (z, _, took) = surface(l, v, t, s);
            let free = z * area * share;
            let kg = match carrier {
                None => free,
                Some((w, y)) => told(&l.trapped, &[free, s.mantle_factor, w, *share, y]),
            };
            if carrier.is_none() {
                carrier = Some((if *onset_au >= r_au { kg } else { 0.0 }, *share));
            }
            let row = Volatile {
                id: v.id.clone(),
                share_of_ice: *share,
                temperature_k: t,
                flux_kg_m2_s: z,
                production_per_s: kg / v.molar_kg_mol * s.n_a,
                sunlight_share: took,
                onset_au: *onset_au,
            };
            rows.push((v, row, kg));
        }
        out.gas_kg_s = rows.iter().map(|r| r.2).sum();
        let awake = || rows.iter().filter(|r| r.1.onset_au >= r_au);
        let lead = awake()
            .max_by(|a, b| a.1.production_per_s.total_cmp(&b.1.production_per_s))
            .or(rows.first());
        if let Some((v, row, _)) = lead {
            self.chain(&mut out, v, row, &rows);
        }
        out.volatiles = rows.into_iter().map(|r| r.1).collect();
        out
    }

    /// The chain from the gas on: run where its own start says so.
    fn chain(
        &self,
        out: &mut Activity,
        v: &VolatileSettings,
        lead: &Volatile,
        rows: &[(&VolatileSettings, Volatile, f64)],
    ) {
        let (n, s, l) = (self.n, self.s, &self.laws);
        let (r_m, lum) = (out.r_au * s.au_m, self.light_w());
        let speed = told(&l.gas_speed, &[lead.temperature_k, v.molar_kg_mol]);
        let escape = told(&l.escape, &[n.is("body.mass"), n.is("body.radius")]);
        // Each ice's molecules last as its own lifetime says; the share of
        // them that lose an electron does not change with distance.
        let mut ions = (0.0, 0.0);
        for (w, _, kg) in rows {
            ions.0 += kg * w.ion.per_s_at_1au * w.lifetime_s_at_1au;
            let here = told(&l.reach, &[speed, w.lifetime_s_at_1au, r_m, lum]);
            if here > 0.0 {
                ions.1 += kg * w.ion.per_s_at_1au * w.lifetime_s_at_1au / here;
            }
        }
        let gas = out.gas_kg_s.max(f64::MIN_POSITIVE);
        let mut ins = BTreeMap::from(
            [
                ("luminosity", lum),
                ("distance", r_m),
                ("mass", n.is("body.mass")),
                ("gas_rate", out.gas_kg_s),
                ("ice_temperature", lead.temperature_k),
                ("molar_mass", v.molar_kg_mol),
                ("gas_lifetime", v.lifetime_s_at_1au),
                ("ionised", ions.1 / gas),
                ("ion_rate", ions.0),
                ("ice", n.is("makeup.ice")),
                ("grain_density", s.grain_density_kg_m3),
            ]
            .map(|(k, x)| (k.to_string(), x)),
        );
        // What starts it: the ice awake, and its gas fast enough to leave.
        let mut off = [0.0; 2];
        let _ = (l.sets_off).run_into(&[lead.onset_au * s.au_m, r_m, speed, escape], &mut off);
        ins.insert("over_wake".into(), off[0]);
        ins.insert("gas_over_escape".into(), off[1]);
        let facts = [
            ("comet.over_wake", off[0]),
            ("comet.gas_over_escape", off[1]),
        ];
        let flow = starts::base("sse-small.comet", starts::ICE_SUNLIT, "comet.dust_rate");
        let run = match flow.run(&ins, &facts, &n.thing) {
            Ok(r) => r,
            Err(e) => {
                out.waiting = Some(e);
                return;
            }
        };
        if run.verdict.gives.is_empty() {
            out.waiting = run.verdict.held.values().next().cloned();
            return;
        }
        let of = |k: &str| run.published(k).unwrap_or(0.0);
        out.active = true;
        out.dominant = Some(lead.id.clone());
        out.gas_speed_m_s = of("comet.gas_speed");
        out.coma_km = of("comet.coma_radius") / 1000.0;
        out.dust_kg_s = of("comet.dust_rate");
        out.largest_grain_m = of("comet.largest_grain");
        out.standoff_km = of("comet.standoff") / 1000.0;
        out.ion_half_width_km = of("comet.tail_half_width") / 1000.0;
        out.ion_speed_km_s = of("comet.tail_speed") / 1000.0;
        out.wind_km_s = of("wind.speed") / 1000.0;
    }
}
