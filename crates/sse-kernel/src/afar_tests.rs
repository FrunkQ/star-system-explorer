//! A star with a structure round it, as other systems have it: its own light
//! less what is kept, and the structure's heat; or the look somebody said.
use crate::star_engines_tests::{adopted, build, send, SYS};
use crate::Kernel;
use serde_json::{json, Value};
use sse_core::sheet::AU;

const THING: &str = "u:push/sys:@sn-sol/construct:@engine";
const L_SUN: f64 = sse_core::quantity::consts::L_SUN;

fn num(v: &Value) -> f64 {
    v.as_f64().unwrap_or_else(|| panic!("{v} is no number"))
}
fn near(a: f64, b: f64, within: f64) {
    assert!((a / b - 1.0).abs() < within, "{a} for {b}");
}

/// The Sun on the star map: its light, in Suns, and how hot it looks.
fn mapped(k: &mut Kernel) -> [f64; 2] {
    let r = send(
        k,
        json!({"op": "local_stars", "centre": SYS, "radius_pc": 1.0}),
    );
    let stars = r["local"]["stars"]
        .as_array()
        .unwrap_or_else(|| panic!("{r}"));
    let sun = stars.iter().find(|s| s["centre"] == true).unwrap();
    [num(&sun["luminosity_lsun"]), num(&sun["teff_k"])]
}

/// The Sun in the sky from ten light years off: its magnitude to the eye and
/// in the near infrared, none where it is past what is asked for.
fn in_the_sky(k: &mut Kernel) -> Option<[f64; 2]> {
    let (star, ask) = sky_ask(k);
    let r = send(k, ask);
    let stars = r["sky"]["stars"]
        .as_array()
        .unwrap_or_else(|| panic!("{r}"));
    let s = stars.iter().find(|s| s["address"] == star.as_str())?;
    let of = |b: &str| {
        let all = s["magnitudes"].as_array().unwrap();
        num(&all.iter().find(|m| m["band"] == b).unwrap()["m_vega"])
    };
    Some([of("V"), of("Ks")])
}

/// The Sun's star, and the ask of the sky it is seen in.
pub(crate) fn sky_ask(k: &mut Kernel) -> (String, Value) {
    let r = send(k, json!({"op": "star_slot", "system": SYS}));
    let star = r["slot"]["star"].as_str().unwrap().to_string();
    let r = send(
        k,
        json!({"op": "local_stars", "centre": SYS, "radius_pc": 0.1}),
    );
    let t = num(&r["local"]["t_myr"]);
    let u = k.universe.as_ref().unwrap();
    let st = u
        .chronicle
        .state_at(sse_chronicle::UniverseTime::seconds(i64::MAX));
    let pin = crate::slot::pinned(&st, &star.parse().unwrap()).unwrap();
    let p = pin.orbit.xyz(t);
    let ask = json!({"op": "sky_from_here", "position_pc": [p[0] + 3.0, p[1], p[2]],
        "t_myr": t, "limit_mag": 3.0, "band": "Ks", "bands": ["V", "Ks"], "galaxies": false});
    (star, ask)
}

#[test]
fn a_closed_shell_leaves_a_warm_point_with_all_the_stars_power() {
    let mut k = adopted();
    let bare = mapped(&mut k);
    let sky = in_the_sky(&mut k).expect("the Sun is seen");
    let card = |k: &mut Kernel| {
        let r = send(k, json!({"op": "resolved_system", "system": SYS}));
        r["facts"][format!("{SYS}/star:@sun")].clone()
    };
    let own = card(&mut k);
    // Its warmth goes with the shell's size, so two sizes are held to the sum
    // sigma T^4 = L / 4 pi R^2, worked here from the sheet's constants.
    for au in [0.04, 2.0] {
        build(
            &mut k,
            json!({"type": "dyson-sphere", "settings": {"radius_m": au * AU, "efficiency": 0.0, "sent_away": 0.0}}),
        );
        let [l, t] = mapped(&mut k);
        near(l, bare[0], 1e-9);
        let r = au * AU;
        let flux = l * L_SUN / (4.0 * std::f64::consts::PI * r * r);
        near(t, (flux / 5.670_374_419e-8).sqrt().sqrt(), 0.01);
        // A small shell is a red ember, a wide one too cool for either band.
        match in_the_sky(&mut k) {
            Some([v, ks]) if au < 1.0 => {
                // 1,968 K for 5,772 K with the same power: by Planck's law
                // 4.8 magnitudes fainter at 0.55 um and 1.9 brighter at 2.16.
                assert!((v - sky[0] - 4.8).abs() < 0.3, "V {v} for {}", sky[0]);
                assert!((ks - sky[1] + 1.9).abs() < 0.3, "Ks {ks} for {}", sky[1]);
            }
            None if au > 1.0 => {}
            x => panic!("{au} AU: {x:?}"),
        }
    }
    // The star itself is what it was.
    assert!(own["star.luminosity"].is_number(), "{own}");
    assert_eq!(card(&mut k), own);
    // Half of it stopped, and all of that beamed away: half the light, the
    // same colour.
    build(
        &mut k,
        json!({"type": "dyson-sphere", "settings": {"radius_m": 2.0 * AU, "cover": 0.5, "efficiency": 1.0, "sent_away": 1.0}}),
    );
    let [l, t] = mapped(&mut k);
    near(l, bare[0] * 0.5, 1e-9);
    near(t, bare[1], 1e-9);
    let r = send(
        &mut k,
        json!({"op": "withdraw", "address": THING, "at_s": 0, "others": "take"}),
    );
    assert_ne!(r["type"], "error", "{r}");
    assert_eq!(mapped(&mut k), bare);
}

#[test]
fn a_look_said_outright_is_what_distant_eyes_have() {
    let mut k = adopted();
    let bare = mapped(&mut k);
    let say = |k: &mut Kernel, field: &str, v: Value| {
        let r = send(
            k,
            json!({"op": "set_authored_batch", "occurred_at_s": 0, "edits": [
                {"address": format!("{SYS}/star:@sun"), "field": field, "value": v}]}),
        );
        assert_ne!(r["type"], "error", "{r}");
    };
    // One half said leaves the other as worked out.
    let said = crate::afar::SAID;
    say(&mut k, said, json!({"temperature_k": 700.0}));
    assert_eq!(mapped(&mut k), [bare[0], 700.0]);
    say(
        &mut k,
        said,
        json!({"temperature_k": 700.0, "luminosity_w": 0.001 * L_SUN}),
    );
    let [l, t] = mapped(&mut k);
    near(l, 0.001, 1e-9);
    assert_eq!(t, 700.0);
    // The screen has both, told apart.
    let r = send(&mut k, json!({"op": "built_forms", "system": SYS}));
    let a = &r["afar"][0];
    assert_eq!(a["star"], format!("{SYS}/star:@sun"));
    near(num(&a["luminosity_w"]), 0.001 * L_SUN, 1e-9);
    near(num(&a["own_luminosity_w"]), L_SUN, 0.05);
}

/// On a player's own machine, from the copy it is sent: a shell nobody has
/// told them of dims nothing; a cover is what they see; shown the shell, they
/// see what the GM sees.
#[test]
fn a_players_sky_does_not_give_a_hidden_shell_away() {
    let pack = |t: &str| serde_json::from_str::<Value>(t).unwrap();
    let packs = [
        pack(sse_builtin::text("packs/base-time/pack.json")),
        pack(include_str!(
            "../../../packages/shell/src/documents/kestrel.player-data.pack.json"
        )),
    ];
    let done = |k: &mut Kernel, ask: Value| {
        let r = send(k, ask);
        assert_ne!(r["type"], "error", "{r}");
        r
    };
    let mut gm = Kernel::new();
    done(&mut gm, json!({"op": "load_stack", "packs": packs}));
    done(
        &mut gm,
        json!({"op": "open_universe", "id": "push", "seed": "push"}),
    );
    done(
        &mut gm,
        json!({"op": "adopt", "import_v3": crate::star_engines_tests::SOL}),
    );
    let star = format!("{SYS}/star:@sun");
    let set = |k: &mut Kernel, a: &str, more: Value| {
        let mut ask = json!({"op": "set_known", "audience": "everyone", "address": a, "at_s": 0});
        for (x, v) in more.as_object().unwrap() {
            ask[x] = v.clone();
        }
        done(k, ask);
    };
    for a in [SYS, star.as_str()] {
        set(&mut gm, a, json!({"landmark": "known"}));
    }
    let theirs = |gm: &mut Kernel| {
        let r = done(gm, json!({"op": "audience_copy", "audience": "everyone"}));
        let mut p = Kernel::new();
        done(&mut p, json!({"op": "load_stack", "packs": packs}));
        done(&mut p, json!({"op": "take_copy", "copy": r["copy"]}));
        // What stands there as they are told, on the GM's machine and theirs.
        let of = |k: &mut Kernel| {
            let ask = json!({"op": "built_forms", "system": SYS, "audience": "everyone"});
            let r = send(k, ask);
            assert_eq!(r["type"], "built_forms_are", "{r}");
            r["forms"].clone()
        };
        let forms = of(&mut p);
        assert_eq!(of(gm), forms);
        (mapped(&mut p), forms)
    };
    let (bare, _) = theirs(&mut gm);
    assert_eq!(bare, mapped(&mut gm));
    build(
        &mut gm,
        json!({"type": "dyson-sphere", "settings": {"radius_m": 0.04 * AU, "efficiency": 0.0, "sent_away": 0.0}}),
    );
    set(&mut gm, THING, json!({"landmark": "gm_only"}));
    let dimmed = mapped(&mut gm);
    assert!(dimmed[1] < 0.5 * bare[1], "{dimmed:?}");
    assert_eq!(theirs(&mut gm), (bare, json!([])));
    let told = |k: &mut Kernel, more: Value| {
        let mut ask = json!({"op": "built_forms", "system": SYS, "audience": "everyone"});
        let more = more.as_object().unwrap().clone();
        ask.as_object_mut().unwrap().extend(more);
        send(k, ask)
    };
    assert!(told(&mut gm, json!({})).get("afar").is_none());
    let tried = told(
        &mut gm,
        json!({"try_at": star, "try_form": {"type": "dyson-sphere"}}),
    );
    assert_eq!(tried["code"], "not_permitted", "{tried}");
    let ground =
        json!({"op": "built_ground", "system": SYS, "address": THING, "audience": "everyone"});
    assert_eq!(send(&mut gm, ground)["code"], "unknown_form");
    set(
        &mut gm,
        &star,
        json!({"field": crate::afar::SAID, "landmark": null,
            "told": {"value": {"luminosity_w": 0.25 * L_SUN, "temperature_k": 3000.0}, "until": THING}}),
    );
    let ([l, t], forms) = theirs(&mut gm);
    assert_eq!(forms, json!([]));
    near(l, 0.25, 1e-9);
    assert_eq!(t, 3000.0);
    assert_eq!(mapped(&mut gm), dimmed);
    set(&mut gm, THING, json!({"landmark": "known"}));
    // Shown the shell, they have what the GM has of it.
    let (seen, forms) = theirs(&mut gm);
    assert_eq!(seen, dimmed);
    let all = send(&mut gm, json!({"op": "built_forms", "system": SYS}));
    assert_eq!(forms, all["forms"]);
    assert_eq!(forms[0]["address"], THING);
    // The star itself no more than heard of, the shell is as wide, and the
    // star's card says no more than it did.
    set(&mut gm, &star, json!({"landmark": "heard_of"}));
    let (_, heard) = theirs(&mut gm);
    assert_eq!(heard[0]["parts"], forms[0]["parts"]);
}
