//! AM1: one galaxy's own books, mass and turning together (design
//! SSE4-angular-momentum-account-design, sections 4 and 5). Read only: no
//! galaxy changes by them yet.
//!
//! Matter comes in from the web, loose or on the orbit of a smaller galaxy,
//! and from then on it only changes hands: dark halo, hot gas, cold gas,
//! disc stars, bulge, remains, gas thrown out. Every handover is one line
//! that carries its share of its giver's turning with it, and what an orbit
//! loses to drag goes to what dragged on it. So the entries always add up
//! to what fell in, in all three directions, at any date.
//!
//! The mass that moves is the galaxy's own history's ([`Moves`], written as
//! `galaxy.rs` steps it) and each companion's own path. What is new here is
//! only where the turning goes.

use crate::cosmology::Cosmology;
use crate::feed::{Arrival, Fed, Member};
use crate::galaxy::GalaxyParams;
use crate::haloes::Halo;
use crate::infall::kms;
use crate::tails::{add, cross, dot, unit};
use sse_core::math as m;
use sse_core::order::Order as _;
use sse_core::Address;
use sse_resolve::books::{Account, Books, Counter, Transfer};
use std::collections::BTreeMap;

/// The stocks: all matter, and turning along each axis of the halo's frame.
pub const STOCKS: [&str; 4] = [crate::accounts::MATTER, "turn.x", "turn.y", "turn.z"];
/// What one unit of turning stands for, solar masses x kpc x km/s.
pub const UNIT_TURN: f64 = 1.0e5;

/// The pools of a galaxy, in the order their books are kept.
pub const POOLS: [&str; 8] = [
    "web", "halo", "hot", "gas", "disc", "bulge", "remains", "out",
];
const WEB: usize = 0;
const HALO: usize = 1;
const HOT: usize = 2;
const GAS: usize = 3;
const DISC: usize = 4;
const BULGE: usize = 5;
const REMAINS: usize = 6;
const OUT: usize = 7;

/// A way matter moves inside a galaxy as its history is stepped.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Way {
    /// Gas thrown out before joins the hot gas again.
    FallsBack,
    /// Loose matter falls in, dark and gas.
    Loose,
    /// Gas that would have come with it stays outside a halo too small to
    /// pull it in, and falls in later.
    Waits,
    Enters,
    /// Hot gas cools onto the disc.
    Cools,
    /// Gas turns to disc stars.
    Forms,
    /// The middle of a disc too heavy to be steady becomes bulge.
    Settles,
    /// Winds lift gas into the hot gas.
    Blown,
    /// Winds push hot gas out of the halo.
    Driven,
    /// A merger scatters disc stars into the bulge.
    Stirred,
    /// An authored merger's stars, which came on no orbit.
    Inked,
    /// A merger's burst turns gas to bulge stars.
    Bursts,
    /// Gas a burst's stars shed again, which the history does not keep.
    Spent,
}

/// The ways that run all the time, bundled between dates.
const STEADY: [Way; 9] = [
    Way::FallsBack,
    Way::Loose,
    Way::Waits,
    Way::Enters,
    Way::Cools,
    Way::Forms,
    Way::Blown,
    Way::Driven,
    Way::Settles,
];

/// What moved between a galaxy's pools, in date order, solar masses.
#[derive(Clone, PartialEq, Debug, Default)]
pub struct Moves {
    /// Date, way, solar masses, and how much that matter turns over what the
    /// pool it leaves does.
    list: Vec<(f64, Way, f64, f64)>,
    /// The dates of the galaxy's own history points.
    dates: Vec<f64>,
    steady: [f64; 9],
    /// The same, each times how much that gas turned over the whole gas's.
    over: [f64; 9],
}

impl Moves {
    // plumbing: adds up a step's flow until the next date.
    pub fn add(&mut self, way: Way, msun: f64) {
        let i = STEADY.iter().position(|w| *w == way);
        self.steady[i.expect("a steady flow")] += msun;
    }

    /// Gas leaves the disc from where stars form.
    // plumbing: adds up a step's flow until the next date.
    pub fn from_disc(&mut self, way: Way, msun: f64, over: f64) {
        let i = STEADY.iter().position(|w| *w == way);
        self.over[i.expect("a steady flow")] += msun * over;
        self.add(way, msun);
    }

    fn flush(&mut self, t: f64) {
        let over = std::mem::take(&mut self.over);
        let sums = std::mem::take(&mut self.steady).into_iter().zip(over);
        for (way, (sum, over)) in STEADY.into_iter().zip(sums) {
            if sum > 0.0 {
                let over = if over > 0.0 { over / sum } else { 1.0 };
                self.list.push((t, way, sum, over));
            }
        }
    }

    /// Things that happen at once at `t`, in this order.
    pub fn at(&mut self, t: f64, happened: &[(Way, f64)]) {
        self.flush(t);
        let some = happened.iter().filter(|h| h.1 > 0.0);
        self.list
            .extend(some.map(|(way, msun)| (t, *way, *msun, 1.0)));
    }

    /// A point of the galaxy's history.
    pub fn date(&mut self, t: f64) {
        self.flush(t);
        self.dates.push(t);
    }
}

/// What a pool holds: matter and turning, whole units.
pub type Held = [i64; 4];

/// The pools at one date.
#[derive(Clone, PartialEq, Debug)]
pub struct Row {
    /// On the galaxy's clock, as its history.
    pub t: f64,
    pub pools: [Held; POOLS.len()],
    /// All its companions still on their orbits, with their own spin.
    pub orbits: Held,
    /// The disc stars' turning with every star's counted forward, so two
    /// discs turning opposite ways do not read as none (units of turning).
    pub disc_gross: f64,
}

/// What one companion brought, by its member's place in the tree.
#[derive(Clone, PartialEq, Debug)]
pub struct Brought {
    pub from: String,
    pub t: f64,
    /// Its mass over the host's.
    pub share: f64,
    /// Its orbit as it fell in, and its own spin (units).
    pub orbit: Held,
    pub own: [i64; 3],
    /// What of it reached the galaxy's middle with its stars and gas (units,
    /// size).
    pub arrived: f64,
    /// Matter its stars and gas came to beyond what it held (units): nothing,
    /// or its own galaxy grew on after it fell in.
    pub beyond: i64,
    /// How far it tipped the galaxy's disc over, degrees: on each of its
    /// passes in turn, and since the last of them.
    pub tips_deg: Vec<f64>,
}

/// A galaxy's books, read at each point of its history.
#[derive(Clone, PartialEq, Debug)]
pub struct Turning {
    pub rows: Vec<Row>,
    pub brought: Vec<Brought>,
}

impl Turning {
    /// The way the disc leans through time: where the turning of its stars and
    /// its cold gas points.
    // plumbing: reads the rows.
    pub fn axis(&self) -> crate::axis::Axis {
        let lies = |r: &Row| {
            let j = whole_disc(&r.pools);
            (size(j) > 0.0).then(|| (r.t, unit(j)))
        };
        crate::axis::Axis(self.rows.iter().filter_map(lies).collect())
    }

    /// How much its disc turns now, stars and cold gas together, per mass
    /// (kpc km/s), and which way.
    // plumbing: reads the last row.
    pub fn disc_turns(&self) -> [f64; 3] {
        let Some(r) = self.rows.last() else {
            return [0.0; 3];
        };
        let holds = (r.pools[DISC][0] + r.pools[GAS][0]).max(1) as f64;
        whole_disc(&r.pools).map(|j| j * UNIT_TURN / (holds * crate::accounts::UNIT_MSUN))
    }

    /// How much gas that cools onto the disc turns per mass (kpc km/s) at
    /// each date (`landing::Laws::cools`).
    // plumbing: reads the rows.
    pub fn hot_turns(&self) -> Vec<(f64, f64)> {
        let laws = crate::landing::Laws::held();
        let each = |r: &Row| laws.cools(each_turns(&r.pools[HOT]));
        self.rows.iter().map(|r| (r.t, each(r))).collect()
    }
}

/// The length of an arrow.
// plumbing: Pythagoras.
fn size(v: [f64; 3]) -> f64 {
    m::sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])
}

/// How much matter turns per mass, kpc km/s.
fn each_turns(h: &Held) -> f64 {
    turn_of(h) * UNIT_TURN / (h[0].max(1) as f64 * crate::accounts::UNIT_MSUN)
}

/// The size of a pool's turning, units.
pub fn turn_of(h: &Held) -> f64 {
    size([h[1] as f64, h[2] as f64, h[3] as f64])
}

/// The turning of a galaxy's stars and cold gas together, units.
// plumbing: a sum.
fn whole_disc(pools: &[Held]) -> [f64; 3] {
    [1, 2, 3].map(|q| (pools[DISC][q] + pools[GAS][q]) as f64)
}

pub(crate) struct Laws {
    pair: sse_physics::Law,
    spin: sse_physics::Law,
    twist: sse_physics::Law,
    sun: f64,
}

impl Laws {
    pub fn new() -> Laws {
        let law = |id| sse_physics::law(id).unwrap_or_else(|e| panic!("{e}"));
        Laws {
            pair: law("sse.galaxy.pair_turning"),
            spin: law("sse.galaxy.halo_spin"),
            twist: law("sse.galaxy.companion_twist"),
            sun: sse_physics::constant_or_base("M_sun").expect("the sheet has M_sun"),
        }
    }

    /// How much matter turns in a halo of this spin, per mass, kpc km/s.
    // plumbing: the spin law the other way round, for it is linear.
    pub fn halo_turns(&self, spin: f64, edge: f64, speed: f64) -> f64 {
        let one = self.spin.run1(&[1.0, 1.0, edge, speed]);
        spin / one.unwrap_or_else(|e| panic!("{e}"))
    }

    /// The turning of a companion about the middle it shares with its host,
    /// solar masses x kpc x km/s.
    pub fn orbit(&self, msun: f64, host: f64, (x, v): crate::infall::Motion) -> [f64; 3] {
        let sweep = [
            x[1] * v[2] - x[2] * v[1],
            x[2] * v[0] - x[0] * v[2],
            x[0] * v[1] - x[1] * v[0],
        ];
        // The law is even in its units, so it runs on suns and kpc as they are.
        let each = self
            .pair
            .run1(&[msun, host, 1.0 / kms()])
            .unwrap_or_else(|e| panic!("{e}"));
        sweep.map(|s| s * each)
    }
}

impl Laws {
    /// Where a disc's turning points (`j`, units) once a companion of `msun`
    /// has gone along `path` (Gyr spent near each place, kpc): the twist only
    /// swings it round, and makes it no longer or shorter. The disc holds
    /// `disc` solar masses over a scale length of `rd` kpc.
    // plumbing: the block's twist, with its direction and units.
    pub fn tipped(
        &self,
        j: [f64; 3],
        msun: f64,
        (disc, rd): (f64, f64),
        path: &[Near],
    ) -> [f64; 3] {
        let long = size(j);
        if long <= 0.0 || rd <= 0.0 || path.is_empty() {
            return j;
        }
        let up = unit(j);
        let (sun, kpc) = (self.sun, crate::landing::KPC);
        let far: Vec<f64> = path.iter().map(|p| size(p.1).max(1.0e-6)).collect();
        let over: Vec<f64> = (path.iter().zip(&far))
            .map(|(p, r)| (dot(p.1, up) / r).clamp(-1.0, 1.0))
            .collect();
        let at: Vec<f64> = far.iter().map(|r| r * kpc).collect();
        let mut twist = vec![0.0; path.len()];
        self.twist
            .run_many(
                &[&[msun * sun], &[disc * sun], &[rd * kpc], &at, &over],
                &mut twist,
            )
            .unwrap_or_else(|e| panic!("{e}"));
        let mut push = [0.0; 3];
        for ((p, r), t) in path.iter().zip(&far).zip(&twist) {
            let aside = cross(p.1.map(|x| x / r), up);
            if size(aside) > 1.0e-9 {
                push = add(push, unit(aside), t * p.0 * crate::patch::GYR_S);
            }
        }
        let push = push.map(|x| x / (sun * kpc * 1000.0 * UNIT_TURN));
        let by = size(push);
        if by <= 0.0 {
            return j;
        }
        let round = (by / long).min(0.5 * m::PI);
        let (c, s) = (m::cos(round), m::sin(round));
        [0, 1, 2].map(|q| j[q] * c + push[q] / by * long * s)
    }
}

/// Gyr spent near a place, and that place, kpc.
pub(crate) type Near = (f64, [f64; 3]);

/// The books as they are kept: what each account holds, and the lines
/// themselves where somebody asked for them.
struct Ledger {
    held: Vec<Held>,
    gross: f64,
    lines: Option<(Vec<Account>, Books)>,
}

impl Ledger {
    /// One line: `matter` and `turn` from one account to another.
    // plumbing: writes a transfer.
    fn post(&mut self, t: f64, flow: &str, from: usize, to: usize, amounts: Held) {
        let had = self.held[from];
        let turned = turn_of(&had);
        for (q, n) in amounts.into_iter().enumerate() {
            self.held[from][q] -= n;
            self.held[to][q] += n;
        }
        if from == DISC && turned > 0.0 {
            // What leaves takes this share of the disc's turning.
            self.gross *= 1.0 - (turn_of(&amounts) / turned).min(1.0);
        }
        if to == DISC {
            self.gross += turn_of(&amounts);
        }
        if let Some((names, books)) = self.lines.as_mut() {
            let stocks = STOCKS.iter().zip(amounts);
            let line = Transfer {
                at_s: at_s(t),
                flow: flow.into(),
                from: names[from].clone(),
                to: names[to].clone(),
                amounts: stocks.map(|(s, n)| (s.to_string(), n)).collect(),
            };
            books.post(line).expect("two different ends");
        }
    }

    /// Hand over matter with its share of the giver's turning; what it does
    /// not have it cannot give. Says what went.
    fn hand(&mut self, t: f64, flow: &str, from: usize, to: usize, matter: i64) -> Held {
        self.hand_turning(t, flow, from, to, matter, 1.0)
    }

    /// The same, of matter turning `over` times as much as the giver's whole.
    fn hand_turning(
        &mut self,
        t: f64,
        flow: &str,
        from: usize,
        to: usize,
        matter: i64,
        over: f64,
    ) -> Held {
        let had = self.held[from];
        let n = matter.clamp(0, had[0].max(0));
        if n == 0 {
            return [0; 4];
        }
        let part = (n as f64 / had[0] as f64 * over).min(1.0);
        let share = |q: i64| {
            if over == 1.0 {
                (i128::from(q) * i128::from(n) / i128::from(had[0])) as i64
            } else {
                m::round(q as f64 * part) as i64
            }
        };
        let went = [n, share(had[1]), share(had[2]), share(had[3])];
        self.post(t, flow, from, to, went);
        went
    }
}

/// The galaxy's clock in whole seconds.
fn at_s(t: f64) -> i64 {
    m::round(t * crate::patch::GYR_S) as i64
}

fn units(msun: f64) -> i64 {
    m::round(msun / crate::accounts::UNIT_MSUN) as i64
}

/// A companion while its books are open.
struct Body<'a> {
    member: &'a Member,
    orbit: usize,
    own: usize,
    /// Its dark matter (and what else no star or cold gas accounts for).
    dark: f64,
    bound: f64,
    told: Brought,
    /// What left it so far, its stars and gas and its dark matter, counted
    /// in whole units.
    count: [Counter; 2],
    /// How it swung the way the disc points: the date, and the change.
    tips: Vec<(f64, [f64; 3])>,
}

enum What<'a> {
    /// A companion falls in, or stands at a point of its track.
    Falls(usize),
    Slice(usize, usize),
    Arrives(usize, &'a Arrival),
    /// One too light to follow joins the halo as it falls in.
    Swept(&'a crate::feed::Light),
    /// Nothing holds it together any more.
    Ends(usize),
    Moves(Way, f64, f64),
    Row,
}

/// Keep a fed galaxy's books from what was recorded as it grew.
pub fn of(c: &Cosmology, gp: &GalaxyParams, host: &Halo, fed: &Fed) -> Turning {
    keep(c, gp, host, fed, false).expect("no lines asked for").0
}

/// The same, with every line written out, under the names of the level rows.
pub fn books(
    c: &Cosmology,
    gp: &GalaxyParams,
    host: &Halo,
    fed: &Fed,
) -> Result<(Turning, Books), String> {
    keep(c, gp, host, fed, true).map(|(t, b)| (t, b.unwrap_or_default()))
}

// plumbing: puts what happened in date order and writes each as its line.
fn keep(
    c: &Cosmology,
    gp: &GalaxyParams,
    host: &Halo,
    fed: &Fed,
    write: bool,
) -> Result<(Turning, Option<Books>), String> {
    let laws = Laws::new();
    let discs = crate::landing::Laws::held();
    let none = Moves::default();
    let moves = fed.galaxy.assembled.as_ref().map_or(&none, |a| &a.moves);
    let gas_share = c.p.omega_b / c.p.omega_m;
    let mut names = vec![];
    let whole: Address = host.address.parse().map_err(|e| format!("{e:?}"))?;
    if write {
        names.extend(POOLS.iter().map(|p| Account::new(&whole, p)));
    }
    let mut ledger = Ledger {
        held: vec![[0; 4]; POOLS.len() + 2 * fed.members.len()],
        gross: 0.0,
        lines: None,
    };
    // The web gives all the galaxy ever holds, and starts with just that.
    let mut bodies: Vec<Body> = vec![];
    let mut all: Vec<(f64, u8, What)> = vec![];
    let mut places = BTreeMap::new();
    for (i, mb) in fed.members.iter().enumerate() {
        let from = &mb.progenitor.address;
        places.insert(from.as_str(), i);
        let orbit = POOLS.len() + 2 * i;
        if write {
            let at: Address = from.parse().map_err(|e| format!("{e:?}"))?;
            names.push(Account::new(&at, ""));
            names.push(Account::new(&at, "own"));
        }
        let track = &mb.fate.track;
        let fell = track.first().map_or(0.0, |p| p.0);
        bodies.push(Body {
            member: mb,
            orbit,
            own: orbit + 1,
            dark: 0.0,
            bound: 1.0,
            count: [(); 2].map(|_| Counter::new(crate::accounts::UNIT_MSUN)),
            tips: vec![],
            told: Brought {
                from: from.clone(),
                t: fell,
                share: mb.progenitor.psi,
                orbit: [0; 4],
                own: [0; 3],
                arrived: 0.0,
                beyond: 0,
                tips_deg: vec![],
            },
        });
        all.push((fell, 0, What::Falls(i)));
        let (end, how) = mb.fate.ended();
        // One that comes apart on its way into the middle is closed there.
        let torn = how == crate::infall::TORN && mb.fate.merges().is_none();
        let mut open = true;
        for (k, p) in track.iter().enumerate().skip(1) {
            if open {
                all.push((p.0, 1, What::Slice(i, k)));
                if torn && p.0 >= end {
                    all.push((p.0, 3, What::Ends(i)));
                    open = false;
                }
            }
        }
    }
    all.extend(fed.light.iter().map(|x| (x.at, 0, What::Swept(x))));
    for a in &fed.arrivals {
        let from = match a {
            Arrival::Halo { from, .. }
            | Arrival::Hot { from, .. }
            | Arrival::Infall { from, .. }
            | Arrival::Merge { from, .. } => from,
            Arrival::Pass { .. } => continue,
        };
        if let Some(i) = places.get(from.as_str()) {
            all.push((a.date(), 2, What::Arrives(*i, a)));
        }
    }
    all.extend(
        moves
            .list
            .iter()
            .map(|x| (x.0, 4, What::Moves(x.1, x.2, x.3))),
    );
    all.extend(moves.dates.iter().map(|t| (*t, 5, What::Row)));
    all.order_by(|a, b| a.0.total_cmp(&b.0).then(a.1.cmp(&b.1)));

    let history = &fed.galaxy.history;
    let started = history.first().map_or(0.0, |s| s.halo);
    let first = all.first().map_or(0.0, |a| a.0);
    if write {
        ledger.lines = Some((names, Books::new()));
    }
    let loose = crate::feed::loose_share(&fed.arrivals);
    let mut counts = vec![Counter::new(crate::accounts::UNIT_MSUN); 13];
    let dark_of = |x: f64| x * (1.0 - gas_share);
    ledger.post(
        first,
        "loose",
        WEB,
        HALO,
        [units(dark_of(loose * started)), 0, 0, 0],
    );
    ledger.post(
        first,
        "loose",
        WEB,
        HOT,
        [units(gas_share * loose * started), 0, 0, 0],
    );

    let mut rows: Vec<Row> = vec![];
    // The host's own mass at a date, between its history's points.
    let host_mass = |t: f64| {
        let k = moves.dates.partition_point(|d| *d <= t);
        let (a, b) = (k.max(1) - 1, k.min(history.len().max(1) - 1));
        let Some((x, y)) = history.get(a).zip(history.get(b)) else {
            return host.mass;
        };
        let (ta, tb) = (moves.dates[a], moves.dates[b]);
        if tb > ta {
            x.halo + (y.halo - x.halo) * ((t - ta) / (tb - ta)).clamp(0.0, 1.0)
        } else {
            x.halo
        }
    };
    // The galaxy as its history last had it at a date.
    let state = |t: f64| {
        let k = moves.dates.partition_point(|d| *d <= t).max(1) - 1;
        history.get(k).unwrap_or(&fed.galaxy.now)
    };
    let turn_units = |j: [f64; 3]| j.map(|x| m::round(x / UNIT_TURN) as i64);
    for (t, _, what) in all {
        match what {
            What::Falls(i) => {
                let b = &mut bodies[i];
                let msun = b.member.progenitor.mass_at_infall_msun;
                let whole = host_mass(t).max(msun);
                let at = b.member.fate.motion_at(t).unwrap_or(([0.0; 3], [0.0; 3]));
                let j = turn_units(laws.orbit(msun, whole - msun, at));
                // Its own spin, as its halo's: gas and dark turned together.
                let a = 1.0 / (1.0 + b.member.progenitor.z_infall);
                let (edge, speed) = gp.virial(c, msun, a);
                let one = laws.spin.run1(&[1.0, msun, edge, speed]);
                let own = b.member.halo.spin / one.unwrap_or_else(|e| panic!("{e}"));
                let own = turn_units(b.member.spin.map(|x| x * own));
                b.told.orbit = [units(msun), j[0], j[1], j[2]];
                b.told.own = own;
                ledger.post(t, "arrive", WEB, b.orbit, b.told.orbit);
                ledger.post(t, "arrive", WEB, b.own, [0, own[0], own[1], own[2]]);
            }
            What::Swept(x) => {
                let whole = host_mass(t).max(x.msun);
                let j = laws.orbit(x.msun, whole - x.msun, x.motion);
                for (to, share) in [(HOT, gas_share), (HALO, 1.0 - gas_share)] {
                    let [a, b, c] = turn_units(j.map(|q| q * share));
                    ledger.post(t, "arrive", WEB, to, [units(x.msun * share), a, b, c]);
                }
            }
            What::Slice(i, k) => {
                let b = &mut bodies[i];
                let had = ledger.held[b.orbit];
                if had[0] <= 0 {
                    continue;
                }
                let msun = had[0] as f64 * crate::accounts::UNIT_MSUN;
                // It tips the disc over as it goes by, stars and gas each by
                // where they lie, and its orbit pays.
                let fate = &b.member.fate;
                let since = fate.track[k - 1].0;
                let from = fate.path.partition_point(|p| p.0 <= since);
                let to = fate.path.partition_point(|p| p.0 <= t);
                let mut before = since;
                let near: Vec<Near> = (fate.path[from..to].iter())
                    .map(|(t, x)| (t - std::mem::replace(&mut before, *t), *x))
                    .collect();
                let disc = state(since);
                let lay = whole_disc(&ledger.held);
                for (pool, rd) in [(DISC, disc.disc_kpc), (GAS, disc.gas_kpc)] {
                    let has = ledger.held[pool];
                    let j = [1, 2, 3].map(|q| has[q] as f64);
                    let holds = (has[0] as f64 * crate::accounts::UNIT_MSUN, rd);
                    let new = laws.tipped(j, msun, holds, &near);
                    let by = [0, 1, 2].map(|q| m::round(new[q] - j[q]) as i64);
                    if by != [0; 3] {
                        // Swung round, the stars turn as much as they did.
                        let gross = ledger.gross;
                        ledger.post(t, "twist", b.orbit, pool, [0, by[0], by[1], by[2]]);
                        ledger.gross = gross;
                    }
                }
                b.tipped(t, lay, &ledger);
                // What its orbit no longer holds, whatever dragged on it does:
                // the dark halo and the hot gas, by what there is of each.
                let had = ledger.held[b.orbit];
                let at = b.member.fate.motion_at(t).unwrap_or(([0.0; 3], [0.0; 3]));
                let rest = (host_mass(t) - msun).max(msun);
                let now = turn_units(laws.orbit(msun, rest, at));
                let lost: [i64; 3] = std::array::from_fn(|q| had[q + 1] - now[q]);
                let (dark, hot) = (ledger.held[HALO][0].max(1), ledger.held[HOT][0].max(0));
                let warm =
                    lost.map(|x| (i128::from(x) * i128::from(hot) / i128::from(dark + hot)) as i64);
                ledger.post(t, "drag", b.orbit, HOT, [0, warm[0], warm[1], warm[2]]);
                let cold: [i64; 3] = std::array::from_fn(|q| lost[q] - warm[q]);
                ledger.post(t, "drag", b.orbit, HALO, [0, cold[0], cold[1], cold[2]]);
                // The dark matter pulled off it since.
                let bound = b.member.fate.bound.get(k).copied().unwrap_or(b.bound);
                if bound < b.bound {
                    let off = b.dark * (1.0 - bound / b.bound);
                    b.dark -= off;
                    b.bound = bound;
                    let n = b.count[1].count(off);
                    b.leave(&mut ledger, t, "stripped", HALO, n);
                }
            }
            What::Arrives(i, a) => {
                let b = &mut bodies[i];
                match a {
                    Arrival::Infall { gas, .. } => {
                        // The gas its own galaxy never held is the host's at once.
                        let n = b.count[0].count(*gas);
                        b.leave(&mut ledger, t, "stripped", HOT, n);
                        let left = ledger.held[b.orbit][0] as f64 * crate::accounts::UNIT_MSUN;
                        let msun = b.member.progenitor.mass_at_infall_msun;
                        b.dark = left - (gas_share * msun - gas).max(0.0);
                    }
                    Arrival::Halo { stars, .. } => {
                        let n = b.count[0].count(*stars);
                        b.leave(&mut ledger, t, "stripped", REMAINS, n);
                    }
                    Arrival::Hot { gas, .. } => {
                        let n = b.count[0].count(*gas);
                        b.leave(&mut ledger, t, "stripped", HOT, n);
                    }
                    Arrival::Merge { stars, gas, .. } => {
                        let lay = whole_disc(&ledger.held);
                        let n = [stars, gas].map(|x| b.count[0].count(*x));
                        let s = b.leave(&mut ledger, t, "merge", BULGE, n[0]);
                        let g = b.leave(&mut ledger, t, "merge", GAS, n[1]);
                        b.told.arrived = size(std::array::from_fn(|q| (s[q] + g[q]) as f64));
                        b.leave(&mut ledger, t, "merge", HALO, i64::MAX);
                        b.tipped(t, lay, &ledger);
                    }
                    Arrival::Pass { .. } => {}
                }
            }
            What::Ends(i) => {
                bodies[i].leave(&mut ledger, t, "stripped", HALO, i64::MAX);
            }
            What::Moves(way, msun, over) => {
                let mut n = |i: usize, x: f64| counts[i].count(x);
                let (flow, from, to, n) = match way {
                    Way::Loose => {
                        let gas = n(9, gas_share * msun);
                        ledger.post(t, "loose", WEB, HOT, [gas, 0, 0, 0]);
                        let dark = n(10, dark_of(msun));
                        ledger.post(t, "loose", WEB, HALO, [dark, 0, 0, 0]);
                        continue;
                    }
                    // It has not fallen yet, so it brings no turning.
                    Way::Waits => {
                        ledger.post(t, "wait", HOT, OUT, [n(11, msun), 0, 0, 0]);
                        continue;
                    }
                    Way::Enters => {
                        ledger.post(t, "return", OUT, HOT, [n(12, msun), 0, 0, 0]);
                        continue;
                    }
                    Way::Inked => {
                        ledger.post(t, "loose", WEB, BULGE, [n(6, msun), 0, 0, 0]);
                        continue;
                    }
                    Way::FallsBack => ("return", OUT, HOT, n(0, msun)),
                    Way::Cools => ("cool", HOT, GAS, n(1, msun)),
                    Way::Forms => ("form", GAS, DISC, n(2, msun)),
                    Way::Blown => ("wind", GAS, HOT, n(3, msun)),
                    Way::Driven => ("drive", HOT, OUT, n(8, msun)),
                    Way::Settles => ("stir", DISC, BULGE, n(4, msun)),
                    Way::Stirred => ("stir", DISC, BULGE, n(4, msun)),
                    Way::Bursts => ("form", GAS, BULGE, n(5, msun)),
                    Way::Spent => ("shed", GAS, HOT, n(7, msun)),
                };
                // What cools keeps only part of its turning; the hot gas it
                // leaves keeps the rest.
                let over = if matches!(way, Way::Cools) {
                    let hot = each_turns(&ledger.held[HOT]);
                    if hot > 0.0 {
                        discs.cools(hot) / hot
                    } else {
                        1.0
                    }
                } else {
                    over
                };
                ledger.hand_turning(t, flow, from, to, n, over);
            }
            What::Row => {
                let mut orbits = [0; 4];
                for h in &ledger.held[POOLS.len()..] {
                    for q in 0..4 {
                        orbits[q] += h[q];
                    }
                }
                rows.push(Row {
                    t,
                    pools: std::array::from_fn(|p| ledger.held[p]),
                    orbits,
                    disc_gross: ledger.gross,
                });
            }
        }
    }
    let brought = bodies.into_iter().map(Body::told).collect();
    // The web opens with what it gave, so it ends with nothing.
    let books = ledger.lines.map(|(names, mut books)| {
        let gave = ledger.held[WEB].map(|x| -x);
        let stocks = STOCKS.iter().map(|s| s.to_string()).zip(gave);
        let opened = books.open(names[WEB].clone(), stocks.collect());
        opened.map(|()| books)
    });
    Ok((Turning { rows, brought }, books.transpose()?))
}

impl Body<'_> {
    /// Note how the disc swung round from `lay`, its turning before.
    // plumbing: the change between two directions.
    fn tipped(&mut self, t: f64, lay: [f64; 3], ledger: &Ledger) {
        let lies = whole_disc(&ledger.held);
        if size(lay) > 0.0 && size(lies) > 0.0 {
            self.tips.push((t, add(unit(lies), unit(lay), -1.0)));
        }
    }

    /// What it brought, each swing of the disc given to the pass it was
    /// nearest to; the last entry is what came after them all.
    // plumbing: arrows added up between dates.
    fn told(self) -> Brought {
        let dates: Vec<f64> = (self.member.fate.passes.iter())
            .map(|p| p.date())
            .chain(self.member.fate.merges())
            .collect();
        let mut by = vec![[0.0; 3]; dates.len().max(1)];
        for (t, d) in &self.tips {
            let k = dates.windows(2).take_while(|w| 0.5 * (w[0] + w[1]) < *t);
            let k = k.count();
            by[k] = add(by[k], *d, 1.0);
        }
        // plumbing: a chord to its angle.
        let deg = |d: [f64; 3]| {
            let half = (0.5 * size(d)).min(1.0);
            2.0 * m::atan2(half, m::sqrt(1.0 - half * half)) * 180.0 / m::PI
        };
        Brought {
            tips_deg: by.into_iter().map(deg).collect(),
            ..self.told
        }
    }

    /// Matter leaves it with its share of the orbit's turning and of its own.
    /// Where its stars and gas come to more than it holds, the web makes up
    /// the rest, so the galaxy's own history stays true; `beyond` says so.
    fn leave(&mut self, ledger: &mut Ledger, t: f64, flow: &str, to: usize, n: i64) -> [i64; 3] {
        let had = ledger.held[self.orbit][0];
        let went = ledger.hand(t, flow, self.orbit, to, n);
        let own = ledger.held[self.own];
        let mut out = [went[1], went[2], went[3]];
        if had > 0 && went[0] > 0 {
            let part: [i64; 3] = std::array::from_fn(|q| {
                (i128::from(own[q + 1]) * i128::from(went[0]) / i128::from(had)) as i64
            });
            ledger.post(t, flow, self.own, to, [0, part[0], part[1], part[2]]);
            for q in 0..3 {
                out[q] += part[q];
            }
        }
        if n < i64::MAX && n > went[0] {
            self.told.beyond += n - went[0];
            ledger.post(t, "loose", WEB, to, [n - went[0], 0, 0, 0]);
        }
        out
    }
}
