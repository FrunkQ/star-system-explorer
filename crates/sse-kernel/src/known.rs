//! SV1 through the kernel: `known_to`, `set_known`, `undo_known` and
//! `known_in` (secrets and visibility design 3 to 7). Every answer is read off
//! the scene each audience would be sent, so what the GM is told a seat
//! knows is exactly what reaches that seat.

use crate::protocol::args;
use crate::protocol::Response;
use crate::{err, latest_hash, Kernel};
use sse_chronicle::{Publisher, UniverseTime};
use sse_core::cbor::Value;
use sse_core::order::Order as _;
use sse_core::{Address, ContentHash};
use sse_observe::known::{covers, exceptions, KnownChange, Landmark};
use sse_observe::scene::{Scene, GM};
use sse_observe::EVERYONE;
use std::collections::{BTreeMap, BTreeSet};

/// What a thing is built to.
const PLAN: &str = "construct.design";

fn bad(code: &str, m: impl Into<String>) -> Response {
    err(code, m)
}

/// Whether `x` goes round `centre`, straight or through what it goes round (a
/// moon of its planet), by the one rule for hosts.
fn goes_round(state: &sse_chronicle::State, x: &Address, centre: &Address) -> bool {
    let mut at = x.clone();
    for _ in 0..sse_core::body::MAX_HOSTS {
        match sse_core::body::host_of(&at, state.facts.get(&at)) {
            Some(h) if h == *centre => return true,
            Some(h) => at = h,
            None => return false,
        }
    }
    false
}

impl Kernel {
    fn known_setup(&self) -> Result<sse_observe::ObserveSetup, Response> {
        self.observe.setup.clone().ok_or_else(|| {
            bad(
                "no_data_views",
                "the pack stack defines no data views (provides.other.observe)",
            )
        })
    }

    /// The fact a thing made with `known` carries from its first event, so no
    /// player's screen is ever sent it in between (`create`, `make_thing`,
    /// `adopt_dressing`): `gm_only`, or the address of a thing already there
    /// that it is as known as. Showing it later is a dated reveal.
    pub(crate) fn starts_known(
        &mut self,
        known: Option<&str>,
    ) -> Result<Option<(String, String)>, Response> {
        match known {
            None => Ok(None),
            Some("gm_only") => {
                let view = self.observe.setup.as_ref().map_or_else(
                    || sse_observe::GM_ONLY_VIEW.to_string(),
                    |s| s.landmarks().gm_only,
                );
                Ok(Some((sse_observe::players_field(), view)))
            }
            Some(x) if x.contains(':') => {
                let with = self.known_address(x)?;
                Ok(Some((sse_observe::KNOWN_WITH.into(), with.to_string())))
            }
            Some(x) => Err(bad(
                "bad_landmark",
                format!("{x:?}: a new thing starts gm_only, or as known as another (its address)"),
            )),
        }
    }

    /// Which of these places and things `audience` may not hear of: the GM's
    /// scene holds it and theirs does not. What a list of the record's items
    /// (links, lights, holdings) leaves out for them, so an item everyone may
    /// see never names a thing they have not been shown.
    pub(crate) fn kept_from<'a>(
        &mut self,
        audience: &str,
        at_s: Option<i64>,
        named: impl IntoIterator<Item = &'a Address>,
    ) -> Result<BTreeSet<Address>, Response> {
        let mut out = BTreeSet::new();
        if audience == GM || self.observe.setup.is_none() {
            return Ok(out);
        }
        let at_s = at_s.unwrap_or(i64::MAX);
        for a in named.into_iter().collect::<BTreeSet<_>>() {
            if !self.in_scene(audience, a, at_s)? && self.in_scene(GM, a, at_s)? {
                out.insert(a.clone());
            }
        }
        Ok(out)
    }

    /// Leaves out of a system's facts the things `audience` may not hear of,
    /// and the plans of those they know no plan of. Says if anything went.
    pub(crate) fn leave_untold(
        &mut self,
        audience: &str,
        system: &Address,
        at_s: Option<i64>,
        facts: &mut BTreeMap<Address, BTreeMap<String, Value>>,
    ) -> Result<bool, Response> {
        if audience == GM {
            return Ok(false);
        }
        let told = self.known_scene(audience, system, at_s.unwrap_or(i64::MAX))?;
        let shown: BTreeMap<&Address, Option<&Value>> = told
            .subjects
            .iter()
            .map(|s| {
                let plan = s.facts.iter().find(|f| f.field == PLAN);
                (&s.address, plan.and_then(|f| f.value.as_ref()))
            })
            .collect();
        let mut kept = false;
        facts.retain(|a, r| match shown.get(a) {
            Some(plan) => {
                if r.get(PLAN) != *plan {
                    kept = true;
                    r.remove(PLAN);
                    r.extend(plan.map(|v| (PLAN.to_string(), v.clone())));
                }
                true
            }
            // What nobody has a word for is no secret: only what is built is.
            None => {
                let built = r.contains_key(PLAN);
                kept |= built;
                !built
            }
        });
        Ok(kept)
    }

    fn in_scene(&mut self, audience: &str, a: &Address, at_s: i64) -> Result<bool, Response> {
        let scene = self.known_scene(audience, a, at_s)?;
        Ok(scene.subjects.iter().any(|x| x.address == *a))
    }

    /// The things ground on `world` was worked for that `audience` has not
    /// been shown. `at_s` is the date of the ground; what they know is what
    /// they know now, as in the scenes they are sent. A thing no longer there
    /// at all counts as not shown: ground outlasts what it was dug for, and
    /// must not tell of it then.
    pub(crate) fn works_kept_from(
        &mut self,
        audience: &str,
        world: &Address,
        at_s: Option<i64>,
    ) -> Result<BTreeSet<Address>, Response> {
        let mut out = BTreeSet::new();
        if audience == GM || self.observe.setup.is_none() {
            return Ok(out);
        }
        let at = UniverseTime::seconds(at_s.unwrap_or(i64::MAX));
        let events = self.universe()?.record.events();
        let things: BTreeSet<Address> = sse_record::groundworks::history(events, at)
            .into_iter()
            .filter(|g| g.world == *world && g.until_s.is_none())
            .filter_map(|g| g.made_for)
            .collect();
        for a in things {
            if !self.in_scene(audience, &a, i64::MAX)? {
                out.insert(a);
            }
        }
        Ok(out)
    }

    fn known_address(&mut self, address: &str) -> Result<Address, Response> {
        let a: Address = address
            .parse()
            .map_err(|e| bad("bad_address", format!("{e}")))?;
        let u = self.universe()?;
        if !u.root.contains(&a) {
            return Err(bad(
                "bad_address",
                format!("{a} is not in universe {}", u.root),
            ));
        }
        Ok(a)
    }

    fn known_now(&mut self, at_s: Option<i64>) -> Result<i64, Response> {
        let u = self.universe()?;
        // With no time asked: the campaign's now as set, else the universe's
        // present or the latest time any event in the record speaks of,
        // whichever is later (never the origin, which would read a reveal
        // made at the present as not yet made).
        Ok(at_s.unwrap_or_else(|| {
            crate::orbits::campaign_now(&u.chronicle, &u.root)
                .0
                .unwrap_or_else(|| {
                    u.chronicle
                        .events()
                        .iter()
                        .map(|e| e.body.occurred_at.s.max(e.body.activated_at.s))
                        .max()
                        .unwrap_or(0)
                        .max(crate::clock::present_s())
                })
        }))
    }

    /// The audiences a GM sets knowledge for: everyone (the table), then
    /// every other seat's audience, each with a label.
    fn known_audiences(&mut self) -> Result<Vec<(String, String)>, Response> {
        let reg = self.observe.intents.clone();
        let u = self.universe()?;
        let mut out = vec![(EVERYONE.to_string(), "The table".to_string())];
        for s in sse_trigger::intents::seats(&reg, &u.record) {
            // A seat playing several roles is told through each of them.
            if s.authority == sse_trigger::intents::Authority::Gm
                || s.audience == GM
                || s.audience.contains(sse_core::access::JOIN)
                || out.iter().any(|(a, _)| *a == s.audience)
            {
                continue;
            }
            let label = if s.label.is_empty() {
                s.audience.clone()
            } else {
                s.label.clone()
            };
            out.push((s.audience.clone(), label));
        }
        Ok(out)
    }

    fn known_scene(
        &mut self,
        audience: &str,
        scope: &Address,
        at_s: i64,
    ) -> Result<Scene, Response> {
        match self.scene_op(audience.into(), scope.to_string(), None, at_s, None)? {
            Response::Scene { scene, .. } => {
                Ok(serde_json::from_value(scene).expect("scenes round-trip"))
            }
            other => Err(other),
        }
    }

    pub(crate) fn known_to(
        &mut self,
        args::KnownTo {
            address,
            field,
            roles,
            at_s,
        }: args::KnownTo,
    ) -> Result<Response, Response> {
        let address: &str = &address;
        let field: Option<&str> = field.as_deref();
        let setup = self.known_setup()?;
        let a = self.known_address(address)?;
        let at_s = self.known_now(at_s)?;
        let marks = setup.landmarks();
        let views = setup.views_by_id();
        let gm = self.known_scene(GM, &a, at_s)?;
        let all: Vec<String> = gm
            .subjects
            .iter()
            .find(|s| s.address == a)
            .map(|s| s.facts.iter().map(|f| f.field.clone()).collect())
            .unwrap_or_default();
        let mut rows = Vec::new();
        let mut audiences = self.known_audiences()?;
        for r in roles.unwrap_or_default() {
            if r.audience == GM || audiences.iter().any(|(a, _)| *a == r.audience) {
                continue;
            }
            sse_core::access::audience_name(&r.audience).map_err(|e| bad("bad_audience", e))?;
            audiences.push((r.audience, r.label));
        }
        for (aud, label) in audiences {
            let scene = self.known_scene(&aud, &a, at_s)?;
            let sub = scene.subjects.iter().find(|s| s.address == a);
            // The lines this audience is not sent a value for (pencil on the card).
            let withheld: Vec<&String> = all
                .iter()
                .filter(|f| {
                    !sub.is_some_and(|s| {
                        s.facts
                            .iter()
                            .any(|x| &x.field == *f && x.placeholder.is_none())
                    })
                })
                .collect();
            let u = self.universe()?;
            let state = u.chronicle.state_at(UniverseTime::seconds(at_s));
            let rung = match sub {
                Some(s) => s.view.clone(),
                None => sse_observe::effective_view(&state, &a, &aud, &setup.campaign),
            };
            let v = views.get(&rung);
            let thing = match (sub, v) {
                (None, _) => Landmark::GmOnly,
                (Some(_), Some(v)) => marks.of(v),
                (Some(_), None) => Landmark::HeardOf,
            };
            let ex = exceptions(&state, &a, &aud);
            let covers = covers(&state, &a, &aud);
            let landmark = match field {
                None => thing,
                // A tag is there or it is not: no placeholder stands for one.
                Some(f) if f.starts_with("tag.") => {
                    if sub.is_some_and(|s| s.tags.iter().any(|t| *t == f[4..])) {
                        Landmark::Known
                    } else {
                        Landmark::GmOnly
                    }
                }
                Some(f) => match (ex.get(f), sub) {
                    (Some(l), _) if thing != Landmark::GmOnly => *l,
                    (_, None) => Landmark::GmOnly,
                    (_, Some(s)) => match s.facts.iter().find(|x| x.field == f) {
                        Some(x) if x.placeholder.is_none() => Landmark::Known,
                        Some(_) => Landmark::HeardOf,
                        None => Landmark::GmOnly,
                    },
                },
            };
            // A change for this audience here that has not reached them yet.
            let pending = u
                .chronicle
                .events()
                .iter()
                .filter(|e| {
                    e.body.kind == sse_chronicle::kinds::OBSERVE_GRANT
                        && e.body.activated_at > UniverseTime::seconds(at_s)
                        && e.body.subject.contains(&a)
                        && matches!(&e.body.payload.data, Some(sse_core::cbor::Value::Map(m))
                            if m.get("audience") == Some(&sse_core::cbor::Value::Text(aud.clone())))
                })
                .map(|e| e.body.activated_at.s)
                .min();
            // A cover that waits on a thing they have since heard of is over.
            let mut cover = Vec::new();
            for (f, (set_for, c)) in covers {
                if let Some(t) = &c.until {
                    if self.in_scene(&aud, t, at_s)? {
                        continue;
                    }
                }
                let told = match &c.told {
                    sse_core::cbor::Value::Text(t) => t.clone(),
                    v => serde_json::to_string(v).expect("facts are plain data"),
                };
                let mut row = serde_json::json!({
                    "field": f,
                    "told": told,
                    "value": c.told,
                    "set_for": set_for,
                });
                if let Some(t) = &c.until {
                    row["until"] = t.to_string().into();
                }
                cover.push(row);
            }
            let mut row = serde_json::json!({
                "audience": aud,
                "label": label,
                "rung": rung,
                "rung_label": v.map_or(rung.as_str(), |v| v.label.as_str()),
                "landmark": landmark.id(),
                "top": rung == marks.known,
                "exceptions": ex.iter().map(|(f, l)| serde_json::json!({"field": f, "landmark": l.id()})).collect::<Vec<_>>(),
                "cover": cover,
                "withheld": withheld,
            });
            if let Some(p) = pending {
                row["from_s"] = p.into();
            }
            rows.push(row);
        }
        let mut value =
            serde_json::json!({"address": a.to_string(), "at_s": at_s, "audiences": rows});
        if let Some(f) = field {
            value["field"] = f.into();
        }
        Ok(Response::KnownTo { value })
    }

    #[allow(clippy::too_many_arguments)]
    pub(crate) fn set_known(
        &mut self,
        args::SetKnown {
            address,
            audience,
            landmark,
            field,
            scope,
            told,
            from_s,
            at_s,
        }: args::SetKnown,
    ) -> Result<Response, Response> {
        let address: &str = &address;
        let audience: &str = &audience;
        let landmark: Option<&str> = landmark.as_deref();
        let field: Option<&str> = field.as_deref();
        let scope: Option<&serde_json::Value> = scope.as_ref();
        let setup = self.known_setup()?;
        if audience == GM || audience.is_empty() || audience.contains('.') {
            return Err(bad(
                "bad_audience",
                "set what a player audience knows (not the GM; no dots in the id)",
            ));
        }
        let to = match landmark {
            None => None,
            Some(l) => Some(Landmark::parse(l).ok_or_else(|| {
                bad(
                    "bad_landmark",
                    format!("{l:?}: a landmark is gm_only, heard_of or known"),
                )
            })?),
        };
        if let Some(f) = field {
            // A tag is a fact on its thing, shown as a tag: who knows it is
            // set the same way.
            let tag = f.strip_prefix("tag.").is_some_and(|t| !t.is_empty());
            if f.is_empty() || (!tag && setup.disclosure.is_internal(f)) {
                return Err(bad(
                    "bad_field",
                    format!("{f:?} is not a fact a seat can be shown"),
                ));
            }
        }
        let told = match told {
            None => None,
            Some(_) if field.is_none() => {
                return Err(bad(
                    "bad_field",
                    "what they are told instead needs the field it is told for",
                ))
            }
            Some(t) => {
                let value = crate::json_to_value(&t.value).map_err(|e| bad("bad_told", e))?;
                if value == sse_core::cbor::Value::Null {
                    return Err(bad("bad_told", "say what they are told"));
                }
                let until = match &t.until {
                    Some(u) => Some(self.known_address(u)?),
                    None => None,
                };
                Some(sse_observe::Cover { told: value, until })
            }
        };
        let a = self.known_address(address)?;
        let mut targets = vec![a.clone()];
        // `{"inside": [addresses]}` is `children` with what else the screen
        // draws inside the thing: a sample system's worlds may be recorded
        // without what they go round.
        let mut drawn = Vec::new();
        let inside = scope.and_then(|s| s.get("inside"));
        if let Some(l) = inside.and_then(|l| l.as_array()) {
            for x in l {
                let s = x
                    .as_str()
                    .ok_or_else(|| bad("bad_scope", "inside holds addresses"))?;
                drawn.push(self.known_address(s)?);
            }
        }
        match scope {
            None | Some(serde_json::Value::Null) => {}
            Some(serde_json::Value::String(s)) if s == "this" => {}
            Some(s) if s.as_str() == Some("children") || inside.is_some_and(|l| l.is_array()) => {
                // What goes round it, at any depth, and what is in each of
                // those. A planet's address is beside its star's, not under
                // it (so is a moon's, beside its planet's), so each needs a
                // setting of its own; what is under one of them by address
                // inherits, unless it already has its own.
                let key = match field {
                    Some(f) => sse_observe::known::except_field(audience, f),
                    None if audience == EVERYONE => "observe.view".to_string(),
                    None => format!("observe.view.{audience}"),
                };
                let u = self.universe()?;
                let state = u
                    .chronicle
                    .state_at(UniverseTime::seconds(from_s.unwrap_or(at_s)));
                let mut tops = vec![a.clone()];
                drawn.order();
                for x in &drawn {
                    if !tops.iter().any(|t| t.contains(x)) {
                        tops.push(x.clone());
                    }
                }
                for x in state.facts.keys() {
                    if !tops.iter().any(|t| t.contains(x))
                        && tops.iter().any(|t| goes_round(&state, x, t))
                    {
                        tops.push(x.clone());
                    }
                }
                let has = |x: &Address, k: &str| state.get(x, k).is_some();
                targets.extend(
                    tops[1..]
                        .iter()
                        .filter(|x| field.is_none_or(|fd| has(x, fd) || has(x, &key)))
                        .cloned(),
                );
                targets.extend(
                    state
                        .facts
                        .iter()
                        .filter(|(x, f)| {
                            !tops.contains(x)
                                && tops.iter().any(|t| t.contains(x))
                                && match field {
                                    None => {
                                        f.contains_key(&key)
                                            || f.contains_key(&sse_observe::players_field())
                                    }
                                    Some(fd) => f.contains_key(fd) || f.contains_key(&key),
                                }
                        })
                        .map(|(x, _)| x.clone()),
                );
            }
            Some(v) => match v.get("list").and_then(|l| l.as_array()) {
                Some(l) => {
                    for x in l {
                        let s = x
                            .as_str()
                            .ok_or_else(|| bad("bad_scope", "a list holds addresses"))?;
                        let x = self.known_address(s)?;
                        if !targets.contains(&x) {
                            targets.push(x);
                        }
                    }
                }
                None => {
                    return Err(bad(
                        "bad_scope",
                        "scope is \"this\", \"children\", {\"inside\": [addresses]} or {\"list\": [addresses]}",
                    ))
                }
            },
        }
        let changes: Vec<KnownChange> = targets
            .into_iter()
            .map(|address| KnownChange {
                address,
                field: field.map(str::to_string),
                to,
                told: told.clone(),
            })
            .collect();
        let marks = setup.landmarks();
        let views = setup.views_by_id();
        let u = self.universe()?;
        let id = sse_observe::set_known(
            &mut u.chronicle,
            &changes,
            audience,
            &marks,
            &views,
            &setup.campaign,
            UniverseTime::seconds(at_s),
            UniverseTime::seconds(from_s.unwrap_or(at_s)),
            &Publisher::new("gm", "set_known", "1"),
        )
        .map_err(|e| bad("chronicle", format!("{e}")))?;
        Ok(self.known_set(id))
    }

    fn known_set(&mut self, id: Option<ContentHash>) -> Response {
        let u = self.universe.as_ref().expect("checked");
        let changed = id
            .and_then(|i| u.chronicle.events().iter().find(|e| e.id == i))
            .map_or(0, |e| e.body.subject.len() as u32);
        Response::KnownSet {
            undo: id.map(|i| i.hex()),
            changed,
            state_hash: latest_hash(&u.chronicle),
        }
    }

    pub(crate) fn undo_known(
        &mut self,
        args::UndoKnown { undo, at_s }: args::UndoKnown,
    ) -> Result<Response, Response> {
        let undo: &str = &undo;
        let u = self.universe()?;
        let id = u
            .chronicle
            .events()
            .iter()
            .find(|e| e.id.hex() == undo)
            .map(|e| e.id)
            .ok_or_else(|| bad("bad_undo", format!("no set_known change {undo}")))?;
        let id = sse_observe::undo_known(
            &mut u.chronicle,
            &id,
            UniverseTime::seconds(at_s),
            &Publisher::new("gm", "undo_known", "1"),
        )
        .map_err(|e| match e {
            sse_observe::known::UndoError::NoSuchChange => {
                bad("bad_undo", format!("no set_known change {undo}"))
            }
            sse_observe::known::UndoError::Chronicle(m) => bad("chronicle", m),
        })?;
        Ok(self.known_set(Some(id)))
    }

    pub(crate) fn known_in(
        &mut self,
        args::KnownIn { bounds, at_s }: args::KnownIn,
    ) -> Result<Response, Response> {
        let bounds: &str = &bounds;
        let setup = self.known_setup()?;
        let b = self.known_address(bounds)?;
        let at_s = self.known_now(at_s)?;
        let marks = setup.landmarks();
        let views = setup.views_by_id();
        let all = self.known_scene(GM, &b, at_s)?;
        let mut rows = Vec::new();
        for (aud, label) in self.known_audiences()? {
            let scene = self.known_scene(&aud, &b, at_s)?;
            let seen: BTreeMap<&Address, &str> = scene
                .subjects
                .iter()
                .map(|s| (&s.address, s.view.as_str()))
                .collect();
            let (mut k, mut h, mut g) = (0u32, 0u32, 0u32);
            for s in &all.subjects {
                match seen
                    .get(&s.address)
                    .and_then(|v| views.get(*v))
                    .map(|v| marks.of(v))
                {
                    Some(Landmark::Known) => k += 1,
                    Some(Landmark::HeardOf) => h += 1,
                    _ => g += 1,
                }
            }
            rows.push(serde_json::json!({"audience": aud, "label": label, "known": k, "heard_of": h, "gm_only": g}));
        }
        Ok(Response::KnownCounted {
            bounds: b.to_string(),
            audiences: rows,
        })
    }
}
