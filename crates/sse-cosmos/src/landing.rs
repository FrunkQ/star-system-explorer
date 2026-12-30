//! AM2: where a disc's gas lies, by how much each part of it turns.
//!
//! Gas that comes in lands where its own turning holds it: an exponential
//! disc whose scale is its turning over twice the circular speed (Mo et al.
//! 1998). It keeps its turning, so when the galaxy's pull changes
//! it moves with it. Stars form where the gas is dense, by the rings' own
//! law, so they take the slow gas of the middle and the fast gas stays
//! outside; what their winds throw out leaves with the turning it had there.

use crate::galaxy::GalaxyParams;
use sse_core::math as m;
use sse_core::sheet::{PC, YR_JULIAN};
use sse_physics::Law;

pub(crate) const KPC: f64 = 1.0e3 * PC;
const KMS: f64 = 1.0e3;
const GYR: f64 = 1.0e9 * YR_JULIAN;

/// What the laws say of a halo's line alone, whatever its galaxy does: worked
/// out for all its dates in one go.
pub(crate) struct Along {
    /// Gas falling in for the first time, over its even share.
    pub falls: Vec<f64>,
    /// What the winds lift and throw out for each star made (`Laws::winds`).
    pub lifted: Vec<f64>,
    pub thrown: Vec<f64>,
    /// Gyr over which gas thrown out falls back in.
    pub back: Vec<f64>,
    /// How brightly the hot gas shines, by hydrogen and helium and by the
    /// Sun's metals; none where the halo is too light for its gas to fall in.
    pub shines: Vec<Option<[f64; 2]>>,
}

/// The laws of a disc's gas and stars, from the physics in force.
pub(crate) struct Laws {
    lands: Law,
    made: Law,
    size: Law,
    own: Law,
    steady: Law,
    cooled: Law,
    among: Law,
    inward: Law,
    lifted: Law,
    thrown: Law,
    carried: Law,
    falls: Law,
    lightest: Law,
    heat: Law,
    cooling: Law,
    kept_hot: Law,
    back: Law,
    hole: Law,
    gorges: Law,
    merger: Law,
    stirring: Law,
    held: Law,
    hot_edge: Law,
    sun: f64,
}

impl Laws {
    pub fn held() -> Laws {
        let law = |id: &str| sse_physics::law(id).unwrap_or_else(|e| panic!("{e}"));
        Laws {
            lands: law("sse.galaxy.landed_share"),
            made: law("sse.galaxy.stars_from_clouds"),
            size: law("sse.galaxy.disc_size_from_turning"),
            own: law("sse.galaxy.disc_own_speed"),
            steady: law("sse.galaxy.disc_steadiness"),
            cooled: law("sse.galaxy.cooled_turning"),
            among: law("sse.galaxy.lands_among"),
            inward: law("sse.galaxy.inward_flow"),
            lifted: law("sse.galaxy.wind_lifted"),
            thrown: law("sse.galaxy.wind_thrown_out"),
            carried: law("sse.galaxy.wind_metals"),
            falls: law("sse.galaxy.gas_falling_in"),
            lightest: law("sse.galaxy.lightest_halo"),
            heat: law("sse.galaxy.hot_gas_heat"),
            cooling: law("sse.galaxy.halo_gas_cools"),
            kept_hot: law("sse.galaxy.hole_keeps_hot"),
            back: law("sse.galaxy.wind_comes_back"),
            hole: law("sse.galaxy.hole_grows"),
            gorges: law("sse.galaxy.hole_gorges"),
            merger: law("sse.galaxy.merger_burst"),
            stirring: law("sse.galaxy.metal_stirring"),
            held: law("sse.galaxy.gas_held"),
            hot_edge: law("sse.galaxy.hot_gas_edge"),
            sun: sse_physics::constant_or_base("M_sun").expect("the sheet has M_sun"),
        }
    }

    /// Share of what comes in, turning `mean` per mass (kpc km/s), that lands
    /// between each two of `edges`; the last takes all that lies further out.
    pub fn landed(&self, edges: &[f64], mean: f64) -> Vec<f64> {
        let at: Vec<f64> = edges[1..].iter().map(|j| j * KPC * KMS).collect();
        let mut below = vec![0.0; at.len()];
        self.lands
            .run_many(&[&at, &[mean * KPC * KMS]], &mut below)
            .unwrap_or_else(|e| panic!("{e}"));
        if let Some(last) = below.last_mut() {
            *last = 1.0;
        }
        let mut low = 0.0;
        below
            .iter()
            .map(|high| high - core::mem::replace(&mut low, *high))
            .collect()
    }

    /// How much the disc turns per mass where gas turning `mean` comes down.
    pub fn among(&self, mean: f64) -> f64 {
        let place = self.among.run1(&[mean * KPC * KMS]);
        place.unwrap_or_else(|e| panic!("{e}")) / (KPC * KMS)
    }

    /// How fast, kpc per Gyr, gas `mean` turning drags each place's gas in,
    /// given what lands there in a Gyr and what lies there (one unit of mass
    /// for both), and how far out it is (kpc).
    pub fn drags_in(&self, mean: f64, lands: &[f64], lies: &[f64], at: &[f64]) -> Vec<f64> {
        let turn = [mean * KPC * KMS];
        let place = [self.among(mean) * KPC * KMS];
        let gyr = 1.0e9 * YR_JULIAN;
        let rate: Vec<f64> = lands.iter().map(|x| x / gyr).collect();
        let far: Vec<f64> = at.iter().map(|r| r * KPC).collect();
        let mut out = vec![0.0; at.len()];
        self.inward
            .run_many(&[&turn, &place, &rate, lies, &far], &mut out)
            .unwrap_or_else(|e| panic!("{e}"));
        out.iter().map(|u| u * gyr / KPC).collect()
    }

    /// Share of the metals new stars make that leaves on the wind, from a
    /// galaxy of `stars` solar masses.
    pub fn carried(&self, stars: f64) -> f64 {
        let e = self.carried.run1(&[stars.max(1.0e4) * self.sun]);
        e.unwrap_or_else(|e| panic!("{e}"))
    }

    /// What the halo's line alone decides, at each of its dates: its mass
    /// (solar masses), its edge's speed (km/s), the redshift and the age (Gyr).
    pub fn along(&self, p: &GalaxyParams, at: &[[f64; 4]]) -> Along {
        let of = |f: &dyn Fn(&[f64; 4]) -> f64| at.iter().map(f).collect::<Vec<f64>>();
        let ask = |law: &Law, ins: &[&[f64]]| {
            let mut out = vec![0.0; at.len()];
            law.run_many(ins, &mut out)
                .unwrap_or_else(|e| panic!("{e}"));
            out
        };
        let halo = of(&|x| x[0].max(1.0) * self.sun);
        let speed = of(&|x| x[1].max(1.0) * KMS);
        let z = of(&|x| x[2].max(0.0));
        let age = of(&|x| x[3].max(0.01) * GYR);
        // The lightest halo whose gas falls in on itself, against the sky's
        // ultraviolet.
        let least = ask(&self.lightest, &[&z, &[p.z_reion]]);
        let shines = |(x, least): (&[f64; 4], &f64)| {
            (x[0] >= *least / self.sun).then(|| {
                let heat = self.heat.run1(&[x[1] * KMS]);
                p.cooling_curve.at(heat.unwrap_or_else(|e| panic!("{e}")))
            })
        };
        Along {
            falls: ask(&self.falls, &[&halo]),
            lifted: ask(&self.lifted, &[&speed, &z]),
            thrown: ask(&self.thrown, &[&speed, &z]),
            back: (ask(&self.back, &[&halo, &z, &age]).iter())
                .map(|x| x / GYR)
                .collect(),
            shines: at.iter().zip(&least).map(shines).collect(),
        }
    }

    /// Hot gas that cools onto a galaxy, solar masses a Gyr: what its own
    /// light lets go, less what its black hole keeps hot.
    pub fn hot_gas_cools(&self, p: &GalaxyParams, halo: &Hot) -> f64 {
        let (speed, gas) = (halo.speed * KMS, halo.msun * self.sun);
        let shines = p.cooling_curve.with(halo.shines, halo.metals);
        let cools = self.cooling.run1(&[gas, halo.reach * KPC, speed, shines]);
        let kept = self.kept_hot.run1(&[gas, halo.hole * self.sun, speed]);
        let net = cools.unwrap_or_else(|e| panic!("{e}")) - kept.unwrap_or_else(|e| panic!("{e}"));
        net.max(0.0) * GYR / self.sun
    }

    /// What most black holes gain for each solar mass of stars made, in a
    /// galaxy of `stars` solar masses.
    pub fn hole_grows(&self, stars: f64, z: f64) -> f64 {
        let share = self.hole.run1(&[stars.max(1.0) * self.sun, z.max(0.0)]);
        share.unwrap_or_else(|e| panic!("{e}"))
    }

    /// The hole a galaxy of `stars` solar masses brings when it is swallowed,
    /// over its stars: its growth summed over its own rise, by the law of that
    /// date. The law goes as the stars' `HOLE_POWER`, so the sum is that share
    /// over one more than the power.
    pub fn hole_brought(&self, stars: f64, z: f64, returned: f64) -> f64 {
        self.hole_grows(stars, z) / (1.0 + HOLE_POWER) / (1.0 - returned)
    }

    /// [`Laws::hole_brought`] for many galaxies, each at its own date.
    pub fn holes_brought(&self, stars: &[f64], z: &[f64], returned: f64) -> Vec<f64> {
        let stars: Vec<f64> = stars.iter().map(|x| x.max(1.0) * self.sun).collect();
        let z: Vec<f64> = z.iter().map(|z| z.max(0.0)).collect();
        let mut out = vec![0.0; z.len()];
        self.hole
            .run_many(&[&stars, &z], &mut out)
            .unwrap_or_else(|e| panic!("{e}"));
        out.iter()
            .map(|share| share / (1.0 + HOLE_POWER) / (1.0 - returned))
            .collect()
    }

    /// What a merger pours into the black hole (solar masses): the smaller
    /// galaxy is `ratio` of the bigger, `gas` is what the two hold together,
    /// in a halo of `speed` km/s.
    pub fn hole_gorges(&self, ratio: f64, gas: f64, speed: f64) -> f64 {
        let ratio = ratio.min(1.0 / ratio.max(1.0e-9)).max(0.0);
        let meal = self
            .gorges
            .run1(&[ratio, gas.max(0.0) * self.sun, speed.max(1.0) * KMS]);
        meal.unwrap_or_else(|e| panic!("{e}")) / self.sun
    }

    /// What a merger does to a galaxy of `thin` disc stars and `gas`, out of
    /// `all` its stars and gas, when `came` more fall in, going round with the
    /// disc (`lean` 1) or against it (-1): the share of the gas that bursts
    /// into stars, and the disc stars it scatters (solar masses).
    pub fn merger(&self, thin: f64, gas: f64, all: f64, came: f64, lean: f64) -> [f64; 2] {
        let all = all.max(1.0);
        let disc = thin + gas;
        let ins = [
            (came / all).min(all / came.max(1.0)).max(1.0e-9),
            gas / disc.max(1.0),
            disc / all,
            lean.clamp(-1.0, 1.0),
        ];
        let mut out = [0.0; 2];
        self.merger
            .run_into(&ins, &mut out)
            .unwrap_or_else(|e| panic!("{e}"));
        [out[0], (out[1] * all).min(thin)]
    }

    /// How fast each place's churning gas spreads its metals, kpc² a Gyr, by
    /// the gas and stars on it (solar masses a square parsec) and how far out
    /// it is (kpc).
    pub fn stirs(&self, gas: &[f64], old: &[f64], at: &[f64], z: f64) -> Vec<f64> {
        let column = self.sun / (PC * PC);
        let si = |x: &[f64], k: f64| x.iter().map(|x| x * k).collect::<Vec<f64>>();
        // An empty place has no height of its own: the least gas there can be.
        let gas: Vec<f64> = gas.iter().map(|x| x.max(1.0e-9) * column).collect();
        let old = si(old, column);
        let mut out = vec![0.0; gas.len()];
        self.stirring
            .run_many(&[&gas, &old, &si(at, KPC), &[z.max(0.0)]], &mut out)
            .unwrap_or_else(|e| panic!("{e}"));
        out.iter().map(|k| k * GYR / (KPC * KPC)).collect()
    }

    /// The push that blows the gas off each place of a disc, by the gas and
    /// all it holds (solar masses a square parsec), in M☉/kpc³ (kpc/Gyr)².
    pub fn holds(&self, gas: &[f64], all: &[f64]) -> Vec<f64> {
        let column = self.sun / (PC * PC);
        let si = |x: &[f64]| x.iter().map(|x| x * column).collect::<Vec<f64>>();
        let mut out = vec![0.0; gas.len()];
        self.held
            .run_many(&[&si(gas), &si(all)], &mut out)
            .unwrap_or_else(|e| panic!("{e}"));
        let one = self.sun / (KPC * GYR * GYR);
        out.iter().map(|p| p / one).collect()
    }

    /// The share of a companion's `gas` solar masses of hot gas, reaching
    /// `reach` kpc out in a halo of `speed` km/s, that is still there after
    /// `span` Gyr of what its orbit does to it.
    pub fn hot_gas_left(
        &self,
        reach: f64,
        gas: f64,
        speed: f64,
        span: f64,
        by: &[crate::infall::Push],
    ) -> f64 {
        let calm = (0.0_f64, f64::INFINITY, 1.0_f64);
        let (wind, tide, stays) = by.iter().fold(calm, |(w, r, s), p| {
            (w.max(p.wind), r.min(p.reach), s * (1.0 - p.gone))
        });
        if gas <= 0.0 || reach <= 0.0 {
            return 1.0;
        }
        // Isothermal, so what lies inside a radius goes as the radius.
        let mut left = 1.0 - (1.0 - tide / reach).max(0.0) * (1.0 - stays);
        if wind > 0.0 {
            let one = self.sun / (KPC * GYR * GYR);
            let ins = [
                gas * self.sun,
                reach * KPC,
                speed.max(1.0) * KMS,
                wind * one,
            ];
            let mut out = [0.0; 2];
            self.hot_edge
                .run_into(&ins, &mut out)
                .unwrap_or_else(|e| panic!("{e}"));
            let [edge, time] = [out[0] / KPC, out[1] / GYR];
            left *= 1.0 - (1.0 - edge / reach).max(0.0) * (span / time.max(1.0e-9)).min(1.0);
        }
        left
    }

    /// How much gas turns per mass once it has cooled out of hot gas that
    /// turns `hot` per mass.
    pub fn cools(&self, hot: f64) -> f64 {
        let kept = self.cooled.run1(&[hot * KPC * KMS]);
        kept.unwrap_or_else(|e| panic!("{e}")) / (KPC * KMS)
    }

    /// Stars made a year on each square parsec, for the gas and the stars it
    /// holds (solar masses), in a disc `kpc` in scale length.
    pub fn stars_per_year(&self, gas: &[f64], old: &[f64], kpc: f64, z: f64) -> Vec<f64> {
        let column = self.sun / (PC * PC);
        let si = |x: &[f64]| x.iter().map(|x| x * column).collect::<Vec<f64>>();
        let mut out = vec![0.0; gas.len()];
        let wide = [kpc.max(0.05) * KPC];
        self.made
            .run_many(&[&si(gas), &si(old), &wide, &[z.max(0.0)]], &mut out)
            .unwrap_or_else(|e| panic!("{e}"));
        out.iter().map(|x| x * YR_JULIAN / column).collect()
    }

    /// Scale length, kpc, of `msun` of stars turning `turn` in all (solar
    /// masses kpc km/s) where they circle at `speed` km/s.
    pub fn disc_kpc(&self, turn: f64, msun: f64, speed: f64) -> f64 {
        let ins = [
            turn * self.sun * KPC * KMS,
            msun * self.sun,
            speed.max(1.0) * KMS,
        ];
        self.size.run1(&ins).unwrap_or_else(|e| panic!("{e}")) / KPC
    }

    /// The top speed a disc's own stars hold, km/s.
    pub fn own_speed(&self, msun: f64, kpc: f64) -> f64 {
        let v = self.own.run1(&[msun * self.sun, kpc * KPC]);
        v.unwrap_or_else(|e| panic!("{e}")) / KMS
    }

    /// How firmly a disc is held, where the top speed is `speed` km/s.
    pub fn steadiness(&self, speed: f64, msun: f64, kpc: f64) -> f64 {
        let ins = [speed * KMS, msun * self.sun, kpc * KPC];
        self.steady.run1(&ins).unwrap_or_else(|e| panic!("{e}"))
    }
}

/// How the hole's growth goes with its galaxy's stars, near enough at every
/// date measured (Carraro et al. 2020, table 3: 0.53 to 0.72).
const HOLE_POWER: f64 = 0.6;

/// The hot gas round a galaxy.
pub(crate) struct Hot {
    pub msun: f64,
    /// How far out the halo's edge is, kpc, and how fast it circles, km/s.
    pub reach: f64,
    pub speed: f64,
    /// Metals in the gas, by mass.
    pub metals: f64,
    /// How brightly it shines at its heat (`Along::shines`).
    pub shines: [f64; 2],
    /// The black hole in the middle, solar masses.
    pub hole: f64,
}

/// How brightly hot gas shines its heat away, by its temperature: rows of the
/// power of ten of the temperature (K), and of the light of each electron and
/// hydrogen nucleus in a cubic centimetre (erg cm³ a second) from hydrogen and
/// helium, and from metals at the Sun's share (Schure et al. 2009).
#[derive(Clone, PartialEq, Debug, serde::Serialize, serde::Deserialize)]
pub struct CoolingCurve {
    /// Metals by mass in the mix the last column is for.
    pub sun_metals: f64,
    pub rows: Vec<[f64; 3]>,
}

impl Default for CoolingCurve {
    /// The shipped pack's own.
    fn default() -> Self {
        crate::scenario::cooling_curve()
    }
}

impl CoolingCurve {
    /// Its light at `kelvin`, W m³: hydrogen and helium's, and that of the
    /// metals at the Sun's share.
    // plumbing: reads a table straight between its rows, held at its ends.
    fn at(&self, kelvin: f64) -> [f64; 2] {
        let x = m::log10(kelvin);
        let j = self.rows.partition_point(|r| r[0] <= x);
        let j = j.clamp(1, self.rows.len() - 1);
        let (a, b) = (self.rows[j - 1], self.rows[j]);
        let f = ((x - a[0]) / (b[0] - a[0])).clamp(0.0, 1.0);
        let light = |k: usize| m::pow(10.0, a[k] + (b[k] - a[k]) * f) * ERG_CM3;
        [light(1), light(2)]
    }

    /// The light of gas holding `metals` by mass (no richer than three Suns,
    /// where the table's mix stops being a guide).
    // plumbing: a weighted sum.
    fn with(&self, [gas, metal]: [f64; 2], metals: f64) -> f64 {
        gas + (metals / self.sun_metals).clamp(0.0, 3.0) * metal
    }
}

/// One erg cm³ a second in W m³.
const ERG_CM3: f64 = 1.0e-13;

/// Bins of turning per mass, kpc km/s, evenly spaced in its logarithm.
const BINS: usize = 28;
const LEAST: f64 = 3.0;
const MOST: f64 = 3.0e5;
/// Steps between two looks at how fast each bin makes stars.
const LOOK: usize = 5;

/// What left the gas in a step: solar masses, and with how much turning.
#[derive(Clone, Copy, PartialEq, Default, Debug)]
pub(crate) struct Left {
    pub msun: f64,
    pub turn: f64,
}

/// What an orbit took from a companion's gas in one step: the share gone from
/// each bin of turning, where all circle at `speed` km/s.
#[derive(Clone, PartialEq, Debug)]
pub struct Taken {
    pub step: usize,
    speed: f64,
    share: [f64; BINS],
}

impl Taken {
    /// The share gone `kpc` out.
    // plumbing: finds the bin.
    pub fn at(&self, kpc: f64) -> f64 {
        let place = m::ln((kpc * self.speed / LEAST).max(1.0)) / m::ln(MOST / LEAST);
        self.share[((place * BINS as f64) as usize).min(BINS - 1)]
    }
}

pub(crate) struct Gas {
    msun: [f64; BINS],
    /// What winds threw out, not yet back.
    out: Left,
    /// The disc's stars, by the turning they were born with.
    stars: [f64; BINS],
    edges: [f64; BINS + 1],
    mid: [f64; BINS],
    /// Share of each bin's gas made into stars a year, when last looked.
    rate: [f64; BINS],
    looked: usize,
    laws: Laws,
}

impl Gas {
    // plumbing: lays out the bins.
    pub fn new() -> Gas {
        let at = |i: f64| LEAST * m::pow(MOST / LEAST, i / BINS as f64);
        Gas {
            msun: [0.0; BINS],
            out: Left::default(),
            stars: [0.0; BINS],
            edges: core::array::from_fn(|i| at(i as f64)),
            mid: core::array::from_fn(|i| at(i as f64 + 0.5)),
            rate: [0.0; BINS],
            looked: 0,
            laws: Laws::held(),
        }
    }

    pub fn total(&self) -> f64 {
        self.msun.iter().sum()
    }

    /// How much all of it turns, each part counted forward.
    // plumbing: a weighted sum.
    pub fn turn(&self) -> f64 {
        self.msun.iter().zip(&self.mid).map(|(a, j)| a * j).sum()
    }

    /// `msun` comes in, turning `each` per mass.
    pub fn land(&mut self, msun: f64, each: f64) {
        spread(&self.laws, &mut self.msun, &self.edges, msun, each);
    }

    /// `msun` of what the winds threw out joins the hot gas round the galaxy,
    /// with its share of the turning it left with.
    // plumbing: takes an even share.
    pub fn gives_back(&mut self, msun: f64) -> Left {
        let share = (msun / self.out.msun.max(1.0e-30)).min(1.0);
        let gone = Left {
            msun: self.out.msun * share,
            turn: self.out.turn * share,
        };
        self.out.msun -= gone.msun;
        self.out.turn -= gone.turn;
        gone
    }

    /// Stars form for `years` at redshift `z`, and winds lift `eta` of gas for
    /// each. Says what was made (its own mass, and the turning of the gas it
    /// came from), and what the winds lifted into the hot gas.
    // plumbing: an implicit step of the rings' law in each bin.
    pub fn form(&mut self, returned: f64, eta: f64, speed: f64, z: f64, years: f64) -> [Left; 2] {
        if self.looked.is_multiple_of(LOOK) {
            let kpc = 1.0 / speed.max(1.0);
            let pc2: [f64; BINS] = core::array::from_fn(|i| {
                let (a, b) = (self.edges[i] * kpc, self.edges[i + 1] * kpc);
                m::PI * (b * b - a * a) * 1.0e6
            });
            let column: [f64; BINS] = core::array::from_fn(|i| self.msun[i] / pc2[i]);
            let old: [f64; BINS] = core::array::from_fn(|i| self.stars[i] / pc2[i]);
            let wide = self.stars_kpc(speed).unwrap_or(1.0);
            let made = self.laws.stars_per_year(&column, &old, wide, z);
            for (i, made) in made.iter().enumerate() {
                self.rate[i] = if self.msun[i] > 0.0 {
                    made * pc2[i] / self.msun[i]
                } else {
                    0.0
                };
            }
        }
        self.looked += 1;
        let (mut made, mut lifted) = (Left::default(), Left::default());
        for i in 0..BINS {
            let left = self.msun[i] / (1.0 + self.rate[i] * years * (1.0 - returned + eta));
            let stars = left * self.rate[i] * years;
            self.msun[i] = left;
            self.stars[i] += (1.0 - returned) * stars;
            for (x, msun) in [(&mut made, stars), (&mut lifted, stars * eta)] {
                x.msun += msun;
                x.turn += msun * self.mid[i];
            }
        }
        [made, lifted]
    }

    /// The orbit pulls at the gas: each bin goes whole where the wind beats
    /// the disc's hold on it, and bit by bit where it lies out of reach. Says
    /// what was taken from where, and how much in all.
    pub fn pushed(&mut self, speed: f64, step: usize, by: &[crate::infall::Push]) -> (Taken, f64) {
        let kpc = 1.0 / speed.max(1.0);
        let pc2 = |i: usize| {
            let (a, b) = (self.edges[i] * kpc, self.edges[i + 1] * kpc);
            m::PI * (b * b - a * a) * 1.0e6
        };
        let gas: [f64; BINS] = core::array::from_fn(|i| self.msun[i] / pc2(i));
        let all: [f64; BINS] = core::array::from_fn(|i| gas[i] + self.stars[i] / pc2(i));
        let holds = self.laws.holds(&gas, &all);
        let wind = by.iter().map(|p| p.wind).fold(0.0, f64::max);
        let share: [f64; BINS] = core::array::from_fn(|i| {
            if wind > holds[i] {
                return 1.0;
            }
            let out = by.iter().filter(|p| self.mid[i] * kpc > p.reach);
            1.0 - out.map(|p| 1.0 - p.gone).product::<f64>()
        });
        let mut msun = 0.0;
        for (gas, share) in self.msun.iter_mut().zip(share) {
            msun += *gas * share;
            *gas *= 1.0 - share;
        }
        (Taken { step, speed, share }, msun)
    }

    /// Winds push hot gas out of the halo.
    // plumbing: adds to what is out.
    pub fn thrown_out(&mut self, gas: Left) {
        self.out.msun += gas.msun;
        self.out.turn += gas.turn;
    }

    /// How wide the cold gas lies: its scale length, kpc.
    pub fn gas_kpc(&self, speed: f64) -> Option<f64> {
        let msun = self.total();
        (msun > 0.0).then(|| self.laws.disc_kpc(self.turn(), msun, speed))
    }

    /// How wide the disc's stars lie: their scale length, kpc.
    pub fn stars_kpc(&self, speed: f64) -> Option<f64> {
        let msun: f64 = self.stars.iter().sum();
        let turn: f64 = self.stars.iter().zip(&self.mid).map(|(a, j)| a * j).sum();
        (msun > 0.0).then(|| self.laws.disc_kpc(turn, msun, speed))
    }

    /// The disc's stars settle: where they are too heavy for what holds them
    /// to stay steady, a bar forms and their middle, the stars that turn
    /// least, becomes bulge until the rest is steady (Croton et al. 2006,
    /// doi:10.1111/j.1365-2966.2005.09675.x). Steady is Efstathiou, Lake and
    /// Negroponte's: the top speed round the disc is `least` of
    /// sqrt(G M / R_d) or more. `held(r)` is the square of the speed (km/s)
    /// that everything but the disc's stars and gas gives at r kpc. Says what left.
    // plumbing: takes the slowest bins one by one.
    pub fn settle(&mut self, speed: f64, least: f64, held: &dyn Fn(f64) -> f64) -> Left {
        let mut gone = Left::default();
        let mut msun: f64 = self.stars.iter().sum();
        let mut turn: f64 = self.stars.iter().zip(&self.mid).map(|(a, j)| a * j).sum();
        // Looked at where a disc's own pull peaks, 2.2 scale lengths out.
        let steady = |this: &Gas, msun: f64, turn: f64| {
            if msun <= 0.0 {
                return true;
            }
            let kpc = this.laws.disc_kpc(turn, msun, speed).max(1.0e-9);
            let own = this.laws.own_speed(msun, kpc);
            let r = 2.2 * kpc;
            let gas: f64 = (this.msun.iter().zip(&this.mid))
                .filter(|(_, j)| **j <= r * speed)
                .map(|(gas, _)| gas)
                .sum();
            let top = m::sqrt(held(r) + crate::galaxy::G_KPC * gas / r + own * own);
            this.laws.steadiness(top, msun, kpc) >= least
        };
        for i in 0..BINS {
            if steady(self, msun, turn) {
                break;
            }
            let (had, j) = (self.stars[i], self.mid[i]);
            // All of this bin, or the share of it that is enough.
            let (mut lo, mut hi) = (0.0, 1.0);
            if steady(self, msun - had, turn - had * j) {
                for _ in 0..20 {
                    let mid = 0.5 * (lo + hi);
                    if steady(self, msun - mid * had, turn - mid * had * j) {
                        hi = mid;
                    } else {
                        lo = mid;
                    }
                }
            }
            let took = hi * had;
            self.stars[i] -= took;
            (msun, turn) = (msun - took, turn - took * j);
            gone.msun += took;
            gone.turn += took * j;
        }
        gone
    }

    /// Something else changed how many stars the disc has: an even share goes.
    // plumbing: scales the bins.
    pub fn now_has_stars(&mut self, msun: f64) {
        let had: f64 = self.stars.iter().sum();
        if had > 0.0 {
            self.stars = self.stars.map(|x| x * msun.max(0.0) / had);
        }
    }

    /// Something else changed how much gas there is in the disc or thrown out
    /// of it: an even share leaves, or more comes turning `each`.
    // plumbing: scales the bins.
    pub fn now_holds(&mut self, msun: f64, thrown: f64, each: f64) {
        let had = self.total();
        if msun > had {
            spread(&self.laws, &mut self.msun, &self.edges, msun - had, each);
        } else if had > 0.0 {
            self.msun = self.msun.map(|x| x * msun / had);
        }
        if thrown > self.out.msun {
            self.out.turn += (thrown - self.out.msun) * each;
        } else if self.out.msun > 0.0 {
            self.out.turn *= thrown / self.out.msun;
        }
        self.out.msun = thrown;
    }
}

/// Spreads `msun` over the bins as an exponential disc turning `each` per mass.
fn spread(laws: &Laws, bins: &mut [f64; BINS], edges: &[f64; BINS + 1], msun: f64, each: f64) {
    if msun > 0.0 {
        for (bin, share) in bins.iter_mut().zip(laws.landed(edges, each.max(LEAST))) {
            *bin += msun * share;
        }
    }
}
