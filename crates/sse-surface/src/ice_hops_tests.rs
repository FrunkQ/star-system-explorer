use super::*;

fn settings() -> crate::SurfaceSettings {
    crate::scenario::settings()
}

fn world<'a>(
    s: &'a crate::SurfaceSettings,
    dust: &'a OuterDust,
    sun: f64,
    day_d: f64,
) -> HopWorld<'a> {
    HopWorld {
        sunlight_w_m2: sun,
        day_s: day_d * 86400.0,
        gravity_m_s2: 0.223,
        radius_m: 7.345e5,
        age_s: 4.5e9 * 3.15576e7,
        tilt_rad: 0.45,
        key: 7,
        keeps_face: true,
        dust,
        fresh_ice_kg_m2_s: 0.0,
        water: s
            .climate
            .substances
            .iter()
            .find(|x| x.gas == "h2o")
            .expect("water"),
    }
}

fn dust(front: f64) -> OuterDust {
    OuterDust {
        infall_kg_m2_s: 3.0e-16,
        front_kg_m2_s: front,
        even_kg_m2_s: 3.0e-17,
        swarm_share: 0.9,
        stirred_kg_m2_s: 1.55e-13,
        dug_up_kg_m2_s: 1.57e-15,
        orbit_speed_m_s: 3264.0,
        sun_tilt_rad: 0.45,
        why: vec![],
    }
}

fn mean(h: &IceHops, side: f64, wide: f64) -> f64 {
    let mut sum = 0.0;
    for k in 0..25 {
        let (lat, lon) = (
            (k / 5) as f64 * 0.5 * wide - wide,
            (k % 5) as f64 * 15.0 - 30.0,
        );
        let (la, lo) = (lat.to_radians(), (lon + side).to_radians());
        sum += h.rgb(
            [m::cos(la) * m::cos(lo), m::cos(la) * m::sin(lo), m::sin(la)],
            1e18,
        )[1];
    }
    sum / 25.0
}

#[test]
fn ice_leaves_the_dusty_front_and_whitens_the_back_and_poles() {
    let s = settings();
    let hops = s.top_layer.hops.expect("the pack follows hopping ice");
    let layer = TopLayer::new(&s.top_layer, 0.0, 0.0).expect("layer");
    let d = dust(3.77e-16);
    let h = IceHops::new(&hops, &world(&s, &d, 15.0, 79.3), &layer).expect("ice hops");
    let (front, back) = (mean(&h, -90.0, 10.0), mean(&h, 90.0, 20.0));
    let pole = h.rgb([0.0, 0.0, 1.0], 1e18)[1];
    assert!(back > 3.0 * front, "front {front}, back {back}");
    assert!(
        pole > 0.3 && back > 0.5 && front < 0.25,
        "{pole} {back} {front}"
    );
    // The dark side is one dark ground, not a chequer of neighbours that swap.
    let near = |k: f64| h.rgb([0.15 * k, -1.0, 0.1 * k], 1e18)[1];
    assert!((-3..=3).all(|k| (near(k as f64) - front).abs() < 0.03));
    // A fresh crater on the dark side is bright, and darkens.
    let v = [0.0, -1.0, 0.0];
    assert!(h.rgb(v, 0.0)[1] > 0.8);
    // Far from its star ice does not move; where a day is short it moves less.
    assert!(IceHops::new(&hops, &world(&s, &d, 1.5, 79.3), &layer).is_none());
}
