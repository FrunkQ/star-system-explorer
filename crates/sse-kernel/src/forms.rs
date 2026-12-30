//! MG1: megastructures in a system. The record of one is a construct whose
//! `construct.design` holds a `form` (its kind and the figures set); this
//! reads the system's facts for what it stands by, has `sse_nav::forms` work
//! it out, hands what it does to starlight to the world it stands at, and
//! finds the mirror or the shade that makes a world a chosen warmth.

use crate::adopt::{as_f64, as_text, Facts, Worlds};
use crate::protocol::{args, Response};
use crate::*;
use serde_json::Value as J;
use sse_nav::build::ShipParts;
use sse_nav::forms::{self, Asked, Built, Form, FormRules, FormType, Host, Shape};
use sse_nav::station::StationLimits;
use sse_physics::starts::ById;
use sse_surface::built::BuiltLight;
use sse_surface::OtherLight;

pub(crate) type Row = BTreeMap<String, Value>;

pub(crate) fn num(r: &Row, k: &str) -> f64 {
    r.get(k)
        .and_then(as_f64)
        .filter(|x| x.is_finite())
        .unwrap_or(0.0)
}

fn name_of(a: &Address, r: &Row) -> String {
    r.get("name")
        .or_else(|| r.get("v3.name"))
        .and_then(as_text)
        .map_or_else(|| a.to_string(), str::to_string)
}

/// The form a row's design holds, when it is still in service.
pub(crate) fn form_of(r: &Row) -> Option<Form> {
    if r.get("construct.retired") == Some(&Value::Bool(true)) {
        return None;
    }
    let Value::Map(d) = r.get("construct.design")? else {
        return None;
    };
    d.get("form")?;
    Form::of_design(&serde_json::to_value(d).ok()?)
}

/// The facts of what a form stands by, and of what that goes round: what its
/// conditions may read.
pub(crate) fn known(h: Host, a: &Address, facts: &Facts) -> Host {
    let me = facts.get(a);
    let parent = sse_core::body::host_of(a, me).and_then(|p| facts.get(&p));
    // What is worked out of it already stands over what was written.
    let mut all = me.cloned().unwrap_or_default();
    all.extend(h.facts);
    Host {
        facts: all,
        parent: parent.cloned().unwrap_or_default(),
        ..h
    }
}

/// What a form at `a` stands by, as far as a sheet's effect on light needs:
/// sizes and distances straight from the facts.
fn sheet_host(name: String, r_m: f64, r: &Row, round_kg: f64, star: (f64, f64)) -> Host {
    Host {
        name,
        facts: Row::from([("body.radius".to_string(), Value::Float(r_m))]),
        orbit_m: num(r, "orbit.semi_major_axis"),
        eccentricity: num(r, "orbit.eccentricity"),
        round_kg,
        star_radius_m: star.0,
        star_distance_m: star.1,
        ..Host::default()
    }
}

/// A star read as a host.
pub(crate) fn star_host(a: &Address, r: &Row) -> Host {
    let radius_m = num(r, "body.radius");
    let l_w = num(r, "star.luminosity");
    let l_w = if l_w > 0.0 {
        l_w
    } else {
        sse_physics::run(
            "sse.star.luminosity",
            &[radius_m, num(r, "star.effective_temperature")],
        )
        .ok()
        .and_then(|v| v.first().copied())
        .filter(|l| l.is_finite())
        .unwrap_or(0.0)
    };
    Host {
        star: true,
        name: name_of(a, r),
        light_w_m2: sse_physics::warmth::starlight_w_m2(&[(l_w, sse_core::sheet::AU)]),
        luminosity_w: l_w,
        ..Host::default()
    }
}

/// Where a world is in its star's light: how far off, m, and its year's tilt
/// to the plane rings are laid in, radians.
#[derive(Clone, Copy)]
struct InLight {
    star_m: f64,
    tilt: f64,
}

/// What a form does to the light of one world: its own when it stands there,
/// or its star's.
fn light_on(b: &Built, at: InLight, star: &Host, label: String, by: String) -> Option<BuiltLight> {
    let mut l = BuiltLight {
        label,
        by,
        of: None,
        takes: b.takes,
        adds: b.adds,
        glows: 0.0,
    };
    if let Some(o) = &b.around {
        if at.star_m > o.at_m {
            l.takes = o.takes;
            l.glows = o.glows;
        } else {
            // Inside it: its glow, as so much of the star's own light.
            let direct = sse_physics::warmth::starlight_w_m2(&[(star.luminosity_w, at.star_m)]);
            if direct > 0.0 {
                l.glows = o.inside_w_m2 / direct;
            }
        }
    }
    if b.stopped.is_none() && star.star {
        for p in &b.parts {
            if let Shape::Band {
                radius_m, width_m, ..
            } = p
            {
                l.takes =
                    forms::band_shadow(at.star_m, at.tilt, *radius_m, *width_m, star.radius_m());
            }
        }
    }
    (l.takes > 0.0 || l.adds > 0.0 || l.glows > 0.0).then_some(l)
}

/// What a form round the star `of` (none: the world's own) does to each star's
/// light on one world. A shell stands in the way of every star that is on the
/// other side of it, not only the one it is built round.
// plumbing: which side of a shell each star is on, from the distances the climate already keeps
fn round_star(
    b: &Built,
    star: &Host,
    of: Option<usize>,
    own: InLight,
    others: &[OtherLight],
    (label, by): (&str, &str),
) -> Vec<BuiltLight> {
    let au = sse_core::sheet::AU;
    // How far the world is from a star, and that star from its own.
    let far = |k: Option<usize>| k.map_or(own.star_m, |i| others[i].d_au * au);
    let out = |k: Option<usize>| {
        k.map_or(0.0, |i| {
            let d = others[i].d_au * au;
            sse_core::math::sqrt((d * d - own.star_m * own.star_m).max(0.0))
        })
    };
    let at = InLight {
        star_m: far(of),
        ..own
    };
    let one = light_on(b, at, star, label.into(), by.into()).map(|l| BuiltLight { of, ..l });
    let mut v: Vec<BuiltLight> = one.into_iter().collect();
    let Some(shell) = &b.around else { return v };
    let inside = at.star_m <= shell.at_m;
    for k in std::iter::once(None).chain((0..others.len()).map(Some)) {
        // Pairs nest, so two stars are as far apart as the wider of their ways.
        if k != of && (out(k).max(out(of)) < shell.at_m) != inside && shell.takes > 0.0 {
            v.push(BuiltLight {
                label: label.into(),
                by: by.into(),
                of: k,
                takes: shell.takes,
                ..BuiltLight::default()
            });
        }
    }
    v
}

/// Which of a world's stars `at` is: its own (`Some(None)`), one of its other
/// lights, or none of them.
fn which_star(at: &Address, own: Option<&Address>, others: &[OtherLight]) -> Option<Option<usize>> {
    if own == Some(at) {
        return Some(None);
    }
    let name = at.to_string();
    others.iter().position(|o| o.star == name).map(Some)
}

/// The star a thing's light comes from: the nearest above it that is one.
fn star_over(a: &Address, facts: &Facts) -> Option<Address> {
    let mut at = a.clone();
    for _ in 0..8 {
        at = sse_core::body::host_of(&at, facts.get(&at))?;
        if facts.get(&at).is_some_and(sse_core::body::is_star) {
            return Some(at);
        }
    }
    None
}

/// The tilt of the year `a` keeps, radians: its own orbit's round a star, or
/// its planet's.
fn tilt_of(a: &Address, star: &Address, facts: &Facts) -> f64 {
    let mut at = a.clone();
    for _ in 0..8 {
        let Some(h) = sse_core::body::host_of(&at, facts.get(&at)) else {
            break;
        };
        if &h == star {
            return facts.get(&at).map_or(0.0, |r| num(r, "orbit.inclination"));
        }
        at = h;
    }
    0.0
}

/// MG1: what every structure at world `a` or round its star does to its
/// starlight. `star` is its star's radius and distance, m; `host` what it
/// goes round.
pub(crate) fn lights_on(
    a: &Address,
    host: &Address,
    facts: &Facts,
    r_m: f64,
    star: (f64, f64),
    others: &[OtherLight],
    now_s: Option<i64>,
) -> Vec<BuiltLight> {
    let mut out = vec![];
    let mut over: Option<Option<Address>> = None;
    for (x, r) in facts {
        let Some(f) = form_of(r) else { continue };
        let at = sse_core::body::host_of(x, Some(r));
        let sun = over.get_or_insert_with(|| star_over(a, facts)).clone();
        let here = at.as_ref() == Some(a);
        let of = at.and_then(|at| which_star(&at, sun.as_ref(), others));
        if !here && of.is_none() {
            continue;
        }
        let p = sse_physics::read::<ShipParts>();
        let (Some(rules), Some(limits)) = (&p.forms, &p.limits) else {
            continue;
        };
        let Some(t) = rules.types.iter().find(|t| t.id == f.kind) else {
            continue;
        };
        if !(if here {
            t.moves_light()
        } else {
            t.moves_starlight()
        }) {
            continue;
        }
        let h = if here {
            let me = &facts[a];
            let round = facts.get(host).map_or(0.0, |r| num(r, "body.mass"));
            known(sheet_host(name_of(a, me), r_m, me, round, star), a, facts)
        } else {
            let s = sse_core::body::host_of(x, Some(r)).expect("checked above");
            known(star_host(&s, &facts[&s]), &s, facts)
        };
        let thing = x.to_string();
        let b = forms::build(
            t,
            &f,
            &h,
            limits,
            &Asked {
                thing: &thing,
                now_s,
                said: &ById,
            },
        );
        let lit = InLight {
            star_m: star.1,
            tilt: sun.as_ref().map_or(0.0, |s| tilt_of(a, s, facts)),
        };
        let name = name_of(x, r);
        match of {
            Some(of) if !here => out.extend(round_star(&b, &h, of, lit, others, (&name, &thing))),
            _ => out.extend(light_on(&b, lit, &h, name, thing)),
        }
    }
    out
}

/// What stands at `a`, read as a host for any kind of form.
pub(crate) fn host_at(w: &Worlds, a: &Address, seed: &Seed) -> Option<Host> {
    let r = w.facts.get(a)?;
    let au = sse_core::sheet::AU;
    if sse_core::body::is_star(r) {
        // Each row of it is one of the galaxy's ways, in the system's axes.
        let galaxy = (w.spec.as_ref())
            .and_then(|s| s.system.parse().ok())
            .and_then(|s| crate::frame::of(seed, &s).ok())
            .map(|f| f.to_galactic());
        let h = Host {
            galaxy,
            ..star_host(a, r)
        };
        return Some(known(h, a, &w.facts));
    }
    let b = w.bodies.iter().find(|b| &b.address == a)?;
    let around = sse_core::body::host_of(a, Some(r));
    let round_kg = around
        .as_ref()
        .and_then(|h| w.facts.get(h))
        .map_or(0.0, |r| num(r, "body.mass"));
    let system: Address = w.spec.as_ref()?.system.parse().ok()?;
    let views = sse_core::body::Bodies::of(&w.facts, &system);
    let star_r = views.star_of(a).map_or(0.0, |s| num(s.row, "body.radius"));
    let star_d = b
        .star_au
        .or(b.orbit.as_ref().map(|o| o.a_au))
        .unwrap_or(0.0)
        * au;
    let s = sse_surface::settings();
    let locked = b
        .orbit
        .as_ref()
        .is_some_and(|o| sse_surface::keeps_one_face(&s.envelope_settings(), b, o));
    let turn_s = match b.spin_hours {
        Some(h) if h != 0.0 => h.abs() * 3600.0,
        _ if locked => {
            sse_surface::starlight::orbit_days(b).map_or(0.0, |d| d.0 * sse_core::sheet::DAY)
        }
        _ => 0.0,
    };
    let h = Host {
        turn_s,
        locked,
        light_w_m2: sse_surface::starlight::direct_w_m2(b, b.now()).unwrap_or(0.0),
        ..sheet_host(
            name_of(a, r),
            num(r, "body.radius"),
            r,
            round_kg,
            (star_r, star_d),
        )
    };
    Some(known(h, a, &w.facts))
}

/// How warm `b` is with `share` more (or less) of its star's light than it
/// has now, K.
fn warmth_with(
    s: &sse_surface::SurfaceSettings,
    b: &sse_surface::Body,
    built: Vec<BuiltLight>,
) -> f64 {
    let b = sse_surface::Body { built, ..b.clone() };
    sse_surface::t_surface_at(s, &b, b.now())
}

pub(crate) fn no_forms() -> Response {
    err(
        "no_form_rules",
        "the packs in force give no built_forms (base-ships) or strength figures (base-tech)",
    )
}

/// A system's page of forms: what each is worked out against.
struct Page<'a> {
    w: &'a Worlds,
    seed: &'a Seed,
    rules: &'a FormRules,
    limits: &'a StationLimits,
    said: &'a crate::ops::FactWords,
    s: std::sync::Arc<sse_surface::SurfaceSettings>,
    now_s: Option<i64>,
}

impl Page<'_> {
    /// One form at `at`, with what it does to the worlds it reaches: how
    /// warm each is without it and with it, whatever else is there. `thing`
    /// is its address, which its own standing effect is taken off by.
    fn worked(&self, thing: &str, label: String, at: &Address, f: &Form) -> Option<J> {
        let t: &FormType = self.rules.types.iter().find(|t| t.id == f.kind)?;
        let h = host_at(self.w, at, self.seed)?;
        let asked = Asked {
            thing,
            now_s: self.now_s,
            said: self.said,
        };
        let b: Built = forms::build(t, f, &h, self.limits, &asked);
        let mut v = serde_json::to_value(&b).ok()?;
        v["host"] = at.to_string().into();
        v["label"] = label.clone().into();
        // A screen whose card doesn't say how big that is draws from this.
        if let Some(r) = self.w.facts.get(at).map(|r| num(r, "body.radius")) {
            v["host_radius_m"] = r.into();
        }
        let mut worlds = vec![];
        for x in &self.w.bodies {
            let star = star_over(&x.address, &self.w.facts);
            let here = &x.address == at;
            let stars = adopt::others_of(&x.climate);
            let of = which_star(at, star.as_ref(), stars);
            if !here && (of.is_none() || !t.moves_starlight()) {
                continue;
            }
            let lit = InLight {
                star_m: x
                    .star_au
                    .or(x.orbit.as_ref().map(|o| o.a_au))
                    .unwrap_or(0.0)
                    * sse_core::sheet::AU,
                tilt: star
                    .as_ref()
                    .map_or(0.0, |s| tilt_of(&x.address, s, &self.w.facts)),
            };
            let does = match of {
                Some(of) if !here => round_star(&b, &h, of, lit, stars, (&label, thing)),
                _ => light_on(&b, lit, &h, label.clone(), thing.into())
                    .into_iter()
                    .collect(),
            };
            if does.is_empty() {
                continue;
            }
            let mut others = x.built.clone();
            others.retain(|o| thing.is_empty() || o.by != thing);
            let without = warmth_with(&self.s, x, others.clone());
            let [takes, adds, glows] = sse_surface::built::of_all_light(x, &does);
            others.extend(does);
            worlds.push(serde_json::json!({
                "address": x.address.to_string(), "label": x.label,
                "takes": takes, "adds": adds, "glows": glows,
                "without_k": without, "with_k": warmth_with(&self.s, x, others),
            }));
        }
        v["worlds"] = worlds.into();
        Some(v)
    }
}

/// Every structure of a system a ship can hold to: its address, its name,
/// what it stands by and its docks.
pub(crate) fn docks_in(
    w: &Worlds,
    seed: &Seed,
) -> Vec<(Address, String, Address, Vec<forms::Dock>)> {
    let p = sse_physics::read::<ShipParts>();
    let (Some(rules), Some(limits)) = (&p.forms, &p.limits) else {
        return vec![];
    };
    let mut out = vec![];
    for (x, r) in &w.facts {
        let Some(f) = form_of(r) else { continue };
        let Some(t) = rules.types.iter().find(|t| t.id == f.kind) else {
            continue;
        };
        let Some((at, h)) = sse_core::body::host_of(x, Some(r))
            .and_then(|at| Some((at.clone(), host_at(w, &at, seed)?)))
        else {
            continue;
        };
        // What its runs say does not matter here: a ship holds to it all the same.
        let b = forms::build(t, &f, &h, limits, &Asked::default());
        if !b.docks.is_empty() {
            out.push((x.clone(), name_of(x, r), at, b.docks));
        }
    }
    out
}

impl Kernel {
    /// A system's worlds at a date, for the forms in it.
    pub(crate) fn worlds_for_forms(
        &mut self,
        system: &str,
        at_s: Option<i64>,
    ) -> Result<Worlds, Response> {
        let s = sse_surface::settings();
        let u = self.universe()?;
        let a = in_universe(&u.root, system)?;
        adopt::worlds_at(&u.chronicle, &u.seed, &a, at_s, u.runs.get(system), &s)
    }

    /// The same as `audience` (absent: the GM) is told of them, and whether
    /// anything built was left out. Only the GM tries one out.
    pub(crate) fn forms_told(
        &mut self,
        system: &str,
        audience: Option<String>,
        at_s: Option<i64>,
        tries: bool,
    ) -> Result<(Worlds, bool), Response> {
        let who = audience.unwrap_or_else(|| "gm".into());
        if tries && who != "gm" {
            return Err(err(
                "not_permitted",
                "only the game master may try a structure out",
            ));
        }
        let mut w = self.worlds_for_forms(system, at_s)?;
        let a = in_universe(&self.universe()?.root, system)?;
        let kept = self.leave_untold(&who, &a, at_s, &mut w.facts)?;
        Ok((w, kept))
    }

    #[cfg(test)]
    pub(crate) fn worlds_for_tests(&mut self, system: &str) -> Vec<sse_surface::Body> {
        self.worlds_for_forms(system, None).expect("worlds").bodies
    }

    pub(crate) fn built_forms(
        &mut self,
        args::BuiltForms {
            system,
            audience,
            at_s,
            try_at,
            try_form,
            instead_of,
        }: args::BuiltForms,
    ) -> Result<Response, Response> {
        let (w, kept) = self.forms_told(&system, audience, at_s, try_form.is_some())?;
        let seed = self.universe()?.seed;
        let p = sse_physics::read::<ShipParts>();
        let (Some(rules), Some(limits)) = (&p.forms, &p.limits) else {
            return Err(no_forms());
        };
        let said = crate::ops::FactWords(self.facts());
        let page = Page {
            w: &w,
            seed: &seed,
            rules,
            limits,
            said: &said,
            s: sse_surface::settings(),
            now_s: adopt::dated(&w),
        };
        let mut out = vec![];
        for (x, r) in &w.facts {
            let Some(f) = form_of(r) else { continue };
            let Some(h) = sse_core::body::host_of(x, Some(r)) else {
                continue;
            };
            let thing = x.to_string();
            if let Some(mut v) = page.worked(&thing, name_of(x, r), &h, &f) {
                v["address"] = thing.into();
                v["kept"] = serde_json::to_value(&f).unwrap_or_default();
                out.push(v);
            }
        }
        let tried = match (try_at, try_form) {
            (Some(at), Some(f)) => {
                let at = in_universe(&self.universe()?.root, &at)?;
                let t = rules
                    .types
                    .iter()
                    .find(|t| t.id == f.kind)
                    .ok_or_else(|| err("unknown_form", format!("no form called {}", f.kind)))?;
                let thing = instead_of.unwrap_or_default();
                Some(
                    page.worked(&thing, t.name.clone(), &at, &f)
                        .ok_or_else(|| {
                            err(
                                "unknown_host",
                                format!("{at} is not a star or a world of {system}"),
                            )
                        })?,
                )
            }
            _ => None,
        };
        let u = self.universe()?;
        let a = in_universe(&u.root, &system)?;
        let state = u
            .chronicle
            .state_at(UniverseTime::seconds(at_s.unwrap_or(i64::MAX)));
        Ok(Response::BuiltFormsAre {
            forms: out,
            tried,
            // To say how a star looks from afar would say what is kept back.
            afar: (!kept)
                .then(|| crate::afar::said_of(&state, &w.facts, &a))
                .flatten(),
        })
    }

    pub(crate) fn warm_to(
        &mut self,
        args::WarmTo {
            world,
            t_k,
            at_s,
            instead_of,
            form,
        }: args::WarmTo,
    ) -> Result<Response, Response> {
        if !(t_k.is_finite() && t_k > 0.0) {
            return Err(err(
                "bad_value",
                format!("a temperature is more than 0 K, got {t_k}"),
            ));
        }
        let (a, system) = {
            let u = self.universe()?;
            let a = in_universe(&u.root, &world)?;
            let mut x = a.clone();
            while x.segments().last().is_some_and(|s| s.kind() != "sys") {
                x = x
                    .parent()
                    .ok_or_else(|| err("bad_address", format!("{world} is not in a system")))?;
            }
            (a, x.to_string())
        };
        let w = self.worlds_for_forms(&system, at_s)?;
        let seed = self.universe()?.seed;
        let p = sse_physics::read::<ShipParts>();
        let (Some(rules), Some(limits)) = (&p.forms, &p.limits) else {
            return Err(no_forms());
        };
        let s = sse_surface::settings();
        let unknown = || {
            err(
                "unknown_world",
                format!("{world} is not a world of {system}"),
            )
        };
        let b = w
            .bodies
            .iter()
            .find(|b| b.address == a)
            .ok_or_else(unknown)?;
        let h = host_at(&w, &a, &seed).ok_or_else(unknown)?;
        // What else is there stays; the one being resized does not count.
        let mut others = b.built.clone();
        if let Some(i) = &instead_of {
            others.retain(|o| o.by != *i);
        }
        let with = |share: f64| {
            let mut v = others.clone();
            v.push(BuiltLight {
                takes: (-share).max(0.0),
                adds: share.max(0.0),
                ..BuiltLight::default()
            });
            warmth_with(&s, b, v)
        };
        let now = warmth_with(&s, b, others.clone());
        let kind = |id: &str| rules.types.iter().find(|t| t.id == id);
        let answer = |form: Option<Form>, why: Option<String>, gives: Option<f64>| {
            Ok(Response::WarmedTo {
                world: world.clone(),
                now_k: now,
                want_k: t_k,
                form,
                gives_k: gives,
                why,
            })
        };
        if (now - t_k).abs() < 0.05 {
            return answer(None, Some("It is that warm already.".into()), Some(now));
        }
        // The light it takes, found by asking the world's own climate how
        // warm each share makes it.
        let warmer = t_k > now;
        let (id, share) = if warmer {
            const MOST_SUNS: f64 = 1.0e6;
            (
                "soletta",
                sse_physics::warmth::rising_to(t_k, 1.0e-9, MOST_SUNS, with),
            )
        } else {
            (
                "sunshade",
                sse_physics::warmth::falling_to(t_k, 1.0e-9, 1.0, |x| with(-x)).map(|x| -x),
            )
        };
        let Some(share) = share else {
            return answer(
                None,
                Some(if warmer {
                    "No mirror can make it that warm.".into()
                } else {
                    format!(
                        "No shade can make it that cold: with no starlight at all it would still be {:.0} K.",
                        with(-1.0)
                    )
                }),
                None,
            );
        };
        let t = kind(id).ok_or_else(no_forms)?;
        let from = form.filter(|f| f.kind == t.id).unwrap_or(Form {
            kind: t.id.clone(),
            ..Form::default()
        });
        match forms::sized_for(t, &from, &h, share) {
            Err(why) => answer(None, Some(why), None),
            Ok(f) => {
                // As it is while it runs, whenever that is.
                let always = Form {
                    runs: None,
                    ..f.clone()
                };
                let done = forms::build(t, &always, &h, limits, &Asked::default());
                let gives = with(done.adds - done.takes);
                answer(Some(f), None, Some(gives))
            }
        }
    }
}
