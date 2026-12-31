//! GP3: a formed system's stars aged together through their history.
//!
//! Formation gives each star its own life line and each companion the orbit
//! it was born on (GP1's starting table). Left there, a star stays as it
//! would alone and every orbit as it was at birth: no pair ever trades gas,
//! shares an envelope or is kicked apart. Here the stars are put back into
//! the nested pairs they were born as (each companion round everything
//! inside its orbit, Alex's ruling 3 of 26 Nov 2026) and aged by the pair
//! stepper (`pair::age_node`, track BX) to the system's age; what each star
//! is now, and the orbit it is on now, are what the system shows. The
//! stepper's settings and its rule table come from the stack
//! (`TimeSettings::pairs`, `pair_rules`).
//!
//! Planets are not passed in: they are aged round their own star by the
//! lone ageing as before (BX6b owns the rest).

use crate::epoch::TimeSettings;
use crate::pair::{age_node, Node, PairLine, SideRow};
use serde::{Deserialize, Serialize};
use sse_core::order::Order as _;
use sse_core::Seed;
use sse_formation::pipeline::SystemRun;
use std::collections::BTreeMap;

/// One star of a formed multiple, aged with its partners.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct AgedStar {
    /// The star now (its mass after what it gave and took).
    pub now: SideRow,
    /// Solar masses at birth.
    pub initial_mass_msun: f64,
    /// A companion's orbit now: separation (au), eccentricity, period
    /// (days). None for the primary, or once merged or set loose.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub orbit: Option<(f64, f64, f64)>,
    /// Swallowed by its partner (a merger): it no longer exists apart.
    #[serde(default)]
    pub merged: bool,
    /// A death in the pair set it loose: it no longer circles its partner.
    #[serde(default)]
    pub unbound: bool,
    /// Gas it is giving its partner now, solar masses a year (0 when none).
    #[serde(default)]
    pub transfer_msun_yr: f64,
    /// What its partners did to it, dated, in words.
    #[serde(default)]
    pub history: Vec<String>,
    /// The kinds of those episodes, in order (`stable-mass-transfer`,
    /// `common-envelope`, `merger`, `supernova`, ...).
    #[serde(default)]
    pub episodes: Vec<String>,
}

/// The system's stars aged together, by address.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, Default)]
pub struct AgedStars {
    pub stars: BTreeMap<String, AgedStar>,
}

/// Age a formed multiple to its present. `None` for a lone star (nothing to
/// trade with) or a companion without an orbit.
pub fn aged_stars(run: &SystemRun, settings: &TimeSettings) -> Result<Option<AgedStars>, String> {
    let stars = &run.history.stars;
    if stars.len() < 2 {
        return Ok(None);
    }
    let spec = crate::generated::spec_from_run(run);
    // Each companion goes round everything inside its orbit: nest them from
    // the closest out.
    let mut order: Vec<usize> = (1..stars.len()).collect();
    let a_of = |k: usize| stars[k].orbit.as_ref().map(|o| o.semi_major_axis_au);
    if order.iter().any(|k| a_of(*k).is_none()) {
        return Ok(None);
    }
    order.order_by(|x, y| a_of(*x).unwrap_or(0.0).total_cmp(&a_of(*y).unwrap_or(0.0)));
    let star = |k: usize| Node::Star {
        address: stars[k].address.to_string(),
        mass_msun: stars[k].life.initial_mass,
    };
    let mut node = star(0);
    for &k in &order {
        let o = stars[k].orbit.as_ref().expect("checked above");
        node = Node::Pair {
            a: Box::new(node),
            b: Box::new(star(k)),
            separation_au: o.semi_major_axis_au,
            eccentricity: o.eccentricity,
        };
    }
    let seed = Seed::from_text(&format!(
        "{}/pairs",
        spec.seed.as_deref().unwrap_or(&spec.system)
    ));
    let line = age_node(
        &node,
        spec.z,
        spec.age_myr,
        &[],
        &settings.star,
        &settings.pair_rules,
        &settings.pair_settings(),
        &seed,
    )?;
    let mut out = AgedStars::default();
    gather(&line, &mut out);
    for s in stars {
        let a = s.address.to_string();
        let initial = s.life.initial_mass;
        match out.stars.get_mut(&a) {
            Some(x) => x.initial_mass_msun = initial,
            None => {
                // Not in any line's last row: swallowed by its partner.
                let lone = s.life.state_at(
                    &sse_formation::hurley::Fits::new(spec.z),
                    spec.age_myr.min(s.life.t_end),
                );
                out.stars.insert(
                    a.clone(),
                    AgedStar {
                        now: SideRow {
                            address: a,
                            phase: lone.phase.label().into(),
                            mass_msun: 0.0,
                            core_msun: 0.0,
                            radius_rsun: 0.0,
                            luminosity_lsun: 0.0,
                            teff_k: 0.0,
                            lobe_fill: 0.0,
                        },
                        initial_mass_msun: initial,
                        orbit: None,
                        merged: true,
                        unbound: false,
                        transfer_msun_yr: 0.0,
                        history: vec![],
                        episodes: vec![],
                    },
                );
            }
        }
    }
    for e in all_events(&line) {
        for subject in &e.subjects {
            if let Some(x) = out.stars.get_mut(subject) {
                let said = format!("At {:.0} Myr: {}", e.age_myr, e.why);
                if !x.history.contains(&said) {
                    x.history.push(said);
                    x.episodes.push(e.kind.clone());
                }
            }
        }
    }
    Ok(Some(out))
}

/// Each star's last row, from the outermost line in; a line's inner lines
/// come after it, so a star's own line (with its radius and light) wins over
/// a pair acting as one body round it.
fn gather(line: &PairLine, out: &mut AgedStars) {
    if let Some(last) = line.rows.last() {
        let mut put = |side: &SideRow, orbit: Option<(f64, f64, f64)>| {
            if side.phase == "pair" {
                return;
            }
            let e = out
                .stars
                .entry(side.address.clone())
                .or_insert_with(|| AgedStar {
                    now: side.clone(),
                    initial_mass_msun: 0.0,
                    orbit: None,
                    merged: false,
                    unbound: false,
                    transfer_msun_yr: 0.0,
                    history: vec![],
                    episodes: vec![],
                });
            e.now = side.clone();
            if orbit.is_some() {
                e.orbit = orbit;
            }
            if last.donor.as_deref() == Some(side.address.as_str()) {
                e.transfer_msun_yr = last.transfer_msun_yr;
            }
        };
        put(&last.a, None);
        if let Some(b) = &last.b {
            let orbit = (!last.apart && last.separation_au > 0.0).then_some((
                last.separation_au,
                last.eccentricity,
                last.period_days,
            ));
            put(b, orbit);
            if last.apart {
                if let Some(x) = out.stars.get_mut(&b.address) {
                    x.unbound = true;
                }
            }
        }
    }
    for l in &line.inner {
        gather(l, out);
    }
}

fn all_events(line: &PairLine) -> Vec<&crate::epoch::TimeEvent> {
    let mut v: Vec<&crate::epoch::TimeEvent> = line.events.iter().collect();
    for l in &line.inner {
        v.extend(all_events(l));
    }
    v.order_by(|a, b| a.age_myr.total_cmp(&b.age_myr));
    v
}
