//! What colours a giant beyond its gases and its clouds (TC1): hazes and stains made in the air from its trace
//! gases, one row each in the weather pack's `weather_giants.colourants`. A row says what the colourant is made
//! from, where in the air and in what light, and how much a measured reference world holds; its look is the data
//! sheet's index for the row's `material`, read by the colour sum, never a colour of its own.
//!
//! Nothing here keys on a name or a class. Whether a colourant forms is read from the air's state: its parent
//! gases at the level where it is made (each held to its own vapour curve above its deck, and taken away by a
//! deck that reacts it out), the temperature there, and the starlight. How much forms follows the parent gas,
//! the starlight and the gravity from the reference world; inside the range a row gives for what the physics
//! leaves open, each world draws its own amount from its seed, so the same world always comes out the same.
//! A world's own `atmosphere.colourant.<id>` fact (the Air box) multiplies it, or sets it by hand where nothing
//! would form.

use crate::conditions::Conditions;
use crate::giants::{Deck, GiantSettings, Profile};
use serde::{Deserialize, Serialize};
use sse_core::draw::{Draws, Seed, Stream};
use sse_core::math as m;

const BAR_PA: f64 = 1.0e5;

/// One colourant (TC1, `weather_giants.colourants`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Colourant {
    /// The row's id, and the Air box's `atmosphere.colourant.<id>`.
    pub id: String,
    /// The data sheet's substance or mixture whose index draws it (the aerosol's kind).
    pub material: String,
    /// What a reader calls it.
    pub name: String,
    /// The gases it is made from, all needed; the amount follows the first.
    pub parents: Vec<String>,
    /// Pressure where it is made, bar.
    pub made_bar: f64,
    /// The temperature where it is made must lie in this range, K (none: any).
    #[serde(default)]
    pub made_k: Option<[f64; 2]>,
    /// The world's equilibrium temperature must be below this, K (none: any).
    #[serde(default)]
    pub t_eq_below_k: Option<f64>,
    /// `cloud_top`: on the top deck, thicker over belts than zones; `high`: an even layer above the weather.
    pub sits: String,
    /// Where its layer peaks over belts and over zones, bar, as retrieved (its place among the clouds the light
    /// passes); none: drawn over the top of the air.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub at_bar: Option<[f64; 2]>,
    /// Its layer's width about that peak in ln p (a Gaussian's e-folding half-width), as retrieved.
    #[serde(default)]
    pub width_ln_p: f64,
    /// The parent share where making it half fills (the parent column's ultraviolet becomes thick): the amount
    /// follows 1 − exp(−x / half_share), linear well below it and full well above.
    pub half_share: f64,
    /// How the amount follows the starlight's strength against the reference world's: (F / F_ref)^power, at most
    /// `light_cap` times. Power 0: limited by the parent gas coming up, not by light.
    pub light_power: f64,
    pub light_cap: f64,
    /// How long a particle lasts once made, Earth years: the amount at a place follows the sunlight there over
    /// that long before the date (L4). None: far longer than any year, so the year's mean sunlight.
    #[serde(default)]
    pub life_years: Option<f64>,
    /// How the particles' absorption follows the sunlight they have taken in: (local over reference)^power times
    /// the sheet's imaginary index, at most `light_cap` times. 0: as the sheet everywhere.
    #[serde(default)]
    pub darkening_power: f64,
    /// How the amount follows gravity: (g_ref / g)^power (particles stay up longer under weaker gravity).
    pub gravity_power: f64,
    pub reference: Reference,
    /// Zone against belt optical depth (1: even).
    pub zone_share: f64,
    pub radius_belt_um: f64,
    pub radius_zone_um: f64,
    /// What the physics leaves open, as a range of factors on the worked-out amount: each world draws one from
    /// its seed, evenly in the logarithm.
    pub spread: [f64; 2],
    /// A long-lived anticyclone holds its air, so what is made over it builds up towards this optical depth (at
    /// the reference wavelength) with this e-folding time; zero: no build-up.
    #[serde(default)]
    pub held_tau: f64,
    #[serde(default)]
    pub held_fill_years: f64,
    /// How high a vortex must hold its top above the clouds round it for that whole depth, m: a lower one holds its
    /// share of it (`sse.weather.vortex_lift`). Zero: the same over every vortex.
    #[serde(default)]
    pub held_lift_m: f64,
    /// Linear sRGB, only for a sheet with no index for the material.
    pub colour: [f64; 3],
    /// A figure in the row is an estimate, not read from its paper (said on screen).
    #[serde(default)]
    pub estimate: bool,
    pub source: String,
}

/// The measured world a colourant's amount is scaled from.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Reference {
    pub world: String,
    /// Optical depth over belts (or everywhere for a high layer) at `at_nm`.
    pub tau: f64,
    pub at_nm: f64,
    /// The first parent's share at the making level there, by molecules.
    pub parent_share: f64,
    /// Each further parent's share there: a scarcer one limits the amount in proportion, never raising it past
    /// the reference (a chromophore needs methane's products as well as ammonia).
    #[serde(default)]
    pub other_shares: Vec<f64>,
    pub flux_w_m2: f64,
    pub gravity_m_s2: f64,
    /// The latitude the reference amount was measured at, and the reference world's obliquity, degrees: the
    /// amount follows the year's mean sunlight there (L4). None: a layer the winds spread evenly over the world,
    /// measured as a world mean, which keeps its amount at every latitude.
    #[serde(default)]
    pub lat_deg: Option<f64>,
    #[serde(default)]
    pub obliquity_deg: f64,
}

/// A colourant as one world makes it.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Made {
    pub id: String,
    pub material: String,
    pub name: String,
    pub sits: String,
    /// Where its layer peaks over belts and over zones, bar, and its width in ln p (the row's).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub at_bar: Option<[f64; 2]>,
    #[serde(default, skip_serializing_if = "is_zero")]
    pub width_ln_p: f64,
    /// Optical depth over belts and over zones at `at_nm`.
    pub tau_belt: f64,
    pub tau_zone: f64,
    pub at_nm: f64,
    pub radius_belt_um: f64,
    pub radius_zone_um: f64,
    pub held_tau: f64,
    pub held_fill_years: f64,
    #[serde(default, skip_serializing_if = "is_zero")]
    pub held_lift_m: f64,
    pub colour: [f64; 3],
    /// What nature makes here before any hand-set amount, at `at_nm` over belts.
    pub natural_tau: f64,
    /// The world's own factor (the Air box), when set.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub set_by_hand: Option<f64>,
    /// L4: what the amount's starlight factor is before its cap, and the row's power, cap, particle life and
    /// darkening: a place's own sunlight moves the amount and the particles' absorption from these.
    #[serde(default)]
    pub light_world: f64,
    #[serde(default)]
    pub light_power: f64,
    #[serde(default)]
    pub light_cap: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub life_years: Option<f64>,
    #[serde(default)]
    pub darkening_power: f64,
    /// The sunlight at the reference's latitude over the reference world's year, as a share of its world mean
    /// ([`sun_shape`]). None: the amount is even over the world.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sun_ref: Option<f64>,
    pub why: String,
}

impl Made {
    // code block: sse.weather.sky
    /// A place's amount, as a share of `tau_belt`/`tau_zone`, and its particles' absorption factor, from the
    /// sunlight there as a share of the world mean ([`sun_shape`]).
    pub fn local(&self, sun: f64) -> (f64, f64) {
        let Some(s_ref) = self.sun_ref.filter(|s| *s > 0.0) else {
            return (1.0, 1.0);
        };
        let r = (sun / s_ref).max(0.0);
        let pw = |p: f64| if p == 0.0 { 1.0 } else { m::pow(r, p) };
        let cap = self.light_cap.max(0.0);
        let base = self.light_world.min(cap);
        let amount = if base > 0.0 {
            (self.light_world * pw(self.light_power)).min(cap) / base
        } else {
            1.0
        };
        (amount, pw(self.darkening_power).min(cap.max(1.0)))
    }
}

/// Steps over the year a place's sunlight is averaged from.
const SUN_STEPS: usize = 72;

/// Latitude step of a world's table of sunlight by latitude ([`sun_table`]), degrees.
pub const SUN_STEP_DEG: f64 = 2.0;

/// What is left on the day of a thing made at each step back over the year, for one that lasts `life` (a share of
/// the year; None: for ever): `sse.weather.share_left`.
fn steps_left(life: Option<f64>) -> Vec<f64> {
    (0..SUN_STEPS)
        .map(|j| match life {
            None => 1.0,
            Some(l) if l > 0.0 => {
                let age = j as f64 / SUN_STEPS as f64;
                sse_physics::run("sse.weather.share_left", &[age, l]).map_or(0.0, |v| v[0])
            }
            Some(_) => f64::from(u8::from(j == 0)),
        })
        .collect()
}

// plumbing: an average over the year's steps; the sunlight and the orbit are the climate's laws.
/// Daily-mean sunlight at a latitude, as a share of the world's mean, averaged over the year before `phase`
/// (0: northern spring) with each earlier step weighted by what is `left` of a thing made then ([`steps_left`]).
/// `orbit` gives the solar longitude, degrees, and the sunlight factor (a / r)² at a phase.
fn sun_with(
    obliquity_deg: f64,
    lat_deg: f64,
    phase: f64,
    left: &[f64],
    orbit: impl Fn(f64) -> (f64, f64),
) -> f64 {
    let e = obliquity_deg * m::PI / 180.0;
    let (mut s, mut ws) = (0.0, 0.0);
    for (j, &w) in left.iter().enumerate() {
        let age = j as f64 / SUN_STEPS as f64;
        if w <= 0.0 {
            continue;
        }
        let (ls, dist) = orbit(phase - age);
        let decl = m::asin(m::sin(e) * m::sin(ls * m::PI / 180.0)) * 180.0 / m::PI;
        s += w * 4.0 * dist * sse_climate::ebm::insolation(1.0, lat_deg, decl);
        ws += w;
    }
    if ws > 0.0 {
        s / ws
    } else {
        0.0
    }
}

/// This world's sunlight at a latitude on a date ([`sun_with`]), with a made thing's life in Earth years.
pub fn sun_shape(c: &Conditions, lat_deg: f64, phase: f64, life_years: Option<f64>) -> f64 {
    sun_shape_with(c, lat_deg, phase, &steps_left(year_share(c, life_years)))
}

/// Earth years as a share of this world's year.
fn year_share(c: &Conditions, years: Option<f64>) -> Option<f64> {
    years.map(|y| y * 365.25 / c.year_days.max(1e-9))
}

fn sun_shape_with(c: &Conditions, lat_deg: f64, phase: f64, left: &[f64]) -> f64 {
    sun_with(c.obliquity_deg, lat_deg, phase, left, |ph| {
        sse_climate::ebm::orbit_at(c, ph - m::floor(ph))
    })
}

/// A colourant's sunlight at each latitude from the south pole by [`SUN_STEP_DEG`] on a date; empty where its
/// amount is even over the world.
pub fn sun_table(c: &Conditions, made: &Made, phase: f64) -> Vec<f64> {
    if made.sun_ref.is_none() {
        return vec![];
    }
    let n = m::round(180.0 / SUN_STEP_DEG) as usize;
    let left = steps_left(year_share(c, made.life_years));
    (0..=n)
        .map(|i| sun_shape_with(c, -90.0 + i as f64 * SUN_STEP_DEG, phase, &left))
        .collect()
}

/// A latitude's value from a table evenly spaced from the south pole to the north ([`sun_table`], or that spread by
/// the eddies).
pub fn sun_at(table: &[f64], lat_deg: f64) -> f64 {
    if table.is_empty() {
        return 1.0;
    }
    let last = (table.len() - 1) as f64;
    let x = ((lat_deg + 90.0) / 180.0 * last).clamp(0.0, last);
    let i = (m::floor(x) as usize).min(table.len().saturating_sub(2));
    let f = x - i as f64;
    match table.get(i + 1) {
        Some(b) => table[i] + (b - table[i]) * f,
        None => table[i],
    }
}

/// The year's mean sunlight at the reference's latitude, as a share of its world mean, on a round orbit.
fn sun_of_reference(r: &Reference) -> Option<f64> {
    let left = steps_left(None);
    r.lat_deg
        .map(|lat| sun_with(r.obliquity_deg, lat, 0.0, &left, |ph| (360.0 * ph, 1.0)))
}

/// A colourant this world's air does not make, and why in plain words (`id` "metal_poor": the whole air is too
/// poor in heavy material).
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct NotMade {
    pub id: String,
    pub name: String,
    pub why: String,
}

/// The air's share of `gas` at `p_bar`: its deep share, held to its vapour curve above a deck of its own and
/// less what a deck reacting it out took below.
pub fn share_at(
    gs: &GiantSettings,
    c: &Conditions,
    decks: &[Deck],
    prof: &Profile,
    gas: &str,
    p_bar: f64,
) -> f64 {
    let mut x = c.gases.get(gas).copied().unwrap_or(0.0).max(0.0);
    for d in decks
        .iter()
        .filter(|d| d.from_mix && d.base_bar > p_bar && d.gases.iter().any(|g| g == gas))
    {
        if d.gases.len() == 1 {
            if let Some(sub) = gs
                .condensables
                .iter()
                .find(|k| k.gases.len() == 1 && k.gases[0] == gas)
                .and_then(|k| k.vapour.as_ref())
            {
                x = x.min(sse_climate::ebm::p_sat(sub, prof.t_at(p_bar)) / (p_bar * BAR_PA));
            }
        } else {
            x = (x - d.share).max(0.0);
        }
    }
    x
}

fn stream_of(id: &str) -> Stream {
    let key: String = id
        .chars()
        .map(|ch| {
            if ch.is_ascii_alphanumeric() {
                ch.to_ascii_lowercase()
            } else {
                '_'
            }
        })
        .collect();
    Stream::new(&format!("weather.giants.colourant.{key}.v1")).expect("stream name")
}

// plumbing: a draw spread evenly in the logarithm.
/// The factor a world draws for a colourant inside its row's spread, evenly in the logarithm.
pub fn drawn_factor(c: &Conditions, r: &Colourant) -> f64 {
    let [lo, hi] = r.spread;
    // A world whose air is on record is drawn as measured: no chance on top of what was seen.
    if c.air_on_record || !(lo > 0.0 && hi >= lo) {
        return 1.0;
    }
    let d = Draws::new(
        Seed::from_text(&c.address.to_string()),
        c.address.clone(),
        stream_of(&r.id),
    );
    m::exp(d.uniform(0, m::ln(lo), m::ln(hi)))
}

/// A giant's equilibrium temperature from its starlight and Bond albedo, K.
pub fn t_eq_k(c: &Conditions) -> f64 {
    c.t_eq_k()
}

/// The share of the air that is not hydrogen or helium, by molecules.
pub fn heavy_share(c: &Conditions) -> f64 {
    c.gases
        .iter()
        .filter(|(g, _)| !matches!(g.as_str(), "h2" | "he" | "h"))
        .map(|(_, x)| x.max(0.0))
        .sum()
}

/// The colourants this world's air makes, and a plain sentence on each that does not form.
pub fn made(gs: &GiantSettings, c: &Conditions, decks: &[Deck]) -> (Vec<Made>, Vec<NotMade>) {
    let prof = Profile::of(gs, c);
    let teq = t_eq_k(c);
    let mut out = vec![];
    let mut not = vec![];
    for r in &gs.clouds.colourants {
        let by_hand = c
            .colourants
            .get(&r.id)
            .copied()
            .filter(|v| v.is_finite() && *v >= 0.0);
        let (light_world, grav) = sse_physics::run(
            "sse.weather.colourant_supply",
            &[
                c.flux_w_m2 * c.shade.kept_share(),
                r.reference.flux_w_m2,
                r.light_power,
                c.gravity_m_s2,
                r.reference.gravity_m_s2,
                r.gravity_power,
            ],
        )
        .map_or((1.0, 1.0), |v| (v[0], v[1]));
        let light = light_world.min(r.light_cap.max(0.0));
        let fill = |x: f64| {
            sse_physics::run("sse.weather.colourant_fill", &[x, r.half_share.max(1e-30)])
                .map_or(0.0, |v| v[0])
        };
        let t_made = prof.t_at(r.made_bar);
        let shares: Vec<f64> = r
            .parents
            .iter()
            .map(|g| share_at(gs, c, decks, &prof, g, r.made_bar))
            .collect();
        let reason = if let Some(i) = shares.iter().position(|x| *x <= 0.0) {
            let g = &r.parents[i];
            if c.gases.get(g).copied().unwrap_or(0.0) > 0.0 {
                Some(format!(
                    "{}: no {} is left at {} bar to make it from ({} took it out lower down).",
                    r.name,
                    g,
                    r.made_bar,
                    decks
                        .iter()
                        .filter(|d| d.base_bar > r.made_bar && d.gases.iter().any(|x| x == g))
                        .map(|d| d.condensate.as_str())
                        .collect::<Vec<_>>()
                        .join(" and ")
                ))
            } else {
                Some(format!(
                    "{}: the air holds no {} to make it from.",
                    r.name,
                    r.parents.join(" or ")
                ))
            }
        } else if let Some([lo, hi]) = r.made_k.filter(|[lo, hi]| t_made < *lo || t_made > *hi) {
            Some(format!(
                "{}: the air at {} bar is {t_made:.0} K, outside the {lo:.0} to {hi:.0} K it forms in.",
                r.name, r.made_bar
            ))
        } else if let Some(tq) = r.t_eq_below_k.filter(|tq| teq >= *tq) {
            Some(format!("{}: the world's equilibrium temperature, {teq:.0} K, is above the {tq:.0} K below which it forms.", r.name))
        } else if light <= 0.0 {
            Some(format!(
                "{}: it is made by starlight, and none reaches this world.",
                r.name
            ))
        } else {
            None
        };
        let x = shares.first().copied().unwrap_or(0.0);
        let natural = match &reason {
            Some(_) => 0.0,
            None => {
                let f_ref = fill(r.reference.parent_share);
                let along = if f_ref > 0.0 { fill(x) / f_ref } else { 0.0 };
                let along = r
                    .reference
                    .other_shares
                    .iter()
                    .zip(shares.iter().skip(1))
                    .filter(|(x_ref, _)| **x_ref > 0.0)
                    .fold(along, |a, (x_ref, x)| a * (x / x_ref).min(1.0));
                r.reference.tau * along * light * grav * drawn_factor(c, r)
            }
        };
        let tau = match (by_hand, &reason) {
            (Some(v), None) => natural * v,
            // Set by hand where nothing would form: times the reference world's amount under this world's light.
            (Some(v), Some(_)) => r.reference.tau * v * grav,
            (None, _) => natural,
        };
        if tau <= 0.0 {
            if let Some(s) = reason {
                not.push(NotMade {
                    id: r.id.clone(),
                    name: r.name.clone(),
                    why: s,
                });
            } else if by_hand == Some(0.0) {
                not.push(NotMade {
                    id: r.id.clone(),
                    name: r.name.clone(),
                    why: format!("{}: set to none by hand.", r.name),
                });
            }
            continue;
        }
        let why = match (&reason, by_hand) {
            (None, None) => format!(
                "{}: made from the air's {:.2e} {} at {} bar ({t_made:.0} K); {:.2} times {}'s amount for its gas, {:.2} for its starlight, {:.2} for its gravity, and {:.2} drawn for this world from the {:.1} to {:.1} the physics leaves open: optical depth {:.3} at {} nm over belts (weather pack colourant {}).{}",
                r.name,
                x,
                r.parents[0],
                r.made_bar,
                fill(x) / fill(r.reference.parent_share).max(1e-30),
                r.reference.world,
                light,
                grav,
                drawn_factor(c, r),
                r.spread[0],
                r.spread[1],
                tau,
                r.reference.at_nm,
                r.id,
                if r.estimate { " Some figures are estimates (fudge register)." } else { "" }
            ),
            (None, Some(v)) => format!(
                "{}: set by hand to {v:.2} times what this air makes ({natural:.3}), optical depth {tau:.3} at {} nm.",
                r.name, r.reference.at_nm
            ),
            (Some(s), Some(v)) => format!(
                "{}: set by hand to {v:.2} times {}'s amount, optical depth {tau:.3} at {} nm. Nature would not make it here: {}",
                r.name,
                r.reference.world,
                r.reference.at_nm,
                s.split_once(": ").map_or(s.as_str(), |x| x.1)
            ),
            (Some(_), None) => unreachable!("no amount without a hand-set factor"),
        };
        out.push(Made {
            id: r.id.clone(),
            material: r.material.clone(),
            name: r.name.clone(),
            sits: r.sits.clone(),
            at_bar: r.at_bar,
            width_ln_p: if r.at_bar.is_some() {
                r.width_ln_p
            } else {
                0.0
            },
            tau_belt: tau,
            tau_zone: tau * r.zone_share,
            at_nm: r.reference.at_nm,
            radius_belt_um: r.radius_belt_um,
            radius_zone_um: r.radius_zone_um,
            held_tau: r.held_tau
                * if r.reference.tau > 0.0 {
                    tau / r.reference.tau
                } else {
                    0.0
                },
            held_fill_years: r.held_fill_years,
            held_lift_m: r.held_lift_m,
            colour: r.colour,
            natural_tau: natural,
            set_by_hand: by_hand,
            light_world,
            light_power: r.light_power,
            light_cap: r.light_cap,
            life_years: r.life_years,
            darkening_power: r.darkening_power,
            // Set by hand where nature makes none: even, as the reference world's amount.
            sun_ref: if reason.is_none() {
                sun_of_reference(&r.reference)
            } else {
                None
            },
            why,
        });
    }
    let heavy = heavy_share(c);
    if heavy < gs.clouds.metal_poor_share {
        not.push(NotMade { id: "metal_poor".into(), name: "heavy material".into(), why: format!(
            "Only {:.1e} of this air by molecules is anything but hydrogen and helium, too little heavy material to make much cloud, haze or colour of its own (under {:.1e}, a tenth of the protosolar mix's).",
            heavy, gs.clouds.metal_poor_share
        ) });
    }
    (out, not)
}

fn is_zero(x: &f64) -> bool {
    *x == 0.0
}
