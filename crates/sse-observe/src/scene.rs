//! Scene building: plain, serialisable data made from state after the data
//! view's filter (H8.1). Views see only this; they never read kernel state.

use crate::known::{covers, except_field, exceptions, gm_only_view, Cover, Landmark, GM_ONLY_VIEW};
use crate::view::{
    effective_view_tagged, Campaign, DataView, Disclosure, Precision, TagMode, Target, UnknownStyle,
};
use serde::{Deserialize, Serialize};
use sse_chronicle::{Chronicle, Evidence, State};
use sse_core::cbor::Value;
use sse_core::math as m;
use sse_core::order::Order as _;
use sse_core::{Address, ContentHash};
use std::collections::{BTreeMap, BTreeSet};

/// The audience with all knowledge: the GM's seat (H8.8).
pub const GM: &str = "gm";

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct SceneFact {
    pub field: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub value: Option<Value>,
    /// A shown range instead of a value (band precision).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub band: Option<(f64, f64)>,
    /// Text shown in place of a value the audience has not been given.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub placeholder: Option<String>,
    /// Honesty marks: `authored`, `impossible`, `fictional`.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub marks: Vec<String>,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct SceneSubject {
    pub address: Address,
    /// The data view applied (`gm` for the GM seat).
    pub view: String,
    pub facts: Vec<SceneFact>,
    pub tags: Vec<String>,
    /// Record notes at or linked to this address that the audience may see
    /// (J1). Left out when none, so scenes without notes hash as before.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub notes: Vec<SceneNote>,
    /// Something undisclosed here (tags design TG5): at least one tag sits
    /// one rung above what the view shows. One neutral marker per object,
    /// however many tags are hidden: no id, colour or count. Tags further
    /// up, and GM-only tags, give nothing.
    #[serde(default, skip_serializing_if = "is_false")]
    pub undisclosed: bool,
}

fn is_false(b: &bool) -> bool {
    !*b
}

/// The authored fact that moves one tag on one object to another tier
/// (`observe.tag_tier.<tag>`, a tier name): the per-object override. It is
/// an `observe.*` field, so no scene shows it.
pub const TAG_TIER_PREFIX: &str = "observe.tag_tier.";

/// A note as a scene shows it.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct SceneNote {
    /// The note's event id, on the GM's scene only: a player's scene never
    /// carries record event ids (record design 8A).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub id: Option<String>,
    pub at_s: i64,
    pub text: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub tags: Vec<String>,
    pub by: String,
    /// Linked addresses beyond this one.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub links: Vec<Address>,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Scene {
    pub audience: String,
    pub scope: Address,
    pub subjects: Vec<SceneSubject>,
}
impl Scene {
    pub fn hash(&self) -> ContentHash {
        ContentHash::of(self).expect("scenes hold no NaN")
    }
}

/// Everything a scene is built from. All read-only.
pub struct SceneInput<'a> {
    pub state: &'a State,
    /// For honesty marks (who set each fact); optional.
    pub chronicle: Option<&'a Chronicle>,
    pub tags: &'a BTreeMap<Address, BTreeSet<String>>,
    /// Fields published downstream of a fictional pack (K5 labels).
    pub fictional: &'a BTreeSet<String>,
    pub disclosure: &'a Disclosure,
    pub views: &'a BTreeMap<String, DataView>,
    pub campaign: &'a Campaign,
    /// The live record notes at the scene's time (`sse_record::notes_at`);
    /// empty for none. Each is shown at every address it names, to the
    /// audiences it is for, where their view shows its tier.
    pub notes: &'a [sse_record::Note],
}

fn sig_round(x: f64, digits: u8) -> f64 {
    if x == 0.0 || !x.is_finite() {
        return x;
    }
    let e = m::floor(m::log10(x.abs())) + 1.0 - digits as f64;
    let p = m::pow(10.0, e);
    m::round(x / p) * p
}

fn num(v: &Value) -> Option<f64> {
    match v {
        Value::Float(f) => Some(*f),
        Value::Int(i) => Some(*i as f64),
        _ => None,
    }
}

fn marks_for(inp: &SceneInput, a: &Address, field: &str) -> Vec<String> {
    let mut out = Vec::new();
    if let Some(c) = inp.chronicle {
        if let Some(e) = c.events().iter().rev().find(|e| {
            e.body
                .payload
                .set
                .get(a)
                .is_some_and(|f| f.contains_key(field))
        }) {
            match e.body.evidence {
                Evidence::Authored => out.push("authored".to_string()),
                Evidence::AuthoredImpossible => out.push("impossible".to_string()),
                _ => {}
            }
        }
    }
    if inp.fictional.contains(field) {
        out.push("fictional".into());
    }
    out
}

/// The GM's own view: every tier, every tag, marks always on.
fn gm_view(d: &Disclosure) -> DataView {
    DataView {
        id: GM.into(),
        label: "Everything".into(),
        show_tiers: d.ladder.rungs.iter().map(|(t, _)| t.clone()).collect(),
        tags: crate::view::TagFilter {
            mode: TagMode::All,
            list: vec![],
        },
        overrides: vec![],
        unknown_style: UnknownStyle::Omit,
        show_honesty: true,
        description: String::new(),
    }
}

/// Facts that say only what the GM did to a thing: who chose a system's place
/// among the stars and whether it suits it, what was written over, what was
/// asked for. Whatever a data view says, they are for the GM alone.
pub const THE_GMS_DOING: [&str; 6] = [
    "galaxy.history_edits",
    "star.authored_over",
    "star.drawn",
    "system.age_impossible",
    "system.star_slot_by",
    "system.star_slot_fits",
];

fn subject(inp: &SceneInput, a: &Address, v: &DataView, audience: &str) -> Option<SceneSubject> {
    let d = inp.disclosure;
    // SV1: GM only means nothing at all, not even a note or a tag.
    if audience != GM && is_gm_only(v, inp.campaign) {
        return None;
    }
    let shown_rank = v.show_tiers.iter().filter_map(|t| d.ladder.rank(t)).max();
    let next_rank = shown_rank.map_or(0, |r| r + 1);
    let secret_rank = d.ladder.rungs.len() - 1;
    let field_override = |f: &str| {
        v.overrides
            .iter()
            .find(|o| o.target == Target::Field(f.into()))
    };
    let mut facts = Vec::new();
    let mut real = 0;
    let told = told_instead(inp, a, audience);
    let say = |f: &String, c: &Cover| SceneFact {
        field: f.clone(),
        value: Some(c.told.clone()),
        band: None,
        placeholder: None,
        marks: Vec::new(),
    };
    for (f, val) in inp.state.facts.get(a).into_iter().flatten() {
        if d.is_internal(f)
            || told.contains_key(f)
            || (audience != GM && THE_GMS_DOING.contains(&f.as_str()))
        {
            continue;
        }
        let tier = d.field_tier(f);
        let ov = field_override(f);
        // SV1: the GM's one-field exception on this thing beats the view.
        let except = match inp.state.get(a, &except_field(audience, f)) {
            Some(Value::Text(t)) if audience != GM => Landmark::parse(t),
            _ => None,
        };
        let precision = ov
            .and_then(|o| o.precision.clone())
            .unwrap_or(Precision::Exact);
        let shown = match (except, ov) {
            (Some(l), _) => l == Landmark::Known,
            (None, Some(o)) if !o.show => false,
            (None, Some(o)) if o.show => true,
            _ => v.show_tiers.iter().any(|t| t == tier),
        } && precision != Precision::Hidden;
        if except == Some(Landmark::HeardOf) {
            let p = d.ladder.placeholder(tier);
            facts.push(SceneFact {
                field: f.clone(),
                value: None,
                band: None,
                placeholder: Some(if p.is_empty() { "kept back" } else { p }.into()),
                marks: Vec::new(),
            });
            continue;
        }
        if except == Some(Landmark::GmOnly) {
            continue;
        }
        let marks = if v.show_honesty {
            marks_for(inp, a, f)
        } else {
            Vec::new()
        };
        if shown {
            real += 1;
            let (value, band) = match (&precision, num(val)) {
                (Precision::Rounded { digits }, Some(x)) => {
                    (Some(Value::Float(sig_round(x, *digits))), None)
                }
                (Precision::Band { step, half_width }, Some(x)) => {
                    let c = m::round(x / step) * step;
                    (None, Some((c - half_width, c + half_width)))
                }
                _ => (Some(val.clone()), None),
            };
            facts.push(SceneFact {
                field: f.clone(),
                value,
                band,
                placeholder: None,
                marks,
            });
        } else if v.unknown_style == UnknownStyle::Placeholder
            && d.ladder.rank(tier) == Some(next_rank)
            && next_rank < secret_rank
            && ov.is_none_or(|o| o.show)
        {
            facts.push(SceneFact {
                field: f.clone(),
                value: None,
                band: None,
                placeholder: Some(d.ladder.placeholder(tier).into()),
                marks: Vec::new(),
            });
        }
    }
    // SV5: what they are told stands where the fact would, with no mark.
    if !told.is_empty() {
        real += told.len();
        facts.extend(told.iter().map(|(f, c)| say(f, c)));
        facts.order_by(|x, y| x.field.cmp(&y.field));
    }
    // Tags: the one redaction point (TG5). A tag sits at a tier exactly as a
    // fact does: its declared tier, or this object's own override.
    let tag_tier = |t: &str| -> &str {
        match inp.state.get(a, &format!("{TAG_TIER_PREFIX}{t}")) {
            Some(Value::Text(x)) if d.ladder.rank(x).is_some() => x.as_str(),
            _ => d.tag_tier(t),
        }
    };
    // The GM's word to this audience about this tag on this thing: told, or
    // kept from them, whatever everyone else knows.
    let tag_told = |t: &str| -> Option<bool> {
        match inp
            .state
            .get(a, &except_field(audience, &format!("tag.{t}")))
        {
            Some(Value::Text(x)) if audience != GM => {
                Landmark::parse(x).map(|l| l == Landmark::Known)
            }
            _ => None,
        }
    };
    // Shown, held back one rung (the marker), or nothing.
    let tag_seen = |t: &String| -> (bool, bool) {
        if let Some(told) = tag_told(t) {
            return (told, false);
        }
        let ov = v
            .overrides
            .iter()
            .find(|o| o.target == Target::Tag(t.clone()));
        if let Some(o) = ov {
            return (o.show, false);
        }
        let listed = match v.tags.mode {
            TagMode::All => true,
            TagMode::None => false,
            TagMode::Listed => v.tags.list.contains(t),
        };
        let tier = tag_tier(t);
        // TG10: who knows this tag on this thing, said by the GM, is the
        // answer: the view's own list of tags does not take it back.
        let said = inp
            .state
            .get(a, &format!("{TAG_TIER_PREFIX}{t}"))
            .is_some_and(|x| matches!(x, Value::Text(x) if d.ladder.rank(x).is_some()));
        let listed = listed || said;
        if v.show_tiers.iter().any(|x| x == tier) {
            return (listed, false);
        }
        let next = v.unknown_style == UnknownStyle::Placeholder
            && d.ladder.rank(tier) == Some(next_rank)
            && next_rank < secret_rank;
        (false, listed && next)
    };
    let mut undisclosed = false;
    let tags: Vec<String> = inp
        .tags
        .get(a)
        .into_iter()
        .flatten()
        .filter(|t| {
            let (shown, held) = tag_seen(t);
            undisclosed |= held;
            shown
        })
        .cloned()
        .collect();
    let notes: Vec<SceneNote> = inp
        .notes
        .iter()
        .filter(|n| n.about(a) && n.visible_to(audience, Some(&v.show_tiers)))
        .map(|n| SceneNote {
            id: (audience == GM).then(|| n.id.clone()),
            at_s: n.at_s,
            text: n.text.clone(),
            // A note's tags pass the same filter as the subject's where the
            // tag has a tier (declared, or this object's override). A tag
            // with no tier anywhere, such as one a seat typed on its own
            // note, goes where the note goes.
            tags: n
                .tags
                .iter()
                .filter(|t| {
                    let tiered = d.tags.contains_key(*t)
                        || tag_told(t).is_some()
                        || inp.state.get(a, &format!("{TAG_TIER_PREFIX}{t}")).is_some();
                    !tiered || tag_seen(t).0
                })
                .cloned()
                .collect(),
            by: n.by.clone(),
            links: n
                .subjects
                .iter()
                .filter(|s| *s != a && !kept_back(inp, s, audience))
                .cloned()
                .collect(),
        })
        .collect();
    // Nothing shown: the audience does not learn the subject exists.
    (real > 0 || !tags.is_empty() || !notes.is_empty()).then(|| SceneSubject {
        address: a.clone(),
        view: v.id.clone(),
        facts,
        tags,
        notes,
        undisclosed,
    })
}

/// SV5: what `audience` is told in place of facts of `a` now, by field. The
/// one answer to "is a cover in force": a player's scene and anything else
/// sent to them puts these in the true values' place. None for the GM.
pub fn told_instead(inp: &SceneInput, a: &Address, audience: &str) -> BTreeMap<String, Cover> {
    if audience == GM {
        return BTreeMap::new();
    }
    covers(inp.state, a, audience)
        .into_iter()
        .filter(|(f, (_, c))| {
            let waits = c.until.as_ref().is_none_or(|u| kept_back(inp, u, audience));
            waits && !inp.disclosure.is_internal(f)
        })
        .map(|(f, (_, c))| (f, c))
        .collect()
}

/// Is `a` kept GM only from `audience`: a note about two things never names
/// the one its reader has not been shown.
fn kept_back(inp: &SceneInput, a: &Address, audience: &str) -> bool {
    if audience == GM {
        return false;
    }
    let id = effective_view_tagged(inp.state, inp.tags, a, audience, inp.campaign);
    id == GM_ONLY_VIEW
        || inp
            .views
            .get(&id)
            .is_some_and(|v| is_gm_only(v, inp.campaign))
}

fn is_gm_only(v: &DataView, c: &Campaign) -> bool {
    let named = c.landmarks.as_ref().and_then(|l| l.gm_only.as_deref());
    v.id == GM_ONLY_VIEW
        || named == Some(v.id.as_str())
        || (v.show_tiers.is_empty() && !v.overrides.iter().any(|o| o.show))
}

/// Build the scene for `audience` over everything at or under `scope`.
/// `audience == "gm"` gives the GM's all-knowledge scene with honesty marks.
/// Subjects come in address order; facts in field order.
pub fn build_scene(inp: &SceneInput, audience: &str, scope: &Address) -> Result<Scene, String> {
    build_scene_through(inp, audience, scope, None)
}

/// As `build_scene`, but with `lens` set every subject is shown through that
/// one data view (the GM looking through a player lens, or a preview of what a
/// view would show), but a thing kept GM only from a player audience stays out.
pub fn build_scene_through(
    inp: &SceneInput,
    audience: &str,
    scope: &Address,
    lens: Option<&str>,
) -> Result<Scene, String> {
    // CN2: a screen playing several roles sees what any of them does.
    if audience.contains(sse_core::access::JOIN) {
        let mut all: BTreeMap<Address, SceneSubject> = BTreeMap::new();
        for who in sse_core::access::members(audience) {
            for s in build_scene_through(inp, who, scope, lens)?.subjects {
                match all.get_mut(&s.address) {
                    Some(had) => also_knows(inp, had, s),
                    None => {
                        all.insert(s.address.clone(), s);
                    }
                }
            }
        }
        // A fact told to one of them by name, on a thing it sees only through
        // another, is told: read for it in the view the thing is seen in.
        if lens.is_none() {
            for (a, had) in &mut all {
                let Some(v) = inp.views.get(&had.view) else {
                    continue;
                };
                for who in sse_core::access::members(audience) {
                    let id = effective_view_tagged(inp.state, inp.tags, a, who, inp.campaign);
                    if id == had.view || exceptions(inp.state, a, who).is_empty() {
                        continue;
                    }
                    if let Some(s) = subject(inp, a, v, who) {
                        also_knows(inp, had, s);
                    }
                }
            }
        }
        return Ok(Scene {
            audience: audience.into(),
            scope: scope.clone(),
            subjects: all.into_values().collect(),
        });
    }
    let gm = gm_view(inp.disclosure);
    let hidden = gm_only_view();
    let forced = match lens {
        Some(id) => Some(
            inp.views
                .get(id)
                .ok_or_else(|| format!("data view {id:?} is not defined"))?,
        ),
        None => None,
    };
    let mut subjects = Vec::new();
    // Every address with facts, plus any a note names (an actor or place
    // known only from the record).
    let mut addrs: BTreeSet<&Address> = inp.state.facts.keys().collect();
    addrs.extend(inp.notes.iter().flat_map(|n| n.subjects.iter()));
    for a in addrs.into_iter().filter(|a| scope.contains(a)) {
        let v = if audience == GM {
            forced.unwrap_or(&gm)
        } else {
            let id = effective_view_tagged(inp.state, inp.tags, a, audience, inp.campaign);
            let own = match inp.views.get(&id) {
                Some(v) => v,
                None if id == GM_ONLY_VIEW => &hidden,
                None => return Err(format!("{a}: data view {id:?} is not defined")),
            };
            // A lens changes how a thing an audience knows is shown, never
            // whether it is known: what the GM keeps back stays back.
            match forced {
                Some(f) if !is_gm_only(own, inp.campaign) => f,
                _ => own,
            }
        };
        subjects.extend(subject(inp, a, v, audience));
    }
    Ok(Scene {
        audience: audience.into(),
        scope: scope.clone(),
        subjects,
    })
}

/// Adds to `had`, one audience's knowledge of a thing, what another knows of
/// it. Of one fact told two ways the fuller telling stays: the true value, then
/// a value (what they are told instead), then a range, then a placeholder.
fn also_knows(inp: &SceneInput, had: &mut SceneSubject, more: SceneSubject) {
    let truth = inp.state.facts.get(&had.address);
    let fuller = |f: &SceneFact| match (&f.value, f.band) {
        (Some(v), _) if truth.and_then(|t| t.get(&f.field)) == Some(v) => 3,
        (Some(_), _) => 2,
        (None, Some(_)) => 1,
        (None, None) => 0,
    };
    let tiers = |id: &str| inp.views.get(id).map_or(0, |v| v.show_tiers.len());
    if tiers(&more.view) > tiers(&had.view) {
        had.view = more.view;
    }
    for f in more.facts {
        match had.facts.iter_mut().find(|x| x.field == f.field) {
            Some(x) if fuller(&f) > fuller(x) => *x = f,
            Some(_) => {}
            None => had.facts.push(f),
        }
    }
    had.facts.order_by(|x, y| x.field.cmp(&y.field));
    // The marker stands only where every role that knows the thing has it.
    had.undisclosed &= more.undisclosed;
    let tags: BTreeSet<String> = had.tags.drain(..).chain(more.tags).collect();
    had.tags = tags.into_iter().collect();
    for n in more.notes {
        let same = |x: &&mut SceneNote| x.at_s == n.at_s && x.by == n.by && x.text == n.text;
        match had.notes.iter_mut().find(same) {
            Some(x) => {
                x.tags.extend(
                    n.tags
                        .into_iter()
                        .filter(|t| !x.tags.contains(t))
                        .collect::<Vec<_>>(),
                );
                x.links.extend(
                    n.links
                        .into_iter()
                        .filter(|a| !x.links.contains(a))
                        .collect::<Vec<_>>(),
                );
            }
            None => had.notes.push(n),
        }
    }
    had.notes.order_by_key(|n| n.at_s);
}

/// What changed between two scenes (the payload of a `subscribe` stream).
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct SceneDelta {
    pub upsert: Vec<SceneSubject>,
    pub remove: Vec<Address>,
}

pub fn diff(old: &Scene, new: &Scene) -> SceneDelta {
    let o: BTreeMap<&Address, &SceneSubject> =
        old.subjects.iter().map(|s| (&s.address, s)).collect();
    let n: BTreeMap<&Address, &SceneSubject> =
        new.subjects.iter().map(|s| (&s.address, s)).collect();
    SceneDelta {
        upsert: n
            .iter()
            .filter(|(a, s)| o.get(*a) != Some(*s))
            .map(|(_, s)| (*s).clone())
            .collect(),
        remove: o
            .keys()
            .filter(|a| !n.contains_key(*a))
            .map(|a| (*a).clone())
            .collect(),
    }
}
