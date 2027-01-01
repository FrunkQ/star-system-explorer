//! TG6: what a V3 tag was, and what it becomes (tags design section 6).
//!
//! Tags are labels in SSE4 and never feed physics. A tag V3's engine made
//! (physics, runtime, inherited) is not imported: SSE4 works the same thing
//! out. A tag a GM set, and a rule hook V3 rolled (ruling 3: a campaign in play
//! keeps its rolls), becomes `tag.<id>` on the thing. A hand-set tag in a
//! physics namespace was V3's override of the physics; it becomes a GM note,
//! never fake physics.

use serde::Deserialize;
use serde_json::{Map, Value as Json};
use std::collections::BTreeMap;
use std::sync::OnceLock;

#[derive(Deserialize)]
struct Table {
    engine_namespaces: BTreeMap<String, String>,
    runtime_keys: Vec<String>,
    world_resource_namespace: String,
    note_keys: Vec<String>,
    shipped_categories: BTreeMap<String, crate::TagGroup>,
}

/// The tag categories V3 ships, by id: what one is called and its colour.
pub fn shipped_categories() -> BTreeMap<String, crate::TagGroup> {
    table().shipped_categories.clone()
}

fn table() -> &'static Table {
    static T: OnceLock<Table> = OnceLock::new();
    T.get_or_init(|| {
        sse_core::json::from_text(include_str!("../v3-tags.json")).expect("v3-tags.json parses")
    })
}

/// What one V3 tag becomes.
#[derive(Clone, Debug, PartialEq)]
pub enum Fate {
    /// `tag.<id>` on the thing; `hidden` when players must not see it.
    Tag {
        id: String,
        hidden: bool,
        anonymous: bool,
        value_dropped: bool,
    },
    /// A GM-only note with this text (V3 overrides, hub links).
    Note(String),
    /// Not imported, with the report line saying why.
    Dropped(&'static str),
}

fn namespace(key: &str) -> &str {
    key.split('/').next().unwrap_or(key)
}

/// The provenance a namespace (or exact key) declares: the GM's own tag
/// categories first, then V3's engine table.
fn provenance<'a>(key: &str, categories: &'a BTreeMap<String, String>) -> Option<&'a str>
where
    'static: 'a,
{
    let t = table();
    let ns = namespace(key);
    categories
        .get(key)
        .or_else(|| categories.get(ns))
        .map(String::as_str)
        .or_else(|| {
            t.engine_namespaces
                .get(key)
                .or_else(|| t.engine_namespaces.get(ns))
                .map(String::as_str)
        })
}

/// V3's tag key as an SSE4 tag id: `ns/slug` to `ns.slug`, lower case.
pub fn tag_id(key: &str) -> String {
    let mut s = String::with_capacity(key.len());
    for c in key.trim().chars().flat_map(char::to_lowercase) {
        match c {
            '/' => s.push('.'),
            c if c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_' => s.push(c),
            _ => s.push('-'),
        }
    }
    s
}

/// Decide one tag. `categories` maps a GM category id to its declared
/// provenance (`physics`, `rule`, `authored`, ...).
pub fn fate(
    t: &Map<String, Json>,
    on_construct: bool,
    categories: &BTreeMap<String, String>,
) -> Fate {
    let tbl = table();
    let Some(key) = t
        .get("key")
        .and_then(Json::as_str)
        .filter(|k| !k.is_empty())
    else {
        return Fate::Dropped("tag with no key");
    };
    let flag = |k: &str| t.get(k).and_then(Json::as_bool) == Some(true);
    let origin = t.get("origin").and_then(Json::as_str);
    let source = t.get("source").and_then(Json::as_str).unwrap_or("");
    // V3's tagOrigin order (tags design 6.1).
    let kind: &str = if let Some(o) = origin {
        o
    } else if flag("derived") {
        "derived"
    } else if flag("inherited") {
        "inherited"
    } else if flag("manual") || flag("coi") {
        "manual"
    } else if source.starts_with("rule:") {
        "rule"
    } else {
        match provenance(key, categories) {
            Some("physics") => "physics",
            Some("authored")
                if tbl.engine_namespaces.contains_key(key)
                    || tbl.engine_namespaces.contains_key(namespace(key)) =>
            {
                "provenance"
            }
            Some(p) => p,
            None => "authored",
        }
    };
    let ns = namespace(key);
    let physics_ns = matches!(provenance(key, &BTreeMap::new()), Some("physics"));
    let value = t
        .get("value")
        .and_then(Json::as_str)
        .filter(|v| !v.is_empty());
    let disclosure = t.get("disclosure").and_then(Json::as_str);
    let hidden = flag("secret") || disclosure == Some("hidden");
    let anonymous = disclosure == Some("anonymous");
    let keep = || Fate::Tag {
        id: tag_id(key),
        hidden: hidden || anonymous,
        anonymous,
        value_dropped: value.is_some(),
    };
    if tbl.note_keys.iter().any(|k| k == key) {
        return Fate::Note(match value {
            Some(v) => format!("V3 {key}: {v}"),
            None => format!("V3 {key}"),
        });
    }
    match kind {
        "physics" | "derived" if flag("override") => override_note(key, value),
        "physics" => Fate::Dropped("physics tag (SSE4 derives it)"),
        "derived" => Fate::Dropped("runtime tag (SSE4 reads it from state)"),
        "inherited" => Fate::Dropped("inherited from hardware"),
        "provenance" => Fate::Dropped("provenance tag (SSE4 keeps provenance as evidence)"),
        _ if tbl.runtime_keys.iter().any(|k| k == key) => {
            Fate::Dropped("runtime tag (SSE4 reads it from state)")
        }
        "rule" if ns == tbl.world_resource_namespace && !on_construct => {
            Fate::Dropped("resource label on a world (SSE4 derives resources from makeup)")
        }
        "rule" => keep(),
        // A hand-set tag where V3's engine owns the namespace: V3's override.
        _ if physics_ns => override_note(key, value),
        _ => keep(),
    }
}

fn override_note(key: &str, value: Option<&str>) -> Fate {
    Fate::Note(match value {
        Some(v) => format!("V3 override: {key} = {v}"),
        None => format!("V3 override: {key}"),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tag(j: Json) -> Map<String, Json> {
        j.as_object().unwrap().clone()
    }
    fn f(j: Json) -> Fate {
        fate(&tag(j), false, &BTreeMap::new())
    }

    #[test]
    fn v3_0_tags_without_origin_are_read_by_v3s_own_rule() {
        // The three shapes in Alex's real saves (1,491 tags, 7 Dec 2026).
        assert!(matches!(
            f(serde_json::json!({"key": "orbit/tidally-locked"})),
            Fate::Dropped(_)
        ));
        assert!(matches!(
            f(serde_json::json!({"key": "orbit/spin-orbit-resonance", "value": "3:2"})),
            Fate::Dropped(_)
        ));
        assert!(matches!(
            f(serde_json::json!({"key": "resource/platinum-group", "source": "rule:d1"})),
            Fate::Dropped(_)
        ));
    }

    #[test]
    fn gm_tags_and_hooks_are_kept_as_labels() {
        assert_eq!(
            f(serde_json::json!({"key": "purpose/mining", "manual": true})),
            Fate::Tag {
                id: "purpose.mining".into(),
                hidden: false,
                anonymous: false,
                value_dropped: false
            }
        );
        assert_eq!(
            f(serde_json::json!({"key": "frontier/fuel-depot", "source": "rule:f2"})),
            Fate::Tag {
                id: "frontier.fuel-depot".into(),
                hidden: false,
                anonymous: false,
                value_dropped: false
            }
        );
        // A resource on a ship is cargo the GM set, not physics.
        assert!(matches!(
            fate(
                &tag(serde_json::json!({"key": "resource/water", "source": "rule:x"})),
                true,
                &BTreeMap::new()
            ),
            Fate::Tag { .. }
        ));
        assert_eq!(
            f(serde_json::json!({"key": "owner/syndicate", "coi": true, "disclosure": "hidden"})),
            Fate::Tag {
                id: "owner.syndicate".into(),
                hidden: true,
                anonymous: false,
                value_dropped: false
            }
        );
        assert_eq!(
            f(
                serde_json::json!({"key": "intrigue/legend", "origin": "authored", "disclosure": "anonymous"})
            ),
            Fate::Tag {
                id: "intrigue.legend".into(),
                hidden: true,
                anonymous: true,
                value_dropped: false
            }
        );
    }

    #[test]
    fn engine_and_runtime_tags_are_dropped_and_overrides_become_notes() {
        assert!(matches!(
            f(serde_json::json!({"key": "status/adrift", "coi": true, "derived": true})),
            Fate::Dropped(_)
        ));
        assert!(matches!(
            f(serde_json::json!({"key": "drive/jump", "inherited": true})),
            Fate::Dropped(_)
        ));
        assert!(matches!(
            f(serde_json::json!({"key": "spin/axis-inferred"})),
            Fate::Dropped(_)
        ));
        assert_eq!(
            f(serde_json::json!({"key": "geology/volcanic-tidal", "manual": true})),
            Fate::Note("V3 override: geology/volcanic-tidal".into())
        );
        assert_eq!(
            f(
                serde_json::json!({"key": "structure/cloud-deck", "origin": "physics", "override": true})
            ),
            Fate::Note("V3 override: structure/cloud-deck".into())
        );
        assert_eq!(
            f(
                serde_json::json!({"key": "origin/hub", "value": "https://explorers.starsystemx.com/x"})
            ),
            Fate::Note("V3 origin/hub: https://explorers.starsystemx.com/x".into())
        );
    }
}
