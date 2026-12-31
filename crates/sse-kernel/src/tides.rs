//! HF6.1, the orbit side of tidal heat (tidal orbits design sections 3.1 to
//! 3.6): each moon's tide budget, worked out from the whole system once
//! every world is read.
//!
//! - **The host's push.** The tide a moon raises on its host drags it along
//!   its orbit (block `sse.tides.host_torque`) with the host's own response:
//!   a catalogued k2/Q (Jupiter and Saturn measured from their moons'
//!   motion), else resonance locking for a giant
//!   (`sse.tides.resonance_locking_torque`), else the host's own make-up (`sse_surface::own_tide`, BE6f).
//! - **Moons held in step** (period ratios near a whole-number ratio) share
//!   the heat their host's spin pays for (`sse.tides.locked_set_heat`), each
//!   by its own heating against its partners'.
//! - **A moon's own heat rounds off its orbit** if nothing holds it
//!   (`sse.tides.eccentricity_damping`).
//!
//! - **A lone moon rounds off** (HF6.2, design section 3.2): a moon held in
//!   step with nothing, whose stretch was not measured and whose heat is not
//!   given, was born on the orbit it has, and its heat dies away over its age
//!   (`Body::tidal_rounding_gyr`, block `sse.tides.rounded_heat`). A measured
//!   stretch is the fact as it stands.
//!
//! Published beside the heat the moon makes (`Body::tide_orbit`). HF6.3
//! marches the moons through time.

use crate::adopt::as_f64;
use sse_core::cbor::Value;
use sse_core::math as m;
use sse_core::order::Order as _;
use sse_core::Address;
use std::collections::BTreeMap;

type Facts = BTreeMap<Address, BTreeMap<String, Value>>;

/// A first-order resonance (p:p−1) holds a pair whose period ratio is within
/// this share of it. Real sets sit up to 0.8 per cent off their ratio
/// (Europa and Ganymede), because the host's flattening turns their orbits
/// (Murray and Dermott 1999 section 8.8); a model value in the fudge
/// register until the march finds sets from their history (HF6.3).
const FIRST_ORDER_REACH: f64 = 0.01;
/// The widest resonance read: p − q up to this.
const MAX_ORDER: u32 = 3;
/// The most laps of the outer moon in one cycle of the resonance.
const MAX_OUTER_LAPS: u32 = 6;

struct Moon {
    index: usize,
    address: Address,
    mass: f64,
    a: f64,
    e: f64,
    retrograde: bool,
    /// Its stretch was measured (the catalogue's, unedited) or its heat given:
    /// the stretch then stands as it is.
    fixed: bool,
    /// Its own tidal heat now, W (measured where known).
    heat: f64,
    /// Its tidal heat by the model, W (its own response at its orbit).
    model: f64,
}

fn gcd(a: u32, b: u32) -> u32 {
    if b == 0 {
        a
    } else {
        gcd(b, a % b)
    }
}

/// Whether two moons of one host are held in step: their period ratio is
/// near p:q, closer than a first-order resonance's reach scaled by the
/// eccentricity to the power (p − q − 1)/2, as a resonance's width scales
/// (Murray and Dermott 1999 eq. 8.76).
fn in_step(inner: &Moon, outer: &Moon, host_mass: f64) -> bool {
    let period = |mo: &Moon| {
        sse_physics::run("sse.orbit.period", &[mo.a, host_mass + mo.mass])
            .ok()
            .and_then(|o| o.first().copied())
    };
    let (Some(pin), Some(pout)) = (period(inner), period(outer)) else {
        return false;
    };
    if pin <= 0.0 {
        return false;
    }
    let ratio = pout / pin;
    let ecc = inner.e.max(outer.e).max(1e-6);
    (1..=MAX_OUTER_LAPS).any(|q| {
        (q + 1..=q + MAX_ORDER).any(|p| {
            if gcd(p, q) != 1 {
                return false;
            }
            let k = f64::from(p - q);
            let reach = FIRST_ORDER_REACH * m::pow(ecc, (k - 1.0) / 2.0);
            (ratio * f64::from(q) / f64::from(p) - 1.0).abs() < reach
        })
    })
}

/// Fill each moon's [`sse_surface::TideOrbit`]. `moons` pairs each moon's
/// index in `bodies` with its host's address.
pub(crate) fn tide_budgets(
    facts: &Facts,
    catalogued: &Facts,
    bodies: &mut [sse_surface::Body],
    moons: &[(usize, Address)],
    age_myr: f64,
    s: &sse_surface::SurfaceSettings,
) {
    let sheet = |id: &str| sse_physics::constant_or_base(id).unwrap_or(f64::NAN);
    let g = sheet("G");
    let (m_earth, r_earth) = (sheet("M_earth"), sheet("R_earth_mean"));
    let age_s = age_myr * 1e6 * sse_core::quantity::consts::JULIAN_YEAR;
    let gyr_s = 1e9 * sse_core::quantity::consts::JULIAN_YEAR;
    let mut by_host: BTreeMap<&Address, Vec<usize>> = BTreeMap::new();
    for (i, h) in moons {
        by_host.entry(h).or_default().push(*i);
    }
    for (host, idx) in by_host {
        let Some(hr) = facts.get(host) else { continue };
        let num = |k: &str| hr.get(k).and_then(as_f64);
        let (Some(mh), Some(rh)) = (
            num("body.mass").filter(|x| *x > 0.0),
            num("body.radius").filter(|x| *x > 0.0),
        ) else {
            continue;
        };
        let density = mh / (4.0 / 3.0 * m::PI * rh * rh * rh);
        let giant = mh / m_earth > 10.0 && density < 2500.0;
        let measured = num("interior.tidal_k2_over_q").filter(|x| *x > 0.0);
        let spin_s = num("body.rotation_period")
            .map(f64::abs)
            .filter(|x| *x > 0.0)
            .unwrap_or(s.tide.spin_hours * 3600.0);
        let spin = 2.0 * m::PI / spin_s;
        // BE6f: a host with no measured response answers with its own make-up
        // (a giant with none takes resonance locking below).
        let host_body = bodies.iter().find(|b| &b.address == host).cloned();
        let es = s.envelope_settings();
        let mut ms: Vec<Moon> = idx
            .into_iter()
            .filter_map(|i| {
                let b = &bodies[i];
                let r = facts.get(&b.address)?;
                let o = b.orbit.as_ref()?;
                let mass = r.get("body.mass").and_then(as_f64).filter(|x| *x > 0.0)?;
                let a = r
                    .get("orbit.semi_major_axis")
                    .and_then(as_f64)
                    .filter(|x| *x > 0.0)?;
                let radius = b.radius_earth * r_earth;
                let model = sse_surface::tidal_flux(&es, b, o);
                let w_m2 = b.tidal_w_m2.unwrap_or(model);
                let e_fact = r.get("orbit.eccentricity");
                let measured_e = e_fact.is_some()
                    && catalogued
                        .get(&b.address)
                        .and_then(|c| c.get("orbit.eccentricity"))
                        == e_fact;
                let area = 4.0 * m::PI * radius * radius;
                Some(Moon {
                    index: i,
                    address: b.address.clone(),
                    mass,
                    a,
                    e: o.e.max(0.0),
                    retrograde: r
                        .get("orbit.inclination")
                        .and_then(as_f64)
                        .is_some_and(|x| x.abs() > m::PI / 2.0),
                    fixed: measured_e || b.tidal_w_m2.is_some(),
                    heat: w_m2 * area,
                    model: model * area,
                })
            })
            .collect();
        ms.order_by(|x, y| x.a.total_cmp(&y.a));
        // Sets held in step: pairs joined, then joined through shared members.
        let mut set: Vec<usize> = (0..ms.len()).collect();
        fn root(set: &mut [usize], i: usize) -> usize {
            let mut r = i;
            while set[r] != r {
                r = set[r];
            }
            set[i] = r;
            r
        }
        for i in 0..ms.len() {
            for j in i + 1..ms.len() {
                if !ms[i].retrograde && !ms[j].retrograde && in_step(&ms[i], &ms[j], mh) {
                    let (ri, rj) = (root(&mut set, i), root(&mut set, j));
                    set[rj.max(ri)] = ri.min(rj);
                }
            }
        }
        // Each moon's push, rate and angular momentum.
        let mut push = vec![];
        let mut ceilings = vec![];
        for mo in &ms {
            let w = if mo.retrograde { -spin } else { spin };
            // The tide the moon raises on its host flexes it at twice the
            // gap between its spin and the moon's orbit.
            let n_moon = m::sqrt(g * (mh + mo.mass) / (mo.a * mo.a * mo.a));
            let kq = measured.unwrap_or_else(|| {
                host_body.as_ref().map_or(s.tide.giant_k2_over_q, |hb| {
                    sse_surface::own_tide(&es, hb, 2.0 * (spin - n_moon).abs()).1
                })
            });
            // The most heat the host's spin can feed the moon while they stay
            // in step (melt design 4.5); a giant's own waves may beat it.
            ceilings.push(
                sse_physics::run(
                    "sse.tides.host_power_ceiling",
                    &[n_moon, kq, mo.mass, rh, mo.a],
                )
                .ok()
                .map(|o| o[0])
                .filter(|_| !mo.retrograde),
            );
            let Ok(o) = sse_physics::run("sse.tides.host_torque", &[kq, mo.mass, rh, mh, mo.a, w])
            else {
                push.push(None);
                continue;
            };
            let (mut t, n) = (o[0], o[1]);
            let mut response = if measured.is_some() {
                "measured"
            } else {
                "own make-up"
            };
            if measured.is_none() && giant && !mo.retrograde && age_s > 0.0 {
                if let Ok(lk) = sse_physics::run(
                    "sse.tides.resonance_locking_torque",
                    &[mo.mass, mh, mo.a, age_s],
                ) {
                    t = lk[0];
                    response = "resonance locking";
                }
            }
            let l = mo.mass * m::sqrt(g * mh * mo.a);
            push.push(Some((t, n, l, response)));
        }
        let roots: Vec<usize> = (0..ms.len()).map(|i| root(&mut set, i)).collect();
        for (i, mo) in ms.iter().enumerate() {
            let Some((t, n, _, response)) = push[i] else {
                continue;
            };
            let members: Vec<usize> = (0..ms.len())
                .filter(|j| roots[*j] == roots[i] && push[*j].is_some())
                .collect();
            let (mut st, mut sl, mut snt, mut snl, mut sp) = (0.0, 0.0, 0.0, 0.0, 0.0);
            for j in &members {
                let (tj, nj, lj, _) = push[*j].expect("kept");
                st += tj;
                sl += lj;
                snt += nj * tj;
                snl += nj * lj;
                sp += ms[*j].model;
            }
            let set_out = sse_physics::run("sse.tides.locked_set_heat", &[st, sl, snt, snl]).ok();
            let alone = members.len() < 2;
            let set_heat = match (&set_out, alone) {
                (Some(o), false) => o[0].max(0.0),
                _ => 0.0,
            };
            let drift = set_out.as_ref().map_or(0.0, |o| o[1]);
            // Shared by each member's own heating at its measured orbit, the
            // model's figure for all alike (the design's first build).
            let share = if sp > 0.0 { mo.model / sp } else { 0.0 };
            let rounding = (mo.heat > 0.0 && mo.e > 0.0)
                .then(|| {
                    sse_physics::run(
                        "sse.tides.eccentricity_damping",
                        &[mo.mass, mo.a, n, mo.e, mo.heat],
                    )
                    .ok()
                    .map(|o| o[0] / gyr_s)
                })
                .flatten();
            // A lone moon nothing holds and nothing measured rounds off over its
            // age (HF6.2): its orbit's stretch is its birth stretch, and its
            // heat and stretch now follow it down.
            let age_gyr = bodies[mo.index].age_gyr;
            let rounded = match rounding {
                Some(tau) if alone && !mo.fixed && tau > 0.0 => Some(tau),
                _ => None,
            };
            bodies[mo.index].tidal_rounding_gyr = rounded;
            let (heat_now, e_now) = match rounded {
                Some(tau) => (
                    sse_surface::rounded_heat(mo.heat, age_gyr, tau),
                    Some(mo.e * m::sqrt(sse_surface::rounded_heat(1.0, age_gyr, tau))),
                ),
                None => (mo.heat, None),
            };
            bodies[mo.index].tide_orbit = Some(sse_surface::TideOrbit {
                host_response: response.to_string(),
                torque_n_m: t,
                drift_time_gyr: (drift != 0.0).then(|| 1.0 / drift / gyr_s),
                in_step_with: members
                    .iter()
                    .filter(|j| **j != i)
                    .map(|j| ms[*j].address.clone())
                    .collect(),
                set_heat_w: set_heat,
                host_feed_w: set_heat * share,
                host_ceiling_w: ceilings[i].filter(|_| response != "resonance locking"),
                heat_w: heat_now,
                model_heat_w: mo.model,
                rounding_time_gyr: rounding,
                eccentricity_now: e_now,
            });
        }
    }
}
