//! Dives into the deep airs of the Solar System.
use crate::ascent::{AirAt, Engines, Rocket, Stage};
use crate::breakup::Squeeze;
use crate::descent::{Engine, Lander};
use crate::dive::{dive, Deep, Dive, Diver, Stop};
use crate::scenario::settings;
use sse_core::math as m;

/// A deep air from its figures at 1 bar: it warms on the way down as rising
/// gas does, and stays at the skin's warmth above.
struct Air {
    rows: Vec<(f64, f64, f64)>,
    gas: f64,
    warm: f64,
}

impl Air {
    fn of(g: f64, t1: f64, skin: f64, molar: f64, warm: f64) -> Air {
        let gas = 8.314 / molar;
        let t = |lp: f64| (t1 * m::exp(lp * warm)).max(skin);
        let (mut lp, mut z, mut rows) = (m::ln(30.0), 0.0, vec![]);
        while lp > -32.0 {
            rows.push((z, lp, t(lp)));
            z += gas * t(lp) / g * 0.02;
            lp -= 0.02;
        }
        let z1 = rows.iter().find(|r| r.1 <= 0.0).unwrap().0;
        rows.iter_mut().for_each(|r| r.0 -= z1);
        Air { rows, gas, warm }
    }
    fn height(&self, bar: f64) -> f64 {
        self.rows.iter().find(|r| r.1 <= m::ln(bar)).unwrap().0
    }
    fn at(&self, z: f64) -> AirAt {
        let i = self
            .rows
            .partition_point(|r| r.0 < z)
            .clamp(1, self.rows.len() - 1);
        let (a, b) = (self.rows[i - 1], self.rows[i]);
        let f = (z - a.0) / (b.0 - a.0);
        let pa = m::exp(a.1 + f * (b.1 - a.1)) * 1.0e5;
        let t = a.2 + f.clamp(0.0, 1.0) * (b.2 - a.2);
        AirAt {
            density_kg_m3: pa / (self.gas * t),
            sound_m_s: m::sqrt(self.gas * t / (1.0 - self.warm)),
            pressure_pa: pa,
        }
    }
}

/// A ship of 37 t dry with room for 74 t, its push and its exhaust.
struct Craft {
    push_n: f64,
    isp_s: f64,
    heat: f64,
}

const DRY: f64 = 37_000.0;
const FULL: f64 = 74_000.0;

impl Craft {
    fn lander(&self, kg: f64) -> Lander {
        let ship = settings().ships["nuclear-thermal"].clone();
        Lander {
            name: "Trial".into(),
            mass_kg: DRY + kg,
            area_m2: 200.0,
            cd: 1.2,
            nose_radius_m: 4.0,
            chute: None,
            engine: Some(Engine {
                thrust_n: self.push_n,
                isp_s: self.isp_s,
                propellant_kg: kg,
                vacuum_thrust_n: None,
                vacuum_isp_s: None,
                on_air: false,
                over_push: None,
                over_s: None,
            }),
            heat_limit_w_cm2: self.heat,
            g_limit: 8.0,
            touchdown_m_s: 3.0,
            ..crate::entry::ship_as_lander(&settings().entry, &ship)
        }
    }
    fn rocket(&self, kg: f64) -> Rocket {
        Rocket {
            name: "Trial".into(),
            stages: vec![Stage {
                name: "Trial".into(),
                dry_kg: DRY,
                propellant_kg: kg,
                engines: vec![Engines {
                    count: 1,
                    thrust_n: Some(self.push_n),
                    isp_s: Some(self.isp_s),
                    ..Default::default()
                }],
                length_m: 40.0,
                width_m: 8.0,
                ..Default::default()
            }],
            length_m: 40.0,
            width_m: 8.0,
            g_limit: Some(6.0),
            ..Default::default()
        }
    }
}

struct Place {
    name: &'static str,
    gm: f64,
    r: f64,
    day_h: f64,
    k: f64,
    air: Air,
}

fn venus() -> Place {
    let (gm, r) = (3.24859e14, 6.1018e6);
    Place {
        name: "Venus",
        gm,
        r,
        day_h: 0.0,
        k: 1.896e-4,
        air: Air::of(gm / (r * r), 340.0, 200.0, 0.0434, 0.19),
    }
}

fn jupiter() -> Place {
    let (gm, r) = (1.26687e17, 7.1492e7);
    Place {
        name: "Jupiter",
        gm,
        r,
        day_h: 9.925,
        k: 6.35e-5,
        air: Air::of(gm / (r * r), 165.0, 110.0, 0.00231, 0.30),
    }
}

fn fly(p: &Place, c: &Craft, bar: f64, arrives_kg: f64, stop: Stop) -> Dive {
    let s = settings();
    let air = |z: f64| p.air.at(z);
    let spin = if p.day_h > 0.0 {
        crate::ascent::spin_along(p.r, p.day_h * 3600.0, 0.0, 90.0)
    } else {
        0.0
    };
    let d = dive(
        &s.descent,
        &s.ascent,
        &Deep {
            name: p.name.into(),
            gm: p.gm,
            radius_m: p.r,
            spin_m_s: spin,
            sutton_graves_k: p.k,
            air: &air,
            level_k: 300.0,
            level_m: p.air.height(bar),
            parking_m: 1.1 * p.r,
        },
        &Diver {
            name: "Trial".into(),
            arrives_kg,
            full_kg: FULL,
            lander: &|kg| c.lander(kg),
            rocket: &|kg| Ok(c.rocket(kg)),
            strain: Some(bar / 2.0),
            squeeze: Some(Squeeze {
                rated_pa: 2.0e5,
                breaks_pa: 2.8e5,
                joint: "cabin".into(),
            }),
        },
        stop,
    );
    println!("{} {bar} bar: {d:#?}", p.name);
    d
}

const STATION: Stop = Stop {
    docked: true,
    takes_kg: 1.0e9,
    stays_s: 0.0,
    there: false,
};

fn strong() -> Craft {
    Craft {
        push_n: 1.65e6,
        isp_s: 1000.0,
        heat: 66.0,
    }
}

#[test]
fn a_ship_fills_up_over_venus_and_comes_back_with_more() {
    let d = fly(&venus(), &strong(), 0.55, 15_000.0, STATION);
    assert!(d.can, "{}", d.words);
    let (down, up) = (d.down.clone().unwrap(), d.up.clone().unwrap());
    // Every kilogram is accounted for.
    assert!((15_000.0 - down.spent_kg - d.at_level_kg).abs() < 1.0);
    assert!((d.leaves_with_kg - up.spent_kg - d.back_with_kg).abs() < 1.0);
    assert!((d.back_with_kg - 15_000.0 - d.gain_kg).abs() < 1e-6);
    // The climb takes near 8.5 km/s: more than half a full ship of this exhaust.
    assert!((0.5..0.95).contains(&(up.spent_kg / FULL)), "{up:?}");
    // Its path begins at the top of the air and ends at the level; the climb's goes the other way.
    let level = venus().air.height(0.55);
    let ends = |w: &crate::dive::Way| {
        (
            w.path[0][2],
            w.path.last().unwrap()[2],
            w.path.last().unwrap()[1],
        )
    };
    let (a, b, share) = ends(&down);
    assert!(
        a > 9.0e4 && (b - level).abs() < 200.0 && share > 0.99,
        "{a} {b} {share} {level}"
    );
    let (a, b, _) = ends(&up);
    assert!((a - level).abs() < 200.0 && b > 9.0e4, "{a} {b}");
    // Already there, only the climb is flown, and it is the same climb.
    let there = Stop {
        takes_kg: 0.0,
        there: true,
        ..STATION
    };
    let c = fly(&venus(), &strong(), 0.55, d.leaves_with_kg, there);
    assert!(c.can && c.down.is_none() && (c.back_with_kg - d.back_with_kg).abs() < 1.0);
    // With nothing to fill from it can't come back.
    let dry = fly(
        &venus(),
        &strong(),
        0.55,
        15_000.0,
        Stop {
            takes_kg: 0.0,
            ..STATION
        },
    );
    assert!(dry.gets_down && !dry.can, "{}", dry.words);
}

#[test]
fn standing_on_its_engines_costs_what_it_weighs() {
    let p = venus();
    let stop = Stop {
        docked: false,
        takes_kg: 0.0,
        stays_s: 60.0,
        there: false,
    };
    let d = fly(&p, &strong(), 0.55, 40_000.0, stop);
    let g = p.gm / (p.r * p.r);
    let want = (DRY + d.at_level_kg) * g / (1000.0 * crate::G0);
    assert!((d.hold_kg_s / want - 1.0).abs() < 0.01, "{}", d.hold_kg_s);
}

#[test]
fn a_weak_ship_is_told_it_is_too_weak() {
    let mut c = strong();
    c.push_n = 5.0e5;
    let d = fly(&venus(), &c, 0.55, 30_000.0, STATION);
    assert!(!d.can && !d.gets_down);
    assert!(d.words.contains("too weak"), "{}", d.words);
}

#[test]
fn jupiter_is_too_much_for_a_ship_like_it() {
    let mut c = strong();
    c.push_n = 4.5e6;
    c.heat = 66.0;
    let d = fly(&jupiter(), &c, 1.0, 30_000.0, STATION);
    assert!(!d.can && !d.gets_down);
    assert!(d.words.contains("skin"), "{}", d.words);
    // With a skin that stands it, it gets down and stays there.
    c.heat = 2000.0;
    let d = fly(&jupiter(), &c, 1.0, 30_000.0, STATION);
    assert!(d.gets_down && !d.can, "{}", d.words);
    assert!(d.words.contains("km/s"), "{}", d.words);
}

/// Past its rating is said, and is never the reason it can't (Alex, 1 Jan 2027).
#[test]
fn a_pressed_hull_is_a_warning_and_never_a_no() {
    let shallow = fly(&venus(), &strong(), 1.0, 30_000.0, STATION);
    let deep = fly(&venus(), &strong(), 5.0, 30_000.0, STATION);
    let said = |d: &Dive| {
        let h = d.hazards.iter().find(|h| h.kind == "pressure").unwrap();
        h.level.clone()
    };
    assert_eq!(said(&shallow), "ok");
    assert_eq!(said(&deep), "danger");
    assert!(deep.gets_down, "{}", deep.words);
    assert!(deep.pressed.strain.unwrap() > 2.0);
}
