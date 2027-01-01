//! One-way importer for Star System Explorer 3 saves (build plan P3).
//!
//! The rule that decides every field (docs/v3-save-fields.md): V4 stores
//! authored facts only. V3 wrote many derived values into its saves; the
//! importer never takes those as truth. It recomputes what the first-wave
//! atoms can and lists every difference in the report, and it names every
//! derived field it saw but could not yet compare. Nothing is dropped
//! silently: a field the importer does not know is kept as an authored
//! `v3.<name>` fact and listed as unclassified.
#![forbid(unsafe_code)]

mod classify;
#[cfg(feature = "reconstruct")]
pub mod reconstruct;
mod structures;
pub mod tags;

use classify::{body_class, starmap_class, system_class, Class};
use serde::Serialize;
use serde_json::{Map, Value as Json};
use sse_chronicle::{
    kinds, Chronicle, Event, EventBody, Evidence, Payload, Publisher, SessionStamp, UniverseTime,
};
use sse_core::math as m;
use sse_core::quantity::consts::{AU, G};
use sse_core::slug;
use sse_core::{Address, ContentHash};
use std::collections::{BTreeMap, BTreeSet};
use std::fmt;

pub const IMPORTER_VERSION: &str = "0.3.0";
pub const REPORT_FORMAT: &str = "sse.v3-import-report/2";

#[derive(Clone, Debug, PartialEq)]
pub struct ImportError(pub String);
impl fmt::Display for ImportError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}
impl std::error::Error for ImportError {}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Fact {
    pub value: Json,
    pub evidence: Evidence,
}

/// One derived V3 value recomputed by V4.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Difference {
    pub address: String,
    pub name: String,
    pub field: String,
    pub v3: f64,
    pub v4: f64,
    /// |v4 - v3| / |v3|.
    pub relative: f64,
    pub tolerance: f64,
    pub within: bool,
    /// The V4 atom that produced `v4`.
    pub via: String,
}

#[derive(Clone, Debug, PartialEq, Serialize, Default)]
pub struct Counts {
    pub systems: u32,
    pub bodies: u32,
    pub barycentres: u32,
    pub constructs: u32,
    pub facts: u32,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Report {
    pub format: String,
    pub importer_version: String,
    /// "starmap" or "system".
    pub source_kind: String,
    pub v3_app_version: Option<String>,
    pub bundle_format: Option<i64>,
    pub counts: Counts,
    /// Every compared derived value, in address order.
    pub differences: Vec<Difference>,
    /// Derived V3 fields seen and not imported, by name, with how often.
    pub derived_not_compared: BTreeMap<String, u32>,
    /// Presentation fields, for view settings, not the chronicle.
    pub presentation: BTreeMap<String, u32>,
    /// V3 bookkeeping read and ignored.
    pub dropped: BTreeMap<String, u32>,
    /// Fields the importer does not know: kept as authored `v3.<name>`.
    pub unclassified: BTreeMap<String, u32>,
    /// Addresses carrying V3 overrides or anomalies (authored-impossible).
    pub honesty_marks: Vec<String>,
    pub warnings: Vec<String>,
    /// How each V3 barycentre was mapped onto the hierarchy when the save was
    /// adopted (the kernel's `adopt` fills it; BC1: no barycentre objects).
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub barycentres_mapped: Vec<String>,
    /// Hash of the chronicle state the import produces.
    pub state_hash: String,
    /// The file's fingerprint (content hash of its text), kept on every system
    /// as `import.v3.source` so the same file is not imported twice.
    pub source: String,
    /// The starmap's own title and about, for a new campaign.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub campaign: Option<Campaign>,
    /// Each V3 system id and the address it was given.
    pub systems_keyed: Vec<(String, String)>,
    /// What arrived as live, editable content, by kind, with how many.
    pub carried: BTreeMap<String, u32>,
    /// What SSE4 has no home for yet, by kind, with how many: kept parked as
    /// `v3.*` so a later import can move it, never dropped silently.
    pub not_carried: BTreeMap<String, u32>,
    /// What became of each V3 tag, by outcome.
    pub tags: BTreeMap<String, u32>,
    /// Things in the save that were not brought across at all, each by name:
    /// V3 ships and stations (until ship import is built) and rings that V4's
    /// ring cannot take as they are. Shown to the user on import, so nothing
    /// in their file vanishes without a word.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub left_out: Vec<LeftOut>,
}

/// One thing in a V3 save that the import leaves out, and why.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct LeftOut {
    /// "ship", "station" or "ring".
    pub kind: String,
    /// Its name in the save (its V3 id when it has none).
    pub name: String,
    /// The system it was in, by name.
    pub system: String,
    /// Why, in words a GM reads.
    pub why: String,
}

impl Report {
    pub fn to_json(&self) -> String {
        serde_json::to_string_pretty(self).expect("report serialises") + "\n"
    }
    pub fn differences_outside_tolerance(&self) -> usize {
        self.differences.iter().filter(|d| !d.within).count()
    }
}

/// Who may read an imported note.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Audience {
    /// The GM only (V3 `gmNotes`, a player-hidden description, anything on a
    /// hidden object).
    Gm,
    /// Every seat (V3 sent it to players).
    Everyone,
}

/// A V3 gas name in the fact name grammar (lower case letters, digits,
/// `_` and `-`): "Noble gases" is `noble_gases`.
fn gas_key(g: &str) -> String {
    let mut out = String::new();
    for c in g.trim().chars() {
        match c.to_ascii_lowercase() {
            c @ ('a'..='z' | '0'..='9' | '-') => out.push(c),
            _ if !out.ends_with('_') => out.push('_'),
            _ => {}
        }
    }
    out.trim_matches('_').to_string()
}

/// A place's description every reader may see (V3 `description`).
pub const DESCRIPTION: &str = "description";
/// The notes on a place every reader may see (V3 `notes`, not hidden).
pub const PUBLIC_NOTES: &str = "description.notes";

/// A GM-only note for the campaign record (sse-record), written on adopt.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Note {
    pub address: String,
    pub text: String,
    pub audience: Audience,
    /// `description`, `notes`, `gm-notes`, `v3-override`, `ai-prompt`, ...
    pub tags: Vec<String>,
}

/// A V3 starmap route, for the record as a link between two systems.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Route {
    /// The link's stable key (from the V3 route id).
    pub key: String,
    pub a: String,
    pub b: String,
    pub name: String,
    /// V3 line style (`solid`, `dashed`): presentation, kept on the link.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub style: Option<String>,
}

/// A credit for the campaign file (`workspace.credits`): a system's author,
/// or whose pasted work came into the map.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Credit {
    /// `system` or `content`.
    pub kind: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub creator: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub site: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub contact: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub version: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub created: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub added: Option<String>,
    pub subjects: Vec<String>,
    #[serde(skip_serializing_if = "Json::is_null")]
    pub chain: Json,
}

/// What the import puts in the campaign record and file, beside the facts.
#[derive(Clone, Debug, PartialEq, Serialize, Default)]
pub struct Record {
    pub notes: Vec<Note>,
    pub routes: Vec<Route>,
    /// Things players must not see at all (V3 `object_playerhidden`).
    pub hidden: Vec<String>,
    /// One field of a thing players must not see: (address, field), such as
    /// a secret tag `tag.owner.syndicate`.
    pub hidden_fields: Vec<(String, String)>,
    /// Tags the import puts on things, for the campaign's own declarations:
    /// id to label.
    pub tags_declared: BTreeMap<String, String>,
    /// The colour V3 gave a tag of its own, by the tag's id: "#rrggbb".
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub tag_colours: BTreeMap<String, String>,
    /// V3's tag categories that a tag here belongs to: id to what V3 called
    /// it and its colour, the default of every tag in it.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub tag_groups: BTreeMap<String, TagGroup>,
    pub credits: Vec<Credit>,
}

/// A V3 tag category, as a tag group of the campaign's own.
#[derive(Clone, Debug, PartialEq, Serialize, serde::Deserialize, Default)]
pub struct TagGroup {
    pub label: String,
    pub colour: Option<String>,
}

/// A colour as V3 wrote it, as "#rrggbb"; `None` where it is not one.
fn colour(v: Option<&Json>) -> Option<String> {
    let c = v?.as_str()?.trim().to_ascii_lowercase();
    let hex = c.strip_prefix('#')?;
    if !hex.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    match hex.len() {
        3 => Some(hex.chars().fold("#".into(), |s, x| format!("{s}{x}{x}"))),
        6 => Some(c),
        _ => None,
    }
}

/// The V3 campaign a starmap was: shown as the campaign's title and about
/// when it is the first file into a new campaign.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Campaign {
    pub id: Option<String>,
    pub name: Option<String>,
    pub description: Option<String>,
}

pub struct Import {
    pub universe: Address,
    pub facts: BTreeMap<Address, BTreeMap<String, Fact>>,
    pub record: Record,
    pub report: Report,
}

impl Import {
    /// The import as plain JSON: `{universe, facts, report}`, facts keyed by
    /// address. This is the body of the kernel's `v3_imported` response
    /// (without `reconstructed`), and what the converter's browser module
    /// returns, built here once so the two cannot drift.
    pub fn to_value(&self) -> Json {
        let facts: Map<String, Json> = self
            .facts
            .iter()
            .map(|(a, f)| (a.to_string(), serde_json::to_value(f).expect("plain data")))
            .collect();
        serde_json::json!({
            "universe": self.universe.to_string(),
            "facts": Json::Object(facts),
            "record": serde_json::to_value(&self.record).expect("plain data"),
            "report": serde_json::to_value(&self.report).expect("plain data"),
        })
    }

    /// Authored events for the chronicle: one per address and evidence class,
    /// in address order, all at the universe origin.
    pub fn events(&self) -> Vec<Event> {
        let mut out = Vec::new();
        let mut stamp = 0u64;
        for (a, fields) in &self.facts {
            for ev in [
                Evidence::Catalogued,
                Evidence::Authored,
                Evidence::AuthoredImpossible,
            ] {
                let set: BTreeMap<String, sse_core::cbor::Value> = fields
                    .iter()
                    .filter(|(_, f)| f.evidence == ev)
                    .map(|(k, f)| (k.clone(), to_value(&f.value)))
                    .collect();
                if set.is_empty() {
                    continue;
                }
                stamp += 1;
                let mut s = BTreeMap::new();
                s.insert(a.clone(), set);
                out.push(
                    Event::new(EventBody {
                        kind: kinds::AUTHORED_SET.into(),
                        subject: vec![a.clone()],
                        occurred_at: UniverseTime::ORIGIN,
                        activated_at: UniverseTime::ORIGIN,
                        recognised_at: SessionStamp(stamp),
                        causes: vec![],
                        payload: Payload {
                            set: s,
                            ..Default::default()
                        },
                        evidence: ev,
                        publisher: Publisher::new("sse.import-v3", "importer", IMPORTER_VERSION),
                    })
                    .expect("import events are well formed"),
                );
            }
        }
        out
    }

    pub fn chronicle(&self) -> Chronicle {
        let mut c = Chronicle::new();
        for e in self.events() {
            c.append(e).expect("import events append in order");
        }
        c
    }

    pub fn state_hash(&self) -> ContentHash {
        self.chronicle()
            .state_at(UniverseTime::seconds(i64::MAX))
            .hash()
    }
}

fn to_value(j: &Json) -> sse_core::cbor::Value {
    serde_json::from_value(j.clone()).expect("JSON from a parsed file has no NaN")
}

/// Import a V3 `starmap.json` or `system.json` (the plain JSON save, or the
/// file of that name inside a `.sse.zip`). `universe_id` names the V4 universe.
pub fn import_json(text: &str, universe_id: &str) -> Result<Import, ImportError> {
    import_into(text, universe_id, &BTreeSet::new())
}

/// [`import_json`] into a campaign that already holds the system keys in
/// `taken` (the key after `sys:@`): a clash takes `-2`, `-3`, ... so several
/// V3 files share one campaign.
pub fn import_into(
    text: &str,
    universe_id: &str,
    taken: &BTreeSet<String>,
) -> Result<Import, ImportError> {
    let root: Json =
        sse_core::json::value(text).map_err(|e| ImportError(format!("not JSON: {e}")))?;
    let obj = root
        .as_object()
        .ok_or_else(|| ImportError("a V3 save is a JSON object".into()))?;
    let universe = Address::universe(universe_id)
        .map_err(|e| ImportError(format!("universe id {universe_id:?}: {e}")))?;
    let mut im = Importer::new(universe.clone());
    im.taken = taken.clone();
    im.report.source = ContentHash::of_bytes(text.as_bytes()).hex();
    let source_kind = if obj.contains_key("systems") {
        im.starmap(obj)?;
        "starmap"
    } else if obj.contains_key("nodes") {
        im.system(&universe, 0, obj, None)?;
        "system"
    } else {
        return Err(ImportError(
            "neither a starmap (no \"systems\") nor a system (no \"nodes\")".into(),
        ));
    };
    let bundle_format = match obj.get("bundleFormat") {
        None => None,
        Some(v) => match v.as_i64() {
            Some(n) => Some(n),
            None => return Err(ImportError("bundleFormat is not an integer".into())),
        },
    };
    let mut report = im.report;
    report.source_kind = source_kind.into();
    report.bundle_format = bundle_format;
    report.v3_app_version = obj
        .get("appVersion")
        .and_then(Json::as_str)
        .map(str::to_owned);
    for c in &mut im.record.credits {
        for s in &mut c.subjects {
            if let Some(id) = s.strip_prefix("v3:") {
                if let Some(a) = im.node_ids.get(id) {
                    *s = a.to_string();
                }
            }
        }
    }
    report.counts.facts = im.facts.values().map(|f| f.len() as u32).sum();
    let mut out = Import {
        universe,
        facts: im.facts,
        record: im.record,
        report,
    };
    out.report.state_hash = out.state_hash().hex();
    Ok(out)
}

struct Importer {
    universe: Address,
    facts: BTreeMap<Address, BTreeMap<String, Fact>>,
    record: Record,
    report: Report,
    /// System keys already used in the campaign, and by this file.
    taken: BTreeSet<String>,
    /// The GM's tag categories: id to declared provenance.
    categories: BTreeMap<String, String>,
    /// Tag labels the GM's categories give: key to label.
    tag_labels: BTreeMap<String, String>,
    /// The colours they give, by tag id, and the categories themselves, by
    /// group id: each goes with the first tag that is kept.
    tag_colours: BTreeMap<String, String>,
    tag_groups: BTreeMap<String, TagGroup>,
    /// V3 starmap system ids (and inner system ids) to their addresses.
    system_ids: BTreeMap<String, Address>,
    /// Traveller subsectors: id to sector name.
    subsectors: BTreeMap<String, String>,
    /// V3 node ids to their addresses (first wins), for credits.
    node_ids: BTreeMap<String, Address>,
}

fn bump(m: &mut BTreeMap<String, u32>, k: &str) {
    *m.entry(k.to_owned()).or_insert(0) += 1;
}

fn num(o: &Map<String, Json>, k: &str) -> Option<f64> {
    o.get(k).and_then(Json::as_f64)
}

impl Importer {
    fn new(universe: Address) -> Self {
        Importer {
            universe,
            facts: BTreeMap::new(),
            record: Record::default(),
            taken: BTreeSet::new(),
            categories: BTreeMap::new(),
            tag_labels: BTreeMap::new(),
            tag_colours: BTreeMap::new(),
            tag_groups: tags::shipped_categories(),
            system_ids: BTreeMap::new(),
            subsectors: BTreeMap::new(),
            node_ids: BTreeMap::new(),
            report: Report {
                format: REPORT_FORMAT.into(),
                importer_version: IMPORTER_VERSION.into(),
                source_kind: String::new(),
                v3_app_version: None,
                bundle_format: None,
                counts: Counts::default(),
                differences: vec![],
                derived_not_compared: BTreeMap::new(),
                presentation: BTreeMap::new(),
                dropped: BTreeMap::new(),
                unclassified: BTreeMap::new(),
                honesty_marks: vec![],
                warnings: vec![],
                barycentres_mapped: vec![],
                state_hash: String::new(),
                source: String::new(),
                campaign: None,
                systems_keyed: vec![],
                carried: BTreeMap::new(),
                not_carried: BTreeMap::new(),
                tags: BTreeMap::new(),
                left_out: vec![],
            },
        }
    }

    fn set(&mut self, a: &Address, field: &str, value: Json, evidence: Evidence) {
        self.facts
            .entry(a.clone())
            .or_default()
            .insert(field.to_owned(), Fact { value, evidence });
    }

    fn carried(&mut self, kind: &str, n: u32) {
        if n > 0 {
            *self.report.carried.entry(kind.to_owned()).or_insert(0) += n;
        }
    }

    fn not_carried(&mut self, kind: &str, n: u32) {
        if n > 0 {
            *self.report.not_carried.entry(kind.to_owned()).or_insert(0) += n;
        }
    }

    fn left_out(&mut self, kind: &str, name: &str, system: &str, why: &str) {
        self.report.left_out.push(LeftOut {
            kind: kind.into(),
            name: name.into(),
            system: system.into(),
            why: why.into(),
        });
    }

    fn note(&mut self, a: &Address, text: &str, audience: Audience, tag: &str) {
        let text = text.trim();
        if text.is_empty() {
            return;
        }
        // What every reader may see is a fact about the place, in the
        // universe's own chronicle: the record is the GM-only side and is
        // left out of every published or downloaded campaign.
        let public = match (audience, tag) {
            (Audience::Everyone, "description") => Some(DESCRIPTION),
            (Audience::Everyone, "notes") => Some(PUBLIC_NOTES),
            _ => None,
        };
        if let Some(field) = public {
            self.set(a, field, Json::from(text), Evidence::Authored);
            self.carried(&format!("text every reader sees ({tag})"), 1);
            return;
        }
        self.record.notes.push(Note {
            address: a.to_string(),
            text: text.to_owned(),
            audience,
            tags: vec![tag.to_owned()],
        });
        self.carried(&format!("notes ({tag})"), 1);
    }

    /// The GM's tag categories (`coiCategories`): which namespaces they claim
    /// and with what provenance, and the label of each tag they list.
    fn categories(&mut self, v: &Json) {
        let mut single = 0;
        for c in v
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(Json::as_object)
        {
            let Some(id) = c.get("id").and_then(Json::as_str) else {
                continue;
            };
            single += u32::from(c.get("single").and_then(Json::as_bool) == Some(true));
            let group = tags::tag_id(id);
            if !group.is_empty() && !group.contains(['.', ' ']) {
                let label = ["longName", "label", "shortName"]
                    .iter()
                    .find_map(|k| c.get(*k).and_then(Json::as_str))
                    .filter(|l| !l.trim().is_empty());
                let g = TagGroup {
                    label: label.unwrap_or(id).trim().to_owned(),
                    colour: colour(c.get("color")),
                };
                self.tag_groups.insert(group, g);
            }
            if let Some(p) = c.get("provenance").and_then(Json::as_str) {
                self.categories.insert(id.to_owned(), p.to_owned());
            }
            for t in c.get("tags").and_then(Json::as_array).into_iter().flatten() {
                if let (Some(k), Some(l)) = (
                    t.get("key").and_then(Json::as_str),
                    t.get("label").and_then(Json::as_str),
                ) {
                    self.tag_labels.insert(k.to_owned(), l.to_owned());
                }
                if let (Some(k), Some(c)) =
                    (t.get("key").and_then(Json::as_str), colour(t.get("color")))
                {
                    self.tag_colours.insert(tags::tag_id(k), c);
                }
            }
        }
        // Labels and colours go with each tag the import declares, and its
        // category with them; its single-choice rule has no campaign home yet.
        self.not_carried("tag categories' single choice", single);
    }

    fn starmap(&mut self, o: &Map<String, Json>) -> Result<(), ImportError> {
        let u = self.universe.clone();
        let text = |k: &str| o.get(k).and_then(Json::as_str).map(str::to_owned);
        if let Some(c) = o.get("coiCategories") {
            self.categories(c);
        }
        if let Some(subs) = o
            .get("travellerMetadata")
            .and_then(|t| t.get("importedSubsectors"))
            .and_then(Json::as_array)
        {
            for s in subs.iter().filter_map(Json::as_object) {
                if let (Some(id), Some(sec)) = (
                    s.get("id").and_then(Json::as_str),
                    s.get("sectorName").and_then(Json::as_str),
                ) {
                    self.subsectors.insert(id.to_owned(), sec.to_owned());
                }
            }
        }
        self.report.campaign = Some(Campaign {
            id: text("id"),
            name: text("name"),
            description: text("description"),
        });
        for (k, v) in o {
            let n = v.as_array().map_or(1, |a| a.len() as u32);
            match k.as_str() {
                "systems" | "routes" => continue,
                // The campaign's title and about go to the campaign file
                // through the report (a second file never replaces them).
                "id" | "name" | "description" => {
                    self.carried("campaign title and about", u32::from(k == "name"));
                    continue;
                }
                "gmNotes" => {
                    if let Some(t) = v.as_str() {
                        self.note(&u, t, Audience::Gm, "gm-notes");
                    }
                    continue;
                }
                "contentCredits" => {
                    self.content_credits(v);
                    continue;
                }
                "temporal" => self.not_carried("campaign clock and calendars", 1),
                "rulePackOverrides" => {
                    self.not_carried("the GM's own pack (rule-pack overrides)", 1)
                }
                "activeJourneys" => self.not_carried("journeys between systems", n),
                "adriftConstructs" => self.not_carried("ships adrift between systems", n),
                "poiPacks" => self.not_carried("GM points of interest", n),
                "reasonsConfig" => self.not_carried("reasons to visit settings", 1),
                "playerPresets" => self.not_carried("player screens (presets)", n),
                "playerAssets" => self.not_carried("uploaded pictures (player graphics)", n),
                "mapBackground" | "coverAssetId" => {
                    self.not_carried("map background and cover picture", 1)
                }
                _ => {}
            }
            match starmap_class(k) {
                Class::Structural => {}
                Class::Authored => self.set(&u, &format!("v3.{k}"), v.clone(), Evidence::Authored),
                Class::Presentation => bump(&mut self.report.presentation, k),
                Class::Dropped => bump(&mut self.report.dropped, k),
                Class::Derived => bump(&mut self.report.derived_not_compared, k),
                Class::Unknown => {
                    bump(&mut self.report.unclassified, k);
                    self.set(&u, &format!("v3.{k}"), v.clone(), Evidence::Authored);
                }
                Class::Impossible => self.set(
                    &u,
                    &format!("v3.{k}"),
                    v.clone(),
                    Evidence::AuthoredImpossible,
                ),
            }
        }
        let systems = o["systems"]
            .as_array()
            .ok_or_else(|| ImportError("\"systems\" is not a list".into()))?;
        for (i, s) in systems.iter().enumerate() {
            let s = s
                .as_object()
                .ok_or_else(|| ImportError(format!("systems[{i}] is not an object")))?;
            let inner = s
                .get("system")
                .and_then(Json::as_object)
                .ok_or_else(|| ImportError(format!("systems[{i}] has no \"system\" object")))?;
            self.system(&u, i, inner, Some(s))?;
        }
        if let Some(r) = o.get("routes") {
            self.routes(r);
        }
        Ok(())
    }

    /// V3 routes as links between the systems this file brought.
    fn routes(&mut self, v: &Json) {
        let mut keys = BTreeSet::new();
        for r in v
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(Json::as_object)
        {
            let end = |k: &str| {
                r.get(k)
                    .and_then(Json::as_str)
                    .and_then(|id| self.system_ids.get(id))
                    .map(Address::to_string)
            };
            let (Some(a), Some(b)) = (end("sourceSystemId"), end("targetSystemId")) else {
                self.report.warnings.push(format!(
                    "route {:?}: an end is not in this file",
                    r.get("id")
                ));
                continue;
            };
            let id = r.get("id").and_then(Json::as_str).unwrap_or("route");
            self.record.routes.push(Route {
                key: slug::unique(&slug::slug(id), &mut keys),
                a,
                b,
                name: r
                    .get("name")
                    .and_then(Json::as_str)
                    .unwrap_or("")
                    .to_owned(),
                style: r.get("lineStyle").and_then(Json::as_str).map(str::to_owned),
            });
            self.carried("routes", 1);
        }
    }

    /// `contentCredits`: whose pasted work is in the map, kept even when the
    /// bodies it came with are gone.
    fn content_credits(&mut self, v: &Json) {
        for c in v
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(Json::as_object)
        {
            let t = |k: &str| c.get(k).and_then(Json::as_str).map(str::to_owned);
            self.record.credits.push(Credit {
                kind: "content".into(),
                title: t("title"),
                creator: t("creator"),
                url: t("url"),
                site: t("site"),
                contact: None,
                version: None,
                created: None,
                added: t("pastedAt"),
                // V3 node ids, turned into addresses once every system is in.
                subjects: c
                    .get("nodeIds")
                    .and_then(Json::as_array)
                    .into_iter()
                    .flatten()
                    .filter_map(Json::as_str)
                    .map(|id| format!("v3:{id}"))
                    .collect(),
                chain: c.get("chain").cloned().unwrap_or(Json::Null),
            });
            self.carried("credits", 1);
        }
    }

    /// The key a system takes: its V3 id as a slug (a Traveller system: its
    /// sector and hex), unique in the campaign.
    fn system_key(&mut self, o: &Map<String, Json>, node: Option<&Map<String, Json>>) -> String {
        let id = node
            .and_then(|n| n.get("id"))
            .or_else(|| o.get("id"))
            .and_then(Json::as_str)
            .unwrap_or("system");
        let sector = node
            .and_then(|n| n.get("subsectorId"))
            .and_then(Json::as_str)
            .and_then(|s| self.subsectors.get(s));
        let hex = o
            .get("nodes")
            .and_then(Json::as_array)
            .into_iter()
            .flatten()
            .find_map(|n| n.get("traveller")?.get("hex")?.as_str());
        let base = match (sector, hex) {
            (Some(sec), Some(h)) => slug::slug(&format!("{sec} {h}")),
            _ => slug::slug(id),
        };
        slug::unique(&base, &mut self.taken)
    }

    /// One V3 system. `node` is the StarSystemNode wrapper when inside a starmap.
    fn system(
        &mut self,
        u: &Address,
        index: usize,
        o: &Map<String, Json>,
        node: Option<&Map<String, Json>>,
    ) -> Result<(), ImportError> {
        let key = self.system_key(o, node);
        let sa = u
            .child_key("sys", &format!("@{key}"))
            .map_err(|e| ImportError(e.to_string()))?;
        self.report.counts.systems += 1;
        let v3_id = node
            .and_then(|n| n.get("id"))
            .or_else(|| o.get("id"))
            .and_then(Json::as_str)
            .unwrap_or("")
            .to_owned();
        for id in [node.and_then(|n| n.get("id")), o.get("id")]
            .into_iter()
            .flatten()
        {
            if let Some(id) = id.as_str() {
                self.system_ids
                    .entry(id.to_owned())
                    .or_insert_with(|| sa.clone());
            }
        }
        self.report
            .systems_keyed
            .push((v3_id.clone(), sa.to_string()));
        self.set(&sa, "import.v3.id", Json::from(v3_id), Evidence::Authored);
        let source = self.report.source.clone();
        self.set(
            &sa,
            "import.v3.source",
            Json::from(source),
            Evidence::Authored,
        );
        // The name the GM saw on the map: the starmap's label, else the system's.
        let name = node
            .and_then(|n| n.get("name"))
            .or_else(|| o.get("name"))
            .and_then(Json::as_str)
            .filter(|n| !n.trim().is_empty());
        if let Some(n) = name {
            self.set(&sa, "name", Json::from(n.trim()), Evidence::Authored);
            self.carried("names", 1);
        }
        if let Some(n) = node {
            for (k, v) in n {
                match k.as_str() {
                    "system" | "id" | "name" | "isNameUserDefined" => {}
                    "subsectorId" => {
                        self.set(&sa, &format!("v3.node.{k}"), v.clone(), Evidence::Authored)
                    }
                    "position" => {
                        self.set(&sa, "map.position", v.clone(), Evidence::Authored);
                        self.carried("map positions", 1);
                    }
                    "viewport" | "time" => {
                        bump(&mut self.report.presentation, &format!("system.{k}"))
                    }
                    _ => {
                        bump(&mut self.report.unclassified, &format!("system node.{k}"));
                        self.set(&sa, &format!("v3.node.{k}"), v.clone(), Evidence::Authored);
                    }
                }
            }
        }
        for (k, v) in o {
            match k.as_str() {
                "id" | "name" | "isManuallyEdited" | "age_Gyr" | "ageBandGyr" => continue,
                "ageEstimated" => continue,
                "notes" => {
                    if let Some(t) = v.as_str() {
                        self.note(&sa, t, Audience::Everyone, "notes");
                    }
                    continue;
                }
                "gmNotes" => {
                    if let Some(t) = v.as_str() {
                        self.note(&sa, t, Audience::Gm, "gm-notes");
                    }
                    continue;
                }
                "tags" => {
                    self.tags(&sa, v, false, false);
                    continue;
                }
                "credits" => {
                    self.system_credit(&sa, v);
                    continue;
                }
                _ => {}
            }
            match system_class(k) {
                Class::Structural => {}
                Class::Authored => self.set(&sa, &format!("v3.{k}"), v.clone(), Evidence::Authored),
                Class::Presentation => bump(&mut self.report.presentation, &format!("system.{k}")),
                Class::Dropped => bump(&mut self.report.dropped, &format!("system.{k}")),
                Class::Derived => bump(
                    &mut self.report.derived_not_compared,
                    &format!("system.{k}"),
                ),
                Class::Impossible => self.set(
                    &sa,
                    &format!("v3.{k}"),
                    v.clone(),
                    Evidence::AuthoredImpossible,
                ),
                Class::Unknown => {
                    bump(&mut self.report.unclassified, &format!("system.{k}"));
                    self.set(&sa, &format!("v3.{k}"), v.clone(), Evidence::Authored);
                }
            }
        }
        // An age V3 guessed from the star's type is left for SSE4 to fill in
        // (pin causes, leave outcomes free); a stated age is held.
        if let Some(age) = num(o, "age_Gyr") {
            if o.get("ageEstimated").and_then(Json::as_bool) == Some(true) {
                self.carried("estimated figures left free", 1);
            } else {
                self.set(
                    &sa,
                    "system.age",
                    Json::from(age * 1e9 * 365.25 * sse_core::sheet::DAY),
                    Evidence::Authored,
                );
            }
        }
        let nodes = o
            .get("nodes")
            .and_then(Json::as_array)
            .ok_or_else(|| ImportError(format!("system {index}: \"nodes\" is not a list")))?;
        // Address every node first, so parents and hosts resolve in any order.
        let mut ids: BTreeMap<String, Address> = BTreeMap::new();
        let mut addrs = Vec::new();
        // Keys are unique per segment kind inside the system.
        let mut used: BTreeMap<&'static str, BTreeSet<String>> = BTreeMap::new();
        let system_name = name.map(str::trim).unwrap_or(&key).to_owned();
        let node_ids: BTreeSet<&str> = nodes
            .iter()
            .filter_map(|n| n.get("id").and_then(Json::as_str))
            .collect();
        let mut built = vec![];
        for (j, n) in nodes.iter().enumerate() {
            let n = n
                .as_object()
                .ok_or_else(|| ImportError(format!("system {index} node {j} is not an object")))?;
            let kind = n.get("kind").and_then(Json::as_str).unwrap_or("body");
            let role = n.get("roleHint").and_then(Json::as_str).unwrap_or("");
            let label = n
                .get("name")
                .and_then(Json::as_str)
                .map(str::trim)
                .filter(|t| !t.is_empty())
                .or_else(|| n.get("id").and_then(Json::as_str))
                .unwrap_or("(unnamed)")
                .to_owned();
            let seg = match (kind, role) {
                ("barycenter", _) => {
                    self.report.counts.barycentres += 1;
                    "bary"
                }
                // Ships and stations wait for ship import (rebuilt in the
                // Shipyard from their own name and figures): until then they
                // are left out and named on the report, never carried as a
                // body, which every view read as a moon of what they orbited.
                // Megastructures come across (MG1): put once every world here
                // has its address, since each hangs from the one it is at.
                ("construct", _) => {
                    self.report.counts.constructs += 1;
                    if let Some(f) = structures::form(n) {
                        built.push((n, label, f));
                        continue;
                    }
                    let what = if role == "ship" { "ship" } else { "station" };
                    self.left_out(
                        what,
                        &label,
                        &system_name,
                        "ships and stations come across once ship import is built",
                    );
                    continue;
                }
                // A V3 ring becomes SSE4's ring (`belt:`, `body.kind` ring,
                // round its world, edges from the world's centre), as the
                // Solar System's own rings are. One with no world or no
                // edges is not a ring SSE4 can hold, so it is left out.
                (_, "ring") => {
                    let edge = |k: &str| n.get(k).and_then(Json::as_f64).filter(|x| x.is_finite());
                    let parent = n.get("parentId").and_then(Json::as_str);
                    match (edge("radiusInnerKm"), edge("radiusOuterKm"), parent) {
                        (Some(i), Some(o), Some(p))
                            if i >= 0.0 && o > i && node_ids.contains(p) =>
                        {
                            self.report.counts.bodies += 1;
                            "belt"
                        }
                        _ => {
                            self.left_out(
                                "ring",
                                &label,
                                &system_name,
                                "an SSE4 ring needs its world and an inner and outer edge, and this one lacks one",
                            );
                            continue;
                        }
                    }
                }
                (_, "star") => {
                    self.report.counts.bodies += 1;
                    "star"
                }
                _ => {
                    self.report.counts.bodies += 1;
                    "body"
                }
            };
            let base = slug::slug(n.get("id").and_then(Json::as_str).unwrap_or(seg));
            let k = slug::unique(&base, used.entry(seg).or_default());
            let a = sa
                .child_key(seg, &format!("@{k}"))
                .map_err(|e| ImportError(e.to_string()))?;
            if let Some(id) = n.get("id").and_then(Json::as_str) {
                self.node_ids
                    .entry(id.to_owned())
                    .or_insert_with(|| a.clone());
                if ids.insert(id.to_owned(), a.clone()).is_some() {
                    self.report
                        .warnings
                        .push(format!("system {index}: node id {id:?} appears twice"));
                }
            }
            addrs.push((a, n));
        }
        let by_id: BTreeMap<String, &Map<String, Json>> = addrs
            .iter()
            .filter_map(|(_, n)| {
                n.get("id")
                    .and_then(Json::as_str)
                    .map(|id| (id.to_owned(), *n))
            })
            .collect();
        for (a, n) in &addrs {
            self.node(a, n, &ids, &by_id);
        }
        for (n, label, f) in built {
            let k = slug::unique(
                &slug::slug(n.get("id").and_then(Json::as_str).unwrap_or("structure")),
                used.entry("construct").or_default(),
            );
            let host = n
                .get("parentId")
                .and_then(Json::as_str)
                .or_else(|| n.get("orbit")?.get("hostId")?.as_str())
                .and_then(|p| ids.get(p))
                .filter(|h| matches!(h.last().kind(), "star" | "body"));
            let Some(host) = host else {
                self.left_out(
                    "structure",
                    &label,
                    &system_name,
                    "it hangs from no one star or world here",
                );
                continue;
            };
            let a = host
                .child_key("construct", &format!("@{k}"))
                .map_err(|e| ImportError(e.to_string()))?;
            self.structure(&a, n, &label, f);
        }
        Ok(())
    }

    /// A megastructure, hung from what it was at (MG1). Its V3 mass, orbit
    /// and looks are what V3 drew it by; ours follow from its settings.
    fn structure(
        &mut self,
        a: &Address,
        n: &Map<String, Json>,
        label: &str,
        (design, lost): (Json, Vec<String>),
    ) {
        let flag = |k: &str| n.get(k).and_then(Json::as_bool) == Some(true);
        let hidden = flag("object_playerhidden");
        if hidden {
            self.record.hidden.push(a.to_string());
            self.carried("hidden from players", 1);
        }
        self.set(a, "name", Json::from(label), Evidence::Authored);
        self.set(a, "construct.design", design, Evidence::Authored);
        if let Some(id) = n.get("id") {
            self.set(a, "import.v3.id", id.clone(), Evidence::Authored);
        }
        for (k, tag) in [
            ("description", "description"),
            ("notes", "notes"),
            ("gmNotes", "gm-notes"),
        ] {
            let gm = hidden || tag == "gm-notes" || flag(&format!("{k}_playerhidden"));
            if let Some(t) = n.get(k).and_then(Json::as_str) {
                let audience = if gm { Audience::Gm } else { Audience::Everyone };
                self.note(a, t, audience, tag);
            }
        }
        self.carried("megastructures", 1);
        for l in lost {
            self.report.warnings.push(format!(
                "{label}: {l} was set in V3 and has no setting here; its weight or strength is worked out instead"
            ));
        }
    }

    fn node(
        &mut self,
        a: &Address,
        n: &Map<String, Json>,
        ids: &BTreeMap<String, Address>,
        by_id: &BTreeMap<String, &Map<String, Json>>,
    ) {
        let role = n.get("roleHint").and_then(Json::as_str).unwrap_or("");
        let is_star = role == "star";
        let is_craft = n.get("kind").and_then(Json::as_str) == Some("construct");
        // A ring kept (see `system`): SSE4's ring shape, nothing of a world.
        let is_ring = a.last().kind() == "belt" && role == "ring";
        let flag = |k: &str| n.get(k).and_then(Json::as_bool) == Some(true);
        let hidden = flag("object_playerhidden");
        let mut design_counted = false;
        if hidden {
            self.record.hidden.push(a.to_string());
            self.carried("hidden from players", 1);
        }
        // Figures V3 filled in from the class band, not measured: left free.
        let typical = |field: &str| {
            n.get("figureSources")
                .and_then(|f| f.get(field))
                .and_then(Json::as_str)
                == Some("typical")
                || flag("typicalForClass")
        };
        if matches!(role, "star" | "planet" | "moon" | "belt" | "ring") {
            self.set(a, "body.kind", Json::from(role), Evidence::Authored);
        }
        if is_ring {
            self.set(a, "belt.shape", Json::from("disc"), Evidence::Authored);
            self.carried("rings", 1);
        }
        for (k, v) in n {
            match k.as_str() {
                "name" => {
                    if let Some(t) = v.as_str().map(str::trim).filter(|t| !t.is_empty()) {
                        self.set(a, "name", Json::from(t), Evidence::Authored);
                        self.carried("names", 1);
                    }
                }
                "id" => self.set(a, "import.v3.id", v.clone(), Evidence::Authored),
                "description" => {
                    if let Some(t) = v.as_str() {
                        let audience = if hidden || flag("description_playerhidden") {
                            Audience::Gm
                        } else {
                            Audience::Everyone
                        };
                        self.note(a, t, audience, "description");
                    }
                }
                "notes" => {
                    if let Some(t) = v.as_str() {
                        let audience = if hidden {
                            Audience::Gm
                        } else {
                            Audience::Everyone
                        };
                        self.note(a, t, audience, "notes");
                    }
                }
                "gmNotes" => {
                    if let Some(t) = v.as_str() {
                        self.note(a, t, Audience::Gm, "gm-notes");
                    }
                }
                "object_playerhidden"
                | "description_playerhidden"
                | "isNameUserDefined"
                | "figureSources"
                | "typicalForClass" => {}
                // A ring is no world: V3's figures for it as one (its mass,
                // a zero radius, an orbit inside its planet, air and water)
                // are kept parked, never read as a body's.
                "massKg" | "orbit" if is_ring => {
                    self.set(a, &format!("v3.{k}"), v.clone(), Evidence::Authored)
                }
                "radiusKm" | "atmosphere" | "hydrosphere" | "biosphere" if is_ring => {
                    bump(&mut self.report.dropped, &format!("ring.{k}"))
                }
                "massKg" if typical("massKg") => self.carried("estimated figures left free", 1),
                "radiusKm" if typical("radiusKm") => self.carried("estimated figures left free", 1),
                "temperatureK" if is_star && typical("temperatureK") => {
                    self.carried("estimated figures left free", 1)
                }
                "image" => {
                    let custom = v.get("custom").and_then(Json::as_bool) == Some(true);
                    let what = if custom {
                        "uploaded pictures (on objects)"
                    } else {
                        "V3's own pictures (SSE4 draws its own)"
                    };
                    self.not_carried(what, 1);
                    bump(&mut self.report.presentation, k);
                }
                "model" => {
                    let custom = v.get("hash").is_some()
                        || v.get("custom").and_then(Json::as_bool) == Some(true);
                    let what = if custom {
                        "uploaded 3D models"
                    } else {
                        "V3's bundled 3D models"
                    };
                    self.not_carried(what, 1);
                    self.set(a, "v3.model", v.clone(), Evidence::Authored);
                }
                "overrides" => self.held(a, v),
                "areas" => {
                    let n = v.as_array().map_or(0, |x| x.len() as u32);
                    self.not_carried("places on a world (areas)", n);
                    self.set(a, "v3.areas", v.clone(), Evidence::Authored);
                }
                "surface_anchor" | "attachedTo" => {
                    self.not_carried("craft on a surface or docked", 1);
                    self.set(a, &format!("v3.{k}"), v.clone(), Evidence::Authored);
                }
                "physical_parameters"
                | "systems"
                | "engines"
                | "fuel_tanks"
                | "sensors"
                | "crew"
                | "current_cargo_tonnes"
                | "cargoDescription"
                | "current_crew_count"
                    if is_craft =>
                {
                    if !design_counted {
                        design_counted = true;
                        self.not_carried("ship design and state", 1);
                    }
                    self.set(a, &format!("v3.{k}"), v.clone(), Evidence::Authored);
                }
                "IsTemplate" if is_craft && v.as_bool() == Some(true) => {
                    self.not_carried("ship designs not placed (templates)", 1);
                    self.set(a, "v3.IsTemplate", v.clone(), Evidence::Authored);
                }
                "autopilot" | "scheduled_journeys" | "flight_log" | "draft_transit_plan" => {
                    self.not_carried(&format!("ship flights ({k})"), 1);
                    self.set(a, &format!("v3.{k}"), v.clone(), Evidence::Authored);
                }
                "classes" => {
                    if n.get("autoClassify").and_then(Json::as_bool) == Some(false) {
                        self.not_carried("class labels the GM pinned", 1);
                    }
                    self.set(a, "v3.classes", v.clone(), Evidence::Authored);
                }
                "traveller" => {
                    self.not_carried("Traveller world codes", 1);
                    self.set(a, "v3.traveller", v.clone(), Evidence::Authored);
                }
                "biosphere" => {
                    self.not_carried("life (biosphere)", 1);
                    self.set(a, "v3.biosphere", v.clone(), Evidence::Authored);
                }
                "makeup" => {
                    for (part, x) in v.as_object().into_iter().flatten() {
                        if let Some(x) = x.as_f64() {
                            self.set(
                                a,
                                &format!("makeup.{part}"),
                                Json::from(x),
                                Evidence::Authored,
                            );
                        }
                    }
                    self.set(a, "v3.makeup", v.clone(), Evidence::Authored);
                }
                "massKg" => self.quantity(a, "body.mass", v, 1.0),
                "radiusKm" => self.quantity(a, "body.radius", v, 1e3),
                "radiusInnerKm" => self.quantity(a, "body.radius_inner", v, 1e3),
                "radiusOuterKm" => self.quantity(a, "body.radius_outer", v, 1e3),
                "rotation_period_hours" => {
                    self.quantity(a, "body.rotation_period", v, 3600.0);
                    // SSE3 marks a day its GM set (`tidalLockManual`, kept as
                    // it is), and the days it drew itself it does not. One set
                    // to the lock says so here, or an orbit moved since would
                    // read as a day set free.
                    let is = |k: &str| n.get(k).and_then(Json::as_bool) == Some(true);
                    if is("tidalLockManual") && is("tidallyLocked") {
                        self.set(a, "v3.tidallyLocked", Json::from(true), Evidence::Authored);
                    }
                }
                "axial_tilt_deg" => self.quantity(a, "body.obliquity", v, m::PI / 180.0),
                "obliquity_deg" => self.quantity(a, "body.obliquity", v, m::PI / 180.0),
                "temperatureK" if is_star => self.quantity(a, "star.effective_temperature", v, 1.0),
                "parentId" => {
                    if let Some(p) = v.as_str() {
                        match ids.get(p) {
                            Some(pa) => {
                                let pa = Json::from(pa.to_string());
                                // A ring goes round its world (the catalogue's form).
                                if is_ring {
                                    self.set(a, "orbit.host", pa.clone(), Evidence::Authored);
                                }
                                self.set(a, "parent", pa, Evidence::Authored)
                            }
                            None => self
                                .report
                                .warnings
                                .push(format!("{a}: parent {p:?} not found")),
                        }
                    }
                }
                "orbit" => self.orbit(a, n, v, ids, by_id),
                // A barycentre's members as addresses, so the kernel can map
                // the pair onto the hierarchy on adoption.
                "memberIds" => {
                    let xs: Vec<Json> = v
                        .as_array()
                        .into_iter()
                        .flatten()
                        .filter_map(|m| match m.as_str().map(|id| (id, ids.get(id))) {
                            Some((_, Some(ma))) => Some(Json::from(ma.to_string())),
                            Some((id, None)) => {
                                self.report
                                    .warnings
                                    .push(format!("{a}: member {id:?} not found"));
                                None
                            }
                            None => None,
                        })
                        .collect();
                    self.set(a, "v3.memberIds", Json::from(xs), Evidence::Authored);
                }
                "tags" => self.tags(a, v, is_craft, hidden),
                _ => match body_class(k) {
                    Class::Structural => {}
                    Class::Authored => {
                        self.set(a, &format!("v3.{k}"), v.clone(), Evidence::Authored)
                    }
                    Class::Impossible => {
                        let empty = v.is_null()
                            || v.as_array().is_some_and(Vec::is_empty)
                            || v.as_object().is_some_and(Map::is_empty);
                        if !empty {
                            self.set(
                                a,
                                &format!("v3.{k}"),
                                v.clone(),
                                Evidence::AuthoredImpossible,
                            );
                            let s = a.to_string();
                            if !self.report.honesty_marks.contains(&s) {
                                self.report.honesty_marks.push(s);
                            }
                        }
                    }
                    Class::Presentation => bump(&mut self.report.presentation, k),
                    Class::Dropped => bump(&mut self.report.dropped, k),
                    Class::Derived => {
                        if !self.compare(a, n, k, by_id) {
                            bump(&mut self.report.derived_not_compared, k);
                        }
                    }
                    Class::Unknown => {
                        bump(&mut self.report.unclassified, k);
                        self.set(a, &format!("v3.{k}"), v.clone(), Evidence::Authored);
                    }
                },
            }
        }
        if !is_star && !is_ring {
            self.hydrosphere(a, n);
        }
    }

    /// Surface water and pressure as physical facts, so the surface track sees
    /// an imported ocean world as one (the raw V3 objects stay as `v3.*`).
    /// `hydrosphere.water_mass` is the surface liquid water in kg, Earth
    /// oceans times the ocean's mass (coverage × area × mean depth / 1.335e18
    /// m³ Earth oceans; a missing depth is taken as
    /// Earth's mean, 3688 m), `body.oceans` whether there is any, and
    /// `atmosphere.surface_pressure` the atmosphere's surface pressure in Pa, and
    /// `atmosphere.composition.<gas>` its make-up by share.
    fn hydrosphere(&mut self, a: &Address, n: &Map<String, Json>) {
        const EARTH_OCEANS_M3: f64 = sse_core::sheet::V_OCEAN_EARTH;
        const EARTH_MEAN_DEPTH_M: f64 = sse_core::sheet::DEPTH_OCEAN_EARTH;
        if let Some(p) = n
            .get("atmosphere")
            .and_then(|x| x.get("pressure_bar"))
            .and_then(Json::as_f64)
        {
            self.set(
                a,
                "atmosphere.surface_pressure",
                Json::from(p * 1e5),
                Evidence::Authored,
            );
        }
        // ATMOS: the air's make-up as hand-set shares (`atmosphere.composition.<gas>`,
        // lower case), so the kernel's advice reads an imported air as authored.
        // V3 writes fractions; a list that sums past 1.5 is read as percent.
        if let Some(c) = n
            .get("atmosphere")
            .and_then(|x| x.get("composition"))
            .and_then(Json::as_object)
        {
            let shares: Vec<(String, f64)> = c
                .iter()
                .filter_map(|(g, v)| v.as_f64().map(|x| (gas_key(g), x)))
                // V3's editor could write a "none" row: no gas at all.
                .filter(|(g, x)| *x > 0.0 && !g.is_empty() && g != "none")
                .collect();
            let sum: f64 = shares.iter().map(|(_, x)| x).sum();
            let scale = if sum > 1.5 { 0.01 } else { 1.0 };
            for (g, x) in shares {
                self.set(
                    a,
                    &format!("atmosphere.composition.{g}"),
                    Json::from(x * scale),
                    Evidence::Authored,
                );
            }
        }
        let Some(h) = n.get("hydrosphere").and_then(Json::as_object) else {
            return;
        };
        // The sea's liquid: the first surface layer's, else the hydrosphere's.
        let layers: Vec<&Map<String, Json>> = h
            .get("layers")
            .and_then(Json::as_array)
            .map(|l| l.iter().filter_map(Json::as_object).collect())
            .unwrap_or_default();
        let surface: Vec<&&Map<String, Json>> = layers
            .iter()
            .filter(|l| l.get("location").and_then(Json::as_str) == Some("surface"))
            .collect();
        let named = surface
            .first()
            .and_then(|l| l.get("liquid").and_then(Json::as_str))
            .or_else(|| h.get("composition").and_then(Json::as_str));
        let sea = sea_liquid(named);
        if let (Some(v3), None) = (named, &sea) {
            self.report.warnings.push(format!(
                "{a}: V3's {v3} sea is not carried (no surface sea of it on the master data sheet yet)"
            ));
        }
        let Some((liquid, dissolved)) = sea else {
            return;
        };
        // Surface layers when V3 lists them; otherwise the hydrosphere's own coverage.
        let coverage = if surface.is_empty() {
            h.get("coverage").and_then(Json::as_f64).unwrap_or(0.0)
        } else {
            surface
                .iter()
                .filter(|l| {
                    sea_liquid(l.get("liquid").and_then(Json::as_str))
                        .is_some_and(|x| x.0 == liquid)
                })
                .map(|l| {
                    l.get("coverage")
                        .and_then(Json::as_f64)
                        .or_else(|| h.get("coverage").and_then(Json::as_f64))
                        .unwrap_or(0.0)
                })
                .sum::<f64>()
        }
        .clamp(0.0, 1.0);
        if let Some(id) = liquid {
            self.set(a, "sea.liquid", Json::from(id), Evidence::Authored);
        }
        for (solute, w) in dissolved {
            self.set(
                a,
                &format!("sea.dissolved.{solute}"),
                Json::from(*w),
                Evidence::Authored,
            );
        }
        let Some(r_km) = n.get("radiusKm").and_then(Json::as_f64) else {
            return;
        };
        let depth = h
            .get("depth_m")
            .and_then(Json::as_f64)
            .unwrap_or(EARTH_MEAN_DEPTH_M);
        let r = r_km * 1e3;
        let oceans = coverage * 4.0 * m::PI * r * r * depth / EARTH_OCEANS_M3;
        self.set(
            a,
            "hydrosphere.water_mass",
            Json::from(
                oceans
                    * sse_physics::constant_or_base("M_ocean_earth")
                        .expect("sheet row M_ocean_earth"),
            ),
            Evidence::Authored,
        );
        self.set(
            a,
            "body.oceans",
            Json::from(oceans > 0.0),
            Evidence::Authored,
        );
    }

    fn quantity(&mut self, a: &Address, field: &str, v: &Json, scale: f64) {
        match v.as_f64() {
            Some(x) => self.set(a, field, Json::from(x * scale), Evidence::Authored),
            None if v.is_null() => {}
            None => self
                .report
                .warnings
                .push(format!("{a}: {field} is not a number ({v})")),
        }
    }

    /// TG6: each tag by V3's own rule (see `tags`): kept as a label, turned
    /// into a GM note, or dropped and counted.
    fn tags(&mut self, a: &Address, v: &Json, on_construct: bool, object_hidden: bool) {
        let Some(list) = v.as_array() else {
            self.report
                .warnings
                .push(format!("{a}: tags is not a list"));
            return;
        };
        for t in list {
            let Some(t) = t.as_object() else { continue };
            match tags::fate(t, on_construct, &self.categories) {
                tags::Fate::Tag {
                    id,
                    hidden,
                    anonymous,
                    value_dropped,
                } => {
                    let label = t
                        .get("key")
                        .and_then(Json::as_str)
                        .and_then(|k| self.tag_labels.get(k))
                        .cloned()
                        .unwrap_or_else(|| id.clone());
                    self.set(
                        a,
                        &format!("tag.{id}"),
                        Json::from(true),
                        Evidence::Authored,
                    );
                    self.record.tags_declared.entry(id.clone()).or_insert(label);
                    if let Some(c) = self.tag_colours.get(&id) {
                        self.record.tag_colours.insert(id.clone(), c.clone());
                    }
                    if let Some((g, x)) = id
                        .split_once('.')
                        .and_then(|(g, _)| self.tag_groups.get_key_value(g))
                    {
                        self.record.tag_groups.insert(g.clone(), x.clone());
                    }
                    if hidden && !object_hidden {
                        self.record
                            .hidden_fields
                            .push((a.to_string(), format!("tag.{id}")));
                    }
                    bump(&mut self.report.tags, "kept as a label");
                    self.carried("tags", 1);
                    if anonymous {
                        self.not_carried("anonymous tags (imported as GM only)", 1);
                    }
                    if value_dropped {
                        bump(
                            &mut self.report.tags,
                            "value not carried (SSE4 tags have none)",
                        );
                    }
                }
                tags::Fate::Note(text) => {
                    bump(&mut self.report.tags, "became a GM note");
                    self.note(a, &text, Audience::Gm, "v3-tag");
                }
                tags::Fate::Dropped(why) => bump(&mut self.report.tags, why),
            }
        }
    }

    /// V3 `overrides`: values the GM pinned against the physics, with their
    /// stated reasons, as held facts (`held.<fact>`, the collapse engine's pin
    /// shape, 7 Dec 2026) in SI. Every flow honours a held value; the computed
    /// one stays for the honesty mark.
    fn held(&mut self, a: &Address, v: &Json) {
        let Some(o) = v.as_object() else { return };
        let reasons = o.get("anomalies").and_then(Json::as_object);
        let mut any = false;
        for (k, x) in o {
            let to = match k.as_str() {
                "albedo" => Some(("body.albedo", 1.0)),
                "surfaceTempK" => Some(("planet.surface_temperature", 1.0)),
                "pressureBar" => Some(("atmosphere.surface_pressure", 1e5)),
                "densityGcm3" => Some(("body.bulk_density", 1e3)),
                "magneticFieldGauss" => Some(("body.surface_field", 1e-4)),
                "flareActivity" => Some(("star.flare_activity", 1.0)),
                "gasThermalInflation" => Some(("body.thermal_inflation", 1.0)),
                "radiogenicHeatK" => Some(("interior.radiogenic_warming", 1.0)),
                "effectiveTempK" => Some(("star.effective_temperature", 1.0)),
                _ => None,
            };
            if k == "anomalies" {
                continue;
            }
            if k == "densityHold" {
                if let Some(h) = x.as_str() {
                    self.set(
                        a,
                        "held.body.bulk_density.hold",
                        Json::from(h),
                        Evidence::Authored,
                    );
                }
                continue;
            }
            let (Some((fact, scale)), Some(val)) = (to, x.as_f64()) else {
                bump(&mut self.report.unclassified, &format!("overrides.{k}"));
                self.set(
                    a,
                    &format!("v3.overrides.{k}"),
                    x.clone(),
                    Evidence::AuthoredImpossible,
                );
                continue;
            };
            any = true;
            let h = format!("held.{fact}");
            self.set(a, &h, Json::from(val * scale), Evidence::Authored);
            self.set(
                a,
                &format!("{h}.by"),
                Json::from("import"),
                Evidence::Authored,
            );
            if let Some(r) = reasons.and_then(|r| r.get(k)) {
                if let Some(tag) = r.get("tag").and_then(Json::as_str) {
                    self.set(
                        a,
                        &format!("{h}.reason"),
                        Json::from(tag),
                        Evidence::Authored,
                    );
                }
                if r.get("secret").and_then(Json::as_bool) == Some(true) {
                    self.set(
                        a,
                        &format!("{h}.secret"),
                        Json::from(true),
                        Evidence::Authored,
                    );
                }
            }
            self.carried("held values (GM pins)", 1);
        }
        if any {
            let s = a.to_string();
            if !self.report.honesty_marks.contains(&s) {
                self.report.honesty_marks.push(s);
            }
        }
    }

    /// A system's `credits` (author, contact, created, version).
    fn system_credit(&mut self, sa: &Address, v: &Json) {
        let Some(c) = v.as_object() else { return };
        let t = |k: &str| c.get(k).and_then(Json::as_str).map(str::to_owned);
        if c.values().all(|x| x.as_str().is_none_or(str::is_empty)) {
            return;
        }
        self.record.credits.push(Credit {
            kind: "system".into(),
            title: None,
            creator: t("author"),
            url: None,
            site: None,
            contact: t("contact"),
            version: t("version"),
            created: t("created"),
            added: None,
            subjects: vec![sa.to_string()],
            chain: Json::Null,
        });
        self.carried("credits", 1);
    }

    fn orbit(
        &mut self,
        a: &Address,
        n: &Map<String, Json>,
        v: &Json,
        ids: &BTreeMap<String, Address>,
        by_id: &BTreeMap<String, &Map<String, Json>>,
    ) {
        let Some(o) = v.as_object() else {
            if !v.is_null() {
                self.report
                    .warnings
                    .push(format!("{a}: orbit is not an object"));
            }
            return;
        };
        let derived_orbit = n.contains_key("coOrbital");
        let ev = Evidence::Authored;
        let host = o.get("hostId").and_then(Json::as_str);
        if let Some(h) = host {
            match ids.get(h) {
                Some(ha) => self.set(a, "orbit.host", Json::from(ha.to_string()), ev),
                None => self
                    .report
                    .warnings
                    .push(format!("{a}: orbit host {h:?} not found")),
            }
        }
        if derived_orbit {
            // V3 derives a Lagrange-point orbit from its secondary every pass.
            bump(
                &mut self.report.derived_not_compared,
                "orbit (co-orbital, derived)",
            );
            return;
        }
        if let Some(el) = o.get("elements").and_then(Json::as_object) {
            let deg = m::PI / 180.0;
            for (k3, k4, s) in [
                ("a_AU", "orbit.semi_major_axis", AU),
                ("e", "orbit.eccentricity", 1.0),
                ("i_deg", "orbit.inclination", deg),
                ("Omega_deg", "orbit.ascending_node", deg),
                ("omega_deg", "orbit.argument_of_periapsis", deg),
                ("M0_rad", "orbit.mean_anomaly_at_epoch", 1.0),
            ] {
                if let Some(x) = num(el, k3) {
                    self.set(a, k4, Json::from(x * s), ev);
                }
            }
        }
        for (k, val) in o {
            match k.as_str() {
                "hostId" | "elements" => {}
                // V3 counts milliseconds; the fact table holds seconds.
                "t0" => match val.as_f64() {
                    Some(ms) => self.set(a, "orbit.epoch", Json::from(ms / 1000.0), ev),
                    None => self.set(a, "orbit.epoch", val.clone(), ev),
                },
                "isRetrogradeOrbit" | "resonance" | "frame" => {
                    self.set(a, &format!("v3.orbit.{k}"), val.clone(), ev)
                }
                "seed" | "lastEditedT0" => bump(&mut self.report.dropped, &format!("orbit.{k}")),
                "hostMu" | "n_rad_per_s" => {
                    if !self.compare_orbit(a, n, o, k, host.and_then(|h| by_id.get(h).copied())) {
                        bump(&mut self.report.derived_not_compared, &format!("orbit.{k}"));
                    }
                }
                _ => {
                    bump(&mut self.report.unclassified, &format!("orbit.{k}"));
                    self.set(a, &format!("v3.orbit.{k}"), val.clone(), ev);
                }
            }
        }
    }

    #[allow(clippy::too_many_arguments)]
    fn diff(
        &mut self,
        a: &Address,
        n: &Map<String, Json>,
        field: &str,
        v3: f64,
        v4: f64,
        tol: f64,
        via: &str,
    ) {
        let relative = if v3 == 0.0 {
            (v4 - v3).abs()
        } else {
            ((v4 - v3) / v3).abs()
        };
        self.report.differences.push(Difference {
            address: a.to_string(),
            name: n
                .get("name")
                .and_then(Json::as_str)
                .unwrap_or("")
                .to_owned(),
            field: field.to_owned(),
            v3,
            v4,
            relative,
            tolerance: tol,
            within: relative <= tol,
            via: via.to_owned(),
        });
    }

    /// Recompute a derived body field with V4 atoms. False when it cannot.
    fn compare(
        &mut self,
        a: &Address,
        n: &Map<String, Json>,
        k: &str,
        _by_id: &BTreeMap<String, &Map<String, Json>>,
    ) -> bool {
        let (Some(mass), Some(rkm)) = (num(n, "massKg"), num(n, "radiusKm")) else {
            return false;
        };
        if mass <= 0.0 || rkm <= 0.0 {
            return false;
        }
        // ER2: each block in force, with its settings in force.
        let eval = |id: &str| -> Option<f64> {
            sse_physics::run(id, &[mass, rkm * 1e3]).ok().map(|v| v[0])
        };
        match k {
            "densityGcm3" => {
                let Some(v3) = num(n, k) else { return false };
                let Some(v4) = eval("sse.planet.bulk_density") else {
                    return false;
                };
                self.diff(a, n, k, v3, v4 / 1e3, 0.01, "sse.planet.bulk_density");
                true
            }
            "calculatedGravity_ms2" => {
                let Some(v3) = num(n, k) else { return false };
                let Some(v4) = eval("sse.planet.surface_gravity") else {
                    return false;
                };
                self.diff(a, n, k, v3, v4, 0.01, "sse.planet.surface_gravity");
                true
            }
            _ => false,
        }
    }

    fn compare_orbit(
        &mut self,
        a: &Address,
        n: &Map<String, Json>,
        o: &Map<String, Json>,
        k: &str,
        host: Option<&Map<String, Json>>,
    ) -> bool {
        let Some(v3) = num(o, k) else { return false };
        let Some(hm) = host.and_then(|h| num(h, "massKg")) else {
            return false;
        };
        let field = format!("orbit.{k}");
        match k {
            "hostMu" => {
                let v4 = G * hm;
                // V3 orbits carry hostMu in m³/s² (orbits.ts). A value that matches in
                // km³/s² is a V3 data slip (the real Lunar Gateway, 18 Nov 2026): V4
                // recomputes it, so say so in the report rather than leave it unexplained.
                let via = if ((v3 * 1e9 - v4) / v4).abs() <= 1e-3 {
                    "G × host mass; V3 value is in km³/s², a V3 data slip (V3 uses m³/s²)"
                } else {
                    "G × host mass"
                };
                self.diff(a, n, &field, v3, v4, 1e-3, via);
                true
            }
            "n_rad_per_s" => {
                let Some(aau) = o
                    .get("elements")
                    .and_then(|e| e.get("a_AU"))
                    .and_then(Json::as_f64)
                else {
                    return false;
                };
                let bm = num(n, "massKg").unwrap_or(0.0);
                let Ok(p) = sse_physics::run("sse.orbit.period", &[aau * AU, hm + bm]) else {
                    return false;
                };
                self.diff(a, n, &field, v3, m::TAU / p[0], 5e-3, "sse.orbit.period");
                true
            }
            _ => false,
        }
    }
}

#[cfg(test)]
mod tests;

/// A V3 sea as V4 carries it: the liquid's substance id and what is dissolved.
pub type V3Sea = (Option<&'static str>, &'static [(&'static str, f64)]);

/// V3's sea liquids (its `liquids.json` names) as V4 seas: the liquid's sheet
/// substance id (`None`: water, which takes the climate pack's default make-up)
/// and what is dissolved in it, by share of the liquid's mass. `None` for a
/// V3 liquid with no surface sea on the master data sheet yet (molten rock and
/// metals, interior-only fluids), which the report lists.
///
/// - `salty-water`: Earth's sea, 3.5 % salt.
/// - `water-ammonia`: V3 melts it at 173 K, the eutectic, so the eutectic
///   make-up: 32.6 % ammonia (the sheet's water-ammonia solution).
pub fn sea_liquid(v3: Option<&str>) -> Option<V3Sea> {
    let name = v3.map(|c| c.trim().to_ascii_lowercase());
    Some(match name.as_deref() {
        None | Some("") | Some("water") | Some("h2o") => (None, &[]),
        Some("salty-water") | Some("brine") | Some("saline") => (None, &[("nacl", 0.035)]),
        Some("water-ammonia") => (None, &[("nh3", 0.326)]),
        Some("ammonia") => (Some("nh3"), &[]),
        Some("methane") => (Some("ch4"), &[]),
        Some("ethane") => (Some("c2h6"), &[]),
        Some("nitrogen") => (Some("n2"), &[]),
        Some("carbon-dioxide") => (Some("co2"), &[]),
        Some("hydrogen-sulfide") => (Some("h2s"), &[]),
        Some("sulfuric-acid") => (Some("h2so4"), &[]),
        Some("sulfur-dioxide") => (Some("so2"), &[]),
        _ => return None,
    })
}
