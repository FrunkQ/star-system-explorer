//! LG1: `local_stars`, the Local galaxy map's read. The arrows must be the
//! stars' own motion: a later read puts each star where its arrow pointed.

use crate::Kernel;
use serde_json::{json, Value};

fn send(k: &mut Kernel, v: Value) -> Value {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

const SOL: &str = include_str!("../../../tests/fixtures/v3/synthetic-sol.json");
const SYS: &str = "u:lg1/sys:@1";

fn adopted() -> Kernel {
    let mut k = Kernel::new();
    let r = send(
        &mut k,
        json!({"op": "open_universe", "id": "lg1", "seed": "lg1"}),
    );
    assert!(r["type"] != "error", "{r}");
    let r = send(&mut k, json!({"op": "adopt", "import_v3": SOL}));
    assert_eq!(r["type"], "adopted", "{r}");
    k
}

fn v3(v: &Value) -> [f64; 3] {
    serde_json::from_value(v.clone()).unwrap()
}

fn norm(v: [f64; 3]) -> f64 {
    (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt()
}

#[test]
fn a_system_sits_at_the_middle_among_its_own_galaxys_stars() {
    let mut k = adopted();
    let ask = json!({"op": "local_stars", "centre": SYS, "radius_pc": 10.0, "systems": [SYS]});
    let r = send(&mut k, ask.clone());
    assert_eq!(r["type"], "local_stars_read", "{r}");
    let l = &r["local"];
    assert_eq!(l["centre"]["system"], SYS);
    let stars = l["stars"].as_array().unwrap();
    // Near the Sun some 0.05 to 0.1 systems per cubic parsec: a 10 pc ball
    // holds a few hundred, never a handful and never many thousands.
    assert!((100..3_000).contains(&stars.len()), "{}", stars.len());
    // The centre is first, at the middle and at rest against itself.
    let c = &stars[0];
    assert_eq!(c["centre"], true, "{c}");
    assert_eq!(c["system"], SYS, "the slot star says which system it is");
    assert!(norm(v3(&c["xyz_pc"])) < 1e-9);
    assert!(norm(v3(&c["v_kms"])) < 1e-9);
    // The system is placed where its slot star is.
    let placed = &l["systems"][0];
    assert_eq!(placed["star"], c["address"]);
    assert!(norm(v3(&placed["xyz_pc"])) < 1e-9);
    // Every other star is inside the reach, nearest first, and moves at
    // the tens of km/s the disc's stars do against one another.
    let mut last = 0.0;
    let mut fast = 0;
    for s in &stars[1..] {
        let d = s["distance_pc"].as_f64().unwrap();
        assert!(d >= last && d <= 10.0, "{d}");
        last = d;
        let v = norm(v3(&s["v_kms"]));
        assert!(v < 600.0, "{s}");
        if v > 5.0 {
            fast += 1;
        }
    }
    assert!(fast * 2 > stars.len(), "most stars move against the centre");
    assert_eq!(send(&mut k, ask), r, "the same read twice");
}

#[test]
fn a_later_read_puts_each_star_where_its_arrow_pointed() {
    let mut k = adopted();
    let a = send(
        &mut k,
        json!({"op": "local_stars", "centre": SYS, "radius_pc": 10.0}),
    );
    let t = a["local"]["t_myr"].as_f64().unwrap();
    // A thousand years on: the axes turn with the centre round the galaxy
    // by about 3e-5 rad in that time, a few 1e-4 pc at this reach.
    let dt = 0.001;
    let b = send(
        &mut k,
        json!({"op": "local_stars", "centre": SYS, "radius_pc": 11.0, "t_myr": t + dt}),
    );
    let later = b["local"]["stars"].as_array().unwrap();
    let km_per_pc_myr = 0.977_792_221_673_0;
    let mut checked = 0;
    for s in a["local"]["stars"].as_array().unwrap() {
        let Some(s2) = later.iter().find(|x| x["address"] == s["address"]) else {
            continue;
        };
        let (p, q, v) = (v3(&s["xyz_pc"]), v3(&s2["xyz_pc"]), v3(&s["v_kms"]));
        let moved = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
        let said = v.map(|x| x / km_per_pc_myr * dt);
        let miss = norm([moved[0] - said[0], moved[1] - said[1], moved[2] - said[2]]);
        // Absolute: a millionth of a parsec per km/s of error would be 1e-3 pc.
        assert!(
            miss < 1.0e-3,
            "{} moved {moved:?}, arrow {said:?}",
            s["address"]
        );
        checked += 1;
    }
    assert!(checked > 10, "{checked}");
}

#[test]
fn a_system_with_no_slot_says_so_and_a_bad_reach_is_refused() {
    let mut k = adopted();
    let r = send(
        &mut k,
        json!({"op": "local_stars", "radius_pc": 3.0, "systems": ["u:lg1/sys:nowhere"]}),
    );
    assert_eq!(r["type"], "local_stars_read", "{r}");
    assert!(r["local"]["systems"][0]["star"].is_null());
    let bad = send(&mut k, json!({"op": "local_stars", "radius_pc": 500.0}));
    assert_eq!(bad["code"], "bad_request", "{bad}");
}

/// LG2: the stream through a reach agrees with reads at its own dates.
#[test]
fn the_stream_says_who_enters_leaves_and_how_close_each_comes() {
    let mut k = adopted();
    let a = send(
        &mut k,
        json!({"op": "local_stars", "centre": SYS, "radius_pc": 4.0}),
    );
    let now = a["local"]["t_myr"].as_f64().unwrap();
    // Inside one frame of the fill (0.1 Myr), so nobody is redrawn.
    let t0 = (now / 0.1).floor() * 0.1 + 0.02;
    let t1 = t0 + 0.06;
    let r = send(
        &mut k,
        json!({"op": "local_stars", "centre": SYS, "radius_pc": 4.0, "t_myr": t0, "until_myr": t1}),
    );
    assert_eq!(r["type"], "local_stars_read", "{r}");
    let s = &r["local"]["stream"];
    assert_eq!(s["frames"].as_array().unwrap().len(), 1, "{}", s["frames"]);
    let passing = s["passing"].as_array().unwrap();
    // Everyone inside at the start is in the stream, there already.
    let at_start = r["local"]["stars"].as_array().unwrap();
    for x in at_start.iter().filter(|x| x["centre"] != true) {
        let p = passing
            .iter()
            .find(|p| p["address"] == x["address"])
            .unwrap_or_else(|| {
                panic!("{} inside at the start but not in the stream", x["address"])
            });
        assert!(p["enter_myr"].is_null(), "{p}");
    }
    let mut entered = 0;
    let mut checked = 0;
    for p in passing {
        let tc = p["closest_myr"].as_f64().unwrap();
        assert!((t0..=t1).contains(&tc), "{p}");
        // A read at the closest time finds it at the closest distance.
        if checked < 6 {
            let then = send(
                &mut k,
                json!({"op": "local_stars", "centre": SYS, "radius_pc": 4.5, "t_myr": tc}),
            );
            let x = then["local"]["stars"]
                .as_array()
                .unwrap()
                .iter()
                .find(|x| x["address"] == p["address"])
                .unwrap_or_else(|| panic!("{} not found at its closest", p["address"]))
                .clone();
            let d = x["distance_pc"].as_f64().unwrap();
            let want = p["closest_pc"].as_f64().unwrap();
            assert!((d - want).abs() < 1.0e-3, "{d} against {want}");
            checked += 1;
        }
        if let Some(te) = p["enter_myr"].as_f64() {
            entered += 1;
            assert!(te > t0 && te <= tc, "{p}");
            // Just after it enters it is inside; just before, outside.
            let d_at = |t: f64, k: &mut Kernel| {
                let v = send(
                    k,
                    json!({"op": "local_stars", "centre": SYS, "radius_pc": 4.5, "t_myr": t}),
                );
                v["local"]["stars"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .find(|x| x["address"] == p["address"])
                    .map(|x| x["distance_pc"].as_f64().unwrap())
            };
            if entered <= 2 {
                assert!(d_at(te + 1e-4, &mut k).unwrap() < 4.0, "{p}");
                assert!(d_at(te - 1e-4, &mut k).unwrap_or(9.0) > 4.0, "{p}");
            }
        }
    }
    assert!(checked > 0 && entered > 0, "{checked} {entered}");
    assert_eq!(
        send(
            &mut k,
            json!({"op": "local_stars", "centre": SYS, "radius_pc": 4.0, "t_myr": t0, "until_myr": t1})
        ),
        r,
        "the same stream twice"
    );
    // Too long a window is refused.
    let bad = send(
        &mut k,
        json!({"op": "local_stars", "centre": SYS, "radius_pc": 4.0, "t_myr": t0, "until_myr": t0 + 2.0}),
    );
    assert_eq!(bad["type"], "error", "{bad}");
}

/// LG2's closure with the event layer: stars cross a sphere as often as the
/// statistical rate the event layer draws passes from, n pi b^2 v (so a
/// real pass inside a read window replaces a drawn one one for one).
#[test]
fn stars_cross_the_reach_at_the_rate_the_statistical_passes_use() {
    let mut k = adopted();
    let a = send(
        &mut k,
        json!({"op": "local_stars", "centre": SYS, "radius_pc": 8.0}),
    );
    let now = a["local"]["t_myr"].as_f64().unwrap();
    let t0 = (now / 0.1).floor() * 0.1;
    let reach = 3.0;
    let r = send(
        &mut k,
        json!({"op": "local_stars", "centre": SYS, "radius_pc": reach, "t_myr": t0, "until_myr": t0 + 1.0}),
    );
    let s = &r["local"]["stream"];
    assert_eq!(s["frames"].as_array().unwrap().len(), 10);
    let entered = s["passing"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|p| p["enter_myr"].is_number())
        .count() as f64;
    // Density and mean relative speed from the wider read.
    let stars: Vec<&Value> = a["local"]["stars"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|x| x["centre"] != true)
        .collect();
    let n = stars.len() as f64 / (4.0 / 3.0 * std::f64::consts::PI * 512.0);
    let v_mean = stars.iter().map(|x| norm(v3(&x["v_kms"]))).sum::<f64>() / stars.len() as f64;
    let pc_myr = v_mean / 0.977_792_221_673_0;
    let want = n * std::f64::consts::PI * reach * reach * pc_myr * 1.0;
    assert!(
        entered > 0.6 * want && entered < 1.6 * want,
        "{entered} entries against {want:.1} from n pi b^2 v"
    );
}

/// LG2: the stream as a level of the one collapse engine, held to the
/// engine's harness: closure (crossings against the event layer's
/// statistical rate), order of looking, and two ends to every pass (read
/// from the passing star, the system's star passes it at the same time and
/// distance).
#[test]
fn the_stream_level_passes_the_engine_harness() {
    use sse_resolve::harness::{closure, order_free, two_ends, End};
    use sse_resolve::Thing;
    let row = crate::levels::levels()
        .get(crate::levels::STAR_STREAM)
        .expect("stream row")
        .clone();
    let mut k = adopted();
    let a = send(
        &mut k,
        json!({"op": "local_stars", "centre": SYS, "radius_pc": 3.0}),
    );
    let now = a["local"]["t_myr"].as_f64().unwrap();
    let t0 = (now / 0.1).floor() * 0.1;
    let ask = json!({"op": "local_stars", "centre": SYS, "radius_pc": 3.0, "t_myr": t0, "until_myr": t0 + 1.0});
    let r = send(&mut k, ask.clone());
    let s = &r["local"]["stream"];
    let member = |p: &Value| {
        let addr: sse_core::Address = p["address"].as_str().unwrap().parse().unwrap();
        let mut t = Thing::stub(addr, &row.id, row.key.version);
        if p["enter_myr"].is_number() {
            t.claims.insert("crossings".into(), 1);
        }
        t
    };
    let passing = s["passing"].as_array().unwrap();
    let children: Vec<Thing> = passing.iter().map(member).collect();
    let expected = s["expected_crossings"].as_f64().unwrap();
    let stock = [("crossings".to_string(), expected.round() as u64)]
        .into_iter()
        .collect();
    let ratio = closure(&row, &stock, &children).unwrap_or_else(|e| panic!("{e}"));
    eprintln!(
        "stream closure {ratio:.2}: {} crossings, {expected:.1} expected",
        s["crossings"]
    );

    // Order of looking: each member read back from a fresh stream read is the same.
    let keys: Vec<sse_core::Address> = passing
        .iter()
        .filter(|p| p["enter_myr"].is_number())
        .take(3)
        .map(|p| p["address"].as_str().unwrap().parse().unwrap())
        .collect();
    assert!(!keys.is_empty());
    let mut k2 = adopted();
    order_free(&keys, |addr| {
        let v = send(&mut k2, ask.clone());
        v["local"]["stream"]["passing"]
            .as_array()
            .unwrap()
            .iter()
            .find(|p| p["address"] == addr.to_string())
            .map(member)
            .ok_or_else(|| format!("{addr} gone"))
    })
    .unwrap();

    // Two ends: the nearest pass in the window, read from both stars.
    let near = passing
        .iter()
        .filter(|p| p["frame"].is_number())
        .min_by(|x, y| {
            x["closest_pc"]
                .as_f64()
                .unwrap()
                .total_cmp(&y["closest_pc"].as_f64().unwrap())
        })
        .unwrap();
    let centre: sse_core::Address = r["local"]["centre"]["star"]
        .as_str()
        .unwrap()
        .parse()
        .unwrap();
    let other: sse_core::Address = near["address"].as_str().unwrap().parse().unwrap();
    let b = near["closest_pc"].as_f64().unwrap();
    let tc = near["closest_myr"].as_f64().unwrap();
    let frame = near["frame"].as_i64().unwrap();
    let (fa, fb) = (frame as f64 * 0.1, (frame + 1) as f64 * 0.1);
    let back = send(
        &mut k,
        json!({"op": "local_stars", "centre": other.to_string(), "radius_pc": b + 0.5, "t_myr": fa.max(t0), "until_myr": fb.min(t0 + 1.0)}),
    );
    let seen = back["local"]["stream"]["passing"]
        .as_array()
        .unwrap()
        .iter()
        .find(|p| p["address"] == centre.to_string())
        .unwrap_or_else(|| {
            panic!(
                "the system's star is not in its passer's stream: {}",
                back["local"]["stream"]
            )
        })
        .clone();
    let end = |from: &sse_core::Address, to: &sse_core::Address, b: f64, t: f64| End {
        flow: "close-pass".into(),
        from: from.clone(),
        to: to.clone(),
        // Distance to a micro-parsec and time to a tenth of a year.
        amount: (b * 1.0e6).round() as u64 * 100_000_000 + ((t - t0) * 1.0e7).round() as u64,
    };
    two_ends(
        &[end(&centre, &other, b, tc)],
        &[end(
            &centre,
            &other,
            seen["closest_pc"].as_f64().unwrap(),
            seen["closest_myr"].as_f64().unwrap(),
        )],
    )
    .unwrap();
}

/// LG2: the impulse edge, against the sum by hand in au, years and suns
/// (G = 4 pi^2): a sun passing a sun 200 au out at 1 km/s (0.2109 au a
/// year) unbinds what orbits beyond (200^4 0.2109^2 / (4 G))^(1/3) = 76.7
/// au. Never beyond the pass itself; a field pass keeps nothing.
#[test]
fn a_pass_strips_beyond_the_impulse_edge() {
    let au_pc = 1.0 / 206_264.806;
    let a = crate::local_stars::strip_au(1.0, 1.0, 200.0 * au_pc, 1.0);
    assert!((a - 76.7).abs() < 0.8, "{a}");
    // b^(4/3) and v^(2/3): twice as far, 2.52 times the edge; three times as fast, 2.08.
    let far = crate::local_stars::strip_au(1.0, 1.0, 400.0 * au_pc, 1.0);
    assert!((far / a - 2.519_842_099_789_746).abs() < 1e-3);
    // At 30 km/s and 1,000 au the edge passes the pass distance: capped there.
    let fast = crate::local_stars::strip_au(1.0, 0.5, 1000.0 * au_pc, 30.0);
    assert!((fast - 1000.0).abs() < 1e-3, "{fast}");
    assert!(!crate::local_stars::capture_possible(
        1.0,
        0.5,
        1000.0 * au_pc,
        30.0
    ));
    assert!(crate::local_stars::capture_possible(
        1.0,
        0.5,
        1000.0 * au_pc,
        0.5
    ));
}

/// LG2: over the campaign's lived time a system's passes are the real ones
/// and no drawn one is left there; outside it they are drawn as before.
#[test]
fn a_systems_history_has_real_passes_over_the_campaign_and_drawn_ones_elsewhere() {
    let mut k = adopted();
    let a = send(
        &mut k,
        json!({"op": "local_stars", "centre": SYS, "radius_pc": 1.0}),
    );
    let now = a["local"]["t_myr"].as_f64().unwrap();
    let r = send(
        &mut k,
        json!({"op": "site_history", "system": SYS, "from_myr": now - 50.0, "to_myr": now + 50.0}),
    );
    assert_eq!(r["type"], "site_history", "{r}");
    let h = &r["history"];
    let (ra, rb) = (
        h["real_passes"]["from_myr"].as_f64().unwrap(),
        h["real_passes"]["to_myr"].as_f64().unwrap(),
    );
    // Nothing lived yet: the frame holding now.
    assert!(
        ra <= now && now < rb && (rb - ra - 0.1).abs() < 1e-9,
        "{ra} {rb} {now}"
    );
    let mut drawn = 0;
    for hit in h["hits"].as_array().unwrap() {
        if hit["kind"] != "encounter" {
            continue;
        }
        let t = hit["occurred_myr"].as_f64().unwrap();
        let real = hit["id"].as_str().unwrap().contains("/pass/");
        assert_eq!(real, (ra..rb).contains(&t), "{hit}");
        drawn += usize::from(!real);
    }
    // About 0.06 a Myr within 0.1 pc near the Sun: a few in 100 Myr, and every one has its edge.
    assert!(drawn < 60, "{drawn}");
    let passes = h["passes"].as_array().unwrap();
    assert_eq!(
        passes.len(),
        drawn + h["real_passes"]["found"].as_u64().unwrap() as usize
    );
    for p in passes {
        assert!(p["strips_beyond_au"].as_f64().unwrap() > 0.0, "{p}");
        // A pass at field speeds, thousands of au out, takes none of the worlds.
        if p["strips_beyond_au"].as_f64().unwrap() > 200.0 {
            assert_eq!(p["worlds_beyond"], json!([]), "{p}");
        }
    }
}
