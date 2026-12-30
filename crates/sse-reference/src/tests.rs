use super::*;
use serde_json::json;

fn fixture() -> J {
    let s = std::fs::read_to_string(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../tests/fixtures/packs/reference-five-errors.json"
    ))
    .unwrap();
    serde_json::from_str::<J>(&s).unwrap()["provides"]["reference"].clone()
}

fn good() -> J {
    json!({
        "sources": [{"id": "ciaaw-2021", "text": "CIAAW standard atomic weights 2021"},
                    {"id": "fs09", "text": "Fray and Schmitt 2009", "doi": "10.1016/j.pss.2009.09.011"}],
        "elements": [
            {"id": "h", "z": 1, "atomic_weight": {"v": 1.008, "unit": "g/mol", "src": "ciaaw-2021"}},
            {"id": "o", "z": 8, "atomic_weight": {"v": 15.999, "unit": "g/mol", "src": "ciaaw-2021"}},
            {"id": "c", "z": 6, "atomic_weight": {"v": 12.011, "unit": "g/mol", "src": "ciaaw-2021"}}
        ],
        "substances": [
            {"id": "h2o", "formula": {"h": 2, "o": 1}, "molar_mass": {"v": 18.015, "unit": "g/mol", "src": "ciaaw-2021"}},
            {"id": "h2", "formula": {"h": 2}},
            {"id": "o2", "formula": {"o": 2}},
            {"id": "oh-", "formula": {"o": 1, "h": 1}, "charge": -1},
            {"id": "h+", "formula": {"h": 1}, "charge": 1},
            {"id": "co2", "formula": {"c": 1, "o": 2}, "phases": {
                "triple_point_k": {"v": 216.58, "unit": "K", "src": "fs09"},
                "triple_point_pa": {"v": 518000, "unit": "Pa", "src": "fs09"},
                "latent_heat_sublimation_j_mol": {"v": 26000, "unit": "J/mol", "src": "fs09"},
                "vapour_pressure": {"fit": "clausius-clapeyron", "coeffs": [518000, 216.58, 26000], "valid_k": [150, 216.58], "src": "fs09"}
            }}
        ],
        "mixtures": [{"id": "fizz", "recipe": {"h2o": {"v": 0.95, "src": "ciaaw-2021"}, "co2": {"v": 0.05, "src": "ciaaw-2021"}}}],
        "mixes": [
            mx("burn-hydrogen", "chemical", &[("h2", -2.0), ("o2", -1.0), ("h2o", 2.0)]),
            mx("water-splits", "chemical", &[("h2o", -1.0), ("h+", 1.0), ("oh-", 1.0)])
        ]
    })
}

/// A reactant mix row from signed terms (reactants negative), its energy
/// stated so only the balance is checked.
fn mx(id: &str, kind: &str, terms: &[(&str, f64)]) -> J {
    let side = |sign: f64| {
        terms
            .iter()
            .filter(|(_, n)| n * sign > 0.0)
            .map(|(of, n)| json!({"of": of, "n": n.abs()}))
            .collect::<Vec<_>>()
    };
    json!({"id": id, "kind": kind, "reactants": side(-1.0), "products": side(1.0),
           "stored": "apart", "available": "common", "src": "ciaaw-2021",
           "energy": {"v": 1.0e7, "unit": "J kg-1", "src": "ciaaw-2021"}})
}

#[test]
fn five_mistakes_give_five_messages() {
    let e = Reference::from_json(&[("fixture".into(), fixture())]).unwrap_err();
    assert_eq!(e.len(), 5, "{e:#?}");
    for needle in [
        "unobtainium",
        "disagrees with its formula",
        "vapour curve gives",
        "recipe sums to",
        "does not conserve elements",
    ] {
        assert!(
            e.iter().any(|m| m.contains(needle)),
            "no message about {needle}: {e:#?}"
        );
    }
}

#[test]
fn a_good_sheet_loads_and_works_out_molar_mass() {
    let r = Reference::from_json(&[("base".into(), good())]).unwrap();
    let mm = r.molar_mass_kg_mol("h2o").unwrap();
    assert!((mm - 0.018015).abs() < 1e-9, "{mm}");
    let d = r.describe("substances", "h2o").unwrap();
    assert_eq!(d["packs"], json!(["base"]));
    assert_eq!(d["sources"][0]["id"], json!("ciaaw-2021"));
    assert!(d["worked"]["molar_mass"]["v"].as_f64().is_some());
    assert_eq!(
        r.listing(Some("elements"))["elements"],
        json!(["c", "h", "o"])
    );
}

#[test]
fn an_override_must_say_what_it_replaces() {
    let quiet = json!({"elements": [{"id": "h", "atomic_weight": {"v": 1.0, "unit": "g/mol", "src": "ciaaw-2021"}}]});
    let e = Reference::from_json(&[("base".into(), good()), ("tweak".into(), quiet)]).unwrap_err();
    assert_eq!(e.len(), 1, "{e:#?}");
    assert!(e[0].contains("without saying what it replaces"), "{}", e[0]);

    let said = json!({"elements": [{"id": "h", "atomic_weight": {"v": 1.00794, "unit": "g/mol", "src": "ciaaw-2021", "replaces": "base"}}]});
    let r = Reference::from_json(&[("base".into(), good()), ("tweak".into(), said)]).unwrap();
    let w = r.row("elements", "h").unwrap()["atomic_weight"]["v"]
        .as_f64()
        .unwrap();
    assert_eq!(w, 1.00794);
    // The rest of the row stays.
    assert_eq!(r.row("elements", "h").unwrap()["z"], json!(1));
    assert_eq!(
        r.origin["elements/h"],
        vec!["base".to_string(), "tweak".to_string()]
    );
    // A new row needs nothing.
    let new = json!({"elements": [{"id": "n", "z": 7, "atomic_weight": {"v": 14.007, "unit": "g/mol", "src": "ciaaw-2021"}}]});
    assert!(Reference::from_json(&[("base".into(), good()), ("more".into(), new)]).is_ok());
}

#[test]
fn charge_is_conserved_and_unknown_names_are_caught() {
    let mut g = good();
    g["mixes"] = json!([
        mx(
            "half",
            "chemical",
            &[("h2o", -1.0), ("h2", 1.0), ("o2", 0.5)]
        ),
        mx("ghost", "chemical", &[("unobtainium", -1.0)])
    ]);
    g["substances"]
        .as_array_mut()
        .unwrap()
        .push(json!({"id": "x", "formula": {"zz": 1}}));
    let e = Reference::from_json(&[("base".into(), g)]).unwrap_err();
    assert_eq!(e.len(), 2, "{e:#?}");
    assert!(e.iter().any(|m| m.contains("unobtainium")));
    assert!(e.iter().any(|m| m.contains("element zz")));

    let mut g = good();
    // Elements balance, charge does not: two protons become a hydrogen molecule.
    g["mixes"] = json!([mx("charged", "chemical", &[("h+", -2.0), ("h2", 1.0)])]);
    let e = Reference::from_json(&[("base".into(), g)]).unwrap_err();
    assert_eq!(e.len(), 1, "{e:#?}");
    assert!(e[0].contains("does not conserve charge"), "{}", e[0]);
}

#[test]
fn fray_schmitt_form_is_read() {
    // CO2 from Fray and Schmitt 2009 table: A0..A5 for 40-194.7 K.
    let fit = json!({"fit": "fray-schmitt-2009", "coeffs": [1.476e1, -2.571e3, -7.781e4, 4.325e6, -1.207e8, 1.350e9]});
    let p = vapour_pressure_pa(&fit, 194.7).unwrap();
    // Sublimation point at one atmosphere.
    assert!((p / 101_325.0 - 1.0).abs() < 0.05, "{p}");
}

#[test]
fn the_same_sheet_hashes_the_same_twice() {
    let a =
        serde_json::to_string(&Reference::from_json(&[("base".into(), good())]).unwrap()).unwrap();
    let b =
        serde_json::to_string(&Reference::from_json(&[("base".into(), good())]).unwrap()).unwrap();
    assert_eq!(
        sse_core::hash::ContentHash::of_bytes(a.as_bytes()),
        sse_core::hash::ContentHash::of_bytes(b.as_bytes())
    );
}

/// The shipped sheet (MP2, `packs/base-reference`) loads clean once it is in
/// the repository.
#[test]
fn the_base_sheet_loads_clean() {
    let p = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../packs/base-reference/pack.json"
    );
    let path = std::env::var("SSE_BASE_REFERENCE").unwrap_or_else(|_| p.to_string());
    let Ok(s) = std::fs::read_to_string(&path) else {
        return;
    };
    let m: sse_pack::PackManifest = serde_json::from_str(&s).unwrap();
    let r = Reference::from_packs(&[m]);
    assert!(r.is_ok(), "{:#?}", r.err());
    // Unedited, the sheet's handle is the compiled constants bit for bit,
    // which is what keeps every golden the same (MP1c).
    let h = r.unwrap().handle();
    for id in sse_core::constants::Constants::IDS {
        assert_eq!(
            h.get(id).map(f64::to_bits),
            sse_core::constants::Constants::REAL
                .get(id)
                .map(f64::to_bits),
            "{id}: sheet {:?}, compiled {:?}",
            h.get(id),
            sse_core::constants::Constants::REAL.get(id)
        );
    }
}

/// MP22 part 2: compiled code's copy of the sheet (`sse_core::sheet`,
/// generated by scripts/build-rust-reference.py) is the shipped sheet's
/// constants, every one, bit for bit.
#[test]
fn the_compiled_sheet_is_the_base_sheet() {
    let p = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../packs/base-reference/pack.json"
    );
    let m: sse_pack::PackManifest =
        serde_json::from_str(&std::fs::read_to_string(p).unwrap()).unwrap();
    let r = Reference::from_packs(&[m]).unwrap();
    let n = r.listing(Some("constants"))["constants"]
        .as_array()
        .unwrap()
        .len();
    assert_eq!(
        n,
        sse_core::sheet::ALL.len(),
        "stale: run scripts/build-rust-reference.py"
    );
    for (id, v) in sse_core::sheet::ALL {
        let typed = r.row("constants", id).unwrap_or_else(|| {
            panic!("{id} is not on the sheet; run scripts/build-rust-reference.py")
        })["value"]["v"]
            .as_f64()
            .unwrap();
        assert_eq!(
            v.to_bits(),
            typed.to_bits(),
            "{id}: compiled {v}, sheet {typed}; run scripts/build-rust-reference.py"
        );
    }
}

/// A source reads by id, for the group notes' citations (MP10).
#[test]
fn a_source_reads_by_id() {
    let p = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../packs/base-reference/pack.json"
    );
    let m: sse_pack::PackManifest =
        serde_json::from_str(&std::fs::read_to_string(p).unwrap()).unwrap();
    let r = Reference::from_packs(&[m]).unwrap();
    let d = r.describe("sources", "clowe2006").unwrap();
    assert_eq!(d["id"], "clowe2006");
    assert!(d["row"]["text"].as_str().unwrap().contains("Clowe"));
    assert_eq!(d["row"]["status"], "verified");
    assert!(r.describe("sources", "nobody").is_none());
}

fn constants(extra: J) -> J {
    let mut g = json!({
        "sources": [{"id": "codata-2018", "text": "CODATA 2018"}],
        "constants": [
            {"id": "c", "name": "speed of light", "value": {"v": 299792458.0, "unit": "m s-1", "src": "codata-2018"}},
            {"id": "h", "name": "Planck constant", "value": {"v": 6.62607015e-34, "unit": "J s", "src": "codata-2018"}},
            {"id": "k_B", "name": "Boltzmann constant", "value": {"v": 1.380649e-23, "unit": "J K-1", "src": "codata-2018"}},
            {"id": "sigma_SB", "name": "Stefan-Boltzmann constant", "derived_from": "2 pi^5 k_B^4 / (15 h^3 c^2)",
             "value": {"v": 5.670374419e-8, "unit": "W m-2 K-4", "src": "codata-2018"}}
        ]
    });
    if let Some(e) = extra.as_array() {
        g["constants"]
            .as_array_mut()
            .unwrap()
            .extend(e.iter().cloned());
    }
    g
}

#[test]
fn derived_constants_are_worked_out_and_checked() {
    let r = Reference::from_json(&[("base".into(), constants(json!([])))]).unwrap();
    let s = r.constant("sigma_SB").unwrap();
    assert!((s / 5.670374419e-8 - 1.0).abs() < 1e-9, "{s}");
    // A typed copy that disagrees is refused.
    let bad = constants(
        json!([{"id": "two_c", "name": "x", "derived_from": "2 c", "value": {"v": 6e8, "unit": "m s-1", "src": "codata-2018"}}]),
    );
    let e = Reference::from_json(&[("base".into(), bad)]).unwrap_err();
    assert_eq!(e.len(), 1, "{e:#?}");
    assert!(e[0].contains("typed as"), "{}", e[0]);
    // A formula naming an unknown constant is refused.
    let bad = constants(
        json!([{"id": "q", "name": "x", "derived_from": "c / zeta", "value": {"v": 1.0, "unit": "1", "src": "codata-2018"}}]),
    );
    let e = Reference::from_json(&[("base".into(), bad)]).unwrap_err();
    assert!(e[0].contains("zeta"), "{e:#?}");
}

#[test]
fn halving_h_moves_stefan_boltzmann_by_eight() {
    // sigma goes as h^-3: halving h multiplies it by 8.
    let half = json!({"constants": [{"id": "h", "value": {"v": 3.313035075e-34, "unit": "J s", "src": "codata-2018", "replaces": "base"}}]});
    let r = Reference::from_json(&[
        ("base".into(), constants(json!([]))),
        ("what-if".into(), half),
    ])
    .unwrap();
    let s = r.constant("sigma_SB").unwrap();
    assert!((s / (8.0 * 5.670374419e-8) - 1.0).abs() < 1e-9, "{s}");
    // The handle follows the edit too.
    assert_eq!(r.handle().sigma_sb, s);
    // Unedited, the handle holds the typed copy.
    let r = Reference::from_json(&[("base".into(), constants(json!([])))]).unwrap();
    assert_eq!(r.handle().sigma_sb, 5.670374419e-8);
}

#[test]
fn formulas_parse_as_written() {
    let look = |n: &str| match n {
        "a" => Some(2.0),
        "b" => Some(3.0),
        _ => None,
    };
    assert_eq!(expr::eval("a b", look).unwrap(), 6.0);
    assert_eq!(expr::eval("a^b / (a b)", look).unwrap(), 8.0 / 6.0);
    assert_eq!(expr::eval("-a + 1.5e1", look).unwrap(), 13.0);
    assert_eq!(expr::eval("a 648000 / b", look).unwrap(), 432000.0);
    assert!(expr::eval("(a", look).is_err());
    assert_eq!(
        expr::names("2 pi^5 k_B^4 / (15 h^3 c^2)"),
        vec!["c", "h", "k_B"]
    );
}

#[test]
fn checked_by_checks_but_never_works_out() {
    let g = |extra: J| {
        let mut b = constants(json!([
            {"id": "G", "name": "G", "value": {"v": 6.6743e-11, "unit": "m3 kg-1 s-2", "src": "codata-2018"}},
            {"id": "GM_sun", "name": "GM", "value": {"v": 1.3271244e20, "unit": "m3 s-2", "src": "codata-2018"}},
            {"id": "M_sun", "name": "Sun", "checked_by": "GM_sun / G", "value": {"v": 1.988409870698051e30, "unit": "kg", "src": "codata-2018"}}
        ]));
        if !extra.is_null() {
            b["constants"].as_array_mut().unwrap().push(extra);
        }
        b
    };
    assert!(Reference::from_json(&[("base".into(), g(J::Null))]).is_ok());
    let twice = json!({"constants": [{"id": "G", "value": {"v": 1.33486e-10, "unit": "m3 kg-1 s-2", "src": "codata-2018", "replaces": "base"}}]});
    let r =
        Reference::from_json(&[("base".into(), g(J::Null)), ("what-if".into(), twice)]).unwrap();
    // Doubling G keeps the Sun's mass.
    assert_eq!(r.constant("M_sun").unwrap(), 1.988409870698051e30);
    let mut bad = g(J::Null);
    bad["constants"][6]["value"]["v"] = json!(2.0e30);
    let e = Reference::from_json(&[("base".into(), bad)]).unwrap_err();
    assert!(e[0].contains("M_sun"), "{e:#?}");
}

fn with_units(units: J) -> J {
    let mut g = constants(json!([
        {"id": "yr_julian", "name": "Julian year", "value": {"v": 31557600.0, "unit": "s", "src": "codata-2018"}}
    ]));
    g["units"] = units;
    g
}

#[test]
fn units_follow_their_constants_and_cannot_be_redefined() {
    let ly =
        json!({"id": "ly", "symbol": "ly", "measures": "length", "factor_from": "c yr_julian"});
    let league = json!({"id": "league", "symbol": "lea", "measures": "length", "factor": {"v": 4828.032, "src": "codata-2018"}});
    let r = Reference::from_json(&[(
        "base".into(),
        with_units(json!([ly.clone(), league.clone()])),
    )])
    .unwrap();
    // The light year agrees with the built-in one, so only the league is new.
    let added: Vec<String> = r.units().into_iter().map(|u| u.id).collect();
    assert_eq!(added, vec!["league".to_string()]);
    assert_eq!(r.unit_factor("ly").unwrap(), 299_792_458.0 * 31_557_600.0);
    // A kilometre that is not 1000 m is refused.
    let km = json!({"id": "km", "symbol": "km", "measures": "length", "factor": {"v": 999.0, "src": "codata-2018"}});
    let e = Reference::from_json(&[("base".into(), with_units(json!([km])))]).unwrap_err();
    assert!(e[0].contains("redefines the built-in unit"), "{e:#?}");
    // An unknown dimension is refused.
    let odd =
        json!({"id": "smoot", "measures": "charm", "factor": {"v": 1.7018, "src": "codata-2018"}});
    let e = Reference::from_json(&[("base".into(), with_units(json!([odd])))]).unwrap_err();
    assert!(e[0].contains("charm"), "{e:#?}");
    // Halve c in a what-if: the metre stays, the light year follows.
    let slow = json!({"constants": [{"id": "c", "value": {"v": 149896229.0, "unit": "m s-1", "src": "codata-2018", "replaces": "base"}}]});
    let r = Reference::from_json(&[
        ("base".into(), with_units(json!([ly, league]))),
        ("what-if".into(), slow),
    ])
    .unwrap();
    let ly = r
        .units()
        .into_iter()
        .find(|u| u.id == "ly")
        .expect("ly follows c");
    assert_eq!(ly.scale, 149_896_229.0 * 31_557_600.0);
}

#[test]
fn element_origins_name_the_legend_and_sum_to_one() {
    let block = |shares: J, also: J| {
        json!({
            "sources": [{"id": "k2020", "text": "Kobayashi et al. 2020"}],
            "origin_legend": [
                {"id": "massive_stars", "physics": "core collapse", "plain": "exploding massive stars", "story": "giants that blew apart"},
                {"id": "white_dwarfs", "physics": "Type Ia", "plain": "white dwarfs", "story": "dead stars that detonated"}
            ],
            "elements": [{"id": "Fe", "z": 26, "symbol": "Fe",
                "origin": {"shares": shares, "src": "k2020", "also": also, "check": "authored"}}]
        })
    };
    let good = Reference::from_json(&[(
        "p".into(),
        block(
            json!({"massive_stars": 0.5, "white_dwarfs": 0.5}),
            json!([]),
        ),
    )]);
    assert!(good.is_ok(), "{:#?}", good.err());
    let legend = good.unwrap().listing(Some("origin_legend"));
    assert_eq!(
        legend["origin_legend"]["white_dwarfs"]["plain"],
        "white dwarfs"
    );
    let bad = Reference::from_json(&[(
        "p".into(),
        block(
            json!({"massive_stars": 0.5, "neutron_stars": 0.3}),
            json!(["nobody"]),
        ),
    )])
    .unwrap_err();
    let all = bad.join("\n");
    assert!(
        all.contains("neutron_stars is not in origin_legend"),
        "{all}"
    );
    assert!(all.contains("sum to 0.8"), "{all}");
    assert!(all.contains("source nobody"), "{all}");
}

/// The shipped ice curves (MP3, W8) give the frost points the Solar
/// System shows, and the slope gives the measured sublimation heats.
#[test]
fn the_shipped_ice_curves_give_known_frost_points() {
    let s = include_str!("../../../packs/base-reference/pack.json");
    let m: sse_pack::PackManifest = serde_json::from_str(s).unwrap();
    let r = Reference::from_packs(&[m]).unwrap();
    let ph = |id: &str| {
        r.row("substances", id)
            .and_then(|x| x.get("phases"))
            .and_then(J::as_object)
            .unwrap()
            .clone()
    };
    let p = |id: &str, t: f64| crate::sublimation_pa(&ph(id), t).unwrap();
    // Water ice at 200 K: 0.1626 Pa (Feistel and Wagner 2007's own table
    // gives 0.16 Pa).
    assert!(
        (p("h2o", 200.0) / 0.1626 - 1.0).abs() < 0.01,
        "{}",
        p("h2o", 200.0)
    );
    // Mars's CO2 frost point is about 148 K at 610 Pa.
    let co2 = p("co2", 148.0);
    assert!((500.0..750.0).contains(&co2), "{co2}");
    // Pluto's 1 Pa of nitrogen sits on ice near 36.5 to 37 K (both nitrogen
    // fits agree there).
    let n2 = p("n2", 37.0);
    assert!((0.7..2.0).contains(&n2), "{n2}");
    // Sublimation heats from the slope, against NIST's (CO2 25.2 kJ/mol near
    // 195 K; N2 about 6.8 kJ/mol).
    let l = crate::sublimation_latent_j_mol(&ph("co2"), 190.0).unwrap();
    assert!((24_000.0..28_000.0).contains(&l), "{l}");
    let l = crate::sublimation_latent_j_mol(&ph("n2"), 40.0).unwrap();
    assert!((6_000.0..7_600.0).contains(&l), "{l}");
}

/// DM1: a row mark is only "theoretical", it needs its line on what would
/// change the picture, a group must be one the page has, and a group's
/// notes cite known sources.
#[test]
fn the_theoretical_mark_and_page_groups_are_checked() {
    let with = |extra: J, groups: J| {
        let mut g = constants(extra);
        g["groups"] = groups;
        Reference::from_json(&[("base".into(), g)])
    };
    let groups = json!([{"id": "nature", "name": "Constants of nature"}, {"id": "cosmos", "name": "Cosmos",
        "notes": [{"text": "particle route", "src": "codata-2018"}]}]);
    let dm = |mark: J, note: J| {
        let mut row = json!({"id": "Omega_c", "name": "dark matter", "group": "cosmos",
            "value": {"v": 0.26, "unit": "1", "src": "codata-2018"}});
        if !mark.is_null() {
            row["mark"] = mark;
        }
        if !note.is_null() {
            row["mark_note"] = note;
        }
        json!([row])
    };
    let r = with(
        dm(
            json!("theoretical"),
            json!("measured by gravity; no particle seen"),
        ),
        groups.clone(),
    )
    .unwrap();
    assert_eq!(r.groups["cosmos"]["name"], "Cosmos");
    assert!(r.listing(None)["groups"]["cosmos"].is_object());
    let e = with(dm(json!("theoretical"), J::Null), groups.clone()).unwrap_err();
    assert!(e[0].contains("mark_note"), "{e:?}");
    let e = with(dm(json!("fictional"), J::Null), groups.clone()).unwrap_err();
    assert!(e[0].contains("not a row mark"), "{e:?}");
    let mut odd = dm(J::Null, J::Null);
    odd[0]["group"] = json!("astrology");
    let e = with(odd, groups.clone()).unwrap_err();
    assert!(e[0].contains("astrology"), "{e:?}");
    let mut bad = groups;
    bad[1]["notes"][0]["src"] = json!("nobody");
    let e = with(dm(J::Null, J::Null), bad).unwrap_err();
    assert!(e[0].contains("nobody"), "{e:?}");
}

/// DM1: a derived row rests on every row its formula reaches, and an edit
/// deep down switches every typed copy above it to the worked-out value.
#[test]
fn an_edit_reaches_through_derived_rows() {
    let rows = json!([
        {"id": "a", "name": "a", "value": {"v": 1.0, "unit": "1", "src": "codata-2018"}},
        {"id": "b", "name": "b", "derived_from": "a + 1", "value": {"v": 2.0, "unit": "1", "src": "codata-2018"}},
        {"id": "d", "name": "d", "derived_from": "2 b", "value": {"v": 4.0, "unit": "1", "src": "codata-2018"}}
    ]);
    let r = Reference::from_json(&[("base".into(), constants(rows.clone()))]).unwrap();
    assert!(r.rests_on("d", "a") && r.rests_on("b", "a") && !r.rests_on("a", "d"));
    let edit = json!({"constants": [{"id": "a", "value": {"v": 2.0, "unit": "1", "src": "codata-2018", "replaces": "base"}}]});
    let r = Reference::from_json(&[("base".into(), constants(rows)), ("what-if".into(), edit)])
        .unwrap();
    assert_eq!(r.constant("d"), Some(6.0));
}

/// DM6: a constant may carry a time law. A drift and a step read by date,
/// worked-out rows follow their inputs at each date, a law is never real,
/// and with no laws the dated handle is the handle bit for bit.
#[test]
fn constants_with_a_history_read_by_date() {
    let base = constants(json!([
        {"id": "G", "name": "G", "value": {"v": 6.6743e-11, "unit": "m3 kg-1 s-2", "src": "codata-2018"}},
        {"id": "G2", "name": "twice G", "derived_from": "2 G", "value": {"v": 1.33486e-10, "unit": "m3 kg-1 s-2", "src": "codata-2018"}}
    ]));
    let r = Reference::from_json(&[("base".into(), base.clone())]).unwrap();
    for t in [0.5, 7.0, 13.8] {
        let (a, b) = (r.handle_on(t), r.handle());
        for id in sse_core::constants::Constants::IDS {
            assert_eq!(
                a.get(id).map(f64::to_bits),
                b.get(id).map(f64::to_bits),
                "{id}"
            );
        }
    }
    assert!(!r.has_history("G"));
    let law = |l: J| {
        json!({"sources": [{"id": "what-if", "text": "a teaching what-if"}],
               "constants": [{"id": "G", "law": l}]})
    };
    // Gravity 10% stronger a billion years ago, drifting to today's value.
    let drift = law(
        json!({"kind": "drift", "per_yr": -1.0e-10, "anchor_gyr": 13.8, "mark": "fictional", "src": "what-if"}),
    );
    let r =
        Reference::from_json(&[("base".into(), base.clone()), ("what-if".into(), drift)]).unwrap();
    assert!(r.has_history("G") && r.has_history("G2") && !r.has_history("c"));
    let g = |t: f64| r.constant_on("G", t).unwrap();
    assert_eq!(g(13.8), 6.6743e-11);
    assert!((g(12.8) / 6.6743e-11 - 1.1).abs() < 1e-12);
    assert!((r.constant_on("G2", 12.8).unwrap() / g(12.8) - 2.0).abs() < 1e-12);
    assert!((r.handle_on(12.8).g / 6.6743e-11 - 1.1).abs() < 1e-12);
    // A step: 4% stronger before 13.7 Gyr.
    let step = law(
        json!({"kind": "step", "at_gyr": 13.7, "before": 6.941272e-11, "mark": "authored", "src": "what-if"}),
    );
    let r =
        Reference::from_json(&[("base".into(), base.clone()), ("what-if".into(), step)]).unwrap();
    assert_eq!(r.constant_on("G", 13.69), Some(6.941272e-11));
    assert_eq!(r.constant_on("G", 13.7), Some(6.6743e-11));
    // Never real, and never on a worked-out row.
    for (bad, says) in [
        (
            json!({"kind": "drift", "per_yr": 1e-13, "anchor_gyr": 13.8, "src": "what-if"}),
            "never real",
        ),
        (
            json!({"kind": "drift", "anchor_gyr": 13.8, "mark": "fictional", "src": "what-if"}),
            "per_yr",
        ),
        (
            json!({"kind": "wobble", "mark": "fictional", "src": "what-if"}),
            "wobble",
        ),
        (
            json!({"kind": "step", "at_gyr": 1.0, "before": 1.0, "mark": "fictional", "src": "nobody"}),
            "nobody",
        ),
    ] {
        let e =
            Reference::from_json(&[("base".into(), base.clone()), ("what-if".into(), law(bad))])
                .unwrap_err();
        assert!(e.iter().any(|m| m.contains(says)), "{says}: {e:?}");
    }
    let on_derived = json!({"sources": [{"id": "what-if", "text": "x"}], "constants": [{"id": "G2",
        "law": {"kind": "step", "at_gyr": 1.0, "before": 1.0, "mark": "fictional", "src": "what-if"}}]});
    let e =
        Reference::from_json(&[("base".into(), base), ("what-if".into(), on_derived)]).unwrap_err();
    assert!(e.iter().any(|m| m.contains("measured row")), "{e:?}");
}

/// Hull tanks (renderer thread, V3 gap 14): each fuel's liquid density at its
/// boiling point is on the sheet, an isotope named in a formula counts at its
/// own mass, and every base-nav fuel id is a reactant mix (YD17a).
#[test]
fn ship_fuels_have_densities_and_isotope_masses() {
    let r = Reference::base();
    let rho = |id: &str| {
        r.row("substances", id).unwrap()["phases"]["density_liquid"]["v"]
            .as_f64()
            .unwrap()
    };
    assert_eq!(rho("h2"), 70.85);
    assert_eq!(rho("o2"), 1141.2);
    assert_eq!(rho("d2"), 163.5);
    assert_eq!(rho("he3"), 59.0);
    let d2 = r.molar_mass_kg_mol("d2").unwrap();
    assert!((d2 - 2.0 * 2.01410177812e-3).abs() < 1e-15, "{d2}");
    let he3 = r.molar_mass_kg_mol("he3").unwrap();
    assert!((he3 - 3.01602932197e-3).abs() < 1e-15, "{he3}");
    for fuel in [
        "hydrogen",
        "hydrogen-oxygen",
        "deuterium",
        "helium-3",
        "water",
        "antimatter",
    ] {
        assert!(r.mix(fuel).is_some(), "{fuel} is not a mix");
    }
    // In a nuclear mix h2 is deuterium; elsewhere it is the hydrogen molecule.
    let d = r.term_molar_mass("h2", true).unwrap();
    let h = r.term_molar_mass("h2", false).unwrap();
    assert!((d - 2.01410177812e-3).abs() < 1e-15, "{d}");
    assert!((h - 2.0 * 1.00794e-3).abs() < 1e-5, "{h}");
}

/// Every SSE3 fuel (static/rulepacks/starter-sf/fuel-definitions.json, 13
/// rows) has a mix, and every mix loads (YD17a; design 19.2 point 9).
#[test]
fn every_sse3_fuel_is_a_mix() {
    let r = Reference::base();
    for (sse3, mix) in [
        ("fuel-hydrazine", "hydrazine"),
        ("fuel-methalox", "methane-oxygen"),
        ("fuel-hydrogen", "hydrogen"),
        ("fuel-water", "water"),
        ("fuel-xenon", "xenon"),
        ("fuel-argon", "argon"),
        ("fuel-uranium", "uranium-235"),
        ("fuel-pulse-units", "pulse-units"),
        ("fuel-fusion-dt", "deuterium-tritium"),
        ("fuel-helium3", "helium-3"),
        ("fuel-metallic-hydrogen", "metallic-hydrogen"),
        ("fuel-antimatter", "antimatter"),
        ("fuel-exotic-matter", "exotic-matter"),
    ] {
        assert!(r.mix(mix).is_some(), "SSE3's {sse3} has no mix {mix}");
    }
    assert_eq!(r.mix_ids().len(), 58);
    for id in r.mix_ids() {
        assert!(r.mix(&id).is_some(), "{id} does not read as a mix");
    }
}

/// The compiled molar masses and atomic weights are the reader's, bit for bit.
#[test]
fn the_compiled_molar_masses_are_the_readers() {
    let r = Reference::base();
    use sse_core::sheet::{atomic_weight as aw, molar_mass as mm};
    for (id, v) in [
        ("h2o", mm::H2O),
        ("so2", mm::SO2),
        ("co2", mm::CO2),
        ("n2", mm::N2),
        ("d2", mm::D2),
    ] {
        assert_eq!(
            r.molar_mass_kg_mol(id).unwrap().to_bits(),
            v.to_bits(),
            "{id}"
        );
    }
    for (id, v) in [("h", aw::H), ("c", aw::C), ("fe", aw::FE)] {
        let w = r.row("elements", id).unwrap()["atomic_weight"]["v"]
            .as_f64()
            .unwrap();
        assert_eq!(w.to_bits(), v.to_bits(), "{id}");
    }
}

#[test]
fn nuclear_reactions_conserve_nucleons_and_charge() {
    let mut g = good();
    g["elements"].as_array_mut().unwrap().push(json!({"id": "he", "z": 2, "atomic_weight": {"v": 4.0026, "unit": "g/mol", "src": "ciaaw-2021"}}));
    g["isotopes"] = json!([
        {"id": "h2", "element": "h", "a": 2},
        {"id": "h3", "element": "h", "a": 3},
        {"id": "he4", "element": "he", "a": 4}
    ]);
    g["mixes"] = json!([mx(
        "d-t",
        "fusion",
        &[("h2", -1.0), ("h3", -1.0), ("he4", 1.0), ("neutron", 1.0)]
    )]);
    assert!(Reference::from_json(&[("base".into(), g.clone())]).is_ok());
    g["mixes"] = json!([
        mx(
            "lost-neutron",
            "fusion",
            &[("h2", -1.0), ("h3", -1.0), ("he4", 1.0)]
        ),
        mx("ghost", "fusion", &[("li99", -1.0), ("li99", 1.0)])
    ]);
    let e = Reference::from_json(&[("base".into(), g)]).unwrap_err();
    assert!(
        e.iter().any(|m| m.contains("does not conserve nucleons")),
        "{e:#?}"
    );
    assert!(e.iter().any(|m| m.contains("li99")), "{e:#?}");
}

#[test]
fn protosolar_isotope_shares_are_on_the_isotope_rows() {
    // MP8c reads He-3's share of helium for giant envelopes: Lodders 2021
    // Table 4, 0.0166 atom percent, so He-3/He-4 is about 1.66e-4.
    let r = Reference::base();
    let share = |id: &str| {
        num(r
            .row("isotopes", id)
            .and_then(|x| x.get("abundance_protosolar")))
        .unwrap()
    };
    let ratio = share("he3") / share("he4");
    assert!((ratio - 1.66e-4).abs() < 1e-6, "{ratio}");
    // The printed digits sum to 99.99997 percent.
    assert!((share("h1") + share("h2") - 1.0).abs() < 1e-6);
    // MP29: every stable isotope from H to Ne has its row and share.
    let ne = share("ne20") + share("ne21") + share("ne22");
    assert!((ne - 1.0).abs() < 1e-6, "{ne}");
    assert!((share("b11") / share("b10") - 80.173 / 19.827).abs() < 1e-9);
}

#[test]
fn hull_skins_carry_the_burn_through_heats() {
    // RK12 sums heat to melt, latent fusion, heat to boil and latent
    // vaporisation per kilogram (MP27, NIST-JANAF). Aluminium's heat of
    // fusion is about 397 kJ/kg, from 10.711 kJ/mol at 26.98 g/mol.
    let r = Reference::base();
    let get = |id: &str, k: &str| num(r.row("mixtures", id).and_then(|x| x.get(k)));
    for id in [
        "aluminium",
        "titanium",
        "iron",
        "niobium",
        "molybdenum",
        "tantalum",
        "tungsten",
        "lead",
        "stainless-304l",
    ] {
        for k in [
            "heat_capacity",
            "heat_to_melt",
            "latent_fusion",
            "heat_to_boil",
            "boiling_point_k",
            "latent_vaporisation",
        ] {
            assert!(get(id, k).is_some_and(|v| v > 0.0), "{id} {k}");
        }
    }
    let lf = get("aluminium", "latent_fusion").unwrap();
    assert!((lf - 397_000.0).abs() < 2_000.0, "{lf}");
    // MP28: graphite sublimes near 4080 K, mostly to C3, at 1 bar.
    let ts = get("graphite", "sublimation_point_k").unwrap();
    assert!((3900.0..4200.0).contains(&ts), "{ts}");
    assert!(get("graphite", "heat_to_sublime").is_some());
    assert!(get("graphite", "latent_sublimation").is_some());
    let tb = get("tungsten", "boiling_point_k").unwrap();
    assert!((5800.0..6300.0).contains(&tb), "{tb}");
    assert!(get("inconel-718", "heat_capacity").is_some());
}

#[test]
fn bands_meet_end_to_end_and_name_a_view() {
    // RK10: one Bands table. Light bands run without gaps; every light or
    // channel row is seen in a view row.
    let mut g = good();
    g["bands"] = json!([
        {"id": "view-visible", "kind": "view", "view_id": "visible"},
        {"id": "view-mag", "kind": "view", "view_id": "mag"},
        {"id": "blue", "kind": "light", "from_m": 4e-7, "to_m": 5e-7, "view": "view-visible"},
        {"id": "red", "kind": "light", "from_m": 5e-7, "to_m": 7e-7, "view": "view-visible"},
        {"id": "magnetic", "kind": "channel", "view": "view-mag"}
    ]);
    assert!(Reference::from_json(&[("base".into(), g.clone())]).is_ok());
    g["bands"] = json!([
        {"id": "view-visible", "kind": "view"},
        {"id": "blue", "kind": "light", "from_m": 4e-7, "to_m": 5e-7, "view": "view-visible"},
        {"id": "red", "kind": "light", "from_m": 6e-7, "to_m": 7e-7, "view": "view-red"},
        {"id": "odd", "kind": "smell"}
    ]);
    let e = Reference::from_json(&[("base".into(), g)]).unwrap_err();
    assert!(e.iter().any(|m| m.contains("do not meet")), "{e:#?}");
    assert!(e.iter().any(|m| m.contains("view-red")), "{e:#?}");
    assert!(e.iter().any(|m| m.contains("band odd")), "{e:#?}");
}

#[test]
fn conductivities_for_the_field_ledger_are_on_the_sheet() {
    // MP30: eta = 1/(mu0 sigma) reads these. Core iron near 1e6 S/m (Pozzo
    // 2012); Jupiter's deep fluid rises past 1e6 with depth (French 2012);
    // seawater 4.29 S/m at 15 C and salinity 35 (PSS-78).
    let r = Reference::base();
    let get = |id: &str, k: &str| num(r.row("mixtures", id).and_then(|x| x.get(k)));
    let core = get("earth-core-liquid", "sigma_elec").unwrap();
    assert!((1e6..2e6).contains(&core), "{core}");
    assert!(get("iron", "sigma_elec_liquid").is_some());
    let sea15 = get("seawater", "sigma_elec").unwrap();
    let sea25 = get("seawater", "sigma_elec_25c").unwrap();
    assert!((sea15 - 4.2914).abs() < 1e-9 && sea25 > sea15 && sea25 < 6.0);
    let prof = r
        .row("mixtures", "giant-envelope")
        .and_then(|x| x.get("sigma_elec_profile"))
        .and_then(|p| p.get("rows"))
        .and_then(|v| v.as_array())
        .unwrap();
    // Sigma falls outwards, row by row.
    let s: Vec<f64> = prof.iter().map(|row| row[4].as_f64().unwrap()).collect();
    assert!(s.windows(2).all(|w| w[0] > w[1]), "{s:?}");
}

#[test]
fn units_engine_rungs_are_on_the_sheet() {
    // MP31 (for ED1a): the units engine reads every factor from the sheet.
    let r = Reference::base();
    for id in [
        "min",
        "kyr",
        "r_moon",
        "m_moon",
        "ocean_earth",
        "tonne",
        "litre",
        "m3",
        "km3",
        "m2",
        "km2",
        "s_earth",
        "arcmin",
        "percent",
        "ppm",
        "tnt_tonne",
        "mi",
        "ft",
        "lb",
        "degf",
        "psi",
        "mph",
        "lb_ft3",
        "ft3",
        "gal",
        "sq_mi",
    ] {
        assert!(r.row("units", id).is_some(), "{id}");
    }
}

#[test]
fn liquid_water_absorbs_least_in_the_blue() {
    // MP32: pure water's absorption (Pope and Fry 1997; Hale and Querry 1973)
    // is least near 420 nm and climbs steeply into the red and infrared,
    // which is why deep water looks blue.
    let r = Reference::base();
    let t = r
        .row("substances", "h2o")
        .and_then(|x| x.get("optical"))
        .and_then(|o| o.get("absorption_liquid"))
        .unwrap();
    let col = |k: &str| -> Vec<f64> {
        let v = t.get(k).unwrap();
        let a = v.get("v").unwrap_or(v);
        a.as_array()
            .unwrap()
            .iter()
            .map(|x| x.as_f64().unwrap())
            .collect()
    };
    let lam = col("lambda_nm");
    let alpha = col("alpha");
    assert_eq!(lam.len(), alpha.len());
    let i_min = (0..alpha.len())
        .min_by(|&a, &b| alpha[a].total_cmp(&alpha[b]))
        .unwrap();
    assert_eq!(lam[i_min], 420.0);
    let at = |nm: f64| alpha[lam.iter().position(|&l| l == nm).unwrap()];
    assert!(at(700.0) > 100.0 * at(420.0));
    assert!(at(2000.0) > at(1000.0));
}

#[test]
fn sea_liquids_carry_density_viscosity_and_surface_tension() {
    // MP32 part 2: every sea liquid has its boiling-curve table; water at 0 C
    // is near 1000 kg/m3, 1.8 mPa s and 76 mN/m, and Titan's methane at its
    // triple point is lighter and far runnier than water.
    let r = Reference::base();
    let first = |id: &str| -> Vec<f64> {
        let t = r
            .row("substances", id)
            .and_then(|x| x.get("phases"))
            .and_then(|p| p.get("saturated_liquid"))
            .unwrap_or_else(|| panic!("{id} has no saturated_liquid"));
        t.get("rows").unwrap().as_array().unwrap()[0]
            .as_array()
            .unwrap()
            .iter()
            .map(|x| x.as_f64().unwrap())
            .collect()
    };
    for id in [
        "h2o", "ch4", "c2h6", "nh3", "n2", "he", "co2", "ar", "c3h8", "so2",
    ] {
        assert_eq!(first(id).len(), 5, "{id}");
    }
    let w = first("h2o");
    assert!(
        (w[2] - 1000.0).abs() < 1.0
            && (w[3] - 1.79e-3).abs() < 2e-5
            && (w[4] - 0.0757).abs() < 2e-4
    );
    // Sulphur dioxide's frost curve and its liquid's meet at the triple point, and it boils near 263 K at one bar.
    let so2 = r.row("substances", "so2").unwrap()["phases"]
        .as_object()
        .unwrap();
    let meet = sublimation_pa(so2, 197.7).unwrap() / first("so2")[1];
    assert!((meet - 1.0).abs() < 0.05, "{meet}");
    let m = first("ch4");
    assert!(m[2] < 0.5 * w[2] && m[3] < 0.2 * w[3] && m[4] < 0.3 * w[4]);
}

#[test]
fn tholin_absorbs_blue_more_than_red() {
    // MP33: Khare et al. 1984 tholin; k falls from the ultraviolet to the
    // near infrared, which is why Titan's haze is orange.
    let r = Reference::base();
    let t = r
        .row("mixtures", "titan-tholin")
        .and_then(|x| x.get("optical"))
        .and_then(|o| o.get("refractive_index"))
        .unwrap();
    let col = |k: &str| -> Vec<f64> {
        t.get(k)
            .unwrap()
            .as_array()
            .unwrap()
            .iter()
            .map(|x| x.as_f64().unwrap())
            .collect()
    };
    let (lam, n, k) = (col("lambda_nm"), col("n"), col("k"));
    assert!(lam.len() == n.len() && n.len() == k.len());
    let at = |nm: f64| {
        let i = (0..lam.len())
            .min_by(|&a, &b| (lam[a] - nm).abs().total_cmp(&(lam[b] - nm).abs()))
            .unwrap();
        k[i]
    };
    assert!(at(440.0) > at(690.0) && at(690.0) > at(1000.0));
    assert!(n.iter().all(|&x| (1.5..1.8).contains(&x)));
}

#[test]
fn mars_dust_simulants_are_on_the_sheet() {
    // MP34: Martikainen et al. 2023 k for three Mars simulants, 250 to 2000 nm.
    let r = Reference::base();
    for id in ["jsc-mars-1", "mms-2", "mgs-1"] {
        let t = r
            .row("mixtures", id)
            .and_then(|x| x.get("optical"))
            .and_then(|o| o.get("refractive_index"))
            .unwrap_or_else(|| panic!("{id}"));
        let n = |k: &str| t.get(k).unwrap().as_array().unwrap().len();
        assert!(n("lambda_nm") == 15 && n("n") == 15 && n("k") == 15, "{id}");
    }
}

#[test]
fn troilite_and_the_outer_ices_are_on_the_sheet() {
    // MP34: troilite FeS n,k on two axes (Kranhold 2026); the visible real
    // index of methane ice (1.32) and nitrogen ice (1.23).
    let r = Reference::base();
    let o = r
        .row("mixtures", "troilite")
        .and_then(|x| x.get("optical"))
        .unwrap();
    for k in ["refractive_index", "refractive_index_ez"] {
        let t = o.get(k).unwrap();
        let k_col = t.get("k").unwrap().as_array().unwrap();
        assert!(k_col.iter().all(|x| x.as_f64().unwrap() > 1.0), "{k}");
    }
    let n = |id: &str| {
        num(r
            .row("substances", id)
            .and_then(|x| x.get("optical"))
            .and_then(|o| o.get("n_solid")))
        .unwrap()
    };
    assert!((n("ch4") - 1.32).abs() < 1e-9 && (n("n2") - 1.23).abs() < 1e-9);
}

#[test]
fn hematite_absorbs_blue_and_passes_red() {
    // MP34: the red of rust is k falling tenfold from 450 to 700 nm (Sokolik and Toon 1999).
    let r = Reference::base();
    let t = r
        .row("mixtures", "hematite")
        .and_then(|x| x.get("optical"))
        .and_then(|o| o.get("refractive_index"))
        .unwrap();
    let col = |c: &str| -> Vec<f64> {
        t.get(c)
            .unwrap()
            .as_array()
            .unwrap()
            .iter()
            .map(|x| x.as_f64().unwrap())
            .collect()
    };
    let (lam, k) = (col("lambda_nm"), col("k"));
    let at = |nm: f64| k[lam.iter().position(|x| (*x - nm).abs() < 1e-9).unwrap()];
    assert!(at(450.0) > 10.0 * at(700.0));
}

#[test]
fn water_ice_is_clearest_in_the_blue() {
    // MP34: Warren and Brandt 2008, ice Ih at 266 K; k rises from blue to red,
    // which is why thick glacier ice looks blue.
    let r = Reference::base();
    let t = r
        .row("substances", "h2o")
        .and_then(|x| x.get("optical"))
        .and_then(|o| o.get("refractive_index_solid"))
        .unwrap();
    let col = |c: &str| -> Vec<f64> {
        t.get(c)
            .unwrap()
            .as_array()
            .unwrap()
            .iter()
            .map(|x| x.as_f64().unwrap())
            .collect()
    };
    let (lam, k) = (col("lambda_nm"), col("k"));
    let at = |nm: f64| k[lam.iter().position(|x| (*x - nm).abs() < 1e-9).unwrap()];
    assert!(at(700.0) > 100.0 * at(450.0));
}

#[test]
fn rock_minerals_order_by_darkness() {
    // MP34: at 550 nm magnetite (k about 1) is black, limonite and basalt far clearer.
    let r = Reference::base();
    let k_near = |id: &str, nm: f64| {
        let t = r
            .row("mixtures", id)
            .and_then(|x| x.get("optical"))
            .and_then(|o| o.get("refractive_index"))
            .unwrap();
        let col = |c: &str| -> Vec<f64> {
            t.get(c)
                .unwrap()
                .as_array()
                .unwrap()
                .iter()
                .map(|x| x.as_f64().unwrap())
                .collect()
        };
        let (lam, k) = (col("lambda_nm"), col("k"));
        let mut best = 0;
        for i in 0..lam.len() {
            if (lam[i] - nm).abs() < (lam[best] - nm).abs() {
                best = i;
            }
        }
        k[best]
    };
    assert!(k_near("magnetite", 550.0) > 100.0 * k_near("limonite", 550.0));
    assert!(k_near("limonite", 450.0) > 5.0 * k_near("limonite", 700.0));
    assert!(k_near("basalt", 550.0) < 0.01);
}

#[test]
fn water_scatters_blue_more_than_green() {
    // W-sea2: Morel and Prieur 1977, pure-water scattering, and its law.
    let r = Reference::base();
    let t = r
        .row("substances", "h2o")
        .and_then(|x| x.get("optical"))
        .and_then(|o| o.get("scattering_liquid"))
        .unwrap();
    let b: Vec<f64> = t
        .get("b")
        .and_then(|b| b.get("v"))
        .and_then(|v| v.as_array())
        .unwrap()
        .iter()
        .map(|x| x.as_f64().unwrap())
        .collect();
    assert!(b[0] > 2.0 * b[1]);
    assert!((num(t.get("backscatter_share")).unwrap() - 0.5).abs() < 1e-12);
    assert!(num(t.get("exponent")).unwrap() < -4.0);
}

#[test]
fn helium_has_a_lambda_point_below_its_critical_point() {
    // The helium-sea test: superfluid below the lambda point, no sea above the critical point.
    let r = Reference::base();
    let ph = r
        .row("substances", "he")
        .and_then(|x| x.get("phases"))
        .unwrap();
    let lam = num(ph.get("lambda_point_k")).unwrap();
    let crit = num(ph.get("critical_point_k")).unwrap();
    assert!(lam > 2.0 && lam < 2.3 && crit > 5.0 && crit < 5.5);
    assert!(num(ph.get("critical_point_pa")).unwrap() > num(ph.get("lambda_point_pa")).unwrap());
}

#[test]
fn every_light_line_names_matter_on_the_sheet() {
    // base-light's lines and aurora sources carry `matter`, an element or
    // substance id; a typo would leave a card's "Light it gives off" empty.
    let s = std::fs::read_to_string(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../packs/base-light/pack.json"
    ))
    .unwrap();
    let light: J = serde_json::from_str(&s).unwrap();
    let r = Reference::base();
    let mut seen = 0;
    fn walk(v: &J, out: &mut Vec<String>) {
        match v {
            J::Object(m) => {
                for (k, x) in m {
                    if k == "matter" {
                        if let Some(id) = x.as_str() {
                            out.push(id.to_string());
                        }
                    }
                    walk(x, out);
                }
            }
            J::Array(a) => a.iter().for_each(|x| walk(x, out)),
            _ => {}
        }
    }
    let mut ids = Vec::new();
    walk(&light, &mut ids);
    for id in &ids {
        let known = r.row("elements", id).is_some() || r.row("substances", id).is_some();
        assert!(
            known,
            "base-light names matter {id:?}, which is not on the sheet"
        );
        seen += 1;
    }
    assert!(seen > 10, "base-light should name its matter on every line");
}

#[test]
fn fresh_moon_dust_is_brighter_than_mature() {
    // Space weathering darkens lunar soil: immature 12030 against mature 10084
    // (LSCC, Taylor et al. 2001); every row says its maturity.
    let r = Reference::base();
    let refl = |id: &str| {
        r.row("mixtures", id)
            .and_then(|x| x.get("optical"))
            .and_then(|o| o.get("reflectance"))
            .unwrap()
            .clone()
    };
    let at = |t: &J, nm: f64| {
        let lam = t.get("lambda_nm").unwrap().as_array().unwrap();
        let i = lam
            .iter()
            .position(|x| (x.as_f64().unwrap() - nm).abs() < 1e-9)
            .unwrap();
        t.get("r").unwrap().as_array().unwrap()[i].as_f64().unwrap()
    };
    let (fresh, old) = (
        refl("lunar-soil-immature-mare"),
        refl("lunar-soil-mature-mare"),
    );
    assert!(at(&fresh, 550.0) > 2.0 * at(&old, 550.0));
    assert!(
        at(&old, 700.0) > at(&old, 450.0),
        "mature soil is red-sloped"
    );
    for id in [
        "lunar-soil-mature-highland",
        "lunar-soil-mature-mare",
        "lunar-soil-submature-mare",
        "lunar-soil-immature-mare",
    ] {
        assert!(
            refl(id).get("maturity").and_then(|m| m.as_str()).is_some(),
            "{id}"
        );
    }
}

#[test]
fn coarse_water_ice_is_darker_than_fine() {
    // MP37: measured reflectance of pure ice grains at 100 K (Stephan et al.
    // 2021): light travels further inside big grains, so ~680 micron ice is
    // darker than ~70 micron ice at every band, and fine ice is near white.
    let r = Reference::base();
    let refl = |id: &str| {
        let t = r
            .row("mixtures", id)
            .and_then(|x| x.get("optical"))
            .and_then(|o| o.get("reflectance"))
            .unwrap();
        let col = |k: &str| -> Vec<f64> {
            t.get(k)
                .unwrap()
                .as_array()
                .unwrap()
                .iter()
                .map(|x| x.as_f64().unwrap())
                .collect()
        };
        (col("lambda_nm"), col("r"))
    };
    let (lf, fine) = refl("water-ice-fine");
    let (lc, coarse) = refl("water-ice-coarse");
    assert_eq!(lf, lc);
    assert!(lf[0] <= 450.0 && *lf.last().unwrap() >= 900.0);
    for (f, c) in fine.iter().zip(&coarse) {
        assert!(c < f);
    }
    let i550 = lf.iter().position(|x| (x - 550.0).abs() < 1e-9).unwrap();
    assert!(fine[i550] > 0.95 && coarse[i550] < 0.85);
}
