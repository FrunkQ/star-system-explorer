//! The kernel's side of the one collapse engine (R0,
//! `handover/design/SSE4-one-engine-interface.md`): the level rows the
//! built-in packs declare, the physics plug-ins the kernel registers for
//! them, and the star's record as a `Thing`.

use sse_core::cbor::Value;
use sse_core::Address;
use sse_cosmos::stars::StarSystem;
use sse_resolve::{How, Keep, Levels, Thing};
use std::collections::BTreeMap;
use std::sync::OnceLock;

/// Every physics plug-in a level row may name, and the code that answers it.
/// A row naming anything else fails to load.
pub const PLUGINS: &[(&str, &str)] = &[
    (
        "cosmos.stars.tree",
        "sse_cosmos::star_tree: the luminosity-class count tree under a cell's expected number",
    ),
    (
        "cosmos.stars.orbit",
        "sse_cosmos::stars: a star's place and galactic orbit in closed form",
    ),
    (
        "cosmos.stars.life",
        "sse_cosmos::stars: a star's birth and life from its mass and metals",
    ),
    (
        "surface.vents.heat",
        "sse_surface::vents: a world's active vents from the heat it erupts, each vent's power, plume, floor and life from its own place hash",
    ),
    (
        "surface.craters",
        "sse_surface::impacts: craters from the world's impact history, the listed ones by number and the small ones cell by cell",
    ),
    (
        "surface.landforms",
        "sse_surface::landforms, stamps, regimes: at most one landform a cell of each size class, by the landform table, and the world's own from its interior",
    ),
    (
        "surface.caves",
        "sse_surface::caves: lava tubes from the lava that made them, and the landform table's passages cell by cell",
    ),
    (
        "ground.rocks.golombek",
        "sse_surface::rocks: at most one rock a cell of each size class, from the ground's rock share (Golombek and Rapp 1997), as the renderer draws them",
    ),
];

/// The built-in levels files, in load order.
pub const FILES: &[&str] = &[
    "packs/base-cosmos/levels.json",
    "packs/base-surface/levels.json",
];

/// Every level row the built-in packs declare. A bad row is a build fault,
/// caught by `levels_tests`.
pub fn levels() -> &'static Levels {
    static L: OnceLock<Levels> = OnceLock::new();
    L.get_or_init(|| {
        let texts: Vec<&str> = FILES.iter().map(|f| sse_builtin::text(f)).collect();
        Levels::load(&texts, &|p| PLUGINS.iter().any(|(n, _)| *n == p))
            .unwrap_or_else(|e| panic!("built-in level rows: {e}"))
    })
}

/// The star level's id.
pub const STAR: &str = "star";

/// Whether an address segment is a world: a `body:`, or a `moon:` of one.
pub fn is_world(kind: &str) -> bool {
    kind == "body" || kind == "moon"
}

/// The facts a star keeps: its whole description (read back exactly) and
/// searchable copies of it.
pub fn star_facts(star: &StarSystem) -> BTreeMap<String, Value> {
    let mut f = BTreeMap::new();
    f.insert(
        crate::cosmos::STAR_DESCRIPTION.to_string(),
        Value::Text(serde_json::to_string(star).expect("plain data")),
    );
    f.insert("star.mass_msun".to_string(), Value::Float(star.mass_msun));
    f.insert("star.birth_gyr".to_string(), Value::Float(star.birth_gyr));
    f.insert("star.feh".to_string(), Value::Float(star.feh));
    f.insert(
        "star.companions".to_string(),
        Value::Int(star.companions.len() as i128),
    );
    f
}

/// A star as a Thing of the star level, carrying `facts`.
pub fn star_thing(address: &Address, how: How, facts: BTreeMap<String, Value>) -> Thing {
    let row = levels().get(STAR).expect("the star level is built in");
    let mut t = Thing::stub(address.clone(), STAR, row.key.version);
    t.how = how;
    t.facts = facts;
    t
}

/// The facts that release a star kept by the engine: the `thing.*` lines,
/// written as nulls beside the star's own released facts.
pub fn thing_nulls() -> BTreeMap<String, Value> {
    use sse_resolve::thing::fact;
    [fact::LEVEL, fact::HOW, fact::KEY_VERSION, fact::KEPT_BY]
        .iter()
        .map(|k| (k.to_string(), Value::Null))
        .collect()
}

/// A keep reason by name, for requests.
pub fn reason(name: &str) -> Result<Keep, String> {
    Keep::parse(name).ok_or_else(|| {
        format!(
            "unknown keep reason {name:?}; reasons are {:?}",
            Keep::ALL.iter().map(|k| k.name()).collect::<Vec<_>>()
        )
    })
}

/// The longest authored key, after its `@` (the address grammar, RA).
pub const AUTHORED_KEY_MAX: usize = 48;

/// Check an authored key: `@` then lower-case letters, digits and `-`, at
/// most `AUTHORED_KEY_MAX` long, not starting or ending with `-`.
pub fn authored_key(key: &str) -> Result<&str, String> {
    let slug = key
        .strip_prefix('@')
        .ok_or_else(|| format!("{key:?} is not an authored key (it starts with @)"))?;
    if slug.is_empty() || slug.len() > AUTHORED_KEY_MAX {
        return Err(format!(
            "an authored key is 1 to {AUTHORED_KEY_MAX} characters after @"
        ));
    }
    if !slug
        .bytes()
        .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-')
        || slug.starts_with('-')
        || slug.ends_with('-')
    {
        return Err(format!(
            "{key:?}: an authored key is lower-case letters, digits and inner dashes"
        ));
    }
    Ok(slug)
}
