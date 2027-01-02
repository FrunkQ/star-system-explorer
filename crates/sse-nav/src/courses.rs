//! Candidate courses: the textbook Hohmann transfer, Lambert arcs found on a
//! grid of departure and flight times, and torch flights for sustained drives.

use crate::hazards::{assess, belt_reach_radii, Sample};
use crate::kepler::{self, add, norm, scale, sub, V3};
use crate::moons::end_burn_in;
use crate::G0;
use crate::{Burn, Course, Endpoint, NavBody, NavSettings, NavSystem, Refused, RouteRequest};
use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_core::quantity::consts::{AU, DAY};

/// A course end at a time: position, velocity, and the body if it is one.
pub(crate) fn end_state<'a>(
    sys: &'a NavSystem,
    e: &Endpoint,
    base_t: f64,
    t: f64,
) -> (V3, V3, Option<&'a NavBody>) {
    match e {
        Endpoint::Body(a) => {
            let b = sys.body(a).expect("checked by plan");
            let (r, v) = sys.at(b, t);
            (r, v, Some(b))
        }
        Endpoint::State { r_m, v_m_s } => {
            let (r, v) = kepler::propagate(*r_m, *v_m_s, sys.mu(), t - base_t);
            (r, v, None)
        }
    }
}

/// Burn to leave (or enter) a parking orbit with hyperbolic excess `v_inf`
/// (the Oberth effect: Δv = √(v∞² + 2μ/r) − √(μ/r)); with no body, `v_inf` itself.
pub fn end_burn(s: &NavSettings, b: Option<&NavBody>, v_inf: f64) -> f64 {
    match b {
        Some(b) if b.mass_earth > 0.0 && b.radius_m > 0.0 => {
            let mu = b.mu();
            let r = b.radius_m * s.parking_radii;
            m::sqrt(v_inf * v_inf + 2.0 * mu / r) - m::sqrt(mu / r)
        }
        _ => v_inf,
    }
}

/// Hohmann time between two radii, s.
pub fn hohmann_time(mu: f64, r1: f64, r2: f64) -> f64 {
    let a = 0.5 * (r1 + r2);
    m::PI * m::sqrt(a * a * a / mu)
}

/// Hohmann burns at the two radii (heliocentric), m/s.
pub fn hohmann_dv(mu: f64, r1: f64, r2: f64) -> (f64, f64) {
    let v1 = m::sqrt(mu / r1);
    let v2 = m::sqrt(mu / r2);
    let dv1 = v1 * (m::sqrt(2.0 * r2 / (r1 + r2)) - 1.0);
    let dv2 = v2 * (1.0 - m::sqrt(2.0 * r1 / (r1 + r2)));
    (dv1.abs(), dv2.abs())
}

/// Why a steady push cannot be flown straight between two places, in words;
/// none: it can. A straight line leaves out the star's pull, so the push must
/// beat that pull at the nearer end, where it is strongest. A gentler drive
/// coasts on an orbit or climbs in a spiral.
pub(crate) fn too_gentle(mu: f64, a_m_s2: f64, r1: f64, r2: f64) -> Option<String> {
    let r = r1.min(r2);
    let pull = mu / (r * r);
    (a_m_s2 <= pull).then(|| {
        format!(
            "its push of {a_m_s2:.4} m/s² is weaker than the star's own pull of {pull:.4} m/s² at {:.2} au, so it cannot fly a straight line: it coasts on an orbit or climbs in a spiral",
            r / AU
        )
    })
}

fn longitude(r: V3) -> f64 {
    m::atan2(r[1], r[0])
}

fn wrap(x: f64) -> f64 {
    let y = m::fmod(x, m::TAU);
    if y > m::PI {
        y - m::TAU
    } else if y <= -m::PI {
        y + m::TAU
    } else {
        y
    }
}

pub(crate) struct Ctx<'a> {
    pub s: &'a NavSettings,
    pub sys: &'a NavSystem,
    pub req: &'a RouteRequest,
    pub base: f64,
    pub to: &'a Endpoint,
}

impl Ctx<'_> {
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn course(
        &self,
        id: &str,
        kind: &str,
        label: &str,
        depart: f64,
        arrive: f64,
        dv: f64,
        peak_g: f64,
        burns: Vec<Burn>,
        samples: Vec<Sample>,
        mut why: Vec<String>,
        straight: bool,
    ) -> Course {
        let ship = &self.req.ship;
        let prop = ship.propellant_for(dv);
        let have = ship.propellant();
        let (_, _, fb) = end_state(self.sys, &self.req.from, self.base, depart);
        let (_, _, tb) = end_state(self.sys, self.to, self.base, arrive);
        let burn_time: f64 = burns.iter().map(|b| b.duration_s).sum();
        let a = assess(
            self.s,
            self.sys,
            ship,
            &samples,
            fb,
            tb,
            peak_g,
            dv,
            burn_time / (arrive - depart).max(1.0),
            straight,
        );
        why.extend(a.why);
        Course {
            id: id.into(),
            kind: kind.into(),
            label: label.into(),
            depart_s: depart,
            arrive_s: arrive,
            days: (arrive - depart) / DAY,
            dv_m_s: dv,
            propellant_t: prop,
            reserve_left: if have > 0.0 {
                ((have - prop) / have).max(0.0)
            } else {
                0.0
            },
            peak_g,
            burns,
            dose_msv: a.dose_msv,
            spe_chance: a.spe_chance,
            peak_flux_w_m2: a.peak_flux_w_m2,
            closest_star_au: a.closest_star_m / AU,
            delay_home_s: a.delay_home_s,
            delay_max_s: a.delay_max_s,
            hazards: a.hazards,
            difficulty: a.difficulty,
            why,
            track: samples.iter().map(|x| x.r).collect(),
            // Set by each kind: a torch flight brakes on its drive and arrives at rest.
            arrive_v_inf_m_s: 0.0,
            via: None,
        }
    }

    pub(crate) fn impulsive_burns(&self, dv_dep: f64, dv_arr: f64, tof: f64) -> Vec<Burn> {
        let a = self.req.ship.accel_m_s2().max(1e-9);
        vec![
            Burn {
                at_s: 0.0,
                dv_m_s: dv_dep,
                duration_s: dv_dep / a,
                what: "departure burn".into(),
            },
            Burn {
                at_s: tof,
                dv_m_s: dv_arr,
                duration_s: dv_arr / a,
                what: "arrival burn".into(),
            },
        ]
    }

    /// A coast as offered, its two burns short kicks at the ends.
    pub(crate) fn coast_course(
        &self,
        id: &str,
        label: &str,
        p: &Arc,
        samples: Vec<Sample>,
        why: Vec<String>,
    ) -> Course {
        let mut course = self.course(
            id,
            "lambert",
            label,
            p.td,
            p.td + p.tof,
            p.dep + p.arr,
            self.req.ship.accel_g,
            self.impulsive_burns(p.dep, p.arr, p.tof),
            samples,
            why,
            false,
        );
        course.arrive_v_inf_m_s = p.v_inf;
        course
    }

    fn coast_samples(&self, r: V3, v: V3, depart: f64, tof: f64) -> Vec<Sample> {
        let n = self.s.samples;
        (0..n)
            .map(|k| {
                let tau = tof * k as f64 / (n - 1) as f64;
                let (rr, vv) = kepler::propagate(r, v, self.sys.mu(), tau);
                Sample {
                    t: depart + tau,
                    tau,
                    r: rr,
                    v: vv,
                }
            })
            .collect()
    }
}

/// One coasting arc, and what it costs at each end.
#[derive(Clone, Copy, Debug)]
pub(crate) struct Arc {
    pub td: f64,
    pub tof: f64,
    pub dep: f64,
    pub arr: f64,
    /// Speed over escape at the destination before the arrival burn.
    pub v_inf: f64,
    pub r: V3,
    pub v: V3,
}

/// The arcs of a window on a grid of departures and flight times (shares
/// `fractions` of the Hohmann time `th`), the cheapest looked at closer.
pub(crate) fn arcs(
    s: &NavSettings,
    t0: f64,
    window: f64,
    th: f64,
    fractions: [f64; 2],
    eval: &dyn Fn(f64, f64) -> Option<Arc>,
) -> Vec<Arc> {
    let nd = s.departures.max(1);
    let nt = s.tofs.max(2);
    let mut grid: Vec<Arc> = vec![];
    let step_td = if nd > 1 {
        window / (nd - 1) as f64
    } else {
        0.0
    };
    let step_tof = th * (fractions[1] - fractions[0]) / (nt - 1) as f64;
    for i in 0..if window > 0.0 { nd } else { 1 } {
        let td = t0 + step_td * i as f64;
        for j in 0..nt {
            let tof = th * fractions[0] + step_tof * j as f64;
            if let Some(p) = eval(td, tof) {
                grid.push(p);
            }
        }
    }
    // Refine the cheapest point: a 5 × 5 search around it, halving the steps.
    if let Some(k) = (0..grid.len())
        .min_by(|&a, &b| (grid[a].dep + grid[a].arr).total_cmp(&(grid[b].dep + grid[b].arr)))
    {
        let (mut td, mut tof) = (grid[k].td, grid[k].tof);
        let mut best = grid[k].dep + grid[k].arr;
        let (mut htd, mut htof) = (0.5 * step_td, 0.5 * step_tof);
        for _ in 0..s.refine {
            let (ctd, ctof) = (td, tof);
            for a in -2i32..=2 {
                for b in -2i32..=2 {
                    let x = (ctd + htd * a as f64).clamp(t0, t0 + window);
                    let y = ctof + htof * b as f64;
                    if let Some(p) = eval(x, y) {
                        let dv = p.dep + p.arr;
                        if dv < best {
                            best = dv;
                            td = x;
                            tof = y;
                        }
                    }
                }
            }
            htd *= 0.5;
            htof *= 0.5;
        }
        if let Some(p) = eval(td, tof) {
            grid.push(p);
        }
    }
    grid
}

/// How an arc is scored for an offer, and whether it must be within the fuel.
type Score = fn(&Arc) -> f64;
/// The three coasts offered: the cheapest of all, and the quickest and the
/// best balanced within the fuel.
pub(crate) const OFFERS: [(Score, bool, &str, &str); 3] = [
    (
        |p| p.dep + p.arr,
        false,
        "lambert-fuel",
        "Save fuel: coast on a transfer orbit",
    ),
    (
        |p| p.tof,
        true,
        "lambert-fast",
        "Fastest coast within the fuel",
    ),
    (
        |p| (p.dep + p.arr) * p.tof,
        true,
        "lambert-balanced",
        "Balanced: time against fuel",
    ),
];

pub(crate) type Offer = (Arc, &'static str, &'static str);

/// The arcs of a grid that are offered, none twice.
pub(crate) fn offered(grid: &[Arc], usable: f64) -> Vec<Offer> {
    let mut seen: Vec<usize> = vec![];
    let mut out = vec![];
    for (score, need_budget, id, label) in OFFERS {
        let mut best: Option<(f64, usize)> = None;
        for (k, p) in grid.iter().enumerate() {
            if need_budget && p.dep + p.arr > usable {
                continue;
            }
            let sc = score(p);
            if best.is_none_or(|b| sc < b.0) {
                best = Some((sc, k));
            }
        }
        let Some((_, k)) = best else { continue };
        if !seen.contains(&k) {
            seen.push(k);
            out.push((grid[k], id, label));
        }
    }
    out
}

/// Every candidate for one origin and destination (over the ship's fuel
/// included: `plan` refuses those), and the ones that cannot be flown.
pub(crate) fn candidates(
    s: &NavSettings,
    sys: &NavSystem,
    req: &RouteRequest,
    t0: f64,
    to: &Endpoint,
) -> Result<(Vec<Course>, Vec<Refused>), String> {
    let c = Ctx {
        s,
        sys,
        req,
        base: t0,
        to,
    };
    let mu = sys.mu();
    let usable = req.ship.usable_dv_m_s();
    let mut out = vec![];
    let mut refused = vec![];
    let (r1, _, fb) = end_state(sys, &req.from, t0, t0);
    let (r2, _, tb) = end_state(sys, to, t0, t0);
    if let Some(planet) = fb.zip(tb).and_then(|(f, t)| sys.same_planet(f, t)) {
        return crate::moonlegs::round_planet(&c, t0, planet);
    }
    let (n1, n2) = (norm(r1), norm(r2));
    let th = hohmann_time(mu, n1, n2);
    let window = req.window_days.max(0.0) * DAY;

    // The textbook transfer between the two orbits' sizes, at the best phase in the window.
    let by_moon = |b: &&NavBody| sys.as_moon(b).is_none();
    if let (Some(f), Some(t)) = (fb.filter(by_moon), tb.filter(by_moon)) {
        let (ra, rb) = (f.a_au * AU, t.a_au * AU);
        let tt = hohmann_time(mu, ra, rb);
        let (d1, d2) = hohmann_dv(mu, ra, rb);
        let dep = end_burn(s, fb, d1);
        let arr = end_burn(s, tb, d2);
        let dv = dep + arr;
        // Target ahead of the origin by π − n₂ t at departure.
        let n_to = m::sqrt(mu / (rb * rb * rb));
        let want = wrap(m::PI - n_to * tt);
        let steps = 720u32;
        let mut best = (f64::INFINITY, t0);
        for k in 0..=steps {
            let td = t0 + window * k as f64 / steps as f64;
            let (pa, _) = sys.at(f, td);
            let (pb, _) = sys.at(t, td);
            let err = wrap(longitude(pb) - longitude(pa) - want).abs();
            if err < best.0 {
                best = (err, td);
            }
        }
        let td = best.1;
        let (pa, va) = sys.at(f, td);
        let vdir = scale(va, 1.0 / norm(va));
        let outward = rb > ra;
        let v_start = add(va, scale(vdir, if outward { d1 } else { -d1 }));
        let samples = c.coast_samples(pa, v_start, td, tt);
        let why = vec![
            format!(
                "Hohmann: half an ellipse touching both orbits ({:.3} and {:.3} au), {:.0} days; burns {:.2} and {:.2} km/s around the star",
                f.a_au, t.a_au, tt / DAY, d1 / 1000.0, d2 / 1000.0
            ),
            format!(
                "leaves when {} leads by {:.0}° (best phase in the window is {:.0}° off)",
                t.name,
                want.to_degrees(),
                best.0.to_degrees()
            ),
            "ideal: assumes circular orbits in one plane; the Lambert courses use the real orbits".into(),
        ];
        let mut course = c.course(
            "hohmann",
            "hohmann",
            "Textbook transfer (Hohmann)",
            td,
            td + tt,
            dv,
            req.ship.accel_g,
            c.impulsive_burns(dep, arr, tt),
            samples,
            why,
            false,
        );
        course.arrive_v_inf_m_s = d2;
        out.push(course);
    }

    // Lambert arcs on a grid. A moon's end goes by its planet here: where the
    // moon is on its own lap is settled for the few arcs offered.
    let coasting_end = |e: &Endpoint, t: f64| -> (V3, V3) {
        match e {
            Endpoint::Body(a) => {
                let b = sys.body(a).expect("checked by plan");
                sys.at(sys.planet_of(b), t)
            }
            Endpoint::State { .. } => {
                let (r, v, _) = end_state(sys, e, t0, t);
                (r, v)
            }
        }
    };
    let eval = |td: f64, tof: f64| -> Option<Arc> {
        if tof <= 0.0 {
            return None;
        }
        let (ra, va) = coasting_end(&req.from, td);
        let (rb, vb) = coasting_end(to, td + tof);
        let (v1, v2) = kepler::lambert(ra, rb, tof, mu)?;
        Some(Arc {
            td,
            tof,
            dep: end_burn_in(s, sys, fb, norm(sub(v1, va))),
            arr: end_burn_in(s, sys, tb, norm(sub(v2, vb))),
            v_inf: norm(sub(v2, vb)),
            r: ra,
            v: v1,
        })
    };
    let moon_end = [fb, tb]
        .into_iter()
        .flatten()
        .any(|b| sys.as_moon(b).is_some());
    let grid = arcs(s, t0, window, th, s.tof_fractions, &eval);
    let picks = if moon_end {
        crate::moonlegs::settled(
            s,
            sys,
            (fb, tb),
            &grid,
            t0,
            usable,
            &coasting_end,
            (&req.from, to),
        )
    } else {
        offered(&grid, usable)
    };
    if grid.is_empty() {
        refused.push(Refused {
            kind: "lambert".into(),
            why: "no coasting arc joins the two in the window".into(),
        });
    } else if picks.is_empty() {
        refused.push(Refused {
            kind: "lambert".into(),
            why: "on no day found does the moon's own motion and its planet's pull let it coast"
                .into(),
        });
    }
    for (p, id, label) in &picks {
        let why = vec![format!(
            "Lambert arc: leaves {:.0} days into the window, {:.0} days in flight ({:.2} × the Hohmann time); {:.2} km/s to leave, {:.2} km/s to arrive",
            (p.td - t0) / DAY,
            p.tof / DAY,
            p.tof / th,
            p.dep / 1000.0,
            p.arr / 1000.0
        )];
        let samples = c.coast_samples(p.r, p.v, p.td, p.tof);
        out.push(c.coast_course(id, label, p, samples, why));
    }

    // Torch flights.
    let a = req.ship.accel_m_s2();
    let from_drift = matches!(req.from, Endpoint::State { .. });
    let gentle = (req.ship.sustained && a > 0.0)
        .then(|| too_gentle(mu, a, n1, n2))
        .flatten();
    if let Some(why) = gentle {
        refused.push(Refused {
            kind: "torch".into(),
            why,
        });
    } else if from_drift && req.ship.sustained && a > 0.0 {
        let (flown, not) = burns_from_drift(&c, t0, tb)?;
        out.extend(flown);
        refused.extend(not);
    } else if req.ship.sustained && a > 0.0 {
        let (ra, va, _) = end_state(sys, &req.from, t0, t0);
        let ends = end_burn_in(s, sys, fb, 0.0) + end_burn_in(s, sys, tb, 0.0);
        let mut last_dv = -1.0;
        for &frac in &s.torch_fractions {
            let budget = usable * frac;
            // Fixed point on the target's motion.
            let mut tt = 2.0 * m::sqrt(norm(sub(r2, r1)) / a);
            let mut res = (0.0, 0.0, 0.0, 0.0, false, [0.0; 3]);
            let mut ok = true;
            for _ in 0..s.target_steps.max(1) {
                let (rb, vb, _) = end_state(sys, to, t0, t0 + tt);
                let d = norm(sub(rb, ra));
                let vrel = norm(sub(vb, va));
                let b = budget - ends - vrel;
                if b <= 0.0 {
                    ok = false;
                    break;
                }
                let vpeak = m::sqrt(a * d);
                let (t_move, dv_move, coast) = if vpeak <= 0.5 * b {
                    (2.0 * m::sqrt(d / a), 2.0 * vpeak, false)
                } else {
                    let vc = 0.5 * b;
                    (d / vc + vc / a, 2.0 * vc, true)
                };
                tt = t_move + vrel / a;
                res = (t_move, dv_move + vrel + ends, d, vrel, coast, rb);
            }
            let (t_move, dv, d, vrel, coast, rb) = res;
            if !ok || dv <= 0.0 {
                refused.push(Refused {
                    kind: format!("torch-{:.0}", frac * 100.0),
                    why: format!(
                        "the matching of speeds and the escape and capture take more than {:.0}% of the fuel",
                        frac * 100.0
                    ),
                });
                continue;
            }
            if (dv - last_dv).abs() < 1e-6 * dv.max(1.0) {
                continue;
            }
            last_dv = dv;
            let u = scale(sub(rb, ra), 1.0 / d.max(1.0));
            let vc = if coast {
                0.5 * (dv - vrel - ends)
            } else {
                m::sqrt(a * d)
            };
            let t_acc = vc / a;
            let n = s.samples;
            let samples: Vec<Sample> = (0..n)
                .map(|k| {
                    let tau = tt * k as f64 / (n - 1) as f64;
                    let x = tau.min(t_move);
                    let (dist, speed) = if x <= t_acc {
                        (0.5 * a * x * x, a * x)
                    } else if x >= t_move - t_acc {
                        let y = t_move - x;
                        (d - 0.5 * a * y * y, a * y)
                    } else {
                        (0.5 * a * t_acc * t_acc + vc * (x - t_acc), vc)
                    };
                    Sample {
                        t: t0 + tau,
                        tau,
                        r: add(ra, scale(u, dist)),
                        v: add(va, scale(u, speed)),
                    }
                })
                .collect();
            let mut burns = vec![Burn {
                at_s: 0.0,
                dv_m_s: vc + ends * 0.5,
                duration_s: t_acc,
                what: "accelerate".into(),
            }];
            if coast {
                burns.push(Burn {
                    at_s: t_acc,
                    dv_m_s: 0.0,
                    duration_s: t_move - 2.0 * t_acc,
                    what: format!("coast at {:.0} km/s", vc / 1000.0),
                });
            }
            burns.push(Burn {
                at_s: t_move - t_acc,
                dv_m_s: vc + ends * 0.5,
                duration_s: t_acc,
                what: "turn over and brake".into(),
            });
            if vrel > 0.0 {
                burns.push(Burn {
                    at_s: t_move,
                    dv_m_s: vrel,
                    duration_s: vrel / a,
                    what: "match the destination's orbital speed".into(),
                });
            }
            let id = format!("torch-{:.0}", frac * 100.0);
            let label = if coast {
                format!("Torch: cruise at {:.0} km/s", vc / 1000.0)
            } else {
                "Torch: burn all the way, turn over at midpoint".into()
            };
            let why = vec![
                format!(
                    "{:.3} au in a straight line at {:.2} g: {} ({:.1} days)",
                    d / AU,
                    req.ship.accel_g,
                    if coast {
                        "accelerate, coast, brake"
                    } else {
                        "t = 2√(d/a)"
                    },
                    t_move / DAY
                ),
                format!(
                    "plus {:.2} km/s to match orbital speeds and {:.2} km/s to leave and enter parking orbits",
                    vrel / 1000.0,
                    ends / 1000.0
                ),
            ];
            out.push(c.course(
                &id,
                "torch",
                &label,
                t0,
                t0 + tt,
                dv,
                req.ship.accel_g,
                burns,
                samples,
                why,
                true,
            ));
        }
    } else if req.ship.sustained {
        refused.push(Refused {
            kind: "torch".into(),
            why: "the drive gives no thrust".into(),
        });
    }

    // Coasting courses take their burns as short kicks. A gentle drive cannot:
    // past the share set in the pack, the burns are most of the flight, and the
    // course is flown as a slow spiral instead (RK5).
    let max_share = s.impulsive_burn_max;
    let mut kept = vec![];
    for c in out {
        let coasting = c.kind == "hohmann" || c.kind == "lambert";
        let burning: f64 = c.burns.iter().map(|b| b.duration_s).sum();
        let flight = (c.arrive_s - c.depart_s).max(1.0);
        if coasting && burning > max_share * flight {
            refused.push(Refused {
                kind: c.id.clone(),
                why: format!(
                    "its burns take {:.0} days of a {:.0}-day flight, so they are not short kicks; flown as a slow spiral instead",
                    burning / DAY,
                    flight / DAY
                ),
            });
        } else {
            kept.push(c);
        }
    }
    let mut out = kept;
    if let Some(c) = spiral(&c, t0, window, max_share) {
        out.push(c);
    }
    if req.flybys && !moon_end {
        let (f, r) = flybys(&c, t0, window, fb, tb);
        out.extend(f);
        refused.extend(r);
    }
    Ok((out, refused))
}

/// Steady burns from a drift (VS2): the craft keeps the speed it has when
/// they start, so the first burn bends that onto the line and the second
/// matches the world. One course for each share of the fuel tried, as for a
/// torch flight from a world.
fn burns_from_drift(
    c: &Ctx,
    t0: f64,
    tb: Option<&NavBody>,
) -> Result<(Vec<Course>, Vec<Refused>), String> {
    let (s, sys, req) = (c.s, c.sys, c.req);
    let a = req.ship.accel_m_s2();
    let usable = req.ship.usable_dv_m_s();
    let (ra, va, _) = end_state(sys, &req.from, t0, t0);
    // Entering the parking orbit once it moves with the world.
    let enter = end_burn_in(s, sys, tb, 0.0);
    let task = |t: f64| {
        let (rb, vb, _) = end_state(sys, c.to, t0, t0 + t);
        crate::burns::Task {
            miss: sub(sub(rb, ra), scale(va, t)),
            speed_change: sub(vb, va),
        }
    };
    let (mut out, mut refused) = (vec![], vec![]);
    let mut last_dv = -1.0;
    for &frac in &s.torch_fractions {
        let budget = usable * frac - enter;
        let Some(b) = crate::burns::soonest(task, a, budget)? else {
            refused.push(Refused {
                kind: format!("torch-{:.0}", frac * 100.0),
                why: format!(
                    "turning its drift and matching the world's speed take more than {:.0}% of the fuel",
                    frac * 100.0
                ),
            });
            continue;
        };
        let [dv1, dv2] = b.dv_m_s();
        let dv = dv1 + dv2 + enter;
        if (dv - last_dv).abs() < 1e-6 * dv.max(1.0) {
            continue;
        }
        last_dv = dv;
        let (tt, coast) = (b.span_s, b.span_s - 2.0 * b.burn_s);
        let coasts = coast > 1.0;
        let cruise = crate::burns::cruise_m_s(&b, va);
        let n = s.samples;
        let samples = (0..n)
            .map(|k| {
                let tau = tt * k as f64 / (n - 1) as f64;
                let (way, v) = b.at(va, tau)?;
                Ok(Sample {
                    t: t0 + tau,
                    tau,
                    r: add(ra, way),
                    v,
                })
            })
            .collect::<Result<Vec<_>, String>>()?;
        // Pushing against its own motion first: it stops what it was doing before it goes anywhere.
        let turns = kepler::dot(b.first, va) < 0.0;
        let mut burns = vec![Burn {
            at_s: 0.0,
            dv_m_s: dv1,
            duration_s: b.burn_s,
            what: if turns {
                "burn against the drift and away"
            } else {
                "burn onto the new course"
            }
            .into(),
        }];
        if coasts {
            burns.push(Burn {
                at_s: b.burn_s,
                dv_m_s: 0.0,
                duration_s: coast,
                what: format!("coast at {:.0} km/s", cruise / 1000.0),
            });
        }
        burns.push(Burn {
            at_s: tt - b.burn_s,
            dv_m_s: dv2 + enter,
            duration_s: b.burn_s,
            what: "turn over and brake".into(),
        });
        let label = if coasts {
            format!("Torch: cruise at {:.0} km/s", cruise / 1000.0)
        } else {
            "Torch: burn all the way, turn over at midpoint".into()
        };
        let why = vec![
            format!(
                "it already moves at {:.2} km/s: two burns of {:.1} days each at up to {:.2} g bend that onto the line and match the world's speed",
                norm(va) / 1000.0,
                b.burn_s / DAY,
                b.hardest() / G0
            ),
            format!(
                "plus {:.2} km/s to enter the parking orbit",
                enter / 1000.0
            ),
        ];
        out.push(c.course(
            &format!("torch-{:.0}", frac * 100.0),
            "torch",
            &label,
            t0,
            t0 + tt,
            dv,
            b.hardest() / G0,
            burns,
            samples,
            why,
            true,
        ));
    }
    Ok((out, refused))
}

/// The slingshot search's settings (`provides.other.nav.flyby` in base-nav).
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct FlybySettings {
    /// Departure dates searched over the window (0: no slingshots).
    #[serde(default)]
    pub departures: u32,
    /// Flight times searched on each leg.
    #[serde(default)]
    pub tofs: u32,
    /// Each leg's flight time as a share of its Hohmann time, least and most.
    #[serde(default)]
    pub tof_fractions: [f64; 2],
    /// Refinement rounds around the best point.
    #[serde(default)]
    pub refine: u32,
    /// The closest pass allowed, in the world's radii (0: the parking rule).
    #[serde(default)]
    pub min_radii: f64,
}

/// A slingshot's pass of a third world.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Via {
    pub body: String,
    pub name: String,
    /// Seconds after departure of the closest approach.
    pub at_s: f64,
    /// Closest approach from the world's centre, m.
    pub closest_m: f64,
    /// Speed over escape coming in and going out, m/s.
    pub v_in_m_s: f64,
    pub v_out_m_s: f64,
    /// How far the pass turns the course, degrees.
    pub turn_deg: f64,
    /// The push at closest approach, m/s (0: a free pass).
    pub dv_m_s: f64,
}

fn asin(x: f64) -> f64 {
    let x = x.clamp(-1.0, 1.0);
    m::atan2(x, m::sqrt((1.0 - x * x).max(0.0)))
}

/// A pass at `mu` turning a course by `turn` (radians) from excess speed
/// `vi` to `vo`: the closest approach and the push there (a powered flyby:
/// both hyperbolas share the periapsis, and the burn there makes up the
/// difference in speed). None where even the lowest pass, `r_min`, cannot
/// turn it that far.
pub fn powered_pass(
    mu: f64,
    vi: f64,
    vo: f64,
    turn: f64,
    r_min: f64,
    r_max: f64,
) -> Option<(f64, f64)> {
    let bend =
        |rp: f64| asin(1.0 / (1.0 + rp * vi * vi / mu)) + asin(1.0 / (1.0 + rp * vo * vo / mu));
    if vi <= 0.0 || vo <= 0.0 || bend(r_min) < turn {
        return None;
    }
    let rp = if bend(r_max) >= turn {
        r_max
    } else {
        let (mut lo, mut hi) = (r_min, r_max);
        for _ in 0..80 {
            let mid = 0.5 * (lo + hi);
            if kepler::settled(mid, lo, hi) {
                break;
            }
            if bend(mid) >= turn {
                lo = mid;
            } else {
                hi = mid;
            }
        }
        lo
    };
    let dv = (m::sqrt(vo * vo + 2.0 * mu / rp) - m::sqrt(vi * vi + 2.0 * mu / rp)).abs();
    Some((rp, dv))
}

/// Slingshots (TV16, ship flight design 8A): one pass of a third world on
/// the way, two Lambert arcs joined at it, the pass a patched-conic flyby
/// with a push at closest approach where the turn or the speeds need one.
/// The search is over which world, the departure and each leg's time; the
/// cheapest pass of each world that helps is offered, the first found where
/// two cost the same. The first leg is solved once for all the second legs
/// tried after it, and a point is given up once the burns already known cost
/// as much as the best so far: every burn is nought or more, so it cannot win.
fn flybys(
    c: &Ctx,
    t0: f64,
    window: f64,
    fb: Option<&NavBody>,
    tb: Option<&NavBody>,
) -> (Vec<Course>, Vec<Refused>) {
    let (s, sys, req) = (c.s, c.sys, c.req);
    let f = &s.flyby;
    let mut out = vec![];
    let mut refused = vec![];
    if f.departures == 0 || f.tofs < 2 {
        return (out, refused);
    }
    let mu = sys.mu();
    let (r1, _, _) = end_state(sys, &req.from, t0, t0);
    let (r2, _, _) = end_state(sys, c.to, t0, t0);
    let skip = |b: &NavBody| {
        fb.is_some_and(|x| x.address == b.address) || tb.is_some_and(|x| x.address == b.address)
    };
    struct Pt {
        td: f64,
        t1: f64,
        t2: f64,
        dep: f64,
        pass: f64,
        arr: f64,
        v_inf: f64,
        rp: f64,
        vi: f64,
        vo: f64,
        turn: f64,
        r: V3,
        v1: V3,
        rv: V3,
        vout: V3,
    }
    /// The leg to the third world: the ends, that world's velocity, the
    /// ship's velocities out and in, and the departure burn.
    struct First {
        ra: V3,
        rv: V3,
        vv: V3,
        v1: V3,
        vin_h: V3,
        dep: f64,
    }
    // No arrival burn is less than one with no excess speed.
    let least_arr = end_burn(s, tb, 0.0);
    for b in sys.bodies.iter().filter(|b| !skip(b)) {
        let mu_b = b.mu();
        if mu_b <= 0.0 || b.radius_m <= 0.0 {
            continue;
        }
        let r_min = b.radius_m
            * if f.min_radii > 0.0 {
                f.min_radii
            } else {
                s.parking_radii.max(1.0)
            };
        let soi = b.a_au
            * AU
            * m::pow(
                b.mass_earth * crate::M_EARTH_KG / (sys.star_mass_msun * crate::M_SUN_KG),
                0.4,
            );
        let a_v = b.a_au * AU;
        let th1 = hohmann_time(mu, norm(r1), a_v);
        let th2 = hohmann_time(mu, a_v, norm(r2));
        let first = |td: f64, t1: f64| -> Option<First> {
            if t1 <= 0.0 {
                return None;
            }
            let (ra, va, _) = end_state(sys, &req.from, t0, td);
            let (rv, vv) = sys.at(b, td + t1);
            let (v1, vin_h) = kepler::lambert(ra, rv, t1, mu)?;
            let dep = end_burn(s, fb, norm(sub(v1, va)));
            Some(First {
                ra,
                rv,
                vv,
                v1,
                vin_h,
                dep,
            })
        };
        // `best` is the cost to beat, if there is one yet.
        let eval = |l: &First, td: f64, t1: f64, t2: f64, best: Option<f64>| -> Option<Pt> {
            let &First {
                ra,
                rv,
                vv,
                v1,
                vin_h,
                dep,
            } = l;
            let beaten = |so_far: f64| best.is_some_and(|x| so_far >= x);
            if t2 <= 0.0 || beaten(dep + least_arr) {
                return None;
            }
            let (rb, vb, _) = end_state(sys, c.to, t0, td + t1 + t2);
            let (vout_h, v2) = kepler::lambert(rv, rb, t2, mu)?;
            let v_inf = norm(sub(v2, vb));
            let arr = end_burn(s, tb, v_inf);
            if beaten(dep + arr) {
                return None;
            }
            let vin = sub(vin_h, vv);
            let vout = sub(vout_h, vv);
            let (vi, vo) = (norm(vin), norm(vout));
            let cr = kepler::cross(vin, vout);
            let turn = m::atan2(
                norm(cr),
                vin[0] * vout[0] + vin[1] * vout[1] + vin[2] * vout[2],
            );
            let (rp, pass) = powered_pass(mu_b, vi, vo, turn, r_min, soi.max(r_min))?;
            Some(Pt {
                td,
                t1,
                t2,
                dep,
                pass,
                arr,
                v_inf,
                rp,
                vi,
                vo,
                turn,
                r: ra,
                v1,
                rv,
                vout: vout_h,
            })
        };
        let cost = |p: &Pt| p.dep + p.pass + p.arr;
        let nd = f.departures.max(1);
        let nt = f.tofs.max(2);
        let [lo, hi] = f.tof_fractions;
        let step_td = if nd > 1 {
            window / (nd - 1) as f64
        } else {
            0.0
        };
        let s1 = th1 * (hi - lo) / (nt - 1) as f64;
        let s2 = th2 * (hi - lo) / (nt - 1) as f64;
        let mut best: Option<Pt> = None;
        for i in 0..nd {
            for j in 0..nt {
                let (td, t1) = (t0 + step_td * i as f64, th1 * lo + s1 * j as f64);
                let Some(l) = first(td, t1) else {
                    continue;
                };
                for k in 0..nt {
                    let t2 = th2 * lo + s2 * k as f64;
                    if let Some(p) = eval(&l, td, t1, t2, best.as_ref().map(cost)) {
                        if best.as_ref().is_none_or(|b| cost(&p) < cost(b)) {
                            best = Some(p);
                        }
                    }
                }
            }
        }
        let Some(mut p) = best else {
            refused.push(Refused {
                kind: format!("flyby-{}", b.name.to_lowercase()),
                why: format!("no pass of {} joins the two in the window", b.name),
            });
            continue;
        };
        // Refine: a 3 × 3 × 3 search around the best point, halving the steps.
        let (mut h0, mut h1, mut h2) = (0.5 * step_td, 0.5 * s1, 0.5 * s2);
        for _ in 0..f.refine {
            let (ctd, c1, c2) = (p.td, p.t1, p.t2);
            for a in -1i32..=1 {
                let x = (ctd + h0 * a as f64).clamp(t0, t0 + window);
                for bb in -1i32..=1 {
                    let t1 = c1 + h1 * bb as f64;
                    let Some(l) = first(x, t1) else {
                        continue;
                    };
                    for cc in -1i32..=1 {
                        if let Some(q) = eval(&l, x, t1, c2 + h2 * cc as f64, Some(cost(&p))) {
                            if cost(&q) < cost(&p) {
                                p = q;
                            }
                        }
                    }
                }
            }
            h0 *= 0.5;
            h1 *= 0.5;
            h2 *= 0.5;
        }
        let dv = cost(&p);
        let tof = p.t1 + p.t2;
        let a = req.ship.accel_m_s2().max(1e-9);
        let mut burns = vec![Burn {
            at_s: 0.0,
            dv_m_s: p.dep,
            duration_s: p.dep / a,
            what: "departure burn".into(),
        }];
        if p.pass > 1.0 {
            burns.push(Burn {
                at_s: p.t1,
                dv_m_s: p.pass,
                duration_s: p.pass / a,
                what: format!("push at closest approach to {}", b.name),
            });
        }
        burns.push(Burn {
            at_s: tof,
            dv_m_s: p.arr,
            duration_s: p.arr / a,
            what: "arrival burn".into(),
        });
        // Samples along both arcs, the second timed on from the pass.
        let n = (s.samples / 2).max(2);
        let mut samples: Vec<Sample> = (0..n)
            .map(|k| {
                let tau = p.t1 * k as f64 / (n - 1) as f64;
                let (rr, vv) = kepler::propagate(p.r, p.v1, mu, tau);
                Sample {
                    t: p.td + tau,
                    tau,
                    r: rr,
                    v: vv,
                }
            })
            .collect();
        samples.extend((1..n).map(|k| {
            let tau = p.t2 * k as f64 / (n - 1) as f64;
            let (rr, vv) = kepler::propagate(p.rv, p.vout, mu, tau);
            Sample {
                t: p.td + p.t1 + tau,
                tau: p.t1 + tau,
                r: rr,
                v: vv,
            }
        }));
        let alt = p.rp - b.radius_m;
        let why = vec![
            format!(
                "slingshot past {}: {:.0} days out, {:.0} days on; the pass turns the course {:.0}° at {:.0} km up",
                b.name,
                p.t1 / DAY,
                p.t2 / DAY,
                p.turn.to_degrees(),
                alt / 1000.0
            ),
            if p.pass > 1.0 {
                format!(
                    "{:.2} km/s to leave, a {:.2} km/s push at the pass, {:.2} km/s to arrive",
                    p.dep / 1000.0,
                    p.pass / 1000.0,
                    p.arr / 1000.0
                )
            } else {
                format!(
                    "{:.2} km/s to leave and {:.2} km/s to arrive; the pass is free",
                    p.dep / 1000.0,
                    p.arr / 1000.0
                )
            },
        ];
        let id = format!("flyby-{}", b.name.to_lowercase());
        let mut course = c.course(
            &id,
            "flyby",
            &format!("Slingshot past {}", b.name),
            p.td,
            p.td + tof,
            dv,
            req.ship.accel_g,
            burns,
            samples,
            why,
            false,
        );
        course.hazards.push(crate::Hazard {
            kind: "flyby".into(),
            text: format!(
                "passes {} {:.0} km up at {:.1} km/s",
                b.name,
                alt / 1000.0,
                m::sqrt(p.vi * p.vi + 2.0 * mu_b / p.rp) / 1000.0
            ),
            at_s: Some(p.t1),
        });
        if belt_reach_radii(b, &s.radiation).is_some_and(|k| p.rp < k * b.radius_m) {
            course.hazards.push(crate::Hazard {
                kind: "belts".into(),
                text: format!("the pass crosses {}'s radiation belts", b.name),
                at_s: Some(p.t1),
            });
        }
        course.arrive_v_inf_m_s = p.v_inf;
        course.via = Some(Via {
            body: b.address.clone(),
            name: b.name.clone(),
            at_s: p.t1,
            closest_m: p.rp,
            v_in_m_s: p.vi,
            v_out_m_s: p.vo,
            turn_deg: p.turn.to_degrees(),
            dv_m_s: p.pass,
        });
        out.push(course);
    }
    (out, refused)
}

/// Speed of a circular parking orbit about a body, m/s (zero with no body).
pub(crate) fn parking_speed(s: &NavSettings, b: Option<&NavBody>) -> f64 {
    match b {
        Some(b) if b.mass_earth > 0.0 && b.radius_m > 0.0 => {
            m::sqrt(b.mu() / (b.radius_m * s.parking_radii))
        }
        _ => 0.0,
    }
}

/// A slow spiral (RK5): months of gentle thrust along the orbit, for a drive
/// too weak for short burns. Out of the parking orbit, across between the two
/// circular orbits, and down into the parking orbit at the far end. Each part
/// costs about the difference of the circular speeds (Edelbaum 1961, coplanar
/// case; escape from a circular orbit by tangential thrust costs about the
/// orbit's own speed). Thrust is constant, so the ship speeds up as it burns
/// off its mass: t = (vₑ/a₀)(1 − e^(−Δv/vₑ)). It leaves when the far world will
/// be alongside where the spiral ends, searched over the window as the Hohmann
/// phase is. Offered only when the short-burn courses would not be short.
// plumbing: geometry: a place at an angle round the star; the climb itself is `spiral_in`.
fn spiral(c: &Ctx, t0: f64, window: f64, max_share: f64) -> Option<Course> {
    let (s, sys, req) = (c.s, c.sys, c.req);
    let (Endpoint::Body(fa), Endpoint::Body(ta)) = (&req.from, c.to) else {
        return None;
    };
    let (f, t) = (sys.body(fa)?, sys.body(ta)?);
    if f.a_au <= 0.0 || t.a_au <= 0.0 {
        return None;
    }
    let mu = sys.mu();
    let (ra, rb) = (f.a_au * AU, t.a_au * AU);
    let (d1, d2) = hohmann_dv(mu, ra, rb);
    // From a moon it climbs away from the moon, then from the moon's planet.
    let away = |b: &NavBody| {
        let round = sys.as_moon(b).map_or(0.0, |x| {
            crate::moons::round_speed(sys.planet_of(b).mu(), x.a_m)
        });
        parking_speed(s, Some(b)) + round
    };
    let well = Well {
        mu,
        ra,
        rb,
        out_dv: away(f),
        in_dv: away(t),
        kicks: [
            end_burn_in(s, sys, Some(f), d1),
            end_burn_in(s, sys, Some(t), d2),
        ],
        near: [&f.name, &t.name],
        from: &|x| Some(sys.at(f, x)),
        to: &|x| Some(sys.at(t, x)),
        lon: &longitude,
        place: &|r, ang, sp| {
            (
                [r * m::cos(ang), r * m::sin(ang), 0.0],
                [-sp * m::sin(ang), sp * m::cos(ang), 0.0],
            )
        },
        carried: &|_| ([0.0; 3], [0.0; 3]),
    };
    spiral_in(c, &well, t0, window, max_share)
}

/// A place and how it moves, at a time.
type PlaceAt<'a> = &'a dyn Fn(f64) -> Option<(V3, V3)>;

/// What a spiral climbs in: the star's pull, or a planet's (RM1).
pub(crate) struct Well<'a> {
    pub mu: f64,
    /// The two circles' sizes, m.
    pub ra: f64,
    pub rb: f64,
    /// Climbing out of the world at the start and down to the one at the end, m/s.
    pub out_dv: f64,
    pub in_dv: f64,
    /// The same trip's two short burns, m/s.
    pub kicks: [f64; 2],
    pub near: [&'a str; 2],
    /// The worlds at the ends; none for a parking orbit round the middle, left and joined at any place on it.
    pub from: PlaceAt<'a>,
    pub to: PlaceAt<'a>,
    /// The angle round the middle of a place, and the place and speed at a distance, an angle and a speed.
    pub lon: &'a dyn Fn(V3) -> f64,
    pub place: &'a dyn Fn(f64, f64, f64) -> (V3, V3),
    /// Where the middle itself is, in the star's frame.
    pub carried: &'a dyn Fn(f64) -> (V3, V3),
}

/// The spiral between two circles in one well.
pub(crate) fn spiral_in(c: &Ctx, w: &Well, t0: f64, window: f64, max_share: f64) -> Option<Course> {
    let (s, sys, req) = (c.s, c.sys, c.req);
    let (mu, ra, rb) = (w.mu, w.ra, w.rb);
    let [from_name, to_name] = w.near;
    let ship = &req.ship;
    let ve = ship.exhaust_km_s * 1000.0;
    let sail = ship.is_sail();
    // Thrust where the ship is: a sunlit drive by the starlight at `r` (the Sun's at 1 au is 1).
    let lum = sys.star_luminosity_lsun.max(0.0);
    let accel = |r: f64| ship.accel_at(lum * (AU / r) * (AU / r));
    if ship.accel_m_s2() <= 0.0 || (ve <= 0.0 && !sail) {
        return None;
    }
    // Only when the same trip's own two burns would be long.
    let short = w.kicks[0] / accel(ra) + w.kicks[1] / accel(rb);
    if short <= max_share * hohmann_time(mu, ra, rb) {
        return None;
    }
    let (v1, v2) = (m::sqrt(mu / ra), m::sqrt(mu / rb));
    let (out_dv, in_dv) = (w.out_dv, w.in_dv);
    let across = (v1 - v2).abs();
    let dv = out_dv + across + in_dv;
    // Time to spend Δv from x0 to x1 at distance r: thrust is constant (or follows the starlight), and the ship gets
    // lighter as it burns, so a = a(r)·e^(x/vₑ) and dt = (vₑ/a(r))(e^(−x0/vₑ) − e^(−x1/vₑ)); a sail loses no mass.
    let dt = |x0: f64, x1: f64, r: f64| {
        let ar = accel(r);
        if sail {
            (x1 - x0) / ar
        } else {
            (ve / ar) * (m::exp(-x0 / ve) - m::exp(-x1 / ve))
        }
    };
    let t_out = dt(0.0, out_dv, ra);
    // The angle swept on the way across: dθ = (v/r) dt with r = μ/v², stepped in Δv.
    let steps = 2000u32;
    let mut theta = 0.0;
    let mut track: Vec<(f64, f64, f64)> = vec![(0.0, ra, 0.0)];
    let mut tau = 0.0;
    for k in 0..steps {
        let x0 = across * k as f64 / steps as f64;
        let x1 = across * (k + 1) as f64 / steps as f64;
        let xm = 0.5 * (x0 + x1);
        let v = if rb > ra { v1 - xm } else { v1 + xm };
        let r = mu / (v * v);
        let step = dt(out_dv + x0, out_dv + x1, r);
        theta += v / r * step;
        tau += step;
        track.push((tau, r, theta));
    }
    let t_across = tau;
    let t_in = dt(out_dv + across, dv, rb);
    // The far world must be alongside where the spiral ends: search the window.
    let lon = w.lon;
    let n = 720u32;
    let mut best = (f64::INFINITY, t0);
    for k in 0..=n {
        let td = t0 + window * k as f64 / n as f64;
        let (pa, pb) = ((w.from)(td + t_out), (w.to)(td + t_out + t_across));
        // A parking orbit is left, or joined, wherever suits.
        let err = match (pa, pb) {
            (Some((pa, _)), Some((pb, _))) => wrap(lon(pb) - lon(pa) - theta).abs(),
            _ => 0.0,
        };
        if err < best.0 {
            best = (err, td);
        }
    }
    let td = best.1;
    let total = t_out + t_across + t_in;
    let start = match ((w.from)(td + t_out), (w.to)(td + t_out + t_across)) {
        (Some((pa, _)), _) => lon(pa),
        (_, Some((pb, _))) => lon(pb) - theta,
        _ => 0.0,
    };
    let ns = s.samples.max(2);
    let samples: Vec<Sample> = (0..ns)
        .map(|k| {
            let tau = total * k as f64 / (ns - 1) as f64;
            let held = if tau <= t_out {
                (w.from)(td + tau)
            } else if tau >= t_out + t_across {
                (w.to)(td + tau)
            } else {
                None
            };
            let (r, v) = held.unwrap_or_else(|| {
                let x = tau - t_out;
                let i = track.partition_point(|p| p.0 < x).min(track.len() - 1);
                let (_, rr, th) = track[i];
                (w.place)(rr, start + th, m::sqrt(mu / rr))
            });
            let (rc, vc) = (w.carried)(td + tau);
            Sample {
                t: td + tau,
                tau,
                r: add(rc, r),
                v: add(vc, v),
            }
        })
        .collect();
    let mut burns = vec![];
    if out_dv > 0.0 {
        burns.push(Burn {
            at_s: 0.0,
            dv_m_s: out_dv,
            duration_s: t_out,
            what: format!("spiral out of orbit about {}", from_name),
        });
    }
    burns.push(Burn {
        at_s: t_out,
        dv_m_s: across,
        duration_s: t_across,
        what: format!(
            "spiral {} to {}'s orbit",
            if rb > ra { "out" } else { "in" },
            to_name
        ),
    });
    if in_dv > 0.0 {
        burns.push(Burn {
            at_s: t_out + t_across,
            dv_m_s: in_dv,
            duration_s: t_in,
            what: format!("spiral down into orbit about {}", to_name),
        });
    }
    let why = vec![
        format!(
            "slow spiral at {:.1e} g{}: thrusting the whole way, {:.0} days ({:.0} out of orbit about {}, {:.0} across, {:.0} down to {})",
            ship.accel_g, if ship.sunlit { " at 1 au, falling with the starlight" } else { "" }, total / DAY, t_out / DAY, from_name, t_across / DAY, t_in / DAY, to_name
        ),
        format!(
            "Δv about the differences of circular speeds (Edelbaum): {:.2} km/s to leave, {:.2} across, {:.2} to arrive",
            out_dv / 1000.0, across / 1000.0, in_dv / 1000.0
        ),
        format!(
            "leaves {:.0} days into the window so {} is alongside at the end ({:.0}° off); orbits taken as circular and in one plane",
            (td - t0) / DAY, to_name, best.0.to_degrees()
        ),
    ];
    Some(c.course(
        "spiral",
        "spiral",
        "Slow spiral: thrust all the way",
        td,
        td + total,
        dv,
        ship.accel_g,
        burns,
        samples,
        why,
        false,
    ))
}
