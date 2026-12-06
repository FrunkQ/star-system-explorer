//! Lights people place (track LT): written under their parent, switched,
//! moved, withdrawn, dated, found under a bounds, kept from an audience that
//! was not told, and refused numbers out of reach with the reason.

use super::lights::*;
use super::*;

fn addr(s: &str) -> Address {
    s.parse().unwrap()
}
fn t(y: i64) -> UniverseTime {
    UniverseTime::years(y)
}
fn pubr() -> Publisher {
    Publisher::new("gm", "record", "1")
}
fn lamp() -> LightDraft {
    LightDraft {
        parent: addr("u:demo/sys:sol/body:mars/feature:lava-tube@3.2.7.1"),
        id: "camp".into(),
        kind: "lamp".into(),
        name: "camp lamp".into(),
        flux_lm: 1000.0,
        beam_deg: 180.0,
        colour_k: None,
        spread_m: 0.0,
        at: LightAt::Ground {
            lat_deg: 18.65,
            lon_deg: -133.8,
            up_m: 1.5,
        },
        aim: None,
        on: true,
        audience: Audience::everyone(),
        writer: "gm".into(),
        reason: Some("the party's camp in the tube".into()),
        source: None,
        withdraw: false,
    }
}

#[test]
fn a_light_hangs_off_its_parent_and_is_switched_moved_and_withdrawn() {
    let mut ch = Chronicle::new();
    let (light, _) = set_light(&mut ch, &lamp(), t(10), &pubr()).unwrap();
    assert_eq!(
        light.to_string(),
        "u:demo/sys:sol/body:mars/feature:lava-tube@3.2.7.1/light:camp"
    );
    let mars = addr("u:demo/sys:sol/body:mars");
    assert!(
        lights_at(ch.events(), t(9), &mars, "gm").is_empty(),
        "not before it was set down"
    );
    let now = lights_at(ch.events(), t(11), &mars, "gm");
    assert_eq!(now.len(), 1);
    assert_eq!(now[0].flux_lm, 1000.0);
    assert_eq!(now[0].colour_k, None, "white when no colour is given");
    assert!(now[0].on);
    assert!(
        lights_at(ch.events(), t(11), &addr("u:demo/sys:sol/body:venus"), "gm").is_empty(),
        "found only under its own world"
    );
    let mut off = lamp();
    off.on = false;
    set_light(&mut ch, &off, t(20), &pubr()).unwrap();
    let h = history(ch.events(), t(30));
    assert_eq!(h.len(), 2);
    assert_eq!(h[0].until_s, Some(t(20).s));
    assert!(!h[1].on, "switched off is a replacement, still standing");
    assert_eq!(lights_at(ch.events(), t(30), &mars, "gm").len(), 1);
    let mut gone = lamp();
    gone.withdraw = true;
    set_light(&mut ch, &gone, t(40), &pubr()).unwrap();
    assert!(lights_at(ch.events(), t(41), &mars, "gm").is_empty());
    assert_eq!(
        lights_at(ch.events(), t(35), &mars, "gm").len(),
        1,
        "still there before it was taken away"
    );
}

#[test]
fn a_ship_light_stands_in_the_ship_frame_and_a_city_spreads() {
    let mut ch = Chronicle::new();
    let mut flood = lamp();
    flood.parent = addr("u:demo/construct:kestrel");
    flood.id = "flood-1".into();
    flood.kind = "floodlight".into();
    flood.flux_lm = 100_000.0;
    flood.beam_deg = 30.0;
    flood.colour_k = Some(5000.0);
    flood.at = LightAt::Frame {
        x_m: 2.0,
        y_m: 0.5,
        z_m: -1.0,
    };
    flood.aim = Some(LightAim {
        az_deg: 90.0,
        el_deg: -40.0,
    });
    set_light(&mut ch, &flood, t(1), &pubr()).unwrap();
    let mut city = lamp();
    city.parent = addr("u:demo/sys:sol/body:mars");
    city.id = "port-meridian".into();
    city.kind = "city".into();
    city.flux_lm = 4e9;
    city.spread_m = 12_000.0;
    city.colour_k = Some(3000.0);
    set_light(&mut ch, &city, t(1), &pubr()).unwrap();
    let ship = lights_at(ch.events(), t(2), &addr("u:demo/construct:kestrel"), "gm");
    assert_eq!(ship.len(), 1);
    assert_eq!(
        ship[0].at,
        LightAt::Frame {
            x_m: 2.0,
            y_m: 0.5,
            z_m: -1.0
        }
    );
    assert_eq!(
        ship[0].aim,
        Some(LightAim {
            az_deg: 90.0,
            el_deg: -40.0
        })
    );
    let all = lights_at(ch.events(), t(2), &addr("u:demo"), "gm");
    assert_eq!(all.len(), 2);
    let c = all.iter().find(|l| l.kind == "city").unwrap();
    assert_eq!((c.spread_m, c.colour_k), (12_000.0, Some(3000.0)));
}

#[test]
fn an_audience_not_told_does_not_see_it_in_the_record() {
    let mut ch = Chronicle::new();
    let mut secret = lamp();
    secret.audience = Audience::gm();
    set_light(&mut ch, &secret, t(1), &pubr()).unwrap();
    let mars = addr("u:demo/sys:sol/body:mars");
    assert_eq!(lights_at(ch.events(), t(2), &mars, "gm").len(), 1);
    assert!(lights_at(ch.events(), t(2), &mars, "seat:ana").is_empty());
}

#[test]
fn numbers_out_of_reach_are_refused_with_the_reason() {
    let mut ch = Chronicle::new();
    let refused = |f: &dyn Fn(&mut LightDraft), word: &str, ch: &mut Chronicle| {
        let mut d = lamp();
        f(&mut d);
        match set_light(ch, &d, t(1), &pubr()) {
            Err(RecordError::BadValue { why, .. }) => assert!(why.contains(word), "{why}"),
            other => panic!("expected a refusal naming {word}, got {other:?}"),
        }
    };
    refused(&|d| d.flux_lm = 0.0, "flux_lm", &mut ch);
    refused(&|d| d.flux_lm = f64::NAN, "flux_lm", &mut ch);
    refused(&|d| d.beam_deg = 190.0, "beam_deg", &mut ch);
    refused(&|d| d.colour_k = Some(500.0), "colour_k", &mut ch);
    refused(&|d| d.spread_m = -1.0, "spread_m", &mut ch);
    refused(
        &|d| {
            d.at = LightAt::Ground {
                lat_deg: 91.0,
                lon_deg: 0.0,
                up_m: 0.0,
            }
        },
        "lat_deg",
        &mut ch,
    );
    assert!(ch.events().is_empty(), "nothing refused was written");
}
