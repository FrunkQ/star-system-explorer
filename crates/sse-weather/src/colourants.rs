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
    /// The parent share where making it half fills (the parent column's ultraviolet becomes thick): the amount
    /// follows 1 − exp(−x / half_share), linear well below it and full well above.
    pub half_share: f64,
    /// How the amount follows the starlight's strength against the reference world's: (F / F_ref)^power, at most
    /// `light_cap` times. Power 0: limited by the parent gas coming up, not by light.
    pub light_power: f64,
    pub light_cap: f64,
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
}

/// A colourant as one world makes it.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Made {
    pub id: String,
    pub material: String,
    pub name: String,
    pub sits: String,
    /// Optical depth over belts and over zones at `at_nm`.
    pub tau_belt: f64,
    pub tau_zone: f64,
    pub at_nm: f64,
    pub radius_belt_um: f64,
    pub radius_zone_um: f64,
    pub held_tau: f64,
    pub held_fill_years: f64,
    pub colour: [f64; 3],
    /// What nature makes here before any hand-set amount, at `at_nm` over belts.
    pub natural_tau: f64,
    /// The world's own factor (the Air box), when set.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub set_by_hand: Option<f64>,
    pub why: String,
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
    let sigma = sse_physics::constant_or_shipped("sigma_SB").expect("the data sheet's sigma_SB");
    m::pow(c.absorbed_w_m2().max(0.0) / sigma, 0.25)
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
        let light = if r.reference.flux_w_m2 > 0.0 {
            m::pow(
                (c.flux_w_m2 * c.shade.kept_share()).max(0.0) / r.reference.flux_w_m2,
                r.light_power,
            )
            .min(r.light_cap.max(0.0))
        } else {
            1.0
        };
        let grav = if c.gravity_m_s2 > 0.0 {
            m::pow(r.reference.gravity_m_s2 / c.gravity_m_s2, r.gravity_power)
        } else {
            1.0
        };
        let fill = |x: f64| 1.0 - m::exp(-x / r.half_share.max(1e-30));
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
            colour: r.colour,
            natural_tau: natural,
            set_by_hand: by_hand,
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
