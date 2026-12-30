//! The G0 golden scenario: the Sun's neighbourhood now, a 16 pc leaf,
//! resolved to its systems. Used by the tests and the browser harness.

use crate::{form_patch, PatchModel, Site, SystemBirth};
use sse_chronicle::Chronicle;
use sse_core::{Address, ContentHash, Seed};

pub fn seed() -> Seed {
    Seed::from_text("g0")
}
/// The shipped cosmology's present, Gyr after the origin, for the fixtures
/// built on the shipped universe.
pub fn shipped_now_gyr() -> f64 {
    CosmologyPack::from_packs(&[base_cosmology_pack()])
        .map(|c| c.params.now_gyr)
        .expect("base cosmology states its present")
}

pub fn address() -> Address {
    "u:g0/patch:9:solar".parse().expect("valid address")
}

/// The envelope fixture formation stages read: the solar patch envelope and
/// its cohort envelopes, as JSON.
pub fn fixture() -> serde_json::Value {
    let model = PatchModel::milky_way_like(shipped_now_gyr());
    let mut c = Chronicle::new();
    let f = form_patch(&mut c, &seed(), &model, address(), &Site::solar(&model)).expect("forms");
    serde_json::json!({
        "about": "G0 envelope fixture: the default Milky-Way-like patch at the Sun's radius now (16 pc leaf), its conditions, and its cohort envelopes. Regenerate with SSE_BLESS=1 cargo test -p sse-cosmos.",
        "seed": "g0",
        "conditions": f.conditions,
        "patch": f.envelope,
        "cohorts": f.cohorts.iter().map(|(_, e)| e).collect::<Vec<_>>(),
    })
}

pub fn golden() -> serde_json::Value {
    let model = PatchModel::milky_way_like(shipped_now_gyr());
    let mut c = Chronicle::new();
    let f = form_patch(&mut c, &seed(), &model, address(), &Site::solar(&model)).expect("forms");
    let births: Vec<SystemBirth> = f
        .systems
        .iter()
        .map(|(a, r)| SystemBirth::from_facts(a, &r.facts).expect("typed"))
        .collect();
    let cond = serde_json::to_string(&f.conditions).expect("json");
    serde_json::json!({
        "systems": births.len(),
        "events": c.len(),
        "state": c.state_at(f.envelope.epoch).hash().hex(),
        "births_digest": ContentHash::of(&serde_json::to_string(&births).expect("json")).expect("hash").hex(),
        "conditions_digest": ContentHash::of(&cond).expect("hash").hex(),
    })
}

// ---- G1: cosmology, epochs and the web ----

use crate::cosmology::{Cosmology, Params};
use crate::epochs::{self, EpochParams};
use crate::web::{Cache, Web, WebParams};
use serde::{Deserialize, Serialize};
use sse_pack::PackManifest;

/// The cosmology pack's settings (`provides.other.cosmology`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct CosmologyPack {
    pub params: Params,
    /// The universe's present, whole seconds from the origin (time design
    /// ruling 12A.1): the one zero point every date is read against. Set
    /// from `params.present_s`; `params.now_gyr` is this divided.
    #[serde(default)]
    pub present_s: i64,
    pub web: WebParams,
    pub epochs: EpochParams,
    #[serde(default)]
    pub haloes: crate::haloes::HaloParams,
    /// DM3: the matter ledger.
    #[serde(default)]
    pub ledger: crate::ledger::LedgerParams,
    #[serde(default)]
    pub galaxy: crate::galaxy::GalaxyParams,
    #[serde(default)]
    pub rings: crate::rings::RingParams,
    #[serde(default)]
    pub envelope: crate::envelope::EnvelopeParams,
    #[serde(default)]
    pub green: crate::envelope::GreenParams,
    #[serde(default)]
    pub stars: crate::stars::StarParams,
    #[serde(default)]
    pub events: crate::events::EventParams,
    #[serde(default)]
    pub nucleus: crate::nucleus::NucleusParams,
    /// Y2: the sky draw.
    #[serde(default)]
    pub sky: crate::sky::SkyParams,
    #[serde(default)]
    pub origin: crate::origin::OriginParams,
    /// V9w: which galaxies light the web cube.
    #[serde(default)]
    pub web_light: crate::web_light::WebLightParams,
    /// GZ12: what the universe's home galaxy should be like.
    #[serde(default)]
    pub home: crate::home::HomeWish,
    /// GZ13: how an authored system's star slot is looked for.
    #[serde(default)]
    pub slot: crate::slot::SlotParams,
}

/// A whole number of seconds from a pack value: an integer, a double with
/// no fraction (a pack number is read as its nearest double first, TP4b), or
/// digits.
fn whole_seconds(v: &serde_json::Value) -> Option<i64> {
    v.as_i64()
        .or_else(|| {
            v.as_f64()
                .filter(|x| x.fract() == 0.0 && x.abs() < 9.2e18)
                .map(|x| x as i64)
        })
        .or_else(|| v.as_str().and_then(|t| t.parse().ok()))
}

/// The pack fields that moved to the sheet, with the sheet's id for each.
const SHEET_FIELDS: [(&str, &str); 7] = [
    ("h0", "H0"),
    ("omega_m", "Omega_m"),
    ("omega_b", "Omega_b"),
    ("sigma8", "sigma8"),
    ("n_s", "n_s"),
    ("t_cmb", "T_cmb"),
    ("n_eff", "N_eff"),
];

impl CosmologyPack {
    pub fn from_packs(stack: &[PackManifest]) -> Result<Self, String> {
        let v = stack
            .iter()
            .rev()
            .find_map(|p| p.provides.other.get("cosmology"))
            .ok_or("no pack provides cosmology")?;
        let mut json = sse_reference::refs::with_sheet(stack, v)
            .map_err(|e| format!("cosmology settings: {e}"))?;
        // DM1: the measured parameters live on the master data sheet's
        // Cosmos group and arrive through the constants handle. A pack that
        // still sets one is told where it went.
        // Time design ruling 12A.1: the present is stated once, to the
        // second, as `present_s`; the cosmology reads it as Gyr by dividing.
        let mut present_s = None;
        if let Some(p) = json.get_mut("params").and_then(|p| p.as_object_mut()) {
            let moved: Vec<&str> = SHEET_FIELDS
                .iter()
                .filter(|(k, _)| p.contains_key(*k))
                .map(|(_, id)| *id)
                .collect();
            if !moved.is_empty() {
                return Err(format!(
                    "cosmology settings: {} moved to the master data sheet's Cosmos group (provides.reference.constants); set them there",
                    moved.join(", ")
                ));
            }
            if p.contains_key("now_gyr") {
                return Err("cosmology settings: now_gyr is no longer set; the present is params.present_s, whole seconds from the origin (time design 12A.1)".into());
            }
            present_s = p.get("present_s").and_then(whole_seconds);
        }
        let present_s = present_s.ok_or(
            "cosmology settings: params.present_s (whole seconds from the origin) is missing",
        )?;
        let now_gyr = present_s as f64 / sse_core::sheet::YR_JULIAN / 1.0e9;
        if let Some(o) = json.as_object_mut() {
            o.insert(
                "params".into(),
                serde_json::to_value(Params::from_cosmos(&sse_core::constants::cosmos(), now_gyr))
                    .map_err(|e| format!("cosmology settings: {e}"))?,
            );
            o.insert("present_s".into(), present_s.into());
        }
        let mut pack: Self =
            serde_json::from_value(json).map_err(|e| format!("cosmology settings: {e}"))?;
        for x in &pack.haloes.fixed {
            x.check()
                .map_err(|e| format!("cosmology settings: fixed halo {}: {e}", x.key))?;
        }
        // The Sun's place goes round with the star grid (`slot::suns_place`).
        let ages = present_s as f64 / sse_core::sheet::YR_JULIAN / 1.0e6;
        let turn = pack.stars.cell_rotation_kms_kpc * crate::patch::KMS_PC_MYR / 1000.0 * ages;
        for x in &mut pack.haloes.fixed {
            x.past.sun_rad = turn;
        }
        Ok(pack)
    }
}

/// The cosmology settings through the settings door (SD4; key `cosmology`,
/// floor base-cosmology).
impl sse_physics::Settings for CosmologyPack {
    const KEY: &'static str = "cosmology";
    fn from_stack(stack: &[PackManifest]) -> Result<Self, String> {
        Self::from_packs(stack)
    }
}

pub fn base_cosmology_pack() -> PackManifest {
    PackManifest::from_json(sse_builtin::text("packs/base-cosmology/pack.json"))
        .expect("base cosmology pack")
}

/// The shipped pack's own cooling curve, read once.
// plumbing: reads a table once.
pub fn cooling_curve() -> crate::landing::CoolingCurve {
    static SHIPPED: std::sync::OnceLock<crate::landing::CoolingCurve> = std::sync::OnceLock::new();
    let read = || {
        let text = sse_builtin::text("packs/base-cosmology/pack.json");
        let pack: serde_json::Value = serde_json::from_str(text).expect("the pack reads");
        let galaxy = &pack["provides"]["other"]["cosmology"]["galaxy"];
        serde_json::from_value(galaxy["cooling_curve"].clone())
            .unwrap_or_else(|e| panic!("cooling curve: {e}"))
    };
    SHIPPED.get_or_init(read).clone()
}

/// G1 golden: the cosmology's key numbers, its epochs, a digest of the
/// sigma(M) table, a foam slice and T-web counts, identical on every device.
pub fn cosmology_golden() -> serde_json::Value {
    let cp = CosmologyPack::from_packs(&[base_cosmology_pack()]).expect("settings");
    let c = Cosmology::new(cp.params.clone());
    let ep = epochs::epochs(&c, &cp.epochs);
    let u = Address::universe("g1").expect("address");
    let web = Web::new(
        &c,
        WebParams {
            octaves: 5,
            ..cp.web.clone()
        },
        &Seed::from_text("g1"),
        &u,
    )
    .expect("web");
    let slice = web.slice(&c, 1.0, [0.0; 3], 128.0, 12, 4);
    let mut cache = Cache::default();
    let mut counts = [0u32; 4];
    for i in 0..200 {
        let x = [
            f64::from(i) * 7.3,
            f64::from(i % 17) * 11.1,
            f64::from(i % 5) * 3.7,
        ];
        counts[web.environment(&mut cache, x, 3, 1.0) as usize] += 1;
    }
    let mut ch = Chronicle::new();
    epochs::record(&mut ch, &u, &ep).expect("epochs");
    let hex = |v: &dyn erased::Json| ContentHash::of(&v.json()).expect("hash").hex();
    serde_json::json!({
        "age_gyr": c.age_gyr(),
        "omega_r": c.omega_r,
        "epochs": ep.iter().map(|e| serde_json::json!([e.id, e.log10_yr, e.z])).collect::<Vec<_>>(),
        "sigma_table": hex(&c.sigma_table),
        "slice": hex(&slice),
        "t_web_counts": counts,
        "chronicle_head": ch.head().hex(),
    })
}

mod erased {
    pub trait Json {
        fn json(&self) -> String;
    }
    impl<T: serde::Serialize> Json for T {
        fn json(&self) -> String {
            serde_json::to_string(self).expect("json")
        }
    }
}

/// G2 golden: two cells' halo catalogues (digests, counts, masses) and their
/// merger events, identical on every device.
pub fn haloes_golden() -> serde_json::Value {
    let cp = CosmologyPack::from_packs(&[base_cosmology_pack()]).expect("settings");
    let c = Cosmology::new(cp.params.clone());
    let u = Address::universe("g2").expect("address");
    let web = Web::new(&c, cp.web.clone(), &Seed::from_text("g2"), &u).expect("web");
    let hs = crate::haloes::Haloes {
        cosmo: &c,
        web: &web,
        params: crate::haloes::HaloParams {
            min_mass: 1.0e11,
            ..cp.haloes.clone()
        },
        seed: Seed::from_text("g2"),
        universe: u,
    };
    let mut ch = Chronicle::new();
    let cells: Vec<serde_json::Value> = [[0, 0, 0], [3, -2, 1]]
        .iter()
        .map(|i| {
            let cell = hs.cell(*i);
            hs.record(&mut ch, &cell).expect("record");
            serde_json::json!({
                "address": cell.address,
                "delta_l": cell.delta_l,
                "haloes": cell.haloes.len(),
                "halo_mass": cell.halo_mass,
                "mergers": cell.haloes.iter().map(|h| h.mergers.len()).sum::<usize>(),
                "digest": ContentHash::of(&serde_json::to_string(&cell).expect("json")).expect("hash").hex(),
            })
        })
        .collect();
    serde_json::json!({ "cells": cells, "chronicle_head": ch.head().hex() })
}

/// G3 golden: a Milky-Way-like galaxy in a median 1e12 halo and its rings,
/// plus a dwarf and a group galaxy: present numbers and digests of the full
/// histories, and the chronicle head after its active-nucleus events.
pub fn galaxy_golden() -> serde_json::Value {
    let cp = CosmologyPack::from_packs(&[base_cosmology_pack()]).expect("settings");
    let c = Cosmology::new(cp.params.clone());
    let u = Address::universe("g3").expect("address");
    let web = Web::new(
        &c,
        WebParams {
            octaves: 4,
            ..cp.web.clone()
        },
        &Seed::from_text("g3"),
        &u,
    )
    .expect("web");
    let hs = crate::haloes::Haloes {
        cosmo: &c,
        web: &web,
        params: cp.haloes.clone(),
        seed: Seed::from_text("g3"),
        universe: u,
    };
    let mut ch = Chronicle::new();
    let gals: Vec<serde_json::Value> = [("dwarf", 1.0e11), ("milky-way-like", 1.0e12), ("group", 1.0e13)]
        .iter()
        .map(|(key, mass)| {
            let h = hs.median(*mass, key);
            let g = crate::galaxy::evolve(&c, &cp.galaxy, &h);
            crate::galaxy::record(&mut ch, &g).expect("record");
            let addr: Address = h.address.parse().expect("address");
            let d = crate::rings::evolve(&g, &cp.galaxy, &cp.rings, Seed::from_text("g3"), &addr);
            let r8 = d.ring_at(8.2 * g.now.disc_kpc / 2.6);
            serde_json::json!({
                "halo": h.address,
                "morphology": g.morphology,
                "stars": g.now.stars,
                "sfr": g.now.sfr,
                "z_gas": g.now.z_gas,
                "black_hole": g.now.black_hole,
                "disc_kpc": g.now.disc_kpc,
                "solar_ring_feh": r8.abundance(crate::rings::FE),
                "core_collapse_per_century": d.core_collapse_rate() * 100.0,
                "ia_per_century": d.ia_rate() * 100.0,
                "galaxy_digest": ContentHash::of(&serde_json::to_string(&g).expect("json")).expect("hash").hex(),
                "rings_digest": ContentHash::of(&serde_json::to_string(&d).expect("json")).expect("hash").hex(),
            })
        })
        .collect();
    serde_json::json!({ "galaxies": gals, "chronicle_head": ch.head().hex() })
}

/// G4 golden: the Milky-Way-like galaxy's envelope at a few places and times,
/// its green band through time, outcome-first finds, and the derived patch model.
pub fn envelope_golden() -> serde_json::Value {
    use crate::envelope::{GalaxyEnvelope, Place};
    let cp = CosmologyPack::from_packs(&[base_cosmology_pack()]).expect("settings");
    let c = Cosmology::new(cp.params.clone());
    let u = Address::universe("g3").expect("address");
    let web = Web::new(
        &c,
        WebParams {
            octaves: 4,
            ..cp.web.clone()
        },
        &Seed::from_text("g3"),
        &u,
    )
    .expect("web");
    let hs = crate::haloes::Haloes {
        cosmo: &c,
        web: &web,
        params: cp.haloes.clone(),
        seed: Seed::from_text("g3"),
        universe: u,
    };
    let h = hs.median(1.0e12, "milky-way-like");
    let g = crate::galaxy::evolve(&c, &cp.galaxy, &h);
    let addr: Address = h.address.parse().expect("address");
    let d = crate::rings::evolve(&g, &cp.galaxy, &cp.rings, Seed::from_text("g3"), &addr);
    let e = GalaxyEnvelope {
        galaxy: &g,
        disc: &d,
        params: cp.envelope.clone(),
        seed: Seed::from_text("g4"),
        address: addr,
        remains: Default::default(),
        texture: Default::default(),
        arms: Default::default(),
        layers: Default::default(),
    };
    let r0 = e.sun_radius_kpc();
    let places: Vec<serde_json::Value> = [
        (0.5, 0.0, 0.0, 13.8),
        (1.0, 1.0, 20.0, 13.8),
        (1.0, 2.5, 300.0, 9.0),
        (1.6, 4.0, -50.0, 13.8),
    ]
    .iter()
    .map(|(f, phi, z, t)| {
        let l = e.local(
            Place {
                r_kpc: r0 * f,
                phi: *phi,
                z_pc: *z,
                t_gyr: *t,
            },
            &cp.green,
        );
        let gr = e.green(&l, &cp.green);
        serde_json::json!({ "local": l, "green": gr })
    })
    .collect();
    let bands: Vec<serde_json::Value> = [4.0, 6.0, 8.0, 10.0, 12.0, 13.8]
        .iter()
        .map(|t| serde_json::json!({ "t_gyr": t, "habitable": e.green_band(*t, &cp.green, false, 0.25), "complex": e.green_band(*t, &cp.green, true, 0.25) }))
        .collect();
    let found: Vec<serde_json::Value> = e
        .find_green(13.8, &cp.green, 3)
        .iter()
        .map(|(l, _)| serde_json::json!(l.place))
        .collect();
    let pm = e.patch_model(&crate::PatchModel::milky_way_like(shipped_now_gyr()));
    serde_json::json!({
        "places": places,
        "bands": bands,
        "found": found,
        "patch_model": { "feh_now_at_sun": pm.enrichment.feh_now_at_sun, "gradient": pm.enrichment.gradient_dex_per_kpc, "tau_gyr": pm.enrichment.tau_gyr, "sun_radius_kpc": pm.sun_radius_kpc },
    })
}

/// G5 golden: the cell holding the Sun's place now and in the frame before,
/// with one promoted system read at three times.
pub fn stars_golden() -> serde_json::Value {
    let cp = CosmologyPack::from_packs(&[base_cosmology_pack()]).expect("settings");
    let c = Cosmology::new(cp.params.clone());
    let u = Address::universe("g3").expect("address");
    let web = Web::new(
        &c,
        WebParams {
            octaves: 4,
            ..cp.web.clone()
        },
        &Seed::from_text("g3"),
        &u,
    )
    .expect("web");
    let hs = crate::haloes::Haloes {
        cosmo: &c,
        web: &web,
        params: cp.haloes.clone(),
        seed: Seed::from_text("g3"),
        universe: u,
    };
    let h = hs.median(1.0e12, "milky-way-like");
    let g = crate::galaxy::evolve(&c, &cp.galaxy, &h);
    let addr: Address = h.address.parse().expect("address");
    let d = crate::rings::evolve(&g, &cp.galaxy, &cp.rings, Seed::from_text("g3"), &addr);
    let e = crate::envelope::GalaxyEnvelope {
        galaxy: &g,
        disc: &d,
        params: cp.envelope.clone(),
        seed: Seed::from_text("g4"),
        address: addr,
        remains: Default::default(),
        texture: Default::default(),
        arms: Default::default(),
        layers: Default::default(),
    };
    let st = crate::stars::Stars {
        env: &e,
        green: cp.green.clone(),
        params: cp.stars.clone(),
        seed: Seed::from_text("g5"),
        galaxy: Address::universe("g5").expect("address"),
    };
    let now = st.frame_of(13_800.0);
    let t = now as f64 * cp.stars.frame_myr;
    let sun = st.from_grid([e.sun_radius_kpc() * 1000.0, 0.0, 0.0], t);
    let cell = st.cell_at(sun, t);
    let a = st.cell(cell, now, &[]).expect("cell");
    let b = st.cell(cell, now - 1, &[]).expect("cell");
    let pin = st.promote(&a[0]);
    let reads: Vec<serde_json::Value> = [t - 2000.0, t, t + 500.0]
        .iter()
        .map(|x| serde_json::json!(st.at(&pin, *x)))
        .collect();
    serde_json::json!({
        "cell": cell,
        "now": { "count": a.len(), "digest": sse_core::ContentHash::of(&a).expect("hash").hex() },
        "before": { "count": b.len(), "digest": sse_core::ContentHash::of(&b).expect("hash").hex() },
        "pin": pin,
        "reads": reads,
        "birth": st.birth(&pin),
    })
}

/// The G6 "ink a merger" manifest (`tests/fixtures/cosmos/ink-a-merger.json`).
pub fn ink_a_merger() -> crate::events::Manifest {
    sse_core::json::from_text(sse_builtin::text("tests/fixtures/cosmos/ink-a-merger.json"))
        .expect("manifest")
}

/// G6 golden: the "ink a merger" scenario's report.
pub fn galaxy_events_golden() -> serde_json::Value {
    let cp = CosmologyPack::from_packs(&[base_cosmology_pack()]).expect("settings");
    crate::events::run_manifest(&cp, &ink_a_merger()).expect("scenario runs")
}

/// Nuclei golden: the black holes of the G3 dwarf, Milky-Way-like and group
/// galaxies, their light today and at their brightest, mergers, a window of
/// tidal disruptions and digests of the full nuclei.
pub fn nucleus_golden() -> serde_json::Value {
    let cp = CosmologyPack::from_packs(&[base_cosmology_pack()]).expect("settings");
    let c = Cosmology::new(cp.params.clone());
    let u = Address::universe("g3").expect("address");
    let web = Web::new(
        &c,
        WebParams {
            octaves: 4,
            ..cp.web.clone()
        },
        &Seed::from_text("g3"),
        &u,
    )
    .expect("web");
    let hs = crate::haloes::Haloes {
        cosmo: &c,
        web: &web,
        params: cp.haloes.clone(),
        seed: Seed::from_text("g3"),
        universe: u,
    };
    let np = &cp.nucleus;
    let nuclei: Vec<serde_json::Value> = [("dwarf", 1.0e11), ("milky-way-like", 1.0e12), ("group", 1.0e13)]
        .iter()
        .map(|(key, mass)| {
            let h = hs.median(*mass, key);
            let g = crate::galaxy::evolve(&c, &cp.galaxy, &h);
            let n = crate::nucleus::nucleus(&c, &cp.galaxy, np, &h, &g, &[], Seed::from_text("g3"));
            let brightest = n
                .history
                .iter()
                .fold(&n.now, |b, p| if p.luminosity_w > b.luminosity_w { p } else { b });
            let tdes = crate::nucleus::tidal_disruptions(&n, np, Seed::from_text("g3"), 13.0, 13.01);
            serde_json::json!({
                "address": n.address,
                "seed": n.seed.channel,
                "mass_msun": n.now.mass_msun,
                "class": n.now.class.name(),
                "eddington_ratio": n.now.eddington_ratio,
                "luminosity_w": n.now.luminosity_w,
                "brightest_gyr": brightest.t_gyr,
                "brightest_w": brightest.luminosity_w,
                "episodes": n.episodes.len(),
                "mergers": n.mergers.len(),
                "radio_loud": n.radio_loud,
                "tde_rate_per_yr": n.tde_rate_per_yr,
                "tdes_13_to_13_01_gyr": tdes.len(),
                "digest": ContentHash::of(&serde_json::to_string(&n).expect("json")).expect("hash").hex(),
            })
        })
        .collect();
    serde_json::json!({ "nuclei": nuclei })
}
