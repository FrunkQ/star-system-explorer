//! What light, wind and hydrogen take from a world's store, step by step.

use crate::gases::{gases, Gases, Mix, CO, CO2, GASES, H2, HE, N};
use crate::warmth::{warm, Ground, Warm, Water};
use sse_core::math as m;
use sse_core::quantity::consts::{AU, G, JULIAN_YEAR};
use sse_physics::{warmth, Law};
use std::sync::Arc;

pub(crate) const YEAR: f64 = sse_core::time::YEAR_S as f64;

/// A star's light where a world is, W/m2.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Light {
    pub all: f64,
    /// The part hard enough to lift gas away.
    pub hard: f64,
}

/// The star over a world, by seconds since its birth.
pub trait Sky {
    fn light(&self, t: f64) -> Result<Light, String>;
    /// How far off it is, m.
    fn distance_m(&self, t: f64) -> f64;
    /// The mass it blows off between two times, kg.
    fn wind_kg(&self, from: f64, to: f64) -> f64;
    /// Heat coming up through the world's own ground, W/m2. None where it is
    /// not known, and then its rock neither takes nor gives.
    fn ground_heat(&self, _t: f64) -> f64 {
        0.0
    }
    /// How fast its melting builds up the crust, and how fast the lava that
    /// gets out alone does, m/s: what the heat engine makes of its insides.
    fn melt(&self, _t: f64) -> [f64; 2] {
        [0.0; 2]
    }
}

/// What a world holds, kg.
#[derive(Clone, Copy, PartialEq, Debug, Default)]
pub struct Held {
    /// Water on the ground, liquid or frozen.
    pub sea: f64,
    /// Water hanging as a sky of steam. The little vapour over a cool sea is
    /// not counted: a cold trap holds it down.
    pub steam: f64,
    /// Every other gas.
    pub air: Mix,
    /// What of them has frozen or rained out onto the ground, or is dissolved
    /// in the sea.
    pub frost: Mix,
    /// Carbon dioxide locked in its crust as carbonate.
    pub rock: f64,
    /// Carbon deep in its mantle, as the carbon dioxide it would make.
    pub mantle: f64,
}

impl Held {
    pub fn water(&self) -> f64 {
        self.sea + self.steam
    }
    /// All the air but the steam.
    pub fn dry(&self) -> f64 {
        self.air.iter().sum()
    }
    /// A gas in the air and lying frozen.
    pub fn all_of(&self, gas: usize) -> f64 {
        self.air[gas] + self.frost[gas]
    }
    fn nothing(&self) -> bool {
        self.water() + self.dry() + self.frost.iter().sum::<f64>() + self.rock + self.mantle <= 0.0
    }
}

/// What moved in one step, kg.
#[derive(Clone, Copy, Default, Debug)]
pub struct Moved {
    /// Sea to steam; below zero, rain.
    pub boiled: f64,
    /// Water split, its hydrogen gone.
    pub leaked: f64,
    pub steam_stripped: f64,
    /// Air the star's light drove off or its hydrogen dragged off, and air
    /// the star's wind took.
    pub shed: Mix,
    pub stripped: Mix,
}

/// A world as far as its air and seas feel it.
#[derive(Clone, PartialEq, Debug)]
pub struct World {
    /// How far out its ground is, and how hard it pulls there.
    pub radius_m: f64,
    pub gravity_m_s2: f64,
    /// The share of its star's light it throws back.
    pub albedo: f64,
    /// The mass of its mantle, kg.
    pub mantle_kg: f64,
    /// Its oxygen fugacity against iron-wüstite, log10 units.
    pub redox_iw: f64,
    /// What it starts with: a step moves no more than a share of this.
    pub born: Held,
    /// Work out its warmth from its own gases at every step, and with it what
    /// of its water is sea, what steam, and what of its air is frozen.
    pub settles: bool,
}

impl World {
    /// All its mass but its air.
    pub fn mass_kg(&self) -> f64 {
        self.gravity_m_s2 * self.radius_m * self.radius_m / G
    }
}

/// One step taken: when it ended, what moved, what is left.
#[derive(Clone, Copy, Debug)]
pub struct Step {
    pub at: f64,
    pub moved: Moved,
    pub held: Held,
}

struct Laws {
    boil: Law,
    driven: Law,
    climbs: Law,
    wind: Law,
    lifted: Law,
    stripped: Law,
    thickness: Law,
    splits: Law,
}

fn laws() -> Result<Arc<Laws>, String> {
    let kept: Arc<Result<Arc<Laws>, String>> = sse_physics::memo("sse-air.march", || {
        Ok(Arc::new(Laws {
            boil: sse_physics::law("sse.climate.sea_boil_rate")?,
            driven: sse_physics::law("sse.atmosphere.energy_limited_loss")?,
            climbs: sse_physics::law("sse.atmosphere.diffusion_limited_escape")?,
            wind: sse_physics::law("sse.atmosphere.hydrogen_wind")?,
            lifted: sse_physics::law("sse.atmosphere.light_driven_loss")?,
            stripped: sse_physics::law("sse.atmosphere.wind_stripped")?,
            thickness: sse_physics::law("sse.early.envelope_thickness")?,
            splits: sse_physics::law("sse.atmosphere.water_splits")?,
        }))
    });
    (*kept).clone()
}

/// How finely the sum is taken.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Care {
    /// The most of any store that may change hands in one step.
    pub step_share: f64,
    /// Less than this of anything is nothing, kg.
    pub nothing_kg: f64,
}

/// One world's sum under one star.
pub struct Sum<'a> {
    pub world: &'a World,
    pub(crate) sky: &'a dyn Sky,
    pub(crate) care: Care,
    laws: Arc<Laws>,
    gases: Arc<Gases>,
    /// Starlight on Earth today, W/m2: what boiling is measured against.
    earth_light: f64,
    pub(crate) m_earth: f64,
    /// The starlight, over Earth's, its sea boils above.
    runaway: f64,
}

/// What moves in a second, kg.
struct Rates {
    boil: f64,
    leak: f64,
    /// Of each gas.
    shed: Mix,
    radius_m: f64,
}

/// The starlight, over Earth's today, past which a world's sea boils.
pub fn runaway_flux(mass_kg: f64) -> Result<f64, String> {
    let m_earth = sse_physics::constant_or_shipped("M_earth").ok_or("no sheet row M_earth")?;
    Ok(sse_physics::run("sse.early.runaway_limit", &[mass_kg / m_earth])?[0])
}

impl<'a> Sum<'a> {
    pub fn new(world: &'a World, sky: &'a dyn Sky, care: Care) -> Result<Sum<'a>, String> {
        Ok(Sum {
            world,
            sky,
            care,
            laws: laws()?,
            gases: gases()?,
            earth_light: warmth::starlight_w_m2(&[(warmth::l_sun_w(), AU)]),
            m_earth: sse_physics::constant_or_shipped("M_earth").ok_or("no sheet row M_earth")?,
            runaway: runaway_flux(world.mass_kg())?,
        })
    }

    /// The share of the whole that is hydrogen and helium.
    pub fn envelope_share(&self, h: &Held) -> f64 {
        let gas = h.air[H2] + h.air[HE];
        gas / (self.world.mass_kg() + h.dry() + h.steam)
    }

    /// How far out its gas reaches, m: its ground's radius with the depth of
    /// its hydrogen and helium at that age and light.
    pub fn radius_m(&self, t: f64, light: f64, h: &Held) -> Result<f64, String> {
        let share = self.envelope_share(h);
        if share <= 0.0 {
            return Ok(self.world.radius_m);
        }
        // The fit starts at 0.1 Gyr, when the gas has shed its first heat.
        let gyr = (t / JULIAN_YEAR / 1.0e9).max(0.1);
        let depth = self.laws.thickness.run1(&[
            self.world.mass_kg() / self.m_earth,
            share,
            light / self.earth_light,
            gyr,
        ])?;
        let r_earth =
            sse_physics::constant_or_shipped("R_earth_mean").ok_or("no sheet row R_earth_mean")?;
        Ok(self.world.radius_m + depth * r_earth)
    }

    fn rates(&self, t: f64, h: &Held) -> Result<Rates, String> {
        let (w, g) = (self.world, &self.gases);
        let light = self.sky.light(t)?;
        let ground_m2 = sphere_m2(w.radius_m);
        let mut out = Rates {
            boil: 0.0,
            leak: 0.0,
            shed: [0.0; N],
            radius_m: self.radius_m(t, light.all, h)?,
        };
        if h.water() > 0.0 && !w.settles {
            let boil = self.laws.boil.run1(&[
                light.all / self.earth_light,
                g.water_latent,
                self.runaway,
            ])? * ground_m2;
            if boil > 0.0 && h.sea > 0.0 || boil < 0.0 && h.steam > 0.0 {
                out.boil = boil;
            }
        }
        let dry = h.dry();
        if h.steam + dry <= 0.0 || light.hard <= 0.0 {
            return Ok(out);
        }
        // Molecules: hydrogen, in steam and by itself, against the rest, the
        // steam's own oxygen with it.
        let steam_mol = h.steam / g.water_kg_mol;
        let free_mol = h.air[H2] / g.molar_kg[H2];
        let hydrogen_mol = steam_mol + free_mol;
        let heavy_kg = dry - h.air[H2];
        let heavy_mol = g.moles(&h.air) - free_mol + 0.5 * steam_mol;
        let share = hydrogen_mol / (hydrogen_mol + heavy_mol);
        let oxygen_kg = h.steam * (1.0 - g.hydrogen_in_water);
        let heavy_kg_mol = if heavy_mol > 0.0 {
            (heavy_kg + oxygen_kg) / heavy_mol
        } else {
            // Nothing for it to climb through: helium stands for the trace there always is.
            g.molar_kg[HE]
        };
        let r = out.radius_m;
        let mass = w.mass_kg() + dry;
        let (area, gravity) = (sphere_m2(r), G * mass / (r * r));
        let mut spare = 1.0;
        if hydrogen_mol > 0.0 {
            let driven = self.laws.driven.run1(&[light.hard, r, mass])?;
            let upper = crate::upper_air_k(light.all * (1.0 - w.albedo) / 4.0)?;
            let climbs = if upper > 0.0 {
                self.laws
                    .climbs
                    .run1(&[share, area, gravity, upper, heavy_kg_mol])?
                    * g.molar_kg[H2]
            } else {
                0.0
            };
            let mut wind = [0.0; 3];
            self.laws.wind.run_into(
                &[driven, climbs, share, g.molar_kg[H2], heavy_kg_mol],
                &mut wind,
            )?;
            let [hydrogen, dragged, left] = wind;
            spare = left;
            out.leak = hydrogen * (steam_mol / hydrogen_mol) / g.hydrogen_in_water;
            out.shed[H2] = hydrogen * (free_mol / hydrogen_mol);
            // The oxygen dragged from the steam is not told from the oxygen
            // the rock takes: both are gone with the water.
            self.share_out(
                &mut out.shed,
                &h.air,
                dragged / (heavy_kg + oxygen_kg).max(1.0),
            );
        }
        if heavy_kg > 0.0 && spare > 0.0 {
            let speed = m::sqrt(2.0 * gravity * r);
            let each = self.laws.lifted.run1(&[light.hard * spare, speed])?;
            self.share_out(&mut out.shed, &h.air, each * area / heavy_kg);
        }
        Ok(out)
    }

    /// Every gas but hydrogen, at the same share of itself.
    fn share_out(&self, to: &mut Mix, air: &Mix, share: f64) {
        for k in (0..N).filter(|k| *k != H2) {
            to[k] += air[k] * share;
        }
    }

    /// What moves between two times, from the rates at `at`.
    fn moved(&self, from: f64, to: f64, at: f64, h: &Held) -> Result<Moved, String> {
        let dt = to - from;
        let r = self.rates(at, h)?;
        let mut out = Moved {
            boiled: (r.boil * dt).clamp(-h.steam, h.sea),
            ..Moved::default()
        };
        let steam = h.steam + out.boiled;
        out.leaked = (r.leak * dt).min(steam);
        out.shed = std::array::from_fn(|k| (r.shed[k] * dt).min(h.air[k]));
        let over = steam - out.leaked;
        let left: Mix = std::array::from_fn(|k| h.air[k] - out.shed[k]);
        let total = over + left.iter().sum::<f64>();
        // The wind's own mass, not a rate: a star that sheds its envelope at
        // once sheds it in one step however short.
        let wind = self.sky.wind_kg(from, to);
        if wind > 0.0 && total > 0.0 {
            let off = self
                .laws
                .stripped
                .run1(&[wind, r.radius_m, self.sky.distance_m(at)])?
                .min(total);
            out.steam_stripped = off * (over / total);
            out.stripped = left.map(|x| off * (x / total));
        }
        Ok(out)
    }

    /// Whether a step is short enough for its rates to stand for all of it.
    fn fine(&self, mv: &Moved) -> bool {
        let (most, born) = (self.care.step_share, &self.world.born);
        let lost = |k: usize| mv.shed[k] + mv.stripped[k];
        let heavy = |f: &dyn Fn(usize) -> f64| (0..N).filter(|k| *k != H2).map(f).sum::<f64>();
        // Against all it can ever hold: its rock's carbon comes up later, and
        // its carbon monoxide turns to hydrogen where the air is wet.
        let all = |k: usize| born.all_of(k);
        let made = born.all_of(CO) * (self.gases.molar_kg[H2] / self.gases.molar_kg[CO]);
        mv.boiled.abs() <= most * born.water()
            && mv.leaked + mv.steam_stripped <= most * born.water()
            && lost(H2) <= most * (all(H2) + made)
            && heavy(&lost) <= most * (heavy(&all) + born.rock + born.mantle)
    }

    /// Take the store on from `t`, `dt` at the most: halved until no store
    /// loses more than its share, and dated to a whole year.
    pub fn step(&self, t: f64, dt: f64, end: f64, h: &Held) -> Result<Step, String> {
        let mut dt = dt.min(end - t);
        let (mut mv, mut to);
        loop {
            to = (m::ceil((t + dt) / YEAR) * YEAR).min(end);
            mv = self.moved(t, to, 0.5 * (t + to), h)?;
            // A year is shorter than anything here takes.
            if dt <= YEAR || self.fine(&mv) && self.fine(&self.moved(t, to, to, h)?) {
                break;
            }
            dt *= 0.5;
        }
        let some = |x: f64| if x < self.care.nothing_kg { 0.0 } else { x };
        let mut held = Held {
            sea: some(h.sea - mv.boiled),
            steam: some(h.steam + mv.boiled - mv.leaked - mv.steam_stripped),
            air: std::array::from_fn(|k| some(h.air[k] - mv.shed[k] - mv.stripped[k])),
            ..*h
        };
        for k in 0..N {
            // Nor is what a sea still holds of a gas that is gone.
            if held.air[k] <= 0.0 {
                held.frost[k] = some(held.frost[k]);
            }
        }
        if self.world.settles {
            held = self.burnt(0.5 * (t + to), to - t, &held)?;
            held = self.weathered(to, to - t, &held)?;
            held = self.settled(to, &held)?.0;
        }
        Ok(Step {
            at: to,
            moved: mv,
            held,
        })
    }

    /// Carbon monoxide burnt to dioxide in `dt` seconds by the water that
    /// starlight splits high up: each molecule takes the oxygen of one of
    /// water and leaves its hydrogen. None over a dry world.
    fn burnt(&self, t: f64, dt: f64, h: &Held) -> Result<Held, String> {
        let g = &self.gases;
        let (co, water) = (h.all_of(CO) / g.molar_kg[CO], h.water() / g.water_kg_mol);
        if co <= 0.0 || water <= 0.0 {
            return Ok(*h);
        }
        let light = self.sky.light(t)?;
        let each = self.laws.splits.run1(&[light.all, light.hard])?;
        let mol = (each * sphere_m2(self.world.radius_m) * dt)
            .min(co)
            .min(water);
        let mut n = *h;
        // The sea gives first; its steam is what is left of the water.
        let wet = mol * g.water_kg_mol;
        n.sea = (h.sea - wet).max(0.0);
        n.steam = (h.steam - (wet - h.sea).max(0.0)).max(0.0);
        let left = 1.0 - mol / co;
        n.air[CO] *= left;
        n.frost[CO] *= left;
        n.air[CO2] += mol * g.molar_kg[CO2];
        n.air[H2] += mol * g.molar_kg[H2];
        Ok(n)
    }

    /// The store with its water where its warmth puts it and its frosts down,
    /// and that warmth.
    pub fn settled(&self, t: f64, h: &Held) -> Result<(Held, Warm), String> {
        let light = self.sky.light(t)?;
        let ground = self.ground(light.all);
        let all: Mix = std::array::from_fn(|k| h.all_of(k));
        let water = h.water();
        let mut as_sea = warm(&ground, &all, water, Water::Sea)?;
        // More light than a wet air can shed, or a sky that can hold all the
        // sea there is: it all hangs overhead.
        let runs_away = light.all / self.earth_light > self.runaway;
        let boils = water > 0.0 && (runs_away || as_sea.vapour_kg_m2 * ground.area_m2 >= water);
        if boils {
            let aloft = if runs_away {
                Water::Boiled(light.all)
            } else {
                Water::Aloft
            };
            as_sea = warm(&ground, &all, water, aloft)?;
        }
        let (sea, steam) = if boils { (0.0, water) } else { (water, 0.0) };
        let held = Held {
            sea,
            steam,
            air: as_sea.air,
            frost: std::array::from_fn(|k| all[k] - as_sea.air[k]),
            ..*h
        };
        Ok((held, as_sea))
    }

    pub(crate) fn ground(&self, light: f64) -> Ground {
        let w = self.world;
        Ground {
            bare_k: warmth::bare_k(light, w.albedo),
            gravity_m_s2: w.gravity_m_s2,
            area_m2: sphere_m2(w.radius_m),
        }
    }

    /// Take the world from `from` to `to`, in steps no longer than a tenth of
    /// its star's age, and give what is left.
    pub fn grown(&self, from: f64, to: f64) -> Result<Held, String> {
        let mut h = self.world.born;
        if self.world.settles {
            h = self.settled(from, &h)?.0;
        }
        let (mut t, mut dt) = (from, 0.1 * from);
        while t < to && !h.nothing() {
            let s = self.step(t, dt.min(0.1 * t), to, &h)?;
            dt = 2.0 * (s.at - t);
            (t, h) = (s.at, s.held);
        }
        Ok(h)
    }
}

pub(crate) fn sphere_m2(r: f64) -> f64 {
    4.0 * m::PI * r * r
}

/// The light a world stands in, W/m2, when it is more than a wet sky can shed.
pub fn boils_in(light_w_m2: f64, mass_kg: f64) -> Option<f64> {
    let earth = sse_physics::constant_or_shipped("S_sun")?;
    (light_w_m2 / earth > runaway_flux(mass_kg).ok()?).then_some(light_w_m2)
}

/// Where a gas stands in [`GASES`]; what is not there is `other`.
pub fn place_of(gas: &str) -> usize {
    GASES.iter().position(|g| *g == gas).unwrap_or(N - 1)
}
