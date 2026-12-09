//! Push to the store (PS2): plan what a pick would send, and make the pack.
//! The walker and the pack maker are `sse_pack::push`; this gathers the
//! packs it looks in: the stack's built-in packs (they ship with the app),
//! the packs the caller gives with their places, and the campaign's own
//! designs from the record (the user's, unpublished).

use crate::protocol::args;
use crate::*;
use sse_pack::push::{self as push, Place, PushMeta, Source};

/// The pseudo-pack the campaign's own designs are read from.
pub(crate) const CAMPAIGN_DESIGNS: &str = "campaign.designs";

fn place_of(v: Option<&str>, id: &str) -> Result<Place, Response> {
    Ok(match v {
        None => Place::of_id(id),
        Some("app") => Place::App,
        Some("store") => Place::Store,
        Some("mine") => Place::Mine,
        Some("file") => Place::File,
        Some(x) => {
            return Err(err(
                "bad_place",
                format!("{x} is not a place: app, store, mine or file"),
            ))
        }
    })
}

/// A pack document as a source: its id, version, licence and fingerprint
/// read from the manifest, which must load.
fn source_of(doc: &serde_json::Value, place: Place) -> Result<Source, String> {
    let m = sse_pack::PackManifest::from_value(doc).map_err(|e| e.to_string())?;
    Ok(Source {
        id: m.id.clone(),
        version: m.version.clone(),
        fingerprint: m.fingerprint(),
        licence: m.licence.clone(),
        place,
        other: doc
            .get("provides")
            .and_then(|p| p.get("other"))
            .cloned()
            .unwrap_or(serde_json::Value::Object(Default::default())),
    })
}

/// The keys the walker could reach from a pick: the picked families' keys
/// and every key a row points to. A built-in pack carrying none of them is
/// never read.
fn reachable_keys(pick: &[String]) -> Vec<String> {
    let mut out: Vec<String> = pick
        .iter()
        .filter(|p| !p.starts_with("pack:"))
        .filter_map(|p| p.split('/').next().map(String::from))
        .collect();
    for k in sse_pack::keys::table() {
        for r in k.refers_to.iter().flatten() {
            out.extend(
                r.to.iter()
                    .filter_map(|t| t.split('/').next().map(String::from)),
            );
        }
    }
    out.sort();
    out.dedup();
    out
}

/// The standard parts a plan uses, as their sources hold them (for drawing
/// the made pack's designs; never sent). None when it uses none.
fn standard_parts(sources: &[Source], plan: &push::Plan) -> Option<Vec<serde_json::Value>> {
    let mut out = Vec::new();
    for (pack, things) in &plan.standard {
        let Some(src) = sources.iter().find(|s| &s.id == pack) else {
            continue;
        };
        let parts = src
            .other
            .get("palette")
            .and_then(|p| p.get("parts"))
            .and_then(|p| p.as_array());
        for t in things {
            let Some(id) = t.strip_prefix("palette/parts/") else {
                continue;
            };
            if let Some(p) = parts.and_then(|ps| {
                ps.iter()
                    .find(|p| p.get("id").and_then(|v| v.as_str()) == Some(id))
            }) {
                out.push(p.clone());
            }
        }
    }
    (!out.is_empty()).then_some(out)
}

impl Kernel {
    pub(crate) fn plan_push(
        &mut self,
        args::PlanPush { pick, packs, make }: args::PlanPush,
    ) -> Result<Response, Response> {
        let mut given = Vec::new();
        for (i, p) in packs.iter().enumerate() {
            let doc = p.get("pack").unwrap_or(p);
            let id = doc.get("id").and_then(|v| v.as_str()).unwrap_or_default();
            let place = place_of(p.get("place").and_then(|v| v.as_str()), id)?;
            given.push(
                source_of(doc, place).map_err(|e| err("bad_pack", format!("pack {i}: {e}")))?,
            );
        }
        // The stack's built-in packs, bottom first, unless given: they ship
        // with the app. Only one that carries a key the walk can reach is read.
        let keys = reachable_keys(&pick);
        let mut sources: Vec<Source> = Vec::new();
        if let Some((stack, _)) = &self.stack {
            for (id, _, _) in &stack.packs {
                if given.iter().any(|s| &s.id == id) {
                    continue;
                }
                let Some(dir) = id.strip_prefix("sse.") else {
                    continue;
                };
                let path = format!("packs/{dir}/pack.json");
                if !sse_builtin::paths().any(|p| p == path) {
                    continue;
                }
                let text = sse_builtin::text(&path);
                if !keys.iter().any(|k| text.contains(&format!("\"{k}\""))) {
                    continue;
                }
                if let Ok(doc) = serde_json::from_str::<serde_json::Value>(text) {
                    if let Ok(s) = source_of(&doc, Place::App) {
                        sources.push(s);
                    }
                }
            }
        }
        // The floor packs of the keys the walk can reach (the parts palette
        // comes from base-parts when no loaded pack carries one): they ship
        // with the app too.
        for k in &keys {
            let Some(row) = sse_pack::keys::key(k) else {
                continue;
            };
            let Some((path, dir)) = row.floor_file() else {
                continue;
            };
            let id = format!("sse.{dir}");
            if row.floor_is_file()
                || sources.iter().chain(&given).any(|s| s.id == id)
                || !sse_builtin::paths().any(|p| p == path)
            {
                continue;
            }
            if let Ok(doc) = serde_json::from_str::<serde_json::Value>(sse_builtin::text(&path)) {
                if let Ok(s) = source_of(&doc, Place::App) {
                    sources.insert(0, s);
                }
            }
        }
        sources.extend(given);
        // The campaign's own designs, on top: the user's, unpublished.
        if let Some(u) = &self.universe {
            let designs: Vec<serde_json::Value> = sse_record::designs::designs_at(
                u.chronicle.events(),
                sse_chronicle::UniverseTime::seconds(i64::MAX),
            )
            .into_iter()
            .filter_map(|r| serde_json::from_str(&r.design).ok())
            .collect();
            if !designs.is_empty() {
                sources.push(Source {
                    id: CAMPAIGN_DESIGNS.into(),
                    version: "0.0.0".into(),
                    fingerprint: String::new(),
                    licence: String::new(),
                    place: Place::Mine,
                    other: serde_json::json!({ "designs": designs }),
                });
            }
        }
        let plan = push::plan(&sources, &pick);
        let plan_json = serde_json::to_value(&plan).expect("plain");
        let Some(make) = make else {
            return Ok(Response::PushPlanned {
                plan: plan_json,
                pack: None,
                fingerprint: None,
                renamed: None,
                refused: None,
                drawn: None,
            });
        };
        let meta: PushMeta =
            serde_json::from_value(make).map_err(|e| err("bad_request", format!("make: {e}")))?;
        Ok(match push::make_pack(&sources, &plan, &meta) {
            Ok(made) => Response::PushPlanned {
                plan: plan_json,
                fingerprint: sse_pack::PackManifest::from_value(&made.pack)
                    .ok()
                    .map(|m| m.fingerprint()),
                drawn: standard_parts(&sources, &plan),
                pack: Some(made.pack),
                renamed: (!made.renamed.is_empty()).then_some(made.renamed),
                refused: None,
            },
            Err(why) => Response::PushPlanned {
                plan: plan_json,
                pack: None,
                fingerprint: None,
                renamed: None,
                refused: Some(why),
                drawn: None,
            },
        })
    }
}
