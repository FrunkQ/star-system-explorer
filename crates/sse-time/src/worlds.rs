//! What becomes of a world's sea and air as its star ages (GD2).
//!
//! Each world opens an account for its sea and one for its air
//! ([`sse_resolve::Books`]), and everything after is a dated transfer:
//!
//! - **boil**, **rain**: under more light than a wet air can shed the extra
//!   heat turns sea to steam; under less, steam rains back out
//!   (`sse.climate.sea_boil_rate`).
//! - **leak**: the star's harsh light splits the steam and drives its
//!   hydrogen off to space (`sse.atmosphere.energy_limited_loss`), no faster
//!   than hydrogen climbs through the rest of the air
//!   (`sse.atmosphere.diffusion_limited_escape`).
//! - **rust**: the oxygen that hydrogen leaves behind goes into the hot rock.
//! - **escape**: what is left of that light drives off the rest of the air, once
//!   it is hard enough to lift it (`sse.atmosphere.light_driven_loss`).
//! - **strip**: the star's wind drags air off as it blows past
//!   (`sse.atmosphere.wind_stripped`).
//!
//! How hard the light is comes from the star as it stands: its age, its
//! swelling and its own heat (`sse.activity.xuv_share`).
//!
//! It runs over a finished [`AgeingRun`]: the star and the orbits are read,
//! never changed. The steps the sea's fall falls between are added to the
//! run, since the sea goes in a few million years and the run's own steps are
//! hundreds of millions apart. No world is asked what class it is: one with
//! nothing to lose posts nothing.

use crate::epoch::{Ageing, AgeingRun, Snapshot};
use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_core::quantity::consts::{AU, G};
use sse_core::Address;
use sse_physics::warmth;
use sse_resolve::{Account, Amounts, Books, Counter, Transfer};
use std::collections::BTreeMap;

const YEAR: f64 = sse_core::time::YEAR_S as f64;

/// Seconds since the star's birth as the million years its life line is read in.
fn myr(t: f64) -> f64 {
    t / YEAR / 1.0e6
}

/// Water, from the data sheet in force.
struct Water {
    sheet: std::sync::Arc<sse_reference::Reference>,
    kg_mol: f64,
    h2_kg_mol: f64,
    /// Hydrogen's share of it by mass.
    hydrogen: f64,
    /// The heat that turns a kilogram of it to steam, J.
    latent: f64,
}

impl Water {
    fn read() -> Option<Water> {
        let sheet = sse_physics::sheet_with("substances");
        let kg_mol = sheet.molar_mass_kg_mol("h2o")?;
        let h2_kg_mol = sheet.molar_mass_kg_mol("h2")?;
        let row = sse_physics::row("substances", "h2o")?;
        Some(Water {
            latent: sse_physics::row_number(&row, &["phases", "latent_vaporisation"])?,
            hydrogen: h2_kg_mol / kg_mol,
            h2_kg_mol,
            kg_mol,
            sheet,
        })
    }
}

/// The entries a world's accounts are kept under.
pub const SEA: &str = "sea";
pub const AIR: &str = "air";
pub const ROCK: &str = "rock";
/// The far end of what a world loses: its star system's loose gas.
pub const GAS: &str = "gas";

/// How the accounts are kept (`provides.other.time.worlds`); a stack without
/// them keeps none.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct WorldSettings {
    /// What one whole unit of the books stands for, kg.
    pub unit_kg: f64,
    /// The most of any store that may change hands in one step of the sum.
    pub step_share: f64,
    /// Shares of the sea left that get a step of their own.
    pub sea_left: Vec<f64>,
    /// Shares of the water left overhead, once the sea is dry, that do.
    pub steam_left: Vec<f64>,
    /// The sea's temperatures on its boiling line that do, K: plants wilt and
    /// burn long before the sea has fallen enough to see.
    pub warm_sea_k: Vec<f64>,
    /// The mean mass of a mole of the air under the steam, kg.
    pub air_kg_mol: f64,
    /// The longest wavelength that drives air off, m: the end of the band the
    /// stars' hard light is measured over.
    pub hard_light_m: f64,
}

/// A world with something to lose, as it stands at the run's start.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct WorldSpec {
    pub address: String,
    pub name: String,
    /// The planet whose orbit takes it round the star: itself, or the one it
    /// is a moon of.
    pub orbiter: String,
    /// How hard its ground pulls: with the size, all its accounts ask of it.
    pub gravity_m_s2: f64,
    pub radius_m: f64,
    pub water_kg: f64,
    pub air_kg: f64,
}

impl WorldSpec {
    fn area_m2(&self) -> f64 {
        4.0 * m::PI * self.radius_m * self.radius_m
    }
    fn mass(&self) -> f64 {
        self.gravity_m_s2 * self.radius_m * self.radius_m / G
    }
    /// The starlight, over Earth's today, past which its sea boils.
    pub fn runaway_flux(&self) -> Result<f64, String> {
        let m_earth = sse_physics::constant_or_shipped("M_earth").ok_or("no sheet row M_earth")?;
        Ok(run("sse.early.runaway_limit", &[self.mass() / m_earth])?[0])
    }
}

/// What a world holds at one step of a run.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS), ts(export, rename = "FateWorld"))]
pub struct WorldNow {
    pub address: String,
    /// The share of its sea still there, 0 to 1; 1 for a world that had none.
    pub sea_left: f64,
    /// The share of its air still there, steam not counted; 1 likewise.
    pub air_left: f64,
    /// The weight of the steam overhead, Pa.
    pub steam_pa: f64,
}

#[derive(Clone, Copy, PartialEq, Debug)]
struct Held {
    /// Water in the sea, kg.
    sea: f64,
    /// Water in the air, kg.
    steam: f64,
    /// The rest of the air, kg.
    air: f64,
}

/// What moved in one step of the sum, kg.
#[derive(Clone, Copy, Default, Debug)]
struct Moved {
    /// Sea to steam; below zero, rain.
    boiled: f64,
    /// Water split, its hydrogen gone.
    leaked: f64,
    steam_stripped: f64,
    air_stripped: f64,
    /// Dry air the star's light drove off.
    air_shed: f64,
}

fn run(id: &str, inputs: &[f64]) -> Result<Vec<f64>, String> {
    sse_physics::run(id, inputs).map_err(|e| format!("{id}: {e}"))
}

struct Sum<'a> {
    ageing: &'a Ageing<'a>,
    world: &'a WorldSpec,
    set: &'a WorldSettings,
    water: &'a Water,
    /// Starlight on Earth today, W/m2: what the boiling is measured against.
    earth_light: f64,
    m_sun: f64,
    /// The starlight, over Earth's, its sea boils above, and the speed that
    /// leaves the world.
    runaway: f64,
    escape_m_s: f64,
    /// The orbit at each step of the run: seconds since the star's birth, au.
    orbit: Vec<(f64, f64)>,
}

impl Sum<'_> {
    fn a_m(&self, t: f64) -> f64 {
        let o = &self.orbit;
        let i = o.partition_point(|x| x.0 <= t).clamp(1, o.len() - 1);
        let (p, q) = (o[i - 1], o[i]);
        let u = if q.0 > p.0 {
            ((t - p.0) / (q.0 - p.0)).clamp(0.0, 1.0)
        } else {
            1.0
        };
        (p.1 + (q.1 - p.1) * u) * AU
    }

    /// What moves in a second, kg: water boiled (or rained), water leaked,
    /// dry air shed.
    fn rates(&self, t: f64, h: &Held) -> Result<(f64, f64, f64), String> {
        let w = self.world;
        let a = self.a_m(t);
        let aged = self.ageing.star.state_at(myr(t));
        let star = &aged.star;
        let light = warmth::starlight_w_m2(&[(star.luminosity * warmth::l_sun_w(), a)]);
        // The hard light, for as much of the sky as is there to take it.
        let r_star = star.radius * sse_core::quantity::consts::R_SUN;
        let g_star = G * aged.mass * self.m_sun / (r_star * r_star);
        let xuv = if star.teff > 0.0 && g_star > 0.0 {
            let own = run("sse.light.share_below", &[self.set.hard_light_m, star.teff])?[0];
            let share = run(
                "sse.activity.xuv_share",
                &[t.max(1.0e6 * YEAR), g_star, own],
            )?[0];
            share * light
        } else {
            0.0
        };
        let shed = |xuv: f64| -> Result<f64, String> {
            if h.air <= 0.0 {
                return Ok(0.0);
            }
            let each = run("sse.atmosphere.light_driven_loss", &[xuv, self.escape_m_s])?[0];
            Ok(each * w.area_m2())
        };
        if h.sea + h.steam <= 0.0 {
            return Ok((0.0, 0.0, shed(xuv)?));
        }
        let over_earth = light / self.earth_light;
        let boil = run(
            "sse.climate.sea_boil_rate",
            &[over_earth, self.water.latent, self.runaway],
        )?[0]
            * w.area_m2();
        let boil = if boil > 0.0 && h.sea <= 0.0 || boil < 0.0 && h.steam <= 0.0 {
            0.0
        } else {
            boil
        };
        // A cold trap holds the little steam over a cool sea down: only a sky
        // full of steam carries water high enough to be split.
        if h.steam <= 0.0 {
            return Ok((boil, 0.0, shed(xuv)?));
        }
        let driven = run(
            "sse.atmosphere.energy_limited_loss",
            &[xuv, w.radius_m, w.mass()],
        )?[0];
        let steam_mol = h.steam / self.water.kg_mol;
        let mixing = steam_mol / (steam_mol + h.air / self.set.air_kg_mol);
        let climbs = run(
            "sse.atmosphere.diffusion_limited_escape",
            &[mixing, w.area_m2()],
        )?[0]
            * self.water.h2_kg_mol;
        // Hydrogen is lifted first; the light it has no use for is left to
        // lift the rest.
        let gone = driven.min(climbs);
        let spare = if driven > 0.0 {
            1.0 - gone / driven
        } else {
            0.0
        };
        Ok((boil, gone / self.water.hydrogen, shed(xuv * spare)?))
    }

    /// What moves between two ages, from the rates at `at`.
    fn moved(&self, ta: f64, tb: f64, at: f64, h: &Held) -> Result<Moved, String> {
        let dt = tb - ta;
        let (boil, leak, lit) = self.rates(at, h)?;
        let boiled = (boil * dt).clamp(-h.steam, h.sea);
        let steam = h.steam + boiled;
        let leaked = (leak * dt).min(steam);
        // The wind's own mass, not a rate: a star that sheds its envelope at
        // once sheds it in one step however short.
        let star = &self.ageing.star;
        let shed = (star.mass_at(myr(ta)) - star.mass_at(myr(tb))).max(0.0) * self.m_sun;
        let air_shed = (lit * dt).min(h.air);
        let (over, air) = (steam - leaked, h.air - air_shed);
        let total = over + air;
        let mut out = Moved {
            boiled,
            leaked,
            air_shed,
            ..Moved::default()
        };
        if shed > 0.0 && total > 0.0 {
            let off = run(
                "sse.atmosphere.wind_stripped",
                &[shed, self.world.radius_m, self.a_m(at)],
            )?[0]
                .min(total);
            out.steam_stripped = off * (over / total);
            out.air_stripped = off * (air / total);
        }
        Ok(out)
    }

    /// Whether a step is short enough for its rates to stand for all of it.
    fn fine(&self, mv: &Moved) -> bool {
        let most = self.set.step_share * self.world.water_kg;
        mv.boiled.abs() <= most
            && mv.leaked + mv.steam_stripped <= most
            && mv.air_shed + mv.air_stripped <= self.set.step_share * self.world.air_kg
    }
}

/// Where a mark is passed: the time, found between the two ends of a step.
fn passed(marks: &[f64], left: f64, was: f64, now: f64, ta: f64, tb: f64) -> Vec<f64> {
    // The last mark is the store run out: the step it empties in is the date.
    marks
        .iter()
        .filter(|x| was > left * **x && now <= left * **x)
        .map(|x| ta + (tb - ta) * ((was - left * x) / (was - now)).clamp(0.0, 1.0))
        .collect()
}

/// One world's own course: what it held, and when, along its sum.
struct Course {
    /// Seconds since the star's birth, and stores, at every step of the sum.
    points: Vec<(f64, Held, Moved)>,
    /// Times that want a step of their own.
    marks: Vec<f64>,
    /// When the sea ran dry, the steam had gone, the air had gone.
    dry: Option<f64>,
    clear: Option<f64>,
    airless: Option<f64>,
    /// The share of the air lost that light drove off, the wind the rest.
    by_light: f64,
}

impl Course {
    fn at(&self, t: f64) -> Held {
        let p = &self.points;
        let i = p.partition_point(|x| x.0 <= t).clamp(1, p.len()) - 1;
        let (ta, a, _) = p[i];
        let Some((tb, b, _)) = p.get(i + 1).copied() else {
            return a;
        };
        let u = ((t - ta) / (tb - ta)).clamp(0.0, 1.0);
        let mix = |x: f64, y: f64| x + (y - x) * u;
        Held {
            sea: mix(a.sea, b.sea),
            steam: mix(a.steam, b.steam),
            air: mix(a.air, b.air),
        }
    }
}

/// The next whole year from a time: the finest a run's steps are dated.
fn whole_years(t: f64) -> f64 {
    m::ceil(t / YEAR) * YEAR
}

fn course(sum: &Sum, t0: f64, t1: f64, steps: &[f64]) -> Result<Course, String> {
    let w = sum.world;
    let mut h = Held {
        sea: w.water_kg,
        steam: 0.0,
        air: w.air_kg,
    };
    let mut c = Course {
        points: vec![(t0, h, Moved::default())],
        marks: vec![],
        dry: None,
        clear: None,
        airless: None,
        by_light: 0.0,
    };
    let per_pa = w.area_m2() / w.gravity_m_s2;
    // The steam that lets the sea get as hot as each marked warmth: where its
    // boiling line passes it.
    let boils = |p: f64| sum.water.sheet.boiling_k("h2o", p).map_or(0.0, |l| l.0);
    let vapour: Vec<f64> = sum
        .set
        .warm_sea_k
        .iter()
        .map(|k| {
            let (mut lo, mut hi) = (0.0_f64, 1.0e7_f64);
            for _ in 0..60 {
                let mid = 0.5 * (lo + hi);
                if boils(mid) < *k {
                    lo = mid;
                } else {
                    hi = mid;
                }
            }
            hi * per_pa
        })
        .collect();
    // Shorter than anything here takes, and the end of halving.
    let least = YEAR;
    for s in steps.windows(2) {
        let (mut t, end) = (s[0].max(t0), s[1].min(t1));
        let mut dt = end - t;
        while t < end && h.sea + h.steam + h.air > 0.0 {
            dt = dt.min(end - t);
            let (mut mv, mut tb);
            loop {
                tb = whole_years(t + dt).min(end);
                mv = sum.moved(t, tb, 0.5 * (t + tb), &h)?;
                if dt <= least || sum.fine(&mv) && sum.fine(&sum.moved(t, tb, tb, &h)?) {
                    break;
                }
                dt *= 0.5;
            }
            let next = Held {
                sea: h.sea - mv.boiled,
                steam: h.steam + mv.boiled - mv.leaked - mv.steam_stripped,
                air: h.air - mv.air_shed - mv.air_stripped,
            };
            // What is under half a unit of the books is nothing.
            let some = |x: f64| if x < 0.5 * sum.set.unit_kg { 0.0 } else { x };
            let next = Held {
                sea: some(next.sea),
                steam: some(next.steam),
                air: some(next.air),
            };
            let left = &sum.set.sea_left;
            c.marks
                .extend(passed(left, w.water_kg, h.sea, next.sea, t, tb));
            if h.sea <= 0.0 {
                let left = &sum.set.steam_left;
                c.marks
                    .extend(passed(left, w.water_kg, h.steam, next.steam, t, tb));
            }
            for v in vapour.iter().filter(|v| h.steam < **v && next.steam >= **v) {
                c.marks
                    .push(t + (tb - t) * (v - h.steam) / (next.steam - h.steam));
            }
            if h.sea > 0.0 && next.sea <= 0.0 {
                c.dry = Some(tb);
            }
            if h.sea <= 0.0 && h.steam > 0.0 && next.steam <= 0.0 {
                c.clear = Some(tb);
            }
            if h.air > 0.0 && next.air <= 0.0 {
                c.airless = Some(tb);
            }
            h = next;
            t = tb;
            c.points.push((t, h, mv));
            dt *= 2.0;
        }
    }
    let sum = |f: fn(&Moved) -> f64| c.points.iter().map(|p| f(&p.2)).sum::<f64>();
    let (lit, blown) = (sum(|m| m.air_shed), sum(|m| m.air_stripped));
    if lit > 0.0 {
        c.by_light = lit / (lit + blown);
    }
    Ok(c)
}

/// Seconds from the star's birth to a step of its run.
fn since_birth(ageing: &Ageing, s: &Snapshot) -> f64 {
    s.at_s.saturating_sub(ageing.spec.birth_s) as f64
}

/// The steps a run gains: those its worlds' marks and its asker want, each between two
/// it has, with every orbit read evenly between them.
fn add_steps(ageing: &Ageing, out: &mut AgeingRun, mut marks: Vec<f64>) {
    let since = |s: &Snapshot| since_birth(ageing, s);
    marks.sort_by(f64::total_cmp);
    for t in marks.into_iter().map(whole_years) {
        let i = out.snapshots.partition_point(|s| since(s) < t);
        if i == 0 || i >= out.snapshots.len() {
            continue;
        }
        let (a, b) = (&out.snapshots[i - 1], &out.snapshots[i]);
        let u = (t - since(a)) / (since(b) - since(a));
        let planets = a
            .planets
            .iter()
            .zip(&b.planets)
            .map(|(p, q)| {
                let mut n = p.clone();
                // One on its way out of the system keeps the orbit it had.
                if !(q.engulfed || q.unbound) {
                    n.a_au = p.a_au + (q.a_au - p.a_au) * u;
                    n.e = p.e + (q.e - p.e) * u;
                    n.i_deg = p.i_deg + (q.i_deg - p.i_deg) * u;
                }
                n
            })
            .collect();
        let step = ageing.step(myr(t), planets);
        // Steps are dated to the year: one that would share its neighbour's
        // date says nothing its neighbour does not.
        if step.at_s > a.at_s && step.at_s < b.at_s {
            out.snapshots.insert(i, step);
        }
    }
}

fn address(s: &str) -> Result<Address, String> {
    s.parse().map_err(|e| format!("address {s}: {e:?}"))
}

/// Water, kg, as whole units of its two elements.
fn split(kg: f64, hydrogen: f64, unit: f64) -> (i64, i64) {
    let whole = |x: f64| m::round(x / unit) as i64;
    (whole(kg * hydrogen), whole(kg * (1.0 - hydrogen)))
}

fn amounts(h: i64, o: i64, air: i64) -> Amounts {
    BTreeMap::from([
        ("hydrogen".to_string(), h),
        ("oxygen".to_string(), o),
        ("dry_air".to_string(), air),
    ])
}

/// Write one world's course into the books, a line a flow at each step of
/// the run. What is booked at a step is what the sum holds there, to the
/// unit: the last flow of each step takes the rounding.
fn write(
    ageing: &Ageing,
    books: &mut Books,
    w: &WorldSpec,
    c: &Course,
    ages: &[f64],
    (hydrogen, unit): (f64, f64),
) -> Result<(), String> {
    let at = address(&w.address)?;
    let sys = address(&ageing.spec.system)?;
    let (sea, air) = (Account::new(&at, SEA), Account::new(&at, AIR));
    let (rock, gas) = (Account::new(&at, ROCK), Account::new(&sys, GAS));
    let whole = |x: f64| m::round(x / unit) as i64;
    let (mut sea_h, mut sea_o) = split(w.water_kg, hydrogen, unit);
    let (mut air_h, mut air_o, mut dry) = (0_i64, 0_i64, whole(w.air_kg));
    if w.water_kg > 0.0 {
        books.open(sea.clone(), amounts(sea_h, sea_o, 0))?;
    }
    if w.air_kg > 0.0 {
        books.open(air.clone(), amounts(0, 0, dry))?;
    }
    let mut leaked = Counter::new(unit);
    let mut k = 0;
    for t in &ages[1..] {
        let (mut leak, mut blown, mut lit) = (0.0, 0.0, 0.0);
        while k < c.points.len() && c.points[k].0 <= *t {
            let mv = &c.points[k].2;
            leak += mv.leaked;
            blown += mv.steam_stripped;
            lit += mv.air_shed;
            k += 1;
        }
        let h = c.at(*t);
        let at_s = ageing.spec.birth_s.saturating_add(*t as i64);
        let mut post = |flow: &str, from: &Account, to: &Account, a: Amounts| {
            books.post(Transfer {
                at_s,
                flow: flow.into(),
                from: from.clone(),
                to: to.clone(),
                amounts: a,
            })
        };
        // Sea and air: net over the step.
        // Neither ever holds more than was there: a store rounded up past
        // it would have to be paid from nowhere.
        let (sh, so) = split(h.sea, hydrogen, unit);
        let (sh, so) = (sh.min(sea_h + air_h), so.min(sea_o + air_o));
        let (dh, d_o) = (sea_h - sh, sea_o - so);
        if dh + d_o >= 0 {
            post("boil", &sea, &air, amounts(dh, d_o, 0))?;
        } else {
            post("rain", &air, &sea, amounts(-dh, -d_o, 0))?;
        }
        (sea_h, sea_o) = (sh, so);
        (air_h, air_o) = (air_h + dh, air_o + d_o);
        // Hydrogen gone, its oxygen into the rock.
        let (th, to) = split(h.steam, hydrogen, unit);
        let (th, to) = (th.min(air_h), to.min(air_o));
        let lost = leaked.count(leak * hydrogen);
        let gone_h = lost.clamp(0, (air_h - th).max(0));
        let per = (1.0 - hydrogen) / hydrogen;
        let mut gone_o = (m::round(gone_h as f64 * per) as i64).clamp(0, (air_o - to).max(0));
        let (mut off_h, mut off_o) = (air_h - th - gone_h, air_o - to - gone_o);
        // With no wind there is nothing to strip: the leak takes the lot.
        let mut leak_h = gone_h;
        if blown <= 0.0 {
            leak_h += off_h;
            gone_o += off_o;
            (off_h, off_o) = (0, 0);
        }
        post("leak", &air, &gas, amounts(leak_h, 0, 0))?;
        post("rust", &air, &rock, amounts(0, gone_o, 0))?;
        let off_dry = dry - whole(h.air);
        let by_light = whole(lit).clamp(0, off_dry);
        post("escape", &air, &gas, amounts(0, 0, by_light))?;
        post(
            "strip",
            &air,
            &gas,
            amounts(off_h, off_o, off_dry - by_light),
        )?;
        (air_h, air_o, dry) = (th, to, whole(h.air));
    }
    Ok(())
}

/// Work out what every world in the spec keeps and loses along `out`: the
/// books, each step's `worlds`, the steps and the events the losses add.
pub fn account(ageing: &Ageing, out: &mut AgeingRun) -> Result<Books, String> {
    let mut books = Books::new();
    let asked = || ageing.settings.also_s.clone();
    let Some(set) = &ageing.settings.worlds else {
        add_steps(ageing, out, asked());
        return Ok(books);
    };
    let worlds: Vec<&WorldSpec> = ageing
        .spec
        .worlds
        .iter()
        .filter(|w| w.water_kg + w.air_kg > 0.0 && w.gravity_m_s2 > 0.0 && w.radius_m > 0.0)
        .collect();
    if worlds.is_empty() || out.snapshots.len() < 2 {
        add_steps(ageing, out, asked());
        return Ok(books);
    }
    let water = Water::read().ok_or("no sheet row for water")?;
    let earth_light = warmth::starlight_w_m2(&[(warmth::l_sun_w(), AU)]);
    let m_sun = sse_physics::constant_or_shipped("M_sun").ok_or("no sheet row M_sun")?;
    let since = |s: &Snapshot| since_birth(ageing, s);
    let ages: Vec<f64> = out.snapshots.iter().map(since).collect();
    let mut courses = vec![];
    for w in worlds {
        let place = |s: &Snapshot| s.planets.iter().position(|p| p.address == w.orbiter);
        let Some(k) = out.snapshots.first().and_then(place) else {
            continue;
        };
        // Up to the last step it is still there: what a swallowed world held
        // went into its star with it.
        let here = |s: &&Snapshot| !(s.planets[k].engulfed || s.planets[k].unbound);
        let orbit: Vec<(f64, f64)> = out
            .snapshots
            .iter()
            .take_while(here)
            .map(|s| (since(s), s.planets[k].a_au))
            .collect();
        if orbit.len() < 2 {
            continue;
        }
        let (t0, t1) = (orbit[0].0, orbit[orbit.len() - 1].0);
        let sum = Sum {
            ageing,
            world: w,
            set,
            water: &water,
            earth_light,
            m_sun,
            runaway: w.runaway_flux()?,
            escape_m_s: m::sqrt(2.0 * w.gravity_m_s2 * w.radius_m),
            orbit,
        };
        courses.push((w, t1, course(&sum, t0, t1, &ages)?));
    }
    let marks = courses.iter().flat_map(|c| c.2.marks.clone()).collect();
    add_steps(ageing, out, marks);
    // After the run's own, which so stand as they would without them.
    add_steps(ageing, out, asked());
    let ages: Vec<f64> = out.snapshots.iter().map(since).collect();
    for (w, t1, c) in &courses {
        let mine: Vec<f64> = ages.iter().copied().filter(|t| t <= t1).collect();
        write(
            ageing,
            &mut books,
            w,
            c,
            &mine,
            (water.hydrogen, set.unit_kg),
        )?;
        for s in out.snapshots.iter_mut().filter(|s| since(s) <= *t1) {
            let h = c.at(since(s));
            let share = |x: f64, of: f64| if of > 0.0 { x / of } else { 1.0 };
            s.worlds.push(WorldNow {
                address: w.address.clone(),
                sea_left: share(h.sea, w.water_kg),
                air_left: share(h.air, w.air_kg),
                steam_pa: h.steam * w.gravity_m_s2 / w.area_m2(),
            });
        }
        let n = &w.name;
        let bar = w.water_kg * w.gravity_m_s2 / w.area_m2() / 1.0e5;
        let mut say = |t: Option<f64>, kind: &str, why: String, nums: &[(&str, f64)]| {
            let Some(t) = t else { return };
            let subjects = vec![w.address.clone()];
            out.events
                .push(ageing.event(myr(t), kind, subjects, why, "sketch", nums));
        };
        say(c.dry, "seas_dry", format!(
            "the last of {n}'s sea has boiled away: the light it takes in beyond what a wet air can shed (291 W/m2, Kopparapu et al. 2013) went into turning water to steam. All of it now hangs overhead as a sky of steam, about {bar:.0} bar where none has leaked away"
        ), &[("steam_bar", bar)]);
        say(c.clear, "steam_lost", format!(
            "the last of {n}'s water has gone to space: its star's harshest light split the steam and drove the hydrogen off, and the oxygen left behind went into the hot rock (energy-limited escape: Luger and Barnes 2015)"
        ), &[]);
        say(c.airless, "air_lost", format!(
            "{n} has no air left: {:.0}% of it was driven off by its star's harshest light (Ji et al. 2025), and the rest dragged off by the wind the star blew past it (Zendejas, Segura and Raga 2010)",
            100.0 * c.by_light
        ), &[("air_kg", w.air_kg), ("share_by_light", c.by_light)]);
    }
    Ok(books)
}
