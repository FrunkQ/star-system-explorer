//! `galaxy_chart` and `web_slice`: the cosmos suite (G1 to G4) read through
//! the kernel for the galaxy chart (U6) and the foam and cluster maps (V9).
//! Read only: nothing is written to the chronicle. Every number comes from
//! sse-cosmos's own functions with the open universe's seed; this file only
//! picks what a chart needs and shapes it.

use crate::err;
use crate::protocol::Response;
use sse_core::order::Order as _;
use sse_core::{math as m, Address, Seed};
use sse_cosmos::cosmology::Cosmology;
use sse_cosmos::cosmology::Params;
use sse_cosmos::envelope::{GalaxyEnvelope, Place};
use sse_cosmos::haloes::Haloes;
use sse_cosmos::rings::{self, GROUPS};
use sse_cosmos::scenario::CosmologyPack;
use sse_cosmos::web::{Web, WebParams};

/// The named haloes a GM can chart before a universe has its own galaxy list:
/// the median halo of each mass, as G3's golden uses them.
pub const HALOES: [(&str, f64); 3] = [
    ("dwarf", 1.0e11),
    ("milky-way-like", 1.0e12),
    ("group", 1.0e13),
];

/// The cosmology's present, Gyr after the origin: `present_s` divided.
pub(crate) fn now_gyr() -> Result<f64, Response> {
    Ok(settings()?.params.now_gyr)
}

/// The present on a galaxy's own line, seconds (what `with_stars` hands out, with
/// no galaxy grown to ask): the end of its last whole step, a few million
/// years short of the calendar's. Star paths are read on this line.
pub(crate) fn galaxy_now_s() -> Result<f64, Response> {
    let cp = settings()?;
    let now = sse_cosmos::galaxy::grown_to(&cosmology(&cp.params), &cp.galaxy) * 1000.0;
    Ok(now * crate::clock::MYR_S)
}

/// The universe's present, whole seconds from the origin (time design
/// ruling 12A.1): the topmost pack's `cosmology.params.present_s`.
pub(crate) fn present_s() -> i64 {
    sse_physics::read::<CosmologyPack>().present_s
}

/// The cosmology settings in force (SD4: through the settings door, so a
/// loaded pack's reach every galaxy). The measured parameters come fresh from
/// the constants in force, which a dated call may change under one physics.
fn settings() -> Result<CosmologyPack, Response> {
    let kept =
        sse_physics::try_read::<CosmologyPack>().map_err(|e| err("bad_pack", e.to_string()))?;
    let mut cp = (*kept).clone();
    let present = cp.present_s as f64 / sse_core::sheet::YR_JULIAN / 1.0e9;
    cp.params = Params::from_cosmos(&sse_core::constants::cosmos(), present);
    Ok(cp)
}

/// The cosmology and its tables (the sigma(M) table is 281 integrals, about
/// a quarter of a second in a browser). Every galaxy, web and star request
/// builds one from the same parameters, so the last one is kept: the tables
/// are a pure function of the parameters, so keeping them changes no answer.
pub(crate) fn cosmology(p: &sse_cosmos::cosmology::Params) -> Cosmology {
    thread_local! {
        static LAST: std::cell::RefCell<Option<Cosmology>> = const { std::cell::RefCell::new(None) };
    }
    LAST.with(|l| {
        let mut l = l.borrow_mut();
        match l.as_ref() {
            Some(c) if &c.p == p => c.clone(),
            _ => {
                let c = Cosmology::new(p.clone());
                *l = Some(c.clone());
                c
            }
        }
    })
}

/// GZ15c: the neighbourhood's halo cells and grown galaxies, kept between
/// reads for one world (seed, universe and the settings that make the web,
/// its haloes and their galaxies). Each is a pure function of what it is
/// keyed by, so keeping it changes no answer; it lives in memory only and is
/// dropped whole when another world is read. A first sky read makes about
/// fifty cells and grows a few thousand galaxies; every later read (the sky
/// again, Galaxies nearby, a halo cell) reuses them.
struct Neighbourhood {
    key: String,
    cells: std::collections::BTreeMap<[i64; 3], std::rc::Rc<sse_cosmos::haloes::Cell>>,
    grown: std::collections::BTreeMap<String, std::rc::Rc<sse_cosmos::galaxy::Galaxy>>,
}

thread_local! {
    static NEIGHBOURHOOD: std::cell::RefCell<Option<Neighbourhood>> =
        const { std::cell::RefCell::new(None) };
}

/// The physics a kept answer was worked out under: the web's, the haloes' and
/// the galaxies' laws are blocks, and an edited one must reach what is kept.
/// The one constant they read is told apart too: a stack may give it a
/// history.
pub(crate) fn physics_key() -> (sse_core::ContentHash, u64) {
    (
        sse_physics::in_force().hash(),
        sse_physics::constant_or_base("M_sun").map_or(0, f64::to_bits),
    )
}

/// What a world's cells and galaxies are made from.
fn world_key(hs: &Haloes, gp: &sse_cosmos::galaxy::GalaxyParams) -> String {
    serde_json::to_string(&(
        physics_key(),
        format!("{:?}", hs.seed),
        hs.universe.to_string(),
        &hs.cosmo.p,
        &hs.web.params,
        &hs.params,
        gp,
    ))
    .expect("plain data")
}

fn with_neighbourhood<R>(
    hs: &Haloes,
    gp: &sse_cosmos::galaxy::GalaxyParams,
    f: impl FnOnce(&mut Neighbourhood) -> R,
) -> R {
    let key = world_key(hs, gp);
    NEIGHBOURHOOD.with(|n| {
        let mut n = n.borrow_mut();
        if n.as_ref().is_none_or(|x| x.key != key) {
            *n = Some(Neighbourhood {
                key,
                cells: Default::default(),
                grown: Default::default(),
            });
        }
        f(n.as_mut().expect("just set"))
    })
}

/// When the web stops feeding a halo loose matter (s from the start); None: it never does.
fn fed_until_s(c: &Cosmology, h: &sse_cosmos::haloes::Halo) -> Option<i64> {
    let z = h.supply.fed_until_z?;
    Some(sse_cosmos::accounts::at_s(c, z))
}

/// A halo cell, made once per world (GZ15c): the same as `hs.cell(idx)`.
pub(crate) fn halo_cell_kept(
    hs: &Haloes,
    gp: &sse_cosmos::galaxy::GalaxyParams,
    idx: [i64; 3],
) -> std::rc::Rc<sse_cosmos::haloes::Cell> {
    if let Some(c) = with_neighbourhood(hs, gp, |n| n.cells.get(&idx).cloned()) {
        return c;
    }
    let c = std::rc::Rc::new(hs.cell(idx));
    with_neighbourhood(hs, gp, |n| n.cells.insert(idx, c.clone()));
    c
}

/// A catalogued halo's galaxy, grown once per world (GZ15c): the same as
/// `sse_cosmos::galaxy::evolve(hs.cosmo, gp, h)`. Keyed by the whole halo.
pub(crate) fn galaxy_kept(
    hs: &Haloes,
    gp: &sse_cosmos::galaxy::GalaxyParams,
    h: &sse_cosmos::haloes::Halo,
) -> std::rc::Rc<sse_cosmos::galaxy::Galaxy> {
    let k = serde_json::to_string(h).expect("plain data");
    if let Some(g) = with_neighbourhood(hs, gp, |n| n.grown.get(&k).cloned()) {
        return g;
    }
    let g = std::rc::Rc::new(sse_cosmos::galaxy::evolve(hs.cosmo, gp, h));
    with_neighbourhood(hs, gp, |n| n.grown.insert(k, g.clone()));
    g
}

thread_local! {
    /// The last few fed galaxies (GH3): a fed galaxy follows its whole tree,
    /// a tenth of a second or more, and every look at the home galaxy needs
    /// it. Keyed by everything it is made from.
    static FED: std::cell::RefCell<Vec<(String, std::rc::Rc<sse_cosmos::galaxy::Galaxy>)>> =
        const { std::cell::RefCell::new(Vec::new()) };
}

/// A galaxy, what else its remains were shaped with, and the shapes.
type Kept = (
    std::rc::Rc<sse_cosmos::galaxy::Galaxy>,
    sse_core::ContentHash,
    std::rc::Rc<sse_cosmos::remains::Cache>,
);

thread_local! {
    /// The shapes of the last two galaxies' remains (`remains_kept`).
    static REMAINS: std::cell::RefCell<Vec<Kept>> = const { std::cell::RefCell::new(Vec::new()) };
}

thread_local! {
    /// TF2: the nested event draw's space weights for the last galaxy read, so a
    /// map reading window after window pays for them once. They are a pure
    /// function of the key, so keeping them changes no answer. Dropped past
    /// `EVENT_MEMO_CAP` entries (about 40 bytes each).
    static EVENT_MEMO: std::cell::RefCell<(String, sse_cosmos::event_tree::Memo)> =
        const { std::cell::RefCell::new((String::new(), std::collections::BTreeMap::new())) };
}
const BAR_LENGTH: &str = "sse.galaxy.bar_length";
/// A set of spiral arms with less contrast than this is not drawn.
const SET_LEAST: f64 = 0.01;
const EVENT_MEMO_CAP: usize = 250_000;

/// Run `f` with the kept space weights for the galaxy named by `key`.
pub(crate) fn with_event_memo<R>(
    key: &str,
    f: impl FnOnce(&mut sse_cosmos::event_tree::Memo) -> R,
) -> R {
    EVENT_MEMO.with(|m| {
        let mut m = m.borrow_mut();
        if m.0 != key || m.1.len() > EVENT_MEMO_CAP {
            m.0 = key.to_string();
            m.1.clear();
        }
        f(&mut m.1)
    })
}

/// A fed galaxy already worked out this session, and the key it is kept by.
#[allow(clippy::type_complexity)]
fn fed_kept(
    cp: &CosmologyPack,
    hs: &Haloes,
    h: &sse_cosmos::haloes::Halo,
    edits: &[sse_cosmos::galaxy::Edit],
) -> Result<(String, Option<std::rc::Rc<sse_cosmos::galaxy::Galaxy>>), Response> {
    let key = serde_json::to_string(&(
        physics_key(),
        format!("{:?}", hs.seed),
        hs.universe.to_string(),
        h,
        cp,
        edits,
    ))
    .map_err(|e| err("internal", e.to_string()))?;
    let kept = FED.with(|f| {
        f.borrow()
            .iter()
            .find(|(k, _)| *k == key)
            .map(|e| e.1.clone())
    });
    Ok((key, kept))
}

/// GE7: `aftermath_of` for the galaxy found there.
pub(crate) fn aftermath(at: &GalaxyAt) -> Result<serde_json::Value, Response> {
    at_galaxy(at, |c, cp, hs, h, _| {
        aftermath_of(c, cp, hs, &h, at.home.inks(&h.address))
    })
}

/// GE7: what a far galaxy's last collisions left on it by now. A galaxy already worked out, or one a hand
/// has edited, answers from its own whole history; any other from the heavy
/// members of its merger tree alone.
fn aftermath_of(
    c: &Cosmology,
    cp: &CosmologyPack,
    hs: &Haloes,
    h: &sse_cosmos::haloes::Halo,
    edits: &[sse_cosmos::galaxy::Edit],
) -> Result<serde_json::Value, Response> {
    let whole = match fed_kept(cp, hs, h, edits)?.1 {
        Some(g) => Some(g),
        None if !edits.is_empty() => Some(fed_galaxy(c, cp, hs, h, edits)?),
        None => None,
    };
    // The galaxies' own clock: the calendar's present is a couple of million
    // years past where a galaxy's whole history stops, and its tails with it.
    let now = sse_core::time::Instant::seconds(c.date_at(1.0) as i64);
    let sats = &cp.sky.satellites;
    let tails = sse_physics::read::<sse_cosmos::tails::TailParams>();
    let a = match &whole {
        Some(g) => sse_cosmos::aftermath::read(g, &tails, now),
        None => sse_cosmos::aftermath::read(
            &sse_cosmos::aftermath::heavy(
                c,
                hs,
                &cp.galaxy,
                &sats.orbits,
                &sats.responses,
                sse_cosmos::aftermath::RemainsWith {
                    rings: &cp.rings,
                    remains: &sats.remains,
                },
                h,
                now,
            )
            .map_err(|e| err("bad_address", e))?,
            &tails,
            now,
        ),
    };
    let mut out = serde_json::to_value(&a).map_err(|e| err("internal", e.to_string()))?;
    // Ten numbers a blob, four figures each: this is read for a screen of
    // galaxies at once.
    let torn = a.torn.iter().enumerate().map(|o| ("torn", o));
    let tails = a.tails.iter().enumerate().map(|o| ("tails", o));
    for (list, (t, o)) in torn.chain(tails) {
        let rows = o.blobs.iter().map(|(x, c, s)| {
            let row = x.iter().chain(c).chain([s]);
            row.map(|v| crate::galaxy_light::four_figures(*v))
                .collect::<Vec<f64>>()
        });
        out[list][t]["blobs"] = serde_json::json!(rows.collect::<Vec<_>>());
    }
    out["address"] = serde_json::json!(h.address);
    Ok(out)
}

/// A galaxy fed by its assembly tree (GH3), with authored edits.
pub(crate) fn fed_galaxy(
    c: &Cosmology,
    cp: &CosmologyPack,
    hs: &Haloes,
    h: &sse_cosmos::haloes::Halo,
    edits: &[sse_cosmos::galaxy::Edit],
) -> Result<std::rc::Rc<sse_cosmos::galaxy::Galaxy>, Response> {
    let (key, kept) = fed_kept(cp, hs, h, edits)?;
    if let Some(g) = kept {
        return Ok(g);
    }
    let fed = sse_cosmos::feed::evolve_fed(
        c,
        hs,
        &cp.galaxy,
        &cp.sky.satellites.orbits,
        &cp.sky.satellites.responses,
        h,
        edits,
    )
    .map_err(|e| err("bad_address", e))?;
    let mut fed = fed;
    // GH4: what it tore apart stays as places in its envelope.
    sse_cosmos::feed::with_remains(
        &mut fed,
        c,
        &cp.galaxy,
        &cp.sky.satellites.orbits,
        &cp.rings,
        &cp.sky.satellites.remains,
        hs.seed,
    );
    // AM1: where its matter and turning went, read off what just grew.
    let books = sse_cosmos::turning::of(c, &cp.galaxy, h, &fed);
    if let Some(a) = fed.galaxy.assembled.as_mut() {
        a.moves = Default::default();
        a.turning = Some(std::sync::Arc::new(books));
    }
    let g = std::rc::Rc::new(fed.galaxy);
    FED.with(|f| {
        let mut f = f.borrow_mut();
        f.insert(0, (key, g.clone()));
        f.truncate(4);
    });
    Ok(g)
}

/// The shapes of a kept galaxy's remains, kept beside it: every read of its
/// stars asks for them, and they are made from the galaxy, the physics in
/// force and the stars' settings alone.
fn remains_kept(
    g: &std::rc::Rc<sse_cosmos::galaxy::Galaxy>,
    stars: &sse_cosmos::stars::StarParams,
) -> std::rc::Rc<sse_cosmos::remains::Cache> {
    let key = sse_core::ContentHash::of(&(physics_key(), stars)).expect("the settings hash");
    REMAINS.with(|r| {
        let mut r = r.borrow_mut();
        let same = |k: &Kept| std::rc::Rc::ptr_eq(&k.0, g) && k.1 == key;
        if let Some(k) = r.iter().find(|k| same(k)) {
            return k.2.clone();
        }
        let c = std::rc::Rc::<sse_cosmos::remains::Cache>::default();
        r.insert(0, (g.clone(), key, c.clone()));
        r.truncate(2);
        c
    })
}

/// The sky draw's settings (Y2).
pub(crate) fn sky_params() -> Result<sse_cosmos::sky::SkyParams, Response> {
    Ok(settings()?.sky)
}

fn web(c: &Cosmology, cp: &CosmologyPack, seed: &Seed, root: &Address) -> Result<Web, Response> {
    web_to(c, cp, seed, root, 4)
}

/// The web with at most `octaves` of the pack's octaves; the coarser ones are
/// the same however many finer ones follow.
fn web_to(
    c: &Cosmology,
    cp: &CosmologyPack,
    seed: &Seed,
    root: &Address,
    octaves: u32,
) -> Result<Web, Response> {
    Web::new(
        c,
        WebParams {
            octaves: cp.web.octaves.min(octaves),
            ..cp.web.clone()
        },
        seed,
        root,
    )
    .map_err(|e| err("bad_request", e))
}

pub(crate) struct GalaxyAsk<'a> {
    pub seed: &'a Seed,
    pub root: &'a Address,
    pub halo: Option<&'a str>,
    pub mass_msun: Option<f64>,
    pub at_gyr: Option<f64>,
    pub place_kpc: Option<f64>,
    pub place_phi: Option<f64>,
    /// A halo cell (V9's cluster map): `halo` is then one of its catalogued haloes.
    pub cell: Option<[i64; 3]>,
    /// History edits to preview in this view instead of the ones inked in the
    /// chronicle (G6); `None` draws the galaxy with its inked edits.
    pub edits: Option<&'a [sse_cosmos::galaxy::Edit]>,
    /// The GM's stored home halo and every galaxy's inked edits.
    pub home: &'a Galaxies,
    /// UR2: answer the galaxy's light as a scene node at this detail (0 the
    /// summary, 1 with its parts) instead of its chart.
    pub light_detail: Option<u32>,
    /// GH4b: with the light, the satellites' paths between two times (whole
    /// seconds from the origin; open ends reach its start and now).
    pub paths: Option<(Option<i64>, Option<i64>)>,
}

/// Where a galaxy asked for is to be found.
pub(crate) struct GalaxyAt<'a> {
    pub seed: &'a Seed,
    pub root: &'a Address,
    pub cell: Option<[i64; 3]>,
    pub halo: Option<&'a str>,
    pub mass_msun: Option<f64>,
    pub home: &'a Galaxies,
}

/// Find a galaxy's halo and work on it, with the campaign's home beside it.
fn at_galaxy(
    a: &GalaxyAt,
    f: impl FnOnce(
        &Cosmology,
        &CosmologyPack,
        &Haloes,
        sse_cosmos::haloes::Halo,
        &Home,
    ) -> Result<serde_json::Value, Response>,
) -> Result<serde_json::Value, Response> {
    let cp = settings()?;
    let c = cosmology(&cp.params);
    let w = web(&c, &cp, a.seed, a.root)?;
    let hs = Haloes {
        cosmo: &c,
        web: &w,
        params: cp.haloes.clone(),
        seed: *a.seed,
        universe: a.root.clone(),
    };
    let catalogued = match (a.cell, a.halo) {
        (Some(idx), Some(k)) => {
            let cell = hs.cell(idx);
            Some(
                cell.haloes
                    .into_iter()
                    .find(|h| h.address == k || h.address.ends_with(&format!("/{k}")))
                    .ok_or_else(|| {
                        err("unknown_halo", format!("no halo {k} in {}", cell.address))
                    })?,
            )
        }
        (Some(_), None) => return Err(err("bad_request", "with a cell, name one of its haloes")),
        _ => None,
    };
    // GZ12: with no galaxy named, or "home", the universe's own home galaxy.
    let home = home_of(&hs, &cp, a.home.halo())?;
    let h = match (catalogued, a.halo, a.mass_msun) {
        (Some(h), _, _) => h,
        (None, None | Some("home"), None) => home.halo.clone(),
        (None, _, _) => named_halo(&hs, a.halo, a.mass_msun)?,
    };
    f(&c, &cp, &hs, h, &home)
}

/// One galaxy: its history curves, its rings now (abundances, deaths, rates),
/// its green band through time, the cosmic epochs, and the conditions at one
/// place when asked.
pub(crate) fn galaxy_chart(a: GalaxyAsk) -> Result<serde_json::Value, Response> {
    let at = GalaxyAt {
        seed: a.seed,
        root: a.root,
        cell: a.cell,
        halo: a.halo,
        mass_msun: a.mass_msun,
        home: a.home,
    };
    at_galaxy(&at, |c, cp, hs, h, home| {
        let is_home = h.address == home.halo.address;
        if let Some(detail) = a.light_detail {
            let mut node = galaxy_light_of(c, cp, hs, a, &h, detail)?;
            node["address"] = serde_json::json!(h.address);
            node["home"] = serde_json::json!(is_home);
            return Ok(node);
        }
        let mut chart = galaxy_chart_of(c, cp, hs, a, h)?;
        chart["home"] = if is_home {
            home_json(
                home,
                &cp.home,
                &hs.place(&mut sse_cosmos::web::Cache::default(), &home.halo, 1.0),
            )
        } else {
            serde_json::Value::Null
        };
        Ok(chart)
    })
}

/// GZ12: the record fact on the universe's root that names the GM's own
/// choice of home halo ("Make this home"); absent or null, the web's.
pub const HOME_HALO: &str = "universe.home_halo";
/// V9w7: the place on the web, comoving Mpc, the Grand Zoom sets out from.
pub const HOME_ENTRY: &str = "universe.home_entry_mpc";
/// Event kind of a home choice.
pub const HOME_KIND: &str = "universe.home";

/// The campaign's home galaxy: its halo, the cell it was drawn in, and how
/// it was chosen.
#[derive(Clone)]
pub(crate) struct Home {
    pub halo: sse_cosmos::haloes::Halo,
    pub cell: [i64; 3],
    /// "fixed" (the pack's own, the same in every universe), "web" (the
    /// kernel's best fit to the pack's home wish) or "gm".
    pub by: &'static str,
    pub fits_wish: bool,
    pub why: Vec<String>,
    pub cells_read: usize,
}

thread_local! {
    /// The web's choice of home per universe and settings: one search of a
    /// few dozen cells, a pure function of what it is keyed by, so keeping
    /// it changes no answer (it is worked out once, never stored).
    static HOMES: std::cell::RefCell<Vec<(String, std::rc::Rc<sse_cosmos::home::HomeChoice>)>> =
        const { std::cell::RefCell::new(Vec::new()) };
}

#[cfg(test)]
thread_local! {
    static REFERENCE_HOME: std::cell::Cell<bool> = const { std::cell::Cell::new(false) };
}

/// Tests only (never built into the product): this test thread's campaign
/// galaxy is the median Milky-Way-like reference halo, not the web's home.
/// The sky's Milky Way calibration checks run on it, because the real
/// default homes scatter about a factor of 2 in bright-star count at the
/// Sun's place (fudge register, GZ12 sky calibration).
#[cfg(test)]
pub(crate) fn use_reference_home() {
    REFERENCE_HOME.with(|r| r.set(true));
}
#[cfg(test)]
pub(crate) fn is_reference_home() -> bool {
    REFERENCE_HOME.with(|r| r.get())
}

/// The field on a galaxy's halo address holding the GM's history edits (G6):
/// a list of `sse_cosmos::galaxy::Edit`, written by `set_authored` like any
/// other authored fact, so it is one chronicle event that saves, undoes and
/// replays to players. Every view of that galaxy reads it.
pub const GALAXY_EDITS: &str = "galaxy.history_edits";

/// What the chronicle says about the campaign's galaxies, read once: the GM's
/// stored home halo (GZ12) and the history edits inked on any galaxy (G6).
#[derive(Clone, Debug, Default, serde::Serialize, serde::Deserialize)]
pub(crate) struct Galaxies {
    halo: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    entry: Option<[f64; 3]>,
    inks: std::collections::BTreeMap<String, Vec<sse_cosmos::galaxy::Edit>>,
}

impl Galaxies {
    /// The GM's stored home halo, if any.
    pub(crate) fn halo(&self) -> Option<&str> {
        self.halo.as_deref()
    }
    /// The history edits inked on one galaxy (by halo address); none for the galaxy as grown.
    pub(crate) fn inks(&self, halo: &str) -> &[sse_cosmos::galaxy::Edit] {
        self.inks.get(halo).map_or(&[], Vec::as_slice)
    }
}

/// The campaign's galaxies as the chronicle state holds them. An inked list
/// that does not read as edits is left out (the write checked it).
pub(crate) fn stored(state: &sse_chronicle::State, root: &Address) -> Galaxies {
    let halo = match state.get(root, HOME_HALO) {
        Some(sse_core::cbor::Value::Text(t)) => Some(t.clone()),
        _ => None,
    };
    let entry = state
        .get(root, HOME_ENTRY)
        .and_then(|v| serde_json::to_value(v).ok())
        .and_then(|j| serde_json::from_value(j).ok());
    let mut inks = std::collections::BTreeMap::new();
    for (a, fields) in &state.facts {
        if let Some(v) = fields.get(GALAXY_EDITS) {
            let edits = serde_json::to_value(v)
                .ok()
                .and_then(|j| serde_json::from_value::<Vec<sse_cosmos::galaxy::Edit>>(j).ok());
            if let Some(e) = edits.filter(|e| !e.is_empty()) {
                inks.insert(a.to_string(), e);
            }
        }
    }
    Galaxies { halo, entry, inks }
}

/// The universe's home galaxy (GZ12): the GM's stored choice, else the
/// catalogued halo that best fits the pack's home wish, searched outward
/// from the origin cell. Never the median stand-in.
pub(crate) fn home_of(
    hs: &Haloes,
    cp: &CosmologyPack,
    chosen: Option<&str>,
) -> Result<Home, Response> {
    #[cfg(test)]
    if REFERENCE_HOME.with(|r| r.get()) {
        // The median Milky-Way-like reference galaxy at the centre of cell
        // 0.0.0, where the sky's calibration checks were set (tests only).
        let mut halo = named_halo(hs, Some("milky-way-like"), None)?;
        let side = hs.params.cell_mpc;
        halo.position = [0.5 * side; 3];
        return Ok(Home {
            why: vec!["the median reference galaxy (calibration tests only)".into()],
            halo,
            cell: [0, 0, 0],
            by: "reference",
            fits_wish: false,
            cells_read: 0,
        });
    }
    if let Some(addr) = chosen {
        let (halo, cell) =
            sse_cosmos::home::halo_at(hs, addr).map_err(|e| err("unknown_halo", e))?;
        return Ok(Home {
            why: vec![format!(
                "chosen by the GM: a halo of {:.2e} suns",
                halo.mass
            )],
            halo,
            cell,
            by: "gm",
            fits_wish: false,
            cells_read: 1,
        });
    }
    let key = serde_json::to_string(&(
        physics_key(),
        format!("{:?}", hs.seed),
        hs.universe.to_string(),
        &cp.params,
        &cp.web,
        &hs.params,
        &cp.galaxy,
        &cp.home,
    ))
    .map_err(|e| err("internal", e.to_string()))?;
    let found = HOMES.with(|h| {
        h.borrow()
            .iter()
            .find(|(k, _)| *k == key)
            .map(|e| e.1.clone())
    });
    let choice = match found {
        Some(c) => c,
        None => {
            let c = std::rc::Rc::new(
                sse_cosmos::home::choose(hs, &cp.galaxy, &cp.home, hs.cosmo.age_gyr())
                    .map_err(|e| err("bad_pack", e))?,
            );
            HOMES.with(|h| {
                let mut h = h.borrow_mut();
                h.insert(0, (key, c.clone()));
                h.truncate(4);
            });
            c
        }
    };
    Ok(Home {
        halo: choice.halo.clone(),
        cell: choice.cell,
        by: if choice.fixed { "fixed" } else { "web" },
        fits_wish: choice.fits_wish,
        why: choice.why.clone(),
        cells_read: choice.cells_read,
    })
}

/// A home as the ops report it.
pub(crate) fn home_json(
    h: &Home,
    wish: &sse_cosmos::home::HomeWish,
    at: &sse_cosmos::haloes::Place,
) -> serde_json::Value {
    serde_json::json!({
        "halo": h.halo.address,
        "key": h.halo.address.rsplit_once("/halo:").map_or(h.halo.address.as_str(), |x| x.1),
        "cell": h.cell,
        "mass_msun": h.halo.mass,
        "position_mpc": at.position,
        "start_mpc": at.start,
        "drift_kms": at.velocity_kms,
        "neighbour": h.halo.neighbour,
        "by": h.by,
        "fits_wish": h.fits_wish,
        "why": h.why,
        "cells_read": h.cells_read,
        "wish": wish,
    })
}

/// `home_galaxy`: the universe's home with the wish it was chosen by, and
/// with `route` the way to it along the strands from the entry place kept.
pub(crate) fn home_galaxy(
    seed: &Seed,
    root: &Address,
    kept: &Galaxies,
    route: bool,
) -> Result<serde_json::Value, Response> {
    let cp = settings()?;
    let c = cosmology(&cp.params);
    let w = web(&c, &cp, seed, root)?;
    let hs = Haloes {
        cosmo: &c,
        web: &w,
        params: cp.haloes.clone(),
        seed: *seed,
        universe: root.clone(),
    };
    let h = home_of(&hs, &cp, kept.halo())?;
    let at = hs.place(&mut sse_cosmos::web::Cache::default(), &h.halo, 1.0);
    let mut v = home_json(&h, &cp.home, &at);
    // What the home is, from the physics in force: its size and circular
    // speed today (R_200, V_200) and when it had half its mass. The choice
    // of halo is a draw that a small edit rarely changes; these follow it.
    let (r200, v200) = cp.galaxy.virial(&c, h.halo.mass, 1.0);
    let z_half = h.halo.z_half;
    v["r200_kpc"] = serde_json::json!(r200);
    v["v200_kms"] = serde_json::json!(v200);
    v["half_mass_z"] = serde_json::json!(z_half);
    if let Some(e) = kept.entry {
        v["entry_mpc"] = serde_json::json!(e);
    }
    if route {
        let f = web_to(&c, &cp, seed, root, u32::MAX)?;
        let d = c.growth(1.0);
        // Home where the strands have carried it, as the web draws it.
        let to = f.stranded(
            &mut sse_cosmos::web::Cache::default(),
            at.start,
            &f.octave_growths(d, u32::MAX),
        );
        v["route"] = serde_json::json!(kept.entry.and_then(|from| f.route(d, from, to)));
    }
    v["model"] = serde_json::json!([
        "home: the catalogued halo (G2) nearest the middle of the wished mass range among those that meet every wish, in the first shell of halo cells round the origin cell that holds one; with none in the searched shells, the one nearest the wished mass, marked fits_wish false (GZ12)",
        "the GM may choose another catalogued halo (set_home); it is a fact in the record, and clearing it returns to the web's choice",
    ]);
    Ok(v)
}

/// One of this universe's catalogued haloes by address (`…/cell:x.y.z/halo:n`).
pub(crate) fn catalogued_halo(
    seed: &Seed,
    root: &Address,
    address: &str,
) -> Result<sse_cosmos::haloes::Halo, Response> {
    let cp = settings()?;
    let c = cosmology(&cp.params);
    let w = web(&c, &cp, seed, root)?;
    let hs = Haloes {
        cosmo: &c,
        web: &w,
        params: cp.haloes.clone(),
        seed: *seed,
        universe: root.clone(),
    };
    sse_cosmos::home::halo_at(&hs, address)
        .map(|(h, _)| h)
        .map_err(|e| err("unknown_halo", e))
}

/// An authored write of a galaxy's history edits (G6) is checked before it is
/// inked: the address is one of this universe's catalogued haloes and the
/// value is a list of edits that halo can take (null or an empty list clears
/// them). Any other field passes.
pub(crate) fn check_inked(
    seed: &Seed,
    root: &Address,
    address: &Address,
    field: &str,
    value: &serde_json::Value,
) -> Result<(), Response> {
    if field != GALAXY_EDITS || value.is_null() {
        return Ok(());
    }
    let edits: Vec<sse_cosmos::galaxy::Edit> = serde_json::from_value(value.clone())
        .map_err(|e| err("bad_edit", format!("{address} {GALAXY_EDITS}: {e}")))?;
    let h = catalogued_halo(seed, root, &address.to_string())?;
    sse_cosmos::galaxy::check_edits(&h, &edits).map_err(|e| err("bad_edit", e))
}

fn named_halo(
    hs: &Haloes,
    halo: Option<&str>,
    mass_msun: Option<f64>,
) -> Result<sse_cosmos::haloes::Halo, Response> {
    let (key, mass) = match (halo, mass_msun) {
        (Some(k), None) => HALOES
            .iter()
            .find(|(n, _)| *n == k)
            .map(|(n, m)| (n.to_string(), *m))
            .ok_or_else(|| {
                err(
                    "unknown_halo",
                    format!(
                        "no halo {k}; named haloes: {}",
                        HALOES.iter().map(|h| h.0).collect::<Vec<_>>().join(", ")
                    ),
                )
            })?,
        (None, Some(m)) if m > 1.0e8 && m < 1.0e16 => (format!("m{m:e}"), m),
        (None, Some(_)) => return Err(err("bad_request", "mass_msun must be 1e8 to 1e16")),
        (None, None) => return Err(err("bad_request", "name a halo or give a mass")),
        _ => return Err(err("bad_request", "give a halo name or a mass, not both")),
    };
    Ok(hs.median(mass, &key))
}

/// What `scene_node` asks of a galaxy (UR2, one render engine design section 3).
pub(crate) struct SceneAsk<'a> {
    pub seed: &'a Seed,
    pub root: &'a Address,
    pub home: &'a Galaxies,
    pub cell: Option<[i64; 3]>,
    pub halo: Option<&'a str>,
    /// Whole seconds from the origin; `None` is now.
    pub at_s: Option<i64>,
    pub edits: Option<&'a [sse_cosmos::galaxy::Edit]>,
    pub detail: u32,
    /// GH4b: the satellites' paths between two times, when asked for.
    pub paths: Option<(Option<i64>, Option<i64>)>,
}

/// A galaxy as a scene node: the date comes in seconds on the one time axis
/// and goes to the galaxy's chart, which still counts in Gyr, here at the edge.
pub(crate) fn galaxy_scene_node(a: SceneAsk) -> Result<serde_json::Value, Response> {
    let at = match a.at_s {
        // plumbing: seconds to the chart's own unit, the present mapped onto now.
        Some(s) => Some(now_gyr()? * (s as f64 / present_s() as f64)),
        None => None,
    };
    galaxy_chart(GalaxyAsk {
        seed: a.seed,
        root: a.root,
        halo: a.halo,
        mass_msun: None,
        at_gyr: at,
        place_kpc: None,
        place_phi: None,
        cell: a.cell,
        edits: a.edits,
        home: a.home,
        light_detail: Some(a.detail),
        paths: a.paths,
    })
}

/// GE3b: how a galaxy's satellites and torn stars move, for all its time, and
/// how its arms turn. No light.
pub(crate) fn galaxy_motion(
    a: &GalaxyAt,
    edits: Option<&[sse_cosmos::galaxy::Edit]>,
    over: f64,
) -> Result<serde_json::Value, Response> {
    at_galaxy(a, |c, cp, hs, h, _| {
        let edits = edits.unwrap_or_else(|| a.home.inks(&h.address));
        sse_cosmos::galaxy::check_edits(&h, edits).map_err(|e| err("bad_edit", e))?;
        let g = fed_galaxy(c, cp, hs, &h, edits)?;
        // plumbing: the galaxy's clock to whole seconds, now mapped onto the present.
        let second = present_s() as f64 / now_gyr()?;
        let seconds = |t: f64| (t * second).round() as i64;
        let addr: Address = h
            .address
            .parse()
            .map_err(|e| err("bad_address", format!("{e:?}")))?;
        let d = rings::evolve(&g, &cp.galaxy, &cp.rings, *a.seed, &addr);
        let env = GalaxyEnvelope {
            galaxy: &g,
            disc: &d,
            params: cp.envelope.clone(),
            seed: *a.seed,
            address: addr,
            remains: Default::default(),
            texture: Default::default(),
            arms: Default::default(),
            layers: Default::default(),
        };
        let mut m = crate::galaxy_light::motion(&g, env.arm_history(), over, &seconds);
        m["address"] = serde_json::json!(h.address);
        Ok(m)
    })
}

/// GH6: the discs a galaxy's heavy companions pulled apart, for all its time.
pub(crate) fn galaxy_tails(
    a: &GalaxyAt,
    edits: Option<&[sse_cosmos::galaxy::Edit]>,
    over: f64,
) -> Result<serde_json::Value, Response> {
    at_galaxy(a, |c, cp, hs, h, _| {
        let edits = edits.unwrap_or_else(|| a.home.inks(&h.address));
        sse_cosmos::galaxy::check_edits(&h, edits).map_err(|e| err("bad_edit", e))?;
        let g = fed_galaxy(c, cp, hs, &h, edits)?;
        // plumbing: the galaxy's clock to whole seconds, now mapped onto the present.
        let second = present_s() as f64 / now_gyr()?;
        let seconds = |t: f64| (t * second).round() as i64;
        let tp = sse_physics::read::<sse_cosmos::tails::TailParams>();
        let mut m = crate::galaxy_light::tails(&g, &tp, over, &seconds);
        m["address"] = serde_json::json!(h.address);
        Ok(m)
    })
}

/// AM1: a galaxy's books of turning, for all its time.
pub(crate) fn galaxy_spin(
    a: &GalaxyAt,
    edits: Option<&[sse_cosmos::galaxy::Edit]>,
) -> Result<serde_json::Value, Response> {
    at_galaxy(a, |c, cp, hs, h, _| {
        let edits = edits.unwrap_or_else(|| a.home.inks(&h.address));
        sse_cosmos::galaxy::check_edits(&h, edits).map_err(|e| err("bad_edit", e))?;
        let g = fed_galaxy(c, cp, hs, &h, edits)?;
        // plumbing: the galaxy's clock to whole seconds, now mapped onto the present.
        let second = present_s() as f64 / now_gyr()?;
        let seconds = |t: f64| (t * second).round() as i64;
        crate::galaxy_spin::told(&g, c, &cp.galaxy, &seconds)
    })
}

/// UR2: one galaxy's light as a scene node (`galaxy_light.rs`), grown as its
/// chart is, with the same edits, at the date asked (default now).
fn galaxy_light_of(
    c: &Cosmology,
    cp: &CosmologyPack,
    hs: &Haloes,
    a: GalaxyAsk,
    h: &sse_cosmos::haloes::Halo,
    detail: u32,
) -> Result<serde_json::Value, Response> {
    let edits = a.edits.unwrap_or_else(|| a.home.inks(&h.address));
    sse_cosmos::galaxy::check_edits(h, edits).map_err(|e| err("bad_edit", e))?;
    let g = fed_galaxy(c, cp, hs, h, edits)?;
    let g = &*g;
    let addr: Address = h
        .address
        .parse()
        .map_err(|e| err("bad_address", format!("{e:?}")))?;
    let d = rings::evolve(g, &cp.galaxy, &cp.rings, *a.seed, &addr);
    let now = g.now.t_gyr;
    let at = a.at_gyr.unwrap_or(now).clamp(g.t_start_gyr, now);
    let at_a = c.scale_of_time(g.now.t_gyr).min(1.0);
    let s = sse_cosmos::structure::Structure::new(
        c,
        &cp.galaxy.structure,
        &|z| h.mass_at(z),
        &g.now,
        at_a,
    );
    // Its dark matter then: the same halo and galaxy at the date asked.
    let then = sse_cosmos::structure::Structure::new(
        c,
        &cp.galaxy.structure,
        &|z| h.mass_at(z),
        crate::galaxies::state_at(g, at),
        c.scale_of_time(at).min(1.0),
    );
    // plumbing: the chart's Gyr and whole seconds, now mapped onto the present.
    let second = present_s() as f64 / now_gyr()?;
    let mut node = crate::galaxy_light::galaxy_node(crate::galaxy_light::LightAsk {
        g,
        d: &d,
        at,
        // plumbing: the chart's Gyr back to whole seconds, now mapped onto the present.
        at_s: (present_s() as f64 * (at / now_gyr()?)).round() as i64,
        stars: &cp.stars,
        return_fraction: cp.rings.return_fraction,
        // Shen et al. 2003's half-light size, as the structure sized it.
        bulge_half_kpc: s.bulge_a_kpc / cp.galaxy.structure.hernquist_scale.max(1.0e-9),
        halo: &then,
        detail,
    })?;
    if let Some((from, to)) = a.paths {
        let gyr = |s: i64| (s as f64 / second).clamp(g.t_start_gyr, now);
        let (from, to) = (from.map_or(g.t_start_gyr, gyr), to.map_or(now, gyr));
        if to < from {
            return Err(err("bad_request", "paths_to_s is before paths_from_s"));
        }
        let seconds = |t: f64| (t * second).round() as i64;
        node["paths"] = crate::galaxy_light::satellite_tracks(g, from, to, &seconds);
    }
    Ok(node)
}

fn galaxy_chart_of(
    c: &Cosmology,
    cp: &CosmologyPack,
    hs: &Haloes,
    a: GalaxyAsk,
    h: sse_cosmos::haloes::Halo,
) -> Result<serde_json::Value, Response> {
    let edits = a.edits.unwrap_or_else(|| a.home.inks(&h.address));
    sse_cosmos::galaxy::check_edits(&h, edits).map_err(|e| err("bad_edit", e))?;
    let g = fed_galaxy(c, cp, hs, &h, edits)?;
    let g = &*g;
    // Before and after, when the GM has inked history: the ghost the chart draws.
    let compare = if edits.is_empty() {
        None
    } else {
        Some(sse_cosmos::events::compare(
            &*fed_galaxy(c, cp, hs, &h, &[])?,
            g,
        ))
    };
    let addr: Address = h
        .address
        .parse()
        .map_err(|e| err("bad_address", format!("{e:?}")))?;
    let d = rings::evolve(g, &cp.galaxy, &cp.rings, *a.seed, &addr);
    let env = GalaxyEnvelope {
        galaxy: g,
        disc: &d,
        params: cp.envelope.clone(),
        seed: *a.seed,
        address: addr.clone(),
        remains: Default::default(),
        texture: Default::default(),
        arms: Default::default(),
        layers: Default::default(),
    };
    let now = g.now.t_gyr;
    // Galaxy-wide events over the whole history (mergers, inked starbursts, nucleus episodes).
    let events = sse_cosmos::events::Events {
        env: &env,
        halo: &h,
        edits,
        green: cp.green.clone(),
        stars: cp.stars.clone(),
        params: cp.events.clone(),
        seed: *a.seed,
    }
    .galaxy_events(g, 0.0, now * 1000.0 + 1.0);
    let removed = |i: usize| {
        edits
            .iter()
            .any(|e| matches!(e, sse_cosmos::galaxy::Edit::RemoveMerger { index } if *index == i))
    };
    let mergers: Vec<serde_json::Value> = h
        .mergers
        .iter()
        .enumerate()
        .map(|(i, mg)| {
            serde_json::json!({ "index": i, "t_gyr": mg.t_gyr, "ratio": mg.ratio, "removed": removed(i) })
        })
        .collect();
    let at = a.at_gyr.unwrap_or(now).clamp(g.t_start_gyr, now);
    let sun_r = env.sun_radius_kpc();
    let ring_rows: Vec<serde_json::Value> = d
        .rings
        .iter()
        .map(|r| {
            let ab: serde_json::Map<String, serde_json::Value> = GROUPS
                .iter()
                .enumerate()
                .map(|(i, n)| (n.to_string(), serde_json::json!(r.abundance(i))))
                .collect();
            serde_json::json!({
                "inner_kpc": r.inner_kpc,
                "outer_kpc": r.outer_kpc,
                "radius_kpc": r.radius_kpc,
                "gas": r.gas,
                "stars": r.stars(),
                "abundances": ab,
                "deaths": r.deaths,
                "cc_per_century": r.cc_rate * 100.0,
                "ia_per_century": r.ia_rate * 100.0,
            })
        })
        .collect();
    // The green band every half Gyr from the disc's first stars to now.
    let mut bands = Vec::new();
    let first = (g.t_start_gyr * 2.0) as i64 + 1;
    let last = (now * 2.0) as i64;
    for k in first..=last {
        let t = k as f64 * 0.5;
        let band = |complex| {
            env.green_band(t, &cp.green, complex, 0.25)
                .map(|(lo, hi)| serde_json::json!([lo, hi]))
        };
        bands.push(
            serde_json::json!({ "t_gyr": t, "habitable": band(false), "complex": band(true) }),
        );
    }
    // Arm crests at `at` (where the envelope's arm term peaks), as (r, phi) polylines.
    // Trailing: the crest falls back against the disc's turning (+phi) as r grows.
    // GA1: each galaxy's own arms, and none where its disc makes none.
    let rd = g.now.disc_kpc.max(0.1);
    let outer = d.rings.last().map(|r| r.outer_kpc).unwrap_or(rd * 8.0);
    // A bar's half-length (GA2). The arms start at its ends, or without one
    // half a scale length out.
    let bar_half = if g.barred {
        let kpc = 1000.0 * sse_core::sheet::PC;
        Some(crate::galaxy_light::run(BAR_LENGTH, &[rd * kpc])? / kpc)
    } else {
        None
    };
    let inner = bar_half.unwrap_or(rd * 0.5);
    let own = env.arm_history().at(at);
    let shown = own.contrast > 0.0 && own.contrast >= cp.envelope.arm_least;
    // The disc's own arms and those its companions raised (GE3b), each arm
    // with the contrast of its set.
    let sets = if shown {
        env.arm_history().sets(at, SET_LEAST)
    } else {
        vec![]
    };
    let mut arms: Vec<Vec<[f64; 2]>> = vec![];
    let mut arm_strengths: Vec<f64> = vec![];
    for set in &sets {
        for k in 0..set.count {
            arms.push(
                (0..=96)
                    .map(|i| {
                        // Log-spaced radii, so the tight inner windings stay smooth.
                        let r = inner * m::pow(outer / inner, f64::from(i) / 96.0);
                        let turn = m::TAU * f64::from(k) / f64::from(set.count);
                        [r, env.arm_crest(set, r, at) + turn]
                    })
                    .collect(),
            );
            arm_strengths.push(set.contrast);
        }
    }
    let deg = 180.0 / m::PI;
    // The bar points at the start of the first arm (fudge row GA1-bar-length).
    let first = sets.first().copied().unwrap_or(own);
    let bar = bar_half.map(|half| (half, env.arm_crest(&first, half, at) * deg));
    let place = a.place_kpc.map(|r| {
        let l = env.local(
            Place {
                r_kpc: r,
                phi: a.place_phi.unwrap_or(0.0),
                z_pc: 0.0,
                t_gyr: at,
            },
            &cp.green,
        );
        let gr = env.green(&l, &cp.green);
        serde_json::json!({ "local": l, "green": gr, "ring": d.ring_at(r).radius_kpc })
    });
    let rotation = rotation_curve(c, &cp.galaxy.structure, &h, &g.now, sun_r);
    Ok(serde_json::json!({
        "halo": h.address,
        "key": h.address.rsplit_once("/halo:").map_or(h.address.as_str(), |x| x.1),
        "halo_mass_msun": h.mass,
        "morphology": g.morphology,
        "barred": g.barred,
        "t_start_gyr": g.t_start_gyr,
        "now_gyr": now,
        "at_gyr": at,
        "now": g.now,
        "history": g.history,
        "active_nuclei": g.active_nuclei,
        "sun_radius_kpc": sun_r,
        "disc_kpc": rd,
        "arms": arms,
        "arm_strengths": arm_strengths,
        "arm_contrast": if shown { own.contrast } else { 0.0 },
        "arm_pitch_deg": if shown { m::atan2(own.tan_pitch, 1.0) * deg } else { 0.0 },
        "bar_half_kpc": bar.map(|b| b.0),
        "bar_angle_deg": bar.map(|b| b.1),
        "rings": ring_rows,
        "core_collapse_per_century": d.core_collapse_rate() * 100.0,
        "ia_per_century": d.ia_rate() * 100.0,
        "green_bands": bands,
        "epochs": sse_cosmos::epochs::epochs(c, &cp.epochs),
        "place": place,
        "mergers": mergers,
        // GW1: when the web stopped (or will stop) feeding its halo; null: never.
        "fed_until_s": fed_until_s(c, &h),
        "events": events,
        "edits": edits,
        "compare": compare,
        "rotation_curve": rotation,
        "assembly": g.assembled,
        "model": [
            "galaxy: a halo's median growth, gas and star formation by published relations (G3), not a simulation",
            "rings: chemical evolution ring by ring with delayed type Ia and neutron-star mergers",
            "green band: the G4 criteria (metals, supernovae, passages, bursts, a quiet nucleus, time)",
            "inked history (G6): each edit acts from its own time on; everything before the earliest edit is unchanged",
            "rotation curve (DM4): dark matter on a profile set by the halo's own growth and reshaped by its galaxy, plus discs, bulge, hot gas and black hole; the galaxy now, at the halo's mass now",
            "assembly (GH3): every progenitor above a thousandth of the halo brings its own galaxy on its own orbit; stars torn off join the stellar halo, gas pushed out joins the hot halo, the rest reaches the centre; each merger and close pass answers by its ratios and leaves a dated mark",
        ],
    }))
}

/// DM4's rotation curve card: the halo's structure now and the circular
/// speed by part on log-spaced radii out to r200 (at most 100 kpc).
fn rotation_curve(
    c: &Cosmology,
    sp: &sse_cosmos::structure::StructureParams,
    h: &sse_cosmos::haloes::Halo,
    now: &sse_cosmos::galaxy::GalaxyState,
    sun_kpc: f64,
) -> serde_json::Value {
    let a = c.scale_of_time(now.t_gyr).min(1.0);
    let s = sse_cosmos::structure::Structure::new(c, sp, &|z| h.mass_at(z), now, a);
    let outer = s.r200_kpc.min(100.0);
    let points: Vec<_> = (0..=48)
        .map(|k| s.speeds(0.1 * m::pow(outer / 0.1, f64::from(k) / 48.0)))
        .collect();
    let (v_max, r_max) = s.v_max();
    serde_json::json!({
        "structure": s,
        "points": points,
        "at_sun": s.speeds(sun_kpc),
        "dark_density_at_sun_msun_pc3": s.dark_density(sun_kpc) * 1.0e-9,
        "v_max_kms": v_max,
        "r_v_max_kpc": r_max,
        "units": "radii kpc, speeds km/s, masses solar masses",
    })
}

pub(crate) struct SliceAsk<'a> {
    pub seed: &'a Seed,
    pub root: &'a Address,
    pub z: Option<f64>,
    pub t_gyr: Option<f64>,
    pub centre: [f64; 3],
    pub extent_mpc: f64,
    pub n: u32,
    pub cube: bool,
    /// With a cube: its galaxies instead (V9w light from haloes).
    pub haloes: bool,
    /// With a cube: every strand its parcels can show (V9w6).
    pub strands: bool,
    /// The smallest halo drawn, if above the pack's floor.
    pub galaxy_floor_msun: Option<f64>,
}

/// The cube with its fine strands (V9w6): packed for the binary lane.
// plumbing: packing numbers into bytes.
fn strand_cube(
    c: &Cosmology,
    f: &Web,
    growths: &[f64],
    scale: f64,
    a: &SliceAsk,
) -> serde_json::Value {
    use sse_cosmos::strands;
    let at = f.strands(a.centre, a.extent_mpc, a.n, growths);
    let crowd = strands::crowding(&at, a.extent_mpc, a.n);
    // Places over a little more than the cube, so what moved past a face is
    // still placed; crowding by its logarithm.
    let span = a.extent_mpc * STRAND_SPAN;
    let place: Vec<u8> = at
        .iter()
        .flat_map(|x| {
            let u = ((f64::from(*x) / span + 0.5) * 65535.0).clamp(0.0, 65535.0);
            ((u + 0.5) as u16).to_le_bytes()
        })
        .collect();
    let crowding: Vec<u8> = crowd
        .iter()
        .flat_map(|d| {
            let v = if *d > 0.0 {
                ((sse_core::math::log10(f64::from(*d)) - STRAND_LOG.0) / STRAND_LOG.1 * 65534.0)
                    .clamp(0.0, 65534.0) as u16
                    + 1
            } else {
                0
            };
            v.to_le_bytes()
        })
        .collect();
    let side = a.extent_mpc / f64::from(a.n);
    serde_json::json!({
        "t_gyr": c.time_of_scale(scale),
        "z": 1.0 / scale - 1.0,
        "now_gyr": c.age_gyr(),
        "centre": a.centre,
        "extent": a.extent_mpc,
        "n": a.n,
        "scale_factor": scale,
        "finest_mpc": f.spacing(growths.len() as u32 - 1),
        "parcel_msun": c.rho_m() * side * side * side,
        "gas_share": c.p.omega_b / c.p.omega_m,
        "place": crate::lane::bytes("u16", place),
        "place_span_mpc": span,
        "crowding": crate::lane::bytes("u16", crowding),
        "crowding_log10": [STRAND_LOG.0, STRAND_LOG.1],
        "thin_gas": strands::thin_gas(),
        "halo_gas": strands::halo_gas(c, scale),
        "model": ["the cosmic web from seeded Gaussian fields; each size of structure carries matter by its own growth, held once that size has collapsed (block sse.web.held_growth), so strands have the right places and sizes but not their true inner profiles; a picture of the pattern, not an N-body simulation", "gas follows the dark matter at the universe's mean share; its temperature from its density (sse.web.gas_temperature) and inside haloes from their mass (sse.web.halo_gas_temperature)"],
    })
}

/// How far past the cube's side a strand's place is told, and the span of the
/// crowding's logarithm: from, and over how many decades.
const STRAND_SPAN: f64 = 1.25;
const STRAND_LOG: (f64, f64) = (-3.0, 8.0);

/// A square foam slice of the cosmic web (G1) at one epoch, for V9's maps.
pub(crate) fn web_slice(a: SliceAsk) -> Result<serde_json::Value, Response> {
    if a.n < 4 || a.n > 256 {
        return Err(err("bad_request", "n must be 4 to 256 samples a side"));
    }
    if a.strands && !(a.cube && (8..=128).contains(&a.n)) {
        return Err(err(
            "bad_request",
            "strands come with a cube of 8 to 128 parcels a side",
        ));
    }
    if a.cube && !a.strands && a.n > 48 {
        return Err(err("bad_request", "a cube is 4 to 48 parcels a side"));
    }
    if !(a.extent_mpc > 0.0 && a.extent_mpc <= 2000.0) {
        return Err(err(
            "bad_request",
            "extent_mpc must be above 0 and at most 2000",
        ));
    }
    let cp = settings()?;
    let c = cosmology(&cp.params);
    let w = web(&c, &cp, a.seed, a.root)?;
    let scale = match (a.z, a.t_gyr) {
        (Some(z), None) if z > -0.99 => 1.0 / (1.0 + z),
        (None, Some(t)) if t > 0.0 => c.scale_of_time(t).min(1.0),
        (None, None) => 1.0,
        _ => {
            return Err(err(
                "bad_request",
                "give a redshift z or a time t_gyr, not both",
            ))
        }
    };
    let octaves = w.params.octaves;
    if a.haloes && !a.cube {
        return Err(err("bad_request", "haloes come with a cube"));
    }
    let fine = if a.strands {
        let f = web_to(&c, &cp, a.seed, a.root, u32::MAX)?;
        let upto = f.finest_octave(a.extent_mpc / f64::from(a.n));
        let growths = f.octave_growths(c.growth(scale), upto);
        Some((f, growths))
    } else {
        None
    };
    if let (Some((f, growths)), false) = (&fine, a.haloes) {
        return Ok(strand_cube(&c, f, growths, scale, &a));
    }
    if a.cube && a.haloes {
        // The cube's galaxies alone (its parcels are the plain cube ask), so
        // a view can show the parcels first and light them after.
        let hs = Haloes {
            cosmo: &c,
            web: &w,
            params: cp.haloes.clone(),
            seed: *a.seed,
            universe: a.root.clone(),
        };
        if let Some(f) = a.galaxy_floor_msun {
            if !(1.0e8..=1.0e15).contains(&f) {
                return Err(err("bad_request", "galaxy_floor_msun must be 1e8 to 1e15"));
            }
        }
        let lp = &sse_cosmos::web_light::WebLightParams {
            floor_msun: a
                .galaxy_floor_msun
                .map_or(cp.web_light.floor_msun, |f| f.max(cp.web_light.floor_msun)),
            ..cp.web_light.clone()
        };
        let es = estimates(&hs, &cp)?;
        let haloes = sse_kept::get::<CubeHaloesStage>(&CubeHaloesAsk {
            cosmology: &c.p,
            web: &w.params,
            haloes: &hs.params,
            seed: a.seed,
            root: a.root,
            floor_msun: lp.floor_msun,
            centre: a.centre,
            extent_mpc: a.extent_mpc,
        });
        let galaxies = sse_cosmos::web_light::cube_galaxies(
            &hs,
            &haloes.0,
            &cp.galaxy,
            &es,
            lp,
            scale,
            octaves - 1,
            fine.as_ref().map(|(f, g)| (f, g.as_slice())),
        );
        return Ok(serde_json::json!({
            "t_gyr": c.time_of_scale(scale),
            "z": 1.0 / scale - 1.0,
            "now_gyr": c.age_gyr(),
            "centre": a.centre,
            "extent": a.extent_mpc,
            "galaxies": galaxies,
            "galaxy_floor_msun": lp.floor_msun,
            "model": ["galaxies: G2's haloes from the web light floor up whose matter started inside the cube, each moved from the peak it collapsed from by the cube's own truncated Zel'dovich step, at its mass then (its own growth history); stars and star formation by the quick estimate (GW2) from its mass and when half of it was in place"],
        }));
    }
    if a.cube {
        let v = w.volume(&c, scale, a.centre, a.extent_mpc, a.n, octaves - 1);
        return Ok(serde_json::json!({
            "t_gyr": c.time_of_scale(scale),
            "z": 1.0 / scale - 1.0,
            "now_gyr": c.age_gyr(),
            "volume": v,
            "model": ["the cosmic web from seeded Gaussian fields grown linearly; each parcel of matter moved by the truncated Zel'dovich approximation (Coles, Melott and Shandarin 1993) and given the room that step leaves it; voids, sheets, filaments and knots by the T-web, its threshold set so voids fill the pack's share of space (G1); a picture of the large-scale pattern, not an N-body simulation"],
        }));
    }
    let s = w.slice(&c, scale, a.centre, a.extent_mpc, a.n, octaves);
    Ok(serde_json::json!({
        "t_gyr": c.time_of_scale(scale),
        "z": 1.0 / scale - 1.0,
        "now_gyr": c.age_gyr(),
        "slice": s,
        "model": ["the cosmic web from seeded Gaussian fields, grown linearly and moved by the Zel'dovich approximation (G1); a picture of the large-scale pattern, not an N-body simulation"],
    }))
}

/// The record of a web cube's haloes: what makes the web and its haloes, the
/// smallest wanted and the cube. Not the time: the haloes are the same at
/// every step, and each step only weighs and moves them.
#[derive(serde::Serialize)]
struct CubeHaloesAsk<'a> {
    cosmology: &'a Params,
    web: &'a WebParams,
    haloes: &'a sse_cosmos::haloes::HaloParams,
    seed: &'a Seed,
    root: &'a Address,
    floor_msun: f64,
    centre: [f64; 3],
    extent_mpc: f64,
}

#[derive(serde::Serialize)]
struct CubeHaloes(Vec<sse_cosmos::haloes::Halo>);

sse_kept::weigh_by_serde!(CubeHaloes);

/// A web cube's haloes (stage `web.cube_haloes`).
struct CubeHaloesStage;

impl sse_kept::Stage for CubeHaloesStage {
    const ID: &'static str = "web.cube_haloes";
    const VERSION: u32 = 1;
    type Ask<'a> = CubeHaloesAsk<'a>;
    type Out = CubeHaloes;
    const WORK: for<'a> fn(&Self::Ask<'a>) -> Self::Out = |a| {
        let c = cosmology(a.cosmology);
        let w = Web::new(&c, a.web.clone(), a.seed, a.root).expect("a web already made once");
        let hs = Haloes {
            cosmo: &c,
            web: &w,
            params: a.haloes.clone(),
            seed: *a.seed,
            universe: a.root.clone(),
        };
        CubeHaloes(sse_cosmos::web_light::cube_haloes(
            &hs,
            a.floor_msun,
            a.centre,
            a.extent_mpc,
        ))
    };
}

thread_local! {
    /// The quick estimate's table (GW2): several hundred galaxies grown once,
    /// the same for every place in one universe, so the last one is kept
    /// (keyed by what it is made from; changes no answer).
    static ESTIMATES: std::cell::RefCell<Option<(String, std::rc::Rc<sse_cosmos::estimate::Estimates>)>> =
        const { std::cell::RefCell::new(None) };
}

/// What galaxies nobody has opened hold, down to the smallest halo with one.
/// Each mass is worked out by who reads it first.
fn estimates(
    hs: &Haloes,
    cp: &CosmologyPack,
) -> Result<std::rc::Rc<sse_cosmos::estimate::Estimates>, Response> {
    let lo = cp.ledger.galaxy_low_msun.min(cp.web_light.floor_msun);
    let key = serde_json::to_string(&(
        physics_key(),
        format!("{:?}", hs.seed),
        hs.universe.to_string(),
        &cp.params,
        &cp.web,
        &cp.haloes,
        &cp.galaxy,
        lo,
    ))
    .map_err(|e| err("internal", e.to_string()))?;
    let kept = |e: &std::cell::RefCell<Option<(String, std::rc::Rc<_>)>>| {
        let e = e.borrow();
        let same = e.as_ref().filter(|(k, _)| *k == key);
        same.map(|(_, t)| std::rc::Rc::clone(t))
    };
    if let Some(t) = ESTIMATES.with(kept) {
        return Ok(t);
    }
    let t = sse_cosmos::estimate::Estimates::later(hs, lo, cp.haloes.max_mass);
    let t = std::rc::Rc::new(t);
    ESTIMATES.with(|w| *w.borrow_mut() = Some((key, t.clone())));
    Ok(t)
}

/// DM3: one cell's matter ledger today.
pub(crate) fn matter_budget(
    seed: &Seed,
    root: &Address,
    cell: [i64; 3],
) -> Result<serde_json::Value, Response> {
    let cp = settings()?;
    let c = cosmology(&cp.params);
    let w = web(&c, &cp, seed, root)?;
    let hs = Haloes {
        cosmo: &c,
        web: &w,
        params: cp.haloes.clone(),
        seed: *seed,
        universe: root.clone(),
    };
    let lp = &cp.ledger;
    let es = estimates(&hs, &cp)?;
    es.work_out_all(&hs, &cp.galaxy);
    let l = sse_cosmos::ledger::cell(&hs, &es, lp, cell);
    let mut v = serde_json::to_value(&l).map_err(|e| err("internal", e.to_string()))?;
    v["model"] = serde_json::json!([
        "matter: the cell's mass from the web's density; dark and ordinary in the universe's shares",
        "haloes: the catalogued ones (G2) and, below the floor, the same mass function down to floor_low_msun; the rest of the dark matter never collapsed into those",
        "reservoirs: the quick estimate (GW2), read off by each halo's mass and by when half of it was in place; hot halo gas is a halo's share of ordinary matter less what its galaxy holds and threw out; gas between galaxies is the rest of the cell's",
        "environments: the T-web at the truncated Zel'dovich smoothing (voids, sheets, filaments, knots) on a grid of equal-mass parcels, each given the room the Zel'dovich step leaves it today",
    ]);
    Ok(v)
}

pub(crate) struct CellAsk<'a> {
    pub seed: &'a Seed,
    pub root: &'a Address,
    pub cell: [i64; 3],
    pub min_mass: f64,
    pub limit: usize,
}

/// One halo cell (G2) for V9's cluster map: its galaxies' haloes, biggest
/// first, down to `min_mass` and at most `limit` of them, with the mass
/// function they were drawn from. Small on purpose: no merger trees.
pub(crate) fn halo_cell(a: CellAsk) -> Result<serde_json::Value, Response> {
    if !(a.min_mass >= 1.0e8 && a.min_mass < 1.0e16) {
        return Err(err("bad_request", "min_mass_msun must be 1e8 to 1e16"));
    }
    if a.limit == 0 || a.limit > 1000 {
        return Err(err("bad_request", "limit must be 1 to 1000"));
    }
    let cp = settings()?;
    let c = cosmology(&cp.params);
    let w = web(&c, &cp, a.seed, a.root)?;
    let hs = Haloes {
        cosmo: &c,
        web: &w,
        params: cp.haloes.clone(),
        seed: *a.seed,
        universe: a.root.clone(),
    };
    let cell = halo_cell_kept(&hs, &cp.galaxy, a.cell);
    let side = cp.haloes.cell_mpc;
    let total = cell.haloes.len();
    let mut list: Vec<&sse_cosmos::haloes::Halo> = cell
        .haloes
        .iter()
        .filter(|h| h.mass >= a.min_mass)
        .collect();
    // Biggest first; ties by address so every device agrees.
    list.order_by(|x, y| {
        y.mass
            .total_cmp(&x.mass)
            .then_with(|| x.address.cmp(&y.address))
    });
    let above = list.len();
    list.truncate(a.limit);
    let t_of_z = |z: f64| c.time_of_scale(1.0 / (1.0 + z));
    let mut cache = sse_cosmos::web::Cache::default();
    let haloes: Vec<serde_json::Value> = list
        .iter()
        .map(|h| {
            // GZ15: its one place today, and its drift.
            let at = hs.place(&mut cache, h, 1.0);
            let major: Vec<&sse_cosmos::haloes::Merger> =
                h.mergers.iter().filter(|m| m.ratio >= cp.haloes.major_ratio).collect();
            serde_json::json!({
                "address": h.address,
                "key": h.address.rsplit_once("/halo:").map_or(h.address.as_str(), |x| x.1).to_string(),
                "mass_msun": h.mass,
                "position_mpc": at.position,
                "start_mpc": at.start,
                "drift_kms": at.velocity_kms,
                "half_mass_gyr": t_of_z(h.z_half),
                "spin": h.spin,
                "fed_until_s": fed_until_s(&c, h),
                "surroundings": h.around,
                "mergers": h.mergers.len(),
                "major_mergers": major.len(),
                "last_major_gyr": major.iter().map(|m| m.t_gyr).fold(None, |a: Option<f64>, t| Some(a.map_or(t, |x| x.max(t)))),
                "neighbour": h.neighbour,
                // GW3: when it falls into that neighbour, and is one with it.
                "falls": h.falls,
            })
        })
        .collect();
    let bins: Vec<serde_json::Value> = cell
        .bins
        .iter()
        .map(|(lm, e, n)| serde_json::json!({ "log10_mass": lm, "expected": e, "drawn": n }))
        .collect();
    Ok(serde_json::json!({
        "address": cell.address,
        "index": cell.index,
        "side_mpc": side,
        "origin_mpc": [a.cell[0] as f64 * side, a.cell[1] as f64 * side, a.cell[2] as f64 * side],
        "delta_l": cell.delta_l,
        "mass_msun": cell.mass,
        "halo_mass_msun": cell.halo_mass,
        "total": total,
        "above_min": above,
        "min_mass_msun": a.min_mass,
        "haloes": haloes,
        "bins": bins,
        "now_gyr": c.age_gyr(),
        "model": [
            "haloes: counts from the Sheth and Tormen 1999 mass function, raised or lowered by the cell's overdensity; each placed on the web's highest nearby peak (G2)",
            "growth and mergers: the Correa et al. 2015 median history with scatter, mergers from the Fakhouri, Ma and Boylan-Kolchin 2010 rate",
            "positions are comoving Mpc today, where the web's Zel'dovich step has carried each halo's matter (GZ15, as the web cube and the sky); start_mpc is where it started, which keys the cell; drift_kms is that step's velocity; a halo is the galaxy's dark matter, the galaxy itself is grown when charted",
        ],
    }))
}

/// TF3's ask: one halo cell's galaxies and a window (universe time, Myr).
pub(crate) struct CellEventsAsk<'a> {
    pub seed: &'a Seed,
    pub root: &'a Address,
    pub home: Option<&'a str>,
    pub cell: [i64; 3],
    pub from_myr: f64,
    pub to_myr: f64,
    pub min_mass: f64,
    pub galaxies: usize,
    pub limit: u64,
    pub kinds: Vec<sse_cosmos::events::Kind>,
}

/// TF3: the supernovae, kilonovae and gamma-ray bursts of one halo cell's
/// galaxies over a window, each galaxy from its own one-zone history
/// (`sse_cosmos::galaxy_events`). The home galaxy is named but left to
/// `read_galaxy_events`, which draws its events in place. A burst is a burst
/// toward home only when home lies inside one of its jets.
pub(crate) fn cell_events(a: CellEventsAsk) -> Result<serde_json::Value, Response> {
    use sse_cosmos::events::Kind;
    use sse_cosmos::galaxy_events as ge;
    if !(a.from_myr.is_finite()
        && a.to_myr.is_finite()
        && a.from_myr < a.to_myr
        && a.from_myr >= 0.0)
    {
        return Err(err(
            "bad_request",
            "the window must run forwards from the origin",
        ));
    }
    if !(a.min_mass >= 1.0e8 && a.min_mass < 1.0e16) {
        return Err(err("bad_request", "min_mass_msun must be 1e8 to 1e16"));
    }
    if a.galaxies == 0 || a.galaxies > 1000 {
        return Err(err("bad_request", "galaxies must be 1 to 1000"));
    }
    let cp = settings()?;
    let c = cosmology(&cp.params);
    let w = web(&c, &cp, a.seed, a.root)?;
    let hs = Haloes {
        cosmo: &c,
        web: &w,
        params: cp.haloes.clone(),
        seed: *a.seed,
        universe: a.root.clone(),
    };
    let home = home_of(&hs, &cp, a.home)?;
    let mut cache = sse_cosmos::web::Cache::default();
    let home_at = hs.place(&mut cache, &home.halo, 1.0).position;
    let cell = halo_cell_kept(&hs, &cp.galaxy, a.cell);
    let mut list: Vec<&sse_cosmos::haloes::Halo> = cell
        .haloes
        .iter()
        .filter(|h| h.mass >= a.min_mass)
        .collect();
    list.order_by(|x, y| {
        y.mass
            .total_cmp(&x.mass)
            .then_with(|| x.address.cmp(&y.address))
    });
    list.truncate(a.galaxies);
    let blocks = ge::Blocks {
        rings: &cp.rings,
        envelope: &cp.envelope,
        events: &cp.events,
    };
    let name = |k: Kind| match k {
        Kind::NeutronStarMerger => "kilonova".to_string(),
        k => crate::adopt::json_name(&k),
    };
    let span = a.to_myr - a.from_myr;
    let mut rows = vec![];
    let mut grown = vec![];
    let mut total = 0.0;
    for h in &list {
        let g = galaxy_kept(&hs, &cp.galaxy, h);
        let at = hs.place(&mut cache, h, 1.0).position;
        let is_home = h.address == home.halo.address;
        let e = ge::expected(&g, &blocks, a.from_myr, a.to_myr);
        let mut ex = serde_json::Map::new();
        let mut rate = serde_json::Map::new();
        for k in &a.kinds {
            ex.insert(name(*k), serde_json::json!(e.of(*k)));
            rate.insert(name(*k), serde_json::json!(e.of(*k) / span));
            if !is_home {
                total += e.of(*k);
            }
        }
        rows.push(serde_json::json!({
            "address": h.address,
            "key": h.address.rsplit_once("/halo:").map_or(h.address.as_str(), |x| x.1).to_string(),
            "position_mpc": at,
            "home": is_home,
            "morphology": g.morphology,
            "disc_kpc": g.now.disc_kpc,
            "expected": ex,
            "rate_per_myr": rate,
        }));
        grown.push((h, g, at, is_home));
    }
    let mut out = serde_json::json!({
        "cell": a.cell,
        "from_myr": a.from_myr,
        "to_myr": a.to_myr,
        "now_myr": c.age_gyr() * 1000.0,
        "home_position_mpc": home_at,
        "galaxies": rows,
        "expected_total": total,
        "kinds": a.kinds.iter().map(|k| name(*k)).collect::<Vec<_>>(),
        "model": [
            "each galaxy's rates from its own history curves with the home galaxy's blocks: core collapse cc_per_mass times the star formation rate; type Ia ia_per_mass through the rings' 1/t delay-time weights; kilonovae nsm_per_ia per type Ia; long bursts grb_per_msun per solar mass formed, cut at high metallicity, divided by the beaming fraction (TF1)",
            "events drawn per galaxy, kind and 100 Myr root by one keyed count split in halves of time, so any window gives the same events; each root holds its middle's rate (fudge register TF-outer-root-rate)",
            "a place in the galaxy's frame (kpc): an exponential disc of its scale length, the gas layer for core collapse and bursts, the thin disc for type Ia and kilonovae; a sphere for an elliptical or a dwarf",
            "a burst shows as a burst only when home lies inside one of its two jets (jet axes point every way, in the web's frame); otherwise it shows as its core-collapse supernova; it reaches home after the light time over the comoving distance today",
            "the home galaxy is named and its events left to read_galaxy_events",
        ],
    });
    if total > a.limit as f64 {
        out["too_many"] = serde_json::json!(true);
        out["events"] = serde_json::json!([]);
        return Ok(out);
    }
    out["too_many"] = serde_json::json!(false);
    let stream = sse_core::draw::Stream::new("cosmos.events.outer.v1").expect("fixed stream name");
    // Light's Myr per Mpc, from the event layer's own light speed.
    let mpc_myr = 1.0e6 / sse_cosmos::events::C_PC_MYR;
    let mut events = vec![];
    for (h, g, at, is_home) in &grown {
        if *is_home {
            continue;
        }
        let addr: Address = h
            .address
            .parse()
            .map_err(|e| err("bad_address", format!("{e:?}")))?;
        let d = sse_core::Draws::new(*a.seed, addr, stream.clone());
        let toward = [home_at[0] - at[0], home_at[1] - at[1], home_at[2] - at[2]];
        let dist = sse_core::math::sqrt(
            toward[0] * toward[0] + toward[1] * toward[1] + toward[2] * toward[2],
        );
        for ev in ge::events(g, &blocks, &d, &a.kinds, a.from_myr, a.to_myr) {
            let aimed = ev
                .jet_axis
                .is_some_and(|x| ge::aimed_along(&cp.events, x, toward));
            let shows = if ev.kind == Kind::GammaRayBurst && !aimed {
                name(Kind::CoreCollapse)
            } else {
                name(ev.kind)
            };
            let mut row = serde_json::json!({
                "galaxy": h.address,
                "kind": name(ev.kind),
                "id": ev.id,
                "t_myr": ev.t_myr,
                "offset_kpc": ev.offset_kpc,
                "shows_as": shows,
            });
            if let Some(x) = ev.jet_axis {
                row["jet_axis"] = serde_json::json!(x);
            }
            if aimed {
                row["toward"] = serde_json::json!([{
                    "system": "home",
                    "distance_mpc": dist,
                    "arrives_myr": ev.t_myr + dist * mpc_myr,
                    "harmful": false,
                }]);
            }
            events.push(row);
        }
    }
    out["events"] = serde_json::json!(events);
    Ok(out)
}

/// What `set_system_age` pins for a reconstructed origin (17.1).
pub(crate) struct OriginAt {
    pub age_gyr: f64,
    /// Campaign time elapsed since the clock was first set, Gyr.
    pub elapsed_gyr: f64,
    pub r_now_kpc: Option<f64>,
    pub phi_now_deg: Option<f64>,
    pub keep_feh: Option<f64>,
    /// GZ13: the system's star slot, whose place now gives the radius and
    /// azimuth when none is stored.
    pub slot: Option<sse_cosmos::stars::StarSystem>,
}

/// One plausible past for a star made older or younger, in the campaign's
/// home galaxy (GZ12: one of the web's own, as the galaxy chart's default).
/// A star is put where its star slot is now (GZ13); one with no slot
/// (a system given whole by the client) at the Sun's radius.
pub(crate) fn reconstruct_origin(
    seed: &Seed,
    root: &Address,
    home: &Galaxies,
    a: OriginAt,
) -> Result<sse_cosmos::origin::Origin, Response> {
    let cp = settings()?;
    let c = cosmology(&cp.params);
    let w = web(&c, &cp, seed, root)?;
    let hs = Haloes {
        cosmo: &c,
        web: &w,
        params: cp.haloes.clone(),
        seed: *seed,
        universe: root.clone(),
    };
    let h = home_of(&hs, &cp, home.halo())?.halo;
    let g = fed_galaxy(&c, &cp, &hs, &h, home.inks(&h.address))?;
    let remains = remains_kept(&g, &cp.stars);
    let g = &*g;
    let addr: Address = h
        .address
        .parse()
        .map_err(|e| err("bad_address", format!("{e:?}")))?;
    let d = rings::evolve(g, &cp.galaxy, &cp.rings, *seed, &addr);
    let env = GalaxyEnvelope {
        galaxy: g,
        disc: &d,
        params: cp.envelope.clone(),
        seed: *seed,
        address: addr,
        remains,
        texture: Default::default(),
        arms: Default::default(),
        layers: Default::default(),
    };
    let now_gyr = g.now.t_gyr + a.elapsed_gyr;
    let at = a
        .slot
        .as_ref()
        .map(|s| crate::slot::polar(s.orbit.xyz(now_gyr * 1000.0)));
    let ask = sse_cosmos::origin::OriginAsk {
        now_gyr,
        age_gyr: a.age_gyr,
        r_now_kpc: a
            .r_now_kpc
            .or(at.map(|p| p.0))
            .unwrap_or_else(|| env.sun_radius_kpc()),
        phi_now_deg: a.phi_now_deg.or(at.map(|p| p.1)).unwrap_or(0.0),
        keep_feh: a.keep_feh,
    };
    Ok(sse_cosmos::origin::reconstruct(&env, &cp.origin, &ask))
}

/// The fact of a kept star (night sky design, Y7a): the whole drawn
/// description is stored, so later fill rules never move it. Kept through
/// the one engine (`levels.rs`), event kind `thing.keep`.
pub const STAR_DESCRIPTION: &str = "star.description";

/// Every promoted star in a chronicle state: the stored descriptions, read
/// back exactly (address order). This is the loader rule for saves: a pin
/// is never redrawn.
pub(crate) fn star_pins(
    state: &sse_chronicle::State,
) -> Result<Vec<sse_cosmos::stars::StarSystem>, Response> {
    let mut out = vec![];
    for f in state.facts.values() {
        if let Some(sse_core::cbor::Value::Text(t)) = f.get(STAR_DESCRIPTION) {
            out.push(
                sse_core::json::from_text(t)
                    .map_err(|e| err("bad_record", format!("stored star: {e}")))?,
            );
        }
    }
    crate::star_engines::lay_on(state, &mut out);
    Ok(out)
}

/// The campaign's home galaxy (GZ12, as `reconstruct_origin`) with G5's
/// stars over it, and the galaxy's now in Myr. `home` is the GM's stored
/// choice, if any, and the galaxies' inked edits (`stored`).
pub(crate) fn with_stars<R>(
    seed: &Seed,
    root: &Address,
    home: &Galaxies,
    params: Option<sse_cosmos::stars::StarParams>,
    f: impl FnOnce(&sse_cosmos::stars::Stars, f64) -> Result<R, Response>,
) -> Result<R, Response> {
    with_world(seed, root, home, params, |st, _, now| f(st, now))
}

/// The cosmos around the campaign's galaxy: the cosmology, the web's
/// haloes and the pack's settings (Y4 reads other galaxies through it).
pub(crate) struct World<'a> {
    pub c: &'a Cosmology,
    pub hs: &'a Haloes<'a>,
    pub cp: &'a CosmologyPack,
    /// Our galaxy's own halo.
    pub host: &'a sse_cosmos::haloes::Halo,
}

/// As `with_stars`, with the world around the galaxy too.
pub(crate) fn with_world<R>(
    seed: &Seed,
    root: &Address,
    home: &Galaxies,
    params: Option<sse_cosmos::stars::StarParams>,
    f: impl FnOnce(&sse_cosmos::stars::Stars, &World, f64) -> Result<R, Response>,
) -> Result<R, Response> {
    let cp = settings()?;
    let c = cosmology(&cp.params);
    let w = web(&c, &cp, seed, root)?;
    let hs = Haloes {
        cosmo: &c,
        web: &w,
        params: cp.haloes.clone(),
        seed: *seed,
        universe: root.clone(),
    };
    let h = home_of(&hs, &cp, home.halo())?.halo;
    let g = fed_galaxy(&c, &cp, &hs, &h, home.inks(&h.address))?;
    let star_params = params.unwrap_or_else(|| cp.stars.clone());
    let remains = remains_kept(&g, &star_params);
    let g = &*g;
    let addr: Address = h
        .address
        .parse()
        .map_err(|e| err("bad_address", format!("{e:?}")))?;
    let d = rings::evolve(g, &cp.galaxy, &cp.rings, *seed, &addr);
    let env = GalaxyEnvelope {
        galaxy: g,
        disc: &d,
        params: cp.envelope.clone(),
        seed: *seed,
        address: addr.clone(),
        remains,
        texture: Default::default(),
        arms: Default::default(),
        layers: Default::default(),
    };
    let st = sse_cosmos::stars::Stars {
        env: &env,
        green: cp.green.clone(),
        params: star_params,
        seed: *seed,
        galaxy: addr,
    };
    let world = World {
        c: &c,
        hs: &hs,
        cp: &cp,
        host: &h,
    };
    f(&st, &world, g.now.t_gyr * 1000.0)
}

/// One 10 pc cell's systems at a time: the fill as today's rules draw it,
/// with the campaign's pins claiming their share first. With no cell, the
/// cell at the Sun's radius.
pub(crate) fn star_cell(
    st: &sse_cosmos::stars::Stars,
    cell: Option<[i64; 3]>,
    t_myr: f64,
    pins: &[sse_cosmos::stars::StarSystem],
) -> Result<serde_json::Value, Response> {
    if !t_myr.is_finite() || t_myr < 0.0 {
        return Err(err("bad_request", "t_myr must be 0 or more"));
    }
    let frame = st.frame_of(t_myr);
    let cell = cell.unwrap_or_else(|| {
        st.cell_at(
            st.from_grid([st.env.sun_radius_kpc() * 1000.0, 0.0, 0.0], t_myr),
            t_myr,
        )
    });
    let systems = st
        .cell(cell, frame, pins)
        .map_err(|e| err("bad_request", e))?;
    let rows: Vec<serde_json::Value> = systems
        .iter()
        .map(|s| {
            let at = st.at(s, t_myr);
            serde_json::json!({
                "address": s.address.to_string(),
                "pinned": s.pinned,
                "drawn_in": {"cell": s.cell, "frame": s.frame, "slot": s.slot},
                "mass_msun": s.mass_msun,
                "companions": s.companions,
                "birth_gyr": s.birth_gyr,
                "feh": s.feh,
                "xyz_pc": at.xyz_pc,
                "state": at.state,
            })
        })
        .collect();
    Ok(serde_json::json!({
        "galaxy": st.galaxy.to_string(),
        "cell": cell,
        "frame": frame,
        "frame_start_myr": frame as f64 * st.params.frame_myr,
        "t_myr": t_myr,
        "cell_pc": st.params.cell_pc,
        "expected": st.expected(cell, frame),
        "pins": systems.iter().filter(|s| s.pinned).count(),
        "systems": rows,
        "model": [
            "fill: a Poisson count from the G4 envelope at the cell's centre, then per system its birth, Kroupa IMF mass, companions, abundances and an epicyclic orbit, keyed by cell and frame (G5)",
            "pins: promoted systems are stored whole in the record and read back as stored; they claim their share of the cell's count first, so nothing is counted twice",
        ],
    }))
}

#[cfg(test)]
mod tests {
    use super::{settings, star_cell, star_pins, with_stars};
    use crate::Kernel;

    fn open() -> Kernel {
        open_in("g3")
    }

    fn open_in(seed: &str) -> Kernel {
        let mut k = Kernel::new();
        let r = k.handle_json(&format!(
            r#"{{"op":"open_universe","id":"{seed}","seed":"{seed}"}}"#
        ));
        assert!(r.contains("universe_opened"), "{r}");
        k
    }

    fn ask(k: &mut Kernel, req: &str) -> serde_json::Value {
        serde_json::from_str(&k.handle_json(req)).unwrap()
    }

    #[test]
    fn galaxy_chart_matches_the_g3_golden_and_is_repeatable() {
        let mut k = open();
        let r = ask(
            &mut k,
            r#"{"op":"galaxy_chart","halo":"milky-way-like","place_kpc":8.0}"#,
        );
        assert_eq!(r["type"], "galaxy_charted", "{r}");
        let c = &r["chart"];
        // The same galaxy as G3's golden (seed g3, universe g3).
        assert_eq!(c["morphology"], "barred");
        assert_eq!(c["halo"], "u:g3/halo:milky-way-like");
        let golden: serde_json::Value = serde_json::from_str(
            &std::fs::read_to_string(
                std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
                    .join("../../tests/golden/galaxy.json"),
            )
            .unwrap(),
        )
        .unwrap();
        // G3's golden is the galaxy unfed; the chart's is fed by its
        // tree (GH3), with about the same stars, since what arrives was
        // taken back from its smooth inflow.
        // Asked of the small one: in the middle one an early collision
        // feeds the unfed galaxy's black hole enough to end its star
        // making, and a companion's gas is not yet handed over that way
        // (fudge AM5-companion-gas).
        let small = ask(&mut k, r#"{"op":"galaxy_chart","halo":"dwarf"}"#);
        let g = &golden["galaxies"][0];
        let stars = small["chart"]["now"]["stars"].as_f64().unwrap();
        let r_stars = stars / g["stars"].as_f64().unwrap();
        assert!((0.7..1.3).contains(&r_stars), "{r_stars}");
        let a = &c["assembly"];
        assert!(a["members"].as_u64().unwrap() > 20, "{a}");
        assert!(!a["marks"].as_array().unwrap().is_empty());
        assert!(a["exsitu_msun"].as_f64().unwrap() > 0.0);
        assert_eq!(c["rings"].as_array().unwrap().len(), 24);
        assert!(c["history"].as_array().unwrap().len() > 10);
        assert!(c["green_bands"]
            .as_array()
            .unwrap()
            .iter()
            .any(|b| !b["habitable"].is_null()));
        assert!(c["place"]["local"]["feh"].is_number());
        assert!(c["epochs"].as_array().unwrap().len() > 3);
        let again = ask(
            &mut k,
            r#"{"op":"galaxy_chart","halo":"milky-way-like","place_kpc":8.0}"#,
        );
        assert_eq!(r, again);
        let bad = ask(&mut k, r#"{"op":"galaxy_chart","halo":"andromeda"}"#);
        assert_eq!(bad["code"], "unknown_halo");
    }

    #[test]
    fn inked_history_changes_only_what_comes_after() {
        let mut k = open();
        let base = ask(&mut k, r#"{"op":"galaxy_chart","halo":"milky-way-like"}"#);
        let c0 = &base["chart"];
        assert!(c0["compare"].is_null());
        let mergers = c0["mergers"].as_array().unwrap();
        let events = c0["events"].as_array().unwrap();
        let own = events.iter().filter(|e| e["kind"] == "merger").count();
        assert_eq!(own, mergers.len(), "every halo merger is an event");
        // Ink a major merger at 8 Gyr: the galaxy changes from 8 Gyr on, not before.
        let r = ask(
            &mut k,
            r#"{"op":"galaxy_chart","halo":"milky-way-like","edits":[{"kind":"merger","t_gyr":8.0,"ratio":0.5}]}"#,
        );
        let c = &r["chart"];
        assert_eq!(r["type"], "galaxy_charted", "{r}");
        let first = c["compare"]["first_change_gyr"].as_f64().unwrap();
        assert!((7.9..8.2).contains(&first), "{first}");
        assert!(c["events"]
            .as_array()
            .unwrap()
            .iter()
            .any(|e| e["id"] == "edit/0"));
        assert_ne!(c["now"]["bulge"], c0["now"]["bulge"]);
        for (a, b) in c["history"]
            .as_array()
            .unwrap()
            .iter()
            .zip(c0["history"].as_array().unwrap())
        {
            if a["t_gyr"].as_f64().unwrap() < 7.9 {
                assert_eq!(a, b, "history before the edit is untouched");
            }
        }
        // A bad edit is refused.
        let bad = ask(
            &mut k,
            r#"{"op":"galaxy_chart","halo":"dwarf","edits":[{"kind":"remove_merger","index":999}]}"#,
        );
        assert_eq!(bad["code"], "bad_edit", "{bad}");
    }

    /// DM3 through the kernel: the ledger closes and is repeatable.
    #[test]
    fn matter_budget_closes_and_is_repeatable() {
        let mut k = open();
        let r = ask(&mut k, r#"{"op":"matter_budget","cell":[0,0,0]}"#);
        assert_eq!(r["type"], "matter_budgeted", "{r}");
        let b = &r["budget"];
        let f = |p: &str, q: &str| b[p][q].as_f64().unwrap();
        let dark = f("dark", "catalogued_haloes")
            + f("dark", "haloes_below_floor")
            + f("dark", "never_collapsed");
        let ord: f64 = [
            "stars",
            "cold_gas",
            "hot_gas",
            "thrown_out",
            "black_holes",
            "between_galaxies",
        ]
        .iter()
        .map(|q| f("ordinary", q))
        .sum();
        let m = b["matter_msun"].as_f64().unwrap();
        assert!(((dark + ord) / m - 1.0).abs() < 1e-9, "{b}");
        assert_eq!(b["environments"].as_array().unwrap().len(), 4);
        let again = ask(&mut k, r#"{"op":"matter_budget","cell":[0,0,0]}"#);
        assert_eq!(r, again);
    }

    #[test]
    fn web_slice_grows_contrast_with_time() {
        let mut k = open();
        let early = ask(
            &mut k,
            r#"{"op":"web_slice","z":3.0,"extent_mpc":100,"n":16}"#,
        );
        let now = ask(&mut k, r#"{"op":"web_slice","extent_mpc":100,"n":16}"#);
        assert_eq!(now["type"], "web_sliced", "{now}");
        let spread = |v: &serde_json::Value| {
            let d: Vec<f64> = v["web"]["slice"]["density"]
                .as_array()
                .unwrap()
                .iter()
                .map(|x| x.as_f64().unwrap())
                .collect();
            assert_eq!(d.len(), 256);
            d.iter().fold(0.0_f64, |a, x| a.max(*x)) - d.iter().fold(f64::MAX, |a, x| a.min(*x))
        };
        assert!(spread(&now) > spread(&early), "the foam grows its contrast");
        assert!(now["web"]["t_gyr"].as_f64().unwrap() > early["web"]["t_gyr"].as_f64().unwrap());
        let bad = ask(&mut k, r#"{"op":"web_slice","extent_mpc":100,"n":1000}"#);
        assert_eq!(bad["code"], "bad_request");
        let mut fresh = Kernel::new();
        let none = ask(&mut fresh, r#"{"op":"web_slice","extent_mpc":100,"n":16}"#);
        assert_eq!(none["code"], "no_universe");
    }
    #[test]
    fn a_web_cube_gives_parcels_for_the_3d_view() {
        let mut k = open();
        let r = ask(
            &mut k,
            r#"{"op":"web_slice","cube":true,"extent_mpc":128,"n":12}"#,
        );
        assert_eq!(r["type"], "web_sliced", "{r}");
        let v = &r["web"]["volume"];
        assert_eq!(v["position"].as_array().unwrap().len(), 12 * 12 * 12 * 3);
        let env = v["environment"].as_array().unwrap();
        let room: Vec<f64> = v["room"]
            .as_array()
            .unwrap()
            .iter()
            .map(|x| x.as_f64().unwrap())
            .collect();
        let total: f64 = room.iter().sum();
        let void_room: f64 = env
            .iter()
            .zip(&room)
            .filter(|(e, _)| *e == "void")
            .map(|(_, r)| r)
            .sum();
        let void_mass = env.iter().filter(|e| *e == "void").count() as f64 / env.len() as f64;
        assert!(
            void_mass < void_room / total,
            "voids hold less matter than space"
        );
        let big = ask(
            &mut k,
            r#"{"op":"web_slice","cube":true,"extent_mpc":128,"n":64}"#,
        );
        assert_eq!(big["code"], "bad_request");
    }
    #[test]
    fn a_web_cube_with_haloes_gives_its_galaxies() {
        let mut k = open();
        let r = ask(
            &mut k,
            r#"{"op":"web_slice","cube":true,"haloes":true,"extent_mpc":40,"n":8}"#,
        );
        assert_eq!(r["type"], "web_sliced", "{r}");
        let w = &r["web"];
        let floor = w["galaxy_floor_msun"].as_f64().unwrap();
        let gals = w["galaxies"].as_array().unwrap();
        assert!(!gals.is_empty(), "{w}");
        for g in gals {
            assert!(g["halo_msun"].as_f64().unwrap() >= floor);
            assert!(g["stars_msun"].as_f64().unwrap() > 0.0);
        }
        // The galaxies come alone; the parcels are the plain cube.
        assert!(w.get("volume").is_none());
        let plain = ask(
            &mut k,
            r#"{"op":"web_slice","cube":true,"extent_mpc":40,"n":8}"#,
        );
        assert!(plain["web"].get("galaxies").is_none());
        let flat = ask(
            &mut k,
            r#"{"op":"web_slice","haloes":true,"extent_mpc":40,"n":8}"#,
        );
        assert_eq!(flat["code"], "bad_request");
        // A higher floor keeps to the bigger haloes.
        let few = ask(
            &mut k,
            r#"{"op":"web_slice","cube":true,"haloes":true,"galaxy_floor_msun":1e12,"extent_mpc":40,"n":8}"#,
        );
        assert_eq!(few["web"]["galaxy_floor_msun"], 1.0e12);
        assert!(few["web"]["galaxies"].as_array().unwrap().len() < gals.len());
    }
    #[test]
    fn a_cell_lists_its_haloes_and_one_can_be_charted() {
        let mut k = open();
        let c = ask(&mut k, r#"{"op":"halo_cell","cell":[0,0,0]}"#);
        let c = &c["cell"];
        let hs = c["haloes"].as_array().unwrap();
        assert!(!hs.is_empty(), "{c}");
        let m: Vec<f64> = hs
            .iter()
            .map(|h| h["mass_msun"].as_f64().unwrap())
            .collect();
        assert!(m.windows(2).all(|w| w[0] >= w[1]), "biggest first");
        assert!(c["halo_mass_msun"].as_f64().unwrap() <= c["mass_msun"].as_f64().unwrap());
        let again = ask(&mut k, r#"{"op":"halo_cell","cell":[0,0,0]}"#);
        assert_eq!(c, &again["cell"]);
        let key = hs[0]["key"].as_str().unwrap();
        let g = ask(
            &mut k,
            &format!(r#"{{"op":"galaxy_chart","cell":[0,0,0],"halo":"halo:{key}"}}"#),
        );
        assert_eq!(g["chart"]["halo"], hs[0]["address"]);
        assert!((g["chart"]["halo_mass_msun"].as_f64().unwrap() - m[0]).abs() < 1.0);
        let bad = k.handle_json(r#"{"op":"galaxy_chart","cell":[0,0,0],"halo":"halo:99999"}"#);
        assert!(bad.contains("unknown_halo"), "{bad}");
    }

    /// Stars brighter than V = 3, 4 and 5 over the whole sky: about 171, 513
    /// and 1,602 (the standard cumulative counts, as tabulated at
    /// https://en.wikipedia.org/wiki/Apparent_magnitude and
    /// https://oeis.org/A053406).
    const REAL_SKY: [(f64, f64); 3] = [(3.0, 171.0), (4.0, 513.0), (5.0, 1602.0)];

    /// How many times the real count home's sky may show.
    const SKY_AT_MOST: f64 = 1.5;

    fn n_brighter(sky: &serde_json::Value, mag: f64) -> f64 {
        sky["counts"]
            .as_array()
            .unwrap()
            .iter()
            .find(|c| c["mag"].as_f64() == Some(mag))
            .map_or(0.0, |c| c["n"].as_f64().unwrap())
    }

    /// How many stars show from the Sun's place. One home's count swings by a
    /// third with where the arms and clusters fall (V < 3 from 197 to 299), so
    /// it is the mean over nine universes' homes that is held to the real sky:
    /// no fewer than 1 in 1.5 and no more than `SKY_AT_MOST` times. They come out
    /// high, as home makes stars faster than the Milky Way does (the package log).
    #[test]
    fn the_sky_from_the_suns_place_counts_like_the_real_one() {
        let count = |seed: &str| {
            let r = ask(
                &mut open_in(seed),
                r#"{"op":"sky_from_here","limit_mag":5,"bands":["V"],"galaxies":false}"#,
            );
            assert_eq!(r["type"], "sky", "{r}");
            REAL_SKY.map(|(mag, _)| n_brighter(&r["sky"], mag))
        };
        let all = crate::nine_homes::read(count);
        for (i, (mag, real)) in REAL_SKY.into_iter().enumerate() {
            let n = all.iter().map(|c| c[i]).sum::<f64>() / all.len() as f64;
            assert!(
                n > real / 1.5 && n < real * SKY_AT_MOST,
                "V < {mag}: {n} against {real} ({all:?})"
            );
        }
    }

    #[test]
    fn the_sky_from_the_suns_place_is_made_of_its_stars() {
        // On the universe's own home: its place is looked for by the Sun's
        // surroundings (GZ12b), so the counts hold away from the reference galaxy.
        let mut k = open();
        let r = ask(
            &mut k,
            r#"{"op":"sky_from_here","limit_mag":5,"bands":["B","V"],"galaxies":false}"#,
        );
        assert_eq!(r["type"], "sky", "{r}");
        let sky = &r["sky"];
        // This one home's counts, by the same limits.
        for (mag, real) in REAL_SKY {
            let n = n_brighter(sky, mag);
            assert!(
                n > real / 1.5 && n < real * SKY_AT_MOST,
                "V < {mag}: {n} against {real}"
            );
        }
        let stars = sky["stars"].as_array().unwrap();
        assert!(!stars.is_empty());
        // Brightest first, each at or above the limit.
        for w in stars.windows(2) {
            assert!(w[0]["mag"].as_f64() <= w[1]["mag"].as_f64());
        }
        assert!(stars.iter().all(|s| s["mag"].as_f64().unwrap() <= 5.0));
        // Dust reddens: B-V excess is positive wherever A_V is.
        let s = stars
            .iter()
            .find(|s| s["a_v"].as_f64().unwrap() > 0.05)
            .unwrap();
        assert!(s["colours"][0]["excess"].as_f64().unwrap() > 0.0, "{s}");

        // A point's magnitude is its system's: a single star's photosphere
        // read through the same sight line gives the same V.
        let one = stars
            .iter()
            .find(|s| s["double"] == false && s["mag"].as_f64().unwrap() > 3.0)
            .unwrap();
        let c = &one["components"][0];
        let pc = sse_core::Units::standard().get("pc").unwrap().scale;
        let p = ask(
            &mut k,
            &serde_json::json!({
                "op": "read_photometry",
                "bands": ["V"],
                "stars": [{
                    "temperature_k": c["teff_k"],
                    "radius_m": c["radius_m"],
                    "distance_m": one["distance_pc"].as_f64().unwrap() * pc,
                    "a_v": one["a_v"],
                }],
            })
            .to_string(),
        );
        let v = p["stars"][0]["magnitudes"][0]["m_vega"].as_f64().unwrap();
        assert!((v - one["mag"].as_f64().unwrap()).abs() < 1e-9, "{v} {one}");

        // The star the sky finds is the one its cell draws.
        let addr = one["address"].as_str().unwrap();
        // The star cell is the last cell in the address (GZ12: the galaxy's
        // own halo cell comes before it).
        let cell: Vec<i64> = addr
            .rsplit("cell:")
            .next()
            .unwrap()
            .split('/')
            .next()
            .unwrap()
            .split('_')
            .map(|x| x.parse().unwrap())
            .collect();
        let drawn = ask(
            &mut k,
            &format!(
                r#"{{"op":"star_cell","cell":[{},{},{}],"t_myr":{}}}"#,
                cell[0], cell[1], cell[2], sky["t_myr"]
            ),
        );
        let row = drawn["cell"]["systems"]
            .as_array()
            .unwrap()
            .iter()
            .find(|s| s["address"] == addr)
            .unwrap_or_else(|| panic!("{addr} not drawn in its cell"));
        assert_eq!(row["companions"].as_array().unwrap().len(), 0);
    }

    #[test]
    fn the_sky_as_columns_is_the_same_stars_at_a_tenth_of_the_bytes() {
        // Y5b: the drawing form (`points`) carries the same stars, in the
        // same order, with the same magnitudes, as the object form; and the
        // Sun from 1 au, the white every picture's stars are a share of
        // (its temperature read off the sheet in force, so the sheet is loaded).
        let mut k = Kernel::new();
        let root = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..");
        let sheet = std::fs::read_to_string(root.join("packs/base-reference/pack.json")).unwrap();
        let r = k.handle_json(&format!(r#"{{"op":"load_stack","packs":[{sheet}]}}"#));
        assert!(r.contains("stack_loaded"), "{}", &r[..r.len().min(300)]);
        let r = k.handle_json(r#"{"op":"open_universe","id":"g3","seed":"g3"}"#);
        assert!(r.contains("universe_opened"), "{r}");
        let objects = r#"{"op":"sky_from_here","limit_mag":4,"bands":["B","V"],"galaxies":false}"#;
        let columns = r#"{"op":"sky_from_here","limit_mag":4,"bands":["B","V"],"galaxies":false,"points":true}"#;
        let a = ask(&mut k, objects);
        let b = ask(&mut k, columns);
        assert_eq!(b["type"], "sky", "{b}");
        let stars = a["sky"]["stars"].as_array().unwrap();
        let p = &b["sky"]["points"];
        let n = p["n"].as_u64().unwrap() as usize;
        assert!(n > 50, "{n}");
        assert_eq!(n, stars.len());
        assert!(b["sky"].get("stars").is_none());
        assert_eq!(p["dir"].as_array().unwrap().len(), 3 * n);
        for col in [
            "address",
            "distance_pc",
            "light_time_yr",
            "teff_k",
            "luminosity_lsun",
            "double",
            "pinned",
        ] {
            assert_eq!(p[col].as_array().unwrap().len(), n, "{col}");
        }
        for (i, s) in stars.iter().enumerate() {
            assert_eq!(p["address"][i], s["address"]);
            for (j, band) in ["B", "V"].iter().enumerate() {
                let m = s["magnitudes"][j]["m_vega"].as_f64().unwrap();
                let c = p["mag"][*band][i].as_f64().unwrap();
                assert!((m - c).abs() <= 5e-5, "{band} {m} {c}");
            }
            for d in 0..3 {
                let x = s["dir"][d].as_f64().unwrap();
                assert!((x - p["dir"][3 * i + d].as_f64().unwrap()).abs() <= 5e-7);
            }
        }
        // The Sun's photosphere as a 5,772 K blackbody from 1 au: V is
        // -26.76 measured (Willmer 2018); a blackbody lands within 0.15.
        let v_sun = b["sky"]["sun_mag"]["V"].as_f64().unwrap();
        assert!((v_sun + 26.76).abs() < 0.15, "{v_sun}");
        assert!(b["sky"]["sun_mag"]["B"].as_f64().unwrap() > v_sun);
        // No observer system, no system frame.
        assert!(b["sky"]["system_frame"].is_null());
        // About a tenth of the bytes.
        let (la, lb) = (a.to_string().len(), b.to_string().len());
        assert!(lb * 4 < la, "{lb} against {la}");
    }

    #[test]
    fn the_sky_is_the_same_twice_and_a_promoted_star_appears_once() {
        use sse_core::math as m;
        let mut k = open();
        let q = r#"{"op":"sky_from_here","limit_mag":3,"galaxies":false,"cone":{"l_deg":90,"b_deg":0,"half_angle_deg":60}}"#;
        let a = ask(&mut k, q);
        assert_eq!(a["type"], "sky", "{a}");
        let b = ask(&mut k, q);
        assert_eq!(a, b);
        // Every star is inside the cone.
        let stars = a["sky"]["stars"].as_array().unwrap();
        assert!(stars.len() > 5, "{}", a["sky"]["counts"]);
        for s in stars {
            let (l, bb) = (s["l_deg"].as_f64().unwrap(), s["b_deg"].as_f64().unwrap());
            let (l, bb) = (l.to_radians(), bb.to_radians());
            let cos = m::cos(bb) * m::sin(l); // cos of the angle to (l 90, b 0)
            assert!(cos >= m::cos(60f64.to_radians()) - 1e-9, "{s}");
        }
        // Promote one: it is still there once, now pinned, as bright.
        let pick = &stars[stars.len() / 2];
        let addr = pick["address"].as_str().unwrap();
        let p = ask(
            &mut k,
            &format!(r#"{{"op":"promote_star","address":"{addr}"}}"#),
        );
        assert_eq!(p["type"], "star_promoted", "{p}");
        let c = ask(&mut k, q);
        let after = c["sky"]["stars"].as_array().unwrap();
        let hits: Vec<_> = after.iter().filter(|s| s["address"] == addr).collect();
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0]["pinned"], true);
        assert_eq!(hits[0]["mag"], pick["mag"]);
        assert_eq!(after.len(), stars.len());
    }

    #[test]
    fn other_galaxies_shine_as_their_mass_and_distance_say() {
        // A Milky Way calibration check: on the median reference galaxy
        // (GZ12; the web's real homes scatter, fudge register).
        super::use_reference_home();
        let mut k = open();
        let q = r#"{"op":"sky_from_here","limit_mag":9,"bands":["B","V"],"stars":false}"#;
        let r = ask(&mut k, q);
        assert_eq!(r["type"], "sky", "{r}");
        let sky = &r["sky"];
        assert!(sky["stars"].as_array().unwrap().is_empty());
        let gs = sky["galaxies"].as_array().unwrap();
        assert!(gs.len() >= 3, "{}", sky["galaxy_walk"]);
        for w in gs.windows(2) {
            assert!(w[0]["mag"].as_f64() <= w[1]["mag"].as_f64());
        }
        // The Sun's absolute V, from its own photosphere at 10 pc.
        let pc = sse_core::Units::standard().get("pc").unwrap().scale;
        let sun = ask(
            &mut k,
            &serde_json::json!({"op": "read_photometry", "bands": ["V"], "stars": [{
                "temperature_k": 5772.0, "luminosity_w": 3.828e26, "distance_m": 10.0 * pc}]})
            .to_string(),
        );
        let sun_v = sun["stars"][0]["magnitudes"][0]["m_vega"].as_f64().unwrap();
        // The brightest galaxy beyond our own halo (satellites are tested
        // apart).
        let g = gs.iter().find(|g| g["satellite"] != true).unwrap();
        let d = g["distance_mpc"].as_f64().unwrap();
        let z = g["redshift"].as_f64().unwrap();
        let v = g["magnitudes"][1]["m_vega"].as_f64().unwrap();
        let abs_v = g["absolute"][1]["m_vega"].as_f64().unwrap();
        let ext = g["magnitudes"][1]["extinction"].as_f64().unwrap();
        // Distance modulus with the luminosity distance; the K-correction
        // is tiny this close.
        let dm = 5.0 * sse_core::math::log10((1.0 + z) * d * 1.0e6 / 10.0);
        assert!((v - ext - abs_v - dm).abs() < 0.05, "{g}");
        // Mass-to-light in V of a galaxy with stars of every age: 0.3 to 5.
        let l_v = sse_core::math::pow(10.0, (sun_v - abs_v) / 2.5);
        let ml = g["stellar_mass_msun"].as_f64().unwrap() / l_v;
        assert!(ml > 0.3 && ml < 5.0, "M/L_V {ml}: {g}");
        // Seen as it was: the look-back is the light time, 3.26 Myr per Mpc
        // this close.
        let lb = g["lookback_myr"].as_f64().unwrap();
        assert!((lb / (d * 3.2616) - 1.0).abs() < 0.03, "{lb} for {d} Mpc");
        assert!(z > 0.0 && z < 0.01);

        // The same halo through the galaxy chart has the same stellar mass.
        let addr = g["address"].as_str().unwrap();
        let cell: Vec<i64> = addr
            .split("cell:")
            .nth(1)
            .unwrap()
            .split('/')
            .next()
            .unwrap()
            .split('.')
            .map(|x| x.parse().unwrap())
            .collect();
        let halo = addr.rsplit('/').next().unwrap();
        let chart = ask(
            &mut k,
            &format!(
                r#"{{"op":"galaxy_chart","cell":[{},{},{}],"halo":"{halo}"}}"#,
                cell[0], cell[1], cell[2]
            ),
        );
        assert_eq!(chart["chart"]["halo"], g["address"], "{chart}");
        // The sky shows its unfed envelope ("about"); the chart follows its
        // whole tree (GH3), so the two agree to a few tenths.
        assert_eq!(g["about"], true);
        let r = chart["chart"]["now"]["stars"].as_f64().unwrap()
            / g["stellar_mass_now_msun"].as_f64().unwrap();
        assert!((0.7..1.3).contains(&r), "{r}");

        // Order independence: a narrow field around it finds it unchanged.
        let (l, b) = (g["l_deg"].as_f64().unwrap(), g["b_deg"].as_f64().unwrap());
        let narrow = ask(
            &mut k,
            &format!(
                r#"{{"op":"sky_from_here","limit_mag":9,"bands":["B","V"],"stars":false,"cone":{{"l_deg":{l},"b_deg":{b},"half_angle_deg":5}}}}"#
            ),
        );
        let found: Vec<_> = narrow["sky"]["galaxies"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|x| x["address"] == g["address"])
            .collect();
        assert_eq!(found.len(), 1);
        assert_eq!(found[0], g);
    }

    #[test]
    fn a_sky_ask_out_of_range_is_refused() {
        let mut k = open();
        for q in [
            r#"{"op":"sky_from_here","t_myr":-1}"#,
            r#"{"op":"sky_from_here","limit_mag":31}"#,
            r#"{"op":"sky_from_here","band":"Q"}"#,
            r#"{"op":"sky_from_here","observer":"u:g3/halo:nowhere"}"#,
        ] {
            let r = ask(&mut k, q);
            assert_eq!(r["type"], "error", "{q}: {r}");
        }
    }

    #[test]
    fn a_promoted_star_is_stored_whole_and_survives_new_fill_rules() {
        let mut k = open();
        let c = ask(&mut k, r#"{"op":"star_cell"}"#);
        assert_eq!(c["type"], "star_celled", "{c}");
        let cell = &c["cell"];
        let systems = cell["systems"].as_array().unwrap();
        assert!(systems.len() > 3, "{cell}");
        assert_eq!(cell["pins"], 0);
        let pick = systems[systems.len() / 2]["address"]
            .as_str()
            .unwrap()
            .to_string();
        let p = ask(
            &mut k,
            &format!(r#"{{"op":"promote_star","address":"{pick}"}}"#),
        );
        assert_eq!(p["type"], "star_promoted", "{p}");
        assert_eq!(p["already"], false);
        assert!(p["event_id"].is_string());
        // Read again: the same systems, one now pinned, the same numbers.
        let again = ask(&mut k, r#"{"op":"star_cell"}"#);
        let rows = again["cell"]["systems"].as_array().unwrap();
        assert_eq!(rows.len(), systems.len());
        for (a, b) in rows.iter().zip(systems) {
            assert_eq!(a["address"], b["address"]);
            assert_eq!(a["mass_msun"], b["mass_msun"]);
            assert_eq!(a["xyz_pc"], b["xyz_pc"]);
            assert_eq!(a["pinned"], a["address"] == pick.as_str());
        }
        // Promoting it again writes nothing.
        let twice = ask(
            &mut k,
            &format!(r#"{{"op":"promote_star","address":"{pick}"}}"#),
        );
        assert_eq!(twice["already"], true);
        assert_eq!(twice["state_hash"], p["state_hash"]);
        assert_eq!(twice["description"], p["description"]);
        // A save with the pin loads it unchanged.
        let ex = ask(&mut k, r#"{"op":"export_chronicle"}"#);
        let mut k2 = Kernel::new();
        let r = k2.handle_json(
            &serde_json::json!({"op": "import_chronicle", "export": ex["export"]}).to_string(),
        );
        assert!(!r.contains("\"error\""), "{r}");
        let loaded = ask(&mut k2, r#"{"op":"star_cell"}"#);
        assert_eq!(loaded["cell"], again["cell"]);
        // New fill rules (new draw keys) redraw the fill, never the pin.
        let u = k.universe().unwrap();
        let pins = star_pins(
            &u.chronicle
                .state_at(sse_chronicle::UniverseTime::seconds(i64::MAX)),
        )
        .unwrap();
        assert_eq!(pins.len(), 1);
        let stored: sse_cosmos::stars::StarSystem =
            serde_json::from_value(p["description"].clone()).unwrap();
        assert_eq!(pins[0], stored);
        let t = again["cell"]["t_myr"].as_f64().unwrap();
        let cell_ix: [i64; 3] = serde_json::from_value(again["cell"]["cell"].clone()).unwrap();
        let base = settings().unwrap().stars;
        let v2 = sse_cosmos::stars::StarParams {
            key_version: base.key_version + 1,
            ..base
        };
        let redrawn = with_stars(
            &u.seed,
            &u.root,
            &super::Galaxies::default(),
            Some(v2),
            |st, _| star_cell(st, Some(cell_ix), t, &pins),
        )
        .unwrap();
        let r2 = redrawn["systems"].as_array().unwrap();
        let mine: Vec<&serde_json::Value> = r2
            .iter()
            .filter(|s| s["address"] == pick.as_str())
            .collect();
        assert_eq!(mine.len(), 1);
        let before = rows.iter().find(|s| s["address"] == pick.as_str()).unwrap();
        assert_eq!(mine[0], before, "the pin reads bit-identical");
        let others = |v: &[serde_json::Value]| -> Vec<serde_json::Value> {
            v.iter()
                .filter(|s| s["address"] != pick.as_str())
                .map(|s| s["mass_msun"].clone())
                .collect()
        };
        assert_ne!(others(r2), others(rows), "the fill was redrawn");
        // Bad addresses are refused.
        let bad = ask(&mut k, r#"{"op":"promote_star","address":"u:g3/sys:1"}"#);
        assert_eq!(bad["type"], "error", "{bad}");
    }

    #[test]
    fn satellite_paths_are_asked_for_and_end_where_the_sky_puts_each_survivor() {
        // A universe whose home has a satellite torn apart (8 in 10 do;
        // "g3", whose home misses the wish since 7 Dec 2026, has none).
        let mut k = open_in("gz12c");
        let plain = ask(
            &mut k,
            r#"{"op":"sky_from_here","limit_mag":30,"bands":["V"],"stars":false}"#,
        );
        // Off by default: the sky's answer does not change.
        assert!(plain["sky"]["galaxy_walk"]["satellites"]
            .get("paths")
            .is_none());
        let r = ask(
            &mut k,
            r#"{"op":"sky_from_here","limit_mag":30,"bands":["V"],"stars":false,"satellite_paths":true}"#,
        );
        assert_eq!(r["sky"]["galaxies"], plain["sky"]["galaxies"]);
        let walk = &r["sky"]["galaxy_walk"]["satellites"];
        let paths = walk["paths"].as_array().unwrap();
        // One path for every member followed, whatever became of it.
        assert_eq!(paths.len() as f64, walk["subhaloes"].as_f64().unwrap());
        let merged = paths.iter().filter(|p| p["fate"] == "merged").count();
        assert_eq!(merged as f64, walk["merged"].as_f64().unwrap());
        assert!(paths.iter().any(|p| p["fate"] == "torn apart"), "{walk}");
        let now = r["sky"]["t_myr"].as_f64().unwrap() / 1000.0;
        let r200 = walk["r200_kpc"].as_f64().unwrap();
        let c = walk["centre_kpc"].as_array().unwrap();
        let c: Vec<f64> = c.iter().map(|v| v.as_f64().unwrap()).collect();
        for p in paths {
            let pts = p["path"].as_array().unwrap();
            let t0 = pts[0][0].as_f64().unwrap();
            assert!(
                (t0 - p["infall_gyr"].as_f64().unwrap()).abs() < 1.0e-9,
                "{p}"
            );
            // Time runs forward along it, and it starts at the host's edge
            // then (smaller than now for an early infall), never past
            // today's.
            let ts: Vec<f64> = pts.iter().map(|x| x[0].as_f64().unwrap()).collect();
            assert!(ts.windows(2).all(|w| w[1] > w[0]), "{p}");
            let r0 = sse_core::math::sqrt(
                (0..3)
                    .map(|i| {
                        let d = pts[0][i + 1].as_f64().unwrap() - c[i];
                        d * d
                    })
                    .sum::<f64>(),
            );
            assert!(r0 > 1.0 && r0 < 1.5 * r200, "{r0} {p}");
            if p["fate"] == "merged" {
                assert!(ts.last().unwrap() <= &(now + 1.0e-9));
            } else {
                assert!((ts.last().unwrap() - now).abs() < 1.0e-6, "{p}");
            }
        }
        // A survivor's path ends where the sky puts it: its direction times
        // its distance from the observer.
        let obs = [0, 1, 2].map(|i| r["sky"]["observer"]["xyz_pc"][i].as_f64().unwrap());
        let ax = crate::sky::axes(obs);
        let mut checked = 0;
        for g in r["sky"]["galaxies"].as_array().unwrap() {
            if g["satellite"] != true {
                continue;
            }
            let p = paths.iter().find(|p| p["address"] == g["address"]).unwrap();
            let last = p["path"].as_array().unwrap().last().unwrap();
            let d = g["distance_kpc"].as_f64().unwrap();
            for i in 0..3 {
                // The paths are along the galaxy's own axes, the sky's
                // directions along the observer's: x toward the centre.
                let want: f64 = (0..3)
                    .map(|k| ax[k][i] * g["dir"][k].as_f64().unwrap())
                    .sum::<f64>()
                    * d;
                let got = last[i + 1].as_f64().unwrap();
                assert!((want - got).abs() < 1.0e-6 * d.max(1.0), "{want} {got}");
            }
            checked += 1;
        }
        assert!(checked > 0);
    }

    #[test]
    fn the_group_s_edge_is_the_zero_velocity_sphere_of_the_mass_inside_it() {
        // The edge reads the Sun's mass from the sheet in force: a stack.
        let mut k = Kernel::new();
        let pack = |p: &str| -> serde_json::Value {
            serde_json::from_str(
                &std::fs::read_to_string(format!("{}/../../{p}", env!("CARGO_MANIFEST_DIR")))
                    .unwrap(),
            )
            .unwrap()
        };
        let r = k.handle_json(&serde_json::json!({"op": "load_stack", "packs": [pack("packs/base-reference/pack.json"), pack("packs/base-physics/pack.json")]}).to_string());
        assert!(r.contains("stack_loaded"), "{r}");
        // "gz12" since the draw change (6 Dec 2026): in g3 and sse4 the home
        // now sits by a rich group (about 1e14 suns, edge near 4 Mpc), outside
        // the Local-Group range this test checks; gz12, alpha and delta are not.
        let r = k.handle_json(r#"{"op":"open_universe","id":"gz12","seed":"gz12"}"#);
        assert!(r.contains("universe_opened"), "{r}");
        let plain = ask(
            &mut k,
            r#"{"op":"sky_from_here","limit_mag":30,"bands":["V"],"stars":false}"#,
        );
        assert!(plain["sky"]["galaxy_walk"].get("group_edge").is_none());
        let r = ask(
            &mut k,
            r#"{"op":"sky_from_here","limit_mag":30,"bands":["V"],"stars":false,"satellite_paths":true}"#,
        );
        let walk = &r["sky"]["galaxy_walk"];
        let e = &walk["group_edge"];
        assert_eq!(e["block"], "sse.gravity.zero_velocity_radius", "{r}");
        let radius = e["radius_mpc"].as_f64().unwrap();
        let host = walk["satellites"]["host_mass_msun"].as_f64().unwrap();
        let mass = e["mass_msun"].as_f64().unwrap();
        // Sandage 1986: 3e12 suns at 13.8 Gyr reach about 1.28 Mpc; scaled
        // as the cube root of mass times age squared.
        let t = e["t_gyr"].as_f64().unwrap();
        let want = 1.277_16 * sse_core::math::cbrt(mass / 3.0e12 * (t / 13.8) * (t / 13.8));
        assert!((radius - want).abs() < 2.0e-3 * want, "{radius} {want}");
        assert!(mass >= host && radius > 0.5 && radius < 3.0, "{e}");
        // Settled: exactly the galaxies inside it are counted, satellites not.
        let inside = r["sky"]["galaxies"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|g| g["satellite"] != true && g["distance_mpc"].as_f64().unwrap() <= radius)
            .count();
        assert_eq!(inside as f64, e["members"].as_f64().unwrap(), "{e}");
    }

    #[test]
    fn our_galaxy_s_satellites_are_its_surviving_subhaloes() {
        // A Milky Way calibration check: on the median reference galaxy
        // (GZ12; the web's real homes scatter, fudge register).
        super::use_reference_home();
        let mut k = open();
        let r = ask(
            &mut k,
            r#"{"op":"sky_from_here","limit_mag":13,"bands":["V"],"stars":false}"#,
        );
        let sky = &r["sky"];
        let walk = &sky["galaxy_walk"]["satellites"];
        let r200 = walk["r200_kpc"].as_f64().unwrap();
        // A 1e12 halo's r_200 is about 200 kpc.
        assert!(r200 > 180.0 && r200 < 240.0, "{walk}");
        // Giocoli 2008 above psi 1e-3: about 54.6 subhaloes ever accreted.
        let drawn = walk["subhaloes"].as_f64().unwrap();
        assert!((drawn - 54.6).abs() < 4.0 * 54.6_f64.sqrt(), "{walk}");
        let merged = walk["merged"].as_f64().unwrap();
        assert!(merged > 0.0 && merged < drawn, "{walk}");
        let sats: Vec<&serde_json::Value> = sky["galaxies"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|g| g["satellite"] == true)
            .collect();
        let now = r["sky"]["t_myr"].as_f64().unwrap() / 1000.0;
        let mut classical = 0;
        for g in &sats {
            let rc = g["from_centre_kpc"].as_f64().unwrap();
            // On orbits now (GH2): a satellite can swing out past r200 to
            // its farthest point. Bound satellites reach about 2.5 r200
            // (Gill et al. 2005, MNRAS 356, 1327); the splashback radius,
            // about 1.5 r200, is where most turn round, not the limit.
            // Alex chose 2.5 on 10 Dec 2026.
            assert!(rc <= r200 * 2.5, "{g}");
            // Quenched: no star formation once ram pressure has taken its gas.
            let infall = g["infall_gyr"].as_f64().unwrap();
            if let Some(q) = g["orbit"]["quenched_gyr"].as_f64() {
                assert!(q >= infall, "{g}");
                if q < now {
                    assert_eq!(g["sfr_msun_yr"].as_f64(), Some(0.0), "{g}");
                }
            }
            // Light time inside our halo is its distance over c, a Myr per
            // 307 kpc (we sit about 8 kpc from the centre, so allow 10 kpc).
            let light = |kpc: f64| kpc * 3.2616e-3;
            let lb = g["lookback_myr"].as_f64().unwrap();
            assert!(
                lb < light(rc + 10.0) && lb > light((rc - 10.0).max(0.0)) - 1.0e-6,
                "{lb} Myr at {rc} kpc: {g}"
            );
            if g["absolute"][0]["m_vega"].as_f64().unwrap() < -8.0 {
                classical += 1;
            }
        }
        // The Milky Way has about a dozen satellites brighter than M_V -8
        // (the classical dwarfs and the Magellanic Clouds); hosts like it
        // in simulations scatter by a factor of a few.
        assert!(
            (3..=40).contains(&classical),
            "{classical} of {}",
            sats.len()
        );
        // The same satellite through a 3 degree cone around it.
        let s0 = sats[0];
        let q = serde_json::json!({"op":"sky_from_here","limit_mag":13,"bands":["V"],"stars":false,
            "cone":{"l_deg":s0["l_deg"],"b_deg":s0["b_deg"],"half_angle_deg":3.0}});
        let c = ask(&mut k, &q.to_string());
        let again = c["sky"]["galaxies"]
            .as_array()
            .unwrap()
            .iter()
            .find(|g| g["address"] == s0["address"])
            .cloned();
        assert_eq!(again.as_ref(), Some(s0));
    }
}
