//! LA1: can this craft come down here, and how? One answer for any craft on
//! any world, from its parts ([`crate::figures`]) and the descent every
//! lander flies ([`crate::descent`]).
//!
//! Most craft cannot land. A landing asks four things, and the answer says
//! which of them fails: that it lives through the air, that it slows down,
//! that it can face the right way as it does, and that it has something to
//! meet the ground with. Nothing is refused: the flight is still there to be
//! watched, and the reasons are the GM's to overrule.
//!
//! How much it carries matters as much as what it is: a rocket that cannot
//! hold itself up with full tanks lands on nearly empty ones. The heaviest
//! load it can bring down is looked for, full tanks first.

use crate::descent::{
    hazards, plan_down, plan_from_orbit, Descent, DescentPack, Engine, EntryState, Flip, Lander,
    World,
};
use crate::entry::{brief_g, EntrySettings};
use crate::figures::{AbilityRules, Face, Figures, Push, Stands};
use crate::{Ship, G0};
use serde::Serialize;
use sse_core::math as m;

/// Shares of a full load tried, heaviest first.
const LOADS: [f64; 10] = [1.0, 0.7, 0.5, 0.35, 0.25, 0.15, 0.1, 0.06, 0.03, 0.01];

/// What a landing asks of a craft.
#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Asks {
    /// It lives through the air: heat, and the push of slowing down.
    LivesThroughTheAir,
    SlowsDown,
    FacesTheRightWay,
    MeetsTheGround,
}

#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Fails {
    pub asks: Asks,
    pub why: String,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Can {
    Yes,
    No,
    /// Its parts do not say enough.
    Unknown,
}

#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Verdict {
    pub can: Can,
    pub words: String,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub fails: Vec<Fails>,
    /// The propellant aboard as it starts down, kg: the most it can bring down, or the load that came nearest.
    pub propellant_kg: f64,
    /// The one part of it that comes down, where the rest is left behind.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub only: Option<String>,
}

impl Verdict {
    /// It came down as it should and what it came down on is the end of it.
    pub fn undone(&mut self, on: &str, why: String) {
        if self.can == Can::Yes {
            self.can = Can::No;
            self.words = format!("It cannot come down on {on}: {why}.");
            self.fails.push(Fails {
                asks: Asks::MeetsTheGround,
                why,
            });
        }
    }

    /// What fails once it is down, whatever the flight was like.
    pub fn on_the_ground(&self) -> impl Iterator<Item = &Fails> {
        self.fails
            .iter()
            .filter(|f| matches!(f.asks, Asks::MeetsTheGround | Asks::FacesTheRightWay))
    }
}

/// The craft as the descent flies it, with this much propellant aboard.
// plumbing: which of its own figures goes in which place, and a disc's area and radius (geometry); its push in the
// air is a block's, and as it burns no faster there its exhaust slows with it
pub fn lander(
    f: &Figures,
    rules: &AbilityRules,
    s: &EntrySettings,
    ship: &Ship,
    propellant_kg: f64,
    air: Air,
    gravity_m_s2: f64,
) -> Lander {
    // With no air to fall through there is nothing to lie across: it comes down on its engines all the way.
    let belly = air.felt && lies_down(f) || f.stands == Stands::BellyFeet;
    let wings = wings(f, rules).filter(|_| air.felt);
    let shielded = f.shield.is_some() && air.felt;
    let (area_m2, cd) = match (&f.shield, belly) {
        (Some(_), true) => (f.belly_m2, rules.cd.shield),
        (Some(h), false) => (
            f.front_m2
                .max(m::PI * m::pow(h.nose_radius_m / rules.nose_over_base, 2.0)),
            rules.cd.shield,
        ),
        (None, true) => (f.belly_m2, rules.cd.open),
        (None, false) => (f.front_m2, rules.cd.open),
    };
    // Wings are leant back into the wind, belly to it.
    let (area_m2, cd, lift_to_drag) = match &wings {
        Some(k) => {
            let [cd, lift] = crate::sums::run(
                "sse.flight.belly_first",
                &[k.entry_nose_up_deg.to_radians()],
            );
            (f.belly_m2, cd, lift)
        }
        None if belly && shielded => (area_m2, cd, rules.landing.belly_l_over_d),
        None => (
            area_m2,
            cd,
            f.home.as_ref().map_or(f.entry_lift, |c| c.lift_to_drag),
        ),
    };
    let on = lands_on(f);
    let push = push_in(&on, air.pressure_pa);
    let engine = (push > 0.0 && propellant_kg > 0.0).then(|| Engine {
        thrust_n: push,
        isp_s: on.exhaust_m_s * (push / on.thrust_n) / G0,
        propellant_kg,
        vacuum_thrust_n: Some(on.thrust_n),
        vacuum_isp_s: Some(on.exhaust_m_s / G0),
        on_air: false,
        over_push: on.over_push,
        over_s: on.over_s,
    });
    // Blades hold it up where no rocket of its own does.
    let held = blades_lift(f, air, gravity_m_s2);
    let engine = engine.or_else(|| {
        (held > 0.0).then_some(Engine {
            thrust_n: held,
            isp_s: 0.0,
            propellant_kg: 0.0,
            vacuum_thrust_n: None,
            vacuum_isp_s: None,
            on_air: true,
            over_push: None,
            over_s: None,
        })
    });
    // It falls on its belly and stands on its tail: it has to turn.
    let turns = belly && shielded && engine.is_some() && f.down.n == 0;
    Lander {
        name: f.name.clone(),
        mass_kg: f.dry_kg + propellant_kg,
        area_m2,
        cd,
        nose_radius_m: match &f.shield {
            Some(h) => h.nose_radius_m,
            None => m::sqrt(area_m2 / m::PI),
        }
        .max(0.05),
        chute: chutes(f.home.as_ref().map_or(f.mains, |c| c.mains), rules, false),
        drogue: chutes(
            f.home.as_ref().map_or(f.drogues, |c| c.drogues),
            rules,
            true,
        ),
        engine,
        heat_limit_w_cm2: f
            .shield
            .as_ref()
            .map_or(f.hull_heat_w_m2.unwrap_or(ship.flux_limit_w_m2), |h| {
                h.max_heat_flux_w_m2
            })
            / 1.0e4,
        g_limit: if ship.crew == Some(0) {
            ship.g_limit
        } else {
            brief_g(s, 60.0, ship.g_limit)
        },
        touchdown_m_s: match f.stands {
            Stands::Wheels => f
                .wheels
                .and_then(|x| x.sink_m_s)
                .unwrap_or(rules.legs.max_touchdown_m_s),
            Stands::TailLegs | Stands::BellyFeet | Stands::Lowered => rules.legs.max_touchdown_m_s,
            Stands::Cushion => f.cushion.map_or(0.0, |c| {
                let [v] = crate::sums::run(
                    "sse.flight.cushion_speed",
                    &[c.depth_m, c.most_g * G0, c.even],
                );
                v
            }),
            Stands::Base => rules.landing.base_touchdown_m_s,
            Stands::Nothing => s.no_gear_touchdown_m_s,
        },
        lift_to_drag,
        bank_deg: 0.0,
        steered: belly && shielded || wings.is_some() || lift_to_drag > 0.0,
        jettison_kg: f.drops_kg,
        let_go_m: f.let_go_m,
        lights_m: f.lights_m,
        last_blast: false,
        brakes: f.home.as_ref().map_or(f.brakes, |c| c.brakes),
        belly_down: belly && !turns || wings.is_some(),
        flip: turns.then_some(Flip {
            s: turn_time(f, &on, propellant_kg, gravity_m_s2),
            area_m2: f.front_m2,
            cd: rules.cd.open,
        }),
        sets_down_on: None,
        wings,
    }
}

/// Parachutes as the descent opens them.
// plumbing: its own figures put in the places the descent reads
fn chutes(
    c: Option<crate::figures::Canopies>,
    rules: &AbilityRules,
    first: bool,
) -> Option<crate::descent::Parachute> {
    let (c, r) = (c?, &rules.chutes);
    let k = if first { &r.first } else { &r.main };
    Some(crate::descent::Parachute {
        area_m2: c.area_m2,
        cd: c.cd.unwrap_or(k.cd) * if c.n > 1.0 { r.crowded } else { 1.0 },
        max_mach: c.most_mach.unwrap_or(k.max_mach),
        max_q_pa: k.max_q_pa,
        fill_s: c.fill_s.unwrap_or(k.fill_s),
        hangs_deg: 0.0,
        opens_below_m: Some(c.opens_m.unwrap_or(k.opens_m)),
    })
}

/// Its wings as the glide flies them, where it has wheels to land them on.
// plumbing: its own figures put in the places the glide reads, and its end-on face by a drag coefficient
fn wings(f: &Figures, rules: &AbilityRules) -> Option<crate::glide::Wings> {
    let (s, r, k) = (f.wings?, f.wheels?, &rules.wing);
    Some(crate::glide::Wings {
        area_m2: s.area_m2,
        span_m: s.span_m,
        body_drag_m2: f.front_m2 * rules.cd.skin,
        cl_max: k.cl_max,
        span_efficiency: k.span_efficiency,
        spare_speed: k.spare_speed,
        flare_lift: k.flare_lift,
        entry_nose_up_deg: k.entry_nose_up_deg,
        brakes: k.brakes,
        brakes_after_s: k.brakes_after_s,
        wheels_speed_m_s: r.speed_m_s.unwrap_or(k.wheels_speed_m_s),
    })
}

/// The most its blades hold up in the air at the ground there, N: nothing where there is no air to push on.
// plumbing: its own figures put in the places the flying block reads
pub fn blades_lift(f: &Figures, air: Air, gravity_m_s2: f64) -> f64 {
    let Some(b) = f.blades.filter(|_| air.felt) else {
        return 0.0;
    };
    let [_weight, _tip, lift, _power] = crate::sums::run(
        "sse.fly.lift_and_hover",
        &[
            f.dry_kg - f.drops_kg,
            gravity_m_s2,
            air.density_kg_m3,
            air.pressure_pa,
            b.area_m2,
            b.disc_m2,
            b.tip_m_s,
            b.sweep_share,
            b.lift_coef,
            b.power_w,
            b.merit,
            0.0,
        ],
    );
    lift
}

/// The air at the ground there.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Air {
    /// Thick enough to slow a craft at all.
    pub felt: bool,
    pub pressure_pa: f64,
    pub density_kg_m3: f64,
}

/// How hard these engines push in air at this pressure, N: nothing where it is too thick for them.
fn push_in(on: &Push, pressure_pa: f64) -> f64 {
    let [f] = crate::sums::run(
        "sse.launch.thrust_in_air",
        &[on.thrust_n, on.sea_thrust_n, pressure_pa],
    );
    f
}

/// The share of their full push its engines keep in air at this pressure, where its parts say how hard they push.
// plumbing: one push as a share of another; the push in air is a block's
pub fn push_kept(f: &Figures, pressure_pa: f64) -> Option<f64> {
    let on = if f.down.n > 0 { f.down } else { f.astern };
    (on.thrust_n > 0.0).then(|| push_in(&on, pressure_pa) / on.thrust_n)
}

/// How long it takes to swing from its belly onto its tail, s, its engines pushing as hard as it weighs here.
// plumbing: its weight, and how far its engines are from the middle of its mass; the turn is a block's
fn turn_time(f: &Figures, on: &Push, propellant_kg: f64, gravity_m_s2: f64) -> f64 {
    let (middle_m, inertia) = f.end_over_end(propellant_kg / f.propellant_kg.max(1e-9));
    let [s] = crate::sums::run(
        "sse.flight.turn_over",
        &[
            inertia,
            (f.dry_kg + propellant_kg) * gravity_m_s2,
            on.swivel_deg.to_radians(),
            (middle_m - on.swivel_at_m).abs(),
            m::PI / 2.0,
        ],
    );
    s
}

/// It meets the air belly first.
fn lies_down(f: &Figures) -> bool {
    match &f.shield {
        Some(h) => h.face == Face::Belly,
        None => f.stands == Stands::BellyFeet,
    }
}

/// The engines that can hold it up as it sets down: those that swing under
/// it, else those at its stern when its tail can point at the ground.
fn lands_on(f: &Figures) -> Push {
    match f.stands {
        _ if f.down.n > 0 => f.down,
        Stands::BellyFeet | Stands::Wheels => Push::default(),
        _ => f.astern,
    }
}

fn tonnes(kg: f64) -> String {
    let t = kg / 1000.0;
    if t < 10.0 {
        format!("{t:.1} t")
    } else {
        format!("{t:.0} t")
    }
}

/// A craft as its parts have it, ready to be asked whether it can land.
#[derive(Clone, PartialEq, Debug)]
pub struct Craft {
    pub figures: Figures,
    pub ship: Ship,
}

/// How it comes in: as said, or out of orbit the usual way, steeper where that never comes down.
#[derive(Clone, PartialEq, Debug)]
pub enum Way {
    Said(EntryState),
    FromOrbit(EntryState),
}

/// What it meets at the place itself.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct There {
    /// The air's pressure at the ground, Pa.
    pub pressure_pa: f64,
    /// Something there takes hold of it (a tower's arms): it needs nothing of its own to stand on.
    pub held: bool,
    /// It comes down on a liquid that its own hull may keep it up in: how hard that meets it, and whether it floats, are
    /// float.rs's to say, in place of the legs it stands on and the speed they bear.
    pub wet: bool,
}

/// Fly it down with each load in turn, and say whether it can land.
// plumbing: trials in order and figures against limits; every law is a block's
pub fn comes_down(
    craft: &Craft,
    rules: &AbilityRules,
    s: &EntrySettings,
    d: &DescentPack,
    w: &World,
    way: &Way,
    there: There,
) -> (Verdict, Lander, EntryState, Descent) {
    let There {
        pressure_pa,
        held,
        wet,
    } = there;
    let air = Air {
        felt: (w.air)(w.ground_m).0 > d.run.top_density,
        pressure_pa,
        density_kg_m3: (w.air)(w.ground_m).0,
    };
    // Only its capsule comes down through air, where it has one that says what it comes home on.
    let alone = craft.figures.alone().filter(|_| air.felt);
    let left_behind = alone.is_some()
        && craft.figures.length_m > 1.05 * alone.as_ref().map_or(0.0, |a| a.length_m);
    let (f, ship) = (alone.as_ref().unwrap_or(&craft.figures), &craft.ship);
    let fly = |kg: f64| {
        let v = lander(f, rules, s, ship, kg, air, w.gravity_m_s2);
        let (e, out) = match way {
            Way::Said(e) => (e.clone(), plan_down(&d.run, w, &v, e)),
            Way::FromOrbit(e) => plan_from_orbit(&d.run, w, &v, e.clone()),
        };
        let bad = hazards(&v, &out.outcome)
            .iter()
            .filter(|h| h.level == "danger" && !(wet && h.kind == "touchdown"))
            .count();
        let down = |r: &str| r == "landed" || wet && matches!(r, "hard-landing" | "crash");
        let ends = usize::from(!down(&out.outcome.result));
        (ends + bad, v, e, out)
    };
    let g = w.gravity_m_s2;
    let on = lands_on(f);
    let jets = push_in(&on, pressure_pa);
    let lift = blades_lift(f, air, g);
    let burns = jets > 0.0 && f.propellant_kg > 0.0 || lift > 0.0;
    let push = jets.max(lift);
    let smothered = on.thrust_n > 0.0 && jets <= 0.0;
    let mut best: Option<(usize, f64, Lander, EntryState, Descent)> = None;
    for share in LOADS {
        let kg = share * f.propellant_kg;
        // One that cannot hold itself up is flown only as its last and lightest, to show how it ends.
        let last = share == LOADS[LOADS.len() - 1];
        // With nothing that burns, a load is only a weight: full, then empty.
        if !burns && !last && share < 1.0 {
            continue;
        }
        if burns && !last && push <= (f.dry_kg - f.drops_kg + kg) * g {
            continue;
        }
        let (bad, v, e, out) = fly(kg);
        if best.as_ref().is_none_or(|b| bad < b.0) {
            best = Some((bad, kg, v, e, out));
        }
        if bad == 0 || (f.propellant_kg <= 0.0) {
            break;
        }
    }
    let (bad, kg, v, e, out) = best.expect("the lightest load is always flown");
    // What it stands on and which way it faces are plain to see; the rest hangs on figures it may not give.
    let mut plain = vec![];
    if f.stands == Stands::Nothing && !held && !wet {
        plain.push(Fails {
            asks: Asks::MeetsTheGround,
            why: match (f.astern.n > 0, bad) {
                (_, 0) if f.unknown.is_empty() => {
                    "it has no legs, so it can come down only where something catches it".into()
                }
                (true, _) => "it has no legs: it would come down on its engines' bells".into(),
                _ => "it has no legs, feet or wheels to stand on".into(),
            },
        });
    }
    if f.stands == Stands::BellyFeet && f.down.n == 0 && f.astern.n > 0 && !wet {
        plain.push(Fails {
            asks: Asks::FacesTheRightWay,
            why: "its engines push along it and it stands on its belly: they cannot hold it up as it sets down".into(),
        });
    }
    // On wings and wheels it lands with its engines off: what they could do changes nothing.
    let glides = f.wings.is_some() && f.wheels.is_some();
    let sure = f.unknown.len() == if glides { f.unknown_push } else { 0 };
    let mut fails = if sure && bad > 0 {
        why_not(f, &v, &out, w, burns, smothered)
    } else {
        vec![]
    };
    let burnt = fails.iter().any(|x| x.asks == Asks::LivesThroughTheAir);
    let untold = untold(
        f,
        on.thrust_n > 0.0 || f.blades.is_some(),
        air.felt,
        burnt,
        wet,
    );
    // A no needs every part that matters to be known; a yes only what it was flown on.
    let can = match (sure, plain.is_empty(), bad) {
        (true, true, 0) => Can::Yes,
        _ if !untold.is_empty() || f.parts_missing => Can::Unknown,
        (_, false, _) => Can::No,
        (false, ..) => Can::Unknown,
        _ => Can::No,
    };
    if can == Can::Unknown {
        fails.clear();
    } else {
        fails.append(&mut plain);
    }
    // Fails in the air are those of the usual way down.
    let from = match way {
        Way::FromOrbit(_) if burnt => " from orbit",
        _ => "",
    };
    // Said of the part that comes down, where the rest does not.
    let it = if left_behind {
        format!("Its {}", f.name)
    } else {
        "It".into()
    };
    let mut words =
        match can {
            Can::Yes if f.propellant_kg <= 0.0 => format!("{it} can land on {}.", w.name),
            Can::Yes if kg >= 0.999 * f.propellant_kg => {
                format!("{it} can land on {} with full tanks.", w.name)
            }
            Can::Yes => format!(
                "{it} can land on {} with up to about {} of propellant aboard, of the {} it holds.",
                w.name,
                tonnes(kg),
                tonnes(f.propellant_kg)
            ),
            Can::No => format!(
                "{it} cannot land on {}{from}: {}.",
                w.name,
                fails
                    .iter()
                    .map(|x| x.why.as_str())
                    .collect::<Vec<_>>()
                    .join("; ")
            ),
            Can::Unknown => format!(
                "Not known yet: {}.",
                untold
                    .into_iter()
                    .chain((!sure).then(|| {
                        format!("its parts do not say enough ({})", f.unknown.join("; "))
                    }))
                    .collect::<Vec<_>>()
                    .join("; ")
            ),
        };
    if let (Can::Yes, Some(r)) = (can, &out.outcome.roll) {
        words.push_str(&format!(
            " It comes in on its wings, so it needs a level runway: it rolls {:.1} km before it stops.",
            r.distance_m / 1000.0
        ));
    }
    if left_behind && can == Can::Yes {
        words.push_str(" The rest is left behind to burn.");
    }
    if can == Can::Yes && !f.not_counted.is_empty() {
        words.push_str(&format!(" Its parts give {}.", f.not_counted.join("; ")));
    }
    (
        Verdict {
            can,
            words,
            fails,
            propellant_kg: kg,
            only: f
                .home
                .as_ref()
                .filter(|_| left_behind)
                .map(|c| c.key.clone()),
        },
        v,
        e,
        out,
    )
}

/// What could bring it down that its parts do not say, or that no way down here flies yet.
fn untold(f: &Figures, pushes: bool, felt: bool, burnt: bool, wet: bool) -> Vec<String> {
    let mut out = vec![];
    if f.shape_only && (f.wings.is_none() || f.wheels.is_none()) {
        let may: Vec<&str> = [
            (felt && f.shield.is_none(), "a heat shield"),
            (felt, "parachutes"),
            (!pushes, "landing engines"),
            (f.stands == Stands::Nothing && !wet, "legs"),
        ]
        .into_iter()
        .filter_map(|(open, what)| open.then_some(what))
        .collect();
        let may = match may.split_last() {
            None => "fuel to land on".into(),
            Some((last, [])) => (*last).to_string(),
            Some((last, rest)) => format!("{} or {last}", rest.join(", ")),
        };
        out.push(format!(
            "its pack gives only its shape and its total weight, not whether it has {may}"
        ));
    }
    if felt && f.flies && f.blades.is_none() {
        out.push("flying down on wings or blades of its own is not worked out yet".into());
    } else if felt && f.wings.is_some() && f.wheels.is_none() {
        out.push("it has wings to glide in on, but nothing says whether it has wheels".into());
    }
    if felt
        && f.capsule
        && f.home.as_ref().map_or(f.mains, |c| c.mains).is_none()
        && !f.shape_only
        && !burnt
    {
        out.push(
            "it is made to come down through air, and parachutes are not worked out yet".into(),
        );
    }
    out
}

/// Why a way down ended badly.
fn why_not(
    f: &Figures,
    v: &Lander,
    out: &Descent,
    w: &World,
    burns: bool,
    smothered: bool,
) -> Vec<Fails> {
    let o = &out.outcome;
    let mut fails = vec![];
    let mut add = |asks, why: String| fails.push(Fails { asks, why });
    if o.peak_heat_w_cm2 > v.heat_limit_w_cm2 {
        add(
            Asks::LivesThroughTheAir,
            format!(
                "it would burn: {} W/cm² of heating against the {} {} can take{}",
                few(o.peak_heat_w_cm2),
                few(v.heat_limit_w_cm2),
                if f.shield.is_some() {
                    "its heat shield"
                } else {
                    "its bare hull"
                },
                // A helicopter is carried to where it flies, as a rover is to where it drives.
                if f.blades.is_some() && f.shield.is_none() {
                    ", so something has to carry it there"
                } else {
                    ""
                }
            ),
        );
    }
    if o.peak_g > v.g_limit {
        add(
            Asks::LivesThroughTheAir,
            format!(
                "it would slow too hard: {:.0} g against {:.0} g",
                o.peak_g, v.g_limit
            ),
        );
    }
    if let Some(r) = o.roll.as_ref().filter(|r| r.speed_m_s > r.wheels_speed_m_s) {
        add(
            Asks::SlowsDown,
            format!(
                "its wings hold it up here only above {:.0} m/s, so it would touch at {:.0} m/s, and its wheels take {:.0}",
                r.slowest_m_s, r.speed_m_s, r.wheels_speed_m_s
            ),
        );
    } else if o.touchdown_m_s > v.touchdown_m_s || o.result == "still-descending" {
        let weight = (v.mass_kg - v.jettison_kg) * w.gravity_m_s2;
        let push = v.engine.as_ref().map_or(0.0, |e| e.thrust_n);
        let why = if f.drives && !burns && !smothered {
            "it is made to drive, and has nothing of its own to bring it down: something has to carry it there".into()
        } else if f.blades.is_some() && !burns {
            "there is no air here for its blades to push on".into()
        } else if o.result == "still-descending" {
            "nothing brings it down out of orbit".into()
        } else if smothered {
            format!(
                "the air is too thick for its engines to push at all, and it would hit the ground at {:.0} m/s",
                o.touchdown_m_s
            )
        } else if v.chute.is_some() && !burns {
            format!(
                "the air is too thin for its parachutes: it would hit the ground at {:.0} m/s",
                o.touchdown_m_s
            )
        } else if !burns {
            format!(
                "it has no engines that can hold it up, and would hit the ground at {:.0} m/s",
                o.touchdown_m_s
            )
        } else if push <= weight {
            let what = if v.engine.as_ref().is_some_and(|e| e.on_air) {
                "its blades can hold up"
            } else {
                "its engines push"
            };
            let light = if f.propellant_kg > 0.0 {
                ", even with nearly empty tanks"
            } else {
                ""
            };
            format!("{what} {} of its weight here{light}", share(push / weight))
        } else {
            format!(
                "its engines cannot stop it in time with any load: it would hit the ground at {:.0} m/s",
                o.touchdown_m_s
            )
        };
        add(Asks::SlowsDown, why);
    }
    fails
}

/// A whole number, or one place after the point where it is small.
fn few(x: f64) -> String {
    if x < 9.95 {
        format!("{x:.1}")
    } else {
        format!("{x:.0}")
    }
}

/// A share in plain words.
fn share(x: f64) -> String {
    if x < 0.01 {
        "less than a hundredth".into()
    } else {
        format!("only {:.0}%", 100.0 * x)
    }
}
