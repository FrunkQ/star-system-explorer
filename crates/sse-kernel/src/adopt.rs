//! Kernel ops that bring whole systems into an open universe and read them
//! back (asked for by the UI track): `adopt` (an SSE 3 import or a formation
//! run as a handful of events), the aged-state write-back of
//! `commit_look_ahead`, and `resolved_system` (facts, a SystemSpec for
//! `look_ahead`, S0 envelopes and S1 tiles).
//!
//! Field names and units follow the importer (`docs/v3-save-fields.md`): SI,
//! angles in radians, `orbit.host` and `parent` as address text.

use crate::err;
use crate::protocol::{FormationRequest, Response, TileRequest};
use crate::starshine::{self, Shines};
use crate::systems;
use sse_chronicle::{Chronicle, Event, Evidence, Publisher, UniverseTime};
use sse_core::cbor::Value;
use sse_core::math as m;
use sse_core::order::Order as _;
use sse_core::quantity::consts::{AU, JULIAN_YEAR, L_SUN, R_EARTH, R_SUN};
use sse_core::{Address, ContentHash, Seed};
use sse_flow::SourceLabel;
use sse_formation::pipeline::SystemRun;
use sse_time::epoch::{DebrisSpec, PlanetSpec, SystemSpec};
use sse_time::worlds::WorldSpec;
use std::collections::{BTreeMap, BTreeSet};

/// Event kinds written here.
pub const ADOPT_V3: &str = "adopt.v3";
pub const ADOPT_FORMATION: &str = "adopt.formation";
pub const TIME_AGED: &str = "time.aged";

/// Masses as the importer uses them.
pub const M_SUN_KG: f64 = sse_core::sheet::M_SUN;

/// The serde name of a plain enum value (kebab-case labels).
pub(crate) fn json_name<T: serde::Serialize>(v: &T) -> String {
    serde_json::to_value(v)
        .ok()
        .and_then(|x| x.as_str().map(str::to_string))
        .unwrap_or_default()
}
pub const M_EARTH_KG: f64 = sse_core::sheet::M_EARTH;
/// Metal mass fraction assumed when a system has no `star.metallicity_z` fact.
pub const DEFAULT_Z: f64 = sse_formation::hurley::Z_SUN;
/// Most tiles one `resolved_system` builds.
pub const MAX_TILES: usize = 24;

pub(crate) type Facts = BTreeMap<Address, BTreeMap<String, Value>>;
use crate::world_chains::Sets;

pub(crate) fn f(x: f64) -> Value {
    Value::Float(x)
}
pub(crate) fn t(s: &str) -> Value {
    Value::Text(s.to_string())
}
fn deg(x: f64) -> f64 {
    x * (m::PI / 180.0)
}
pub(crate) fn as_f64(v: &Value) -> Option<f64> {
    match v {
        Value::Float(x) => Some(*x),
        Value::Int(i) => Some(*i as f64),
        _ => None,
    }
}
pub(crate) fn as_text(v: &Value) -> Option<&str> {
    match v {
        Value::Text(s) => Some(s),
        _ => None,
    }
}

#[allow(clippy::too_many_arguments)]
fn event(
    ch: &Chronicle,
    kind: &str,
    subject: Vec<Address>,
    at: UniverseTime,
    set: Facts,
    data: Option<Value>,
    causes: Vec<ContentHash>,
    evidence: Evidence,
    publisher: Publisher,
) -> Result<Event, Response> {
    let mut body = crate::author::author_event(kind, at, ch.next_stamp(), set, publisher);
    body.subject = subject;
    body.payload.data = data;
    body.causes = causes;
    body.evidence = evidence;
    crate::author::seal(body)
}

fn json_value(j: &serde_json::Value) -> Result<Value, Response> {
    serde_json::from_value(j.clone()).map_err(|e| err("bad_value", e.to_string()))
}

// ------------------------------------------------------------------ adopt

/// What `adopt` writes, before it is appended.
pub(crate) struct Adoption {
    pub events: Vec<Event>,
    pub systems: Vec<String>,
    pub facts: u32,
    /// Formation adoptions: the run, cached for `resolved_system`.
    pub run: Option<(String, SystemRun)>,
    /// V3 adoptions: the notes, routes, tags and hidden things the save
    /// carried, for the campaign record once the facts are in.
    pub record: Option<sse_import_v3::Record>,
}

fn universe_key(root: &Address) -> Result<String, Response> {
    if root.segments().len() != 1 {
        return Err(err(
            "bad_address",
            format!("adopt needs the universe's root, not {root}"),
        ));
    }
    Ok(root.last().key().to_string())
}

fn refuse_existing(ch: &Chronicle, systems: &[Address]) -> Result<(), Response> {
    let st = ch.state_at(UniverseTime::seconds(i64::MAX));
    for s in systems {
        if st.facts.keys().any(|a| s.contains(a)) {
            return Err(err(
                "already_adopted",
                format!("{s} already has facts in this universe"),
            ));
        }
    }
    Ok(())
}

/// A system grown from a drawn star (`from_star`) may hold the star's own
/// promotion record at its address, and nothing else.
fn refuse_existing_but_the_star(ch: &Chronicle, system: &Address) -> Result<(), Response> {
    let st = ch.state_at(UniverseTime::seconds(i64::MAX));
    let ok = st
        .facts
        .iter()
        .filter(|(a, _)| system.contains(a))
        .all(|(a, f)| a == system && f.contains_key(crate::cosmos::STAR_DESCRIPTION));
    if !ok {
        return Err(err(
            "already_adopted",
            format!("{system} already has a system grown in this universe"),
        ));
    }
    Ok(())
}

pub(crate) fn adopt(
    ch: &Chronicle,
    root: &Address,
    import_v3: Option<String>,
    formation: Option<FormationRequest>,
    occurred_at_s: Option<i64>,
    from_star: Option<&str>,
) -> Result<Adoption, Response> {
    let at = UniverseTime::seconds(occurred_at_s.unwrap_or(0));
    match (import_v3, formation) {
        (Some(save), None) => adopt_v3(ch, root, &save, at),
        (None, Some(req)) => adopt_formation(ch, root, req, at, from_star.is_some()),
        _ => Err(err(
            "bad_request",
            "give one of import_v3 (a save's text) or formation (run_formation fields)",
        )),
    }
}

fn adopt_v3(
    ch: &Chronicle,
    root: &Address,
    save: &str,
    at: UniverseTime,
) -> Result<Adoption, Response> {
    let st = ch.state_at(UniverseTime::seconds(i64::MAX));
    // Several V3 files share one campaign: the systems already here keep
    // their keys and a clash takes `-2`, `-3`, ...
    let taken: std::collections::BTreeSet<String> = st
        .facts
        .keys()
        .filter(|a| a.segments().len() == 2 && a.last().kind() == "sys")
        .map(|a| a.last().key().trim_start_matches('@').to_string())
        .collect();
    let mut im = sse_import_v3::import_into(save, &universe_key(root)?, &taken)
        .map_err(|e| err("import_failed", e.0))?;
    let source = Value::Text(im.report.source.clone());
    if st
        .facts
        .values()
        .any(|f| f.get("import.v3.source") == Some(&source))
    {
        return Err(err(
            "already_imported",
            "this V3 file is already in this campaign",
        ));
    }
    // The campaign's own facts from an earlier file stay as they are.
    if let Some(row) = im.facts.get_mut(root) {
        if let Some(have) = st.facts.get(root) {
            row.retain(|k, _| !have.contains_key(k));
        }
    }
    drop(st);
    let said = rehome_barycentres(&mut im.facts);
    im.report.barycentres_mapped = said;
    let systems: Vec<Address> = im
        .facts
        .keys()
        .filter(|a| a.segments().len() == 2 && a.last().kind() == "sys")
        .cloned()
        .collect();
    refuse_existing(ch, &systems)?;
    let subject = if systems.is_empty() {
        vec![root.clone()]
    } else {
        systems.clone()
    };
    let mut events: Vec<Event> = vec![];
    let mut count = 0u32;
    let mut scratch = ch.clone();
    for ev in [
        Evidence::Authored,
        Evidence::Catalogued,
        Evidence::AuthoredImpossible,
    ] {
        let mut set: Facts = BTreeMap::new();
        for (a, fields) in &im.facts {
            let mut row = BTreeMap::new();
            for (k, fact) in fields.iter().filter(|(_, x)| x.evidence == ev) {
                row.insert(k.clone(), json_value(&fact.value)?);
            }
            if !row.is_empty() {
                count += row.len() as u32;
                set.insert(a.clone(), row);
            }
        }
        if set.is_empty() && !events.is_empty() {
            continue;
        }
        let first = events.first().map(|e| e.id);
        let data = match first {
            None => Some(json_value(&serde_json::json!({
                "source": "v3",
                "report": serde_json::to_value(&im.report).expect("plain data"),
            }))?),
            Some(_) => None,
        };
        let e = event(
            &scratch,
            ADOPT_V3,
            subject.clone(),
            at,
            set,
            data,
            first.into_iter().collect(),
            ev,
            Publisher::new("sse.import-v3", "adopt", sse_import_v3::IMPORTER_VERSION),
        )?;
        scratch
            .append(e.clone())
            .map_err(|x| err("chronicle", format!("{x}")))?;
        events.push(e);
    }
    Ok(Adoption {
        events,
        systems: subject.iter().map(|a| a.to_string()).collect(),
        facts: count,
        run: None,
        record: Some(im.record),
    })
}

type V3Facts = BTreeMap<Address, BTreeMap<String, sse_import_v3::Fact>>;

fn is_bary(a: &Address) -> bool {
    a.last().kind() == "bary"
}

fn text_of(row: Option<&BTreeMap<String, sse_import_v3::Fact>>, k: &str) -> Option<String> {
    row?.get(k)?.value.as_str().map(str::to_owned)
}

/// The members of a V3 barycentre: its `v3.memberIds` (addresses, as the
/// importer resolves them) that are in the save, in V3's order.
fn bary_members(facts: &V3Facts, b: &Address) -> Vec<Address> {
    let listed: Vec<Address> = facts
        .get(b)
        .and_then(|r| r.get("v3.memberIds"))
        .and_then(|f| f.value.as_array())
        .map(|xs| {
            xs.iter()
                .filter_map(|x| x.as_str()?.parse::<Address>().ok())
                .filter(|a| a != b && facts.contains_key(a))
                .collect()
        })
        .unwrap_or_default();
    listed
}

/// A node's mass: its own `body.mass`, or for a barycentre its members' sum.
fn node_mass(facts: &V3Facts, a: &Address, depth: u32) -> f64 {
    if depth > 16 {
        return 0.0;
    }
    if is_bary(a) {
        return bary_members(facts, a)
            .iter()
            .map(|x| node_mass(facts, x, depth + 1))
            .sum();
    }
    facts
        .get(a)
        .and_then(|r| r.get("body.mass"))
        .and_then(|f| f.value.as_f64())
        .filter(|x| x.is_finite() && *x > 0.0)
        .unwrap_or(0.0)
}

/// The heaviest member of a barycentre (the first listed on a tie).
fn heaviest(facts: &V3Facts, members: &[Address]) -> Option<Address> {
    let mut best: Option<(&Address, f64)> = None;
    for x in members {
        let mx = node_mass(facts, x, 0);
        if best.is_none_or(|(_, mb)| mx > mb) {
            best = Some((x, mx));
        }
    }
    best.map(|(x, _)| x.clone())
}

/// The body that stands for a node: a body itself, or the body at the bottom
/// of a barycentre's heaviest members.
fn anchor(facts: &V3Facts, a: &Address) -> Option<Address> {
    let mut at = a.clone();
    for _ in 0..16 {
        if !is_bary(&at) {
            return Some(at);
        }
        at = heaviest(facts, &bary_members(facts, &at))?;
    }
    None
}

fn orbit_keys(row: &BTreeMap<String, sse_import_v3::Fact>) -> Vec<String> {
    row.keys()
        .filter(|k| k.starts_with("orbit."))
        .cloned()
        .collect()
}

/// V3 barycentre nodes onto the hierarchy (BC1: a barycentre always, no
/// barycentre objects). In a V3 save the members of a pair orbit a massless
/// `bary:N`, each at its own distance from it. SSE4 keeps only each body's
/// host and works the barycentre out (`orbits_at`), so on import:
/// - the heaviest member (its anchor body, for a nested pair) takes the pair's
///   own orbit round its host, or orbits nothing when the pair is the root;
/// - each other member orbits that body, at the pair's separation (its own
///   distance plus the heavy member's, or scaled by the masses when that is
///   not given), keeping its own shape, angles and phase;
/// - anything else that orbited the barycentre (a planet round both stars)
///   orbits the heavy body with its elements unchanged: the hierarchy counts
///   both stars for a world outside the companion;
/// - the barycentre's row is left out; its `v3.*` facts go to that body as
///   `v3.pair.<bary:N>.<name>`.
///
/// Returns one line per barycentre for the import report.
pub(crate) fn rehome_barycentres(facts: &mut V3Facts) -> Vec<String> {
    use sse_import_v3::Fact;
    let barys: Vec<Address> = facts.keys().filter(|a| is_bary(a)).cloned().collect();
    if barys.is_empty() {
        return vec![];
    }
    let member_of: BTreeMap<Address, Address> = barys
        .iter()
        .flat_map(|b| {
            bary_members(facts, b)
                .into_iter()
                .map(move |x| (x, b.clone()))
        })
        .collect();
    let mut said = vec![];
    // Writes are worked out from the save as read, then applied together, so
    // the order barycentres are visited in never matters.
    let mut writes: Vec<(Address, BTreeMap<String, Fact>, String)> = vec![];
    let mut mapped: BTreeMap<Address, Address> = BTreeMap::new();
    for b in &barys {
        let members = bary_members(facts, b);
        let (Some(heavy), Some(primary)) = (heaviest(facts, &members), anchor(facts, b)) else {
            said.push(format!(
                "{b}: no members in the save; what orbited it is left unplaced"
            ));
            continue;
        };
        mapped.insert(b.clone(), primary.clone());
        let host_of = |x: &Address| -> Option<String> {
            let h: Address = text_of(facts.get(x), "orbit.host")?.parse().ok()?;
            Some(match is_bary(&h) {
                true => anchor(facts, &h)?.to_string(),
                false => h.to_string(),
            })
        };
        // The heavy side carries the pair's own orbit, unless the pair is a
        // member of a wider pair, which places it.
        if !member_of.contains_key(b) {
            let mut row: BTreeMap<String, Fact> = BTreeMap::new();
            if let Some(src) = facts.get(b) {
                for k in orbit_keys(src) {
                    row.insert(k.clone(), src[&k].clone());
                }
            }
            let parent = text_of(facts.get(b), "parent");
            match host_of(b) {
                Some(h) => {
                    row.insert(
                        "orbit.host".into(),
                        Fact {
                            value: h.clone().into(),
                            evidence: Evidence::Authored,
                        },
                    );
                    row.insert(
                        "parent".into(),
                        Fact {
                            value: h.into(),
                            evidence: Evidence::Authored,
                        },
                    );
                }
                None => {
                    if let Some(p) = parent.and_then(|p| p.parse::<Address>().ok()) {
                        let p = if is_bary(&p) {
                            anchor(facts, &p)
                        } else {
                            Some(p)
                        };
                        if let Some(p) = p {
                            row.insert(
                                "parent".into(),
                                Fact {
                                    value: p.to_string().into(),
                                    evidence: Evidence::Authored,
                                },
                            );
                        }
                    }
                }
            }
            writes.push((primary.clone(), row, "heavy".into()));
        }
        let m_heavy = node_mass(facts, &heavy, 0);
        let a_heavy = facts
            .get(&heavy)
            .and_then(|r| r.get("orbit.semi_major_axis"))
            .and_then(|f| f.value.as_f64());
        let mut names = vec![primary.to_string()];
        for x in members.iter().filter(|x| **x != heavy) {
            let Some(target) = anchor(facts, x) else {
                continue;
            };
            let Some(src) = facts.get(x) else { continue };
            let mut row: BTreeMap<String, Fact> = BTreeMap::new();
            for k in orbit_keys(src) {
                row.insert(k.clone(), src[&k].clone());
            }
            let m_x = node_mass(facts, x, 0);
            if let Some(a_x) = src
                .get("orbit.semi_major_axis")
                .and_then(|f| f.value.as_f64())
            {
                let sep = match a_heavy {
                    Some(ah) => a_x + ah,
                    None if m_heavy > 0.0 => a_x * (m_heavy + m_x) / m_heavy,
                    None => a_x,
                };
                row.insert(
                    "orbit.semi_major_axis".into(),
                    Fact {
                        value: sep.into(),
                        evidence: src["orbit.semi_major_axis"].evidence,
                    },
                );
            }
            for k in ["orbit.host", "parent"] {
                row.insert(
                    k.into(),
                    Fact {
                        value: primary.to_string().into(),
                        evidence: Evidence::Authored,
                    },
                );
            }
            names.push(target.to_string());
            writes.push((target, row, "companion".into()));
        }
        said.push(format!(
            "{b}: the pair {} now orbit {primary} (its heaviest member); the barycentre is worked out, not kept",
            names.join(" and ")
        ));
    }
    // Everything else that named a barycentre as host or parent names its body.
    let written: Vec<Address> = writes.iter().map(|(a, _, _)| a.clone()).collect();
    for (a, row) in facts.iter_mut() {
        if is_bary(a) || written.contains(a) {
            continue;
        }
        for k in ["orbit.host", "parent"] {
            let to = row
                .get(k)
                .and_then(|f| f.value.as_str())
                .and_then(|s| s.parse::<Address>().ok())
                .and_then(|h| mapped.get(&h).cloned());
            if let (Some(to), Some(f)) = (to, row.get_mut(k)) {
                f.value = to.to_string().into();
            }
        }
    }
    for (a, row, _) in writes {
        let r = facts.entry(a).or_default();
        for k in orbit_keys(r) {
            r.remove(&k);
        }
        r.remove("parent");
        r.extend(row);
    }
    // The pair's own hand-set V3 facts (its name, a Lagrange point it rides)
    // go with the body that stands for it, so nothing authored is lost.
    for (b, primary) in &mapped {
        let Some(row) = facts.remove(b) else { continue };
        let seg = format!("{}:{}", b.last().kind(), b.last().key());
        let kept: Vec<(String, Fact)> = row
            .into_iter()
            .filter_map(|(k, f)| {
                let rest = match k.as_str() {
                    "name" | "import.v3.id" => k.as_str(),
                    _ => k.strip_prefix("v3.")?,
                };
                Some((format!("v3.pair.{seg}.{rest}"), f))
            })
            .collect();
        facts.entry(primary.clone()).or_default().extend(kept);
    }
    said
}

/// Formation's hand-off kinds a grown world's adoption writes as they are
/// handed over (BV3); the rest of the hand-off is formation's working.
const HANDED_OVER: [&str; 6] = [
    "interior.core_mass_fraction",
    "interior.water_mass_fraction",
    "atmosphere.h2_envelope_fraction",
    "early.magma_ocean_end",
    "interior.mantle_water",
    "early.giant_impact_share",
];

/// Facts of a formation run, in the importer's field names. Orbit angles are
/// the ones `sse-time` draws for the run (`spec_from_run`), so a look-ahead of
/// the adopted system starts from exactly these orbits.
pub(crate) fn run_facts(run: &SystemRun) -> Facts {
    let h = &run.history;
    let spec = sse_time::generated::spec_from_run(run);
    let mut out: Facts = BTreeMap::new();
    let sys = h.manifest.system.clone();
    let mut row = BTreeMap::new();
    let age_s = spec.age_myr * 1.0e6 * JULIAN_YEAR;
    row.insert("system.age".to_string(), f(age_s));
    row.insert(
        BIRTH_FIELD.to_string(),
        Value::Int(i128::from(spec.birth_s)),
    );
    row.insert("star.metallicity_z".to_string(), f(h.inheritance.z));
    // BV3: what the system inherited from its birth cloud, which every
    // world's interior reads (its carbon, its heating isotopes).
    row.insert("star.c_o".to_string(), f(h.inheritance.c_o));
    row.insert("system.k40_relative".to_string(), f(h.inheritance.k40_rel));
    row.insert(
        "system.r_process_relative".to_string(),
        f(h.inheritance.r_process_rel),
    );
    row.insert("system.pipeline".to_string(), t(&run.pipeline));
    out.insert(sys.clone(), row);
    let fits = sse_formation::hurley::Fits::new(h.inheritance.z);
    let tags = sse_formation::stars::stability(&h.stars);
    // GP3: a multiple's stars are aged together through their history (the
    // pair stepper, with the stack's pair settings and rule table), and are
    // written as they are now; a lone star reads its own life line. Without
    // time settings in the stack the stars stay as they would alone.
    let aged = match sse_physics::try_read::<sse_time::epoch::TimeSettings>() {
        Ok(time) => sse_time::aged_pairs::aged_stars(run, &time).unwrap_or_else(|e| {
            // Said, not hidden: the stars stay as they would alone.
            if let Some(r) = out.get_mut(&sys) {
                r.insert(
                    "system.pairs_unaged".to_string(),
                    t(&format!("the stars could not be aged together: {e}")),
                );
            }
            None
        }),
        Err(_) => None,
    };
    for (k, star) in h.stars.iter().enumerate() {
        let s = star.life.state_at(&fits, spec.age_myr);
        let together = aged
            .as_ref()
            .and_then(|a| a.stars.get(&star.address.to_string()));
        let mut row = BTreeMap::new();
        row.insert("body.kind".to_string(), t("star"));
        row.insert("parent".to_string(), t(&sys.to_string()));
        match together {
            Some(x) => {
                let n = &x.now;
                row.insert("body.mass".to_string(), f(n.mass_msun * M_SUN_KG));
                row.insert("body.radius".to_string(), f(n.radius_rsun * R_SUN));
                row.insert("star.effective_temperature".to_string(), f(n.teff_k));
                row.insert("star.luminosity".to_string(), f(n.luminosity_lsun * L_SUN));
                row.insert("star.phase".to_string(), t(&n.phase));
                row.insert(
                    "star.initial_mass".to_string(),
                    f(x.initial_mass_msun * M_SUN_KG),
                );
                row.insert("star.lobe_fill".to_string(), f(n.lobe_fill));
                if x.transfer_msun_yr > 0.0 {
                    row.insert(
                        "star.transfer_rate".to_string(),
                        f(x.transfer_msun_yr * M_SUN_KG / JULIAN_YEAR),
                    );
                }
                if x.merged {
                    row.insert("star.merged".to_string(), Value::Bool(true));
                }
                if x.unbound {
                    row.insert("star.unbound".to_string(), Value::Bool(true));
                }
                if !x.history.is_empty() {
                    row.insert("star.pair_history".to_string(), t(&x.history.join(" ")));
                }
            }
            None => {
                // BV3: the mass it was born with sets its life line, which
                // its worlds' climates follow from the day each formed.
                row.insert(
                    "star.initial_mass".to_string(),
                    f(star.life.initial_mass * M_SUN_KG),
                );
                row.insert("body.mass".to_string(), f(s.mass * M_SUN_KG));
                row.insert("body.radius".to_string(), f(s.radius * R_SUN));
                row.insert("star.effective_temperature".to_string(), f(s.teff));
                row.insert("star.luminosity".to_string(), f(s.luminosity * L_SUN));
                row.insert("star.phase".to_string(), t(s.phase.label()));
            }
        }
        let own =
            sse_formation::body::self_light(&fits, star.life.initial_mass, spec.age_myr, None);
        row.insert("body.light_source".to_string(), t(&json_name(&own.source)));
        if let Some(tag) = &tags[k] {
            let word = if tag.stable { "stable" } else { "unstable" };
            row.insert("orbit.stability".to_string(), t(word));
            row.insert("orbit.stability_why".to_string(), t(&tag.why));
        }
        if k > 0 {
            if let Some(o) = &star.orbit {
                // The orbit it is on now when aged with its partners (none
                // once merged or set loose), else the one it was born on.
                let now = match together {
                    Some(x) => x.orbit.map(|(a, e, _)| (a, e)),
                    None => Some((o.semi_major_axis_au, o.eccentricity)),
                };
                if let Some((a, e)) = now {
                    row.insert("orbit.host".to_string(), t(&h.stars[0].address.to_string()));
                    row.insert("orbit.semi_major_axis".to_string(), f(a * AU));
                    row.insert("orbit.eccentricity".to_string(), f(e));
                }
            }
        }
        out.insert(star.address.clone(), row);
    }
    // BX6: a companion's worlds are written round their own star.
    let theirs = sse_time::generated::companion_planets(run);
    for (w, p) in run.worlds.iter().zip(&run.protoplanets) {
        let addr = p.address.to_string();
        let (host, ps) = match spec.planets.iter().find(|x| x.address == addr) {
            Some(ps) => (h.stars[0].address.to_string(), ps),
            None => match theirs.iter().find(|(_, x)| x.address == addr) {
                Some((k, ps)) => (h.stars[*k].address.to_string(), ps),
                None => continue,
            },
        };
        let mut row = BTreeMap::new();
        row.insert("body.kind".to_string(), t("planet"));
        row.insert("parent".to_string(), t(&host));
        row.insert("orbit.host".to_string(), t(&host));
        row.insert("body.mass".to_string(), f(ps.mass_me * M_EARTH_KG));
        row.insert("body.radius".to_string(), f(w.radius * R_EARTH));
        row.insert("body.solid_radius".to_string(), f(w.solid_radius * R_EARTH));
        row.insert("orbit.semi_major_axis".to_string(), f(ps.a_au * AU));
        row.insert("orbit.eccentricity".to_string(), f(ps.e));
        row.insert("orbit.inclination".to_string(), f(deg(ps.i_deg)));
        row.insert("orbit.ascending_node".to_string(), f(deg(ps.node_deg)));
        row.insert(
            "orbit.argument_of_periapsis".to_string(),
            f(deg(ps.varpi_deg - ps.node_deg)),
        );
        row.insert(
            "orbit.mean_anomaly_at_epoch".to_string(),
            f(deg(ps.mean_longitude_deg - ps.varpi_deg)),
        );
        row.insert("body.oceans".to_string(), Value::Bool(ps.oceans));
        // BV3: what only formation knows, handed over as facts so every
        // world, grown or catalogued, is built from its facts alone:
        // formation's own SI hand-off (`sse_formation::early::HAND_OFF_KINDS`)
        // for what makes up the world, its water and its first years; its
        // mass, radii and orbit come from the time suite's spec above.
        for h in w
            .facts
            .iter()
            .filter(|h| HANDED_OVER.contains(&h.kind.as_str()))
        {
            row.insert(h.kind.clone(), f(h.value));
        }
        // When it finished forming, after the system's birth.
        row.insert(
            "early.formed".to_string(),
            f(p.formed_myr * 1.0e6 * JULIAN_YEAR),
        );
        // TC1: what it collected that is not gas, over everything it collected.
        let solid: f64 = p.by_group.iter().sum();
        if solid + p.gas > 0.0 {
            row.insert(
                "early.heavy_share".to_string(),
                f(solid / (solid + p.gas.max(0.0))),
            );
        }
        // Settled spin and tilt from the violent phase of the disc it came
        // from (F4, Kokubo and Genda 2010); Classic runs have none.
        if let Some(x) = run
            .leftovers_of(&w.address)
            .and_then(|(l, i)| l.worlds.get(i))
            .filter(|x| x.spin_hours > 0.0)
        {
            row.insert("body.rotation_period".to_string(), f(x.spin_hours * 3600.0));
            row.insert("body.obliquity".to_string(), f(deg(x.obliquity_deg)));
        }
        // B1: the same light rule as the stars, on one mass axis. Giant
        // planets glow with the heat of their formation; rocky worlds do not.
        let own = sse_formation::body::self_light(
            &fits,
            ps.mass_me * M_EARTH_KG / M_SUN_KG,
            spec.age_myr,
            Some(w.radius * R_EARTH / R_SUN),
        );
        if own.luminosity_lsun > 0.0 {
            row.insert(
                "star.luminosity".to_string(),
                f(own.luminosity_lsun * L_SUN),
            );
            row.insert("star.effective_temperature".to_string(), f(own.teff_k));
            row.insert("body.light_source".to_string(), t(&json_name(&own.source)));
        }
        out.insert(p.address.clone(), row);
    }
    // AG2: then each world's air, which its own melting feeds as it ages.
    let settings = sse_physics::try_read::<sse_surface::SurfaceSettings>();
    let insides = match &settings {
        Ok(s) => bare_insides(run, &out, &spec, s),
        Err(_) => BTreeMap::new(),
    };
    for (w, p) in run.worlds.iter().zip(&run.protoplanets) {
        if let Some(row) = out.get_mut(&p.address) {
            air_facts(row, run, (p, w), &fits, age_s, insides.get(&p.address));
        }
    }
    out
}

/// The share of its light a world nobody has measured throws back.
fn default_albedo() -> f64 {
    sse_physics::try_read::<sse_surface::SurfaceSettings>().map_or(0.3, |s| s.albedo_default)
}

/// `kg` of a world's air by gas, from the shares of its molecules on its
/// record; all of it `other` where the record names none.
fn air_of(row: &BTreeMap<String, Value>, kg: f64) -> BTreeMap<String, f64> {
    if kg <= 0.0 {
        return BTreeMap::new();
    }
    let shares = catalogued_gases(Some(row)).unwrap_or_default();
    sse_air::by_mass(&shares, kg).unwrap_or_else(|_| BTreeMap::from([("other".to_string(), kg)]))
}

/// The heat engine's history of each grown world's insides, by address, its
/// ground as warm as its star alone keeps it: its air is what the melting is
/// asked for. None for a giant, or a world with no iron core to speak of.
fn bare_insides(
    run: &SystemRun,
    facts: &Facts,
    spec: &SystemSpec,
    s: &sse_surface::SurfaceSettings,
) -> BTreeMap<Address, sse_surface::core::CoreHistory> {
    let mut bare = facts.clone();
    let rocky =
        |w: &&sse_formation::early::WorldStart| w.envelope != sse_formation::early::Envelope::Giant;
    for w in run.worlds.iter().filter(rocky) {
        if let Some(row) = bare.get_mut(&w.address) {
            let sea = w.surface_water_oceans * sse_formation::early::EARTH_OCEAN_KG;
            row.insert("hydrosphere.water_mass".to_string(), f(sea));
            row.insert("atmosphere.surface_pressure".to_string(), f(0.0));
        }
    }
    let bodies = bodies_from_facts(
        &bare,
        &Written::by_formation(&bare),
        &Shines::new(),
        spec,
        s,
        None,
    );
    let grown = |b: &&sse_surface::Body| {
        let w = run.worlds.iter().find(|w| w.address == b.address);
        w.as_ref().is_some_and(rocky)
    };
    bodies
        .iter()
        .filter(grown)
        .filter_map(|b| Some((b.address.clone(), sse_surface::envelope(s, b).core?)))
        .collect()
}

/// AG2: a grown world's air and seas today, marched from its birth under its
/// star ([`sse_formation::early::air_now`]), in the fields a catalogued
/// world's are read from. A world whose gas hides any ground keeps only its
/// share of it and the size that gives it.
fn air_facts(
    row: &mut BTreeMap<String, Value>,
    run: &SystemRun,
    (p, w): (
        &sse_formation::early::Protoplanet,
        &sse_formation::early::WorldStart,
    ),
    fits: &sse_formation::hurley::Fits,
    age_s: f64,
    insides: Option<&sse_surface::core::CoreHistory>,
) {
    let stars = &run.history.stars;
    let host = run.host_index(&p.address);
    let albedo = default_albedo();
    let born = &run.history.inheritance;
    let inside = sse_formation::early::Inside {
        warm_metals: [born.k40_rel, born.r_process_rel],
        melt: &|age_s| insides.map_or([0.0; 2], |c| sse_surface::vents::melt_m_s(c, age_s)),
    };
    let now = stars.get(host).and_then(|s| {
        sse_formation::early::air_now(p, w, (fits, &s.life), &inside, albedo, age_s)
            .unwrap_or_else(|e| panic!("{e}"))
    });
    let water = |row: &mut BTreeMap<String, Value>, kg: f64| {
        row.insert("hydrosphere.water_mass".to_string(), f(kg));
    };
    let Some(now) = now else {
        return water(
            row,
            w.surface_water_oceans * sse_formation::early::EARTH_OCEAN_KG,
        );
    };
    let held = &now.held;
    water(row, held.sea);
    let some = held.sea > 0.01 * sse_formation::early::EARTH_OCEAN_KG;
    row.insert("body.oceans".to_string(), Value::Bool(some));
    row.insert(
        "atmosphere.h2_envelope_fraction".to_string(),
        f(now.envelope_share),
    );
    if now.envelope_share > sse_core::body::DEEP_ENVELOPE_SHARE {
        // Seen from outside it is as big as its gas.
        row.insert("body.radius".to_string(), f(now.radius_m));
        return;
    }
    row.insert(
        "body.radius".to_string(),
        f(w.solid_radius * sse_formation::early::R_EARTH_M),
    );
    row.insert(
        "atmosphere.surface_pressure".to_string(),
        f(now.pressure_pa),
    );
    let shares = sse_air::shares(held).unwrap_or_else(|e| panic!("{e}"));
    for (gas, x) in shares {
        row.insert(format!("atmosphere.composition.{gas}"), f(x));
    }
}

fn adopt_formation(
    ch: &Chronicle,
    root: &Address,
    req: FormationRequest,
    at: UniverseTime,
    from_star: bool,
) -> Result<Adoption, Response> {
    let mut req = req;
    let system: Address = match &req.system {
        Some(s) => s.parse().map_err(|e| err("bad_address", format!("{e}")))?,
        None => root
            .child("sys", 0)
            .map_err(|e| err("bad_address", format!("{e}")))?,
    };
    if !root.contains(&system) || system == *root {
        return Err(err(
            "bad_address",
            format!("{system} is not a system in universe {root}"),
        ));
    }
    req.system = Some(system.to_string());
    if from_star {
        refuse_existing_but_the_star(ch, &system)?;
    } else {
        refuse_existing(ch, std::slice::from_ref(&system))?;
    }
    let (_, run, pinned) = systems::form(req.clone().into())?;
    let set = run_facts(&run);
    let count = set.values().map(|r| r.len() as u32).sum();
    let data = json_value(&serde_json::json!({
        "source": "formation",
        "request": serde_json::to_value(&req).expect("plain data"),
        "pipeline": run.pipeline,
        "block": serde_json::to_value(run.block).expect("plain data"),
        "manifest": run.history.manifest_hash.to_string(),
        "worlds": run.worlds.len(),
        "stars": run.history.stars.len(),
        "notes": run.notes,
        "pinned": pinned,
    }))?;
    let e = event(
        ch,
        ADOPT_FORMATION,
        vec![system.clone()],
        at,
        set,
        Some(data),
        vec![],
        Evidence::Resolved,
        Publisher::new(
            "sse.formation",
            "adopt",
            sse_formation::pipeline::PIPELINE_VERSION,
        ),
    )?;
    Ok(Adoption {
        events: vec![e],
        systems: vec![system.to_string()],
        facts: count,
        run: Some((system.to_string(), run)),
        record: None,
    })
}

// ------------------------------------------------------------- write-back

/// The aged state of a committed look-ahead as facts, at the snapshot at or
/// before `move_now_myr` (else the last snapshot), written by the one
/// snapshot writer (`sse_time::branch::snapshot_facts`): engulfed worlds get
/// only `body.engulfed`, worlds set loose only `body.unbound`, and their
/// moons go with them.
pub(crate) fn aged_event(
    ch: &Chronicle,
    look: &sse_time::branch::LookAhead,
    move_now_myr: Option<f64>,
    commit: ContentHash,
) -> Result<Option<(Event, f64)>, Response> {
    let sp = &look.request.system;
    let snaps = &look.run.snapshots;
    let snap = match move_now_myr {
        Some(age) => snaps.iter().rfind(|s| s.age_myr <= age),
        None => snaps.last(),
    };
    let Some(snap) = snap else {
        return Ok(None);
    };
    // BV4: the one writer a look-ahead's own snapshots use too.
    let (set, subject) =
        sse_time::branch::snapshot_facts(sp, snap).map_err(|e| err("bad_address", e))?;
    let at = sse_time::branch::universe_time(sp, snap.age_myr);
    let data = json_value(&serde_json::json!({"age_myr": snap.age_myr}))?;
    let e = event(
        ch,
        TIME_AGED,
        subject,
        at,
        set,
        Some(data),
        vec![commit],
        Evidence::Derived,
        Publisher::new("sse.time", "write-back", "1"),
    )?;
    Ok(Some((e, snap.age_myr)))
}

// --------------------------------------------------------- resolved system

/// How a system came into the universe: the formation request of its
/// `adopt.formation` event, if it has one.
pub(crate) fn formation_request(ch: &Chronicle, system: &Address) -> Option<FormationRequest> {
    ch.events()
        .iter()
        .rev()
        .find(|e| e.body.kind == ADOPT_FORMATION && e.body.subject.first() == Some(system))
        .and_then(|e| e.body.payload.data.as_ref())
        .and_then(|d| serde_json::to_value(d).ok())
        .and_then(|j| serde_json::from_value(j["request"].clone()).ok())
}

fn adopted_v3(ch: &Chronicle, system: &Address) -> bool {
    ch.events()
        .iter()
        .any(|e| e.body.kind == ADOPT_V3 && e.body.subject.contains(system))
}

/// The real-sky anchor on a star's row (RW17): its J2000.0 as a universe
/// second, whole.
pub(crate) fn anchor_s(row: &BTreeMap<String, Value>) -> Option<i64> {
    crate::motion::anchor_from(row.get(crate::motion::ANCHOR_FIELD)?)
}

/// The written fact of a system's birth: whole seconds from the origin
/// (time design section 4).
pub const BIRTH_FIELD: &str = "system.birth";

/// The universe second a system was born (time design section 4,
/// `system.birth`). A screen reads a star's age at a date as the date
/// minus this.
pub(crate) fn birth_s(spec: &SystemSpec) -> Option<i64> {
    Some(spec.birth_s)
}

/// A system's own present: the universe second its facts describe (its
/// birth plus its age then).
pub(crate) fn present_of(spec: &SystemSpec) -> i64 {
    sse_time::branch::universe_time(spec, spec.age_myr).s
}

/// A `SystemSpec` from facts: the star is the body with a temperature and a
/// mass and no host; planets are the bodies whose `orbit.host` is that star.
/// Its present (the date its facts describe) is the real-sky anchor its
/// star carries (the anchor fact: a measured system's `system.age` is its age
/// at that date), else the universe's present (`present_s`); birth is that
/// minus `system.age` in whole years unless `system.birth` is written.
pub(crate) fn spec_from_facts(facts: &Facts, system: &Address) -> Option<SystemSpec> {
    let row = facts.get(system)?;
    let age_s = row.get("system.age").and_then(as_f64)?;
    let age_myr = age_s / JULIAN_YEAR / 1.0e6;
    // BV4: the one body view's rules: the primary is the star (`is_star`)
    // with a mass that goes round no other body under the system; its planets
    // are the bodies whose host (`host_of`) it is.
    let view = sse_core::body::Bodies::of(facts, system);
    let star_view = view.iter().find(|v| {
        v.star
            && v.mass_kg().is_some()
            && view.host(&v.address).is_none_or(|h| h.address == *system)
    })?;
    let star_row = star_view.row;
    let present = anchor_s(star_row).unwrap_or_else(crate::clock::present_s);
    let birth_s = match row.get(BIRTH_FIELD) {
        Some(Value::Int(i)) => i64::try_from(*i).ok(),
        _ => None,
    }
    .unwrap_or_else(|| sse_core::time::Instant::at_age_myr(present, -age_myr).s);
    let engines = crate::star_engines::engines_in(facts, system, &star_view.address);
    let star_kg = if engines.is_empty() {
        star_view.mass_kg()?
    } else {
        crate::star_engines::own_mass_kg(star_row)?
    };
    let star_mass = star_kg / M_SUN_KG;
    let z = row
        .get("star.metallicity_z")
        .and_then(as_f64)
        .unwrap_or(DEFAULT_Z);
    let host = star_view.address.to_string();
    let mut planets: Vec<PlanetSpec> = view
        .iter()
        .filter(|v| v.host.as_ref() == Some(&star_view.address) && !v.star && v.here())
        .filter_map(|v| {
            let o = v.orbit?;
            let mass = v.mass_kg()?;
            let r = v.row;
            let deg = |x: f64| x * (180.0 / m::PI);
            let node = deg(o.node_rad);
            let varpi = node + deg(o.peri_rad);
            Some(PlanetSpec {
                name: crate::names::typed_common(r).unwrap_or_else(|| v.address.to_string()),
                address: v.address.to_string(),
                mass_me: mass / M_EARTH_KG,
                a_au: o.a_m / AU,
                e: o.e.clamp(0.0, 0.9),
                i_deg: deg(o.i_rad),
                node_deg: node,
                varpi_deg: varpi,
                mean_longitude_deg: varpi
                    + deg(v.num("orbit.mean_anomaly_at_epoch").unwrap_or(0.0)),
                // Formation adoption writes whether there are oceans; imports
                // and the catalogue (base-sol's Earth) write how much surface
                // water in Earth oceans. Either one means seas the star can boil.
                oceans: r.get("body.oceans") == Some(&Value::Bool(true))
                    || v.num("hydrosphere.water_mass").is_some_and(|x| x > 0.0),
                moons: moons_in(&view, &v.address),
            })
        })
        .collect();
    planets.order_by(|a, b| a.a_au.total_cmp(&b.a_au));
    Some(SystemSpec {
        name: system.to_string(),
        system: system.to_string(),
        star_address: host,
        star_mass,
        z,
        age_myr,
        birth_s,
        planets,
        debris: None,
        sources: "facts of the open universe".into(),
        worlds: vec![],
        seed: None,
        engines,
    })
}

/// BV4: the bodies whose year is `planet`'s (its moons and theirs, at any
/// depth), by address, in address order: they step with it in a look-ahead.
pub(crate) fn moons_in(view: &sse_core::body::Bodies, planet: &Address) -> Vec<String> {
    view.iter()
        .filter(|v| v.address != *planet && v.here())
        .filter(|v| {
            view.year_of(&v.address)
                .is_some_and(|y| y.address == *planet)
        })
        .map(|v| v.address.to_string())
        .collect()
}

/// BV4: a spec's planets carry their moons from the open universe's facts,
/// whoever wrote the spec (a screen's spec names planets only).
pub(crate) fn with_moons(spec: &mut SystemSpec, facts: &Facts) {
    let Ok(system) = spec.system.parse::<Address>() else {
        return;
    };
    let view = sse_core::body::Bodies::of(facts, &system);
    for p in &mut spec.planets {
        if p.moons.is_empty() {
            if let Ok(a) = p.address.parse::<Address>() {
                p.moons = moons_in(&view, &a);
            }
        }
    }
    if spec.worlds.is_empty() {
        spec.worlds = worlds_in(&view, spec);
    }
    crate::star_engines::with_engines(spec, facts);
}

/// GD2: every world of the spec, moons too, with a sea or air on its record
/// and ground under it: what a look-ahead keeps accounts for. One the record
/// gives no size for is left out: nothing says how hard it holds its air.
fn worlds_in(view: &sse_core::body::Bodies, spec: &SystemSpec) -> Vec<WorldSpec> {
    let ocean = sse_physics::constant_or_base("M_ocean_earth").unwrap_or(0.0);
    let albedo = default_albedo();
    let mut out = vec![];
    for p in &spec.planets {
        for address in std::iter::once(&p.address).chain(&p.moons) {
            let Some(v) = address.parse().ok().and_then(|a: Address| view.get(&a)) else {
                continue;
            };
            let (Some(mass_kg), Some(radius_m)) = (v.mass_kg(), v.radius_m()) else {
                continue;
            };
            if v.deep_envelope() {
                continue;
            }
            let water_kg = match v.num("hydrosphere.water_mass") {
                Some(x) => x.max(0.0),
                None if v.row.get("body.oceans") == Some(&Value::Bool(true)) => ocean,
                None => 0.0,
            };
            let area = 4.0 * m::PI * radius_m * radius_m;
            let gravity = sse_core::quantity::consts::G * mass_kg / (radius_m * radius_m);
            let pa = v.num("atmosphere.surface_pressure").unwrap_or(0.0).max(0.0);
            let air = air_of(v.row, pa * area / gravity);
            if water_kg > 0.0 || !air.is_empty() {
                out.push(WorldSpec {
                    address: address.clone(),
                    name: crate::names::typed_common(v.row).unwrap_or_else(|| address.clone()),
                    orbiter: p.address.clone(),
                    gravity_m_s2: gravity,
                    radius_m,
                    water_kg,
                    albedo: v
                        .num("body.albedo")
                        .filter(|x| (0.0..1.0).contains(x))
                        .unwrap_or(albedo),
                    air,
                });
            }
        }
    }
    out
}

/// ND1: a spec's belt from the facts, whoever wrote the spec: the heaviest
/// belt on record round its star, where the spec has none, and when it was
/// stirred up, where its record says ([`BELT_DISTURBED`]).
pub(crate) fn with_belt(spec: &mut SystemSpec, facts: &Facts) {
    if spec.debris.is_none() {
        let belts = facts.iter().filter_map(|(a, r)| {
            let num = |k: &str| r.get(k).and_then(as_f64).filter(|x| *x > 0.0);
            let host = r.get("orbit.host").and_then(as_text);
            let round_it = host.is_none_or(|h| h == spec.star_address || h == spec.system);
            if r.get("body.kind").and_then(as_text) != Some("belt") || !round_it {
                return None;
            }
            Some(DebrisSpec {
                name: crate::names::typed_common(r).unwrap_or_else(|| "belt".into()),
                address: a.to_string(),
                a_in_au: num("body.radius_inner")? / AU,
                a_out_au: num("body.radius_outer")? / AU,
                mass_me: num("body.mass")? / M_EARTH_KG,
                disturbed_s: None,
            })
        });
        spec.debris = belts.max_by(|a, b| a.mass_me.total_cmp(&b.mass_me));
    }
    if let Some(d) = &mut spec.debris {
        let row = d
            .address
            .parse::<Address>()
            .ok()
            .and_then(|a| facts.get(&a));
        let said = row.and_then(|r| r.get(BELT_DISTURBED)).and_then(as_f64);
        d.disturbed_s = said.map(|s| s as i64).or(d.disturbed_s);
    }
}

/// The written fact of when a belt was stirred up: a universe second.
pub(crate) const BELT_DISTURBED: &str = "belt.disturbed";

/// Surface bodies from facts (imported or authored systems): planets and
/// moons with a mass and a radius, temperatures in equilibrium with the star
/// (albedo and greenhouse from the surface pack), deep envelopes for worlds
/// above 10 Earth masses with a density under 2500 kg/m^3.
const MAKEUP: [&str; 5] = [
    "makeup.metal",
    "makeup.rock",
    "makeup.carbon",
    "makeup.ice",
    "makeup.gas",
];

/// A typed makeup's core share (metal against metal, rock and carbon) and
/// water share (ice of the whole); `None` when no makeup is typed.
fn makeup_shares(r: &BTreeMap<String, Value>) -> Option<(f64, f64)> {
    let share = |k: &str| r.get(k).and_then(as_f64).filter(|x| *x >= 0.0);
    if MAKEUP.iter().all(|k| share(k).is_none()) {
        return None;
    }
    let v = |k: &str| share(k).unwrap_or(0.0);
    let solid = v("makeup.metal") + v("makeup.rock") + v("makeup.carbon");
    let total = solid + v("makeup.ice") + v("makeup.gas");
    let cmf = if solid > 0.0 {
        v("makeup.metal") / solid
    } else {
        0.32
    };
    let wf = if total > 0.0 {
        v("makeup.ice") / total
    } else {
        0.0
    };
    Some((cmf.min(1.0), wf.min(1.0)))
}

/// K3 (editing design 15): the radius a solid world's mass and makeup give
/// when none is set: the Zeng, Sasselov and Jacobsen rocky block
/// (`sse.interior.rocky_radius`) with the core share read from the makeup's
/// metal against its rock (Earth's 0.32 when no makeup is set) and its water
/// or ice share (the block's water mantle, Zeng et al. 2019), the one
/// writing formation's stage 8 also asks (BE6e). Outside the block's 1 to 8 Earth masses it is an extrapolation,
/// as in formation. A world mostly of gas gets none: no giant radius block
/// is in the base pack yet.
pub(crate) fn radius_from_makeup(mass: f64, r: &BTreeMap<String, Value>) -> Option<f64> {
    let share = |k: &str| {
        r.get(k)
            .and_then(as_f64)
            .filter(|x| *x >= 0.0)
            .unwrap_or(0.0)
    };
    let total: f64 = MAKEUP.iter().map(|k| share(k)).sum();
    if total > 0.0 && share("makeup.gas") / total > 0.5 {
        return None;
    }
    let (cmf, wf) = makeup_shares(r).unwrap_or((0.32, 0.0));
    let out = sse_physics::run(
        "sse.interior.rocky_radius",
        &[mass, cmf.min(1.0), wf.min(1.0)],
    )
    .ok()?;
    Some(out[0]).filter(|x| x.is_finite() && *x > 0.0)
}

/// SH1: what passes between the world at `a` and its star, from the facts:
/// its planet (when `host` is a planet, not the star), its own moons, and
/// its rings with their optical depth. Angles on record are radians; a
/// moon's inclination is to the plane its orbit keeps to
/// (`crate::orbits::planes`), between its planet's equator and its planet's
/// orbit.
fn shade_of(
    a: &Address,
    host: &Address,
    around_star: bool,
    facts: &Facts,
) -> sse_climate::shade::Shade {
    use sse_climate::shade::{Body, Ring, Shade};
    let num = |r: &BTreeMap<String, Value>, k: &str| r.get(k).and_then(as_f64);
    let deg = |r: &BTreeMap<String, Value>, k: &str| num(r, k).map(|x| x * 180.0 / m::PI);
    let name = |x: &Address, r: &BTreeMap<String, Value>| {
        crate::names::typed_common(r).unwrap_or_else(|| x.to_string())
    };
    let is_ring =
        |r: &BTreeMap<String, Value>| r.get("body.kind").and_then(as_text) == Some("ring");
    let mut out = Shade::default();
    let me = &facts[a];
    // The tilt of the plane an orbit of size `d` round `planet` keeps to,
    // against the planet's own orbit, degrees.
    let plane_tilt = |planet: &Address, thing: &Address, d: f64| -> f64 {
        let tilt = num(&facts[planet], "body.obliquity").unwrap_or(0.0);
        if tilt == 0.0 {
            return 0.0;
        }
        let inner: f64 = facts
            .iter()
            .filter(|(x, r)| {
                *x != thing && sse_core::body::host_of(x, Some(r)).as_ref() == Some(planet)
            })
            .filter_map(|(_, r)| {
                let b = num(r, "orbit.semi_major_axis").filter(|b| *b < d)?;
                Some(num(r, "body.mass")? * b * b)
            })
            .sum();
        let lean = crate::orbits::planes::lean(facts, planet, thing, d, tilt, inner);
        (tilt - lean) * 180.0 / m::PI
    };
    // Its planet, whose shadow it passes through.
    if !around_star {
        if let (Some(hr), Some(d)) = (facts.get(host), num(me, "orbit.semi_major_axis")) {
            if let Some(rp) = num(hr, "body.radius").filter(|x| *x > 0.0) {
                out.bodies.push(Body {
                    label: format!("{}'s shadow", name(host, hr)),
                    radius_m: rp,
                    orbit_m: d,
                    equator_tilt_deg: Some(plane_tilt(host, a, d)),
                    inclination_deg: deg(me, "orbit.inclination").unwrap_or(0.0),
                });
            }
        }
    }
    // Its own moons and rings.
    for (x, r) in facts
        .iter()
        .filter(|(x, r)| *x != a && sse_core::body::host_of(x, Some(r)).as_ref() == Some(a))
    {
        if is_ring(r) {
            if let (Some(i), Some(o), Some(tau)) = (
                num(r, "body.radius_inner"),
                num(r, "body.radius_outer"),
                num(r, "ring.optical_depth"),
            ) {
                if o > i && tau > 0.0 {
                    out.rings.push(Ring {
                        label: name(x, r),
                        inner_m: i,
                        outer_m: o,
                        tau,
                    });
                }
            }
            continue;
        }
        if sse_core::body::is_star(r) || !sse_core::body::BodyView::read(x, r).here() {
            continue;
        }
        if let (Some(rm), Some(d)) = (
            num(r, "body.radius").filter(|x| *x > 0.0),
            num(r, "orbit.semi_major_axis").filter(|x| *x > 0.0),
        ) {
            out.bodies.push(Body {
                label: name(x, r),
                radius_m: rm,
                orbit_m: d,
                equator_tilt_deg: Some(plane_tilt(a, x, d)),
                inclination_deg: deg(r, "orbit.inclination").unwrap_or(0.0),
            });
        }
    }
    out
}

/// A formation run's worlds before anything is adopted, through the one
/// builder: the facts adoption would write, read as any system's facts are.
pub(crate) fn run_bodies(
    run: &SystemRun,
    s: &sse_surface::SurfaceSettings,
) -> Vec<sse_surface::Body> {
    let facts = run_facts(run);
    let spec = sse_time::generated::spec_from_run(run);
    let mut bodies = bodies_from_facts(
        &facts,
        &Written::by_formation(&facts),
        &Shines::new(),
        &spec,
        s,
        None,
    );
    // In the run's own order, as formation grew them.
    let order = |b: &sse_surface::Body| run.worlds.iter().position(|w| w.address == b.address);
    bodies.order_by_key(order);
    bodies
}

/// Who wrote a system's facts, where a world's surface record asks.
pub(crate) struct Written<'a> {
    /// The facts as their catalogued events left them: a measured temperature
    /// answers to new sunlight against it.
    pub catalogued: &'a Facts,
    /// As formation's adoption left them: a spin formation settled says so.
    pub grown: &'a Facts,
    /// The worlds whose day somebody set ([`days_set`]).
    pub set_days: BTreeSet<Address>,
}

impl<'a> Written<'a> {
    /// All of it formation's own.
    fn by_formation(facts: &'a Facts) -> Self {
        static NONE: Facts = Facts::new();
        Written {
            catalogued: &NONE,
            grown: facts,
            set_days: BTreeSet::new(),
        }
    }
}

/// BV3, the one builder: every world's surface record, grown or catalogued,
/// from the system's facts and who wrote them; `shines` which stars' light is
/// stated. A world formation handed over carries when it formed
/// (`early.formed`), and its climate follows its star's life line from that
/// day; a world with none, or with a typed temperature, holds the temperature
/// it has.
pub(crate) fn bodies_from_facts(
    facts: &Facts,
    written: &Written<'_>,
    shines: &Shines,
    spec: &SystemSpec,
    s: &sse_surface::SurfaceSettings,
    now_s: Option<i64>,
) -> Vec<sse_surface::Body> {
    let Written {
        catalogued,
        grown,
        set_days,
    } = written;
    let star: Address = match spec.star_address.parse() {
        Ok(a) => a,
        Err(_) => return vec![],
    };
    let srow = &facts[&star];
    // How bright the star is ([`starshine::of`]); the Sun's size and heat
    // stand in for what nothing says.
    let light_or_sun = |row: &BTreeMap<String, Value>| {
        starshine::of(row).unwrap_or_else(|| {
            let or = |k: &str, x: f64| row.get(k).and_then(as_f64).unwrap_or(x);
            starshine::luminosity_w(
                or("body.radius", R_SUN),
                or("star.effective_temperature", sse_core::sheet::T_SUN),
            )
            .unwrap_or(0.0)
        })
    };
    let l_star_w = light_or_sun(srow);
    // Today's temperatures are anchored to the host star's life line, so a
    // world's history follows the star's light (the faint young Sun).
    let fits = sse_formation::hurley::Fits::new(spec.z);
    // The star a measured temperature was measured under, of `mass_msun`.
    let anchor_of = |mass_msun: f64, luminosity_lsun: Option<f64>| {
        sse_formation::lifeline::LifeLine::new(&fits, mass_msun)
            .ok()
            .map(|life| sse_surface::Anchor {
                life: Box::new(life),
                z: spec.z,
                formed_myr: 0.0,
                measured_myr: spec.age_myr,
                luminosity_lsun,
                was_nearer: None,
            })
    };
    // CS1: how bright the star is; where nothing says, the life line's own.
    let anchor = anchor_of(spec.star_mass, starshine::of(srow).map(|l| l / L_SUN));
    let mut out = vec![];
    // HF6.1: each moon's index in `out` and its host, for the tide budgets.
    let mut moons: Vec<(usize, Address)> = vec![];
    let system: Address = spec.system.parse().expect("spec system address");
    // What the system inherited from its birth cloud (formation writes it;
    // the Sun's when nothing says).
    let sys_num = |k: &str, or: f64| {
        facts
            .get(&system)
            .and_then(|r| r.get(k))
            .and_then(as_f64)
            .filter(|x| x.is_finite() && *x > 0.0)
            .unwrap_or(or)
    };
    let (c_o, k40_rel, r_process_rel) = (
        sys_num("star.c_o", 0.55),
        sys_num("system.k40_relative", 1.0),
        sys_num("system.r_process_relative", 1.0),
    );
    let myr = |x: f64| x / (1.0e6 * JULIAN_YEAR);
    // The one body view: one host rule, one star rule, walks at any depth.
    let views = sse_core::body::Bodies::of(facts, &system);
    for v in views.iter() {
        let (a, r) = (&v.address, v.row);
        if *a == star || v.star || !v.here() {
            continue;
        }
        // A body goes round a star or another body, never the system itself.
        let (Some(mass), Some(host)) =
            (v.num("body.mass"), v.host.clone().filter(|h| *h != system))
        else {
            continue;
        };
        // The ground's radius: under any deep air where that is known, else
        // the body's. K3: a hand-made world with no radius takes the one its
        // mass and makeup give (`radius_from_makeup`), so it still has ground.
        let Some(radius) = r
            .get("body.solid_radius")
            .and_then(as_f64)
            .filter(|x| x.is_finite() && *x > 0.0)
            .or_else(|| r.get("body.radius").and_then(as_f64))
            .or_else(|| radius_from_makeup(mass, r))
        else {
            continue;
        };
        // BX6: a world round a companion star is lit by that star, and a moon
        // by its planet's star (the primary's facts are the fallback).
        let is_star = |x: &Address| *x == star || views.get(x).is_some_and(|h| h.star);
        let around_star = is_star(&host);
        // At any depth: a moon of a moon is lit by the star its planet goes round.
        let sun = if around_star {
            host.clone()
        } else {
            views
                .star_of(a)
                .map(|x| x.address.clone())
                .unwrap_or_else(|| star.clone())
        };
        let (l_star_w, anchor) = if sun == star {
            (l_star_w, anchor.clone())
        } else {
            let sr = &facts[&sun];
            let mass = sr.get("body.mass").and_then(as_f64).unwrap_or(0.0) / M_SUN_KG;
            let light = starshine::of(sr);
            (
                light.unwrap_or(l_star_w),
                anchor_of(mass, light.map(|l| l / L_SUN)),
            )
        };
        let wide = |x: &Address| facts.get(x)?.get("body.radius").and_then(as_f64);
        let r_sun = wide(&sun).or_else(|| wide(&star)).unwrap_or(R_SUN);
        // The same star's light when its worlds were catalogued.
        let l_then_w = catalogued
            .get(&sun)
            .and_then(starshine::of)
            .unwrap_or(l_star_w);
        // Distance from the star: own orbit, or the host planet's for a moon.
        let a_own = r
            .get("orbit.semi_major_axis")
            .and_then(as_f64)
            .unwrap_or(AU);
        let (a_star, e, host_msun, e_star) = if around_star {
            (
                a_own,
                r.get("orbit.eccentricity").and_then(as_f64).unwrap_or(0.0),
                if host == star {
                    spec.star_mass
                } else {
                    facts[&host]
                        .get("body.mass")
                        .and_then(as_f64)
                        .unwrap_or(0.0)
                        / M_SUN_KG
                },
                None,
            )
        } else {
            let hr = match facts.get(&host) {
                Some(x) => x,
                None => continue,
            };
            // The body whose orbit round the star makes the year: the planet
            // for a moon, at any depth (the host itself when no star is found).
            let yr = views.year_of(a).map_or(hr, |y| y.row);
            (
                yr.get("orbit.semi_major_axis")
                    .and_then(as_f64)
                    .unwrap_or(AU),
                r.get("orbit.eccentricity").and_then(as_f64).unwrap_or(0.0),
                hr.get("body.mass").and_then(as_f64).unwrap_or(0.0) / M_SUN_KG,
                // CS1: the planet's own orbit carries the moon round the star.
                Some(yr.get("orbit.eccentricity").and_then(as_f64).unwrap_or(0.0)),
            )
        };
        let mass_earth = mass / M_EARTH_KG;
        // Imports carry surface water in Earth oceans; formation adoption
        // carries only whether there are oceans (one Earth ocean then).
        // The fact holds kg; the spec counts Earth oceans.
        let oceans = match r.get("hydrosphere.water_mass").and_then(as_f64) {
            Some(x) => {
                x.max(0.0)
                    / sse_physics::constant_or_base("M_ocean_earth")
                        .expect("sheet row M_ocean_earth")
            }
            None if r.get("body.oceans") == Some(&Value::Bool(true)) => 1.0,
            None => 0.0,
        };
        // A catalogued world brings what was measured: its own Bond albedo,
        // its mean surface temperature and its air. Only what is missing is
        // estimated (equilibrium with the star, warmed by its own air).
        let measured_albedo = r
            .get("body.albedo")
            .and_then(as_f64)
            .filter(|x| (0.0..1.0).contains(x));
        let albedo = measured_albedo.unwrap_or(s.albedo_default);
        let pressure_pa = r
            .get("atmosphere.surface_pressure")
            .and_then(as_f64)
            .unwrap_or(0.0)
            .max(0.0);
        let t_eq = bare_temperature_k(l_star_w, a_star, albedo);
        // A measured mean temperature belongs to the world it was measured
        // on. Typed by the GM, it stands as typed. Catalogued, it holds the
        // air's warming as a ratio to equilibrium (the grey factor
        // (1 + 3/4 tau)^(1/4)), so a world moved or re-whitened since keeps
        // its air but answers to its new sunlight.
        let measured = r
            .get("planet.surface_temperature")
            .and_then(as_f64)
            .filter(|t| *t > 0.0);
        let t_surface_k = match measured {
            // BE6b: the grey greenhouse of the world's own air.
            None => sse_physics::warmth::under_air_k(t_eq, pressure_pa),
            Some(t) => {
                let cat = catalogued.get(a);
                let same = cat
                    .and_then(|c| c.get("planet.surface_temperature"))
                    .and_then(as_f64)
                    == Some(t);
                match (
                    same,
                    cat.and_then(|c| equilibrium_of(c, catalogued, s, l_then_w)),
                ) {
                    // The ratio first, so a world nothing moved holds its
                    // figure to the bit.
                    (true, Some(t_eq_then)) if t_eq_then > 0.0 => t * (t_eq / t_eq_then),
                    _ => t,
                }
            }
        };
        let measured_core = r
            .get("interior.core_mass_fraction")
            .and_then(as_f64)
            .filter(|x| (0.0..=1.0).contains(x));
        // When formation finished it, Myr after the system's birth.
        let formed = r
            .get("early.formed")
            .and_then(as_f64)
            .filter(|x| x.is_finite() && *x >= 0.0)
            .map(myr);
        // Its bulk water: a typed makeup's, else formation's.
        let water = makeup_shares(r).map(|m| m.1).or_else(|| {
            r.get("interior.water_mass_fraction")
                .and_then(as_f64)
                .filter(|x| (0.0..=1.0).contains(x))
        });
        let climate = match (formed, measured) {
            // A grown world under its ageing star from the day it formed, lit
            // by every other star of the system too (BX6, B1b).
            (Some(formed), None) => {
                let initial = |x: &BTreeMap<String, Value>| {
                    x.get("star.initial_mass")
                        .or_else(|| x.get("body.mass"))
                        .and_then(as_f64)
                        .unwrap_or(0.0)
                        / M_SUN_KG
                };
                let line = |x: &BTreeMap<String, Value>| {
                    sse_formation::lifeline::LifeLine::new(&fits, initial(x)).ok()
                };
                // A star whose light is stated shines so much more or less
                // than its line, at every date.
                let brightness = |of: &Address, life: &sse_formation::lifeline::LifeLine| {
                    let age_s = present_of(spec).saturating_sub(spec.birth_s) as f64;
                    let own = life.state_at(&fits, age_s / crate::clock::MYR_S).luminosity;
                    match facts.get(of).and_then(starshine::of) {
                        Some(l) if own > 0.0 && shines.get(of).is_some_and(|x| x.stated) => {
                            l / L_SUN / own
                        }
                        _ => 1.0,
                    }
                };
                // A star's distance out from the centre of what it circles, AU
                // (0 for the primary).
                let out_au = |x: &BTreeMap<String, Value>| {
                    x.get("orbit.semi_major_axis")
                        .and_then(as_f64)
                        .map_or(0.0, |a| a / AU)
                };
                let sr = &facts[&sun];
                match line(sr) {
                    Some(life) => sse_surface::Climate::Star {
                        brightness: brightness(&sun, &life),
                        life: Box::new(life),
                        z: spec.z,
                        a_au: a_star / AU,
                        albedo,
                        formed_myr: formed,
                        others: views
                            .iter()
                            .filter(|o| o.star && o.address != sun)
                            .filter_map(|o| {
                                // Pairs nest, so two stars are as far apart as
                                // the wider of their own orbits.
                                let a_c = out_au(o.row).max(out_au(sr));
                                let a = a_star / AU;
                                let life = line(o.row)?;
                                Some(sse_surface::OtherLight {
                                    star: o.address.to_string(),
                                    brightness: brightness(&o.address, &life),
                                    life: Box::new(life),
                                    d_au: m::sqrt(a_c * a_c + a * a),
                                })
                            })
                            .collect(),
                    },
                    None => sse_surface::Climate::Fixed {
                        t_surface_k,
                        then: anchor.clone(),
                    },
                }
            }
            _ => sse_surface::Climate::Fixed {
                t_surface_k,
                then: anchor.clone(),
            },
        };
        // Its own age, thousands of millions of years, and the day it was born, s.
        let old = ((spec.age_myr - formed.unwrap_or(0.0)) / 1000.0).max(0.0);
        let born = formed.unwrap_or(0.0) * 1.0e6 * JULIAN_YEAR;
        let mut body = sse_surface::Body {
            address: a.clone(),
            label: crate::names::typed_common(r).unwrap_or_else(|| a.to_string()),
            mass_earth,
            radius_earth: radius / R_EARTH,
            // A measured core share (catalogued or typed) wins; else K3's typed
            // makeup sets it, as the metal's share of the whole; else its
            // own mass and size, where the rocky-world law holds; else Earth's
            // share of the rock (an icy moon's ice is taken off below).
            core_mass_fraction: measured_core
                .or_else(|| core_of_makeup(r))
                .or_else(|| core_from_density(mass_earth * M_EARTH_KG, radius, water))
                .unwrap_or(0.32),
            water_fraction: water.unwrap_or(0.0),
            water_from_density: water.is_none(),
            // A moon's sunlight is its planet's distance from the star (HV2c).
            star_au: (!around_star).then_some(a_star / AU),
            star_e: e_star,
            // IC2: filled once every world of the system is read (`worlds_at`).
            perihelion_ls_deg: None,
            shade: shade_of(a, &host, around_star, facts),
            built: crate::forms::lights_on(
                a,
                &host,
                facts,
                radius,
                (r_sun, a_star),
                others_of(&climate),
                now_s,
            ),
            bond_albedo: measured_albedo,
            // TC1: a typed makeup's share that is not gas; the star's metals from its record.
            heavy_share: {
                let share = |k: &str| {
                    r.get(k)
                        .and_then(as_f64)
                        .filter(|x| *x >= 0.0)
                        .unwrap_or(0.0)
                };
                let total: f64 = MAKEUP.iter().map(|k| share(k)).sum();
                (total > 0.0)
                    .then(|| 1.0 - share("makeup.gas") / total)
                    .or_else(|| {
                        r.get("early.heavy_share")
                            .and_then(as_f64)
                            .filter(|x| (0.0..=1.0).contains(x))
                    })
            },
            star_z: Some(spec.z),
            // GH1: a giant's measured own heat; else its cooling's.
            own_heat_w_m2: r
                .get("interior.heat_flow")
                .and_then(as_f64)
                .filter(|q| q.is_finite() && *q >= 0.0),
            oceans,
            // The sea's liquid and what is dissolved in it, as stated
            // (`sea.liquid`, `sea.dissolved.<solute>`); none: water.
            sea_liquid: match r.get("sea.liquid") {
                Some(Value::Text(t)) if !t.is_empty() => Some(t.clone()),
                _ => None,
            },
            sea_dissolved: r
                .iter()
                .filter_map(|(k, v)| {
                    let solute = k.strip_prefix("sea.dissolved.")?;
                    Some((
                        solute.to_string(),
                        as_f64(v).filter(|x| *x > 0.0 && *x < 1.0)?,
                    ))
                })
                .collect(),
            air: catalogued_gases(Some(r)).unwrap_or_default(),
            // BV6: the one rule on the body view, read off the row (its
            // envelope share, else its bulk density), never the solid radius.
            deep_envelope: sse_core::body::deep_envelope(r),
            pressure_bar: pressure_pa / 1e5,
            c_o,
            k40_rel,
            r_process_rel,
            // Its own age, from the day it formed where that is known.
            age_gyr: old,
            // When its magma ocean froze, Myr after it formed.
            magma_end_myr: r
                .get("early.magma_ocean_end")
                .and_then(as_f64)
                .filter(|x| x.is_finite())
                .map_or(0.0, |x| (myr(x) - formed.unwrap_or(0.0)).max(0.0)),
            // Formation's hand-off when the world came through it (HF7.0b);
            // else the thermal history works it out (HF7.1).
            mantle_water_kg: r
                .get("interior.mantle_water")
                .and_then(as_f64)
                .filter(|x| *x >= 0.0),
            // Formation's largest merger (HF7.2), when the world came through it.
            giant_impact_share: r
                .get("early.giant_impact_share")
                .and_then(as_f64)
                .filter(|x| *x >= 0.0),
            climate,
            // A measured heat flow sets the moon's heat (Alex, 26 Nov 2026; melt
            // design 4.4): Io's and Enceladus's are catalogued. The model's own
            // figure stays beside it in the tide budget.
            tidal_w_m2: r
                .get("interior.heat_flow")
                .and_then(as_f64)
                .filter(|x| *x >= 0.0),
            orbit: Some(sse_surface::Orbit {
                a_au: a_own / AU,
                e,
                host_msun,
                // Longitude of pericentre, node and inclination, degrees,
                // where the facts place the orbit in space.
                angles: match (
                    r.get("orbit.argument_of_periapsis").and_then(as_f64),
                    r.get("orbit.ascending_node").and_then(as_f64),
                    r.get("orbit.inclination").and_then(as_f64),
                ) {
                    (Some(w), Some(node), Some(i)) => Some([
                        (w + node) * 180.0 / m::PI,
                        node * 180.0 / m::PI,
                        i * 180.0 / m::PI,
                    ]),
                    _ => None,
                },
            }),
            locked: None,
            tidal_history: past_heat(r, born, old * 1.0e9 * JULIAN_YEAR),
            // HF6.1: filled once every world of the system is read (tide_budgets).
            tide_orbit: None,
            tidal_rounding_gyr: None,
            // HF4c.2: where a measured heat is made, when the catalogue says.
            tidal_rock_share: r
                .get("interior.heat_flow_rock_share")
                .and_then(as_f64)
                .map(|x| x.clamp(0.0, 1.0)),
            spin_hours: r
                .get("body.rotation_period")
                .and_then(as_f64)
                .map(|t| t / 3600.0),
            obliquity_deg: r
                .get("body.obliquity")
                .and_then(as_f64)
                .map(|x| x * 180.0 / m::PI),
            spin_source: r
                .keys()
                .any(|k| k.starts_with("body.rotation_period") || k.starts_with("body.obliquity"))
                .then(|| {
                    let same = |k: &str| {
                        r.get(k).is_some() && grown.get(a).and_then(|g| g.get(k)) == r.get(k)
                    };
                    if r.keys()
                        .any(|k| k.starts_with("v3.") || k.starts_with("import.v3."))
                    {
                        "authored (V3)".to_string()
                    } else if same("body.rotation_period") {
                        // As formation settled it, never since typed.
                        "formation".to_string()
                    } else {
                        "authored".to_string()
                    }
                }),
            spin_held: set_days.contains(a),
            jets_pole: r.get("surface.jets_pole").and_then(as_f64),
            // Measured light elements in the core, where the catalogue has them (HF7.2).
            core_light_fraction: r
                .get("interior.core_light_fraction")
                .and_then(as_f64)
                .filter(|x| (0.0..1.0).contains(x)),
            makeup: {
                let share = |k: &str| r.get(k).and_then(as_f64).filter(|x| *x >= 0.0);
                let keys = [
                    "makeup.metal",
                    "makeup.rock",
                    "makeup.carbon",
                    "makeup.ice",
                    "makeup.gas",
                ];
                if keys.iter().any(|k| share(k).is_some()) {
                    Some(sse_surface::Makeup {
                        metal: share(keys[0]).unwrap_or(0.0),
                        rock: share(keys[1]).unwrap_or(0.0),
                        carbon: share(keys[2]).unwrap_or(0.0),
                        ice: share(keys[3]).unwrap_or(0.0),
                        gas: share(keys[4]).unwrap_or(0.0),
                    })
                } else {
                    None
                }
            },
        };
        // Earth's core share is of rock: a moon whose ice nothing typed is read
        // off its density carries its core in the rock under the ice, so the
        // core is that share of the rock alone (an icy moon half ice has half
        // the core a rocky world of its mass would).
        if measured_core.is_none() && body.water_from_density {
            body.core_mass_fraction *= 1.0 - sse_surface::ice_ground::water_share(&body);
        }
        // GH1: an estimated temperature (no measured one) warmed by a
        // giant's own heat, as its star warms it.
        if measured.is_none() {
            let t = body.under_its_air_k(
                sse_surface::giant_field::warmed_k(&body, albedo, body.age_gyr, t_eq),
                starlight_w_m2(l_star_w, a_star),
            );
            if let sse_surface::Climate::Fixed { t_surface_k, .. } = &mut body.climate {
                *t_surface_k = t;
            }
        }
        if !around_star {
            moons.push((out.len(), host.clone()));
        }
        out.push(body);
    }
    // MP3: a moon's seasons are by its tilt to its planet's orbit. Here as it
    // stands at the present; `worlds_with` has the date's.
    if !moons.is_empty() {
        let sys = star.parent().unwrap_or_else(|| star.clone());
        let seasons = crate::orbits::seasons(facts, &sys, crate::clock::present_s());
        for (i, _) in &moons {
            let tilt = seasons.get(&out[*i].address).and_then(|x| x.tilt_deg);
            out[*i].obliquity_deg = tilt.or(out[*i].obliquity_deg);
        }
    }
    crate::tides::tide_budgets(facts, catalogued, &mut out, &moons, spec.age_myr, s);
    out
}

/// Heat a world once had and has no more (TX2a), on its own clock: a flow
/// through its surface between two dates, s, after its system's birth. No
/// start means from its own birth (`born` s), no end until now (`age` s old).
fn past_heat(r: &BTreeMap<String, Value>, born: f64, age: f64) -> Vec<sse_surface::TidalSpan> {
    let get = |k: &str| r.get(k).and_then(as_f64).filter(|x| *x >= 0.0);
    let own = |k: &str, or: f64| get(k).map_or(or, |t| (t - born).clamp(0.0, age));
    let (from, to) = (
        own("interior.past_heat_start", 0.0),
        own("interior.past_heat_end", age),
    );
    match get("interior.past_heat_flow") {
        Some(flow) if flow > 0.0 && to > from => {
            vec![sse_surface::TidalSpan::between(from, to, flow)]
        }
        _ => vec![],
    }
}

/// A typed makeup's metal as a share of the whole body (the core
/// [`sse_surface::Body::core_mass_fraction`] carries), None when no makeup
/// is typed. Earth's 0.32 of the solid part when the solid part has no
/// metal share at all.
fn core_of_makeup(r: &BTreeMap<String, Value>) -> Option<f64> {
    let share = |k: &str| r.get(k).and_then(as_f64).filter(|x| *x >= 0.0);
    let (cmf_solid, _) = makeup_shares(r)?;
    let v = |k: &str| share(k).unwrap_or(0.0);
    let solid = v("makeup.metal") + v("makeup.rock") + v("makeup.carbon");
    let total = solid + v("makeup.ice") + v("makeup.gas");
    Some(if total > 0.0 {
        (cmf_solid * solid / total).min(1.0)
    } else {
        cmf_solid
    })
}

/// A dry rocky world's core share from its own mass (kg) and radius (m): the
/// block `sse.interior.core_mass_fraction`. None outside the masses the law
/// was fitted on (1 to 8 Earths, Zeng et al. 2016), for a world known to hold
/// water, and where the answer is no core at all or more than iron and rock
/// can give (its size then comes from ice, gas or a wrong measurement).
fn core_from_density(mass_kg: f64, radius_m: f64, water: Option<f64>) -> Option<f64> {
    const FITTED_EARTHS: std::ops::RangeInclusive<f64> = 1.0..=8.0;
    const CORE_SHARES: std::ops::RangeInclusive<f64> = 0.0..=0.8;
    let earths = mass_kg / sse_physics::constant_or_base("M_earth")?;
    if !FITTED_EARTHS.contains(&earths) || water.is_some_and(|w| w > 0.0) {
        return None;
    }
    let f = sse_physics::run("sse.interior.core_mass_fraction", &[mass_kg, radius_m]).ok()?[0];
    CORE_SHARES.contains(&f).then_some(f)
}

/// Equilibrium temperature of a fact row (its own orbit, or its host's for a
/// moon; its own Bond albedo, else the pack default), for comparing a world
/// now with the world as catalogued.
fn equilibrium_of(
    r: &BTreeMap<String, Value>,
    facts: &Facts,
    s: &sse_surface::SurfaceSettings,
    l_star_w: f64,
) -> Option<f64> {
    let host: Option<Address> = r
        .get("orbit.host")
        .and_then(as_text)
        .and_then(|h| h.parse().ok());
    let own = r.get("orbit.semi_major_axis").and_then(as_f64);
    let a = match host.as_ref().and_then(|h| facts.get(h)) {
        Some(h) if !h.contains_key("star.effective_temperature") => {
            h.get("orbit.semi_major_axis").and_then(as_f64)
        }
        _ => own,
    }?;
    let albedo = r
        .get("body.albedo")
        .and_then(as_f64)
        .filter(|x| (0.0..1.0).contains(x))
        .unwrap_or(s.albedo_default);
    (a > 0.0).then(|| bare_temperature_k(l_star_w, a, albedo))
}

/// How warm a bare world `a_m` from a star of `l_star_w` is, K, with Bond
/// albedo `albedo` (BE6): the star's light spread through the light door by
/// the law in force, and the bare temperature from the block in force
/// (`sse_physics::warmth::bare_k`). No light known is no warmth.
fn bare_temperature_k(l_star_w: f64, a_m: f64, albedo: f64) -> f64 {
    let s = starlight_w_m2(l_star_w, a_m);
    if s > 0.0 {
        sse_physics::warmth::bare_k(s, albedo)
    } else {
        0.0
    }
}

/// The light a star gives at `a_m`, W/m2; none from a dark one.
fn starlight_w_m2(l_w: f64, a_m: f64) -> f64 {
    if l_w <= 0.0 {
        return 0.0;
    }
    sse_light_door::Door::open().whole_w_m2(
        &[sse_light_door::Source::new(l_w, a_m)],
        &sse_surface::starlight::law_in_force,
    )
}

/// The facts as some events left them: only the events `keep` picks (those
/// with catalogued evidence; formation's adoption), in fold order, the last
/// value of each field kept.
pub(crate) fn facts_left_by(
    ch: &Chronicle,
    system: &Address,
    keep: impl Fn(&Event) -> bool,
) -> Facts {
    let mut sel: Vec<&Event> = ch.events().iter().filter(|e| keep(e)).collect();
    sel.order_by_key(|e| e.order_key());
    let mut out: Facts = BTreeMap::new();
    for e in sel {
        for (a, fields) in &e.body.payload.set {
            if system.contains(a) {
                let row = out.entry(a.clone()).or_default();
                for (k, v) in fields {
                    row.insert(k.clone(), v.clone());
                }
            }
        }
    }
    out
}

/// A world's day, and the two marks SSE3 leaves beside one its GM set.
pub(crate) const DAY: &str = "body.rotation_period";
pub(crate) const DAY_MARKS: [&str; 2] = ["v3.tidalLockManual", "v3.tidallyLocked"];

/// The worlds whose day now is one somebody set by hand: the last event to
/// write `body.rotation_period` was authored. An SSE3 save's days are all
/// written as authored, most of them drawn by SSE3 itself, so those count only
/// where its GM set them free (`v3.tidalLockManual`, which SSE3 writes for a
/// day its GM set, without the `v3.tidallyLocked` of one set to the lock).
pub(crate) fn days_set(ch: &Chronicle, system: &Address) -> BTreeSet<Address> {
    let mut sel: Vec<&Event> = ch.events().iter().collect();
    sel.retain(|e| {
        let set = &e.body.payload.set;
        set.iter()
            .any(|(a, f)| f.contains_key(DAY) && system.contains(a))
    });
    sel.order_by_key(|e| e.order_key());
    let mut out = BTreeSet::new();
    for e in sel {
        let by_hand = matches!(
            e.body.evidence,
            Evidence::Authored | Evidence::AuthoredImpossible
        );
        let from_v3 = e.body.publisher.pack == "sse.import-v3";
        for (a, fields) in &e.body.payload.set {
            if !fields.contains_key(DAY) || !system.contains(a) {
                continue;
            }
            let says = |k: &str| fields.get(k) == Some(&Value::Bool(true));
            if by_hand && (!from_v3 || says(DAY_MARKS[0]) && !says(DAY_MARKS[1])) {
                out.insert(a.clone());
            } else {
                out.remove(a);
            }
        }
    }
    out
}

pub(crate) struct Resolved {
    pub evidence: serde_json::Value,
    pub source: String,
    pub at_s: Option<i64>,
    pub facts: serde_json::Value,
    pub spec: Option<serde_json::Value>,
    pub birth_s: Option<i64>,
    pub surfaces: Vec<serde_json::Value>,
    pub tiles: Vec<serde_json::Value>,
    pub refused: Vec<serde_json::Value>,
    pub clouds: Vec<serde_json::Value>,
    pub dust: Option<serde_json::Value>,
}

/// F5's leftovers (belts, the scattered disc, the Oort cloud, Trojans,
/// irregular moons and rings) as the formation run made them: read from the
/// run, never written as events.
fn clouds_of(run: Option<&SystemRun>) -> Vec<serde_json::Value> {
    let Some(run) = run else {
        return vec![];
    };
    // BX6: the main disc's leftovers, then each other disc's (round a
    // companion star), every cloud read against its own disc's worlds.
    let all = run
        .leftovers
        .iter()
        .chain(run.others.iter().map(|o| &o.leftovers));
    all.flat_map(|l| l.clouds.iter().map(move |c| (l, c)))
        .map(|(l, c)| {
            // F5's inclination model: Rayleigh-distributed tilts make a disc
            // (sigma in degrees); isotropic ones a shell between a_min and a_max
            // (the Oort cloud; "shell" is the night sky design's Y0 name).
            let (shape, i_sigma_deg) = match c.i {
                sse_formation::leftovers::Tilt::Isotropic => ("shell", None),
                sse_formation::leftovers::Tilt::Rayleigh { sigma_deg } => ("disc", Some(sigma_deg)),
            };
            let mut j = serde_json::json!({
                "shape": shape,
                "i_sigma_deg": i_sigma_deg,
                "address": c.address.to_string(),
                "kind": c.kind,
                "around": c.around,
                "source": c.source,
                "a_min_au": c.a_min_au,
                "a_max_au": c.a_max_au,
                "largest_km": c.largest_km,
                "over_1km": c.over_1km,
            });
            // BX6: a cloud round a companion star names that star.
            let host = run.host_index(&c.address);
            if host != 0 {
                j["host"] = run.history.stars[host].address.to_string().into();
            }
            // A ring's world by its address (VP-R3: the scene hangs the ring on it; `ring_structure` reads it).
            if c.kind == "ring" {
                if let Some(i) = l
                    .worlds
                    .iter()
                    .position(|w| Some(&w.id) == c.around.as_ref())
                {
                    if let Some(sys) = c.address.parent() {
                        if let Ok(w) = sys.child("body", i as u64) {
                            j["around_address"] = w.to_string().into();
                        }
                    }
                }
            }
            j
        })
        .collect()
}

/// A system's worlds at a date: where they came from, the spec, the facts
/// read and how far past the system's "now" the date is.
pub(crate) struct Worlds {
    pub source: &'static str,
    pub spec: Option<SystemSpec>,
    pub bodies: Vec<sse_surface::Body>,
    pub facts: Facts,
    pub at_s: i64,
    /// How far past the system's own "now" the asked date is, Gyr.
    pub shift_gyr: f64,
    /// The star's age at the date its facts were measured or resolved, Myr
    /// (the spec's age before the clock moved it): where its life line is
    /// anchored (TP11).
    pub measured_myr: Option<f64>,
    /// The star's facts the ageing model wrote, with the star's age at the
    /// date each is for, seconds ([`star_dates`]).
    pub star_dates: BTreeMap<String, f64>,
    /// What the campaign's own chains set in `facts` (CT3).
    pub sets: Sets,
    /// What the star's engines have drawn from it by the date.
    pub draw: Option<crate::star_engines::Draw>,
    /// How bright each star is, and what gave way to it.
    pub shines: Shines,
    /// Each world whose catalogued temperature answers to something changed
    /// since: the catalogue's figure, K, and what changed.
    pub scaled: BTreeMap<Address, (f64, Vec<&'static str>)>,
}

/// The worlds that no longer hold the temperature their catalogue gives
/// them, and what changed since: their star's light, their distance from it
/// (a moon's by its planet's), or how much light they send back.
fn scaled_since(
    facts: &Facts,
    catalogued: &Facts,
    bodies: &[sse_surface::Body],
) -> BTreeMap<Address, (f64, Vec<&'static str>)> {
    const LAST_DIGITS: f64 = 1e-6;
    let num = |of: &Facts, a: &Address, k: &str| of.get(a)?.get(k).and_then(as_f64);
    bodies
        .iter()
        .filter_map(|b| {
            let sse_surface::Climate::Fixed { t_surface_k, .. } = &b.climate else {
                return None;
            };
            let said = num(catalogued, &b.address, "planet.surface_temperature")?;
            if num(facts, &b.address, "planet.surface_temperature") != Some(said)
                || (t_surface_k / said - 1.0).abs() <= LAST_DIGITS
            {
                return None;
            }
            let moved = |a: &Address, k: &str| num(facts, a, k) != num(catalogued, a, k);
            // Up the orbits to its star, by where the facts say it goes.
            let mut at = b.address.clone();
            let mut far = false;
            let mut lit = false;
            for _ in 0..facts.len() {
                let Some(host) = sse_core::body::host_of(&at, facts.get(&at)) else {
                    break;
                };
                far = moved(&at, "orbit.semi_major_axis");
                at = host;
                if facts.get(&at).is_some_and(sse_core::body::is_star) {
                    lit = moved(&at, "star.luminosity");
                    break;
                }
            }
            let mut why = vec![];
            for (is, what) in [
                (lit, "star"),
                (far, "orbit"),
                (moved(&b.address, "body.albedo"), "albedo"),
            ] {
                if is {
                    why.push(what);
                }
            }
            Some((b.address.clone(), (said, why)))
        })
        .collect()
}

/// A system's worlds at a date, with what the campaign's own chains set in
/// them (CT3): the one door every reader of a system's worlds takes.
pub(crate) fn worlds_at(
    ch: &Chronicle,
    seed: &Seed,
    system: &Address,
    at_s: Option<i64>,
    run: Option<&SystemRun>,
    s: &sse_surface::SurfaceSettings,
) -> Result<Worlds, Response> {
    let sets = crate::world_chains::sets_of(ch, seed, system, at_s, run)?;
    worlds_with(ch, system, at_s, run, s, &sets)
}

/// The second a system is read at when no date is named, or none for its
/// latest event. Once the one clock has moved this system (its own age shift,
/// or campaign time elapsed), "now" is its present on its own dates, not the
/// latest event: a kept look-ahead's future must not read as the present.
fn present_second(
    ch: &Chronicle,
    all: &sse_chronicle::State,
    system: &Address,
    run: Option<&SystemRun>,
    s: &sse_surface::SurfaceSettings,
) -> Result<Option<i64>, Response> {
    let moved =
        crate::clock::age_shift_myr(all, system) != 0.0 || crate::clock::elapsed_myr(ch) != 0.0;
    if !moved {
        return Ok(None);
    }
    Ok(
        worlds_with(ch, system, Some(i64::MAX), run, s, &Sets::new())?
            .spec
            .and_then(|sp| season_date(i64::MAX, Some(&sp))),
    )
}

/// The second a plain read of a system is read at (`i64::MAX`: its latest).
pub(crate) fn read_second(
    ch: &Chronicle,
    system: &Address,
    run: Option<&SystemRun>,
) -> Result<i64, Response> {
    let all = ch.state_at(UniverseTime::seconds(i64::MAX));
    let s = sse_surface::settings();
    Ok(present_second(ch, &all, system, run, &s)?.unwrap_or(i64::MAX))
}

/// [`worlds_at`] with the values in `sets` laid over the record's.
fn worlds_with(
    ch: &Chronicle,
    system: &Address,
    at_s: Option<i64>,
    run: Option<&SystemRun>,
    s: &sse_surface::SurfaceSettings,
    sets: &Sets,
) -> Result<Worlds, Response> {
    let all = ch.state_at(UniverseTime::seconds(i64::MAX));
    let present_s = match at_s {
        None => present_second(ch, &all, system, run, s)?,
        _ => None,
    };
    let at_s = at_s.or(present_s).unwrap_or(i64::MAX);
    let mut st = ch.state_at(UniverseTime::seconds(at_s));
    // Paste support: a withdrawn body (or system) is not there.
    crate::withdraw::drop_withdrawn(&mut st.facts);
    let mut facts: Facts = st
        .facts
        .iter()
        .filter(|(a, _)| system.contains(a))
        .map(|(a, r)| (a.clone(), r.clone()))
        .collect();
    crate::world_chains::lay_over(&mut facts, sets);
    let shines = starshine::settle(&mut facts, ch, system, at_s, sets);
    if facts.is_empty() {
        return Err(err(
            "unknown_system",
            format!("{system} has no facts in this universe"),
        ));
    }
    // BV3: one builder for every world, from the facts; a grown system's
    // run only dates it (its spec) and names where it came from.
    let (source, spec) = match run {
        Some(run) => {
            let mut sp = sse_time::generated::spec_from_run(run);
            crate::star_engines::with_engines(&mut sp, &facts);
            ("formation", Some(sp))
        }
        None => {
            let source = if adopted_v3(ch, system) {
                "v3"
            } else {
                "facts"
            };
            (source, spec_from_facts(&facts, system))
        }
    };
    let mut spec = spec.map(|mut sp| {
        with_belt(&mut sp, &facts);
        sp
    });
    let age_shift = crate::clock::age_shift_myr(&all, system);
    let born_s = |sp: &SystemSpec| sse_core::time::Instant::at_age_myr(sp.birth_s, -age_shift).s;
    let star_dates = spec
        .as_ref()
        .map(|sp| star_dates(ch, system, sp, born_s(sp), at_s))
        .unwrap_or_default();
    let date_shift_gyr = match (&spec, at_s) {
        (Some(sp), a) if a != i64::MAX => {
            a.saturating_sub(present_of(sp)) as f64 / sse_core::sheet::YR_JULIAN / 1.0e9
        }
        _ => 0.0,
    };
    let mut shift_gyr = date_shift_gyr;
    // One clock (top-level design 12.2): the system's own age shift makes it
    // older at every date; campaign time elapsed makes "now" later.
    let elapsed = crate::clock::elapsed_myr(ch);
    let measured_myr = spec.as_ref().map(|sp| sp.age_myr);
    shift_gyr += age_shift / 1000.0;
    if at_s == i64::MAX {
        shift_gyr += elapsed / 1000.0;
    }
    // A star its engines have drawn on by the date is lighter there, and its
    // worlds' orbits wider, before anything reads either.
    let draw = spec.as_ref().and_then(|sp| {
        let age = sp.age_myr + shift_gyr * 1000.0;
        crate::star_engines::draw_at(sp, born_s(sp), age * crate::clock::MYR_S)
    });
    if let (Some(d), Some(sp)) = (&draw, &mut spec) {
        let wrote = ageing_wrote(ch, system, "orbit.semi_major_axis", born_s(sp), at_s);
        d.lay(&mut facts, |a| wrote.get(a).copied());
        d.lay_spec(sp, &facts);
    }
    // What the catalogue said, its stars' light with it, against the star as
    // it was stated.
    let mut catalogued = facts_left_by(ch, system, |e| e.body.evidence == Evidence::Catalogued);
    starshine::fill(&mut catalogued);
    let (bodies, scaled) = spec
        .as_ref()
        .map(|sp| {
            let measured = star_as_measured(&facts, sp, &star_dates, &shines, draw.as_ref());
            let bodies = bodies_from_facts(
                &measured,
                &Written {
                    catalogued: &catalogued,
                    grown: &facts_left_by(ch, system, |e| e.body.publisher.pack == "sse.formation"),
                    set_days: days_set(ch, system),
                },
                &shines,
                sp,
                s,
                season_date(at_s, Some(sp)).or((at_s != i64::MAX).then_some(at_s)),
            );
            let scaled = scaled_since(&measured, &catalogued, &bodies);
            (bodies, scaled)
        })
        .unwrap_or_default();
    // IC2: where each world's perihelion falls in its seasons, from the
    // orbits and spin axes the kernel places at the date its ground atlas is
    // filed under (its thousand-year grain), so a clock step inside the grain
    // keeps the atlas's record, and so its key (GA3: the measured orbits'
    // elements wobble from day to day).
    let mut bodies = bodies;
    if let Some(d) = &draw {
        d.light(&mut bodies, |a| {
            scaled.get(a).is_some_and(|(_, why)| why.contains(&"orbit"))
        });
    }
    if let Some(t) = season_date(at_s, spec.as_ref()) {
        // The shift that does not follow the date: the system's own age
        // shift, and on no asked date the campaign's elapsed time.
        let fixed_gyr = shift_gyr - date_shift_gyr;
        let mut by_date: BTreeMap<i64, BTreeMap<Address, crate::orbits::Season>> = BTreeMap::new();
        for b in &mut bodies {
            let at = atlas_date(spec.as_ref(), t, b.age_gyr, shift_gyr, fixed_gyr);
            let all = by_date
                .entry(at)
                .or_insert_with(|| crate::orbits::seasons(&facts, system, at));
            let season = all.get(&b.address).copied().unwrap_or_default();
            b.perihelion_ls_deg = season.perihelion_ls_deg;
            b.obliquity_deg = season.tilt_deg.or(b.obliquity_deg);
        }
    }
    let spec = spec.map(|mut sp| {
        sp.age_myr += age_shift + elapsed;
        sp.birth_s = born_s(&sp);
        if run.is_some() {
            if let Some(z) = all.get(system, "star.metallicity_z").and_then(as_f64) {
                sp.z = z;
            }
        }
        sp
    });
    Ok(Worlds {
        source,
        spec,
        bodies,
        facts,
        at_s,
        shift_gyr,
        measured_myr,
        star_dates,
        sets: sets.clone(),
        draw,
        shines,
        scaled,
    })
}

/// The calendar second a world's ground atlas is filed under: the date at
/// which the world's epoch is its atlas's snapped epoch
/// ([`sse_surface::detail::orbit_epoch_gyr`], the rule [`ground_of`]'s record
/// snaps with), so what the record reads at a date and the date it is filed
/// under cannot drift apart. Worked from the snapped epoch alone, never by
/// moving `t`, so every date inside one grain gives the same second to the
/// bit. `shift_gyr` is the world's whole shift at `t`, `fixed_gyr` the part
/// of it that does not follow the date. A system with no spec ties no epoch
/// to the date: `t` is snapped to the thousand years itself.
pub(crate) fn atlas_date(
    spec: Option<&SystemSpec>,
    t: i64,
    age_gyr: f64,
    shift_gyr: f64,
    fixed_gyr: f64,
) -> i64 {
    // The Julian year as a unit (a convention, not physics in force).
    let yr = sse_core::time::YEAR_S as f64;
    match spec {
        Some(sp) => {
            // The system's present in whole seconds, moved by the span to the
            // snapped age (a difference, so the double holds only that).
            let snapped = sse_surface::detail::orbit_epoch_gyr((age_gyr + shift_gyr).max(0.0));
            present_of(sp)
                .saturating_add(m::round((snapped - age_gyr - fixed_gyr) * 1.0e9 * yr) as i64)
        }
        None => {
            // In whole seconds: a date is never held as a double (TP1).
            let grain = 1_000 * sse_core::time::YEAR_S;
            (t + grain / 2).div_euclid(grain) * grain
        }
    }
}

/// PQ15: the date a picture's season is read at: the asked date, else the
/// system's own present (its birth year plus its age), so ground is drawn
/// in a season even when no date is asked.
pub(crate) fn season_date(at_s: i64, spec: Option<&SystemSpec>) -> Option<i64> {
    if at_s != i64::MAX {
        return Some(at_s);
    }
    spec.map(present_of)
}

/// A star's fact, with its part of the star's state on its life line.
/// and the data sheet's row for the unit that part is in (none: SI already).
type LifeFact = (
    &'static str,
    fn(&sse_formation::StarState) -> f64,
    Option<&'static str>,
);

/// The star's facts that follow its life line.
pub(crate) const LIFE_FACTS: [LifeFact; 3] = [
    ("star.luminosity", |s| s.luminosity, Some("L_sun")),
    ("body.radius", |s| s.radius, Some("R_sun")),
    ("star.effective_temperature", |s| s.teff, None),
];

/// Whether the ageing model wrote this event: a kept look-ahead's steps, or
/// its write-back.
pub(crate) fn is_ageing(e: &Event) -> bool {
    e.body.kind == TIME_AGED || e.body.kind == sse_chronicle::kinds::EVOLVE_TRANSITION
}

/// Which of the star's life facts the ageing model wrote (a kept look-ahead's
/// steps, or its write-back) as of `at_s`, with the star's age at the date
/// each is for, seconds. Such a value is the star's at its own date, not at the
/// date the system was measured: carried on from the measured date, it would
/// be aged twice. Every other value is one measured with the system.
fn star_dates(
    ch: &Chronicle,
    system: &Address,
    sp: &SystemSpec,
    birth_s: i64,
    at_s: i64,
) -> BTreeMap<String, f64> {
    let mut out = BTreeMap::new();
    let Ok(star) = sp.star_address.parse::<Address>() else {
        return out;
    };
    if !system.contains(&star) || !ch.events().iter().any(is_ageing) {
        return out;
    }
    let at = UniverseTime::seconds(at_s);
    let mut sel: Vec<&Event> = ch
        .events()
        .iter()
        .filter(|e| e.body.activated_at <= at && e.body.payload.set.contains_key(&star))
        .collect();
    sel.order_by_key(|e| e.order_key());
    for e in sel {
        for (k, ..) in LIFE_FACTS {
            if !e.body.payload.set[&star].contains_key(k) {
                continue;
            }
            if is_ageing(e) {
                let age_s = e.body.activated_at.s.saturating_sub(birth_s);
                out.insert(k.to_string(), age_s as f64);
            } else {
                out.remove(k);
            }
        }
    }
    out
}

/// The age, seconds, each body's `field` was last written for by a kept
/// look-ahead as of `at_s`; none where something else wrote it since.
fn ageing_wrote(
    ch: &Chronicle,
    system: &Address,
    field: &str,
    birth_s: i64,
    at_s: i64,
) -> BTreeMap<Address, f64> {
    let at = UniverseTime::seconds(at_s);
    let mut sel: Vec<&Event> = ch
        .events()
        .iter()
        .filter(|e| e.body.activated_at <= at)
        .collect();
    sel.order_by_key(|e| e.order_key());
    let mut out = BTreeMap::new();
    for e in sel {
        let aged =
            e.body.kind == TIME_AGED || e.body.kind == sse_chronicle::kinds::EVOLVE_TRANSITION;
        for (a, row) in &e.body.payload.set {
            if !system.contains(a) || !row.contains_key(field) {
                continue;
            }
            if aged {
                let age_s = e.body.activated_at.s.saturating_sub(birth_s);
                out.insert(a.clone(), age_s as f64);
            } else {
                out.remove(a);
            }
        }
    }
    out
}

/// The facts with the star's values that the ageing model wrote taken back
/// along its life line to the measured date, where the worlds' climates
/// read them (they carry the star's light on from there themselves): a stated
/// star as it was stated.
fn star_as_measured<'a>(
    facts: &'a Facts,
    sp: &SystemSpec,
    dates: &BTreeMap<String, f64>,
    shines: &Shines,
    draw: Option<&crate::star_engines::Draw>,
) -> std::borrow::Cow<'a, Facts> {
    if dates.is_empty() {
        return std::borrow::Cow::Borrowed(facts);
    }
    let mut out = facts.clone();
    let measured_s = present_of(sp).saturating_sub(sp.birth_s) as f64;
    let line = |s: f64| s / crate::clock::MYR_S;
    carry_star(
        &mut out,
        sp,
        |k| dates.get(k).copied().map(|s| (line(s), true)),
        (line(measured_s), false),
        draw,
    );
    for (star, shine) in shines {
        if let Some(row) = out.get_mut(star) {
            for (k, v) in &shine.measured {
                row.insert(k.to_string(), f(*v));
            }
        }
    }
    std::borrow::Cow::Owned(out)
}

/// Carry the star's life facts to its age `to`, each from the age `from`
/// gives for it (None leaves it as it is), both as its life line counts them
/// ([`sse_formation::LifeLine::state_at`]): the value times the line's own
/// change between the two. Each age says whether the star is read there with
/// what its engines drew from it (`draw`) gone.
fn carry_star(
    facts: &mut Facts,
    sp: &SystemSpec,
    from: impl Fn(&str) -> Option<(f64, bool)>,
    to: (f64, bool),
    draw: Option<&crate::star_engines::Draw>,
) {
    let fits = sse_formation::hurley::Fits::new(sp.z);
    let (Ok(star), Ok(life)) = (
        sp.star_address.parse::<Address>(),
        sse_formation::lifeline::LifeLine::new(&fits, sp.star_mass),
    ) else {
        return;
    };
    let Some(row) = facts.get_mut(&star) else {
        return;
    };
    let state = |(t, drawn): (f64, bool)| match draw.filter(|_| drawn) {
        Some(d) => d.line.state_at(&fits, t),
        None => life.state_at(&fits, t),
    };
    let now = state(to);
    for (k, of, _) in LIFE_FACTS {
        let (Some(v), Some(then)) = (row.get(k).and_then(as_f64), from(k)) else {
            continue;
        };
        let (was, is) = (of(&state(then)), of(&now));
        if was > 0.0 && is > 0.0 {
            row.insert(k.to_string(), f(v * is / was));
        }
    }
}

/// TP11 (time scales design section 6, march rule point 1): a system whose
/// facts were measured (or resolved) at one date, read `shift_gyr` later or
/// earlier. Its primary is a line anchored at the measured date: its light,
/// radius and temperature are the measured values carried by its own life
/// line's change since (the rule the surface's starlight already follows,
/// `sse_surface::starlight`), so the measured date reads back to the bit. A
/// value the ageing model wrote for another date (`dates`) is carried from
/// that date.
/// Each world's mean temperature is its climate at that date
/// (`sse_surface::t_surface_at`), which answers to the same light. `then` is
/// the star's age its facts were measured at, Myr, and `shift` how much older
/// it is read, Gyr.
fn aged_at(
    facts: &mut Facts,
    bodies: &[sse_surface::Body],
    sp: &SystemSpec,
    (then, shift): (f64, f64),
    dates: &BTreeMap<String, f64>,
    s: &sse_surface::SurfaceSettings,
    draw: Option<&crate::star_engines::Draw>,
) {
    let now = (then + shift * 1000.0).max(0.0);
    carry_star(
        facts,
        sp,
        |k| {
            Some(match dates.get(k) {
                Some(s) => (s / crate::clock::MYR_S, true),
                None => (then, false),
            })
        },
        (now, true),
        draw,
    );
    for b in bodies {
        if let Some(row) = facts.get_mut(&b.address) {
            if row.contains_key("planet.surface_temperature") {
                let t = sse_surface::t_surface_at(s, b, (b.age_gyr + shift).max(0.0));
                if t.is_finite() && t > 0.0 {
                    row.insert("planet.surface_temperature".to_string(), f(t));
                }
            }
        }
    }
}

/// SOL5: a world's measured air, from its `atmosphere.composition.<gas>`
/// facts (volume fractions, 0 to 1), for the climate's gas mix. None when
/// the record holds no composition, so the climate says it assumed one.
pub(crate) fn catalogued_gases(
    row: Option<&BTreeMap<String, Value>>,
) -> Option<BTreeMap<String, f64>> {
    let gases: BTreeMap<String, f64> = row?
        .iter()
        .filter_map(|(k, v)| {
            let gas = k.strip_prefix("atmosphere.composition.")?;
            let x = as_f64(v).filter(|x| (0.0..=1.0).contains(x))?;
            Some((gas.to_ascii_lowercase(), x))
        })
        .collect();
    (!gases.is_empty()).then_some(gases)
}

/// L7: a real world's measured heights, named by its `surface.heights` fact (an id in the pack's measured-heights
/// table, `packs/base-sol/ground/ground.json`); None for a world without one or with it cleared. Err in words while a file is not
/// held yet (the browser kernel's shell fetches every file `sse_builtin::wanted` lists and asks again), so no
/// answer is ever made from part of the data.
pub(crate) fn measured_of(
    row: Option<&BTreeMap<String, Value>>,
) -> Result<Option<std::sync::Arc<sse_surface::measured::Measured>>, String> {
    let Some(Value::Text(id)) = row.and_then(|r| r.get("surface.heights")) else {
        return Ok(None);
    };
    // A GM clears the fact to draw the world's generated ground instead.
    if id.is_empty() {
        return Ok(None);
    }
    sse_surface::measured::load(id)
        .map(Some)
        .map_err(|n| n.to_string())
}

/// L7: the id of a world's measured heights (its `surface.heights` fact), as the ground atlas's record carries
/// it; None without one or with it cleared. The files are loaded by [`measured_of`] before the atlas is asked
/// for, so the store never keeps a refusal made for want of them.
pub(crate) fn measured_id(row: Option<&BTreeMap<String, Value>>) -> Option<&str> {
    match row.and_then(|r| r.get("surface.heights")) {
        Some(Value::Text(id)) if !id.is_empty() => Some(id.as_str()),
        _ => None,
    }
}

/// TC1: a world's own factors on the colourants its air makes, from its
/// `atmosphere.colourant.<id>` facts (the Air box); None when it holds none.
pub(crate) fn colourant_factors(
    row: Option<&BTreeMap<String, Value>>,
) -> Option<BTreeMap<String, f64>> {
    let f: BTreeMap<String, f64> = row?
        .iter()
        .filter_map(|(k, v)| {
            let id = k.strip_prefix("atmosphere.colourant.")?;
            let x = as_f64(v).filter(|x| x.is_finite() && *x >= 0.0)?;
            Some((id.to_string(), x))
        })
        .collect();
    (!f.is_empty()).then_some(f)
}

/// SW1: a world's distance from its star, AU: its own orbit when it goes
/// round a star, else its host planet's (a moon), walking up the addresses.
pub(crate) fn star_distance_au(bodies: &[sse_surface::Body], b: &sse_surface::Body) -> Option<f64> {
    let mut cur = b;
    for _ in 0..4 {
        if let Some(o) = cur
            .orbit
            .as_ref()
            .filter(|o| o.host_msun >= sse_surface::weathering::STAR_MSUN)
        {
            return Some(o.a_au);
        }
        let up = cur.address.parent()?;
        cur = bodies.iter().find(|x| x.address == up)?;
    }
    None
}

/// Every world's envelope, each from the kernel's store where the same
/// world was seen (stage `surface.envelope`, KR2).
fn envelopes_of(
    s: &sse_surface::SurfaceSettings,
    bodies: &[sse_surface::Body],
) -> Vec<sse_surface::SurfaceEnvelope> {
    bodies.iter().map(|b| sse_surface::envelope(s, b)).collect()
}

/// The options a world's one ground atlas is built with (track GA), from
/// its system: its measured air, its distance from the star, fresh ice from
/// its own and its siblings' plumes, its field's particles by face, and the
/// orbit's wobble from its siblings with the moons that pull on its bulge.
/// Only what `opts` leaves out is filled in, so a caller's own options win.
/// The globe's tiles and every ground read (survey, ground character, caves,
/// descent) build their options here, so they name one atlas.
pub(crate) fn ground_opts(
    opts: &mut sse_surface::survey::SurveyOptions,
    s: &sse_surface::SurfaceSettings,
    facts: &Facts,
    bodies: &[sse_surface::Body],
    envelopes: &[sse_surface::SurfaceEnvelope],
    b: &sse_surface::Body,
    seed: &Seed,
) {
    // SOL5: the record's measured air.
    if opts.gases.is_none() {
        opts.gases = catalogued_gases(facts.get(&b.address));
    }
    if opts.star_distance_au.is_none() {
        opts.star_distance_au = star_distance_au(bodies, b);
    }
    // IF4: when its ground was last made anew, where its record says.
    if opts.ground_age_s.is_none() {
        opts.ground_age_s = facts
            .get(&b.address)
            .and_then(|r| r.get("surface.ground_age"))
            .and_then(as_f64);
    }
    // PQ12: fresh ice from its own and its siblings' plumes.
    if opts.fresh_ice_kg_m2_s.is_none() {
        opts.fresh_ice_kg_m2_s = fresh_ice_of(bodies, envelopes, b, seed).map(|x| x.kg_m2_s);
    }
    // IF1: dark dust from space and from the small moons outside it.
    if opts.outer_dust.is_none() {
        opts.outer_dust = outer_dust_of(facts, bodies, b);
    }
    // PQ10a and PQ10c: the field's particles into its top layer, by face.
    if opts.belt_w_m2.is_none() || opts.plasma.is_none() {
        let belt = belt_of(facts, bodies, envelopes, b);
        if opts.belt_w_m2.is_none() {
            opts.belt_w_m2 = belt.as_ref().map(|x| x.layer_w_m2);
        }
        if opts.plasma.is_none() {
            opts.plasma = belt.as_ref().map(|x| x.plasma());
        }
    }
    // L5: its kept vents, read back from their records.
    if opts.kept_vents.is_empty() {
        opts.kept_vents = kept_vents(facts, &b.address);
    }
    // W9 part 2: the orbit's wobble from its siblings (T1).
    if opts.orbit_track.is_none() {
        let (track, moons) = crate::ice_ages::orbit_inputs(&s.climate, seed, bodies, b);
        opts.orbit_track = track;
        if opts.moons.is_empty() {
            opts.moons = moons;
        }
    }
}

/// IF1: the dark dust landing on a moon, from space and from its planet's
/// outer small moons: the ones in the record, and the swarm its planet's
/// record counts (`moons.swarm_count` at least `moons.swarm_width` wide).
/// None for a world that goes round a star.
pub(crate) fn outer_dust_of(
    facts: &Facts,
    bodies: &[sse_surface::Body],
    b: &sse_surface::Body,
) -> Option<sse_surface::outer_dust::OuterDust> {
    let host = b.address.parent()?;
    let num = |a: &Address, k: &str| facts.get(a)?.get(k).and_then(as_f64);
    let host_kg = b
        .orbit
        .as_ref()
        .filter(|o| o.host_msun < sse_surface::weathering::STAR_MSUN)?
        .host_msun
        * M_SUN_KG;
    fn moon<'a>(
        facts: &Facts,
        body: &'a sse_surface::Body,
    ) -> sse_surface::outer_dust::DustMoon<'a> {
        let lean = facts
            .get(&body.address)
            .and_then(|r| r.get("orbit.inclination"));
        let tilt_rad = lean.and_then(as_f64).unwrap_or(0.0);
        sse_surface::outer_dust::DustMoon { body, tilt_rad }
    }
    let others: Vec<_> = bodies
        .iter()
        .filter(|x| x.address != b.address && x.address.parent().as_ref() == Some(&host))
        .filter(|x| x.pressure_bar < sse_surface::weathering::AIR_STOPS_BAR)
        .map(|x| moon(facts, x))
        .collect();
    let swarm = num(&host, "moons.swarm_count")
        .zip(num(&host, "moons.swarm_width"))
        .map(|(count, width_m)| sse_surface::outer_dust::Swarm { count, width_m });
    let me = moon(facts, b);
    let mut out = sse_surface::outer_dust::outer_dust(&me, &others, host_kg, swarm)?;
    // The plane its orbit keeps to on average, between its planet's waist
    // and its planet's path round the star: the seasons it has.
    let planet_lean = num(&host, "body.obliquity").unwrap_or(0.0);
    let star_kg = host.parent().and_then(|x| num(&x, "body.mass"));
    let inner: f64 = others
        .iter()
        .filter(|x| x.distance_m() < me.distance_m())
        .map(|x| 0.5 * x.mass_kg() / host_kg * x.distance_m() * x.distance_m())
        .sum();
    let bulge =
        num(&host, "body.j2").unwrap_or(0.0) * num(&host, "body.radius").map_or(0.0, |r| r * r);
    out.sun_tilt_rad = match (num(&host, "orbit.semi_major_axis"), star_kg) {
        (Some(a), Some(star)) => {
            let x = [
                planet_lean,
                bulge + inner,
                me.distance_m(),
                a,
                host_kg,
                star,
            ];
            sse_physics::run("sse.icy.moon_lean", &x).map_or(planet_lean, |o| o[0])
        }
        _ => planet_lean,
    };
    Some(out)
}

/// L5: a world's kept vents (level `vent`, `<body>/feature:vent@f.i.j`),
/// from their records' `vent.*` facts.
pub(crate) fn kept_vents(facts: &Facts, body: &Address) -> Vec<sse_surface::vents::KeptVent> {
    let num = |r: &BTreeMap<String, Value>, k: &str| r.get(k).and_then(as_f64);
    facts
        .iter()
        .filter(|(a, _)| a.last().kind() == "feature" && a.parent().as_ref() == Some(body))
        .filter_map(|(a, r)| {
            Some(sse_surface::vents::KeptVent {
                key: sse_surface::vents::key_of(a.last().key())?,
                power_w: num(r, "vent.power")?,
                kind: match r.get("vent.kind")? {
                    Value::Text(t) => t.clone(),
                    _ => return None,
                },
                plume_height_m: num(r, "vent.plume_height").unwrap_or(0.0),
                ring_radius_m: num(r, "vent.ring_radius").unwrap_or(0.0),
                patera_radius_m: num(r, "vent.patera_radius").unwrap_or(0.0),
            })
        })
        .collect()
}

/// A world's one ground atlas at `level` (track GA), from the kernel's store
/// or worked out and kept (stage `surface.atlas`): built at the date it is
/// filed under, its thousand-year grain. `s` is the stack's settings.
pub(crate) fn ground_of(
    s: &sse_surface::SurfaceSettings,
    level: sse_surface::detail::Level,
    body: &sse_surface::Body,
    seed: &Seed,
    epoch_gyr: f64,
    opts: &sse_surface::survey::SurveyOptions,
    measured: Option<&str>,
) -> sse_kept::Keyed<Result<sse_surface::survey::Survey, String>> {
    sse_surface::kept::atlas(&sse_surface::kept::AtlasAsk::new(
        s, level, body, seed, epoch_gyr, opts, measured,
    ))
}

/// A world's Orbit-level ground atlas as the globe draws it: the options
/// its system gives, at the system's date.
fn orbit_ground(
    s: &sse_surface::SurfaceSettings,
    facts: &Facts,
    bodies: &[sse_surface::Body],
    envelopes: &[sse_surface::SurfaceEnvelope],
    b: &sse_surface::Body,
    seed: &Seed,
    shift_gyr: f64,
) -> sse_kept::Keyed<Result<sse_surface::survey::Survey, String>> {
    let mut opts = sse_surface::survey::SurveyOptions::default();
    ground_opts(&mut opts, s, facts, bodies, envelopes, b, seed);
    ground_of(
        s,
        sse_surface::detail::Level::Orbit,
        b,
        seed,
        (b.age_gyr + shift_gyr).max(0.0),
        &opts,
        measured_id(facts.get(&b.address)),
    )
}

/// KR2c: the key of what a world's picture is drawn from: its Orbit atlas's
/// key in the store (the record [`orbit_ground`] asks with: settings, seed,
/// snapped date and options: every fact the ground reads, at the atlas's
/// grain) and its surface record `v`. Not the raw facts: those age every
/// second (a meteoroid flux moves at its last digit in a day), so hashing them
/// would redraw every world on every clock step. None outside a call or with
/// keeping off.
#[allow(clippy::too_many_arguments)]
fn picture_key(
    s: &sse_surface::SurfaceSettings,
    facts: &Facts,
    bodies: &[sse_surface::Body],
    envelopes: &[sse_surface::SurfaceEnvelope],
    b: &sse_surface::Body,
    seed: &Seed,
    shift_gyr: f64,
    v: &serde_json::Value,
) -> Option<String> {
    let mut opts = sse_surface::survey::SurveyOptions::default();
    ground_opts(&mut opts, s, facts, bodies, envelopes, b, seed);
    let atlas =
        sse_kept::key::<sse_surface::kept::GroundAtlas>(&sse_surface::kept::AtlasAsk::new(
            s,
            sse_surface::detail::Level::Orbit,
            b,
            seed,
            (b.age_gyr + shift_gyr).max(0.0),
            &opts,
            measured_id(facts.get(&b.address)),
        ))?;
    let mut h = sse_kept::Hashing::new("sse-kernel.picture");
    h.bytes(&atlas.0);
    h.value(v).expect("plain data");
    // VG7: plants set by hand tint the ground seen from above too.
    for (k, x) in facts.get(&b.address).into_iter().flatten() {
        if k.starts_with("life.plants.") {
            h.value(&(k, x)).expect("plain data");
        }
    }
    Some(h.finish().hex())
}

/// PQ10a and PQ10c: the field's particles into a moon's top layer, by face.
pub(crate) fn belt_of(
    facts: &Facts,
    bodies: &[sse_surface::Body],
    envelopes: &[sse_surface::SurfaceEnvelope],
    b: &sse_surface::Body,
) -> Option<crate::radiation::BeltPower> {
    crate::radiation::belt_power_at(
        bodies,
        envelopes,
        b,
        name_of(facts, b.address.parent().as_ref()).as_deref(),
        sse_surface::top_layer::layer_kg_m2(),
    )
}

/// A body's name from its facts, as every other reader has it.
pub(crate) fn name_of(facts: &Facts, a: Option<&Address>) -> Option<String> {
    crate::names::typed_common(facts.get(a?)?)
}

/// PQ12: fresh ice settling on a world from its own plumes and the rings its
/// siblings' plumes feed (`sse_surface::fresh_ice`); `envelopes` pairs with
/// `bodies`.
pub(crate) fn fresh_ice_of(
    bodies: &[sse_surface::Body],
    envelopes: &[sse_surface::SurfaceEnvelope],
    b: &sse_surface::Body,
    seed: &Seed,
) -> Option<sse_surface::fresh_ice::FreshIce> {
    let worlds: Vec<(&sse_surface::Body, &sse_surface::SurfaceEnvelope)> =
        bodies.iter().zip(envelopes).collect();
    let i = bodies.iter().position(|x| x.address == b.address)?;
    sse_surface::fresh_ice::fresh_ice(&worlds, i, seed)
}

#[allow(clippy::too_many_arguments)]
/// A star's class from its row, when the row is a star: a phase, or a
/// surface temperature with mass and radius.
pub(crate) fn star_class(
    row: &BTreeMap<String, Value>,
) -> Option<sse_formation::spectral::StarClass> {
    let num = |k: &str| row.get(k).and_then(as_f64);
    let phase = match row.get("star.phase") {
        Some(Value::Text(p)) => sse_formation::spectral::phase_of(p),
        _ => None,
    };
    let is_star = phase.is_some()
        || matches!(row.get("body.kind"), Some(Value::Text(k)) if k == "star")
        || num("star.effective_temperature").is_some();
    if !is_star {
        return None;
    }
    let mass_kg = num("body.mass")?;
    let mass = mass_kg / M_SUN_KG;
    let phase = phase.unwrap_or(sse_formation::Phase::MainSequence);
    if matches!(
        phase,
        sse_formation::Phase::BlackHole | sse_formation::Phase::NeutronStar
    ) {
        return Some(sse_formation::spectral::classify(
            0.0, mass, mass_kg, 0.0, phase,
        ));
    }
    let teff = num("star.effective_temperature").filter(|x| *x > 0.0)?;
    let radius_m = num("body.radius").filter(|x| *x > 0.0)?;
    Some(sse_formation::spectral::classify(
        teff, mass, mass_kg, radius_m, phase,
    ))
}

/// What a tile read needs besides the world itself (`resolved_system`).
struct TileAt<'a> {
    s: &'a sse_surface::SurfaceSettings,
    seed: &'a Seed,
    facts: &'a Facts,
    bodies: &'a [sse_surface::Body],
    envelopes: &'a [sse_surface::SurfaceEnvelope],
    shift_gyr: f64,
    /// PQ15: each world's mean anomaly in the orbit that makes its year.
    year_ma: &'a BTreeMap<Address, f64>,
    /// KR5: channels as packed numbers (`packed_tile`).
    packed: bool,
}

/// How a `resolved_system` read asks for its tiles.
#[derive(Clone, Copy, Default, Debug)]
pub(crate) struct TileAsk {
    /// PQ0: the tiles alone.
    pub only: bool,
    /// KR5: channels as packed numbers.
    pub packed: bool,
    /// Each surface record's core history step by step (`core.steps`). Left
    /// out unless asked: it was 93% of Sol's answer and no system reader
    /// draws it (the Energy flow card reads it from `survey_surface`; audit
    /// `slow-work-2026-12-06` item 2).
    pub core_steps: bool,
    /// KR2c: each surface record's `kept.picture` key.
    pub picture_keys: bool,
}

/// Standard base64 (RFC 4648, with padding).
pub(crate) fn base64(b: &[u8]) -> String {
    const A: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(b.len().div_ceil(3) * 4);
    for c in b.chunks(3) {
        let n = (c[0] as u32) << 16
            | (*c.get(1).unwrap_or(&0) as u32) << 8
            | *c.get(2).unwrap_or(&0) as u32;
        out.push(A[(n >> 18) as usize & 63] as char);
        out.push(A[(n >> 12) as usize & 63] as char);
        out.push(if c.len() > 1 {
            A[(n >> 6) as usize & 63] as char
        } else {
            '='
        });
        out.push(if c.len() > 2 {
            A[n as usize & 63] as char
        } else {
            '='
        });
    }
    out
}

/// The channels `packed_tile` packs, with each one's bytes per value and
/// whether it is signed.
pub(crate) const PACKED_CHANNELS: &[(&str, usize, bool)] = &[
    ("elevation_dm", 4, true),
    ("material", 1, false),
    ("cover", 1, false),
    ("slope_ddeg", 2, false),
    ("surface_age_myr", 4, false),
    ("albedo", 2, false),
    ("flow", 1, false),
    ("wetness", 1, false),
    ("deposit", 1, false),
    ("structure", 1, false),
    ("colour", 4, false),
    ("maturity", 1, false),
    ("snow", 1, false),
    ("dust", 1, false),
    ("sand", 1, false),
    ("plume_s", 1, false),
    ("plume_so2", 1, false),
    ("top_rgb", 2, false),
    ("lake_dm", 4, false),
];

/// KR5: a tile with its channels as packed numbers (see the `packed` field
/// of `resolved_system`): the channel arrays leave the JSON and a `packed`
/// object carries each as its little-endian values ([`crate::lane::bytes`]:
/// base64 text, or raw bytes on the binary lane). A channel the plain tile
/// leaves out (empty) is left out here too.
pub(crate) fn packed_tile(mut tile: sse_surface::atlas::Tile) -> serde_json::Value {
    fn le<T: Copy, const N: usize>(xs: &[T], f: impl Fn(T) -> [u8; N]) -> Vec<u8> {
        xs.iter().flat_map(|&x| f(x)).collect()
    }
    let t = &mut tile;
    let take = std::mem::take::<Vec<u8>>;
    let chans: [(&str, Vec<u8>); 19] = [
        (
            "elevation_dm",
            le(&std::mem::take(&mut t.elevation_dm), i32::to_le_bytes),
        ),
        ("material", take(&mut t.material)),
        ("cover", take(&mut t.cover)),
        (
            "slope_ddeg",
            le(&std::mem::take(&mut t.slope_ddeg), u16::to_le_bytes),
        ),
        (
            "surface_age_myr",
            le(&std::mem::take(&mut t.surface_age_myr), u32::to_le_bytes),
        ),
        (
            "albedo",
            le(&std::mem::take(&mut t.albedo), u16::to_le_bytes),
        ),
        ("flow", take(&mut t.flow)),
        ("wetness", take(&mut t.wetness)),
        ("deposit", take(&mut t.deposit)),
        ("structure", take(&mut t.structure)),
        (
            "colour",
            le(&std::mem::take(&mut t.colour), u32::to_le_bytes),
        ),
        ("maturity", take(&mut t.maturity)),
        ("snow", take(&mut t.snow)),
        ("dust", take(&mut t.dust)),
        ("sand", take(&mut t.sand)),
        ("plume_s", take(&mut t.plume_s)),
        ("plume_so2", take(&mut t.plume_so2)),
        (
            "top_rgb",
            le(&std::mem::take(&mut t.top_rgb), u16::to_le_bytes),
        ),
        (
            "lake_dm",
            le(&std::mem::take(&mut t.lake_dm), u32::to_le_bytes),
        ),
    ];
    let mut packed = serde_json::Map::new();
    for ((k, bytes), (name, width, signed)) in chans.into_iter().zip(PACKED_CHANNELS) {
        debug_assert_eq!(k, *name);
        // The six channels every tile carries are sent even when empty, as before.
        let always = matches!(
            k,
            "elevation_dm" | "material" | "cover" | "slope_ddeg" | "surface_age_myr" | "albedo"
        );
        if always || !bytes.is_empty() {
            packed.insert(
                k.to_string(),
                crate::lane::bytes(crate::lane::dtype(*width, *signed), bytes),
            );
        }
    }
    let mut v = serde_json::to_value(&tile).expect("plain data");
    let o = v.as_object_mut().expect("a tile is an object");
    for (k, _, _) in PACKED_CHANNELS {
        o.remove(*k);
    }
    o.insert("packed".into(), serde_json::Value::Object(packed));
    v
}

impl TileAt<'_> {
    /// One tile of `found` (the world at the tile's address and its
    /// envelope), from the orbit-detail atlas (S16: the coarse plate run,
    /// the same world a survey later refines; reused while it is in the
    /// cache), or why it cannot be read.
    fn tile(
        &self,
        tr: &TileRequest,
        found: Option<&sse_surface::Body>,
    ) -> Result<serde_json::Value, String> {
        let key = sse_surface::atlas::TileKey::new(tr.face, tr.level, tr.x, tr.y)
            .ok_or_else(|| "bad tile key".to_string())?;
        let b = found.ok_or_else(|| "no surface body at that address".to_string())?;
        // L7: a real world whose heights are not loaded yet has its tiles refused (needs files).
        measured_of(self.facts.get(&b.address))?;
        let ground = orbit_ground(
            self.s,
            self.facts,
            self.bodies,
            self.envelopes,
            b,
            self.seed,
            self.shift_gyr,
        );
        // PQ15: the season is the date's, asked of the kept atlas.
        let season = self.year_ma.get(&b.address).copied();
        let ask = sse_surface::kept::TileAsk::of_survey(
            &ground,
            key,
            sse_surface::SurveyState::Surveyed,
            season,
        )?
        .coarse(tr.samples);
        // The tile is kept as raw numbers; JSON and base64 only for the reply.
        match sse_surface::kept::tile(&ask).as_ref() {
            Ok(tile) if self.packed => Ok(packed_tile(tile.clone())),
            Ok(tile) => Ok(serde_json::to_value(tile).expect("plain data")),
            Err(r) => Err(format!("{r:?}")),
        }
    }
}

/// PQ15: each world's phase of the year at the asked date (or the system's
/// present), so snow, frost and sea ice are drawn for that season; nothing
/// when no tile is asked.
fn year_phases(
    facts: &Facts,
    system: &Address,
    at_s: i64,
    spec: Option<&SystemSpec>,
    tiles: &[TileRequest],
    seed: &Seed,
) -> BTreeMap<Address, f64> {
    match season_date(at_s, spec) {
        Some(t) if !tiles.is_empty() => {
            crate::orbits::year_mean_anomalies(facts, system, t, Some(seed))
        }
        _ => BTreeMap::new(),
    }
}

fn refusal(tr: &TileRequest, why: String) -> serde_json::Value {
    serde_json::json!({
        "body": tr.body, "face": tr.face, "level": tr.level, "x": tr.x, "y": tr.y,
        "why": why,
    })
}

/// One world's result from a system read (`body_result`): the value at
/// `key` (dotted, as `core.dynamo_now`) in the world's surface record, the
/// same as `resolved_system` gives, working out only what the key needs. A
/// key the heat history never changes reads the envelope before the history;
/// another key of the envelope reads the kept envelope; any other key of
/// the record reads the whole system. Null where the record has no number or
/// yes or no there.
pub(crate) fn body_result(
    ch: &Chronicle,
    seed: &Seed,
    system: &Address,
    body: &str,
    key: &str,
    run: Option<&SystemRun>,
) -> Result<serde_json::Value, Response> {
    let head = key.split('.').next().unwrap_or("");
    let record = if sse_surface::ENVELOPE_FIELDS.contains(&head) {
        let s = sse_surface::settings();
        let Worlds { bodies, .. } = worlds_at(ch, seed, system, None, run, &s)?;
        let Some(b) = bodies.iter().find(|b| b.address.to_string() == body) else {
            return Ok(serde_json::Value::Null);
        };
        let env = if sse_surface::BEFORE_HISTORY.contains(&key) {
            sse_surface::envelope_before(&s, b)
        } else {
            sse_surface::envelope(&s, b)
        };
        serde_json::to_value(env).expect("plain data")
    } else {
        let all = resolved_system(
            ch,
            seed,
            system,
            None,
            &[],
            TileAsk {
                core_steps: true,
                ..TileAsk::default()
            },
            run,
        )?;
        let Some(v) = all
            .surfaces
            .into_iter()
            .find(|v| v.get("address").and_then(|a| a.as_str()) == Some(body))
        else {
            return Ok(serde_json::Value::Null);
        };
        v
    };
    let mut at = &record;
    for part in key.split('.') {
        match at.get(part) {
            Some(v) => at = v,
            None => return Ok(serde_json::Value::Null),
        }
    }
    Ok(match at {
        serde_json::Value::Number(_) | serde_json::Value::Bool(_) => at.clone(),
        _ => serde_json::Value::Null,
    })
}

/// What the kernel works out of a system's worlds and adds to the facts it
/// read: their fields, their inertia, their star's class, and the state of
/// each at the date read. Gives the system's dust, read last.
fn work_out_facts(
    s: &sse_surface::SurfaceSettings,
    seed: &Seed,
    w: &mut Worlds,
    envelopes: &[sse_surface::SurfaceEnvelope],
    run: Option<&SystemRun>,
) -> Option<sse_small::dust::Dust> {
    let Worlds { bodies, facts, .. } = w;
    // MF2: every world with an iron core publishes its field facts from the
    // ledger, unless the record already holds them.
    for (b, e) in bodies.iter().zip(envelopes) {
        if let Some(ff) = sse_surface::core::field_facts(e, b) {
            let row = facts.entry(b.address.clone()).or_default();
            for (k, v) in ff {
                row.entry(k.to_string()).or_insert(f(v));
            }
        }
    }
    // MF3 part 1: a magnetised world's dipole tilt. Nothing predicts it, so
    // it is drawn from the body's address (Rayleigh, spread of the dipolar
    // planets' measured tilts), and said to be.
    for b in bodies.iter() {
        let row = facts.entry(b.address.clone()).or_default();
        let on = row
            .get("body.magnetic_moment")
            .and_then(as_f64)
            .is_some_and(|x| x > 0.0);
        if on && !row.contains_key("field.tilt") {
            row.insert(
                "field.tilt".to_string(),
                f(drawn_tilt_deg(seed, &b.address) * m::PI / 180.0),
            );
            row.insert("field.tilt_grade".to_string(), t("drawn"));
        }
    }
    // Every world's moment of inertia factor (for flattening and
    // precession), unless the record holds a measured one.
    for (b, e) in bodies.iter().zip(envelopes) {
        if let Some(c) = inertia_factor(b, e, s) {
            facts
                .entry(b.address.clone())
                .or_default()
                .entry("body.moment_of_inertia_factor".to_string())
                .or_insert(f(c));
        }
    }
    // TP11: read at another date than the one its facts hold, a system's
    // star and worlds are read there too, not left at the catalogue's values.
    w.aged_to_date(s);
    let Worlds {
        spec,
        bodies,
        facts,
        ..
    } = w;
    // Every star's formal class at the date read (sse_formation::spectral):
    // a label read off its temperature, mass, radius and phase, never read
    // back by physics. Kept facts of the same name (an authored class) win.
    for row in facts.values_mut() {
        if let Some(c) = star_class(row) {
            for (k, v) in [
                ("star.spectral_class", c.code.as_str()),
                ("star.spectral_letter", c.letter.as_str()),
                ("star.luminosity_class", c.luminosity.as_str()),
                ("star.class_family", c.family),
                ("star.class_kind", c.kind.as_str()),
                ("star.class_why", c.why.as_str()),
            ] {
                row.entry(k.to_string()).or_insert(t(v));
            }
        }
    }
    // ND1: what each star's light leaves through, and the colour that makes it.
    crate::star_light::of_stars(facts, spec.as_ref(), seed);
    states(bodies, envelopes, spec.as_ref(), facts);
    // TX3: the system's meteoroid dust, by distance from the star, and
    // what reaches each world. Read after the star is aged to the date.
    let dust = crate::dust::system_dust(run, spec.as_ref(), facts, bodies);
    if let Some(d) = &dust {
        crate::dust::world_facts(d, facts, bodies);
    }
    dust
}

/// The true or false states the engines branch on, as facts of each world
/// (chain triggers design 6.6), read where the engines read them, so the fact
/// is what the physics used and never a second opinion.
fn states(
    bodies: &[sse_surface::Body],
    envelopes: &[sse_surface::SurfaceEnvelope],
    spec: Option<&SystemSpec>,
    facts: &mut Facts,
) {
    for (b, e) in bodies.iter().zip(envelopes) {
        let host = facts
            .get(&b.address)
            .and_then(|r| r.get("orbit.host"))
            .cloned();
        // The rule the body view goes by: the primary, or a companion star.
        let host_is_star = host
            .as_ref()
            .and_then(as_text)
            .and_then(|h| h.parse::<Address>().ok())
            .is_some_and(|h| {
                h.last().kind() == "star" || spec.is_some_and(|s| s.star_address == h.to_string())
            });
        let row = facts.entry(b.address.clone()).or_default();
        let field = row
            .get("body.magnetic_moment")
            .and_then(as_f64)
            .is_some_and(|x| x > 0.0);
        let ground = e.kind != "cloud-deck";
        let locked = e.locked;
        for (k, on) in [
            ("spin.host_locked", locked),
            ("spin.star_locked", locked && host_is_star),
            ("surface.present", ground),
            ("surface.has_sea", ground && b.oceans > 0.0),
            ("field.present", field),
        ] {
            row.insert(k.to_string(), Value::Bool(on));
        }
        match host.filter(|_| locked) {
            Some(h) => row.insert("spin.locked_to".to_string(), h),
            None => row.remove("spin.locked_to"),
        };
    }
}

impl Worlds {
    /// TP11: read at another date than the one its facts hold, a system's
    /// star and worlds are read there too.
    fn aged_to_date(&mut self, s: &sse_surface::SurfaceSettings) {
        let drawn = self.draw.is_some();
        if drawn || (self.shift_gyr != 0.0 && self.source != "formation") {
            if let (Some(sp), Some(then)) = (&self.spec, self.measured_myr) {
                aged_at(
                    &mut self.facts,
                    &self.bodies,
                    sp,
                    (then, self.shift_gyr),
                    &self.star_dates,
                    s,
                    self.draw.as_ref(),
                );
            }
        }
    }
}

/// The date a system's worlds are read at, s: none on the latest there is
/// where nothing ties it to the calendar.
pub(crate) fn dated(w: &Worlds) -> Option<i64> {
    season_date(w.at_s, w.spec.as_ref()).or((w.at_s != i64::MAX).then_some(w.at_s))
}

/// CT2: the facts of a system's stars and worlds as [`resolved_system`]
/// gives them, without its surface records and tiles.
pub(crate) fn facts_worked_out(
    ch: &Chronicle,
    seed: &Seed,
    system: &Address,
    at_s: Option<i64>,
    run: Option<&SystemRun>,
) -> Result<Facts, Response> {
    let sets = crate::world_chains::sets_of(ch, seed, system, at_s, run)?;
    Ok(facts_with(ch, seed, system, at_s, run, &sets)?.0)
}

/// [`facts_worked_out`] with the values in `sets` laid over the record's,
/// and the date they are read at.
pub(crate) fn facts_with(
    ch: &Chronicle,
    seed: &Seed,
    system: &Address,
    at_s: Option<i64>,
    run: Option<&SystemRun>,
    sets: &Sets,
) -> Result<(Facts, i64), Response> {
    let w = worlds_worked_out(ch, seed, system, at_s, run, sets)?;
    let now_s = season_date(w.at_s, w.spec.as_ref()).unwrap_or(w.at_s);
    Ok((w.facts, now_s))
}

fn worlds_worked_out(
    ch: &Chronicle,
    seed: &Seed,
    system: &Address,
    at_s: Option<i64>,
    run: Option<&SystemRun>,
    sets: &Sets,
) -> Result<Worlds, Response> {
    let s = sse_surface::settings();
    let mut w = worlds_with(ch, system, at_s, run, &s, sets)?;
    let envelopes = envelopes_of(&s, &w.bodies);
    work_out_facts(&s, seed, &mut w, &envelopes, run);
    Ok(w)
}

/// What a flow started for one world reads: its system's facts, where each
/// came from, and what its own climate was read with.
pub(crate) struct AsRead {
    pub facts: Facts,
    recorded: Facts,
    evidence: serde_json::Value,
    lit: BTreeMap<&'static str, (f64, SourceLabel)>,
}

impl AsRead {
    /// Where a fact came from: as its record says while it still holds the
    /// recorded value, else worked out.
    pub fn source(&self, of: &Address, field: &str) -> SourceLabel {
        let now = self.facts.get(of).and_then(|r| r.get(field));
        let then = self.recorded.get(of).and_then(|r| r.get(field));
        let e = &self.evidence[of.to_string()][field];
        if now != then || e["by"] == "time.aged" {
            return SourceLabel::Derived;
        }
        match e["evidence"].as_str() {
            Some("catalogued") => SourceLabel::Catalogued,
            Some("resolved") => SourceLabel::Resolved,
            Some("authored" | "narrative") => SourceLabel::Authored,
            Some("authored-impossible") => SourceLabel::AuthoredImpossible,
            _ => SourceLabel::Derived,
        }
    }

    /// What the world's own climate was read with, which a flow is handed
    /// before any fact: they part where the climate reads another.
    pub fn lit(&self, kind: &str) -> Option<(f64, SourceLabel)> {
        self.lit.get(kind).copied()
    }
}

/// `of` as a flow reads it at a date ([`AsRead`]).
pub(crate) fn world_as_read(
    ch: &Chronicle,
    seed: &Seed,
    system: &Address,
    of: &Address,
    at_s: Option<i64>,
    run: Option<&SystemRun>,
) -> Result<AsRead, Response> {
    let sets = crate::world_chains::sets_of(ch, seed, system, at_s, run)?;
    let w = worlds_worked_out(ch, seed, system, at_s, run, &sets)?;
    let mut read = AsRead {
        recorded: ch.state_at(UniverseTime::seconds(w.at_s)).facts,
        evidence: evidence_of(ch, system, w.at_s),
        facts: w.facts,
        lit: BTreeMap::new(),
    };
    let views = sse_core::body::Bodies::of(&read.facts, system);
    let mut lit = BTreeMap::new();
    if let (Some(star), Some(year)) = (views.star_of(of), views.year_of(of)) {
        if let Some(a) = year.num("orbit.semi_major_axis") {
            let source = read.source(&year.address, "orbit.semi_major_axis");
            lit.insert(crate::LIT_FROM, (a, source));
        }
        if let Some(l) = starshine::of(star.row) {
            let l = (l, read.source(&star.address, "star.luminosity"));
            lit.insert("star.luminosity", l);
        }
    }
    if let Some(b) = w.bodies.iter().find(|b| b.address == *of) {
        // The climate's own albedo: the world's where it has one, else the
        // default every world without one is read with.
        let albedo = b.bond_albedo.map_or_else(
            || {
                let default = sse_surface::settings().albedo_default;
                (default, SourceLabel::Assumed)
            },
            |own| (own, read.source(of, "body.albedo")),
        );
        lit.insert("planet.bond_albedo", albedo);
        if let (Some((l, _)), Some((d, _))) = (lit.get("star.luminosity"), lit.get(crate::LIT_FROM))
        {
            let light = sse_physics::warmth::starlight_w_m2(&[(*l, *d)]);
            let tau = b.infrared_depth(sse_physics::warmth::bare_k(light, albedo.0), light);
            lit.insert(
                "atmosphere.infrared_optical_depth",
                (tau, SourceLabel::Derived),
            );
        }
    }
    drop(views);
    read.lit = lit;
    Ok(read)
}

#[allow(clippy::too_many_arguments)]
pub(crate) fn resolved_system(
    ch: &Chronicle,
    seed: &Seed,
    system: &Address,
    at_s: Option<i64>,
    tiles: &[TileRequest],
    ask: TileAsk,
    run: Option<&SystemRun>,
) -> Result<Resolved, Response> {
    if tiles.len() > MAX_TILES {
        return Err(err(
            "too_many_tiles",
            format!("at most {MAX_TILES} tiles per request"),
        ));
    }
    let s = sse_surface::settings();
    let mut w = worlds_at(ch, seed, system, at_s, run, &s)?;
    // PQ0: a read for tiles alone answers with the tiles and refusals only.
    // The full answer below also builds every world's facts and surface
    // record (about 7 MB of reply on the sample Sol) before its first tile.
    // The tiles are the same either way: a tile reads the world's envelope,
    // its siblings' (fresh ice from plumes), its catalogued gases and its
    // distance from the star, all built here exactly as below.
    let envelopes = envelopes_of(&s, &w.bodies);
    let dust = if ask.only {
        w.aged_to_date(&s);
        None
    } else {
        work_out_facts(&s, seed, &mut w, &envelopes, run)
    };
    let Worlds {
        source,
        spec,
        bodies,
        facts,
        at_s,
        shift_gyr,
        sets,
        shines,
        scaled,
        ..
    } = w;
    let season_spec = spec.clone();
    if ask.only {
        let year_ma = year_phases(&facts, system, at_s, spec.as_ref(), tiles, seed);
        let mut out_tiles = vec![];
        let mut refused = vec![];
        for tr in tiles {
            let found = bodies.iter().find(|b| b.address.to_string() == tr.body);
            let at = TileAt {
                s: &s,
                seed,
                facts: &facts,
                bodies: &bodies,
                envelopes: &envelopes,
                shift_gyr,
                year_ma: &year_ma,
                packed: ask.packed,
            };
            match at.tile(tr, found) {
                Ok(tile) => out_tiles.push(tile),
                Err(why) => refused.push(refusal(tr, why)),
            }
        }
        return Ok(Resolved {
            evidence: serde_json::Value::Null,
            source: source.into(),
            at_s: (at_s != i64::MAX).then_some(at_s),
            facts: serde_json::Value::Object(Default::default()),
            spec: None,
            birth_s: None,
            surfaces: vec![],
            tiles: out_tiles,
            refused,
            clouds: vec![],
            dust: None,
        });
    }
    let mut out_tiles = vec![];
    let mut refused = vec![];
    // PQ15: each world's phase of the year on the asked date, so snow, frost
    // and sea ice are drawn for that season.
    let year_ma = year_phases(&facts, system, at_s, season_spec.as_ref(), tiles, seed);
    for tr in tiles {
        let found = bodies.iter().find(|b| b.address.to_string() == tr.body);
        let at = TileAt {
            s: &s,
            seed,
            facts: &facts,
            bodies: &bodies,
            envelopes: &envelopes,
            shift_gyr,
            year_ma: &year_ma,
            packed: ask.packed,
        };
        match at.tile(tr, found) {
            Ok(tile) => out_tiles.push(tile),
            Err(why) => refused.push(refusal(tr, why)),
        }
    }
    let mut evidence = evidence_of(ch, system, at_s);
    crate::world_chains::mark(&mut evidence, &sets);
    starshine::mark(&mut evidence, &shines);
    for (a, (was, why)) in &scaled {
        let said = &mut evidence[a.to_string()]["planet.surface_temperature"];
        said["scaled_by"] = serde_json::json!(why);
        said["was"] = (*was).into();
    }
    let facts_json: serde_json::Map<String, serde_json::Value> = facts
        .iter()
        .map(|(a, r)| {
            (
                a.to_string(),
                serde_json::to_value(r).expect("facts are plain data"),
            )
        })
        .collect();
    Ok(Resolved {
        evidence,
        source: source.into(),
        at_s: (at_s != i64::MAX).then_some(at_s),
        facts: serde_json::Value::Object(facts_json),
        birth_s: spec.as_ref().and_then(birth_s),
        spec: spec.map(|x| serde_json::to_value(x).expect("plain data")),
        // Each world's surface record, with its vapour plumes when it has
        // any (third audit R10: drawn above the limb in True), and how its
        // bare ground weathers (SW1) where something from space reaches it.
        surfaces: bodies
            .iter()
            .zip(&envelopes)
            .map(|(b, e)| {
                let mut v = if ask.core_steps || e.core.is_none() {
                    serde_json::to_value(e).expect("plain data")
                } else {
                    let mut lean = e.clone();
                    if let Some(c) = lean.core.as_mut() {
                        c.steps = vec![];
                    }
                    let mut v = serde_json::to_value(&lean).expect("plain data");
                    if let Some(c) = v.get_mut("core").and_then(|c| c.as_object_mut()) {
                        c.remove("steps");
                    }
                    v
                };
                if let Some(p) = sse_surface::plumes::plumes(b, e, seed) {
                    v["plumes"] = serde_json::to_value(p).expect("plain data");
                }
                if let Some(w) =
                    sse_surface::weathering::weathering(b, e, star_distance_au(&bodies, b))
                        .filter(|w| w.active)
                {
                    v["weathering"] = serde_json::to_value(w).expect("plain data");
                }
                // PQ6b: the data sheet rows its bare ground reads (soil on an
                // airless world, rock under air), for the picture's hue. A
                // world with no ground (a giant) has none.
                if !b.deep_envelope {
                    let airless = b.pressure_bar < sse_surface::weathering::AIR_STOPS_BAR;
                    v["ground"] = serde_json::json!({
                        "airless": airless,
                        "rows": s.ground.for_world(airless),
                        "why": if airless {
                            "with no air to stop micrometeorites, its bare ground is soil they have gardened, matured by space"
                        } else {
                            "its air stops micrometeorites and the star's wind, so its bare ground is unweathered rock"
                        },
                    });
                    if airless {
                        // L5: its lava plains are as dark as mare soil only
                        // as far as its rock holds the mare samples' iron.
                        let feo = sse_surface::stains::rust_iron(b.core_mass_fraction).0;
                        let share = sse_surface::ice_ground::plains_iron_share(&s.ground, feo);
                        v["ground"]["rock_feo"] = serde_json::json!(feo);
                        v["ground"]["plains_iron"] = serde_json::json!(share);
                        v["ground"]["plains_why"] = serde_json::json!(format!(
                            "its rock holds about {:.0}% FeO, so its lava plains reflect {:.0}% of the way from iron-poor highland soil to iron-rich mare soil",
                            100.0 * feo,
                            100.0 * share
                        ));
                    }
                }
                // PQ12: fresh ice settling on it, and from where.
                let fresh = fresh_ice_of(&bodies, &envelopes, b, seed);
                if let Some(fi) = &fresh {
                    v["fresh_ice"] = serde_json::to_value(fi).expect("plain data");
                }
                // IF1: dark dust from its planet's outer moons, where it tells.
                if let Some(d) = outer_dust_of(&facts, &bodies, b).filter(|d| !d.why.is_empty()) {
                    v["outer_dust"] = serde_json::to_value(d).expect("plain data");
                }
                // PQ10a: the energy its host's belts put into its top layer.
                let belt = crate::radiation::belt_power_at(
                    &bodies,
                    &envelopes,
                    b,
                    name_of(&facts, b.address.parent().as_ref()).as_deref(),
                    sse_surface::top_layer::layer_kg_m2(),
                );
                if let Some(p) = &belt {
                    v["radiation"] = serde_json::json!({
                        "belt_w_m2": p.layer_w_m2,
                        "trailing_w_m2": p.trailing_w_m2,
                        "leading_w_m2": p.leading_w_m2,
                        "cold_ions_trailing_kg_m2_s": p.cold_ions_trailing_kg_m2_s,
                        "why": [p.why],
                    });
                }
                // IF2: lines the daily tide cracks in a floating shell.
                if b.pressure_bar < sse_surface::weathering::AIR_STOPS_BAR {
                    let w = belt.as_ref().map(|x| x.layer_w_m2);
                    let p = belt.as_ref().map(|x| x.plasma());
                    if let Some(c) = sse_surface::tide_cracks::of_world(&s, b, e, w, p, seed) {
                        v["tide_cracks"] = serde_json::json!({
                            "rise_m": 3.0 * c.daily.stretch_m,
                            "pull_pa": c.daily.pull_pa * c.daily.peak,
                            "depth_m": c.daily.depth_m,
                            "opens": c.daily.opens,
                            "lines": c.lines(),
                            "stain_m": c.reach_m,
                            "stain_red_share": c.changed,
                            "why": [c.say()],
                        });
                    }
                }
                // IG1: why its bare ground is ice, where it is.
                if let Some(ig) =
                    sse_surface::ice_ground::ice_ground(&s, b, e, star_distance_au(&bodies, b))
                        .filter(|x| x.ice)
                {
                    v["ice_ground"] = serde_json::to_value(ig).expect("plain data");
                    // PQ10a: what its oldest open ice's top layer holds.
                    if b.pressure_bar < sse_surface::weathering::AIR_STOPS_BAR {
                        if let Some(tl) = sse_surface::top_layer::TopLayer::new(
                            &s.top_layer,
                            fresh.as_ref().map_or(0.0, |x| x.kg_m2_s),
                            belt.as_ref().map_or(0.0, |x| x.layer_w_m2),
                        )
                        .map(|t| {
                            t.with_plasma(belt.as_ref().map(|x| sse_surface::top_layer::Plasma {
                                locked: e.locked,
                                ..x.plasma()
                            }))
                        }) {
                            // At the atlas's thousand-year grain, as the
                            // ground it lies on: read at the raw date it moved
                            // at its last digit every clock step, and with it
                            // the world's picture key (KR2c).
                            let t = sse_surface::detail::orbit_epoch_gyr(
                                (b.age_gyr + shift_gyr).max(0.0),
                            ) * 1e9
                                * sse_core::quantity::consts::JULIAN_YEAR;
                            let one = |at: &sse_surface::top_layer::LayerAt| {
                                serde_json::json!({
                                    "shares": {"ice": at.shares[0], "dust": at.shares[1], "red": at.shares[2], "dark": at.shares[3], "sulphur": at.shares[4]},
                                    "reflectance_650_550_450": at.rgb,
                                })
                            };
                            let at = tl.at(t);
                            let mut rec = one(&at);
                            rec["why"] = serde_json::json!([tl.say(&at)]);
                            // PQ10c: a locked moon's two faces.
                            if e.locked && belt.is_some() {
                                rec["trailing"] = one(&tl.at_place(t, Some(1.0)));
                                rec["leading"] = one(&tl.at_place(t, Some(-1.0)));
                            }
                            v["top_layer"] = rec;
                        }
                    }
                }
                // KR2c: a screen keeps a world's picture until this key moves:
                // an edit to one world redraws that world alone. The season is
                // the screen's to add until the grain rows snap it here.
                if ask.picture_keys {
                    if let Some(k) =
                        picture_key(&s, &facts, &bodies, &envelopes, b, seed, shift_gyr, &v)
                    {
                        v["kept"] = serde_json::json!({ "picture": k });
                    }
                }
                // What stains its ground (TRUE4), when this read asks for its
                // tiles: from the atlas's one climate, which those tiles read.
                // It used to come whenever the atlas happened to be in the
                // kernel's cache, so the answer hung on what was asked before
                // (KR2: keeping must never change an answer).
                // L7: a real world whose heights are not loaded yet has its tiles refused, so no stains either.
                if tiles.iter().any(|tr| tr.body == b.address.to_string())
                    && measured_of(facts.get(&b.address)).is_ok()
                {
                    let ground =
                        orbit_ground(&s, &facts, &bodies, &envelopes, b, seed, shift_gyr);
                    if let Ok(g) = ground.as_ref() {
                        let a = &g.atlas;
                        let mut st = sse_surface::stains::stains_of(b, e, a);
                        // IF3: the tiles themselves carry its soot, place by place.
                        if let Some(fa) = a.frozen_air() {
                            st.retain(|x| x.kind != "tholin");
                            v["frozen_air"] = serde_json::json!({
                                "gas": fa.gas,
                                "level_m": fa.level_m,
                                "plain_share": fa.plain_share,
                                "chain": fa.chain,
                                "plain_650_550_450": fa.plain,
                                "frost_650_550_450": fa.land_at(1.0),
                                "belt_650_550_450": fa.land_at(0.0),
                                "why": [fa.say()],
                            });
                        }
                        if !st.is_empty() {
                            v["stains"] = serde_json::to_value(st).expect("plain data");
                        }
                        // The liquid lying on its ground and that liquid's own
                        // optics from the data sheet (sea.rs `optics`: its
                        // absorption, molecular backscatter, deep colour and
                        // index), so every picture of the ground colours a sea
                        // by what it is (Alex 6 Dec, "Liquid may not be
                        // blue!"); what the sheet lacks is named there, and the
                        // picture draws that liquid clear.
                        if let Some(c) = g.climate.as_ref().map(|w| &w.climate.conditions) {
                            if let (Some(name), true) = (c.liquid.as_deref(), c.ocean_fraction > 0.0)
                            {
                                let physics = sse_physics::in_force();
                                let mut sea = crate::sea::optics(physics.sheet(), &s.climate, name);
                                sea["liquid"] = serde_json::json!(name);
                                // TS2: lakes in hollows of a world with no ocean: they leave the rest of its land dry.
                                if b.oceans <= 0.0 {
                                    sea["lakes"] = true.into();
                                }
                                v["sea"] = sea;
                            }
                            // Its sea on record, and none of it liquid: why, in words.
                            if let Some(why) = sse_surface::climate::sea_gone(&s, b, c) {
                                v["sea_gone"] = serde_json::json!(why);
                            }
                        }
                    }
                }
                v
            })
            .collect(),
        tiles: out_tiles,
        refused,
        clouds: if source == "formation" {
            clouds_of(run)
        } else {
            vec![]
        },
        dust: dust.map(|d| serde_json::to_value(d).expect("plain data")),
    })
}

fn evidence_label(e: Evidence) -> &'static str {
    match e {
        Evidence::Catalogued => "catalogued",
        Evidence::Derived => "derived",
        Evidence::Resolved => "resolved",
        Evidence::Authored => "authored",
        Evidence::AuthoredImpossible => "authored-impossible",
        Evidence::Narrative => "narrative",
    }
}

/// Who set each fact under `system` as of `at_s`: address to field to
/// `{evidence, by}` (the evidence label and the setting event's kind), from
/// the last event in fold order that set it.
pub(crate) fn evidence_of(ch: &Chronicle, system: &Address, at_s: i64) -> serde_json::Value {
    let at = UniverseTime::seconds(at_s);
    let mut sel: Vec<&Event> = ch
        .events()
        .iter()
        .filter(|e| e.body.activated_at <= at)
        .collect();
    sel.order_by_key(|e| e.order_key());
    let mut who: BTreeMap<String, BTreeMap<String, serde_json::Value>> = BTreeMap::new();
    for e in sel {
        for (a, fields) in &e.body.payload.set {
            if !system.contains(a) {
                continue;
            }
            let row = who.entry(a.to_string()).or_default();
            let cited = match &e.body.payload.data {
                Some(Value::Map(d)) if e.body.kind == sse_chronicle::kinds::AUTHORED_SET => {
                    match d.get("source") {
                        Some(Value::Text(t)) => Some(t.clone()),
                        _ => None,
                    }
                }
                _ => None,
            };
            let of_sol = crate::sheets::sheet_of(e) == Some(("sse.base-sol", "sol"));
            for k in fields.keys() {
                let mut who = serde_json::json!({"evidence": evidence_label(e.body.evidence), "by": e.body.kind});
                let row_of = of_sol.then(|| crate::sheets::sol_citation(a, k)).flatten();
                if let Some(t) = row_of.or_else(|| cited.clone()) {
                    who["source"] = serde_json::Value::String(t);
                }
                row.insert(k.clone(), who);
            }
        }
        for (a, fields) in &e.body.payload.unset {
            if let Some(row) = who.get_mut(&a.to_string()) {
                for k in fields {
                    row.remove(k);
                }
            }
        }
    }
    serde_json::to_value(who).expect("plain data")
}

/// The systems a state holds (the outermost `sys:*` under the root, at any
/// depth, with facts at or under them), and how many addresses each has.
/// Withdrawn things are left out by whoever read the state.
pub(crate) fn systems_in(st: &sse_chronicle::State, root: &Address) -> BTreeMap<Address, u32> {
    let mut found: BTreeMap<Address, u32> = BTreeMap::new();
    for a in st.facts.keys() {
        if !root.contains(a) || a.segments().len() <= root.segments().len() {
            continue;
        }
        // The outermost `sys` at any depth under the root: a system grown
        // from a drawn star sits at `<root>/halo:…/cell:…/sys:…`.
        let mut chain = vec![a.clone()];
        while let Some(p) = chain.last().and_then(|x| x.parent()) {
            if p.segments().len() <= root.segments().len() {
                break;
            }
            chain.push(p);
        }
        let Some(sys) = chain.into_iter().rev().find(|x| x.last().kind() == "sys") else {
            continue;
        };
        *found.entry(sys).or_insert(0) += 1;
    }
    // A drawn star pinned as another system's slot (GZ13) is that system's
    // place in the galaxy, not a system of the campaign's own.
    found.retain(|sys, _| {
        !matches!(st.get(sys, crate::slot::SLOT_OF).and_then(as_text), Some(of) if of != sys.to_string())
    });
    found
}

/// The systems of a universe (`systems_in`), with where each came from and a name if one is known.
pub(crate) fn systems_of(ch: &Chronicle, root: &Address) -> Vec<serde_json::Value> {
    let mut st = ch.state_at(UniverseTime::seconds(i64::MAX));
    crate::withdraw::drop_withdrawn(&mut st.facts);
    systems_in(&st, root)
        .into_iter()
        .map(|(sys, n)| {
            let adopted = ch.events().iter().find(|e| {
                (e.body.kind == ADOPT_V3 || e.body.kind == ADOPT_FORMATION)
                    && e.body.subject.contains(&sys)
            });
            let source = match adopted.map(|e| e.body.kind.as_str()) {
                Some(ADOPT_V3) => "v3",
                Some(ADOPT_FORMATION) => "formation",
                _ => "facts",
            };
            let name = name_of(&st.facts, Some(&sys));
            serde_json::json!({
                "system": sys.to_string(),
                "source": source,
                "name": name,
                "addresses": n,
                "adopted_event": adopted.map(|e| e.id.hex()),
            })
        })
        .collect()
}

/// `export_chronicle` document format.
pub const EXPORT_FORMAT: &str = "sse.chronicle-export/1";

/// L1d's life view for a fixture world (a body of the chart: `life::body_life`).
pub(crate) fn life_view(name: &str) -> Result<(String, serde_json::Value), Response> {
    let cases = sse_life::scenario::signature_cases();
    let names: Vec<String> = cases.iter().map(|c| c.0.clone()).collect();
    let (n, b, h, o) = cases.into_iter().find(|c| c.0 == name).ok_or_else(|| {
        err(
            "unknown_fixture",
            format!("no life fixture {name}; fixtures: {}", names.join(", ")),
        )
    })?;
    let s = sse_life::signatures::signatures(
        b.as_ref(),
        h.as_ref(),
        &o,
        &sse_life::signatures::SignatureParams::default(),
    );
    let inp = sse_life::sift::HookInputs {
        habitable_until_myr: None,
        o2_fraction: s.o2,
        now_myr: o.age_myr,
    };
    let v = sse_life::sift::view(
        &n,
        b.as_ref(),
        h.as_ref(),
        &s,
        &inp,
        &sse_life::sift::SiftParams::default(),
    );
    Ok((
        format!("fixture:{n}"),
        serde_json::to_value(v).expect("plain data"),
    ))
}

pub(crate) fn hex(b: &[u8]) -> String {
    const D: &[u8; 16] = b"0123456789abcdef";
    let mut s = String::with_capacity(b.len() * 2);
    for x in b {
        s.push(D[(x >> 4) as usize] as char);
        s.push(D[(x & 15) as usize] as char);
    }
    s
}

pub(crate) fn unhex(s: &str) -> Option<Vec<u8>> {
    if !s.len().is_multiple_of(2) {
        return None;
    }
    let v = |c: u8| -> Option<u8> {
        match c {
            b'0'..=b'9' => Some(c - b'0'),
            b'a'..=b'f' => Some(c - b'a' + 10),
            _ => None,
        }
    };
    s.as_bytes()
        .chunks(2)
        .map(|p| Some(v(p[0])? << 4 | v(p[1])?))
        .collect()
}

/// A world's moment of inertia factor C = I/(M R²), by its own make-up
/// (`sse_surface::moment_factor`, BE6f). None for a solid world with no
/// iron core worked out.
pub(crate) fn inertia_factor(
    b: &sse_surface::Body,
    e: &sse_surface::SurfaceEnvelope,
    s: &sse_surface::SurfaceSettings,
) -> Option<f64> {
    if !b.deep_envelope && e.core.is_none() {
        return None;
    }
    Some(sse_surface::moment_factor(&s.core, b)).filter(|c| *c > 0.0)
}

/// Spread of the dipolar planets' dipole tilts, degrees (Earth 9.4,
/// Jupiter 9.6, Ganymede 4; Stevenson 2003, Earth Planet. Sci. Lett. 208, 1).
pub(crate) const TILT_SPREAD_DEG: f64 = 10.0;

/// A keyed Rayleigh draw of a dipole's tilt from the spin axis, degrees.
pub(crate) fn drawn_tilt_deg(seed: &Seed, address: &Address) -> f64 {
    let stream = sse_core::draw::Stream::new("mf3.tilt.v1").expect("stream name");
    let d = sse_core::draw::Draws::new(*seed, address.clone(), stream);
    let u = d.unit(0).clamp(0.0, 1.0 - f64::EPSILON);
    (TILT_SPREAD_DEG * m::sqrt(-2.0 * m::ln(1.0 - u))).min(90.0)
}

/// The stars besides its own that light a world.
pub(crate) fn others_of(c: &sse_surface::Climate) -> &[sse_surface::OtherLight] {
    match c {
        sse_surface::Climate::Star { others, .. } => others,
        sse_surface::Climate::Fixed { .. } => &[],
    }
}

#[cfg(test)]
mod core_share_tests {
    use super::*;

    /// RB8: a rocky world with a mass and a radius says how big its core is.
    #[test]
    fn a_measured_density_gives_the_core_share() {
        let (m, r) = (
            sse_physics::constant_or_base("M_earth").unwrap(),
            sse_physics::constant_or_base("R_earth_mean").unwrap(),
        );
        let earth = core_from_density(m, r, None).unwrap();
        assert!((earth - 0.32).abs() < 0.08, "Earth's core share {earth}");
        let dense = core_from_density(m, 0.95 * r, None).unwrap();
        assert!(dense > earth, "a denser world has more iron: {dense}");
        assert!(core_from_density(m, r, Some(0.1)).is_none(), "wet");
        assert!(core_from_density(0.1 * m, 0.5 * r, None).is_none(), "Mars");
        assert!(core_from_density(m, 1.6 * r, None).is_none(), "puffy");
    }
}
