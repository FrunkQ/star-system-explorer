//! FU1: a launch or a landing flown at a range of fuel loads, for `plan_ascent` and `plan_descent` asked with `loads`.
//! The sweep is sse-nav's (`fuelling`); this file says what one flight at one load is, by the same code that flies it
//! for the Take off and Land screens.

use crate::descent::{thinned_by_air, Flies};
use crate::err;
use crate::protocol::Response;
use sse_nav::ascent::{Ascent, Rocket};
use sse_nav::descent::{hazards, plan_down, plan_from_orbit, with_last_blast, Lander, World};
use sse_nav::fuelling::{sweep, Ask, Flown};
use sse_nav::landing::{lander, push_kept, Air, Way};
use sse_nav::NavSettings;

fn bad(e: impl std::fmt::Display) -> Response {
    err("bad_request", e.to_string())
}

fn with_reserve(nav: &NavSettings, ask: &Ask) -> Ask {
    let mut a = ask.clone();
    a.reserve.get_or_insert(nav.hop.reserve);
    a
}

/// A rocket from its pad, `fly` being the whole climb planned afresh.
pub(crate) fn up(
    nav: &NavSettings,
    rocket: &Rocket,
    ask: &Ask,
    fly: &dyn Fn(&Rocket) -> Result<Ascent, String>,
) -> Result<serde_json::Value, Response> {
    let tanks = rocket.propellant_kg();
    let mut one = |kg: f64| {
        let o = fly(&rocket.loaded(kg))?.outcome;
        let ok = o.result == "orbit";
        Ok(Flown {
            load_kg: kg,
            ok,
            used_kg: o.propellant_used_kg,
            left_kg: if ok { o.propellant_left_kg } else { 0.0 },
            push: 1.0,
            how: None,
            why: (!ok).then(|| o.why.join("; ")).filter(|w| !w.is_empty()),
            ends: o.result,
        })
    };
    let r = sweep(&nav.fuelling, &with_reserve(nav, ask), tanks, &mut one).map_err(bad)?;
    let mut o = serde_json::to_value(r).expect("plain");
    o["way"] = "up".into();
    o["tanks_kg"] = tanks.into();
    o["dry_kg"] = (rocket.mass_kg() - tanks).into();
    Ok(o)
}

/// What a landing meets.
pub(crate) struct Down<'a> {
    pub nav: &'a NavSettings,
    pub w: &'a World<'a>,
    pub way: &'a Way,
    pub pressure_pa: f64,
}

/// A craft down to the ground. One description of it at every load: its own parts where they say enough, else the
/// landing figures it was given.
pub(crate) fn down(at: &Down, craft: &Flies, ask: &Ask) -> Result<serde_json::Value, Response> {
    let (nav, w, d) = (at.nav, at.w, &at.nav.descent);
    let parts = craft
        .parts
        .as_ref()
        .filter(|(c, _)| craft.given.is_none() || c.figures.unknown.is_empty());
    let air = Air {
        felt: (w.air)(w.ground_m).0 > d.run.top_density,
        pressure_pa: at.pressure_pa,
        density_kg_m3: (w.air)(w.ground_m).0,
    };
    // Through air only its capsule comes down, where it has one, on what that carries.
    let figures = parts.map(|(c, _)| {
        let alone = c.figures.alone().filter(|_| air.felt);
        alone.unwrap_or_else(|| c.figures.clone())
    });
    // Its maker's figures, with no more push in thick air than its own engines keep.
    let mut given = craft.given.clone();
    let keeps = craft
        .parts
        .as_ref()
        .and_then(|(c, _)| push_kept(&c.figures, at.pressure_pa));
    if let (Some(l), Some(k)) = (given.as_mut(), keeps) {
        thinned_by_air(l, k);
    }
    let blast = craft
        .last_blast
        .unwrap_or(given.as_ref().is_some_and(|l| l.last_blast));
    if let Some(l) = given.as_mut() {
        l.last_blast = false;
    }
    let given = given.as_ref();
    let held = |v: &Lander| v.engine.as_ref().map_or(0.0, |e| e.propellant_kg);
    let (tanks, dry) = match (&figures, given) {
        (Some(f), _) => (f.propellant_kg, f.dry_kg),
        (None, Some(l)) => (held(l), l.mass_kg - held(l)),
        (None, None) => return Err(bad("lander: nothing to fly")),
    };
    let made = |kg: f64| match (parts.zip(figures.as_ref()), given) {
        (Some(((c, rules), f)), _) => {
            lander(f, rules, &nav.entry, &c.ship, kg, air, w.gravity_m_s2)
        }
        (None, l) => l.expect("one of them is there").loaded(kg, 1.0),
    };
    let fly = |mut v: Lander, kg: f64, push: f64| {
        let (e, mut out) = match at.way {
            Way::Said(e) => (e.clone(), plan_down(&d.run, w, &v, e)),
            Way::FromOrbit(e) => plan_from_orbit(&d.run, w, &v, e.clone()),
        };
        if blast {
            out = with_last_blast(&d.run, w, &mut v, &e, out);
        }
        let o = &out.outcome;
        // Down, and nothing past a limit on the way.
        let wrong: Vec<String> = hazards(&v, o)
            .into_iter()
            .filter(|h| h.level == "danger")
            .map(|h| h.why)
            .collect();
        let ok = o.result == "landed" && wrong.is_empty();
        let left = (kg - o.propellant_used_kg).max(0.0);
        Flown {
            load_kg: kg,
            ok,
            ends: o.result.clone(),
            used_kg: o.propellant_used_kg,
            left_kg: if ok { left } else { 0.0 },
            push,
            how: ok.then(|| o.method.clone()),
            why: (!ok && !wrong.is_empty()).then(|| wrong.join("; ")),
        }
    };
    let mut one = |kg: f64| {
        let whole = made(kg);
        let mut best: Option<Flown> = None;
        for &push in &nav.fuelling.pushes {
            // Only an engine's push can be held back, and only the first is shown where none gets down.
            if best.is_some() && whole.engine.is_none() {
                break;
            }
            let f = fly(whole.loaded(kg, push), kg, push);
            let better = best
                .as_ref()
                .is_none_or(|b| f.ok && (!b.ok || f.left_kg > b.left_kg));
            if better {
                best = Some(f);
            }
        }
        best.ok_or_else(|| "nav.fuelling.pushes names no push".to_string())
    };
    let r = sweep(&nav.fuelling, &with_reserve(nav, ask), tanks, &mut one).map_err(bad)?;
    let mut o = serde_json::to_value(r).expect("plain");
    o["way"] = "down".into();
    o["tanks_kg"] = tanks.into();
    o["dry_kg"] = dry.into();
    Ok(o)
}
