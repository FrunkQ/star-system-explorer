//! `read_inventory` (TG11, MP8b): how much of each resource a world holds,
//! in kilograms, read off its composition (MP6) at Survey. A resource kind
//! is pack data (`provides.other.resources`): an id, a name, the matter it
//! is (an element id, an isotope id such as `he3`, or a substance such as
//! `h2o` or `ch4` on the sheet; none for a made good) and its
//! reach (crust, sea, air, surface or whole). Any of those ids is a
//! kind by itself, so a resource nobody declared still has an inventory.
//! What nothing says the amount of is "not known" (`known` false, `kg`
//! null), never zero; where only part is known, `at_least` is true.
//! No dice: the same world always holds the same amounts. What is mined
//! out (`extracted`) and what is brought in (`stock`) are kept values on
//! top (record-logic design 2.4, X3j): every resource kind gets the two kept
//! kinds `resource.<kind>.extracted` and `resource.<kind>.stock`, on any
//! address, and what a place holds is natural - extracted + stock. Goods
//! move only by `transfer`, which conserves them.

use crate::adopt::worlds_at;
use crate::err;
use crate::protocol::Response;
use serde::{Deserialize, Serialize};
use sse_chronicle::Chronicle;
use sse_core::Address;
use sse_formation::pipeline::SystemRun;
use sse_surface::composition::{compose, Composition, Level, Material, Reservoirs, Sheet};
use std::collections::{BTreeMap, BTreeSet};

/// Where a resource can be taken from.
#[derive(Clone, Copy, PartialEq, Eq, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Reach {
    Crust,
    Sea,
    Air,
    /// A giant's hydrogen and helium envelope (gas skimming).
    Envelope,
    /// Crust, sea, air, and the ice round an icy world's rock.
    #[default]
    Surface,
    /// The whole body, core and mantle included.
    Whole,
}

impl Reach {
    fn of(self, r: &Reservoirs) -> f64 {
        match self {
            Reach::Crust => r.crust_kg,
            Reach::Sea => r.sea_kg,
            Reach::Air => r.air_kg,
            Reach::Envelope => r.envelope_kg,
            Reach::Surface => r.crust_kg + r.sea_kg + r.air_kg + r.ice_kg,
            Reach::Whole => r.total(),
        }
    }
}

/// A resource kind (pack data).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Kind {
    pub id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    /// An element id or `h2o`; none for a made good (stock only).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub matter: Option<String>,
    #[serde(default)]
    pub reach: Reach,
    /// The heading it is listed under (metals, ices and liquids, gases); none:
    /// counted for a tag or a pack's own use, and not listed.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub family: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub about: Option<String>,
}

/// The flows that tag a world by what it holds: those that start when its
/// resources are counted (Alex, 1 Jan 2027: tags are put on in the flows, so
/// anyone can see the limit and change it). They read a resource kind as
/// `resource.<kind>.held`, in kilograms, and the world's own `body.mass`.
/// Held, not natural: a mined-out rock loses its tag by itself.
pub struct Taggers<'a> {
    pub flows: Vec<&'a sse_flow::Flow>,
    pub cx: sse_flow::Context<'a>,
}

impl Taggers<'_> {
    /// The tags on `thing`, and why a flow could not say. `held` gives the
    /// kilograms of a resource kind; none where no pack declares it.
    fn say(
        &self,
        thing: &str,
        mass_kg: f64,
        held: &dyn Fn(&str) -> Option<f64>,
    ) -> (Vec<String>, Vec<String>) {
        use sse_core::cbor::Value;
        use sse_physics::starts;
        let at = starts::RESOURCES_COUNTED;
        let mut on: BTreeSet<String> = BTreeSet::new();
        let mut off: BTreeSet<String> = BTreeSet::new();
        let mut why = vec![];
        for f in &self.flows {
            let mut inputs = BTreeMap::new();
            let mut subject = sse_core::predicate::Subject::default();
            for i in &f.doc.inputs {
                let kind = i
                    .kind
                    .strip_prefix("resource.")
                    .and_then(|k| k.strip_suffix(".held"));
                let v = match kind {
                    Some(k) => held(k),
                    None => (i.kind == "body.mass").then_some(mass_kg),
                };
                if let Some(v) = v {
                    subject.facts.insert(i.kind.clone(), Value::Float(v));
                    inputs.insert(i.name.clone(), v);
                }
            }
            starts::note_asked(&f.doc.id, at, thing, &subject);
            if starts::verdict(&f.doc, at, &subject, &starts::ById)
                .gives
                .is_empty()
            {
                starts::note_tags(f, at, thing, vec![]);
                continue;
            }
            match f.eval(&self.cx, &starts::given(f, &inputs)) {
                Ok(ev) => {
                    let said = ev.tags();
                    for t in &said {
                        if t.off { &mut off } else { &mut on }.insert(t.tag.clone());
                    }
                    starts::note(&f.doc.id, at, thing);
                    starts::note_tags(f, at, thing, said);
                }
                Err(e) => {
                    starts::note_tags(f, at, thing, vec![]);
                    why.push(format!("{} could not tag it: {}", f.doc.id, e.message));
                }
            }
        }
        (on.difference(&off).cloned().collect(), why)
    }
}

#[derive(Clone, PartialEq, Debug, Default, Deserialize)]
#[serde(deny_unknown_fields)]
struct Block {
    #[serde(default)]
    kinds: Vec<Kind>,
}

/// The stack's resource kinds by id (a later pack's kind of the same id wins).
#[derive(Clone, PartialEq, Debug, Default)]
pub struct Kinds {
    pub kinds: BTreeMap<String, (String, Kind)>,
}

impl Kinds {
    pub fn from_packs(found: &[(String, serde_json::Value)]) -> Result<Self, Vec<String>> {
        let mut out = Kinds::default();
        let mut problems = vec![];
        for (pack, v) in found {
            let b: Block = match serde_json::from_value(v.clone()) {
                Ok(b) => b,
                Err(e) => {
                    problems.push(format!("{pack}: resources: {e}"));
                    continue;
                }
            };
            for k in b.kinds {
                let ok = !k.id.is_empty()
                    && k.id
                        .chars()
                        .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-');
                if !ok {
                    problems.push(format!(
                        "{pack}: resource kind {:?}: ids are lower case letters, digits and dashes",
                        k.id
                    ));
                    continue;
                }
                out.kinds.insert(k.id.clone(), (pack.clone(), k));
            }
        }
        if problems.is_empty() {
            Ok(out)
        } else {
            Err(problems)
        }
    }
}

/// The record's kept kind for what has been taken from a place's natural
/// amount of `kind`, and for what has been put or made there.
pub fn extracted_kind(kind: &str) -> String {
    format!("resource.{kind}.extracted")
}
pub fn stock_kind(kind: &str) -> String {
    format!("resource.{kind}.stock")
}

/// The two kept kinds every resource kind gets (record-logic design 2.4).
/// Writers: the GM and `transfer`; a pack's own effects name them to join.
pub fn kept_kinds(kinds: &Kinds) -> Vec<sse_record::KeptKind> {
    let mut out = vec![];
    for (id, (_, k)) in &kinds.kinds {
        let name = k.name.clone().unwrap_or_else(|| id.clone());
        for (kept, describes) in [
            (
                extracted_kind(id),
                format!("{name} taken from this place's natural amount, kg"),
            ),
            (stock_kind(id), format!("{name} put or made here, kg")),
        ] {
            out.push(sse_record::KeptKind {
                id: kept,
                shape: sse_record::Shape::Number,
                unit: Some("kg".into()),
                range: Some((0.0, f64::MAX)),
                choices: vec![],
                default: None,
                tier: "surveyed".into(),
                writers: vec!["gm".into(), "transfer".into()],
                describes,
            });
        }
    }
    out
}

/// A kept number in kilograms (absent: 0).
pub fn kept_kg(state: &sse_chronicle::State, a: &Address, kind: &str) -> f64 {
    match state.get(a, kind) {
        Some(sse_core::cbor::Value::Float(f)) => *f,
        Some(sse_core::cbor::Value::Int(i)) => *i as f64,
        _ => 0.0,
    }
}

/// Natural, extracted, stock and held kilograms of `kind` at `a`.
#[derive(Clone, Copy, PartialEq, Debug, Default)]
pub struct Held {
    pub natural_kg: f64,
    pub extracted_kg: f64,
    pub stock_kg: f64,
}
impl Held {
    pub fn at(state: &sse_chronicle::State, a: &Address, kind: &str, natural_kg: f64) -> Held {
        Held {
            natural_kg,
            extracted_kg: kept_kg(state, a, &extracted_kind(kind)),
            stock_kg: kept_kg(state, a, &stock_kind(kind)),
        }
    }
    pub fn held_kg(&self) -> f64 {
        (self.natural_kg - self.extracted_kg).max(0.0) + self.stock_kg
    }
    /// Take `kg` away: stock first, then the natural amount. The new
    /// (extracted, stock), or None when the place holds less.
    pub fn take(&self, kg: f64) -> Option<(f64, f64)> {
        if kg > self.held_kg() {
            return None;
        }
        let from_stock = kg.min(self.stock_kg);
        Some((
            self.extracted_kg + (kg - from_stock),
            self.stock_kg - from_stock,
        ))
    }
    pub fn json(&self) -> serde_json::Value {
        serde_json::json!({"natural_kg": self.natural_kg, "extracted_kg": self.extracted_kg,
            "stock_kg": self.stock_kg, "held_kg": self.held_kg()})
    }
}

/// An isotope resource: its element and its mass share of that element
/// (the sheet's protosolar atom fraction), or why it cannot be counted.
type Isotope = Option<Result<(String, f64), String>>;

/// What a kind comes to at a world: kilograms and where they are, a note, and
/// whether matter of this kind may be there that nothing says the amount of.
struct Counted {
    kg: f64,
    by: serde_json::Value,
    note: Option<String>,
    more_unknown: bool,
}

impl Counted {
    fn none(note: String) -> Self {
        Counted {
            kg: 0.0,
            by: serde_json::Value::Null,
            note: Some(note),
            more_unknown: false,
        }
    }
}

/// A substance other than water: in the air where its mix is known, and as
/// the sea where the sea is made of it.
fn substance(c: &Composition, k: &Kind, id: &str, sheet: &sse_reference::Reference) -> Counted {
    let b = &c.bulk;
    let air = b.gases.get(id).copied().unwrap_or(0.0);
    let plain = sheet
        .row("substances", id)
        .and_then(|r| r.get("names")?.get("plain")?.as_str());
    let sea = b
        .other_sea
        .as_ref()
        .filter(|(liquid, _)| liquid == id || Some(liquid.as_str()) == plain)
        .map_or(0.0, |(_, kg)| *kg);
    let (kg, counted) = match k.reach {
        Reach::Air => (air, true),
        Reach::Sea => (sea, true),
        Reach::Surface | Reach::Whole => (air + sea, true),
        Reach::Crust | Reach::Envelope => (0.0, false),
    };
    let airs = matches!(k.reach, Reach::Air | Reach::Surface | Reach::Whole);
    let unread = airs && (b.air_kg > 0.0 || b.buried) && b.gases.is_empty();
    Counted {
        kg,
        by: serde_json::json!({"air_kg": air, "sea_kg": sea}),
        note: (!counted)
            .then(|| "counted only in the air and the sea".to_string())
            .or_else(|| unread.then(|| "nothing says what this air is made of".to_string())),
        more_unknown: !counted || unread,
    }
}

fn amount(
    c: &Composition,
    k: &Kind,
    iso: &Isotope,
    rows: &Sheet,
    sheet: &sse_reference::Reference,
) -> serde_json::Value {
    let mass = c.bulk.mass_kg.max(f64::MIN_POSITIVE);
    let base = serde_json::json!({
        "id": k.id,
        "name": k.name,
        "matter": k.matter,
        "reach": k.reach,
        "family": k.family,
    });
    let mut o = base.as_object().cloned().unwrap_or_default();
    let unknown = |m: Material| c.bulk.unknown.contains(&m);
    let solids = matches!(k.reach, Reach::Crust | Reach::Surface | Reach::Whole);
    // How much a giant's solids hold does not matter to anyone who cannot dig them.
    let asked = solids && !(c.bulk.buried && k.reach != Reach::Whole);
    let got = match k.matter.as_deref() {
        None => Counted::none("a made good: nothing natural, only stock".into()),
        Some("h2o") => {
            let b = &c.bulk;
            let ice = if b.buried { 0.0 } else { b.ice_kg };
            let sea = b.surface_water_kg;
            let vapour = b.gases.get("h2o").copied().unwrap_or(0.0);
            let kg = match k.reach {
                Reach::Sea => sea,
                Reach::Air => vapour,
                Reach::Surface => sea + ice + vapour,
                Reach::Whole => b.water_kg + vapour,
                Reach::Crust | Reach::Envelope => 0.0,
            };
            let dark = asked && unknown(Material::Water);
            Counted {
                kg,
                by: serde_json::json!({"sea_kg": sea, "ice_kg": ice, "air_kg": vapour,
                    "interior_kg": (b.water_kg - sea - ice).max(0.0)}),
                note: dark.then(|| "nothing says how much water this world holds".into()),
                more_unknown: dark,
            }
        }
        Some(_) if iso.is_some() => match iso {
            Some(Ok((el, share))) => {
                let r = c
                    .elements
                    .iter()
                    .find(|e| e.id == *el)
                    .and_then(|e| e.reservoirs.clone())
                    .unwrap_or_default();
                let scaled = Reservoirs {
                    core_kg: r.core_kg * share,
                    mantle_kg: r.mantle_kg * share,
                    crust_kg: r.crust_kg * share,
                    sea_kg: r.sea_kg * share,
                    air_kg: r.air_kg * share,
                    ice_kg: r.ice_kg * share,
                    envelope_kg: r.envelope_kg * share,
                };
                Counted {
                    kg: k.reach.of(&scaled),
                    by: serde_json::to_value(&scaled).unwrap_or_default(),
                    note: Some(format!(
                        "{share:.3e} of the world's {el} by mass, at the birth cloud's isotope share"
                    )),
                    more_unknown: false,
                }
            }
            Some(Err(why)) => Counted::none(why.clone()),
            None => unreachable!(),
        },
        Some(id) => match rows.elements.iter().find(|e| e.id == id) {
            Some(row) => {
                let r = c
                    .elements
                    .iter()
                    .find(|e| e.id == id)
                    .and_then(|e| e.reservoirs.clone())
                    .unwrap_or_default();
                let dark = asked && unknown(row.rides_in);
                Counted {
                    kg: k.reach.of(&r),
                    by: serde_json::to_value(&r).unwrap_or_default(),
                    note: dark.then(|| {
                        format!(
                            "nothing says how much {} went into this world's solids",
                            k.name.as_deref().unwrap_or(id).to_lowercase()
                        )
                    }),
                    more_unknown: dark,
                }
            }
            None if rows.substances.contains_key(id) => substance(c, k, id, sheet),
            None => Counted::none(format!(
                "{id} is neither an element nor a substance on the sheet: not counted yet"
            )),
        },
    };
    let Counted {
        kg,
        by,
        note,
        more_unknown,
    } = got;
    let known = !more_unknown || kg > 0.0;
    // What a giant's solids hold is there, under more gas than anything digs through.
    // A gas is not among them: it would be in its air.
    let rides = |id: &str| id == "h2o" || rows.elements.iter().any(|e| e.id == id);
    if kg <= 0.0
        && solids
        && c.bulk.buried
        && k.reach != Reach::Whole
        && k.matter.as_deref().is_some_and(rides)
    {
        o.insert("out_of_reach".into(), true.into());
    }
    o.insert("known".into(), known.into());
    if known && more_unknown {
        o.insert("at_least".into(), true.into());
    }
    if !known {
        o.insert("kg".into(), serde_json::Value::Null);
        o.insert("per_kg".into(), serde_json::Value::Null);
        o.insert("by_reservoir".into(), serde_json::Value::Null);
        if let Some(n) = note {
            o.insert("note".into(), n.into());
        }
        return serde_json::Value::Object(o);
    }
    o.insert("kg".into(), kg.into());
    o.insert("per_kg".into(), (kg / mass).into());
    o.insert("by_reservoir".into(), by);
    if let Some(n) = note {
        o.insert("note".into(), n.into());
    }
    serde_json::Value::Object(o)
}

/// The isotope a kind is matter of, if it is: its id, or `isotope:<id>` where
/// a substance has the same one (`h2` is deuterium and the hydrogen molecule).
fn isotope_of(rows: &Sheet, sheet: &sse_reference::Reference, k: &Kind) -> Isotope {
    let id = k.matter.as_deref()?;
    let id = id.strip_prefix("isotope:").unwrap_or(id);
    sheet.row("isotopes", id)?;
    Some(rows.isotope_mass_share(sheet, id).ok_or_else(|| {
        format!("the sheet does not carry {id}'s protosolar share yet: not counted")
    }))
}

/// RF2: what each way of refuelling could give at a world of this makeup: the
/// pack's balanced reactions (`nav.voyage.refuel` `makes`) on what is held,
/// and its air as it is. What nothing says the amount of is none, not zero.
pub(crate) fn sources(
    c: &Composition,
    pressure_bar: f64,
    rules: &sse_nav::refuel::RefuelRules,
    rows: &Sheet,
    sheet: &sse_reference::Reference,
) -> Result<Vec<sse_nav::refuel::SourceAt>, Response> {
    let held = |matter: &str, reach: Reach| -> Option<f64> {
        let k = Kind {
            id: matter.into(),
            name: None,
            matter: Some(matter.into()),
            reach,
            family: None,
            about: None,
        };
        // An isotope's id wins over a substance's only when it says so.
        let iso = matter
            .starts_with("isotope:")
            .then(|| isotope_of(rows, sheet, &k))
            .flatten();
        let v = amount(c, &k, &iso, rows, sheet);
        v["kg"].as_f64()
    };
    let molar = |of: &str| match of.strip_prefix("isotope:") {
        Some(i) => sheet.term_molar_mass(i, true),
        None => sheet.term_molar_mass(of, false),
    };
    let mut out = vec![];
    for (way, kind) in &rules.kinds {
        if kind.makes.is_empty() && kind.air_from_bar.is_none() {
            continue;
        }
        let mut gives: BTreeMap<String, Option<f64>> = BTreeMap::new();
        for make in &kind.makes {
            let reach: Reach = serde_json::from_value(make.reach.clone().into()).map_err(|_| {
                err(
                    "bad_pack",
                    format!("refuel {way}: {} is not a reach", make.reach),
                )
            })?;
            let mut least: Option<f64> = Some(f64::INFINITY);
            let mut dry = make.from.is_empty();
            for (of, moles) in &make.from {
                let (Some(mf), Some(mp)) = (molar(of), molar(&make.gives)) else {
                    return Err(err(
                        "bad_pack",
                        format!("refuel {way}: the sheet has no {of} or {}", make.gives),
                    ));
                };
                match held(of, reach) {
                    Some(kg) if kg > 0.0 => {
                        let made =
                            sse_physics::run("sse.composition.made_from", &[kg, *moles, mf, mp])
                                .map_err(|e| err("bad_physics", e))?[0];
                        least = least.map(|l| l.min(made));
                    }
                    Some(_) => dry = true,
                    None => least = None,
                }
            }
            if !dry {
                let had = gives.entry(make.gives.clone()).or_insert(least);
                *had = match (*had, least) {
                    (Some(a), Some(b)) => Some(a.max(b)),
                    (a, b) => a.or(b),
                };
            }
        }
        if kind.air_from_bar.is_some_and(|p| pressure_bar >= p) {
            for (gas, kg) in &c.bulk.gases {
                gives.insert(gas.clone(), Some(*kg));
            }
        }
        if !gives.is_empty() {
            // An envelope and an air are taken in flying through them.
            let flying =
                kind.air_from_bar.is_some() || kind.makes.iter().any(|m| m.reach == "envelope");
            out.push(sse_nav::refuel::SourceAt {
                way: way.clone(),
                gives,
                met_m_s: flying.then(|| {
                    sse_nav::moons::round_speed(
                        sse_physics::in_force().constants().g * c.bulk.mass_kg,
                        c.bulk.radius_m,
                    )
                }),
            });
        }
    }
    Ok(out)
}

/// As [`sources`], for every world read from a system.
pub(crate) fn sources_of(
    bodies: &[sse_surface::Body],
    run: Option<&SystemRun>,
    z: f64,
    rules: &sse_nav::refuel::RefuelRules,
    sheet: &sse_reference::Reference,
) -> Result<BTreeMap<String, Vec<sse_nav::refuel::SourceAt>>, Response> {
    let rows = Sheet::read(sheet);
    let ratio = crate::composition::star_ratio(run, sheet)?;
    bodies
        .iter()
        .map(|b| {
            let bulk = crate::composition::bulk_of(b, run, z)?;
            let c =
                compose(&rows, &bulk, &ratio, Level::Survey).map_err(|e| err("bad_physics", e))?;
            let s = sources(&c, b.pressure_bar, rules, &rows, sheet)?;
            Ok((b.address.to_string(), s))
        })
        .collect()
}

/// What plant afloat in a world's air can make of it (DV1): every way of
/// refuelling with its feed taken from the air alone, standing still in it.
pub(crate) fn from_air(
    b: &sse_surface::Body,
    run: Option<&SystemRun>,
    z: f64,
    rules: &sse_nav::refuel::RefuelRules,
    sheet: &sse_reference::Reference,
) -> Result<Vec<sse_nav::refuel::SourceAt>, Response> {
    let mut aloft = rules.clone();
    for m in aloft.kinds.values_mut().flat_map(|k| k.makes.iter_mut()) {
        if m.reach != "envelope" {
            m.reach = "air".into();
        }
    }
    let one = std::slice::from_ref(b);
    let mut out = sources_of(one, run, z, &aloft, sheet)?
        .into_values()
        .next()
        .unwrap_or_default();
    for s in &mut out {
        s.met_m_s = None;
    }
    Ok(out)
}

#[allow(clippy::too_many_arguments)]
pub(crate) fn read(
    ch: &Chronicle,
    seed: &sse_core::Seed,
    system: &Address,
    body: Option<&str>,
    kinds: Option<&[String]>,
    at_s: Option<i64>,
    run: Option<&SystemRun>,
    sheet: &sse_reference::Reference,
    declared: &Kinds,
    kept: &sse_chronicle::State,
    ship: Option<&sse_nav::Ship>,
    taggers: Option<&Taggers>,
) -> Result<Response, Response> {
    let rows = Sheet::read(sheet);
    let is_isotope = |id: &str| sheet.row("isotopes", id).is_some();
    let is_matter = |id: &str| {
        rows.substances.contains_key(id)
            || rows.elements.iter().any(|e| e.id == id)
            || is_isotope(id)
    };
    let isotope_of = |k: &Kind| isotope_of(&rows, sheet, k);
    let wanted: Vec<Kind> = match kinds {
        Some(ids) => {
            let mut out = vec![];
            for id in ids {
                if let Some((_, k)) = declared.kinds.get(id) {
                    out.push(k.clone());
                } else if is_matter(id) {
                    out.push(Kind {
                        id: id.clone(),
                        name: None,
                        matter: Some(id.clone()),
                        reach: Reach::Surface,
                        family: None,
                        about: None,
                    });
                } else {
                    return Err(err(
                        "unknown_resource",
                        format!(
                            "{id:?} is not a resource kind of this stack, nor an element or a substance on the sheet"
                        ),
                    ));
                }
            }
            out
        }
        None => declared.kinds.values().map(|(_, k)| k.clone()).collect(),
    };
    if wanted.is_empty() {
        return Err(err(
            "no_kinds",
            "name kinds: the stack declares no resource kinds (provides.other.resources)",
        ));
    }
    let want: Option<Address> = match body {
        Some(b) => Some(b.parse().map_err(|e| err("bad_address", format!("{e}")))?),
        None => None,
    };
    let ss = sse_surface::settings();
    let w = worlds_at(ch, seed, system, at_s, run, &ss)?;
    let ratio = crate::composition::star_ratio(run, sheet)?;
    let mut out = vec![];
    for b in &w.bodies {
        if want.as_ref().is_some_and(|a| *a != b.address) {
            continue;
        }
        let z = w
            .spec
            .as_ref()
            .map(|s| s.z)
            .unwrap_or(crate::adopt::DEFAULT_Z);
        let c = compose(
            &rows,
            &crate::composition::bulk_of(b, run, z)?,
            &ratio,
            Level::Survey,
        )
        .map_err(|e| err("bad_physics", e))?;
        let mut stand_ins = vec![
            "deposits are part of the crust: survey_surface's holdings say how much of it is ore"
                .to_string(),
        ];
        let held_of = |k: &Kind, v: &serde_json::Value| {
            Held::at(kept, &b.address, &k.id, v["kg"].as_f64().unwrap_or(0.0))
        };
        let kinds: Vec<serde_json::Value> = wanted
            .iter()
            .map(|k| {
                let mut v = amount(&c, k, &isotope_of(k), &rows, sheet);
                let h = held_of(k, &v);
                if let (Some(o), serde_json::Value::Object(extra)) = (v.as_object_mut(), h.json()) {
                    o.extend(extra);
                }
                v
            })
            .collect();
        // Whatever kinds were asked for, the flows see what they read.
        let held = |id: &str| {
            let (_, k) = declared.kinds.get(id)?;
            let v = amount(&c, k, &isotope_of(k), &rows, sheet);
            Some(held_of(k, &v).held_kg())
        };
        let (labels, silent) = taggers.map_or_else(Default::default, |t| {
            t.say(&b.address.to_string(), c.bulk.mass_kg, &held)
        });
        stand_ins.extend(silent);
        let refuel = match ship {
            Some(s) => {
                let rules = &sse_nav::settings().voyage.refuel;
                let at = sources(&c, b.pressure_bar, rules, &rows, sheet)?;
                Some(rules.fill(sheet, s, &at, &[]))
            }
            None => None,
        };
        let mut row = serde_json::json!({
            "body": b.address.to_string(),
            "label": b.label,
            "mass_kg": c.bulk.mass_kg,
            "source": c.bulk.source,
            "kinds": kinds,
            "labels": labels,
            "stand_ins": stand_ins,
        });
        if let Some(f) = refuel {
            row["refuel"] = serde_json::to_value(f).expect("plain data");
        }
        out.push(row);
    }
    if let (Some(a), true) = (&want, out.is_empty()) {
        return Err(err(
            "unknown_body",
            format!("{a} is not a world of {system} with a mass and a radius"),
        ));
    }
    Ok(Response::InventoryRead { bodies: out })
}
