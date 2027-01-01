//! W3 tests: giants' bands, storm families and polar regimes.

use super::*;
use crate::scenario::base_weather_pack;
use sse_core::draw::{Draws, Seed, Stream};
use sse_core::Address;

fn check_golden(name: &str, got: &serde_json::Value) {
    let path = format!("{}/../../tests/golden/{name}", env!("CARGO_MANIFEST_DIR"));
    let text = serde_json::to_string_pretty(got).unwrap() + "\n";
    if std::env::var("SSE_BLESS").is_ok() {
        std::fs::write(&path, &text).unwrap();
        return;
    }
    let want = std::fs::read_to_string(&path)
        .unwrap_or_else(|_| panic!("missing {path}; run with SSE_BLESS=1"));
    assert_eq!(
        text.replace("\r\n", "\n"),
        want.replace("\r\n", "\n"),
        "golden {name} changed"
    );
}

/// ~200 made-up giants from keyed draws on radius, mass, spin, temperature,
/// internal heat and molar mass.
fn random_giants(n: u64) -> Vec<Conditions> {
    let base = fixture("Saturn");
    let d = Draws::new(
        Seed::from_text("w3-random-giants"),
        Address::universe("w3").unwrap(),
        Stream::new("test.giants.v1").unwrap(),
    );
    let logu = |i: u64, lo: f64, hi: f64| lo * m::exp(d.unit(i) * m::ln(hi / lo));
    (0..n)
        .map(|i| {
            let k = 8 * i;
            let r = 6.371e6 * d.uniform(k, 3.0, 15.0);
            let mass = M_EARTH_KG * logu(k + 1, 8.0, 1500.0);
            let mut c = base.clone();
            c.address = Address::universe("w3").unwrap().child("body", i).unwrap();
            c.label = format!("giant {i}");
            c.radius_m = r;
            c.gravity_m_s2 = G * mass / (r * r);
            c.rotation_hours = logu(k + 2, 5.0, 40.0);
            c.t_surface_k = logu(k + 3, 50.0, 1200.0);
            c.internal_flux_w_m2 = logu(k + 4, 0.01, 20.0);
            c.mean_molar_kg = d.uniform(k + 5, 0.0022, 0.0027);
            c.year_days = logu(k + 6, 300.0, 60000.0);
            c
        })
        .collect()
}

#[test]
fn settings_load_and_every_reference_is_linked() {
    let gs = GiantSettings::from_packs(&[base_weather_pack()]).unwrap();
    assert!(gs.references.len() >= 10);
    assert!(gs
        .references
        .iter()
        .all(|r| r.doi.is_some() || r.url.is_some()));
    // The W1 weather settings still load from the same pack.
    crate::scenario::settings();
}

#[test]
fn fixtures_land_in_their_polar_regimes() {
    let gs = base_settings();
    let mut wrong = vec![];
    for f in fixtures() {
        let l = layout(&gs, &f.conditions);
        let north = &l.poles[0];
        if north.regime != f.expect {
            wrong.push(format!(
                "{}: {} not {} ({:?})",
                f.conditions.label, north.regime, f.expect, north.why
            ));
        }
    }
    assert!(wrong.is_empty(), "{wrong:#?}");
}

#[test]
fn jupiter_ring_saturn_vortex_with_hexagon_ice_giants_no_polygon() {
    let gs = base_settings();
    let j = layout(&gs, &fixture("Jupiter"));
    // 6 to 7 eastward jets a hemisphere observed (visual polish citation
    // check, section 6): the Rhines width with the eddy speed gives 13.
    assert_eq!(j.jets, 13);
    assert!(j.a_over_ld >= 40.0, "{}", j.a_over_ld);
    for p in &j.poles {
        assert_eq!(p.regime, "cyclone-ring");
        assert!(gs.polar.ring_counts.contains(&p.ring_count));
        assert_eq!(p.polygon_sides, 0);
    }
    let s = layout(&gs, &fixture("Saturn"));
    assert!(s.a_over_ld <= 30.0, "{}", s.a_over_ld);
    assert!(
        (76.0..81.0).contains(&s.polar_jet_lat_deg),
        "Saturn's jet at {} (hexagon about 78°N)",
        s.polar_jet_lat_deg
    );
    assert_eq!(s.poles[0].regime, "single-vortex");
    assert_eq!(s.poles[0].polygon_sides, 6, "{}", s.polygon_why);
    // Uranus: weak internal heat and high Bu, a diffuse cap; Neptune: one
    // vortex, but its jet sits below 70°, so no polygon.
    let u = layout(&gs, &fixture("Uranus"));
    assert!(u.poles.iter().all(|p| p.regime == "diffuse-cap"));
    let n = layout(&gs, &fixture("Neptune"));
    assert!(n.poles.iter().all(|p| p.regime == "single-vortex"));
    for l in [&u, &n] {
        assert!(l.ice && l.jets == 3);
        assert!(l.polar_jet_lat_deg < gs.polygon.min_lat_deg);
        assert!(l.poles.iter().all(|p| p.polygon_sides == 0));
    }
    // Ice giants: retrograde equator, prograde high latitudes.
    let w = |l: &GiantLayout, c: &Conditions, lat: f64| zonal_wind(&gs, l, c.radius_m, lat);
    let nc = fixture("Neptune");
    assert!(w(&n, &nc, 0.0) < -300.0 && w(&n, &nc, 65.0) > 150.0);
    // Gas giants: prograde equator.
    let jc = fixture("Jupiter");
    assert!(w(&j, &jc, 0.0) > 0.0);
}

#[test]
fn jet_profile_reads_the_eddy_speed_and_matches_the_bands() {
    let gs = base_settings();
    for f in fixtures() {
        let c = &f.conditions;
        let l = layout(&gs, c);
        let p = jet_profile(&gs, c, &l);
        let n = 2 * l.jets as usize;
        for v in [
            &p.lat_deg,
            &p.jet_speed_m_s,
            &p.jet_shear_m_s,
            &p.eddy_speed_m_s,
            &p.rhines_scale_m,
            &p.deformation_radius_m,
        ] {
            assert_eq!(v.len(), n, "{}", c.label);
        }
        // One jet's Rhines width, a few bands' worth of latitude near 30°:
        // the bands are as wide as the Rhines width says (within 2, the
        // factor the literature leaves open).
        let k = p.lat_deg.iter().position(|x| *x > 25.0).unwrap_or(n - 1);
        let band_m = (l.band_edges_deg[k + 1] - l.band_edges_deg[k]).to_radians() * c.radius_m;
        let r = p.rhines_scale_m[k] / band_m;
        assert!((0.5..2.0).contains(&r), "{}: Rhines over band {r}", c.label);
        assert!(p.eddy_speed_m_s.iter().all(|u| *u == l.eddy_m_s));
    }
    // Jupiter's Rhines width near 30° with U 17 m/s: about 9,000 km
    // (check file: 9,520 km at U 40 m/s for pi sqrt(U/beta), the same
    // number as pi sqrt(2U/beta) at 20 m/s).
    let jc = fixture("Jupiter");
    let j = layout(&gs, &jc);
    let w = sse_climate::circulation::rhines_width_m(jc.radius_m, jc.spin_rate(), j.eddy_m_s, 30.0);
    assert!((7.0e6..1.0e7).contains(&w), "{w}");
}

#[test]
fn band_edges_match_the_s6_cloud_deck() {
    // sse-surface regimes::cloud_deck, same inputs (its formula, restated).
    let gs = base_settings();
    for f in fixtures() {
        let c = &f.conditions;
        let l = layout(&gs, c);
        let omega = std::f64::consts::TAU / (c.rotation_hours * 3600.0);
        let u = if l.ice { 100.0 } else { 17.0 };
        let jets = m::round(0.5 * m::sqrt(c.radius_m * omega / u)).clamp(1.0, 60.0) as u32;
        // And out to where the winds' depth puts the edge of a hydrogen giant's equatorial stream.
        let edge = (!l.ice)
            .then(|| sse_climate::circulation::equatorial_edge_deg(c.radius_m, c.gravity_m_s2))
            .flatten();
        let b = sse_climate::circulation::GiantBands::new(jets, edge);
        assert_eq!(l.jets, b.jets, "{}", c.label);
        assert_eq!(l.band_edges_deg, b.edges(), "{}", c.label);
    }
    // The surface pack's wind scales and ice threshold are the same numbers.
    let surf = sse_surface::scenario::settings();
    let cl = &surf.regime_features.clouds;
    assert_eq!(cl.wind_gas_m_s, gs.bands.wind_gas_m_s);
    assert_eq!(cl.wind_ice_m_s, gs.bands.wind_ice_m_s);
    assert_eq!(cl.eddy_gas_m_s, gs.bands.eddy_gas_m_s);
    assert_eq!(cl.eddy_ice_m_s, gs.bands.eddy_ice_m_s);
    assert_eq!(cl.ice_giant_mass_earth, gs.bands.ice_giant_mass_earth);
}

#[test]
fn zones_and_belts_alternate_symmetrically() {
    let gs = base_settings();
    let c = fixture("Jupiter");
    let l = layout(&gs, &c);
    for k in 0..l.jets {
        let lat = l.bands().lat(k as f64 + 0.5);
        let wn = zone_weight(&gs, &l, lat);
        let ws = zone_weight(&gs, &l, -lat);
        assert_eq!(wn, ws);
        // A band stands off the air between by its own strength: whole near the equator, less towards the poles.
        let want = l.band_strength[k as usize] * if k % 2 == 0 { 0.5 } else { -0.5 };
        assert!((wn - 0.5 - want).abs() < 0.01, "band {k}: {wn}");
    }
    // The equator's belts are whole; the last band before the pole is under half as strong (absolute).
    assert!(l.band_strength[1] > 0.95, "{:?}", l.band_strength);
    assert!(
        *l.band_strength.last().unwrap() < 0.45,
        "{:?}",
        l.band_strength
    );
    // Prograde jet on the poleward edge of the first zone, retrograde next.
    let edge = |k: f64| l.bands().lat(k);
    assert!(
        zonal_wind(&gs, &l, c.radius_m, edge(1.0))
            > 0.9 * l.wind_scale_m_s * m::cos(edge(1.0) / DEG)
    );
    assert!(zonal_wind(&gs, &l, c.radius_m, -edge(2.0)) < 0.0);
}

#[test]
fn storms_keep_their_ids_and_drift_with_the_wind() {
    let gs = base_settings();
    for label in ["Jupiter", "Neptune"] {
        let c = fixture(label);
        let l = layout(&gs, &c);
        let (d1, d2) = (4000.0, 4100.0);
        let a = giant_systems(&gs, &c, Date { day: d1 });
        let b = giant_systems(&gs, &c, Date { day: d2 });
        let mut shared = 0;
        for s in &a {
            let Some(t) = b.iter().find(|x| x.id == s.id) else {
                assert!(s.ends < d2, "{} vanished while alive", s.id);
                continue;
            };
            shared += 1;
            assert_eq!(
                (s.born, s.ends, s.lat_deg, &s.track),
                (t.born, t.ends, t.lat_deg, &t.track)
            );
            if s.born > ALWAYS {
                let u = zonal_wind(&gs, &l, c.radius_m, s.lat_deg);
                let want = drift_lon(u, c.radius_m, s.lat_deg, s.lon_deg, d1, d2);
                let diff = (want - t.lon_deg + 540.0).rem_euclid(360.0) - 180.0;
                assert!(diff.abs() < 1e-6, "{}: {} vs {}", s.id, want, t.lon_deg);
                assert!(s.born <= d1 && d2 < s.ends);
            }
        }
        assert!(shared > 0, "{label}: no storm alive on both dates");
        // Every storm returned is alive on the date.
        assert!(a.iter().all(|s| s.born <= d1 && d1 < s.ends));
    }
}

#[test]
fn storm_families_follow_their_conditions() {
    let gs = base_settings();
    let count = |label: &str, kind: &str| {
        let c = fixture(label);
        (0..60)
            .map(|k| {
                giant_systems(
                    &gs,
                    &c,
                    Date {
                        day: 500.0 * k as f64,
                    },
                )
                .iter()
                .filter(|s| s.kind == kind)
                .count()
            })
            .sum::<usize>()
    };
    // Ovals and strings on gas giants, dark spots on ice giants.
    assert!(count("Jupiter", "oval") > 0);
    assert_eq!(count("Jupiter", "dark-spot"), 0);
    assert!(count("Neptune", "dark-spot") > 0);
    assert_eq!(count("Neptune", "oval"), 0);
}

/// Outbreaks come as often as the heat from inside can recharge the air above the deepest cloud. Seen: every 3.8 to
/// 5.1 years on Jupiter's fastest jet (Sánchez-Lavega et al. 2026), six on Saturn since 1876 (Li and Ingersoll 2015).
#[test]
fn outbreaks_wait_for_the_heat_from_inside() {
    let gs = base_settings();
    let years_between = |c: &Conditions| {
        let (mut seen, years) = (std::collections::BTreeSet::new(), 600.0);
        let mut day = 0.0;
        while day < years * YEAR_D {
            for s in giant_systems(&gs, c, Date { day }) {
                if s.kind == "outbreak" {
                    assert!(s.size_km > 1000.0 && s.size_km < 20_000.0, "{s:?}");
                    assert!((s.ends - s.born - gs.outbreaks.duration_days).abs() < 1e-6);
                    seen.insert(s.id.clone());
                }
            }
            day += 0.5 * gs.outbreaks.duration_days;
        }
        years / seen.len() as f64
    };
    let (jup, sat) = (fixture("Jupiter"), fixture("Saturn"));
    // Jupiter's is one place of three.
    let one_jet = 3.0 * years_between(&jup);
    assert!((3.5..6.5).contains(&one_jet), "Jupiter {one_jet} years");
    let planet = years_between(&sat);
    assert!((15.0..70.0).contains(&planet), "Saturn {planet} years");
    // Half the heat, twice the wait; no heat, none at all.
    let l = layout(&gs, &jup);
    let wait = recharge_s(&jup, &l).unwrap();
    let mut cool = jup.clone();
    cool.internal_flux_w_m2 *= 0.5;
    assert!((recharge_s(&cool, &l).unwrap() / wait - 2.0).abs() < 1e-9);
    cool.internal_flux_w_m2 = 0.0;
    assert!(years_between(&cool).is_infinite());
}

#[test]
fn every_system_explains_itself() {
    let gs = base_settings();
    for f in fixtures() {
        for day in [0.0, 2500.0, 7777.0] {
            for s in giant_systems(&gs, &f.conditions, Date { day }) {
                assert!(s.why.contains("Rule"), "{}: {}", s.id, s.why);
                assert!(
                    s.evidence == "rule" || s.evidence == "drawn",
                    "{}: {}",
                    s.id,
                    s.evidence
                );
            }
        }
    }
}

#[test]
fn most_random_giants_show_no_polygon_and_sides_follow_the_relation() {
    let gs = base_settings();
    let pg = &gs.polygon;
    let giants = random_giants(200);
    let (mut with, mut poles) = (0, 0);
    let mut sides_seen = std::collections::BTreeSet::new();
    let mut regs = std::collections::BTreeMap::new();
    for c in &giants {
        let l = layout(&gs, c);
        // The relation, restated from the conditions.
        let omega = c.spin_rate();
        let a = c.radius_m;
        let u = if l.ice {
            gs.bands.wind_ice_m_s
        } else {
            gs.bands.wind_gas_m_s
        };
        let lat = 90.0 - m::cbrt(u * a * a / (2.0 * omega)) / a * 180.0 / m::PI;
        let lat = lat.max(0.0);
        let ld = gs.stratification.brunt_s * c.scale_height_m()
            / (2.0 * omega * m::sin(lat.max(1.0) * m::PI / 180.0));
        let waves = 2.0 * m::PI * a * m::cos(lat * m::PI / 180.0) / (pg.wavelength_ld * ld);
        assert!((waves - l.polygon_waves).abs() < 1e-9 * waves.max(1.0));
        let want = (m::round(waves) as i64).clamp(pg.min_sides as i64, pg.max_sides as i64) as u32;
        for p in &l.poles {
            poles += 1;
            *regs.entry(p.regime.clone()).or_insert(0) += 1;
            let eligible = pg.regimes.contains(&p.regime)
                && lat >= pg.min_lat_deg
                && l.polar_jet_m_s >= pg.min_jet_m_s
                && waves >= pg.min_sides as f64 - 0.5
                && waves < pg.max_sides as f64 + 0.5;
            if eligible {
                with += 1;
                assert_eq!(p.polygon_sides, want, "{}", c.label);
                sides_seen.insert(want);
            } else {
                assert_eq!(p.polygon_sides, 0, "{}", c.label);
            }
        }
    }
    let frac = with as f64 / poles as f64;
    assert_eq!(regs.len(), 3, "every polar regime occurs: {regs:?}");
    assert!(frac < 0.25, "{with} of {poles} poles carry a polygon");
    assert!(with > 0, "the rule never fires on random giants");
    assert!(sides_seen.len() >= 2, "sides seen {sides_seen:?}");
}

#[test]
fn chromophore_is_thicker_over_belts_and_decks_carry_their_size() {
    let gs = base_settings();
    let c = fixture("Jupiter");
    let p = prepare(&gs, &c, Date { day: 0.0 });
    let l = &p.layout;
    // Braude et al. 2020 table 5 (L4): 0.060 over the North Equatorial Belt at 890 nm, radius 0.05 µm, before the
    // world's own draw inside the row's spread (TC1). Both amounts were refit to Hubble OPAL belt/zone colour on
    // 13 and 14 Dec 2026: belt 0.078, zone_share 0.246, so the zone ~0.019 (Braude's own zone was 0.027).
    let row = gs
        .clouds
        .colourants
        .iter()
        .find(|r| r.id == "chromophore")
        .unwrap();
    let drawn = crate::colourants::drawn_factor(&c, row);
    let at = |x: f64| l.bands().lat(x);
    let read = |lat: f64| {
        // Round the whole row: at one place an eddy has its own way with the cloud.
        let cells: Vec<_> = (0..90)
            .map(|k| giant_cell(&gs, &c, &p, lat, 4.0 * k as f64 - 180.0))
            .collect();
        let hazes: Vec<_> = cells
            .iter()
            .map(|cell| {
                let of = |a: &&crate::contract::Aerosol| a.kind == "chromophore";
                cell.aerosols.iter().find(of).expect("chromophore")
            })
            .collect();
        let mut a = hazes[0].clone();
        a.optical_depth = hazes.iter().map(|a| a.optical_depth).sum::<f64>() / 90.0;
        (a, cells[0].layers.last().unwrap().particle_radius_um)
    };
    let (z, rz) = read(at(0.5)); // zone centre (band 0 from the equator)
    let (b, _) = read(at(1.5)); // belt centre (band 1)
    assert!(b.optical_depth > z.optical_depth);
    for (a, band) in [(&z, 0.015..=0.025), (&b, 0.070..=0.085)] {
        assert!(
            band.contains(&(a.optical_depth / drawn)),
            "{} drawn {drawn}",
            a.optical_depth
        );
        assert!((a.particle_radius_um - 0.05).abs() < 1e-9);
    }
    assert_eq!(l.layers.last().map(String::as_str), Some("ammonia ice"));
    assert_eq!(rz, 1.0, "ammonia ice deck radius");
    // Ice giants hold no ammonia vapour at the level it is made (TC1: the state, not the deck's name), so none.
    let n = fixture("Neptune");
    let pn = prepare(&gs, &n, Date { day: 0.0 });
    let cell = giant_cell(&gs, &n, &pn, 30.0, 0.0);
    assert!(cell.aerosols.iter().all(|a| a.kind != "chromophore"));
}

#[test]
fn cells_show_belts_zones_and_storms() {
    let gs = base_settings();
    let c = fixture("Jupiter");
    let p = (0..40)
        .map(|k| {
            prepare(
                &gs,
                &c,
                Date {
                    day: 250.0 * k as f64,
                },
            )
        })
        .find(|q| q.systems.iter().any(|s| s.kind == "oval"))
        .expect("an oval");
    let l = &p.layout;
    let zone = l.bands().lat(2.5);
    let belt = l.bands().lat(1.5);
    // Away from any storm: pick the longitude farthest from every system.
    let quiet = |lat: f64| {
        (0..72)
            .map(|k| -180.0 + 5.0 * k as f64)
            .max_by(|x, y| {
                let near = |lon: f64| {
                    p.systems
                        .iter()
                        .map(|s| distance_km(c.radius_m, lat, lon, s.lat_deg, s.lon_deg))
                        .fold(f64::INFINITY, f64::min)
                };
                near(*x).total_cmp(&near(*y))
            })
            .unwrap()
    };
    let z = giant_cell(&gs, &c, &p, zone, quiet(zone));
    let b = giant_cell(&gs, &c, &p, belt, quiet(belt));
    assert!(z.layers.last().unwrap().optical_depth > b.layers.last().unwrap().optical_depth);
    assert!(z.layers.last().unwrap().cloud_cover > b.layers.last().unwrap().cloud_cover);
    assert_eq!(z.layers.last().unwrap().condensate, "ammonia ice");
    // An oval brightens its centre.
    let ov = p
        .systems
        .iter()
        .find(|s| s.kind == "oval")
        .expect("an oval");
    let at = giant_cell(&gs, &c, &p, ov.lat_deg, ov.lon_deg);
    let away = giant_cell(&gs, &c, &p, ov.lat_deg, quiet(ov.lat_deg));
    assert!(at.layers.last().unwrap().optical_depth > away.layers.last().unwrap().optical_depth);
    // A dark spot darkens its centre.
    let n = fixture("Neptune");
    let pn = (0..40)
        .map(|k| {
            prepare(
                &gs,
                &n,
                Date {
                    day: 300.0 * k as f64,
                },
            )
        })
        .find(|q| q.systems.iter().any(|s| s.kind == "dark-spot"))
        .expect("a dark spot");
    let ds = pn.systems.iter().find(|s| s.kind == "dark-spot").unwrap();
    let at = giant_cell(&gs, &n, &pn, ds.lat_deg, ds.lon_deg);
    let away = giant_cell(&gs, &n, &pn, ds.lat_deg, wrap(ds.lon_deg + 180.0));
    assert!(
        at.layers.last().unwrap().optical_depth < 0.5 * away.layers.last().unwrap().optical_depth
    );
    // At the methane level what shows is the haze held there (L4); the dark spot thins it.
    assert_eq!(at.layers.last().unwrap().condensate, "ice giant haze");
    // Saturn: the jet follows the hexagon, so the wind at a vertex and at a
    // side's midpoint on the jet circle differ.
    let s = fixture("Saturn");
    let ps = prepare(&gs, &s, Date { day: 0.0 });
    let q = &ps.layout.poles[0];
    let lat = ps.layout.polar_jet_lat_deg;
    let vertex = giant_cell(&gs, &s, &ps, lat, q.orient_lon_deg);
    let side = giant_cell(&gs, &s, &ps, lat, wrap(q.orient_lon_deg + 30.0));
    assert!(vertex.layers.last().unwrap().wind_m_s[0] > side.layers.last().unwrap().wind_m_s[0]);
}

#[test]
fn tiles_are_deterministic() {
    let gs = base_settings();
    let key = TileKey::new(2, 2, 1, 3).unwrap();
    for f in fixtures() {
        let a = giant_tile(&gs, &f.conditions, Date { day: 1234.5 }, key, 6);
        let b = giant_tile(&gs, &f.conditions, Date { day: 1234.5 }, key, 6);
        assert_eq!(a, b);
        assert_eq!(a.cells.len(), 36);
        assert!(a.cells.iter().all(|x| !x.layers.is_empty()
            && x.layers
                .iter()
                .all(|y| (0.0..=1.0).contains(&y.cloud_cover))));
    }
}

#[test]
fn golden_weather_giants() {
    check_golden("weather-giants.json", &crate::scenario::giants_golden());
}

#[test]
fn deck_bases_sit_where_their_vapour_saturates() {
    let gs = base_settings();
    for f in fixtures() {
        let c = &f.conditions;
        let l = layout(&gs, c);
        assert!(!l.decks.is_empty(), "{}", c.label);
        assert!(
            l.decks.iter().all(|d| d.from_mix || d.observed),
            "{}: {:?}",
            c.label,
            l.layers
        );
        assert!(
            l.decks.windows(2).all(|w| w[0].base_bar > w[1].base_bar),
            "{}: {:?}",
            c.label,
            l.decks.iter().map(|d| d.base_bar).collect::<Vec<_>>()
        );
    }
    // Ice giants' methane cloud near 1.2 to 1.5 bar, Saturn's ammonia near 1.5 (deeper than Jupiter's: colder
    // at 1 bar, less ammonia).
    for (w, top, lo, hi) in [
        ("Saturn", "ammonia ice", 1.2, 2.0),
        ("Uranus", "methane ice", 1.0, 1.8),
        ("Neptune", "methane ice", 1.1, 1.8),
    ] {
        let l = layout(&gs, &fixture(w));
        let d = l.decks.last().unwrap();
        assert_eq!(d.condensate, top, "{w}");
        assert!((lo..hi).contains(&d.base_bar), "{w}: {}", d.base_bar);
    }
    // Jupiter: liquid water deepest (Juno's water, near 5 to 7 bar), ammonium hydrosulphide from its ammonia and
    // hydrogen sulphide near 2 bar, the ammonia ice on top near 0.7 bar (Braude et al. 2020: no deeper than 0.7 ±
    // 0.1 bar outside the Great Red Spot); between them the observed main cloud near 1.4 bar (P3).
    let c = fixture("Jupiter");
    let l = layout(&gs, &c);
    assert_eq!(
        l.layers,
        [
            "water",
            "ammonium hydrosulfide",
            "main cloud",
            "ammonia ice"
        ]
    );
    let p: Vec<f64> = l.decks.iter().map(|d| d.base_bar).collect();
    assert!((4.0..9.0).contains(&p[0]), "{p:?}");
    assert!((1.5..3.5).contains(&p[1]), "{p:?}");
    assert!((1.1..1.7).contains(&p[2]), "{p:?}");
    assert!((0.5..0.9).contains(&p[3]), "{p:?}");
    // Heights rise with the decks and the cell carries them.
    let gp = prepare(&gs, &c, Date { day: 0.0 });
    let mut cell = giant_cell(&gs, &c, &gp, 10.0, 0.0);
    set_heights(&l, &deck_heights(&gs, &c, &l), &mut cell);
    assert!(cell.layers.last().unwrap().base_m > cell.layers[1].base_m);
    assert!(cell.layers.last().unwrap().top_m > cell.layers.last().unwrap().base_m);
}

/// A Jovian air at 1 bar temperature T, sending out the heat a giant that warm sends (T at 1 bar about 1.33 T_eff,
/// as Jupiter's 165 K against 124 K), and no sunlight: SSE3's lab rows' world.
fn jovian(t: f64, ch4: f64, nh3: f64, h2s: f64) -> Conditions {
    let mut c = fixture("Jupiter");
    c.t_surface_k = t;
    c.flux_w_m2 = 0.0;
    c.internal_flux_w_m2 = sse_core::sheet::SIGMA_SB * m::pow(t / 1.33, 4.0);
    c.gases = [
        ("h2", 0.86),
        ("he", 0.136),
        ("ch4", ch4),
        ("nh3", nh3),
        ("h2s", h2s),
    ]
    .into_iter()
    .map(|(g, x)| (g.to_string(), x))
    .collect();
    c
}

#[test]
fn one_jovian_air_cooled_makes_its_decks_in_order() {
    // SSE3's lab row (handover/design/SSE4-v3-gaps.md item 36a): CH4 0.3%, NH3 0.026%, H2S 0.008% at 220, 190,
    // 165, 134, 110 and 80 K. Ammonium hydrosulphide appears first and deepest, then ammonia ice, then methane.
    let gs = base_settings();
    let rows: Vec<(f64, Vec<String>)> = [220.0, 190.0, 165.0, 134.0, 110.0, 80.0]
        .into_iter()
        .map(|t| (t, layout(&gs, &jovian(t, 0.003, 0.00026, 0.00008)).layers))
        .collect();
    let first = |name: &str| rows.iter().position(|(_, l)| l.iter().any(|x| x == name));
    let (Some(a), Some(b), Some(c)) = (
        first("ammonium hydrosulfide"),
        first("ammonia ice"),
        first("methane ice"),
    ) else {
        panic!("{rows:?}");
    };
    assert!(a <= b && b < c, "{rows:?}");
    for (t, l) in &rows {
        // Once formed, each stays, in the same order from the bottom.
        let at = |n: &str| l.iter().position(|x| x == n);
        if let (Some(x), Some(y)) = (at("ammonium hydrosulfide"), at("ammonia ice")) {
            assert!(x < y, "{t} K: {l:?}");
        }
        if let (Some(x), Some(y)) = (at("ammonia ice"), at("methane ice")) {
            assert!(x < y, "{t} K: {l:?}");
        }
        // Less hydrogen sulphide than ammonia: the solid uses it all up, so no hydrogen sulphide ice.
        assert!(at("hydrogen sulfide ice").is_none(), "{t} K: {l:?}");
    }
}

#[test]
fn saturn_has_no_methane_deck_and_uranus_does() {
    // SSE3's "where methane switches on" row: the skin temperature above Saturn's clouds is too warm for methane
    // snow; Uranus's air is cold enough at 1 bar already.
    let gs = base_settings();
    assert!(
        !layout(&gs, &fixture("Saturn"))
            .layers
            .iter()
            .any(|x| x == "methane ice"),
        "{:?}",
        layout(&gs, &fixture("Saturn")).layers
    );
    assert_eq!(
        layout(&gs, &fixture("Uranus")).layers.last().unwrap(),
        "methane ice"
    );
    // Absolute: Saturn's profile stops cooling near 80 K (its skin), not the 69 K a dry adiabat to 0.1 bar gives.
    let prof = Profile::of(&gs, &fixture("Saturn"));
    let skin = prof.skin_k.unwrap();
    assert!((76.0..84.0).contains(&skin), "{skin}");
}

#[test]
fn more_methane_sinks_the_ice_giant_deck_under_more_methane() {
    // SSE3's "ice giants by methane" row, 0.5% to 8% at 76 K: Uranus pale to Neptune deep blue. The colour is P2's;
    // what the decks owe it is a methane deck whose base sinks, with more methane gas above its top, as methane
    // rises.
    let gs = base_settings();
    let mut last = (0.0, 0.0);
    for x in [0.005, 0.01, 0.02, 0.04, 0.08] {
        let mut c = fixture("Uranus");
        c.gases.insert("ch4".into(), x);
        let l = layout(&gs, &c);
        let d = l.decks.last().unwrap();
        // Liquid droplets once the base sinks below methane's triple point (90.7 K).
        assert!(d.condensate.starts_with("methane"), "{}", d.condensate);
        let above = x * d.top_bar;
        assert!(
            d.base_bar > last.0 && above > last.1,
            "{x}: {} {above}",
            d.base_bar
        );
        last = (d.base_bar, above);
    }
}

#[test]
fn sulphur_rich_air_freezes_hydrogen_sulphide_instead_of_ammonia() {
    // More hydrogen sulphide than ammonia (an ice giant's S/N above 1): the solid takes all the ammonia, the rest
    // of the hydrogen sulphide freezes on top (Douçot et al. 2026; Irwin et al. 2018 see H2S above Uranus's cloud).
    let gs = base_settings();
    let l = layout(&gs, &jovian(110.0, 0.0, 0.0001, 0.0004));
    assert!(
        l.layers.iter().any(|x| x == "hydrogen sulfide ice"),
        "{:?}",
        l.layers
    );
    assert!(
        !l.layers.iter().any(|x| x == "ammonia ice"),
        "{:?}",
        l.layers
    );
    let a = l
        .layers
        .iter()
        .position(|x| x == "ammonium hydrosulfide")
        .unwrap();
    let h = l
        .layers
        .iter()
        .position(|x| x == "hydrogen sulfide ice")
        .unwrap();
    assert!(a < h, "{:?}", l.layers);
}

#[test]
fn a_new_gas_on_the_sheet_makes_its_own_cloud_with_no_code() {
    let mut gs = base_settings();
    let mut k = gs
        .condensables
        .iter()
        .find(|k| k.id == "nh3")
        .unwrap()
        .clone();
    k.id = "tst".into();
    k.name = "testium".into();
    k.gases = vec!["tst".into()];
    if let Some(v) = k.vapour.as_mut() {
        v.gas = "tst".into();
        v.name = "testium".into();
    }
    gs.condensables.push(k);
    let mut c = fixture("Saturn");
    c.gases.insert("tst".into(), 0.001);
    let l = layout(&gs, &c);
    assert!(
        l.layers.iter().any(|x| x == "testium ice"),
        "{:?}",
        l.layers
    );
}

#[test]
fn a_hot_giant_with_nothing_that_condenses_takes_the_table() {
    let gs = base_settings();
    let mut c = jovian(1200.0, 0.003, 0.00026, 0.00008);
    c.gases.insert("h2o".into(), 0.0025);
    let l = layout(&gs, &c);
    assert!(l.decks.iter().all(|d| !d.from_mix));
    assert_eq!(l.layers, ["iron", "silicate", "silicate"]);
    assert!(l.why.iter().any(|w| w.contains("temperature table")));
}

#[test]
fn the_cloud_held_answers_the_air() {
    // Twice the ammonia, twice the cloud a fresh updraft holds, at about the same particles. The cloud kept on
    // average is set by the heat the giant can carry up (Ge et al. 2024), not by how much gas it has.
    let gs = base_settings();
    let c = fixture("Jupiter");
    let mut c2 = c.clone();
    c2.gases.insert("nh3".into(), 2.0 * c.gases["nh3"]);
    let top = |c: &Conditions| layout(&gs, c).decks.last().unwrap().clone();
    let (a, b) = (top(&c), top(&c2));
    assert!(
        b.supply_column_kg_m2 > 1.8 * a.supply_column_kg_m2,
        "{} {}",
        a.supply_column_kg_m2,
        b.supply_column_kg_m2
    );
    assert!((b.column_kg_m2 - a.column_kg_m2).abs() < 0.05 * a.column_kg_m2);
    // Absolute: Jupiter's ammonia updraft cloud holds of order a kilogram a square metre in particles of tens of
    // µm (Ackerman and Marley 2001 find r_eff 13 to 35 µm and 50 g/m² for a tenth of this ammonia).
    assert!(
        (0.1..5.0).contains(&a.supply_column_kg_m2),
        "{}",
        a.supply_column_kg_m2
    );
    assert!((5.0..80.0).contains(&a.particle_um), "{}", a.particle_um);
    // The kept cloud is F τ / L: 5.4 W/m² over 10⁴ s against ammonia's ~1.8 MJ/kg, a few tens of grams.
    assert!((0.01..0.1).contains(&a.column_kg_m2), "{}", a.column_kg_m2);
}

#[test]
fn ice_giants_keep_a_thin_methane_veil_set_by_their_own_heat() {
    // Ge et al. 2024: the mean cloud is at most F τ_c→p / L. Uranus (0.04 W/m²) keeps a thinner veil than Neptune
    // (0.43 W/m²); a microphysical model gives methane cloud opacities of about 0.19 and 0.35 at 0.8 µm (Toledo et
    // al. 2025). Absolute bounds, not ratios: the fresh-updraft column alone gives optical depths of 10⁴ to 10⁵.
    let gs = base_settings();
    let deck = |w: &str| layout(&gs, &fixture(w)).decks.last().unwrap().clone();
    let (u, n) = (deck("Uranus"), deck("Neptune"));
    assert!(u.condensate.starts_with("methane") && n.condensate.starts_with("methane"));
    assert!(
        (0.03..1.0).contains(&u.optical_depth),
        "Uranus {}",
        u.optical_depth
    );
    assert!(
        (0.1..3.0).contains(&n.optical_depth),
        "Neptune {}",
        n.optical_depth
    );
    assert!(u.optical_depth < n.optical_depth);
    assert!(u.supply_optical_depth > 1.0e3, "{}", u.supply_optical_depth);
    // More methane sinks the deck but does not thicken the veil: the gas above it is what changes.
    let tau = |x: f64| {
        let mut c = fixture("Uranus");
        c.gases.insert("ch4".into(), x);
        layout(&gs, &c).decks.last().unwrap().optical_depth
    };
    let (lo, hi) = (tau(0.005), tau(0.08));
    assert!(hi < 1.5 * lo && hi < 1.0, "{lo} {hi}");
    // A giant with no heat of its own keeps no cloud on average.
    let mut cold = fixture("Neptune");
    cold.internal_flux_w_m2 = 0.0;
    assert!(layout(&gs, &cold).decks.last().unwrap().optical_depth == 0.0);
}

#[test]
fn sheared_ovals_follow_the_steady_patch_relation() {
    let gs = base_settings();
    let c = fixture("Jupiter");
    let l = layout(&gs, &c);
    let a = c.radius_m;
    let mut seen = 0;
    for k in 0..40 {
        let p = prepare(
            &gs,
            &c,
            Date {
                day: 250.0 * k as f64,
            },
        );
        for s in p.systems.iter().filter(|s| s.kind == "oval") {
            seen += 1;
            // The relation, back from the aspect: ζ / ω = λ (λ - 1) / (λ + 1).
            let lam = s.aspect;
            let h = if s.lat_deg >= 0.0 { 1.0 } else { -1.0 };
            let omega = -h * 2.0 * m::exp(0.5) * s.strength / (0.5 * s.size_km * 1000.0);
            let q = zonal_vorticity(&gs, &l, a, s.lat_deg) / omega;
            let back = lam * (lam - 1.0) / (lam + 1.0);
            assert!(
                (back - q).abs() < 1e-9 || (lam - (m::sqrt(2.0) - 1.0)).abs() < 1e-12,
                "{}: λ {lam} gives {back}, ζ/ω {q}",
                s.id
            );
            assert!(lam > 0.0);
        }
    }
    assert!(seen > 0, "no oval in forty dates");
    // Absolute: an anticyclone in anticyclonic shear of a third its own vorticity: λ² - (4/3)λ - 1/3 = 0.
    let want = (4.0 / 3.0 + m::sqrt(16.0 / 9.0 + 4.0 / 3.0)) / 2.0;
    let q = 1.0 / 3.0;
    assert!((want * (want - 1.0) / (want + 1.0) - q).abs() < 1e-12);
    assert!((want - 1.548_583_770_354_863_5).abs() < 1e-9);
}

#[test]
fn an_oval_is_longer_along_the_wind() {
    let gs = base_settings();
    let c = fixture("Jupiter");
    let mut p = prepare(&gs, &c, Date { day: 0.0 });
    // One oval alone, 2.0 times longer east-west, at 20°N.
    p.systems = vec![WeatherSystem {
        id: "test".into(),
        kind: "oval".into(),
        lat_deg: 20.0,
        lon_deg: 0.0,
        track: vec![],
        size_km: 10000.0,
        strength: 100.0,
        born: 0.0,
        formed: None,
        ends: 1e9,
        aspect: 2.0,
        count: 0,
        why: String::new(),
        evidence: "rule".into(),
    }];
    let a = c.radius_m;
    let deg = |km: f64| km * 1000.0 / a * 180.0 / m::PI;
    // 5000 km east and 2500 km north are both on the same contour (r = 5000 / (5000 √2) √2... equal elliptical radius).
    let east = giant_cell(
        &gs,
        &c,
        &p,
        20.0,
        deg(5000.0 * m::sqrt(2.0)) / m::cos(20.0 * m::PI / 180.0),
    );
    let north = giant_cell(&gs, &c, &p, 20.0 + deg(5000.0 / m::sqrt(2.0)), 0.0);
    // The storm's own share: the deck with it over the deck without it, at the same place.
    let mut bare = p.clone();
    bare.systems.clear();
    let gain = |x: &Cell| {
        x.layers.last().unwrap().optical_depth
            - giant_cell(&gs, &c, &bare, x.lat_deg, x.lon_deg)
                .layers
                .last()
                .unwrap()
                .optical_depth
    };
    assert!(
        (gain(&east) - gain(&north)).abs() < 0.02,
        "east {} north {}",
        gain(&east),
        gain(&north)
    );
    assert!(gain(&east) > 0.5);
    // And the same distance north is further out than east.
    let n2 = giant_cell(&gs, &c, &p, 20.0 + deg(5000.0 * m::sqrt(2.0)), 0.0);
    assert!(gain(&n2) < 0.5 * gain(&east));
}

#[test]
fn a_backwards_spinner_mirrors_its_winds_and_vortices() {
    let gs = base_settings();
    let fwd = fixture("Jupiter");
    let mut back = fwd.clone();
    back.rotation_hours = -fwd.rotation_hours;
    let (lf, lb) = (layout(&gs, &fwd), layout(&gs, &back));
    assert!(lb.retrograde && !lf.retrograde);
    for lat in [-60.0, -20.0, 0.0, 15.0, 45.0] {
        let (u, v) = (
            zonal_wind(&gs, &lf, fwd.radius_m, lat),
            zonal_wind(&gs, &lb, back.radius_m, lat),
        );
        assert!((u + v).abs() < 1e-9, "{lat}: {u} vs {v}");
    }
    // The north polar vortex's winds go round the other way.
    let pf = prepare(&gs, &fwd, Date { day: 0.0 });
    let pb = prepare(&gs, &back, Date { day: 0.0 });
    let s = pf
        .systems
        .iter()
        .find(|s| s.lat_deg > 80.0 && s.kind == "cyclone")
        .expect("a polar cyclone");
    let lat = s.lat_deg - 0.3 * (0.5 * s.size_km) * 1000.0 / fwd.radius_m * 180.0 / m::PI;
    let cf = giant_cell(&gs, &fwd, &pf, lat, s.lon_deg);
    let cb = giant_cell(&gs, &back, &pb, lat, s.lon_deg);
    let (wf, wb) = (
        cf.layers.last().unwrap().wind_m_s[0],
        cb.layers.last().unwrap().wind_m_s[0],
    );
    assert!(wf * wb < 0.0, "{wf} vs {wb}");
}

#[test]
fn a_patch_reads_the_same_cells_closer() {
    let gs = base_settings();
    let c = fixture("Saturn");
    let block = crate::scenario::block();
    let date = Date { day: 0.0 };
    let pt = block.patch(&c, date, 90.0, 0.0, 20000.0, 24, &[], None);
    assert_eq!(pt.cells.len(), 24 * 24);
    // Each cell is the giant's own cell at its place.
    let p = prepare(&gs, &c, date);
    for k in [0usize, 100, 300, 575] {
        let x = &pt.cells[k];
        let want = giant_cell(&gs, &c, &p, x.lat_deg, x.lon_deg);
        assert_eq!(
            x.layers.last().unwrap().optical_depth,
            want.layers.last().unwrap().optical_depth
        );
    }
    // The hexagon: cells inside its edge have the thinner high deck, cells just outside the thicker one, on a vertex
    // ray and a mid-side ray alike, though the edge sits nearer the pole along the mid-side ray.
    let l = layout(&gs, &c);
    let q = l.poles.iter().find(|q| q.north).unwrap();
    assert_eq!(q.polygon_sides, 6);
    let r_jet = (90.0 - l.polar_jet_lat_deg) / (180.0 / m::PI) * c.radius_m / 1000.0;
    let mid = polygon_edge_km(r_jet, 6, q.orient_lon_deg, q.orient_lon_deg + 30.0);
    assert!((mid - r_jet * m::cos(m::PI / 6.0)).abs() < 1e-6);
    // Directions round the centre: patch_dir at a pole gives the bearing's longitude.
    let d = crate::rules::patch_dir(c.radius_m, 90.0, 0.0, 1000.0, 0.0);
    let (lat, lon) = crate::rules::lat_lon(d);
    assert!((lon - 90.0).abs() < 1e-6 && lat < 90.0 && lat > 89.0);
    let d = crate::rules::patch_dir(c.radius_m, 0.0, 30.0, 0.0, 1000.0);
    let (lat, lon) = crate::rules::lat_lon(d);
    assert!(lat > 0.0 && (lon - 30.0).abs() < 1e-9);
}

/// Largest divergence and largest vorticity of the top deck's wind over a small grid round a place, s⁻¹, by central
/// differences on the sphere: div = (1 / a cos φ) (∂u/∂λ + ∂(v cos φ)/∂φ).
fn div_and_curl(
    gs: &GiantSettings,
    c: &Conditions,
    p: &GiantPrepared,
    lat0: f64,
    lon0: f64,
    half_deg: f64,
) -> (f64, f64) {
    let d = m::PI / 180.0;
    let a = c.radius_m;
    let h = 1e-3;
    let w = |lat: f64, lon: f64| {
        giant_cell(gs, c, p, lat, lon)
            .layers
            .last()
            .unwrap()
            .wind_m_s
    };
    let (mut div, mut curl) = (0.0f64, 0.0f64);
    for i in 0..9 {
        for j in 0..9 {
            let lat = lat0 + half_deg * (i as f64 / 4.0 - 1.0);
            let lon = lon0 + half_deg * (j as f64 / 4.0 - 1.0);
            let cp = m::cos(lat * d);
            let (e, wst) = (w(lat, lon + h), w(lat, lon - h));
            let (n, s) = (w(lat + h, lon), w(lat - h, lon));
            let du_dl = (e[0] - wst[0]) / (2.0 * h * d);
            let dv_dl = (e[1] - wst[1]) / (2.0 * h * d);
            let dvc = (n[1] * m::cos((lat + h) * d) - s[1] * m::cos((lat - h) * d)) / (2.0 * h * d);
            let duc = (n[0] * m::cos((lat + h) * d) - s[0] * m::cos((lat - h) * d)) / (2.0 * h * d);
            div = div.max(((du_dl + dvc) / (a * cp)).abs());
            curl = curl.max(((dv_dl - duc) / (a * cp)).abs());
        }
    }
    (div, curl)
}

#[test]
fn ws1_a_sheared_ovals_winds_pile_nothing_up() {
    let gs = base_settings();
    // Saturn's conditions at the first address whose storms include a
    // sheared oval (about five in six do; the ovals are drawn per address).
    let sheared = |p: &GiantPrepared| {
        p.systems
            .iter()
            .filter(|s| s.kind == "oval" && s.aspect > 1.2)
            .max_by(|x, y| x.aspect.total_cmp(&y.aspect))
            .cloned()
    };
    let (c, p, s) = (0..40)
        .find_map(|k| {
            let mut c = fixture("Saturn");
            c.address = format!("u:ws1/sys:{k}/body:6").parse().unwrap();
            let p = prepare(&gs, &c, Date { day: 0.0 });
            sheared(&p).map(|s| (c, p, s))
        })
        .expect("a sheared oval");
    let half = 0.5 * s.size_km * 1000.0 / c.radius_m * 180.0 / m::PI;
    let (div, curl) = div_and_curl(&gs, &c, &p, s.lat_deg, s.lon_deg, half);
    // Absolute: the vortex turns at about 2e-4 s⁻¹; the round direction inside a stretched distance gave a
    // divergence of 2e-5 s⁻¹, a tenth of that. What is left is the differencing's own error, near 1e-9.
    assert!(curl > 1e-5, "curl {curl:e}");
    assert!(
        div < 1e-8,
        "divergence {div:e} against vorticity {curl:e} (aspect {})",
        s.aspect
    );
}

#[test]
fn ws1_the_hexagons_wind_runs_along_its_sides() {
    let gs = base_settings();
    let c = fixture("Saturn");
    let p = prepare(&gs, &c, Date { day: 0.0 });
    let l = &p.layout;
    let q = l.poles.iter().find(|q| q.north).unwrap();
    assert_eq!(q.polygon_sides, 6);
    let d = m::PI / 180.0;
    let r_jet = (90.0 - l.polar_jet_lat_deg) * d * c.radius_m / 1000.0;
    // A point on the edge a quarter of the way along a side, and the side's direction in the polar plane.
    let lon = q.orient_lon_deg + 15.0;
    let r = polygon_edge_km(r_jet, 6, q.orient_lon_deg, lon);
    let lat = 90.0 - r / (c.radius_m / 1000.0) / d;
    let wind = giant_cell(&gs, &c, &p, lat, lon)
        .layers
        .last()
        .unwrap()
        .wind_m_s;
    let v1 = [m::cos(q.orient_lon_deg * d), m::sin(q.orient_lon_deg * d)];
    let v2 = [
        m::cos((q.orient_lon_deg + 60.0) * d),
        m::sin((q.orient_lon_deg + 60.0) * d),
    ];
    let side = [v2[0] - v1[0], v2[1] - v1[1]];
    let (sl, cl) = (m::sin(lon * d), m::cos(lon * d));
    let flow = [wind[0] * -sl + wind[1] * -cl, wind[0] * cl + wind[1] * -sl];
    let cross = (flow[0] * side[1] - flow[1] * side[0])
        / (m::hypot(flow[0], flow[1]) * m::hypot(side[0], side[1]));
    assert!(m::hypot(flow[0], flow[1]) > 50.0, "{wind:?}");
    assert!(
        cross.abs() < m::sin(0.5 * d),
        "the wind crosses the side at {:.2}°",
        m::asin(cross.abs()) / d
    );
    // And it piles nothing up there either, off the corners.
    let (div, curl) = div_and_curl(&gs, &c, &p, lat, lon, 0.5);
    assert!(
        curl > 1e-6 && div < 1e-8,
        "divergence {div:e} against vorticity {curl:e}"
    );
}

#[test]
fn the_main_cloud_sits_where_retrievals_see_it_and_reach_is_one_switch() {
    // Braude et al. 2020 retrieve Jupiter's thick main cloud at 1.4 ± 0.3 bar; Irwin et al. 2025 see Saturn's
    // main reflecting level at 2 to 3 bar. The layer sits at one temperature, so Saturn's falls deeper by itself.
    let mut gs = base_settings();
    let seen =
        |gs: &GiantSettings, c: &Conditions| layout(gs, c).decks.into_iter().find(|d| d.observed);
    let mut jup = fixture("Jupiter");
    jup.gases.insert("nh3".into(), 6.0e-4);
    let j = seen(&gs, &jup).expect("Jupiter's main cloud");
    assert!((1.1..1.7).contains(&j.base_bar), "base {}", j.base_bar);
    // Braude et al.'s table 5 (L4): 10.6 per bar at 890 nm over a zone, a profile 0.75 wide in ln p, about 18 at
    // 550 nm: optically thick, but not so thick that a belt cannot look darker.
    assert!(
        (12.0..30.0).contains(&j.optical_depth),
        "tau {}",
        j.optical_depth
    );
    // Deepest first: under the ammonia ice, over the ammonium hydrosulphide.
    let l = layout(&gs, &jup);
    assert!(l.decks.windows(2).all(|w| w[0].base_bar >= w[1].base_bar));
    assert!(l.decks.last().unwrap().condensate.starts_with("ammonia"));
    // Saturn with its deep sulphide.
    let mut sat = fixture("Saturn");
    sat.gases.insert("h2s".into(), 3.0e-4);
    sat.gases.insert("nh3".into(), 5.0e-4);
    let s = seen(&gs, &sat).expect("Saturn's main cloud");
    assert!((2.0..3.5).contains(&s.base_bar), "base {}", s.base_bar);
    // The ice giants hold neither gas, so none.
    assert!(seen(&gs, &fixture("Uranus")).is_none());
    // At the edges it fades, never switches: half the sulphide, half the cloud; 10 K past Jupiter, half again;
    // 20 K past, none.
    let tau = |c: &Conditions| seen(&gs, c).map(|d| d.optical_depth).unwrap_or(0.0);
    let mut thin = jup.clone();
    thin.gases.insert("h2s".into(), 4.0e-5);
    let r = tau(&thin) / j.optical_depth;
    assert!((0.4..0.6).contains(&r), "half the sulphide {r}");
    let mut warm = jup.clone();
    warm.t_surface_k = 176.0;
    assert!(
        tau(&warm) > 0.0 && tau(&warm) < 0.75 * j.optical_depth,
        "{}",
        tau(&warm)
    );
    warm.t_surface_k = 187.0;
    assert_eq!(tau(&warm), 0.0);
    // Reach is one switch: `catalogued` keeps it to airs from the world's own record.
    gs.clouds.main_layer.as_mut().unwrap().reach = "catalogued".into();
    assert!(seen(&gs, &jup).is_none());
    jup.air_on_record = true;
    assert!(seen(&gs, &jup).is_some());
}

/// BV6: a giant's weather is chosen by its computed envelope depth (no ground
/// under the air), never by the circulation's regime label. A pack that names
/// no "banded-giant" regime relabels Jupiter, and its weather is unchanged.
#[test]
fn a_giant_is_chosen_by_its_depth_not_its_label() {
    let base = crate::scenario::block();
    let mut relabelled = crate::scenario::block();
    relabelled
        .settings
        .climate
        .circulation
        .rules
        .retain(|r| r.regime != "banded-giant");
    let c = fixture("Jupiter");
    let date = Date { day: 100.0 };
    let (p0, p1) = (base.prepare(&c, date), relabelled.prepare(&c, date));
    assert_eq!(p0.circ.regime, "banded-giant");
    assert_ne!(p1.circ.regime, "banded-giant", "the label moved");
    assert!(p0.no_ground && p1.no_ground);
    let s0 = base.systems_at(&c, &p0, date, &[]);
    let s1 = relabelled.systems_at(&c, &p1, date, &[]);
    assert!(
        s1.iter().any(|s| s.kind == "cyclone-ring"),
        "a giant's storms: {:?}",
        s1.iter().map(|s| &s.kind).collect::<Vec<_>>()
    );
    assert_eq!(s0, s1, "the same giant's weather under either label");
    // A world with ground keeps its own pipeline.
    let earth = crate::scenario::fixture("Earth");
    assert!(!base.prepare(&earth, date).no_ground);
}

/// Each eddy is a small zone or belt of its own: one turning the high-pressure way lifts cloud, one turning the
/// low-pressure way clears it, never by more than the whole difference between a zone and a belt, and none where the
/// pack leaves them out. Jupiter's and Saturn's both show; neither is tuned alone.
#[test]
fn eddies_lift_cloud_the_way_they_turn() {
    let mut gs = base_settings();
    for label in ["Jupiter", "Saturn"] {
        let c = fixture(label);
        let l = layout(&gs, &c);
        let lifts = crate::eddies::lifts(&gs, &c, &l, 1000.0);
        let (mut up, mut down, mut sq, mut n) = (0.0f64, 0.0f64, 0.0, 0.0);
        for e in crate::eddies::eddies_between(&gs, &c, &l, 1000.0, 1000.0) {
            let v = lifts.at(c.radius_m, e.lat_deg, e.lon_at(c.radius_m, 1000.0));
            if e.sense < 0.0 {
                up += v;
            } else {
                down += v;
            }
            sq += v * v;
            n += 1.0;
        }
        let rms = m::sqrt(sq / n);
        eprintln!("{label}: {n} eddies, lift rms {rms:.3}, up {up:.1}, down {down:.1}");
        assert!(up > 0.0 && down < 0.0, "{label}: {up} {down}");
        assert!(rms > 0.05 && rms < 1.0, "{label}: {rms}");
    }
    gs.stirring.eddies_lift = false;
    let c = fixture("Jupiter");
    let l = layout(&gs, &c);
    assert_eq!(
        crate::eddies::lifts(&gs, &c, &l, 1000.0).at(c.radius_m, 10.0, 0.0),
        0.0
    );
}

/// How deep a giant's winds reach sets how wide its equator's own stream is, and nothing else here knows a planet:
/// Jupiter's ends near 17 degrees and Saturn's further out (Duer et al. 2024: 17 and 32), where the wind blows most
/// strongly westward. An ice giant keeps even bands.
#[test]
fn the_equators_stream_is_as_wide_as_the_winds_are_deep() {
    let gs = base_settings();
    let jc = fixture("Jupiter");
    let j = layout(&gs, &jc);
    let (k, e) = j.band_edge.expect("Jupiter's stream has an edge");
    assert!(k == 2 && (16.0..18.5).contains(&e), "{k} {e}");
    let mut sc = jc.clone();
    sc.radius_m = 58.2e6;
    sc.gravity_m_s2 = 10.4;
    sc.rotation_hours = 10.66;
    let s = layout(&gs, &sc);
    let (_, es) = s.band_edge.expect("Saturn's");
    assert!((26.0..34.0).contains(&es), "{es}");
    for (l, c, e) in [(&j, &jc, e), (&s, &sc, es)] {
        let u = |lat: f64| zonal_wind(&gs, l, c.radius_m, lat);
        assert!(
            u(e) < 0.0 && u(e) < u(e - 2.0) && u(e) < u(e + 2.0),
            "{}",
            u(e)
        );
        let b = l.bands();
        for lat in [0.0, 5.0, e, 40.0, 88.0, 90.0] {
            assert!((b.lat(b.x(lat)) - lat).abs() < 1e-9, "{lat}");
        }
    }
    assert!(layout(&gs, &fixture("Neptune")).band_edge.is_none());
}
