//! BX6: discs and planets in systems of several stars (Alex's rulings 2 and
//! 4 of 26 Nov 2026, `handover/status/binaries.md`; design
//! `handover/design/SSE4-planets-in-multiples-design.md`).
//!
//! One mechanism for any number of stars. The system is a tree of nested
//! pairs (`hierarchy::from_chain`). The system's one young disc (its share
//! and radius drawn once, as for a lone star) is shared down the tree:
//!
//! - at a pair, the part of the disc outside the pair's cavity (about 2.5
//!   separations, Artymowicz and Lubow 1994) stays as a disc round both;
//!   the rest is shared between the two sides by mass;
//! - at a star, what reaches it is its own disc, cut on the outside by every
//!   pair above it (Artymowicz and Lubow's third of the separation for equal
//!   stars, scaled across mass ratios by the Roche lobe, Eggleton 1983).
//!
//! Every disc then runs the same formation stages as a lone star's
//! (`pipeline::run`), and the worlds each one makes are kept only where an
//! orbit lasts (Holman and Wiegert 1999, the `sse.stability.binary_limit_*`
//! blocks): inside the widest lasting orbit round one star, outside the
//! nearest lasting orbit round both. The same limits trim the belts, the
//! scattered disc and the comet cloud. It is an approximation, said so in
//! the fudge register: the discs do not feel each other while planets grow.

use crate::disc::{self, params_for, Disc, DiscShape};
use crate::hierarchy::{from_chain, Node};
use crate::inherit::Inheritance;
use crate::stars::{roche_lobe_fraction, Star};
use serde::{Deserialize, Serialize};
use sse_core::{Address, Seed};

pub const REF_HW99: &str = "Holman, M. J. and Wiegert, P. A. 1999, AJ 117, 621: widest lasting orbit round one star of a pair (eq. 3) and nearest round both (eq. 4)";
pub const REF_EGGLETON: &str =
    "Eggleton, P. P. 1983, ApJ 268, 368: the Roche lobe's size for any mass ratio";

/// The cavity of a disc round a pair, in separations (Artymowicz and Lubow
/// 1994: the inner edge lies at 2 to 3 separations).
pub const CAVITY_SEPARATIONS: f64 = 2.5;
/// The cut on a disc round one star of an equal pair, as a share of the
/// separation at closest approach (Artymowicz and Lubow 1994).
pub const EQUAL_CUT: f64 = 1.0 / 3.0;
/// A disc round a pair is grown only if at least this share of the gas
/// that reaches the pair lies outside its cavity. Below it there is next to
/// nothing to grow from, and growth is not run (a cut-off, fudge register).
pub const LEAST_OUTER_SHARE: f64 = 1.0e-3;
/// Holman and Wiegert fitted 0 <= e <= 0.8; a wilder pair is read at 0.8.
const HW_MAX_E: f64 = 0.8;

/// One disc of a multiple system and where its worlds may last.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct HostDisc {
    /// Its worlds are `<namespace>/body:<i>`: the system for the main disc
    /// (the heaviest), the star for a disc round one other star, or
    /// `<system>/pair:<k>` for another disc round a pair.
    pub namespace: Address,
    /// The star its worlds are written round: the star itself, or for a disc
    /// round a pair, the pair's heaviest star (the hierarchy counts both
    /// stars for a world outside the companion, as on V3 import).
    pub host: Address,
    /// The stars inside its orbits.
    pub inside: Vec<Address>,
    /// Lasting orbits lie between these, AU (`None`: no limit that side).
    pub stable_from_au: Option<f64>,
    pub stable_to_au: Option<f64>,
    /// Its share of the system's disc mass.
    pub share: f64,
    pub disc: Disc,
}

impl HostDisc {
    /// Does an orbit of this size last here?
    pub fn lasts(&self, a_au: f64) -> bool {
        self.stable_from_au.is_none_or(|x| a_au > x) && self.stable_to_au.is_none_or(|x| a_au < x)
    }
    pub fn around_pair(&self) -> bool {
        self.inside.len() > 1
    }
}

/// One pair above a disc: this side's mass, the other side's, and the orbit.
#[derive(Clone, Copy, Debug)]
struct Above {
    own: f64,
    other: f64,
    a: f64,
    e: f64,
}

/// The cut on a disc of mass `own` by `other`, AU: a third of the closest
/// approach for equal stars, scaled with the Roche lobe for other ratios.
pub fn truncation_au(own: f64, other: f64, a_au: f64, e: f64) -> f64 {
    let peri = a_au * (1.0 - e);
    EQUAL_CUT * peri * roche_lobe_fraction(own / other.max(1e-12)) / roche_lobe_fraction(1.0)
}

/// Holman and Wiegert's fits are ratios (the limit over the pair's
/// separation, from the mass share and the stretch), so the block is given
/// AU and solar masses as they are and answers in AU.
fn hw(id: &str, a_au: f64, e: f64, m1: f64, m2: f64) -> Option<f64> {
    let b = sse_physics::block(id)?;
    let ins = [a_au, e.clamp(0.0, HW_MAX_E), m1, m2, a_au];
    let out = b.eval(&ins, &[]).ok()?;
    out.get(1).copied()
}

/// Widest lasting orbit round one star (`own`) of a pair, AU (Holman and Wiegert eq. 3).
pub fn widest_round_one(own: f64, other: f64, a_au: f64, e: f64) -> Option<f64> {
    hw("sse.stability.binary_limit_one_star", a_au, e, own, other)
}

/// Nearest lasting orbit round both stars of a pair, AU (Holman and Wiegert eq. 4).
pub fn nearest_round_both(m1: f64, m2: f64, a_au: f64, e: f64) -> Option<f64> {
    hw("sse.stability.binary_limit_both_stars", a_au, e, m1, m2)
}

fn leaves(n: &Node, out: &mut Vec<usize>) {
    match n {
        Node::Body { id, .. } => out.push(id.parse().unwrap_or(0)),
        Node::Pair { a, b, .. } => {
            leaves(a, out);
            leaves(b, out);
        }
    }
}

/// A disc before its namespace is known.
struct Draft {
    stars: Vec<usize>,
    host: usize,
    mass0: f64,
    rc0: f64,
    inner_edge: f64,
    truncation: Option<f64>,
    from: Option<f64>,
    to: Option<f64>,
    pair_index: Option<u64>,
}

struct Walk<'a> {
    stars: &'a [Star],
    rc0: f64,
    pairs: u64,
    out: Vec<Draft>,
}

impl Walk<'_> {
    fn node(&mut self, n: &Node, mass_share: f64, above: &[Above]) {
        let mut inside = vec![];
        leaves(n, &mut inside);
        let host = *inside
            .iter()
            .max_by(|x, y| {
                self.stars[**x]
                    .mass
                    .total_cmp(&self.stars[**y].mass)
                    .then(y.cmp(x))
            })
            .expect("a node holds a star");
        let truncation = above
            .iter()
            .map(|p| truncation_au(p.own, p.other, p.a, p.e))
            .reduce(f64::min);
        let to = above
            .iter()
            .filter_map(|p| widest_round_one(p.own, p.other, p.a, p.e))
            .reduce(f64::min);
        let rc = truncation.map_or(self.rc0, |t| self.rc0.min(t / 3.0));
        match n {
            Node::Body { .. } => self.out.push(Draft {
                stars: inside,
                host,
                mass0: mass_share,
                rc0: rc,
                inner_edge: 0.0,
                truncation,
                from: None,
                to,
                pair_index: None,
            }),
            Node::Pair { a, b, orbit } => {
                let k = self.pairs;
                self.pairs += 1;
                let (sa, ea) = (orbit.semi_major_axis_au, orbit.eccentricity);
                let edge = CAVITY_SEPARATIONS * sa;
                // The similarity disc (gamma = 1) holds exp(-r / rc) of its gas outside r.
                let outer = if truncation.is_some_and(|t| t <= edge) {
                    0.0
                } else {
                    crate::laws::DiscLaws::held()
                        .share_inside
                        .get(&[edge, rc, 0.0])[1]
                };
                // Too little to grow from: it stays with the two sides.
                let outer = if outer >= LEAST_OUTER_SHARE {
                    outer
                } else {
                    0.0
                };
                if outer > 0.0 {
                    self.out.push(Draft {
                        stars: inside,
                        host,
                        mass0: mass_share * outer,
                        rc0: rc,
                        inner_edge: edge,
                        truncation,
                        from: nearest_round_both(a.mass(), b.mass(), sa, ea),
                        to,
                        pair_index: Some(k),
                    });
                }
                let rest = mass_share * (1.0 - outer.min(1.0));
                let total = n.mass().max(1e-12);
                for (side, other) in [(a, b), (b, a)] {
                    let mut up = vec![Above {
                        own: side.mass(),
                        other: other.mass(),
                        a: sa,
                        e: ea,
                    }];
                    up.extend_from_slice(above);
                    self.node(side, rest * side.mass() / total, &up);
                }
            }
        }
    }
}

/// Every disc of a system of two or more stars, the main (most massive) one
/// first. A lone star has none here: its disc is `disc::disc_params`.
pub fn discs(seed: &Seed, system: &Address, stars: &[Star], inh: &Inheritance) -> Vec<HostDisc> {
    if stars.len() < 2 {
        return vec![];
    }
    let Some(tree) = from_chain(stars) else {
        return vec![];
    };
    let dd = disc::disc_draws(seed, system);
    let total = tree.mass();
    let mut w = Walk {
        stars,
        rc0: dd.rc0,
        pairs: 0,
        out: vec![],
    };
    w.node(&tree, dd.frac * total, &[]);
    let mut drafts = w.out;
    // The main disc first (most gas); ties keep tree order.
    let main = drafts
        .iter()
        .enumerate()
        .max_by(|(i, x), (j, y)| x.mass0.total_cmp(&y.mass0).then(j.cmp(i)))
        .map(|(i, _)| i)
        .unwrap_or(0);
    let first = drafts.remove(main);
    drafts.insert(0, first);
    let mix = disc::mix(inh.feh, inh.alpha_fe, inh.c_o);
    let gas = dd.frac * total;
    drafts
        .into_iter()
        .enumerate()
        .map(|(i, d)| {
            let namespace = if i == 0 {
                system.clone()
            } else {
                match d.pair_index {
                    Some(k) => system.child("pair", k).expect("valid"),
                    None => stars[d.host].address.clone(),
                }
            };
            let (host_mass, host_l) = if d.stars.len() > 1 {
                (
                    d.stars.iter().map(|k| stars[*k].mass).sum(),
                    d.stars.iter().map(|k| stars[*k].life.l_zams).sum(),
                )
            } else {
                (stars[d.host].mass, stars[d.host].life.l_zams.max(1.0e-4))
            };
            let params = params_for(
                DiscShape {
                    mass0: d.mass0,
                    rc0: d.rc0,
                    inner_edge: d.inner_edge,
                    truncation: d.truncation,
                    circumbinary: d.stars.len() > 1,
                },
                host_mass,
                host_l,
                mix,
                inh.fuv_g0,
            );
            HostDisc {
                namespace,
                host: stars[d.host].address.clone(),
                inside: d.stars.iter().map(|k| stars[*k].address.clone()).collect(),
                stable_from_au: d.from,
                stable_to_au: d.to,
                share: if gas > 0.0 { d.mass0 / gas } else { 0.0 },
                disc: Disc::new(params),
            }
        })
        .collect()
}
