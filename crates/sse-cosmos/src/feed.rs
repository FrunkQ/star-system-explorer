//! GH3: progenitors feed the host (galaxy histories design section 7.5).
//!
//! Every member of a host's assembly tree (GH1) brings its own galaxy (G3 on
//! its own halo) and follows its own orbit (GH2). What reaches the host, and
//! when, is read off that orbit:
//! - stars it loses along the way join the **stellar halo** at the slice
//!   they leave;
//! - gas pushed out by the host's hot gas joins the host's **hot reservoir**
//!   when its star formation stops, and cools back in through G3's return;
//! - what is left when it reaches the centre (stars, gas and its black hole)
//!   arrives in one **merger**, which the host answers by its ratios:
//!   bulge growth, a burst, fresh gas, disc heating;
//! - every closest approach and every pass through the disc is a **pass**,
//!   which can heat the disc, start a burst and leave a mark.
//!
//! Each response writes a dated [`Mark`] (design 9.4) for the renderer.
//! Progenitors' own galaxies are fed by nothing (recursion one level deep);
//! that and the response shapes are fudge F47.

use crate::assembly::{Progenitor, Tree, FILL_STREAM};
use crate::cosmology::Cosmology;
use crate::galaxy::{Galaxy, GalaxyParams, GalaxyState};
use crate::haloes::{Halo, Haloes};
use crate::infall::{self, Fate, Grip, Host, OrbitParams, Pass};
use crate::turning::Way;
use serde::{Deserialize, Serialize};
use sse_core::{Address, Draws, Stream};
use std::collections::BTreeMap;
use std::sync::Arc;

/// How strongly the host answers, and how long its marks last.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct ResponseParams {
    /// Disc heating: the share of thin-disc stars moved to the thick disc
    /// is `heat_k` x (bound mass over disc mass) at a merger, and the same
    /// times (v_c / v_z) at a pass through the disc, at most all of them
    /// (after Toth and Ostriker 1992). Stand-in, F47: 0.02 leaves a
    /// Milky-Way-mass host with no great merger a thick disc of about a
    /// tenth to a fifth of its disc (the Milky Way's is about a sixth;
    /// Bland-Hawthorn and Gerhard 2016, doi:10.1146/annurev-astro-081915-023441).
    pub heat_k: f64,
    /// The same at a merger, which heats the disc there and then most
    /// (the Gaia Sausage heated most of the disc it found into the "Splash";
    /// Belokurov et al. 2020, doi:10.1093/mnras/staa876). Stand-in, F47.
    pub heat_merge_k: f64,
    /// A closest approach squeezes the gas: a burst of `pass_burst`
    /// (G3's) times the bound mass over the host's mass inside the pass.
    /// Off by default: G3's burst share is set for whole mergers, and at
    /// every pass it makes small hosts three times too many stars.
    pub pass_bursts: bool,
    /// Marks weaker than this are not listed.
    pub mark_floor: f64,
    /// A leading arm (design 9.4): a small companion on a backwards orbit
    /// passing close to the centre of a disc held in a heavy halo winds one
    /// arm against the rest (Byrd, Freeman and Howard 1993, AJ 105, 477:
    /// best match for NGC 4622 a companion 0.01 of the galaxy's mass,
    /// closest approach within a tenth of the disc's radius, a halo eight
    /// times the disc; it still leads after three rotations of the disc's
    /// edge, about a Gyr). Stand-ins, F47.
    pub leading_arm: LeadingArmParams,
    /// Per kind: the driving number at which a mark has half its strength,
    /// and how long it takes to fade by a factor e (0 = for good).
    pub marks: BTreeMap<String, MarkKind>,
}

/// How a leading arm is driven, and the yardstick it is checked against.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct LeadingArmParams {
    /// Companion mass over the host's mass inside its pass that drives the
    /// arm fully (Byrd et al. 1993: 0.01; at 0.005 the arm is too weak).
    pub mu_full: f64,
    /// Above this the companion wrecks the outer arms rather than turning
    /// one (Byrd et al. 1993: "too massive, the outer arms are too
    /// irregular"; their runs went up to equal masses).
    pub mu_wreck: f64,
    /// Closest approach, in disc scale lengths, at which the drive falls by
    /// e (Byrd et al. 1993: within a tenth of the disc's radius, about 0.4
    /// scale lengths for an edge at four; at twice that the arm is too weak).
    pub reach_scale_lengths: f64,
    /// Halo over disc mass inside the pass below which a self-gravitating
    /// disc suppresses the arm, and at which it is fully allowed (Byrd et
    /// al. 1993: "practically absent" at 2, needed 8).
    pub halo_disc_min: f64,
    pub halo_disc_full: f64,
    /// The yardstick: at most this share of spirals shows a leading arm now
    /// (Iye, Tadaki and Fukumoto 2019, arXiv:1910.10926: all 146 spirals
    /// with known spin and tilt trail, two "somewhat questionable"; 0.0425
    /// is the one-sided 95% upper bound for 2 in 146, so the data allow up
    /// to about 4%), and the strength at which an arm counts as seen.
    pub seen_share_max: f64,
    pub seen_strength: f64,
}

impl Default for LeadingArmParams {
    fn default() -> Self {
        LeadingArmParams {
            mu_full: 0.01,
            mu_wreck: 0.1,
            reach_scale_lengths: 0.4,
            halo_disc_min: 2.0,
            halo_disc_full: 8.0,
            seen_share_max: 0.0425,
            seen_strength: 0.25,
        }
    }
}

impl LeadingArmParams {
    /// The driving number of a pass or meal: the backwards share of its
    /// spin, times how near the mass ratio is to the one that turns an arm,
    /// times how close in it came, times how far the halo holds the disc.
    pub fn drive(&self, prograde: f64, mu: f64, r_kpc: f64, disc_kpc: f64, halo_disc: f64) -> f64 {
        let back = (-prograde).max(0.0);
        if back <= 0.0 || mu <= 0.0 {
            return 0.0;
        }
        let wreck = mu / self.mu_wreck.max(1.0e-12);
        let mass = (mu / self.mu_full.max(1.0e-12)).min(1.0) / (1.0 + wreck * wreck);
        let near = sse_core::math::exp(
            -r_kpc.max(0.0) / (self.reach_scale_lengths * disc_kpc).max(1.0e-6),
        );
        let span = (self.halo_disc_full - self.halo_disc_min).max(1.0e-12);
        let held = ((halo_disc - self.halo_disc_min) / span).clamp(0.0, 1.0);
        back * mass * near * held
    }
}

#[derive(Clone, Copy, PartialEq, Debug, Serialize, Deserialize)]
pub struct MarkKind {
    pub half: f64,
    pub fades_gyr: f64,
}

impl Default for ResponseParams {
    fn default() -> Self {
        let k = |half: f64, fades_gyr: f64| MarkKind { half, fades_gyr };
        let marks = [
            // Design 9.4's table; lasting times from its "Lasts" column.
            ("warp", k(0.05, 1.0)),
            ("ripples", k(0.02, 1.0)),
            ("tilt", k(0.1, 4.0)),
            ("thick_disc", k(0.1, 0.0)),
            ("driven_arms", k(0.05, 0.5)),
            // A companion of a third of the galaxy's mass makes a clear ring
            // (Struck 1997): an amplitude near 0.2 at twice the orbital speed.
            ("ring", k(0.2, 0.3)),
            ("burst_knots", k(0.05, 0.05)),
            ("lopsided", k(0.05, 1.0)),
            ("gas_trail", k(0.01, 0.5)),
            ("warm_side", k(0.1, 0.1)),
            ("fresh_gas", k(0.1, 2.0)),
            // Driven by `LeadingArmParams::drive`; a third left after a Gyr,
            // about three rotations of the disc's edge (Byrd et al. 1993).
            ("leading_arm", k(0.5, 0.9)),
        ]
        .into_iter()
        .map(|(n, v)| (n.to_string(), v))
        .collect();
        ResponseParams {
            heat_k: 0.02,
            heat_merge_k: 0.1,
            pass_bursts: false,
            mark_floor: 1.0e-2,
            leading_arm: LeadingArmParams::default(),
            marks,
        }
    }
}

impl ResponseParams {
    /// A mark's strength from its driving number: x / (x + half).
    fn strength(&self, kind: &str, x: f64) -> (f64, f64) {
        let k = self.marks.get(kind).copied().unwrap_or(MarkKind {
            half: 1.0,
            fades_gyr: 1.0,
        });
        let x = x.max(0.0);
        (x / (x + k.half.max(1.0e-12)), k.fades_gyr)
    }
}

/// One scar on a galaxy (design 9.4): the renderer draws these and nothing else.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Mark {
    pub kind: String,
    /// The progenitor that made it.
    pub caused_by: String,
    pub began_gyr: f64,
    /// 0 to 1 when it began.
    pub strength: f64,
    /// It falls by a factor e over this; `None` lasts for good.
    pub fades_gyr: Option<f64>,
    /// A few numbers for its shape (radius, sense of turning, speed).
    pub shape: BTreeMap<String, f64>,
}

impl Mark {
    /// Its strength at a time: nothing before it began.
    pub fn strength_at(&self, t_gyr: f64) -> f64 {
        if t_gyr < self.began_gyr {
            return 0.0;
        }
        match self.fades_gyr {
            Some(f) if f > 0.0 => {
                self.strength * sse_core::math::exp(-(t_gyr - self.began_gyr) / f)
            }
            _ => self.strength,
        }
    }
}

/// One member of the tree with its galaxy and its orbit.
#[derive(Clone, PartialEq, Debug)]
pub struct Member {
    pub progenitor: Progenitor,
    pub halo: Halo,
    pub galaxy: Galaxy,
    pub fate: Fate,
}

impl Member {
    /// When its own star formation stopped: its gas pushed out, or the end of
    /// its follow, Gyr.
    pub fn stopped(&self) -> f64 {
        let f = &self.fate;
        let end = f.t_gyr;
        f.quench_gyr.unwrap_or(end).min(end)
    }

    /// The stars that left at each slice of its track, by what the orbit
    /// took: the track point they had gone by, and solar masses.
    pub fn stars_lost(&self) -> Vec<(usize, f64)> {
        let f = &self.fate;
        let stars0 = state_at(&self.galaxy, self.stopped()).stars;
        (1..f.kept.len().min(f.track.len()))
            .map(|i| (i, (f.kept[i - 1] - f.kept[i]).max(0.0) * stars0))
            .filter(|l| l.1 > 0.0)
            .collect()
    }

    /// The mean metal fraction of its stars.
    pub fn star_metals(&self) -> f64 {
        star_metals(&self.galaxy, self.stopped())
    }
}

/// The galaxy's state at a time (the history point at or before it).
pub fn state_at(g: &Galaxy, t: f64) -> &GalaxyState {
    let k = g.history.partition_point(|s| s.t_gyr <= t);
    &g.history[k.max(1) - 1]
}

/// Every member's galaxy and orbit in the host's potential, followed to
/// `t_to` (the host's own galaxy gives the potential: one pass, F47).
#[allow(clippy::too_many_arguments)]
pub fn members(
    c: &Cosmology,
    hs: &Haloes,
    gp: &GalaxyParams,
    op: &OrbitParams,
    host: &Halo,
    host_galaxy: &Galaxy,
    tree: &Tree,
    t_to: f64,
) -> Result<(Host, Vec<Member>), String> {
    let d = fill_draws(hs, host)?;
    let first = tree
        .progenitors
        .iter()
        .map(|p| p.t_infall_gyr)
        .fold(t_to, f64::min);
    let pot = Host::new(c, gp, host, host_galaxy, first, t_to, op);
    let mut out = vec![];
    for p in &tree.progenitors {
        let m0 = crate::assembly::mass_today_for(c, p.mass_at_infall_msun, p.z_infall);
        let paddr: Address = p.address.parse().map_err(|e| format!("{e:?}"))?;
        let mut halo = hs.median_at(m0, &paddr);
        // Caught by a bigger halo, it is fed no more: from here it lives on
        // what it holds (AM1's books found it growing on out of nothing).
        halo.supply.end(p.z_infall);
        halo.mass = p.mass_at_infall_msun;
        halo.mergers.retain(|x| x.z >= p.z_infall);
        let g = crate::galaxy::evolve(c, gp, &halo);
        let at = state_at(&g, p.t_infall_gyr);
        let grip = Grip {
            stars_msun: at.stars,
            gas_msun: at.gas,
            disc_kpc: at.disc_kpc,
            gas_scale: at.gas_scale(gp.structure.gas_scale_factor),
        };
        let body = body_of(c, gp, op, host, p, &d, Some(grip));
        let fate = infall::follow(&pot, &body, t_to, op);
        out.push(Member {
            progenitor: p.clone(),
            halo,
            galaxy: g,
            fate,
        });
    }
    Ok((pot, out))
}

/// What reaches the host, in time order.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Arrival {
    /// Stars torn off join the stellar halo.
    Halo {
        t_gyr: f64,
        from: String,
        stars: f64,
        z: f64,
    },
    /// Gas pushed out joins the host's hot reservoir.
    Hot {
        t_gyr: f64,
        from: String,
        gas: f64,
        z: f64,
    },
    /// What is left reaches the centre.
    Merge {
        t_gyr: f64,
        from: String,
        bound_msun: f64,
        stars: f64,
        z_stars: f64,
        gas: f64,
        z_gas: f64,
        black_hole: f64,
        prograde: f64,
    },
    /// A closest approach or a pass through the disc.
    Pass { from: String, pass: Pass },
    /// It falls in: its share of the host's mass did not fall in loose. What
    /// its own galaxy holds arrives later, as above; the rest of its gas,
    /// never cooled or thrown out, joins the host's as loose gas does.
    Infall {
        t_gyr: f64,
        from: String,
        share: f64,
        gas: f64,
    },
}

impl Arrival {
    /// When it happened, on the galaxy's clock.
    pub fn date(&self) -> f64 {
        match self {
            Arrival::Halo { t_gyr, .. }
            | Arrival::Hot { t_gyr, .. }
            | Arrival::Merge { t_gyr, .. }
            | Arrival::Infall { t_gyr, .. } => *t_gyr,
            Arrival::Pass { pass, .. } => pass.t_gyr,
        }
    }
}

/// The mean metal fraction of a galaxy's stars formed by a time (each
/// history step's new stars at that step's gas metals).
fn star_metals(g: &Galaxy, t_gyr: f64) -> f64 {
    let (mut m, mut z) = (0.0_f64, 0.0_f64);
    let mut prev = 0.0;
    for s in g.history.iter().take_while(|s| s.t_gyr <= t_gyr) {
        let new = (s.stars - prev).max(0.0);
        m += new;
        z += new * s.z_gas;
        prev = s.stars;
    }
    if m > 0.0 {
        z / m
    } else {
        0.0
    }
}

/// What each member brings, read off its orbit.
pub fn arrivals(c: &Cosmology, members: &[Member]) -> Vec<Arrival> {
    let cosmic = c.p.omega_b / c.p.omega_m;
    let mut out = vec![];
    for mb in members {
        let f = &mb.fate;
        let from = mb.progenitor.address.clone();
        let g = &mb.galaxy;
        // Its own star formation runs until its gas is pushed out.
        let at = state_at(g, mb.stopped());
        let stars0 = at.stars;
        let z_stars = mb.star_metals();
        let fell = state_at(g, mb.progenitor.t_infall_gyr);
        out.push(Arrival::Infall {
            t_gyr: mb.progenitor.t_infall_gyr,
            from: from.clone(),
            share: mb.progenitor.psi,
            gas: (cosmic * mb.progenitor.mass_at_infall_msun - fell.stars - fell.gas).max(0.0),
        });
        for (i, stars) in mb.stars_lost() {
            out.push(Arrival::Halo {
                t_gyr: f.track[i].0,
                from: from.clone(),
                stars,
                z: z_stars,
            });
        }
        // Gas pushed out when its star formation stopped (if before the end).
        let mut gas_left = at.gas;
        if let Some(q) = f.quench_gyr {
            if q < f.t_gyr || f.merged_gyr.is_none() {
                out.push(Arrival::Hot {
                    t_gyr: q,
                    from: from.clone(),
                    gas: at.gas,
                    z: at.z_gas,
                });
                gas_left = 0.0;
            }
        }
        for p in &f.passes {
            out.push(Arrival::Pass {
                from: from.clone(),
                pass: p.clone(),
            });
        }
        if let Some(tm) = f.merged_gyr {
            let kept = f.kept.last().copied().unwrap_or(1.0);
            let prograde = f.passes.last().map_or(0.0, |p| p.prograde);
            out.push(Arrival::Merge {
                t_gyr: tm,
                from: from.clone(),
                bound_msun: f.dark_kept * mb.progenitor.mass_at_infall_msun,
                stars: kept * stars0,
                z_stars,
                gas: gas_left,
                z_gas: at.z_gas,
                black_hole: at.black_hole,
                prograde,
            });
        }
    }
    out.sort_by(|a, b| a.date().total_cmp(&b.date()));
    out
}

/// What the feed left in a galaxy, read now.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Assembled {
    /// Stars not born here (stellar halo plus those that merged in).
    pub exsitu_msun: f64,
    pub stellar_halo_msun: f64,
    /// Mean metal fraction of the stellar halo, and of all stars not born here.
    pub stellar_halo_z: f64,
    pub exsitu_z: f64,
    pub thick_disc_msun: f64,
    /// The member that gave most of the stars not born here, and its share.
    pub biggest: String,
    pub biggest_share: f64,
    pub merged: u32,
    pub torn_apart: u32,
    pub members: u32,
    pub marks: Vec<Mark>,
    /// GH4: what each member lost, as places (`remains`).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub components: Vec<crate::remains::Component>,
    /// The settings the components' shapes are read with (not sent).
    #[serde(skip)]
    pub shapes_with: Option<(OrbitParams, crate::remains::RemainsParams)>,
    /// UR2b: every member that was a satellite for some of its life (not
    /// sent; the scene node's light reads it).
    #[serde(skip)]
    pub satellites: Vec<crate::remains::Satellite>,
    /// GH6: the pull they all moved in, for the tails they threw out (not
    /// sent).
    #[serde(skip)]
    pub pull: Option<crate::tails::Pull>,
    /// AM1: what moved between the galaxy's own pools, and the books of
    /// turning kept from them (not sent; `galaxy_spin` reads the books).
    #[serde(skip)]
    pub moves: crate::turning::Moves,
    #[serde(skip)]
    pub turning: Option<Arc<crate::turning::Turning>>,
}

/// The host's running state the feed acts on (galaxy.rs steps it).
pub(crate) struct Feeding<'a> {
    pub rp: &'a ResponseParams,
    pub laws: &'a crate::landing::Laws,
    /// How fast this galaxy's hole grows, over the average law's.
    pub hole_growth: f64,
    pub arrivals: &'a [Arrival],
    pub next: usize,
    pub out: Assembled,
    pub halo_metals: f64,
    pub exsitu_metals: f64,
    pub by_member: BTreeMap<String, f64>,
    pub next_infall: usize,
}

/// The share of a halo's growth that falls in loose: all but what came as
/// haloes. Their dates follow the host's growth, so the loose share does not
/// change with time, and over its life the two make up its mass exactly.
// plumbing: one less a sum.
pub(crate) fn loose_share(arrivals: &[Arrival]) -> f64 {
    let lumps: f64 = arrivals
        .iter()
        .map(|a| match a {
            Arrival::Infall { share, .. } => *share,
            _ => 0.0,
        })
        .sum();
    (1.0 - lumps).max(0.0)
}

/// The host's reservoirs one feed event can touch.
pub(crate) struct Pools<'a> {
    pub gas: &'a mut f64,
    pub stars: &'a mut f64,
    pub bulge: &'a mut f64,
    pub metals: &'a mut f64,
    pub bh: &'a mut f64,
    pub ejected: &'a mut f64,
    pub ejected_metals: &'a mut f64,
    pub inflow: &'a mut f64,
    pub agn: &'a mut Vec<(f64, f64)>,
    pub moves: &'a mut crate::turning::Moves,
}

/// How far a disc's stars swing after a companion fell through it.
fn splash(inner_share: f64, slowness: f64) -> f64 {
    // Looked up each time, so that an edit to the block reaches it.
    let law = sse_physics::law("sse.galaxy.splash").unwrap_or_else(|e| panic!("{e}"));
    let mut out = [0.0];
    law.run_into(&[inner_share, slowness], &mut out)
        .unwrap_or_else(|e| panic!("{e}"));
    out[0]
}

impl Feeding<'_> {
    fn mark(&mut self, kind: &str, from: &str, t: f64, x: f64, shape: &[(&str, f64)]) {
        let (s, fades) = self.rp.strength(kind, x);
        if s < self.rp.mark_floor {
            return;
        }
        self.out.marks.push(Mark {
            kind: kind.into(),
            caused_by: from.into(),
            began_gyr: t,
            strength: s,
            fades_gyr: (fades > 0.0).then_some(fades),
            shape: shape.iter().map(|(k, v)| (k.to_string(), *v)).collect(),
        });
    }

    fn heat(&mut self, pl: &Pools, f: f64) -> f64 {
        let thin = (*pl.stars - *pl.bulge - self.out.thick_disc_msun).max(0.0);
        let moved = thin * f.clamp(0.0, 1.0);
        self.out.thick_disc_msun += moved;
        moved
    }

    /// The loose gas the haloes falling in before `t_end` bring with them.
    pub fn brought(&mut self, t_end: f64) -> f64 {
        let mut sum = 0.0;
        while self.next_infall < self.arrivals.len()
            && self.arrivals[self.next_infall].date() < t_end
        {
            if let Arrival::Infall { gas, .. } = self.arrivals[self.next_infall] {
                sum += gas;
            }
            self.next_infall += 1;
        }
        sum
    }

    /// Apply every event before `t_end`, in a halo of `mh` solar masses and
    /// `v_c` km/s at redshift `z`.
    pub fn step(
        &mut self,
        t_end: f64,
        (mh, v_c, z): (f64, f64, f64),
        gp: &GalaxyParams,
        quiet: &dyn Fn(f64) -> bool,
        pl: &mut Pools,
    ) {
        while self.next < self.arrivals.len() && self.arrivals[self.next].date() < t_end {
            let a = self.arrivals[self.next].clone();
            let when = a.date();
            self.next += 1;
            match a {
                Arrival::Halo { from, stars, z, .. } => {
                    *pl.stars += stars;
                    self.out.stellar_halo_msun += stars;
                    self.out.exsitu_msun += stars;
                    self.halo_metals += stars * z;
                    self.exsitu_metals += stars * z;
                    *self.by_member.entry(from).or_default() += stars;
                }
                Arrival::Infall { .. } => {}
                Arrival::Hot {
                    t_gyr,
                    from,
                    gas,
                    z,
                } => {
                    *pl.ejected += gas;
                    *pl.ejected_metals += gas * z;
                    self.mark("gas_trail", &from, t_gyr, gas / pl.gas.max(1.0), &[]);
                }
                Arrival::Merge {
                    t_gyr,
                    from,
                    bound_msun,
                    stars,
                    z_stars,
                    gas,
                    z_gas,
                    black_hole,
                    prograde,
                } => {
                    self.out.merged += 1;
                    let mu = (bound_msun + stars + gas) / mh.max(1.0);
                    let disc = (*pl.stars - *pl.bulge).max(0.0) + *pl.gas;
                    let thin_before = (*pl.stars - *pl.bulge).max(0.0);
                    let host = *pl.stars + *pl.gas;
                    let [share, moved] =
                        self.laws
                            .merger(thin_before, *pl.gas, host, stars + gas, prograde);
                    *pl.bulge += moved;
                    if thin_before > 0.0 {
                        self.out.thick_disc_msun *= 1.0 - moved / thin_before;
                    }
                    // Its stars settle at the centre; its gas and metals join.
                    *pl.stars += stars;
                    *pl.bulge += stars;
                    self.out.exsitu_msun += stars;
                    self.exsitu_metals += stars * z_stars;
                    *self.by_member.entry(from.clone()).or_default() += stars;
                    *pl.gas += gas;
                    *pl.metals += gas * z_gas;
                    *pl.inflow += gas;
                    // Heating.
                    let fh = self.rp.heat_merge_k * (bound_msun + stars + gas) / disc.max(1.0);
                    let heated = self.heat(pl, fh);
                    // The burst, and the holes merge.
                    let before = *pl.gas;
                    let burst = share * *pl.gas;
                    if *pl.gas > 0.0 {
                        *pl.metals -= *pl.metals * burst / *pl.gas;
                    }
                    *pl.gas -= burst;
                    let born = (1.0 - gp.return_fraction) * burst;
                    *pl.stars += born;
                    *pl.bulge += born;
                    pl.moves.at(
                        when,
                        &[
                            (Way::Stirred, moved),
                            (Way::Bursts, born),
                            (Way::Spent, burst - born),
                        ],
                    );
                    *pl.bh += black_hole;
                    if !quiet(t_gyr) {
                        let quiet_meal = self.laws.hole_grows(*pl.stars, z) * burst;
                        let ratio = (stars + gas) / host.max(1.0);
                        let feed = self.hole_growth
                            * (quiet_meal + self.laws.hole_gorges(ratio, before, v_c));
                        *pl.bh += feed;
                        pl.agn.push((t_gyr, feed));
                    }
                    let thin = (*pl.stars - *pl.bulge).max(1.0);
                    self.mark("thick_disc", &from, t_gyr, heated / thin, &[]);
                    self.mark("tilt", &from, t_gyr, mu, &[("prograde", prograde)]);
                    // A small meal on a backwards orbit reaches the centre:
                    // its last pass came as close in as a pass can.
                    let held = (mh - disc) / disc.max(1.0);
                    let x = self.rp.leading_arm.drive(prograde, mu, 0.0, 1.0, held);
                    self.mark("leading_arm", &from, t_gyr, x, &[("prograde", prograde)]);
                    self.mark("lopsided", &from, t_gyr, mu, &[]);
                    self.mark("burst_knots", &from, t_gyr, burst / before.max(1.0), &[]);
                    if gas > 0.0 {
                        // Fresh gas dilutes the disc's metals (two families of disc stars).
                        let x = gas / (*pl.gas).max(1.0);
                        self.mark("fresh_gas", &from, t_gyr, x, &[("z_in", z_gas)]);
                    }
                }
                Arrival::Pass { from, pass: p } => {
                    let shape = [
                        ("r_kpc", p.big_r_kpc),
                        ("prograde", p.prograde),
                        ("speed_kms", p.speed_kms),
                    ];
                    if p.disc {
                        let x = p.bound_msun / p.disc_msun.max(1.0)
                            * (p.v_c_kms / p.vz_kms.max(1.0)).min(10.0);
                        self.heat(pl, self.rp.heat_k * x);
                        self.mark("ripples", &from, p.t_gyr, x, &shape);
                        // A fast, straight pass near the centre punches a ring.
                        let straight = {
                            let q = p.vz_kms / p.speed_kms.max(1.0);
                            q * q
                        };
                        let inner = sse_core::math::exp(-p.big_r_kpc / p.disc_kpc.max(1.0e-3));
                        let splash = splash(p.inner_share, p.slowness);
                        self.mark("ring", &from, p.t_gyr, splash * straight * inner, &shape);
                    } else {
                        let mu = p.bound_msun / p.host_inside_msun.max(1.0);
                        self.mark("warp", &from, p.t_gyr, mu, &shape);
                        let slow = (p.v_c_kms / p.speed_kms.max(1.0)).min(1.0);
                        let fwd = 0.5 * (1.0 + p.prograde);
                        self.mark("driven_arms", &from, p.t_gyr, mu * slow * fwd, &shape);
                        self.mark("warm_side", &from, p.t_gyr, mu, &shape);
                        let held = (p.host_inside_msun - p.disc_msun) / p.disc_msun.max(1.0);
                        let x = self
                            .rp
                            .leading_arm
                            .drive(p.prograde, mu, p.r_kpc, p.disc_kpc, held);
                        self.mark("leading_arm", &from, p.t_gyr, x, &shape);
                        if self.rp.pass_bursts {
                            let before = *pl.gas;
                            let burst = (gp.pass_burst * mu.min(1.0) * *pl.gas).min(*pl.gas);
                            if *pl.gas > 0.0 {
                                *pl.metals -= *pl.metals * burst / *pl.gas;
                            }
                            *pl.gas -= burst;
                            let born = (1.0 - gp.return_fraction) * burst;
                            *pl.stars += born;
                            pl.moves
                                .at(when, &[(Way::Forms, born), (Way::Spent, burst - born)]);
                            self.mark(
                                "burst_knots",
                                &from,
                                p.t_gyr,
                                burst / before.max(1.0),
                                &shape,
                            );
                        }
                    }
                }
            }
        }
    }

    pub fn finish(mut self) -> Assembled {
        let h = self.out.stellar_halo_msun;
        self.out.stellar_halo_z = if h > 0.0 { self.halo_metals / h } else { 0.0 };
        let x = self.out.exsitu_msun;
        self.out.exsitu_z = if x > 0.0 { self.exsitu_metals / x } else { 0.0 };
        if let Some((k, v)) = self
            .by_member
            .iter()
            .max_by(|a, b| a.1.total_cmp(b.1).then(b.0.cmp(a.0)))
        {
            self.out.biggest = k.clone();
            self.out.biggest_share = if x > 0.0 { v / x } else { 0.0 };
        }
        self.out
    }
}

/// The tree, its members and what reached the host, for a host halo.
pub struct Fed {
    pub tree: Tree,
    pub members: Vec<Member>,
    pub arrivals: Vec<Arrival>,
    pub galaxy: Galaxy,
    /// The pull every member moved in, through time.
    pub host: Arc<Host>,
    /// Companions too light to be followed one by one (a far galaxy's).
    pub light: Vec<Light>,
}

/// A companion told by its infall alone: when it fell in (Gyr), its mass
/// (solar masses) and share of the host, and where it was and how it moved.
/// All its gas is the host's at once, for it is worked out no galaxy.
#[derive(Clone, Debug)]
pub struct Light {
    pub from: String,
    pub share: f64,
    pub at: f64,
    pub msun: f64,
    pub motion: infall::Motion,
}

/// The companions of a tree as they fall in, followed no further.
// plumbing: places each on the orbit its draws give.
pub(crate) fn light(
    c: &Cosmology,
    hs: &Haloes,
    gp: &GalaxyParams,
    op: &OrbitParams,
    host: &Halo,
    fell: &[crate::assembly::Progenitor],
) -> Result<Vec<Light>, String> {
    let d = fill_draws(hs, host)?;
    let each = fell.iter().map(|p| {
        let b = body_of(c, gp, op, host, p, &d, None);
        Light {
            from: p.address.clone(),
            share: p.psi,
            at: b.t_infall_gyr,
            msun: p.mass_at_infall_msun,
            motion: (b.pos_kpc, b.vel_kpc_gyr),
        }
    });
    Ok(each.collect())
}

fn fill_draws(hs: &Haloes, host: &Halo) -> Result<Draws, String> {
    let at: Address = host.address.parse().map_err(|e| format!("{e:?}"))?;
    let stream = Stream::new(FILL_STREAM).map_err(|e| e.to_string())?;
    Ok(Draws::new(hs.seed, at, stream))
}

/// A companion at the moment it falls in, on the orbit its draws give.
// plumbing: hands its draws to `infall`.
fn body_of(
    c: &Cosmology,
    gp: &GalaxyParams,
    op: &OrbitParams,
    host: &Halo,
    p: &crate::assembly::Progenitor,
    d: &Draws,
    grip: Option<Grip>,
) -> infall::Body {
    infall::infall(
        c,
        gp,
        op,
        host.mass_at(p.z_infall),
        &p.address,
        p.mass_at_infall_msun,
        p.z_infall,
        p.t_infall_gyr,
        std::array::from_fn(|k| d.unit(p.draw_base + 2 + k as u64)),
        grip,
    )
}

/// A host galaxy fed by its tree (Chart level), with authored edits.
#[allow(clippy::too_many_arguments)]
pub fn evolve_fed(
    c: &Cosmology,
    hs: &Haloes,
    gp: &GalaxyParams,
    op: &OrbitParams,
    rp: &ResponseParams,
    host: &Halo,
    edits: &[crate::galaxy::Edit],
) -> Result<Fed, String> {
    let unfed = crate::galaxy::evolve(c, gp, host);
    let now = unfed.now.t_gyr;
    let tree = crate::assembly::tree(
        c,
        hs.seed,
        host,
        unfed.now.z,
        &hs.params.assembly,
        crate::assembly::Level::Chart,
    )?;
    let (pot, mut members) = members(c, hs, gp, op, host, &unfed, &tree, now)?;
    // A merger taken out takes its member out of the tree.
    let removed: Vec<&str> = edits
        .iter()
        .filter_map(|e| match e {
            crate::galaxy::Edit::RemoveMerger { index } => host.mergers.get(*index),
            _ => None,
        })
        .map(|mg| mg.from.as_str())
        .collect();
    members.retain(|mb| !removed.contains(&mb.progenitor.address.as_str()));
    let mut fed = fed_by(c, hs, gp, rp, host, edits, tree, members, pot, vec![]);
    if let Some(a) = fed.galaxy.assembled.as_mut() {
        a.members = fed.members.len() as u32;
        a.torn_apart = fed
            .members
            .iter()
            .filter(|mb| mb.fate.disrupted_gyr.is_some())
            .count() as u32;
    }
    Ok(fed)
}

/// The host grown with these members. It grows once to learn how much its hot
/// gas turns through time, which hardly rests on its disc, then again with
/// that gas landing where it must.
#[allow(clippy::too_many_arguments)]
pub(crate) fn fed_by(
    c: &Cosmology,
    hs: &Haloes,
    gp: &GalaxyParams,
    rp: &ResponseParams,
    host: &Halo,
    edits: &[crate::galaxy::Edit],
    tree: Tree,
    members: Vec<Member>,
    pot: Host,
    light: Vec<Light>,
) -> Fed {
    let mut arr = arrivals(c, &members);
    arr.extend(light.iter().map(|x| Arrival::Infall {
        t_gyr: x.at,
        from: x.from.clone(),
        share: x.share,
        gas: x.msun * c.p.omega_b / c.p.omega_m,
    }));
    arr.sort_by(|a, b| a.date().total_cmp(&b.date()));
    let grow = |turns: Option<&dyn Fn(f64) -> f64>| {
        crate::galaxy::evolve_feeding(c, gp, host, edits, Some((rp, &arr)), turns)
    };
    let mut fed = Fed {
        tree,
        members,
        arrivals: arr.clone(),
        galaxy: grow(None),
        host: Arc::new(pot),
        light,
    };
    // A galaxy whose past is known has a known spin too (its row's), so its gas
    // turns by that until its companions' own orbits are known as well (GH7).
    if !host.past.is_empty() {
        return fed;
    }
    let hot = crate::turning::of(c, gp, host, &fed, hs.seed).hot_turns();
    fed.galaxy = grow(Some(&|t| {
        let k = hot.partition_point(|h| h.0 <= t);
        hot.get(k.max(1) - 1).map_or(0.0, |h| h.1)
    }));
    fed
}

/// GH4: give a fed galaxy its components, so its envelope holds the remains
/// of what it tore apart.
#[allow(clippy::too_many_arguments)]
pub fn with_remains(
    fed: &mut Fed,
    c: &Cosmology,
    gp: &GalaxyParams,
    op: &OrbitParams,
    rings: &crate::rings::RingParams,
    rp: &crate::remains::RemainsParams,
    seed: sse_core::Seed,
) {
    let comps = crate::remains::components(&fed.members, &fed.host, gp, op, rings, rp, seed);
    crate::remains::name(fed, &comps, op, rp);
    let mut sats = crate::remains::satellites(&fed.members, gp, rings, rp, seed);
    crate::tails::with_own(&mut sats, &fed.members, c, gp, op, seed);
    if let Some(a) = fed.galaxy.assembled.as_mut() {
        a.components = comps;
        a.satellites = sats;
        a.pull = Some(crate::tails::Pull(fed.host.clone()));
        a.shapes_with = Some((op.clone(), rp.clone()));
    }
}
