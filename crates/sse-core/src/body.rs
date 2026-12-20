//! The one body view (architecture review row 4, collapse R5; track BV).
//!
//! A body is stored as one row of facts, in SI units. Before this module
//! every reader of a system rebuilt its own picture of those rows: what a
//! body goes round was worked out seven times by three different rules
//! (`orbit.host` alone; `orbit.host`, then `parent`, then the address above;
//! with or without a guard against a body naming itself), "is a star" four
//! times by three rules, and the walk from a moon to its star was written
//! out by hand for one level of moons only.
//!
//! Here it is done once:
//!
//! - [`host_of`] is the one rule for what a body goes round;
//! - [`is_star`] is the one rule for what is a star (its kind, its
//!   temperature, or a V3 save's role; class is only a label, and nothing
//!   here branches on planet, moon or giant);
//! - [`Bodies`] reads every row under a system once into a [`BodyView`]
//!   (mass, radius and orbit in SI, as stored) and answers the walks every
//!   reader needs at any depth: the star a body is lit by ([`Bodies::star_of`]),
//!   the body whose orbit round that star makes its year ([`Bodies::year_of`]),
//!   and how many hosts lie between ([`Bodies::depth`]).
//!
//! A view borrows its row, so a reader that needs a fact this module does not
//! name still reads it from `view.row`, never from a second copy.

use crate::cbor::Value;
use crate::Address;
use std::collections::BTreeMap;

/// One subject's facts.
pub type Row = BTreeMap<String, Value>;
/// Facts by subject.
pub type Facts = BTreeMap<Address, Row>;

/// A fact as a number (whole numbers widen).
pub fn num(v: &Value) -> Option<f64> {
    match v {
        Value::Float(f) => Some(*f),
        Value::Int(i) => Some(*i as f64),
        _ => None,
    }
}

/// A fact as text.
pub fn text(v: &Value) -> Option<&str> {
    match v {
        Value::Text(t) => Some(t),
        _ => None,
    }
}

/// The longest chain of hosts walked before giving up (a ring of hosts).
pub const MAX_HOSTS: usize = 64;

/// What `a` goes round, named by its own row: `orbit.host`, else `parent`
/// (a V3 save's word), else the address above it. A row naming itself names
/// nothing. A V3 moon sits beside its planet and a moon handed to another
/// body keeps its address, so the named host wins over the address.
pub fn host_of(a: &Address, row: Option<&Row>) -> Option<Address> {
    row.and_then(|r| r.get("orbit.host").or_else(|| r.get("parent")))
        .and_then(text)
        .and_then(|t| t.parse::<Address>().ok())
        .filter(|h| h != a)
        .or_else(|| a.parent())
}

/// Whether a row is a star: by its kind where it says one, else by its
/// temperature or a V3 save's role. A grown giant glowing with the heat of
/// its formation carries a temperature but is written as a planet (BV3).
pub fn is_star(row: &Row) -> bool {
    match row.get("body.kind").and_then(text) {
        Some(kind) => kind == "star",
        None => {
            row.contains_key("star.effective_temperature")
                || row.get("v3.roleHint").and_then(text) == Some("star")
        }
    }
}

/// Envelope mass share above which the gas hides the ground ([`deep_envelope`]).
pub const DEEP_ENVELOPE_SHARE: f64 = 1e-3;

/// Mass above which a world with no stated envelope share may be mostly
/// gas, in Earth masses ([`deep_envelope`]).
pub const DEEP_ENVELOPE_MIN_EARTHS: f64 = 10.0;

/// Bulk density below which such a world is mostly gas, kg/m3.
pub const DEEP_ENVELOPE_MAX_DENSITY: f64 = 2500.0;

/// The one test for a gas envelope deep enough that there is no reachable
/// solid surface (BV6: worked out from the row, never a class fork). The
/// envelope's share of the mass decides when it is stated
/// (`atmosphere.h2_envelope_fraction`, formation's and anyone's edit);
/// without it, a world over 10 Earth masses whose bulk density (its whole
/// `body.radius`, not a solid radius under the gas) is below 2,500 kg/m3
/// must be mostly gas. One rule for grown and recorded worlds alike, and
/// for every reader: climate's world, the tides, the entry checks and the
/// weather all take it from here.
pub fn deep_envelope(row: &Row) -> bool {
    let f = |k: &str| row.get(k).and_then(num);
    if let Some(share) = f("atmosphere.h2_envelope_fraction").filter(|x| x.is_finite() && *x >= 0.0)
    {
        return share > DEEP_ENVELOPE_SHARE;
    }
    let (Some(mass), Some(radius)) = (
        f("body.mass").filter(|x| *x > 0.0),
        f("body.radius").filter(|x| *x > 0.0),
    ) else {
        return false;
    };
    let density = mass / (4.0 / 3.0 * crate::math::PI * radius * radius * radius);
    mass > DEEP_ENVELOPE_MIN_EARTHS * crate::sheet::M_EARTH && density < DEEP_ENVELOPE_MAX_DENSITY
}

/// An orbit as stored: SI lengths, radians.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Orbit {
    /// Semi-major axis, m; absent or not above 0 means no orbit.
    pub a_m: f64,
    pub e: f64,
    pub i_rad: f64,
    pub node_rad: f64,
    pub peri_rad: f64,
}

/// One subject under a system, read once.
#[derive(Clone, Debug, PartialEq)]
pub struct BodyView<'f> {
    pub address: Address,
    pub row: &'f Row,
    /// What it goes round ([`host_of`]); the system for a lone star.
    pub host: Option<Address>,
    pub star: bool,
    /// When a semi-major axis above 0 is stated; missing elements are 0.
    pub orbit: Option<Orbit>,
    /// Swallowed by its star (`body.engulfed`).
    pub engulfed: bool,
    /// Set loose from its star (`body.unbound`): it has left the system.
    pub unbound: bool,
}

impl<'f> BodyView<'f> {
    pub fn read(address: &Address, row: &'f Row) -> Self {
        let f = |k: &str| row.get(k).and_then(num);
        BodyView {
            address: address.clone(),
            row,
            host: host_of(address, Some(row)),
            star: is_star(row),
            orbit: f("orbit.semi_major_axis")
                .filter(|a| *a > 0.0)
                .map(|a_m| Orbit {
                    a_m,
                    e: f("orbit.eccentricity").unwrap_or(0.0),
                    i_rad: f("orbit.inclination").unwrap_or(0.0),
                    node_rad: f("orbit.ascending_node").unwrap_or(0.0),
                    peri_rad: f("orbit.argument_of_periapsis").unwrap_or(0.0),
                }),
            engulfed: row.get("body.engulfed") == Some(&Value::Bool(true)),
            unbound: row.get("body.unbound") == Some(&Value::Bool(true)),
        }
    }

    /// Still in the system: neither swallowed by its star nor set loose
    /// (BV4: a look-ahead writes either, and moons go with their planet).
    pub fn here(&self) -> bool {
        !self.engulfed && !self.unbound
    }

    /// kg, when stated and above 0. Read from the row each time: the view
    /// holds no second copy of a stored fact (R5's one accessor).
    pub fn mass_kg(&self) -> Option<f64> {
        self.num("body.mass").filter(|m| *m > 0.0)
    }

    /// m, when stated and above 0.
    pub fn radius_m(&self) -> Option<f64> {
        self.num("body.radius").filter(|r| *r > 0.0)
    }

    /// Its gas hides any ground ([`deep_envelope`]).
    pub fn deep_envelope(&self) -> bool {
        deep_envelope(self.row)
    }

    /// A number fact of its own row.
    pub fn num(&self, key: &str) -> Option<f64> {
        self.row.get(key).and_then(num)
    }

    /// A text fact of its own row.
    pub fn text(&self, key: &str) -> Option<&'f str> {
        self.row.get(key).and_then(text)
    }
}

/// Every subject under one system, read once.
#[derive(Clone, Debug, Default)]
pub struct Bodies<'f> {
    views: BTreeMap<Address, BodyView<'f>>,
}

impl<'f> Bodies<'f> {
    /// The rows of `facts` under `system` (the system's own row included).
    pub fn of(facts: &'f Facts, system: &Address) -> Self {
        Bodies {
            views: facts
                .iter()
                .filter(|(a, _)| system.contains(a))
                .map(|(a, r)| (a.clone(), BodyView::read(a, r)))
                .collect(),
        }
    }

    pub fn get(&self, a: &Address) -> Option<&BodyView<'f>> {
        self.views.get(a)
    }

    /// In address order.
    pub fn iter(&self) -> impl Iterator<Item = &BodyView<'f>> {
        self.views.values()
    }

    /// The view of what `a` goes round, when it is under the system.
    pub fn host(&self, a: &Address) -> Option<&BodyView<'f>> {
        self.views
            .get(a)?
            .host
            .as_ref()
            .and_then(|h| self.views.get(h))
    }

    /// `a`'s hosts, nearest first, while they are under the system; stops at
    /// a star (included) and after [`MAX_HOSTS`].
    pub fn hosts(&self, a: &Address) -> Vec<&BodyView<'f>> {
        let mut out: Vec<&BodyView<'f>> = vec![];
        let mut at = a;
        while out.len() < MAX_HOSTS {
            let Some(h) = self.host(at) else { break };
            if out.iter().any(|x| x.address == h.address) || h.address == *a {
                break;
            }
            out.push(h);
            if h.star {
                break;
            }
            at = &h.address;
        }
        out
    }

    /// The star `a` is lit by: its nearest host that is a star, at any depth
    /// (a planet's star, a moon's planet's star, a moon of a moon's). None
    /// when no host is a star.
    pub fn star_of(&self, a: &Address) -> Option<&BodyView<'f>> {
        self.hosts(a).into_iter().find(|h| h.star)
    }

    /// The body whose orbit round [`star_of`](Self::star_of) makes `a`'s year:
    /// `a` itself when it goes round the star, its planet for a moon, at any
    /// depth. None when no host is a star.
    pub fn year_of(&self, a: &Address) -> Option<&BodyView<'f>> {
        let hosts = self.hosts(a);
        let k = hosts.iter().position(|h| h.star)?;
        match k {
            0 => self.views.get(a),
            _ => Some(hosts[k - 1]),
        }
    }

    /// How many hosts lie between `a` and its star: 0 round a star, 1 for a
    /// moon, 2 for a moon of a moon. None when no host is a star.
    pub fn depth(&self, a: &Address) -> Option<usize> {
        self.hosts(a).iter().position(|h| h.star)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn row(pairs: &[(&str, Value)]) -> Row {
        pairs
            .iter()
            .map(|(k, v)| (k.to_string(), v.clone()))
            .collect()
    }
    fn at(s: &str) -> Address {
        s.parse().unwrap()
    }
    fn t(s: &str) -> Value {
        Value::Text(s.into())
    }

    fn system() -> Facts {
        let mut f = Facts::new();
        f.insert(at("u:t/sys:x"), row(&[("name", t("X"))]));
        f.insert(
            at("u:t/sys:x/star:0"),
            row(&[("star.effective_temperature", Value::Float(5772.0))]),
        );
        f.insert(
            at("u:t/sys:x/body:1"),
            row(&[
                ("body.mass", Value::Float(6e24)),
                ("orbit.host", t("u:t/sys:x/star:0")),
                ("orbit.semi_major_axis", Value::Float(1.5e11)),
            ]),
        );
        // A moon named by its host, and a moon of that moon by its address.
        f.insert(
            at("u:t/sys:x/body:2"),
            row(&[
                ("body.mass", Value::Float(7e22)),
                ("orbit.host", t("u:t/sys:x/body:1")),
                ("orbit.semi_major_axis", Value::Float(3.8e8)),
            ]),
        );
        f.insert(
            at("u:t/sys:x/body:2/body:0"),
            row(&[("body.mass", Value::Int(1_000_000))]),
        );
        f
    }

    #[test]
    fn walks_to_the_star_at_any_depth() {
        let f = system();
        let b = Bodies::of(&f, &at("u:t/sys:x"));
        let star = at("u:t/sys:x/star:0");
        for (a, depth, year) in [
            ("u:t/sys:x/body:1", 0, "u:t/sys:x/body:1"),
            ("u:t/sys:x/body:2", 1, "u:t/sys:x/body:1"),
            ("u:t/sys:x/body:2/body:0", 2, "u:t/sys:x/body:1"),
        ] {
            assert_eq!(b.star_of(&at(a)).map(|v| &v.address), Some(&star), "{a}");
            assert_eq!(b.depth(&at(a)), Some(depth), "{a}");
            assert_eq!(
                b.year_of(&at(a)).map(|v| v.address.to_string()),
                Some(year.into()),
                "{a}"
            );
        }
        // The star itself goes round no star; the system is no body's star.
        assert_eq!(b.star_of(&star), None);
        assert_eq!(
            b.get(&at("u:t/sys:x/body:2/body:0")).unwrap().mass_kg(),
            Some(1e6)
        );
    }

    #[test]
    fn one_host_rule() {
        let a = at("u:t/sys:x/body:1");
        assert_eq!(host_of(&a, None), Some(at("u:t/sys:x")));
        // A row naming itself names nothing; `parent` stands in for `orbit.host`.
        assert_eq!(
            host_of(&a, Some(&row(&[("orbit.host", t("u:t/sys:x/body:1"))]))),
            Some(at("u:t/sys:x"))
        );
        assert_eq!(
            host_of(&a, Some(&row(&[("parent", t("u:t/sys:x/body:9"))]))),
            Some(at("u:t/sys:x/body:9"))
        );
        assert!(is_star(&row(&[("body.kind", t("star"))])));
        assert!(is_star(&row(&[("v3.roleHint", t("star"))])));
        assert!(!is_star(&row(&[("body.kind", t("planet"))])));
        // A grown giant glowing with its formation's heat is still a planet.
        assert!(!is_star(&row(&[
            ("body.kind", t("planet")),
            ("star.effective_temperature", Value::Float(400.0)),
        ])));
        assert!(is_star(&row(&[(
            "star.effective_temperature",
            Value::Float(5772.0)
        )])));
    }

    #[test]
    fn a_ring_of_hosts_ends() {
        let mut f = Facts::new();
        f.insert(
            at("u:t/sys:y/body:1"),
            row(&[("orbit.host", t("u:t/sys:y/body:2"))]),
        );
        f.insert(
            at("u:t/sys:y/body:2"),
            row(&[("orbit.host", t("u:t/sys:y/body:1"))]),
        );
        let b = Bodies::of(&f, &at("u:t/sys:y"));
        assert_eq!(b.hosts(&at("u:t/sys:y/body:1")).len(), 1);
        assert_eq!(b.star_of(&at("u:t/sys:y/body:1")), None);
    }

    #[test]
    fn envelope_depth_is_read_off_the_row() {
        let f = Value::Float;
        let me = crate::sheet::M_EARTH;
        // Jupiter as catalogued: 318 Earth masses in a 69,911 km ball, 1,326 kg/m3.
        let jupiter = row(&[("body.mass", f(1.898e27)), ("body.radius", f(6.9911e7))]);
        assert!(deep_envelope(&jupiter));
        // A rocky super-Earth: 12 Earth masses but dense.
        let rock = row(&[("body.mass", f(12.0 * me)), ("body.radius", f(1.9e7 / 1.5))]);
        assert!(!deep_envelope(&rock));
        // The envelope share decides when stated, whatever the size.
        let mini = row(&[
            ("body.mass", f(3.0 * me)),
            ("body.radius", f(1.4e7)),
            ("atmosphere.h2_envelope_fraction", f(0.02)),
        ]);
        assert!(deep_envelope(&mini));
        let stripped = row(&[
            ("body.mass", f(1.898e27)),
            ("body.radius", f(6.9911e7)),
            ("atmosphere.h2_envelope_fraction", f(0.0)),
        ]);
        assert!(!deep_envelope(&stripped));
        // A solid radius under the gas is not the bulk: a giant with its core's
        // radius on record is still a giant.
        let mut cored = jupiter.clone();
        cored.insert("body.solid_radius".into(), f(1.0e7));
        assert!(deep_envelope(&cored));
        let v = BodyView::read(&at("u:t/sys:y/body:5"), &cored);
        assert!(v.deep_envelope());
        // Nothing to go on: no envelope.
        assert!(!deep_envelope(&row(&[("body.mass", f(1.898e27))])));
    }
}
