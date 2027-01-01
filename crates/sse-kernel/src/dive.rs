//! `plan_dive` (DV1): gathers a world's own air, a craft as its parts have it
//! and how its joints stand, for the dive in sse-nav (`dive`).

use crate::protocol::{args, Response};
use crate::{err, Kernel};
use serde_json::{json, Value as J};
use sse_climate::conditions::{Conditions, R_GAS};
use sse_core::math as m;
use sse_nav::ascent::{spin_along, AirAt};
use sse_nav::breakup::{self, Ship as Jointed};
use sse_nav::build::ShipParts;
use sse_nav::dive::{self, Deep, Diver, Stop};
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

impl Kernel {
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

    /// Whether a craft can dive to a level in a world's air and climb back.
    // plumbing: gathers the air, the craft and its joints for the dive's own sums.
    pub(crate) fn plan_dive(
        &mut self,
        args::PlanDive {
            world,
            lat,
            bar,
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
        let rocket = |kg: f64| match &parts {
            Some((k, _)) => dive::climbs(k, kg),
            None => dive::climbs_as(&lander(kg)),
        };
        let aboard_kg = match aboard_t {
            Some(t) => within("aboard_t", t, 0.0, full_kg / 1000.0)? * 1000.0,
            None => full_kg,
        };
        let (strain, squeeze) = self.pressed(&craft, at_s, here.pressure_pa, g)?;
        let name = lander(full_kg).name;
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
            parking_m: parking * radius_m,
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
                docked: docked.unwrap_or(false),
                takes_kg,
                stays_s,
            },
        );
        if true_limit != Some(true) {
            d.pressed.breaks_pa = None;
        }
        let mut told = serde_json::to_value(&d).expect("plain");
        told["level"] = serde_json::to_value(level).expect("plain");
        told["full_kg"] = json!(full_kg);
        Ok(Response::DivePlanned { dive: told })
    }
}
