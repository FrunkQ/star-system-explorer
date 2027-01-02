//! Where a system's comets come from, and which are near their star at a
//! date (R4: "belts and small bodies" on the one collapse engine).
//!
//! Three supplies, each worked out from what formation left and where the
//! system is in its galaxy (flow `sse.base.comet-supply`):
//!
//! - **new**: comets of the far cloud whose orbits the galaxy's pull, or a
//!   star that passed, has just sent inward. Each comes once.
//! - **caught**: new ones a giant planet kept, back every few decades.
//! - **handed**: bodies of the scattered disc, passed inward from giant to
//!   giant, back every few years.
//!
//! A supply is a rate. Its comets are drawn a stretch of time at a time from
//! the seed, so one date has the same comets on every device and in any
//! order of asking, and a comet is known by its supply, its stretch, its
//! size class and its number there: `<cloud>/obj:new@<stretch>.<class>.<n>`.
//! Nothing is stored. A comet somebody names is kept by the engine like any
//! other member of its cloud.

use crate::comet::{held, told};
use crate::dust::Planet;
use crate::{resolve_pinned, Host, Member, Pins, Settings};
use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_core::time::Instant;
use sse_core::{Address, Draws, Seed, Stream};
use sse_formation::leftovers::Cloud;
use sse_physics::Law;

const YEAR_S: f64 = sse_core::quantity::consts::JULIAN_YEAR;
/// The stretch of time new comets are drawn in, and the one comets that come
/// back are drawn in for the smallest class (each class up doubles it, as
/// its comets last twice as long).
const NEW_STRETCH_S: i64 = 10 * YEAR_S as i64;
/// A supply's rate is worked out once for this long.
const SEASON_S: i64 = 32_000 * YEAR_S as i64;
const BACK_STRETCH_S: i64 = 500 * YEAR_S as i64;
/// Size classes, each twice the one before, from 1 km across.
const CLASSES: u64 = 7;
/// Most stretches of one class looked back over.
const MOST_STRETCHES: i64 = 20_000;

/// A star that went by, or will: SI, and the date from the universe's origin.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Pass {
    /// Its event's id, or the address of the one a GM wrote.
    pub id: String,
    pub at_s: i64,
    pub distance_m: f64,
    pub speed_m_s: f64,
    pub mass_kg: f64,
}

/// A planet that can throw a comet.
#[derive(Clone, Copy, PartialEq, Debug)]
pub(crate) struct Thrower {
    kg: f64,
    pub(crate) a_m: f64,
}

/// What a system's comets answer to.
pub struct Sky<'a> {
    pub host: Host,
    pub clouds: &'a [Cloud],
    pub planets: &'a [Planet],
    /// What else goes round the star and pulls on a comet with it (another
    /// star): how far out, metres, and its mass, kg.
    pub others: &'a [(f64, f64)],
    /// Everything in the galaxy round about, kg/m³.
    pub nearby_kg_m3: f64,
    pub passes: &'a [Pass],
}

/// How long from one date to another, seconds.
fn since(to_s: i64, from_s: i64) -> f64 {
    Instant::seconds(to_s).since(Instant::seconds(from_s))
}

/// The star and everything on a smaller orbit than `a_m`: what a body there
/// goes round (as `orbits_at` places it).
// plumbing: adds masses
fn inside_kg(sky: &Sky, star_kg: f64, a_m: f64, s: &Settings) -> f64 {
    let planets = (sky.planets.iter()).map(|p| (p.a_au * s.comet.au_m, p.mass_kg));
    let round = planets.chain(sky.others.iter().copied());
    star_kg + round.filter(|x| x.0 < a_m).map(|x| x.1).sum::<f64>()
}

/// How a comet came.
#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Came {
    New,
    Caught,
    Handed,
}

impl Came {
    pub const ALL: [Came; 3] = [Came::New, Came::Caught, Came::Handed];
    pub fn name(self) -> &'static str {
        match self {
            Came::New => "new",
            Came::Caught => "caught",
            Came::Handed => "handed",
        }
    }
    /// How long a stretch of time one key counts in, whole seconds.
    fn stretch_s(self, class: u64) -> i64 {
        match self {
            Came::New => NEW_STRETCH_S,
            _ => BACK_STRETCH_S * (1i64 << class),
        }
    }
    fn is_from(self, cloud: &Cloud) -> bool {
        cloud.around.is_none()
            && match self {
                Came::Handed => cloud.kind == "scattered-disc",
                _ => cloud.kind == "oort",
            }
    }
}

/// Which comet: what its address says.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub struct Key {
    pub came: Came,
    pub stretch: i64,
    pub class: u64,
    pub n: u64,
}

impl Key {
    /// Read from an `obj:` key, `new@<stretch>.<class>.<n>`.
    pub fn parse(key: &str) -> Option<Key> {
        let (came, rest) = key.split_once('@')?;
        let came = Came::ALL.into_iter().find(|c| c.name() == came)?;
        let p: Vec<&str> = rest.split('.').collect();
        let [stretch, class, n] = p[..] else {
            return None;
        };
        let k = Key {
            came,
            stretch: stretch.parse().ok()?,
            class: class.parse().ok().filter(|c| *c < CLASSES)?,
            n: n.parse().ok()?,
        };
        (k.text() == key).then_some(k)
    }
    pub fn text(&self) -> String {
        let Key {
            came,
            stretch,
            class,
            n,
        } = self;
        format!("{}@{stretch}.{class}.{n}", came.name())
    }
}

/// A comet on its way round: its orbit and its time as a comet.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Comet {
    pub address: String,
    pub cloud: String,
    pub came: Came,
    /// The passing star that sent it, by its id; none where the galaxy did,
    /// or a planet.
    pub sent_by: Option<String>,
    pub diameter_km: f64,
    /// Where it comes nearest the star, metres, and its orbit.
    pub nearest_m: f64,
    pub a_m: f64,
    pub e: f64,
    pub i_deg: f64,
    pub node_deg: f64,
    pub peri_deg: f64,
    pub period_s: f64,
    /// The first time it came nearest, and when it is worn away (after its
    /// one visit, for a new one).
    pub first_s: i64,
    pub ends_s: i64,
}

impl Comet {
    /// The times it comes nearest just before or at `at_s`, and after.
    // plumbing: counts whole periods
    pub fn nearest_times(&self, at_s: i64) -> (i64, i64) {
        let k = m::floor(since(at_s, self.first_s) / self.period_s).max(0.0);
        let t = |k: f64| self.first_s.saturating_add((k * self.period_s) as i64);
        if at_s < self.first_s {
            (self.first_s, self.first_s)
        } else {
            (t(k), t(k + 1.0))
        }
    }
    /// How far from the star it is, metres.
    // plumbing: the orbit block, run at a date
    pub fn distance_m(&self, at_s: i64) -> f64 {
        let (last, _) = self.nearest_times(at_s);
        let mean = 2.0 * m::PI * since(at_s, last) / self.period_s;
        sse_physics::run("sse.orbit.kepler_position", &[mean, self.e])
            .ok()
            .and_then(|o| o.get(2).copied())
            .map_or(f64::INFINITY, |x| x * self.a_m)
    }
}

/// How many comets a supply sends, at a date.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Supply {
    pub cloud: String,
    pub came: Came,
    /// Comets over 1 km across in the cloud or disc.
    pub in_cloud: f64,
    /// Coming near the star for the first time, a century.
    pub a_century: f64,
    /// The size of orbit they come from, metres (new and caught).
    pub fill_from_m: Option<f64>,
    /// The star whose passing is sending more than the galaxy is now.
    pub sent_by: Option<String>,
}

struct Laws {
    tide: Law,
    star: Law,
    after: Law,
    new: Law,
    kick: Law,
    caught: Law,
    handed: Law,
    orbit: Law,
    reach: Law,
    wears: Law,
    thrown: Law,
    period: Law,
}

impl Laws {
    fn take() -> Laws {
        Laws {
            tide: held("sse.comet.tide_fills"),
            star: held("sse.comet.star_fills"),
            after: held("sse.comet.fill_after"),
            new: held("sse.comet.new_comets"),
            kick: held("sse.comet.planet_kick"),
            caught: held("sse.comet.caught"),
            handed: held("sse.comet.handed_in"),
            orbit: held("sse.comet.handed_orbit"),
            reach: held("sse.comet.handed_reach"),
            wears: held("sse.comet.wears_away"),
            thrown: held("sse.comet.thrown_out"),
            period: held("sse.orbit.period"),
        }
    }
}

/// A supply over one season: how it comes, its cloud, and which season.
type Season = (Came, *const Cloud, i64);

/// A system's comets, ready to be asked about any date.
pub struct Arrivals<'a> {
    sky: &'a Sky<'a>,
    seed: Seed,
    s: &'a Settings,
    laws: Laws,
    star_kg: f64,
    /// The star and all that goes round it: what the far cloud hangs on.
    all_kg: f64,
    /// Inside this distance a comet's ice wakes: what "near the star" means.
    pub within_m: f64,
    tide_m: f64,
    /// The passes that reached further in than the galaxy does, and how far.
    reached_m: Vec<(&'a Pass, f64)>,
    /// The planet that hands comets in to the star and how far out they fell
    /// to it from, the one that keeps new ones, and the one that stirs the disc.
    pub(crate) hands: Option<(Thrower, f64)>,
    keeper: Option<Thrower>,
    outer: Option<Thrower>,
    latent: f64,
    slope: f64,
    /// The last rate worked out, and which supply and season it was for.
    last_rate: std::cell::Cell<Option<(Season, f64)>>,
}

impl<'a> Arrivals<'a> {
    // plumbing: picks the planets and hands them to the blocks
    pub fn new(seed: Seed, sky: &'a Sky<'a>, s: &'a Settings) -> Arrivals<'a> {
        let laws = Laws::take();
        let star_kg = sky.host.mass_msun * s.comet.m_sun_kg;
        let all_kg = inside_kg(sky, star_kg, f64::INFINITY, s);
        let water = &s.comet.volatiles[0];
        let albedo = s.types.albedo.get("comet").copied().unwrap_or(0.0);
        let within_m = crate::onset_au(
            water,
            albedo,
            &sky.host,
            &s.comet,
            s.comet.onset_insolation_share,
        ) * s.comet.au_m;
        let latent = crate::comet::latent_awake_j_kg(water, &s.comet);
        let least = s.dust.as_ref().map_or(1.0, |d| d.scatterer_safronov);
        let mut throwers: Vec<Thrower> = (sky.planets.iter())
            .filter(|p| crate::dust::throws(p, star_kg, s.comet.au_m, least))
            .map(|p| Thrower {
                kg: p.mass_kg,
                a_m: p.a_au * s.comet.au_m,
            })
            .collect();
        throwers.sort_by(|a, b| a.a_m.total_cmp(&b.a_m));
        // The planets take a comet of the cloud where one pass outweighs its hold on the star.
        let hold = sky
            .clouds
            .iter()
            .filter(|c| Came::New.is_from(c))
            .map(|c| 1.0 / (m::sqrt(c.a_min_au * c.a_max_au) * s.comet.au_m))
            .fold(f64::INFINITY, f64::min);
        let barrier_m = throwers
            .iter()
            .filter_map(|p| laws.kick.run_vec(&[p.kg, star_kg, p.a_m]).ok())
            .filter(|k| k[0] > hold)
            .map(|k| k[1])
            .fold(within_m, f64::max);
        // Each planet passes comets down to the next. The one that first sends
        // them in where their ice wakes is the one whose orbits they come on:
        // those a nearer planet takes on after that are soon burnt away.
        let disc_m = (sky.clouds.iter())
            .find(|c| Came::Handed.is_from(c))
            .map(|c| m::sqrt(c.a_min_au * c.a_max_au) * s.comet.au_m);
        let falls = |i: usize| {
            let from = throwers.get(i + 1).map(|p| p.a_m).or(disc_m);
            (throwers[i], from.unwrap_or(0.0).max(throwers[i].a_m))
        };
        let hands = (0..throwers.len())
            .rev()
            .map(falls)
            .find(|(p, from)| told(&laws.reach, &[p.a_m, *from]) < within_m)
            .or_else(|| (!throwers.is_empty()).then(|| falls(0)));
        let tide_m = told(&laws.tide, &[all_kg, barrier_m, sky.nearby_kg_m3]);
        let reached_m = (sky.passes.iter())
            .map(|p| {
                let x = [all_kg, barrier_m, p.distance_m, p.speed_m_s, p.mass_kg];
                (p, told(&laws.star, &x))
            })
            .filter(|(_, a)| *a > 0.0 && *a < tide_m)
            .collect();
        Arrivals {
            sky,
            seed,
            s,
            star_kg,
            all_kg,
            within_m,
            tide_m,
            reached_m,
            hands,
            keeper: throwers
                .iter()
                .copied()
                .max_by(|a, b| a.kg.total_cmp(&b.kg)),
            outer: throwers.last().copied(),
            latent,
            slope: sse_physics::setting("sse.leftovers.rank_weight", "size_slope").unwrap_or(2.5),
            laws,
            last_rate: std::cell::Cell::new(None),
        }
    }

    /// The smallest orbit comets come from at `at_s`, and the star that made it so.
    // plumbing: tries each pass through its block
    fn fill_from(&self, at_s: i64) -> (f64, Option<&'a Pass>) {
        let mut best = (self.tide_m, None);
        for (p, reached) in &self.reached_m {
            let gone = since(at_s, p.at_s);
            if gone <= 0.0 {
                continue;
            }
            let a = told(
                &self.laws.after,
                &[self.tide_m, *reached, gone, self.all_kg],
            );
            if a > 0.0 && a < best.0 {
                best = (a, Some(*p));
            }
        }
        best
    }

    /// New arrivals a second from one cloud, every comet over 1 km.
    // plumbing: chooses the block for the supply
    fn rate(&self, came: Came, cloud: &Cloud, at_s: i64) -> f64 {
        let au = self.s.comet.au_m;
        // A planet can only keep a comet that comes in as far as its own path.
        let new = |nearest_m: f64| {
            told(
                &self.laws.new,
                &[
                    cloud.over_1km,
                    cloud.a_min_au * au,
                    cloud.a_max_au * au,
                    self.fill_from(at_s).0,
                    nearest_m,
                    self.all_kg,
                ],
            )
        };
        match came {
            Came::New => new(self.within_m),
            Came::Caught => self.keeper.map_or(0.0, |p| {
                new(self.within_m.min(p.a_m)) * told(&self.laws.caught, &[p.kg, self.star_kg])
            }),
            Came::Handed => self.outer.map_or(0.0, |p| {
                let age_s = self.sky.host.age_s();
                told(
                    &self.laws.handed,
                    &[cloud.over_1km, p.kg, self.star_kg, p.a_m, age_s],
                )
            }),
        }
    }

    /// The passes that stir the cloud deeper than the galaxy does, and how
    /// small an orbit each reaches.
    pub fn stirred_by(&self) -> &[(&'a Pass, f64)] {
        &self.reached_m
    }

    /// Every supply there is, at a date.
    pub fn supplies(&self, at_s: i64) -> Vec<Supply> {
        let mut out = vec![];
        for c in self.sky.clouds {
            for came in Came::ALL.into_iter().filter(|k| k.is_from(c)) {
                let rate = self.rate(came, c, at_s);
                let from = (came != Came::Handed).then(|| self.fill_from(at_s));
                out.push(Supply {
                    cloud: c.address.to_string(),
                    came,
                    in_cloud: c.over_1km,
                    a_century: rate * 100.0 * YEAR_S,
                    fill_from_m: from.as_ref().map(|f| f.0),
                    sent_by: from.and_then(|f| f.1).map(|p| p.id.clone()),
                });
            }
        }
        out
    }

    /// The share of comets over 1 km that are of a size class.
    // plumbing: the size law over one doubling
    fn class_share(&self, class: u64) -> f64 {
        let over = |k: u64| m::pow((1u64 << k) as f64, -self.slope);
        over(class) - over(class + 1)
    }

    fn draws(&self, cloud: &Cloud, name: &str) -> Draws {
        Draws::new(
            self.seed,
            cloud.address.clone(),
            Stream::new(name).expect("valid"),
        )
    }

    /// New arrivals a second over the stretch of time a key names. Taken once for a whole season, far shorter than a
    /// comet takes to fall from the far cloud, and remembered for the next stretch of the same season.
    // plumbing: picks the date the blocks are run at
    fn rate_in(&self, cloud: &Cloud, k: Key) -> f64 {
        let mid = (k.stretch).saturating_mul(k.came.stretch_s(k.class));
        let season = mid.div_euclid(SEASON_S);
        let is = (k.came, std::ptr::from_ref(cloud), season);
        if let Some((_, rate)) = self.last_rate.get().filter(|(was, _)| *was == is) {
            return rate;
        }
        let at = (season.saturating_mul(SEASON_S)).saturating_add(SEASON_S / 2);
        let rate = self.rate(k.came, cloud, at);
        self.last_rate.set(Some((is, rate)));
        rate
    }

    /// What says how many comets come from a cloud by one road.
    fn counts(&self, cloud: &Cloud, came: Came) -> Draws {
        self.draws(cloud, &format!("small.arrivals.{}.v1", came.name()))
    }

    /// How many comets of a class a stretch of time brings.
    fn count(&self, d: &Draws, cloud: &Cloud, k: Key) -> u64 {
        let long = k.came.stretch_s(k.class);
        let mean = self.rate_in(cloud, k) * long as f64 * self.class_share(k.class);
        d.poisson(((k.stretch as u64) << 3) | k.class, mean)
    }

    /// How many of the smallest class a run of stretches brings, and how many
    /// the supply says they should.
    #[cfg(test)]
    pub fn tally(&self, c: &Cloud, came: Came, run: std::ops::Range<i64>) -> (u64, f64) {
        let long = came.stretch_s(0);
        let (mut found, mut due) = (0, 0.0);
        for stretch in run {
            let k = Key {
                came,
                stretch,
                class: 0,
                n: 0,
            };
            found += self.count(&self.counts(c, came), c, k);
            due += self.rate(came, c, stretch * long) * long as f64 * self.class_share(0);
        }
        (found, due)
    }

    /// The comet a key names, whether or not it is near the star now.
    /// None where its stretch of time brings no such comet.
    pub fn find(&self, cloud: &Cloud, k: Key) -> Option<Comet> {
        (k.came.is_from(cloud)
            && k.stretch >= 0
            && k.n < self.count(&self.counts(cloud, k.came), cloud, k))
        .then(|| self.draw(cloud, k))
        .flatten()
    }

    // plumbing: the draws of one comet's orbit and size; its laws are blocks
    pub(crate) fn draw(&self, cloud: &Cloud, k: Key) -> Option<Comet> {
        let address = cloud.address.child_key("obj", &k.text()).ok()?;
        let d = Draws::new(
            self.seed,
            address.clone(),
            Stream::new("small.arrival.v1").expect("valid"),
        );
        let long = k.came.stretch_s(k.class);
        let first =
            (k.stretch.saturating_mul(long)).saturating_add((d.unit(0) * long as f64) as i64);
        let (big, small) = (
            m::pow((1u64 << k.class) as f64, -self.slope),
            m::pow((2u64 << k.class) as f64, -self.slope),
        );
        let diameter_km = m::pow(big - (big - small) * d.unit(1), -1.0 / self.slope);
        // A star's nearest reach is its own face; a comet that meets it is not seen again.
        let in_to = match k.came {
            Came::Caught => self.keeper.map_or(0.0, |p| p.a_m).min(self.within_m),
            Came::Handed => self.hands.map_or(0.0, |(p, _)| p.a_m).min(self.within_m),
            _ => self.within_m,
        };
        let nearest = (in_to * d.unit(2)).max(0.002 * in_to);
        let (fill, star) = self.fill_from(first);
        let au = self.s.comet.au_m;
        let any_way = |u: f64| m::acos(1.0 - 2.0 * u) * 180.0 / m::PI;
        let (a_m, e, i_deg) = match k.came {
            Came::New => {
                let (lo, hi) = (
                    fill.max(cloud.a_min_au * au),
                    (cloud.a_max_au * au).max(fill),
                );
                let (x, y) = (1.0, m::pow(hi / lo, -2.5));
                let a = lo * m::pow(x - (x - y) * d.unit(3), -1.0 / 2.5);
                (a, 1.0 - nearest / a, any_way(d.unit(4)))
            }
            Came::Caught => {
                let p = self.keeper?;
                let widest = sse_physics::setting("sse.comet.caught", "widest").ok()?;
                let a = (p.a_m * widest * m::sqrt(d.unit(3))).max(0.5 * (p.a_m + nearest));
                (a, 1.0 - nearest / a, any_way(d.unit(4)))
            }
            Came::Handed => {
                let (p, from) = self.hands?;
                let o = (self.laws.orbit)
                    .run_vec(&[p.a_m, from, nearest, d.unit(20)])
                    .ok()?;
                let i = self.s.comet.handed_tilt_deg * m::sqrt(-2.0 * m::ln(1.0 - d.unit(4)));
                (o[0], o[1], i.min(180.0))
            }
        };
        let nearest = a_m * (1.0 - e);
        let inside = inside_kg(self.sky, self.star_kg, a_m, self.s);
        let period_s = told(&self.laws.period, &[a_m, inside]);
        let ends = match k.came {
            Came::New => 2.0 * YEAR_S.max(self.visit_s()),
            came => {
                let worn = self.rounds(cloud, nearest, e, diameter_km);
                worn.min(self.stays(came, a_m)) * period_s
            }
        };
        let sent = (k.came != Came::Handed).then_some(star).flatten();
        Some(Comet {
            address: address.to_string(),
            cloud: cloud.address.to_string(),
            came: k.came,
            sent_by: sent.map(|p| p.id.clone()),
            diameter_km,
            nearest_m: nearest,
            a_m,
            e,
            i_deg,
            node_deg: 360.0 * d.unit(5),
            peri_deg: 360.0 * d.unit(6),
            period_s,
            first_s: first,
            ends_s: first.saturating_add(ends as i64),
        })
    }

    /// How long a comet takes to fall from where its ice wakes to the star.
    // plumbing: the period of an orbit that just reaches so far, halved
    fn visit_s(&self) -> f64 {
        told(&self.laws.period, &[self.within_m, self.star_kg])
    }

    /// Times round before a comet is gone.
    fn rounds(&self, cloud: &Cloud, nearest_m: f64, e: f64, d_km: f64) -> f64 {
        let (ice, density) = stuff(cloud, self.s);
        self.laws
            .wears
            .run_vec(&[
                self.sky.host.luminosity_lsun * self.s.comet.l_sun_w,
                self.star_kg,
                nearest_m,
                e,
                self.s.comet.active_fraction,
                self.latent,
                ice,
                density,
                d_km * 500.0,
            ])
            .ok()
            .and_then(|o| o.get(1).copied())
            .filter(|n| n.is_finite())
            .unwrap_or(0.0)
    }

    /// Times round before the planet whose orbits it is on throws it out.
    fn stays(&self, came: Came, a_m: f64) -> f64 {
        let whose = match came {
            Came::Caught => self.keeper,
            _ => self.hands.map(|h| h.0),
        };
        whose.map_or(f64::INFINITY, |p| {
            told(&self.laws.thrown, &[p.kg, self.star_kg, p.a_m, a_m])
        })
    }

    /// The comets alive at `at_s` that are inside where their ice wakes, or
    /// come nearest within `ahead_s`: at most `most` of each from each supply,
    /// the easiest to see first.
    // plumbing: walks the stretches of time a comet alive now can be from
    pub fn near(&self, at_s: i64, ahead_s: i64, most: usize) -> Vec<Comet> {
        let mut out: Vec<Comet> = vec![];
        for c in self.sky.clouds {
            for came in Came::ALL.into_iter().filter(|k| k.is_from(c)) {
                let counts = self.counts(c, came);
                // The biggest first: once there are plenty, smaller ones add nothing.
                for class in (0..CLASSES).rev() {
                    let long = came.stretch_s(class);
                    let back = match came {
                        Came::New => self.visit_s(),
                        _ => self.longest_s(c, came, class),
                    };
                    let last = at_s.saturating_add(ahead_s).div_euclid(long);
                    let first = (at_s.saturating_sub(back as i64).div_euclid(long))
                        .max(last - MOST_STRETCHES)
                        .max(0);
                    let mut of_class = 0;
                    for stretch in first..=last {
                        let k = Key {
                            came,
                            stretch,
                            class,
                            n: 0,
                        };
                        for n in 0..self.count(&counts, c, k) {
                            let Some(x) = self.draw(c, Key { n, ..k }) else {
                                continue;
                            };
                            if self.shows(&x, at_s, ahead_s) {
                                out.push(x);
                                of_class += 1;
                            }
                        }
                    }
                    if of_class >= most {
                        break;
                    }
                }
            }
        }
        let mut out: Vec<(f64, Comet)> =
            (out.into_iter()).map(|x| (x.distance_m(at_s), x)).collect();
        // The easiest to see first: big, and near the star.
        let shows = |(r, x): &(f64, Comet)| x.diameter_km / (r * r).max(1.0);
        out.sort_by(|a, b| {
            (shows(b).total_cmp(&shows(a))).then_with(|| a.1.address.cmp(&b.1.address))
        });
        // Those here now before those still to come, `most` of each of both from each supply, so
        // that the many that come back never crowd out the few that are new.
        let (here, due): (Vec<_>, Vec<_>) = out.into_iter().partition(|(r, _)| *r <= self.within_m);
        let firsts = |v: Vec<(f64, Comet)>| {
            let mut had = [0; Came::ALL.len()];
            (v.into_iter().map(|x| x.1))
                .filter(|x| {
                    let n = &mut had[x.came as usize];
                    *n += 1;
                    *n <= most
                })
                .collect::<Vec<Comet>>()
        };
        let mut all = firsts(here);
        all.extend(firsts(due));
        all
    }

    /// Longer than any comet of a class lasts.
    fn longest_s(&self, c: &Cloud, came: Came, class: u64) -> f64 {
        let a = match came {
            Came::Caught => self.keeper.map_or(0.0, |p| {
                p.a_m * sse_physics::setting("sse.comet.caught", "widest").unwrap_or(1.0)
            }),
            _ => (self.hands).map_or(0.0, |(p, from)| 0.5 * (from + p.a_m.min(self.within_m))),
        };
        let km = (2u64 << class) as f64;
        told(&self.laws.period, &[a, self.star_kg]) * self.rounds(c, self.within_m, 1.0, km)
    }

    fn shows(&self, x: &Comet, at_s: i64, ahead_s: i64) -> bool {
        if at_s > x.ends_s || at_s.saturating_add(ahead_s) < x.first_s {
            return false;
        }
        let (_, next) = x.nearest_times(at_s);
        let comes = next <= x.ends_s && next >= at_s && next - at_s <= ahead_s;
        comes || (at_s >= x.first_s - self.visit_s() as i64 && x.distance_m(at_s) <= self.within_m)
    }

    /// The comet as a whole body: what it is made of, its shape and its spin,
    /// from its cloud's own stuff.
    pub fn member(&self, cloud: &Cloud, x: &Comet, at_s: i64) -> Option<Member> {
        let address: Address = x.address.parse().ok()?;
        let au = self.s.comet.au_m;
        let kg = crate::mass_for_diameter(cloud, x.diameter_km, self.s);
        let field = crate::made_field(cloud, address, "made-comet", x.a_m / au, kg);
        let pins = Pins {
            e: Some(x.e),
            ..Pins::default()
        };
        let mut b = resolve_pinned(
            &self.seed,
            &field,
            1,
            &self.sky.host,
            None,
            None,
            self.s,
            &pins,
        );
        b.address = x.address.clone();
        b.cloud = x.cloud.clone();
        b.orbit.e = x.e;
        b.orbit.i_deg = x.i_deg;
        b.orbit.node_deg = x.node_deg;
        b.orbit.peri_deg = x.peri_deg;
        let (last, _) = x.nearest_times(at_s);
        b.orbit.mean_anomaly_deg = 360.0 * (since(at_s, last) / x.period_s);
        b.place = b.orbit.place();
        Some(b)
    }
}

/// A cloud's ice, as a share of its mass, and how dense its bodies are.
// plumbing: a mass over a ball's volume
fn stuff(cloud: &Cloud, s: &Settings) -> (f64, f64) {
    let all: f64 = cloud.solid.iter().map(|x| *x as f64).sum();
    let ice: f64 = cloud.solid[3..].iter().map(|x| *x as f64).sum();
    let kg = crate::mass_for_diameter(cloud, 1.0, s);
    (
        if all > 0.0 { ice / all } else { 0.0 },
        kg / (m::PI / 6.0 * 1e9),
    )
}
