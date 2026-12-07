//! TC1 tests: colourants made from the air's own state.

use crate::colourants::*;
use crate::conditions::Conditions;
use crate::contract::Date;
use crate::giants::*;
use crate::scenario::fixture;
use sse_core::math as m;
use std::collections::BTreeMap;

/// Jupiter's fixture with another temperature at 1 bar, mix, starlight and gravity.
fn giant(t: f64, trace: &[(&str, f64)], flux: f64, g: f64) -> Conditions {
    let mut c = fixture("Jupiter");
    c.t_surface_k = t;
    c.flux_w_m2 = flux;
    c.gravity_m_s2 = g;
    c.internal_flux_w_m2 = sse_core::sheet::SIGMA_SB * m::pow(t / 1.33, 4.0);
    let tr: f64 = trace.iter().map(|x| x.1).sum();
    c.gases = [("h2", 0.86 * (1.0 - tr)), ("he", 0.14 * (1.0 - tr))]
        .into_iter()
        .chain(trace.iter().copied())
        .map(|(g, x)| (g.to_string(), x))
        .collect();
    c
}

fn saturn() -> Conditions {
    giant(
        134.0,
        &[("ch4", 0.0045), ("nh3", 0.000125), ("ph3", 5e-6)],
        14.8,
        10.44,
    )
}

fn made<'a>(l: &'a GiantLayout, id: &str) -> Option<&'a Made> {
    l.colourants.iter().find(|m| m.id == id)
}

fn why_not<'a>(l: &'a GiantLayout, id: &str) -> Option<&'a str> {
    l.colour_why_not
        .iter()
        .find(|n| n.id == id)
        .map(|n| n.why.as_str())
}

fn row(gs: &GiantSettings, id: &str) -> Colourant {
    gs.clouds
        .colourants
        .iter()
        .find(|r| r.id == id)
        .cloned()
        .expect("a colourant row")
}

/// Saturn's upper haze comes from its own phosphine and weak gravity, not from a Saturn-only correction: the same
/// row under Jupiter's gravity and light, with a fifth of the phosphine, makes several times less (gravity_power 2
/// alone is a factor of 5.6; with it at zero the two come out about equal).
#[test]
fn saturns_haze_from_its_phosphine_and_gravity() {
    let gs = base_settings();
    let r = row(&gs, "phosphorus_haze");
    let s = saturn();
    let j = giant(
        165.0,
        &[("ch4", 0.003), ("nh3", 0.00026), ("ph3", 1e-6)],
        50.3,
        24.79,
    );
    let (ls, lj) = (layout(&gs, &s), layout(&gs, &j));
    let ts = made(&ls, "phosphorus_haze")
        .expect("Saturn makes it")
        .tau_belt
        / drawn_factor(&s, &r);
    let tj = made(&lj, "phosphorus_haze")
        .expect("a Jupiter with phosphine makes some")
        .tau_belt
        / drawn_factor(&j, &r);
    assert!(ts > 3.0 * tj, "Saturn {ts} against Jupiter {tj}");
    // Saturn's own reference amount comes back for Saturn's own air (cloud-top belts carry the row's full depth).
    assert!(
        (ts - r.reference.tau).abs() < 0.05 * r.reference.tau,
        "{ts}"
    );
    // No phosphine, no phosphorus haze, said plainly.
    let l = layout(&gs, &fixture("Jupiter"));
    assert!(
        why_not(&l, "phosphorus_haze").is_some_and(|w| w.contains("ph3")),
        "{:?}",
        l.colour_why_not
    );
}

/// The state decides, never a deck's name: a fallback deck called "ammonia ice" over an air with no ammonia makes
/// no chromophore.
#[test]
fn chromophore_follows_the_ammonia_not_the_deck_name() {
    let gs = base_settings();
    let c = giant(100.0, &[("n2", 0.1), ("ch4", 0.02)], 50.0, 24.8);
    let l = layout(&gs, &c);
    assert!(
        l.decks.iter().any(|d| d.condensate == "ammonia ice"),
        "{:?}",
        l.decks
    );
    assert!(made(&l, "chromophore").is_none());
    assert!(why_not(&l, "chromophore").is_some_and(|w| w.contains("nh3")));
    // An ammonia-rich air without methane makes none either: both parents are needed.
    let l = layout(
        &gs,
        &giant(150.0, &[("nh3", 0.004), ("h2s", 0.0008)], 50.0, 24.8),
    );
    assert!(made(&l, "chromophore").is_none());
}

/// A cold giant's hydrogen sulphide goes into ammonium hydrosulphide cloud lower down, so no sulphur haze forms
/// above it, and the note names the deck that took it.
#[test]
fn sulphur_haze_scrubbed_by_a_deck_below() {
    let gs = base_settings();
    let cold = giant(
        134.0,
        &[("ch4", 0.0045), ("nh3", 0.0003), ("h2s", 0.0001)],
        14.8,
        10.4,
    );
    let l = layout(&gs, &cold);
    assert!(made(&l, "sulphur_haze").is_none());
    let w = why_not(&l, "sulphur_haze").expect("a note");
    assert!(w.contains("ammonium hydrosul"), "{w}");
    // A warm sulphur air makes it.
    let warm = layout(
        &gs,
        &giant(240.0, &[("so2", 0.004), ("h2s", 0.002)], 50.0, 24.8),
    );
    assert!(made(&warm, "sulphur_haze").is_some_and(|m| m.tau_belt > 1.0));
}

/// Too little heavy material is said, absolutely: a hundredth of Jupiter's methane and ammonia.
#[test]
fn metal_poor_air_says_so() {
    let gs = base_settings();
    let l = layout(
        &gs,
        &giant(165.0, &[("ch4", 0.00003), ("nh3", 0.000003)], 50.0, 24.8),
    );
    assert!(
        l.colour_why_not.iter().any(|n| n.id == "metal_poor"),
        "{:?}",
        l.colour_why_not
    );
    let l = layout(&gs, &fixture("Jupiter"));
    assert!(!l.colour_why_not.iter().any(|n| n.id == "metal_poor"));
}

/// A world's own factor: 0 takes a colourant away, 2 doubles it, and one nature would not make here can be added
/// by hand at the reference world's amount, said as such.
#[test]
fn hand_set_factors() {
    let gs = base_settings();
    let base = fixture("Jupiter");
    let natural = made(&layout(&gs, &base), "chromophore")
        .expect("Jupiter's chromophore")
        .tau_belt;
    let mut c = base.clone();
    c.colourants = BTreeMap::from([
        ("chromophore".to_string(), 2.0),
        ("sulphur_haze".to_string(), 1.0),
    ]);
    let l = layout(&gs, &c);
    let k = made(&l, "chromophore").expect("still made");
    assert!(
        (k.tau_belt - 2.0 * natural).abs() < 1e-9 * natural,
        "{} against {natural}",
        k.tau_belt
    );
    assert_eq!(k.set_by_hand, Some(2.0));
    let s = made(&l, "sulphur_haze").expect("added by hand");
    assert!(
        s.natural_tau == 0.0 && s.tau_belt > 0.0 && s.why.contains("Nature would not"),
        "{s:?}"
    );
    c.colourants = BTreeMap::from([("chromophore".to_string(), 0.0)]);
    assert!(made(&layout(&gs, &c), "chromophore").is_none_or(|m| m.tau_belt == 0.0));
}

/// Inside what the air allows, each world draws its own amount from its seed: the same everywhere it is asked,
/// inside the row's spread, and different between worlds.
#[test]
fn drawn_within_the_spread_and_repeatable() {
    let gs = base_settings();
    let r = row(&gs, "chromophore");
    let mut seen = vec![];
    for n in 0..8 {
        let mut c = fixture("Jupiter");
        c.address = format!("u:sol/sys:0/body:5/lab:{n}")
            .parse()
            .expect("an address");
        let f = drawn_factor(&c, &r);
        assert!(f >= r.spread[0] && f <= r.spread[1], "{f}");
        assert_eq!(f, drawn_factor(&c, &r));
        seen.push(f);
    }
    seen.sort_by(f64::total_cmp);
    assert!(seen[7] > 1.3 * seen[0], "{seen:?}");
}

/// The sulphur haze's reference depth is the Mie sum of Gao et al.'s nominal column through the sheet's index.
#[test]
fn sulphur_reference_is_gaos_column() {
    let q =
        sse_physics::run("sse.light.mie_scattering", &[0.1e-6, 550e-9, 2.07, 2.0e-6]).expect("Mie");
    let tau = 1e15 * m::PI * 1e-14 * q[0];
    let r = row(&base_settings(), "sulphur_haze");
    assert!(
        (tau - r.reference.tau).abs() < 0.5,
        "{tau} against {}",
        r.reference.tau
    );
}

/// A world whose air is on record (a catalogued Jupiter) shows its measured self: no draw.
#[test]
fn air_on_record_is_not_drawn() {
    let r = row(&base_settings(), "chromophore");
    let mut c = fixture("Jupiter");
    c.air_on_record = true;
    assert_eq!(drawn_factor(&c, &r), 1.0);
}

/// A scarce second parent limits the amount: a hundredth of Jupiter's methane with Jupiter's ammonia makes about a
/// hundredth of the chromophore, not all of it.
#[test]
fn a_scarce_second_parent_limits_it() {
    let gs = base_settings();
    let r = row(&gs, "chromophore");
    let rich = giant(165.0, &[("ch4", 0.003), ("nh3", 0.00026)], 50.3, 24.79);
    let poor = giant(165.0, &[("ch4", 0.00003), ("nh3", 0.00026)], 50.3, 24.79);
    let a = made(&layout(&gs, &rich), "chromophore")
        .expect("made")
        .tau_belt
        / drawn_factor(&rich, &r);
    let b = made(&layout(&gs, &poor), "chromophore")
        .expect("made")
        .tau_belt
        / drawn_factor(&poor, &r);
    assert!(b < 0.02 * a && b > 0.0, "{b} against {a}");
}

/// L4: a place's sunlight as a share of the world's mean averages to one over the sphere for the year's mean, at
/// any tilt, and with a short particle life it follows the season: the summer pole far above the winter pole.
#[test]
fn local_sunlight_averages_to_the_world_mean_and_follows_the_season() {
    let mut c = saturn();
    for tilt in [0.0, 26.73, 97.8] {
        c.obliquity_deg = tilt;
        c.eccentricity = 0.0;
        let (mut s, mut w) = (0.0, 0.0);
        for i in 0..180 {
            let lat = -89.5 + i as f64;
            let a = m::cos(lat * m::PI / 180.0);
            s += a * sun_shape(&c, lat, 0.3, None);
            w += a;
        }
        assert!((s / w - 1.0).abs() < 0.01, "tilt {tilt}: {}", s / w);
    }
    c.obliquity_deg = 26.73;
    // Northern summer solstice (a quarter year after northern spring), a life of a tenth of the year.
    let life = Some(0.1 * c.year_days / 365.25);
    let (n, s) = (
        sun_shape(&c, 70.0, 0.25, life),
        sun_shape(&c, -70.0, 0.25, life),
    );
    assert!(n > 1.0 && s < 0.2 * n, "north {n} south {s}");
}

/// L4: Saturn's upper haze, made by sunlight, is thicker and darker on the summer side than at the winter pole;
/// the even hydrocarbon haze keeps one depth everywhere.
#[test]
fn a_haze_made_by_sunlight_thins_and_pales_toward_the_winter_pole() {
    let gs = base_settings();
    let c = saturn();
    let mut c = c;
    c.obliquity_deg = 26.73;
    c.year_days = 10759.0;
    let p = prepare(
        &gs,
        &c,
        Date {
            day: 0.25 * c.year_days,
        },
    );
    let read = |lat: f64, kind: &str| {
        giant_cell(&gs, &c, &p, lat, 0.0)
            .aerosols
            .into_iter()
            .find(|a| a.kind == kind)
            .map(|a| (a.optical_depth, a.absorption))
            .expect(kind)
    };
    let (tn, an) = read(60.0, "p2h4");
    let (ts, as_) = read(-60.0, "p2h4");
    assert!(tn > 3.0 * ts, "summer {tn} winter {ts}");
    assert!(
        an > 3.0 * as_ && as_ < 1.0,
        "absorption summer {an} winter {as_}"
    );
    let row = row(&gs, "hydrocarbon_haze");
    assert!(row.reference.lat_deg.is_none());
    if made(&p.layout, "hydrocarbon_haze").is_some() {
        assert_eq!(read(60.0, "titan-tholin"), read(-60.0, "titan-tholin"));
    }
}
