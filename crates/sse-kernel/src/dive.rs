//! `plan_dive` (DV1): gathers a world's own air, a craft as its parts have it
//! and how its joints stand, for the dive in sse-nav (`dive`).

use crate::protocol::{args, Response};
use crate::{err, Kernel};
use serde_json::{json, Value as J};
use sse_climate::conditions::{Conditions, R_GAS};
use sse_core::{math as m, Address};
use sse_nav::ascent::{spin_along, AirAt};
use sse_nav::breakup::{self, Ship as Jointed};
use sse_nav::build::ShipParts;
use sse_nav::dive::{self, Deep, Diver, Stop, Way};
use sse_nav::flightlog::{drifted_lon, lon_before, OrbitElements, State};
use sse_nav::landing::{self, Air};

/// Spacing of the column read up from the level, in e-folds of pressure, and where it ends, bar.
const COLUMN_STEP: f64 = 0.05;
const COLUMN_TOP_BAR: f64 = 1e-12;

fn bad(m: impl Into<String>) -> Response {
    err("bad_value", m)
}

fn block(id: &str, inputs: &[f64]) -> f64 {
    sse_physics::run(id, inputs).map_or(f64::NAN, |v| v[0])
}

/// A world's air from a level up: height, log of pressure, warmth.
struct Column<'a> {
    c: &'a Conditions,
    cp_j_kg_k: f64,
    rows: Vec<(f64, f64, f64)>,
}

impl<'a> Column<'a> {
    // plumbing: adds up the scale height, a block, step by step in pressure.
    fn up(c: &'a Conditions, sky: &sse_weather::aloft::Sky, bar: f64, z_m: f64) -> Self {
        let k_b = sse_physics::constant_or_base("k_B").unwrap_or(f64::NAN);
        let molecule = c.mean_molar_kg * k_b / R_GAS;
        let (mut ln_p, mut z) = (m::ln(bar), z_m);
        let mut rows = vec![];
        while ln_p > m::ln(COLUMN_TOP_BAR) {
            rows.push((z, ln_p, sky.t_at(m::exp(ln_p))));
            let t = sky.t_at(m::exp(ln_p - 0.5 * COLUMN_STEP));
            z += COLUMN_STEP * block("sse.air.scale_height", &[t, molecule, c.gravity_m_s2, k_b]);
            ln_p -= COLUMN_STEP;
        }
        let climate = &crate::weather::rule_block().settings.climate;
        let cp_j_kg_k = sse_climate::air_heat::air_cp(climate, c, sky.t_at(bar));
        Column { c, cp_j_kg_k, rows }
    }

    // plumbing: reads between two steps; the density and the speed of sound are blocks.
    fn at(&self, z: f64) -> AirAt {
        let r = &self.rows;
        let i = r.partition_point(|x| x.0 < z).clamp(1, r.len() - 1);
        let (a, b) = (r[i - 1], r[i]);
        let f = (z - a.0) / (b.0 - a.0);
        let t = a.2 + f.clamp(0.0, 1.0) * (b.2 - a.2);
        let pressure_pa = m::exp(a.1 + f * (b.1 - a.1)) * 1e5;
        AirAt {
            density_kg_m3: block(
                "sse.air.ideal_gas_density",
                &[pressure_pa, self.c.mean_molar_kg, t, R_GAS],
            ),
            sound_m_s: block(
                "sse.launch.sound_speed",
                &[t, self.c.mean_molar_kg, self.cp_j_kg_k],
            ),
            pressure_pa,
        }
    }
}

/// How a craft's joints stand: its worst one's share of its rating at the level, and what its hull bears.
type Joints = (Option<f64>, Option<breakup::Squeeze>);

/// Whether the station it docks at can hold it up as well: told, never refused.
// plumbing: sets a craft's weight against what the station says it holds
fn told_station(d: &mut dive::Dive, station: Option<&State>, comes_kg: f64) {
    let Some(State::Aloft { envelope, .. }) = station else {
        return;
    };
    let t = |kg: f64| format!("{:.0} t", kg / 1000.0);
    let (level, why) = match envelope {
        None => (
            "caution",
            format!(
                "nobody has said whether the station can hold up the {} it weighs",
                t(comes_kg)
            ),
        ),
        Some(e) if e.docks_kg < comes_kg => (
            "danger",
            format!(
                "it comes weighing {}, and the station holds up {}: both would sink",
                t(comes_kg),
                t(e.docks_kg)
            ),
        ),
        Some(e) => (
            "ok",
            format!(
                "it weighs {} there, and the station holds up {}",
                t(comes_kg),
                t(e.docks_kg)
            ),
        ),
    };
    d.hazards.push(sse_nav::descent::Hazard {
        kind: "station".into(),
        level: level.into(),
        source: "station".into(),
        why,
    });
}

/// Held up on its engines, upright, with no line let down.
// plumbing: the craft's own size and load, and a line of nothing.
fn held(bar: f64, aboard_kg: f64, [length_m, width_m]: [f64; 2]) -> sse_nav::hang::Held {
    sse_nav::hang::Held {
        lean_deg: 0.0,
        heading_deg: 0.0,
        state: None,
        propellant_t: Some(aboard_kg / 1000.0),
        hull: sse_nav::hang::HullShape {
            length_m,
            width_m,
            fast_at_m: [0.0; 2],
        },
        line: sse_nav::hang::Line {
            length_m: 0.0,
            radius_m: 0.0,
            density_kg_m3: 0.0,
            strength_j_kg: 0.0,
            end_mass_kg: 0.0,
            end_radius_m: 0.0,
        },
        end_bar: bar,
    }
}

impl Kernel {
    /// How a construct is at a second, or what carries it, and since when; and whether it is carried.
    fn stands_at(
        &mut self,
        a: &str,
        at_s: Option<i64>,
    ) -> Result<Option<(State, i64, bool)>, Response> {
        let at_s = at_s.ok_or_else(|| bad("say when: at_s, or start_s"))?;
        let c: Address = a.parse().map_err(|_| bad(format!("{a} is no address")))?;
        let u = self.universe()?;
        let root = u.root.clone();
        Ok(crate::flights::root_piece(&u.record, &root, &c, at_s)
            .map(|(by, _, p)| (p.state, p.from_s, by != c)))
    }

    // plumbing: gathers the build for the joint sums, and lays their share on the makers' rating.
    fn pressed(&mut self, v: &J, at_s: Option<i64>, pa: f64, g: f64) -> Result<Joints, Response> {
        let (build, year) = match (v["design"].as_str(), v.get("build")) {
            (Some(id), _) => {
                let d = self.design_in(id, at_s)?;
                (crate::ship_states::recipe_of(&d)?, d.year.map(|y| y as f64))
            }
            (None, Some(b)) => (
                Some(crate::ship_states::read_recipe(b)?),
                v["year"].as_f64(),
            ),
            _ => (None, None),
        };
        let parts = sse_physics::read::<ShipParts>();
        let (Some(r), Some(rules)) = (
            build.filter(|r| !r.parts.is_empty()),
            parts.rules.breakup.clone(),
        ) else {
            return Ok((None, None));
        };
        let (stores, t) = crate::ship_sums::totals_of(&parts, &self.observe.reference, &r, year);
        let ship = Jointed {
            bodies: breakup::bodies(&r, &parts.palette, &stores, &t, &Default::default(), None),
            turns: vec![],
            outside_pa: pa,
        };
        let worst = ship.limits(&rules, Some(g)).joints.first().map(|j| j.share);
        Ok((
            worst.map(|s| s * rules.breaking_factor),
            ship.squeeze(&rules, g),
        ))
    }

    /// The orbit a craft in a world's air last went round that world in.
    fn orbit_left(&mut self, a: &str, world: &str, at_s: i64) -> Option<OrbitElements> {
        let c: Address = a.parse().ok()?;
        let u = self.universe().ok()?;
        let end = sse_chronicle::UniverseTime::seconds(i64::MAX);
        let (log, _) = crate::flights::assemble(&u.record, &c, end);
        log.pieces.into_iter().rev().find_map(|p| match p.state {
            State::Orbit { around, elements } if around == world && p.from_s <= at_s => {
                Some(elements)
            }
            _ => None,
        })
    }

    /// The kept levels a flight leaves on arrival, of those the stack keeps: what is in its tanks, and how hard the air
    /// presses on its hull for what its makers say it stands, which a pack's own rule can start on.
    fn leaves(&self, fuel_kg: f64, strain: Option<f64>) -> J {
        let all = [("fuel.propellant", Some(fuel_kg)), ("hull.strain", strain)];
        all.into_iter()
            .filter(|(k, _)| self.observe.record.get(k).is_some())
            .filter_map(|(k, v)| Some((k.to_string(), json!(v?))))
            .collect::<serde_json::Map<_, _>>()
            .into()
    }

    /// Whether a craft can dive to a level in a world's air and climb back.
    // plumbing: gathers the air, the craft and its joints for the dive's own sums.
    pub(crate) fn plan_dive(
        &mut self,
        args::PlanDive {
            world,
            lat,
            bar,
            lon,
            station,
            ship,
            ahead,
            start_s,
            craft,
            aboard_t,
            docked,
            takes_t,
            stays_s,
            parking_radii,
            at_s,
            true_limit,
        }: args::PlanDive,
    ) -> Result<Response, Response> {
        let within = |name: &str, v: f64, lo: f64, hi: f64| {
            if v.is_finite() && v >= lo && v <= hi {
                Ok(v)
            } else {
                Err(bad(format!("{name} must be from {lo} to {hi}, got {v}")))
            }
        };
        if true_limit == Some(true) && !self.caller.is_gm() {
            return Err(err(
                "not_permitted",
                "where a hull really gives way is the GM's to know",
            ));
        }
        let start_s = start_s.or(at_s);
        // Where the station floats, and where the craft is.
        let to = match &station {
            None => None,
            Some(a) => match self.stands_at(a, start_s)? {
                Some((s @ State::Aloft { .. }, ..)) => Some(s),
                _ => {
                    return Err(err(
                        "not_aloft",
                        "that does not float in a world's air then",
                    ))
                }
            },
        };
        let mut left = None;
        let mut there = None;
        let mut hangs = false;
        let mut stood_s = 0.0;
        if let Some(a) = ship.as_ref().filter(|_| ahead != Some(true)) {
            match self.stands_at(a, start_s)? {
                Some((s @ State::Aloft { .. }, since_s, carried)) => {
                    hangs = carried;
                    // On its engines it has burned to stay there since it came.
                    if !carried {
                        stood_s = start_s.map_or(0.0, |t| (t - since_s).max(0) as f64);
                    }
                    there = Some(s);
                    left = start_s.and_then(|t| self.orbit_left(a, &world, t));
                }
                Some((State::Orbit { around, elements }, ..)) if around == world => {
                    left = Some(elements)
                }
                _ => {}
            }
        }
        let (lat, bar, lon) = match there.as_ref().or(to.as_ref()) {
            Some(State::Aloft {
                lat_deg,
                p_bar,
                lon_deg,
                drift_deg_day,
                epoch_s,
                ..
            }) => (
                Some(*lat_deg),
                Some(*p_bar),
                Some((*lon_deg, *drift_deg_day, *epoch_s)),
            ),
            _ => (lat, bar, lon.map(|l| (l, 0.0, 0))),
        };
        let bar = bar.ok_or_else(|| bad("say how deep: bar, or a station that floats there"))?;
        let docked = docked.unwrap_or(station.is_some() || hangs);
        let lat = within("lat", lat.unwrap_or(0.0), -90.0, 90.0)?;
        let takes_kg = within("takes_t", takes_t.unwrap_or(0.0), 0.0, 1e12)? * 1000.0;
        let stays_s = within("stays_s", stays_s.unwrap_or(0.0), 0.0, 1e10)?;
        let nav = sse_nav::settings();
        let parking = within(
            "parking_radii",
            parking_radii.unwrap_or(nav.parking_radii),
            1.0,
            1e4,
        )?;

        let parking = match (parking_radii, &left) {
            (None, Some(_)) => None,
            _ => Some(parking),
        };
        let mut c = if world.contains('/') {
            self.open_ground(&world, lat)?.1
        } else {
            crate::weather::fixture(&world)?
        };
        let own = crate::atmos::mean_molar_mass(&c.gases);
        if own > 0.0 {
            c.mean_molar_kg = own;
        }
        let rules = crate::weather::rule_block();
        let sky = sse_weather::aloft::Sky::of(&rules, &c).ok_or_else(|| {
            err(
                "no_air",
                format!("{} has no air deep enough to dive in", c.label),
            )
        })?;
        let level = sky.level(1.0, lat);
        let bar = within("bar", bar, level.least_bar, level.most_bar)?;
        let level = sky.level(bar, lat);
        let column = Column::up(&c, &sky, bar, level.z_m);
        let air = |z: f64| column.at(z);
        let here = air(level.z_m);
        let g = c.gravity_m_s2;

        // The craft, from its own parts, or on the figures it was given.
        let flies = self.flies(&craft, at_s)?;
        let parts = flies.parts.map(|(k, r)| (dive::whole(&k), r));
        let felt = Air {
            felt: true,
            pressure_pa: here.pressure_pa,
            density_kg_m3: here.density_kg_m3,
        };
        let given = flies.given;
        let lander = |kg: f64| match (&parts, &given) {
            (Some((k, r)), _) => landing::lander(&k.figures, r, &nav.entry, &k.ship, kg, felt, g),
            (None, Some(l)) => {
                let mut l = l.clone();
                if let Some(e) = l.engine.as_mut() {
                    l.mass_kg += kg - e.propellant_kg;
                    e.propellant_kg = kg;
                }
                l
            }
            _ => unreachable!("a craft flies on its parts or on given figures"),
        };
        let full_kg = match (&parts, &given) {
            (Some((k, _)), _) => k.figures.propellant_kg,
            (_, Some(l)) => l.engine.as_ref().map_or(0.0, |e| e.propellant_kg),
            _ => 0.0,
        };
        let bare = lander(full_kg);
        // As wide as what it shows the air.
        let width_m = 2.0 * m::sqrt(bare.area_m2 / std::f64::consts::PI);
        let length_m = parts.as_ref().map_or(width_m, |(k, _)| k.figures.length_m);
        let size_m = [length_m, width_m];
        let name = bare.name;
        let rocket = |kg: f64| match &parts {
            Some((k, _)) => dive::climbs(k, kg),
            None => dive::climbs_as(&lander(kg)),
        };
        let aboard_kg = match aboard_t {
            // Asked for more than it holds, or that by a rounding: full.
            Some(t) => (within("aboard_t", t, 0.0, 1e12)? * 1000.0).min(full_kg),
            None => full_kg,
        };
        let (strain, squeeze) = self.pressed(&craft, at_s, here.pressure_pa, g)?;
        // What the station has that it burns.
        let sheet = self.observe.reference.clone();
        let mut takes_kg = takes_kg;
        let mut pump = None;
        if let (Some(a), Some(s), Some(t)) = (&ship, &station, start_s) {
            if let Ok(a) = a.parse::<Address>() {
                match self.pump(&a, s, &world, t) {
                    Ok(p) => {
                        let f = p.fill(&sheet, full_kg);
                        takes_kg = takes_kg.min(f.most_kg);
                        pump = Some((p, f));
                    }
                    // A craft whose burning nobody has told: it takes what is asked.
                    Err(r)
                        if matches!(
                            crate::life::code_of(&r).as_str(),
                            "no_ship" | "unknown_design"
                        ) => {}
                    Err(r) => return Err(r),
                }
            }
        }
        let turns = if c.star_locked || c.rotation_hours == 0.0 {
            0.0
        } else {
            spin_along(c.radius_m, c.rotation_hours * 3600.0, lat, 90.0)
        };
        let gas = sse_nav::entry::gas_key(&c.gases);
        let radius_m = c.radius_m;
        let w = Deep {
            name: c.label.clone(),
            gm: g * radius_m * radius_m,
            radius_m,
            // It comes in and leaves the way the air goes, whichever that is.
            spin_m_s: (turns + level.wind_m_s).abs(),
            sutton_graves_k: crate::descent::heating_k(&nav.descent, &gas),
            level_k: level.t_k,
            air: &air,
            level_m: level.z_m,
            parking_m: match (parking, &left) {
                (None, Some(e)) => e.a_m.max(radius_m),
                (p, _) => p.unwrap_or(nav.parking_radii) * radius_m,
            },
        };
        let mut d = dive::dive(
            &nav.descent,
            &nav.ascent,
            &w,
            &Diver {
                name,
                arrives_kg: aboard_kg,
                full_kg,
                lander: &lander,
                rocket: &rocket,
                squeeze,
                strain,
            },
            Stop {
                docked,
                takes_kg,
                stays_s: stood_s + stays_s,
                there: there.is_some(),
            },
        );
        // What the station can hold up, against what comes to hang on it: what it gives was its own weight already.
        let comes_kg = lander(d.at_level_kg).mass_kg;
        told_station(&mut d, to.as_ref(), comes_kg);
        if true_limit != Some(true) {
            d.pressed.breaks_pa = None;
        }
        let mut told = serde_json::to_value(&d).expect("plain");
        told["level"] = serde_json::to_value(level).expect("plain");
        told["full_kg"] = json!(full_kg);
        let fill_s = m::ceil(sse_nav::settings().voyage.refuel_days * sse_core::sheet::DAY) as i64;
        let mut filled = None;
        if let Some((p, f)) = &pump {
            let took = (d.took_kg > 0.0).then(|| p.fill(&sheet, d.took_kg));
            told["refuel"] = json!({"answer": f.answer, "words": f.words, "most_kg": f.most_kg});
            if let (Some(t), Some(a)) = (&took, &ship) {
                let set = |kind: &str, value: f64| crate::flights::RefuelSet {
                    address: a.clone(),
                    kind: kind.into(),
                    value: Some(value),
                    add: None,
                };
                let mut sets = vec![set("fuel.propellant", d.leaves_with_kg)];
                sets.extend(p.uses(self, &t.takes, &world)?.into_iter().map(
                    |(address, kind, kg)| crate::flights::RefuelSet {
                        address,
                        kind,
                        value: None,
                        add: Some(kg),
                    },
                ));
                // Only what the stack keeps a count of.
                sets.retain(|x| self.observe.record.get(&x.kind).is_some());
                filled = Some(crate::flights::Refuel {
                    after_s: fill_s,
                    fuel_kg: d.took_kg,
                    words: format!("fuel {}", f.words),
                    sets,
                });
            }
        }
        // The flights themselves, ready for `commit_flight` once the caller adds the tanks.
        if let Some(from_s) = start_s {
            let east = turns + level.wind_m_s >= 0.0;
            let secs = |s: f64| m::ceil(s) as i64;
            let (lon0, drift, epoch_s) = lon.unwrap_or((0.0, 0.0, from_s));
            let over = |t: i64| drifted_lon(lon0, drift, epoch_s, t);
            let hop = |way: &Way, from: f64, to: f64, then: State| State::Hop {
                body: world.clone(),
                lat_deg: lat,
                lon_deg: from,
                to_lat_deg: lat,
                to_lon_deg: to,
                path: way.path.clone(),
                place: None,
                to_place: None,
                then: Some(Box::new(then)),
            };
            let mut at_level_s = from_s;
            if let (Some(way), true) = (&d.down, d.gets_down) {
                at_level_s = from_s + secs(way.s).max(1);
                let end = over(at_level_s);
                let begin = lon_before(end, lat, way.downrange_km, radius_m, east);
                let then = match &station {
                    Some(a) => State::Docked { to: a.clone() },
                    None => State::Aloft {
                        body: world.clone(),
                        lat_deg: lat,
                        lon_deg: end,
                        epoch_s: at_level_s,
                        p_bar: bar,
                        z_m: level.z_m,
                        drift_deg_day: level.drift_deg_day,
                        implausible: None,
                        held: Some(Box::new(held(bar, d.at_level_kg, size_m))),
                        envelope: None,
                    },
                };
                told["leg_down"] = json!({
                    "from_s": at_level_s - secs(way.air_s).max(1),
                    "to_s": at_level_s,
                    "mark": "planned",
                    "state": hop(way, begin, end, then),
                });
                told["leg_down"]["tanks"] = self.leaves(d.at_level_kg, d.pressed.strain);
                if let Some(r) = &filled {
                    told["leg_down"]["refuel"] = serde_json::to_value(r).expect("plain");
                }
            }
            if let (Some(way), true) = (&d.up, d.can) {
                let mut leaves_s = at_level_s + secs(stays_s);
                if filled.is_some() {
                    leaves_s = leaves_s.max(at_level_s + fill_s);
                }
                let end_s = leaves_s + secs(way.air_s).max(1);
                let begin = over(leaves_s);
                let end = lon_before(begin, lat, way.downrange_km, radius_m, !east);
                // Back to the orbit it left, unless it only gets to a low one.
                let back = left.filter(|_| d.low_orbit_m.is_none());
                let orbit = back.unwrap_or(OrbitElements {
                    a_m: d.low_orbit_m.unwrap_or(w.parking_m),
                    e: 0.0,
                    i_deg: lat.abs(),
                    node_deg: 0.0,
                    peri_deg: None,
                    m0_deg: None,
                    varpi_deg: None,
                    mean_longitude_deg: Some(end),
                    epoch_s: end_s,
                });
                told["leg_up"] = json!({
                    "from_s": leaves_s,
                    "to_s": end_s,
                    "mark": "planned",
                    "state": hop(way, begin, end, State::Orbit { around: world.clone(), elements: orbit }),
                });
                // Nothing presses on it once it is out of the air.
                let eased = d.pressed.strain.map(|_| 0.0);
                told["leg_up"]["tanks"] = self.leaves(d.back_with_kg, eased);
            }
        }
        Ok(Response::DivePlanned { dive: told })
    }
}
