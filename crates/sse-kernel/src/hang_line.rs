//! `hang_line` (HL1): a ship held low over a world on her engines with a line
//! let down into its air. The sums are sse-nav's (`hang`), each figure its
//! block's; this file gathers what they read: the world's own air from the
//! line's end up, the living layers its starlight falls on, and the design as
//! it stands with what it has aboard.

use crate::protocol::{args, Response};
use crate::{err, Kernel};
use serde_json::{json, Value as J};
use sse_core::math as m;
use sse_nav::hang::{self, Hull, Rough};

/// Air that cools going up at this share of the dry lapse or more is taken to be overturning.
const OVERTURNS: f64 = 0.9;
/// Spacing and reach of the column of air read above the line's end, m.
const COLUMN_STEP_M: f64 = 50.0;
const COLUMN_STEPS: usize = 1200;
/// Longest run told at once, s, and the longest line.
const LONGEST_RUN_S: f64 = 120.0;
const LONGEST_LINE_M: f64 = 100_000.0;
/// Longest tow told at once, s, and how many moments of it.
const LONGEST_TOW_S: f64 = 3600.0;
const TOLD: f64 = 1200.0;

fn block(id: &str, inputs: &[f64]) -> f64 {
    sse_physics::run(id, inputs).map_or(f64::NAN, |v| v[0])
}

fn within(name: &str, v: f64, lo: f64, hi: f64) -> Result<f64, Response> {
    if v.is_finite() && v >= lo && v <= hi {
        Ok(v)
    } else {
        Err(err(
            "bad_value",
            format!("{name} must be from {lo} to {hi}, got {v}"),
        ))
    }
}

/// A design as it stands now: its record, its mass with what it has aboard, and the most its engines push.
struct Stands {
    rec: J,
    mass_kg: f64,
    most_n: f64,
}

impl Kernel {
    // plumbing: asks the ship's own sums, and adds up what she weighs.
    fn stands(
        &mut self,
        design: String,
        state: Option<String>,
        aboard: Option<sse_nav::design::Aboard>,
        at_s: Option<i64>,
    ) -> Result<Stands, Response> {
        let loaded = aboard.as_ref().is_some_and(|a| a.propellant_t.is_some());
        let sums = match self.ship_sums(args::ShipSums {
            design: Some(design),
            state,
            aboard,
            at_s,
            ship: None,
            build: None,
            year: None,
            shell_m2: None,
            waste_per_jet: None,
            legs: None,
            refuel: None,
            reserve: None,
            engine_n: None,
            states: None,
        })? {
            Response::ShipSumsAre { sums } => sums,
            _ => return Err(err("bad_value", "that design has no sums")),
        };
        let rec = &sums["record"];
        let of = |v: &J| v.as_f64().unwrap_or(f64::NAN);
        // Her stated load, or as full as she was built.
        let mass_t = if loaded {
            // A build's dry mass has its cargo in it; a stated ship's has not.
            let cargo = if sums["totals"].is_null() {
                rec["cargo_t"].as_f64()
            } else {
                None
            };
            of(&rec["dry_t"]) + cargo.unwrap_or(0.0) + rec["propellant_t"].as_f64().unwrap_or(0.0)
        } else {
            of(&rec["wet_t"])
        };
        let mass_kg = mass_t * 1000.0;
        let most_n = of(&sums["totals"]["thrust_n"]);
        Ok(Stands {
            rec: rec.clone(),
            mass_kg,
            most_n,
        })
    }

    /// `tow_line`: one craft towing another, or a lump, on a line in empty space.
    // plumbing: gathers two designs and a line for the sums in sse-nav's `tow`.
    pub(crate) fn tow_line(
        &mut self,
        args::TowLine {
            design,
            state,
            aboard,
            at_s,
            load,
            line,
            throttle,
            burn_s,
            slack_m,
            aside_m,
            brakes_n,
            meet_m,
            run_s,
        }: args::TowLine,
    ) -> Result<Response, Response> {
        let run_s = within("run_s", run_s, 1.0, LONGEST_TOW_S)?;
        let burn_s = within("burn_s", burn_s, 0.0, run_s)?;
        let throttle = within("throttle", throttle.unwrap_or(1.0), 0.0, 1.0)?;
        within("line.length_m", line.length_m, 10.0, LONGEST_LINE_M)?;
        within("line.radius_m", line.radius_m, 1e-4, 10.0)?;
        within("line.density_kg_m3", line.density_kg_m3, 1.0, 1e5)?;
        within("line.strength_j_kg", line.strength_j_kg, 1.0, 1e12)?;
        let meet_m = within("meet_m", meet_m.unwrap_or(0.0), 0.0, line.length_m)?;
        let slack_m = within(
            "slack_m",
            slack_m.unwrap_or(0.0),
            0.0,
            line.length_m - meet_m,
        )?;
        let aside_m = within(
            "aside_m",
            aside_m.unwrap_or(0.0),
            -line.length_m,
            line.length_m,
        )?;
        let brakes_n = within("brakes_n", brakes_n.unwrap_or(0.0), 0.0, 1e12)?;
        let ship = self.stands(design, state, aboard, at_s)?;
        let (load_kg, load_rec) = match (load.mass_t, load.design) {
            (Some(t), None) => (within("load.mass_t", t, 0.001, 1e12)? * 1000.0, J::Null),
            (None, Some(d)) => {
                let l = self.stands(d, load.state, load.aboard, at_s)?;
                (l.mass_kg, l.rec)
            }
            _ => {
                return Err(err(
                    "bad_value",
                    "load says what is towed: a design, or a mass_t, and not both",
                ))
            }
        };
        let thrust_n = ship.most_n * throttle;
        if !(thrust_n.is_finite() && ship.mass_kg > 0.0 && load_kg > 0.0) {
            return Err(err(
                "bad_value",
                "one of the two has no mass, or she has no engine",
            ));
        }
        let line = hang::Line {
            end_mass_kg: load_kg,
            ..line
        };
        let hs = &sse_nav::settings().descent.hang;
        let f = sse_nav::tow::Tow {
            thrust_n,
            burn_s,
            slack_m,
            brakes_n,
            aside_m,
            meet_m,
        };
        let every_s = (run_s / TOLD).max(0.05);
        let run = sse_nav::tow::towed(hs, ship.mass_kg, &line, &f, run_s, every_s);
        let craft = |rec: &J, kg: f64, felt: f64| json!({"mass_t": kg / 1000.0, "felt_most_g": felt, "g_limit": rec["g_limit"]});
        let most = |of: fn(&sse_nav::tow::TowMoment) -> f64| {
            run.moments.iter().map(of).fold(0.0, f64::max)
        };
        // A snatch falls between two moments told: what it did to each is its pull over what each weighs.
        let snatch = |kg: f64| run.pull_most_n / kg / sse_nav::G0;
        Ok(Response::LineTows {
            tow: json!({
                "ship": craft(&ship.rec, ship.mass_kg, most(|q| q.felt_g).max(snatch(ship.mass_kg))),
                "load": craft(&load_rec, load_kg, most(|q| q.load_felt_g).max(snatch(load_kg))),
                "thrust_n": thrust_n,
                "every_s": every_s,
                "run": run,
            }),
        })
    }
    // plumbing: gathers a world, its air and a design for the blocks that do the sums.
    pub(crate) fn hang_line(
        &mut self,
        args::HangLine {
            world,
            lat,
            sun_height_deg,
            end_bar,
            design,
            state,
            aboard,
            at_s,
            hull,
            line,
            lean_deg,
            run_s,
            draw,
        }: args::HangLine,
    ) -> Result<Response, Response> {
        let lat = within("lat", lat.unwrap_or(0.0), -90.0, 90.0)?;
        let sun = within(
            "sun_height_deg",
            sun_height_deg.unwrap_or(90.0 - lat.abs()),
            -90.0,
            90.0,
        )?;
        let lean = within("lean_deg", lean_deg, 0.0, 80.0)?;
        let run_s = within("run_s", run_s.unwrap_or(0.0), 0.0, LONGEST_RUN_S)?;
        within("line.length_m", line.length_m, 1.0, LONGEST_LINE_M)?;
        within("line.radius_m", line.radius_m, 1e-4, 10.0)?;
        within("line.density_kg_m3", line.density_kg_m3, 1.0, 1e5)?;
        within("line.strength_j_kg", line.strength_j_kg, 1.0, 1e12)?;
        within("line.end_mass_kg", line.end_mass_kg, 0.0, 1e7)?;
        within("line.end_radius_m", line.end_radius_m, 0.0, 100.0)?;
        within("hull.length_m", hull.length_m, 0.1, 1e5)?;
        within("hull.width_m", hull.width_m, 0.1, 1e5)?;

        let Stands {
            rec,
            mass_kg,
            most_n,
        } = self.stands(design, state, aboard, at_s)?;
        let of = |v: &J| v.as_f64().unwrap_or(f64::NAN);

        // The world's air, by its own mix where its gases are known.
        let mut c = if world.contains('/') {
            self.open_ground(&world, lat)?.1
        } else {
            crate::weather::fixture(&world)?
        };
        if !c.gases.is_empty() {
            let own = crate::atmos::mean_molar_mass(&c.gases);
            if own > 0.0 {
                c.mean_molar_kg = own;
            }
        }
        let rules = crate::weather::rule_block();
        let sky = sse_weather::aloft::Sky::of(&rules, &c)
            .ok_or_else(|| err("no_air", "there is no air there to let a line down into"))?;
        let layers: Vec<_> = rules
            .blooms
            .0
            .values()
            .filter(|b| {
                c.gases.get(&b.gas).copied().unwrap_or(0.0) > 0.0 && c.pressure_bar >= b.at_bar
            })
            .collect();
        let deepest = layers.iter().map(|b| b.at_bar).max_by(f64::total_cmp);
        let end_bar = match end_bar.or(deepest) {
            Some(p) => within("end_bar", p, 1e-9, c.pressure_bar.max(1e-9))?,
            None => {
                return Err(err(
                    "bad_value",
                    "end_bar says how deep the line's end hangs; this world has no living layer to take it from",
                ))
            }
        };
        let level = sky.level(end_bar, lat);
        let t_k = sky.t_at(end_bar);
        let gas_r = sse_climate::conditions::R_GAS;
        let k_b = sse_physics::constant_or_base("k_B").unwrap_or(f64::NAN);
        let g = c.gravity_m_s2;
        let thins = |t: f64| {
            block(
                "sse.air.scale_height",
                &[t, c.mean_molar_kg * k_b / gas_r, g, k_b],
            )
        };
        let weighs = |p: f64, t: f64| {
            block(
                "sse.air.ideal_gas_density",
                &[p * 1e5, c.mean_molar_kg, t, gas_r],
            )
        };
        // Up from the line's end: how the air thins is the scale height's.
        let mut column = vec![];
        let mut ln_p = m::ln(end_bar);
        for _ in 0..=COLUMN_STEPS {
            let p = m::exp(ln_p);
            let t = sky.t_at(p);
            column.push((ln_p, m::ln(weighs(p, t)), t));
            ln_p -= COLUMN_STEP_M / thins(t);
        }
        let between = |z: f64, pick: &dyn Fn(&(f64, f64, f64)) -> f64| {
            let x = (z / COLUMN_STEP_M).clamp(-1.0, COLUMN_STEPS as f64);
            let i = (x.max(0.0) as usize).min(COLUMN_STEPS - 1);
            let (a, b) = (pick(&column[i]), pick(&column[i + 1]));
            a + (b - a) * (x - i as f64)
        };
        let air = |z: f64| m::exp(between(z, &|r| r.1));

        let set = sse_nav::settings();
        let (hs, ride) = (&set.descent.hang, &set.descent.ride);
        let body = Hull {
            mass_kg,
            length_m: hull.length_m,
            width_m: hull.width_m,
            fast_at_m: hull.fast_at_m,
        };
        let st =
            hang::steady(hs, &body, &line, g, &air, lean).map_err(|e| err("cannot_hold", e))?;
        if !(st.speed_m_s.is_finite() && st.pull_n.is_finite()) {
            return Err(err("cannot_hold", "the sums give no steady way to fly it"));
        }
        let parts_at_n = hang::parts_at(&line);

        // What stirs the air: starlight a living layer keeps warms it, and warm air rises.
        let up = m::sin(sun.to_radians()).max(0.0);
        let light = c.kept_flux_w_m2() * up;
        let mut kept = 0.0;
        let mut living = vec![];
        for b in &layers {
            let depth = b.optical_depth * c.gases[&b.gas] / b.at_share;
            let stops = if up > 0.0 {
                1.0 - m::exp(-depth / up)
            } else {
                0.0
            };
            let dark = 1.0 - (b.colour[0] + b.colour[1] + b.colour[2]) / 3.0;
            let w = light * b.cover * stops * dark;
            kept += w;
            living.push(json!({"name": b.name, "at_bar": b.at_bar,
                "from_bar": b.at_bar * m::exp(-b.width_ln_p),
                "to_bar": b.at_bar * m::exp(b.width_ln_p), "keeps_w_m2": w}));
        }
        let rho = weighs(end_bar, t_k);
        let cp = sse_climate::air_heat::air_cp(&rules.settings.climate, &c, t_k);
        let depth_m = thins(t_k);
        // And heat from inside the world, where the air cools going up as fast as rising air does: it is rising air that
        // carries it there.
        let cools = (t_k - sky.t_at(end_bar * m::exp(-COLUMN_STEP_M / depth_m))) / COLUMN_STEP_M;
        let steep = sse_climate::air_heat::dry_lapse(&rules.settings.climate, &c, t_k);
        let within_w = if cools > OVERTURNS * steep {
            c.internal_flux_w_m2.max(0.0)
        } else {
            0.0
        };
        let stirs = kept + within_w;
        let rising = if stirs > 0.0 {
            block(
                "sse.climate.rising_air_wind",
                &[
                    g,
                    t_k,
                    rho,
                    cp,
                    0.0,
                    stirs,
                    rho * depth_m,
                    depth_m,
                    0.0,
                    c.mean_molar_kg,
                    c.mean_molar_kg,
                    0.0,
                    depth_m,
                    1.0,
                ],
            )
        } else {
            0.0
        };
        let gust = rising * hs.stir;

        let there_k = between(st.above_m, &|r| r.2);
        let there_bar = m::exp(between(st.above_m, &|r| r.0));
        let sound = block("sse.launch.sound_speed", &[there_k, c.mean_molar_kg, cp]);
        let run = (run_s > 0.0).then(|| {
            let key = {
                let at: Option<sse_core::address::Address> = world.parse().ok();
                let stream = sse_core::draw::Stream::new("flight.hanging-line.v1").ok();
                match (&self.universe, at, stream) {
                    (Some(u), Some(a), Some(s)) => {
                        sse_core::draw::draw(&u.seed, &a, &s, u64::from(draw.unwrap_or(0)))
                    }
                    _ => u64::from(draw.unwrap_or(0)),
                }
            };
            let rough = Rough {
                gust_m_s: gust,
                key,
            };
            hang::shaken(hs, ride, &body, &line, g, &air, &st, rough, run_s)
        });
        // Steady flight presses her with her thrust, not her weight alone.
        let steady_m_s2 = st.thrust_n / mass_kg;
        let jolt = run.as_ref().map_or(0.0, |r| r.jolt_g * sse_nav::G0);
        let [load, load_jolt] = sse_nav::sums::hull_load([
            steady_m_s2,
            jolt,
            of(&rec["g_limit"]) * sse_nav::G0,
            0.0,
            of(&rec["flux_limit_w_m2"]),
        ]);
        Ok(Response::LineHangs {
            hang: json!({
                "ship": {
                    "mass_t": mass_kg / 1000.0, "speed_m_s": st.speed_m_s,
                    "mach": st.speed_m_s / sound, "lean_deg": st.lean_deg,
                    "thrust_n": st.thrust_n, "thrust_share": st.thrust_n / most_n,
                    "felt_g": steady_m_s2 / sse_nav::G0,
                    "above_end_m": st.above_m, "ahead_m": st.ahead_m,
                    "p_bar": there_bar, "t_k": there_k, "z_m": level.z_m + st.above_m,
                    "density_kg_m3": air(st.above_m), "can": st.thrust_n <= most_n,
                    "hull_load": load, "hull_jolt": load_jolt,
                },
                "line": {
                    "pull_n": st.pull_n, "parts_at_n": parts_at_n,
                    "share": st.pull_n / parts_at_n,
                    "from_down_deg": st.from_down_deg, "end_from_down_deg": st.end_from_down_deg,
                    "swing_s": hang::swing_s(&line, g), "shape_m": st.line_m,
                    // Between the line and her exhaust, which leaves along her lean.
                    "clear_deg": st.from_down_deg - st.lean_deg,
                },
                "end": {
                    "p_bar": end_bar, "t_k": t_k, "z_m": level.z_m, "density_kg_m3": rho,
                    "molar_kg": c.mean_molar_kg, "wind_m_s": level.wind_m_s,
                },
                "air": {
                    "living": living, "keeps_w_m2": kept, "within_w_m2": within_w, "sun_height_deg": sun,
                    "rising_m_s": rising, "gust_m_s": gust, "sound_m_s": sound,
                },
                "run": run,
            }),
        })
    }
}
