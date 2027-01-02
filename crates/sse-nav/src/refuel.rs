//! Refuelling as a ship's capability (V8 part 3c). Alex, 22 Nov: "fuel is
//! determined by ship and engine and fuel type - all physically modelled
//! ... Refuelling is a ship capability - it may need a port and exotic
//! fuel."
//!
//! A stop gives fuel only when three things agree: what the place holds (a
//! kind of source: a giant to skim, ice to crack, a port and its stock),
//! what the ship can do there (a scoop, an ice processor, docking), and the
//! fuels its engines and jump drive burn. Kinds, what they need and what
//! they give are pack data (`nav.voyage.refuel`), so a setting or Orac can
//! add one. A place lists kind ids; a port may add stock beyond the pack's
//! common list as `port:antimatter,tritium`.

use crate::Ship;
use serde::{Deserialize, Serialize};
use sse_core::order::Order as _;
use sse_reference::mixes::twin;
use sse_reference::Reference;
use std::collections::BTreeMap;

/// One kind of refuelling source.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct RefuelKind {
    /// Words for the leg ("a gas giant to skim").
    pub words: String,
    /// The ship capability it needs ("scoop"), if any.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub needs: Option<String>,
    /// Fuels it gives.
    pub gives: Vec<String>,
    /// Why it gives them (physics, for "Why?").
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub why: String,
    /// What it makes of what a world really holds (RF2), where the world's
    /// makeup is read; `gives` stands where it is not (another star's giant).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub makes: Vec<Make>,
    /// It takes in a world's air as it is, where there is at least this much
    /// of it, bar.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub air_from_bar: Option<f64>,
}

/// One thing a way of refuelling makes, and from what: the balanced reaction.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Make {
    /// The substance made, by its row on the sheet ("o2").
    pub gives: String,
    /// Moles of each thing used for a mole made: a substance, an element, or
    /// `isotope:<id>`.
    pub from: BTreeMap<String, f64>,
    /// Where those are taken from: surface (crust, sea, air and ice), or a
    /// giant's envelope.
    #[serde(default = "surface")]
    pub reach: String,
}
fn surface() -> String {
    "surface".into()
}

/// What one way of refuelling can give at a world, by substance, kilograms;
/// none: it may, but nothing says how much is there.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct SourceAt {
    pub way: String,
    pub gives: BTreeMap<String, Option<f64>>,
    /// Taken in flying: the speed it is met at, a low orbit's, m/s. What is
    /// taken in has to be brought up to it. None: taken standing still.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub met_m_s: Option<f64>,
}

/// What share of a source a ship keeps (`sse.flight.skim_kept`): all of what
/// it takes standing still, or where nobody has said what its exhaust does.
// plumbing: km/s as m/s, and a loss as nothing
fn kept(ship: &Ship, s: &SourceAt) -> f64 {
    let exhaust = 1000.0 * ship.exhaust_km_s;
    match s.met_m_s {
        Some(v) if exhaust > 0.0 => {
            let [k] = crate::sums::run("sse.flight.skim_kept", &[v, exhaust]);
            k.max(0.0)
        }
        _ => 1.0,
    }
}

/// Whether a ship can fill its tanks at a place, and with how much.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Fill {
    /// yes, some (not enough for full tanks), unknown (nothing says) or no.
    pub answer: Answer,
    /// The ways it would use, in words, or why it cannot.
    pub words: String,
    /// The most propellant it could have aboard here, kg, and by fuel.
    pub most_kg: f64,
    pub full_kg: f64,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub most_by_fuel_kg: BTreeMap<String, f64>,
    /// What filling up takes from the world, way by way (RF3); nothing where
    /// a port sells it or the world's makeup is not read.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub takes: Vec<Take>,
}

/// An amount made by one way of refuelling (RF3).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Take {
    pub way: String,
    /// The substance made.
    pub gives: String,
    pub kg: f64,
}
#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Answer {
    Yes,
    Some,
    Unknown,
    No,
}

/// What a fuel is made of: each substance in its tanks with its share by
/// mass. A reactant mix by its id, or a substance by its id or plain name.
pub fn parts(sheet: &Reference, fuel: &str) -> Option<Vec<(String, f64)>> {
    if let Some(mix) = sheet.mix(fuel) {
        let nuclear = mix.kind.nuclear();
        let mut out = vec![];
        for t in &mix.reactants {
            let share = match mix.usual.as_ref().and_then(|u| u.by_mass.get(&t.of)) {
                Some(s) => *s,
                None => t.n * sheet.term_molar_mass(&t.of, nuclear)?,
            };
            let (_, anti) = twin(&t.of);
            let id = match &t.kept_as {
                Some(k) if !anti => k.clone(),
                _ if nuclear => format!("isotope:{}", t.of),
                _ => t.of.clone(),
            };
            out.push((id, share));
        }
        let total: f64 = out.iter().map(|p| p.1).sum();
        return (total > 0.0).then(|| out.into_iter().map(|(id, s)| (id, s / total)).collect());
    }
    let id = sheet.tables.get("substances")?.iter().find(|(id, row)| {
        *id == fuel
            || row
                .get("names")
                .and_then(|n| n.get("plain")?.as_str())
                .is_some_and(|n| n == fuel)
    })?;
    Some(vec![(id.0.clone(), 1.0)])
}

/// A substance in plain words ("oxygen").
fn plain(sheet: &Reference, id: &str) -> String {
    if twin(id).1 {
        return "antimatter".into();
    }
    sheet
        .row("substances", id)
        .and_then(|r| r.get("names")?.get("plain")?.as_str())
        .unwrap_or(id)
        .to_string()
}

/// "a scoop", "an ice processor".
fn a_or_an(thing: &str) -> String {
    let an = thing.starts_with(['a', 'e', 'i', 'o', 'u']);
    format!("{} {thing}", if an { "an" } else { "a" })
}

/// The pack's refuelling rules.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct RefuelRules {
    pub kinds: BTreeMap<String, RefuelKind>,
}

impl Default for RefuelRules {
    fn default() -> Self {
        let k = |words: &str, needs: Option<&str>, gives: &[&str]| RefuelKind {
            words: words.into(),
            needs: needs.map(String::from),
            gives: gives.iter().map(|g| g.to_string()).collect(),
            why: String::new(),
            makes: vec![],
            air_from_bar: None,
        };
        let mut kinds = BTreeMap::new();
        kinds.insert(
            "skim".into(),
            k(
                "a gas giant to skim",
                Some("scoop"),
                &["hydrogen", "deuterium", "helium-3"],
            ),
        );
        kinds.insert(
            "ice".into(),
            k(
                "ice to crack",
                Some("ice processor"),
                &["water", "hydrogen", "hydrogen-oxygen", "deuterium"],
            ),
        );
        kinds.insert(
            "port".into(),
            k(
                "a port",
                Some("docking"),
                &["hydrogen", "water", "hydrogen-oxygen", "deuterium"],
            ),
        );
        RefuelRules { kinds }
    }
}

/// The fuels a ship needs at a stop: its engines' and its jump drive's.
pub fn needs(ship: &Ship) -> Vec<String> {
    let mut out: Vec<String> = ship.fuels.clone();
    if let Some(j) = &ship.ftl {
        if !out.contains(&j.fuel) {
            out.push(j.fuel.clone());
        }
    }
    out
}

impl RefuelRules {
    /// Words for an entry ("port:antimatter" reads "a port (antimatter)").
    pub fn words(&self, entry: &str) -> String {
        let (id, stock) = split(entry);
        let base = self
            .kinds
            .get(id)
            .map(|k| k.words.clone())
            .unwrap_or_else(|| id.to_string());
        if stock.is_empty() {
            base
        } else {
            format!("{base} ({})", stock.join(", "))
        }
    }

    /// What one entry gives.
    pub fn gives(&self, entry: &str) -> Vec<String> {
        let (id, stock) = split(entry);
        let mut out = self
            .kinds
            .get(id)
            .map(|k| k.gives.clone())
            .unwrap_or_default();
        for s in stock {
            if !out.contains(&s) {
                out.push(s);
            }
        }
        out
    }

    /// Whether the ship can use this entry: it has the capability, and the
    /// entry gives every fuel the ship burns. An unknown kind gives nothing.
    pub fn usable(&self, ship: &Ship, entry: &str) -> Result<(), String> {
        let (id, _) = split(entry);
        let Some(kind) = self.kinds.get(id) else {
            return Err(format!("{id} is not a refuelling kind in this setting"));
        };
        if let Some(need) = &kind.needs {
            if !ship.can(need) {
                return Err(format!("needs {}", a_or_an(need)));
            }
        }
        let gives = self.gives(entry);
        let missing: Vec<String> = needs(ship)
            .into_iter()
            .filter(|f| !gives.contains(f))
            .collect();
        if missing.is_empty() {
            Ok(())
        } else {
            Err(format!("has no {}", missing.join(" or ")))
        }
    }

    /// Whether the ship can fill up at a world whose makeup is known, all the
    /// ways it has taken together (methane from the air, oxygen from ice), and
    /// the most it could have aboard. A port among `entries` sells all it
    /// needs of what it stocks.
    pub fn fill(
        &self,
        sheet: &Reference,
        ship: &Ship,
        sources: &[SourceAt],
        entries: &[String],
    ) -> Fill {
        self.fill_to(sheet, ship, sources, entries, None)
    }

    /// The same, filling no further than `to_kg` aboard.
    pub fn fill_to(
        &self,
        sheet: &Reference,
        ship: &Ship,
        sources: &[SourceAt],
        entries: &[String],
        to_kg: Option<f64>,
    ) -> Fill {
        let full_kg = 1000.0 * (ship.wet_t - ship.dry_t).max(0.0);
        let now_kg = (1000.0 * ship.propellant_t.unwrap_or(full_kg / 1000.0)).min(full_kg);
        // Full already: whether it could fill up again from empty.
        let room_kg = match to_kg {
            Some(to) => (to.min(full_kg) - now_kg).max(0.0),
            None if now_kg < full_kg => full_kg - now_kg,
            None => full_kg,
        };
        let mut wanted: Vec<(String, f64)> = vec![];
        let sold: Vec<String> = entries
            .iter()
            .filter(|e| {
                self.kinds
                    .get(split(e).0)
                    .is_some_and(|k| k.makes.is_empty() && k.air_from_bar.is_none())
                    && self.able(ship, split(e).0)
            })
            .flat_map(|e| self.gives(e))
            .collect();
        let port = entries
            .iter()
            .find(|e| split(e).0 == "port")
            .map(|e| self.words(e));
        let mut used: Vec<String> = vec![];
        let (mut lacks, mut dark, mut tools, mut dear) = (vec![], vec![], vec![], vec![]);
        let mut share = 1.0_f64;
        let mut by_fuel = BTreeMap::new();
        let fuels = needs(ship);
        let burnt = ship.fuels.len().max(1) as f64;
        let say = |out: &mut Vec<String>, w: String| {
            if !out.contains(&w) {
                out.push(w)
            }
        };
        for f in &fuels {
            // What its own tank takes of the room, and a jump drive's own tank.
            let want_kg = if ship.fuels.contains(f) {
                room_kg
                    * ship
                        .fuel_shares
                        .as_ref()
                        .and_then(|s| s.get(f).copied())
                        .unwrap_or(1.0 / burnt)
            } else {
                1000.0 * ship.ftl.as_ref().map_or(0.0, |j| j.tank_t)
            };
            if sold.contains(f) {
                say(&mut used, port.clone().unwrap_or_else(|| "a port".into()));
                by_fuel.insert(f.clone(), 1.0);
                continue;
            }
            let Some(parts) = parts(sheet, f) else {
                say(&mut lacks, f.clone());
                continue;
            };
            let mut of_this = 1.0_f64;
            for (id, by_mass) in &parts {
                let (mut kg, mut unsure, mut needs_tool, mut loses) = (0.0, false, None, None);
                // The way that gives most of it, for the words, unless one
                // already named gives it too.
                let mut best: Option<(f64, String)> = None;
                let mut named = false;
                for s in sources {
                    let Some(held) = s.gives.get(id) else {
                        continue;
                    };
                    if !self.able(ship, &s.way) {
                        needs_tool = self.kinds.get(&s.way).and_then(|k| k.needs.clone());
                        continue;
                    }
                    let share = kept(ship, s);
                    if share <= 0.0 {
                        loses = s.met_m_s;
                        continue;
                    }
                    match held.map(|x| x * share).as_ref() {
                        Some(x) if *x > 0.0 => {
                            kg += x;
                            let w = self.words(&s.way);
                            named |= used.contains(&w);
                            if best.as_ref().is_none_or(|(m, _)| x > m) {
                                best = Some((*x, w));
                            }
                        }
                        Some(_) => {}
                        None => unsure = true,
                    }
                }
                if let Some((_, w)) = best.filter(|_| !named) {
                    used.push(w);
                }
                let want = want_kg * by_mass;
                if ship.fuels.contains(f) {
                    wanted.push((id.clone(), want));
                }
                if kg > 0.0 {
                    if want > 0.0 {
                        of_this = of_this.min(kg / want);
                    }
                } else if unsure {
                    say(&mut dark, plain(sheet, id));
                } else if let Some(v) = loses {
                    say(
                        &mut dear,
                        format!(
                            "would spend more than it scoops: what it takes in has to be brought up to {:.0} km/s, and its exhaust leaves at {:.1}",
                            v / 1000.0,
                            ship.exhaust_km_s
                        ),
                    );
                } else if let Some(t) = needs_tool {
                    say(&mut tools, t);
                } else {
                    say(&mut lacks, plain(sheet, id));
                }
            }
            if ship.fuels.contains(f) {
                by_fuel.insert(f.clone(), of_this);
            }
            share = share.min(of_this);
        }
        let stuck = |words: String, answer| Fill {
            answer,
            words,
            most_kg: now_kg,
            full_kg,
            most_by_fuel_kg: BTreeMap::new(),
            takes: vec![],
        };
        if !lacks.is_empty() {
            return stuck(format!("has no {}", lacks.join(" or ")), Answer::No);
        }
        if !dear.is_empty() {
            return stuck(dear.join(" and "), Answer::No);
        }
        if !tools.is_empty() {
            return stuck(
                format!(
                    "needs {}",
                    tools
                        .iter()
                        .map(|t| a_or_an(t))
                        .collect::<Vec<_>>()
                        .join(" and ")
                ),
                Answer::No,
            );
        }
        if !dark.is_empty() {
            return stuck(
                format!("nothing says how much {} it has", dark.join(" or ")),
                Answer::Unknown,
            );
        }
        if fuels.is_empty() {
            return match self.any(ship, sources, entries) {
                Some(w) => Fill {
                    answer: Answer::Yes,
                    words: w,
                    most_kg: to_kg.map_or(full_kg, |to| to.min(full_kg).max(now_kg)),
                    full_kg,
                    most_by_fuel_kg: BTreeMap::new(),
                    takes: vec![],
                },
                None => stuck("has no fuel".into(), Answer::No),
            };
        }
        let most_kg = if to_kg.is_some() || now_kg < full_kg {
            now_kg + room_kg * share
        } else {
            full_kg
        };
        // Full tanks take nothing: what filling from empty would take is not what this stop does.
        let takes = if to_kg.is_some() || now_kg < full_kg {
            wanted
                .iter()
                .flat_map(|(id, kg)| self.draw(ship, sources, id, kg * share))
                .collect()
        } else {
            vec![]
        };
        Fill {
            answer: if share >= 1.0 {
                Answer::Yes
            } else {
                Answer::Some
            },
            words: used.join(" and "),
            most_kg,
            full_kg,
            most_by_fuel_kg: by_fuel
                .keys()
                .filter(|f| ship.fuels.contains(f))
                .map(|f| {
                    let of = ship
                        .fuel_shares
                        .as_ref()
                        .and_then(|s| s.get(f).copied())
                        .unwrap_or(1.0 / burnt);
                    (f.clone(), most_kg * of)
                })
                .collect(),
            takes,
        }
    }

    /// `kg` of a substance drawn from a world's sources by the ways the ship
    /// has, the one that gives most first; less where there is less.
    pub fn draw(&self, ship: &Ship, sources: &[SourceAt], id: &str, kg: f64) -> Vec<Take> {
        let mut from: Vec<(&str, f64, f64)> = sources
            .iter()
            .filter(|s| self.able(ship, &s.way))
            .filter_map(|s| {
                let share = kept(ship, s);
                Some((s.way.as_str(), (*s.gives.get(id)?)? * share, share))
            })
            .filter(|(_, held, _)| *held > 0.0)
            .collect();
        from.order_by(|a, b| b.1.total_cmp(&a.1).then(a.0.cmp(b.0)));
        let mut left = kg;
        let mut out = vec![];
        for (way, held, share) in from {
            if left <= 0.0 {
                break;
            }
            let took = left.min(held);
            left -= took;
            out.push(Take {
                way: way.into(),
                gives: id.into(),
                // What the world gives up: what is kept, and what was burned to keep it.
                kg: took / share,
            });
        }
        out
    }

    /// As [`RefuelRules::fill_to`], at a place whose sources may be unknown:
    /// there, by what kind of place it is, and nothing is counted as taken.
    pub fn fill_at(
        &self,
        ship: &Ship,
        at: &crate::voyage::VoyageSystem,
        to_kg: Option<f64>,
    ) -> Fill {
        if let Some(s) = &at.sources {
            return self.fill_to(&crate::mix::sheet(), ship, s, &at.fuel, to_kg);
        }
        let full_kg = 1000.0 * (ship.wet_t - ship.dry_t).max(0.0);
        let now_kg = (1000.0 * ship.propellant()).min(full_kg);
        let (answer, words, most_kg) = match self.offers(ship, &at.fuel) {
            Some(w) => (
                Answer::Yes,
                w,
                to_kg.unwrap_or(full_kg).min(full_kg).max(now_kg),
            ),
            None => (
                Answer::No,
                at.fuel
                    .first()
                    .and_then(|e| self.usable(ship, e).err())
                    .unwrap_or_else(|| "has no fuel".into()),
                now_kg,
            ),
        };
        Fill {
            answer,
            words,
            most_kg,
            full_kg,
            most_by_fuel_kg: BTreeMap::new(),
            takes: vec![],
        }
    }

    /// A ship that says nothing of its fuel uses whatever its ways find.
    fn any(&self, ship: &Ship, sources: &[SourceAt], entries: &[String]) -> Option<String> {
        sources
            .iter()
            .filter(|s| s.gives.values().any(|g| g.is_some_and(|x| x > 0.0)))
            .filter(|s| kept(ship, s) > 0.0)
            .map(|s| s.way.as_str())
            .chain(entries.iter().map(|e| split(e).0))
            .find(|w| self.able(ship, w))
            .map(|w| self.words(w))
    }

    /// Whether the ship has what a way needs.
    fn able(&self, ship: &Ship, way: &str) -> bool {
        self.kinds
            .get(way)
            .is_some_and(|k| k.needs.as_deref().is_none_or(|n| ship.can(n)))
    }

    /// Whether the ship has what an entry's way needs, whatever it burns.
    pub fn usable_way(&self, ship: &Ship, entry: &str) -> bool {
        self.able(ship, split(entry).0)
    }

    /// As [`RefuelRules::offers`], at a place whose sources may be known.
    pub fn offers_at(&self, ship: &Ship, at: &crate::voyage::VoyageSystem) -> Option<String> {
        match &at.sources {
            Some(s) => {
                let f = self.fill(&crate::mix::sheet(), ship, s, &at.fuel);
                (f.answer == Answer::Yes).then_some(f.words)
            }
            None => self.offers(ship, &at.fuel),
        }
    }

    /// Why a place's fuel does not suit the ship, in words.
    pub fn refusal_at(&self, ship: &Ship, at: &crate::voyage::VoyageSystem, entry: &str) -> String {
        match &at.sources {
            Some(s) => self.fill(&crate::mix::sheet(), ship, s, &at.fuel).words,
            None => self.usable(ship, entry).err().unwrap_or_default(),
        }
    }

    /// The first entry at a place the ship can refuel from, in words.
    pub fn offers(&self, ship: &Ship, entries: &[String]) -> Option<String> {
        entries
            .iter()
            .find(|e| self.usable(ship, e).is_ok())
            .map(|e| self.words(e))
    }
}

fn split(entry: &str) -> (&str, Vec<String>) {
    match entry.split_once(':') {
        Some((id, rest)) => (
            id.trim(),
            rest.split(',')
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .collect(),
        ),
        None => (entry.trim(), vec![]),
    }
}
