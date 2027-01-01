//! Small bodies up close (track SB, `sse-small`): `small_body` resolves one
//! member of a system's belt, ring or cloud into a definite body, or lists
//! the bodies its formation made before anyone looked (a shattered world's
//! bared core); `make_small_body` makes one a GM adds by hand, out of the
//! system's own nearest cloud. Nothing is stored: the same body comes back
//! on every ask, on every device.

use crate::err;
use crate::protocol::Response;
use sse_core::math as m;
use sse_core::{Address, Seed};
use sse_formation::leftovers::{Cloud, Leftovers};
use sse_formation::pipeline::SystemRun;
use sse_formation::violent::Upheaval;
use sse_small::{Host, Makeup, Member, Pins, Settings};

/// The base pack's numbers, read once (parsing the sheet for grain
/// densities is the slow part).
/// The small-body settings in force: the stack's `small_bodies` block and
/// its sheet (ER1), or the base pack's outside a call or on a stack without
/// one.
pub(crate) fn settings() -> Settings {
    if let Some(p) = sse_physics::now() {
        if let Some(v) = p.settings("small_bodies") {
            let json = serde_json::to_value(v).ok();
            if let Some(Ok(s)) = json.map(|j| Settings::from_block_with(&j, p.sheet())) {
                return s;
            }
        }
    }
    static S: std::sync::OnceLock<Settings> = std::sync::OnceLock::new();
    S.get_or_init(Settings::default).clone()
}

/// The star and age the run formed: the primary's luminosity now.
pub(crate) fn host_of(run: &SystemRun) -> Host {
    host_at(run, 0)
}

/// Star `i` of the run (its luminosity now), as the host its disc's small
/// bodies see.
fn host_at(run: &SystemRun, i: usize) -> Host {
    let h = &run.history;
    let age_myr = h.inheritance.age_gyr * 1000.0;
    let lum = h
        .state_at(age_myr)
        .get(i)
        .map(|s| s.luminosity)
        .unwrap_or(1.0);
    Host {
        luminosity_lsun: lum,
        mass_msun: h.stars.get(i).map(|s| s.mass).unwrap_or(1.0),
        age_myr,
    }
}

/// One disc's leftovers, its upheaval and the star it circles. A system of
/// several stars has one disc per star and per close pair (BX6), and its
/// companions' belts are as real as the primary's.
struct Part<'a> {
    l: &'a Leftovers,
    u: Option<&'a Upheaval>,
    host: Host,
    /// Which of the run's stars.
    star: usize,
}

/// Every disc's part, the primary's first.
fn parts(run: &SystemRun) -> Vec<Part<'_>> {
    let mut v = vec![];
    if let Some(l) = run.leftovers.as_ref() {
        v.push(Part {
            l,
            u: run.upheaval.as_ref(),
            host: host_of(run),
            star: 0,
        });
    }
    for o in &run.others {
        let i = run
            .history
            .stars
            .iter()
            .position(|s| s.address == o.host)
            .unwrap_or(0);
        v.push(Part {
            l: &o.leftovers,
            u: Some(&o.upheaval),
            host: host_at(run, i),
            star: i,
        });
    }
    v
}

/// The cloud at `a` in any of the run's discs, with its disc.
fn find_cloud<'p, 'a>(parts: &'p [Part<'a>], a: &str) -> Option<(&'p Part<'a>, &'a Cloud)> {
    parts.iter().find_map(|p| {
        p.l.clouds
            .iter()
            .find(|c| c.address.to_string() == a)
            .map(|c| (p, c))
    })
}

fn seed_of(run: &SystemRun) -> Seed {
    Seed::from_text(&run.history.manifest.seed)
}

/// Distance from the star of a planet-bound cloud's planet (in its own disc).
fn star_au(l: &Leftovers, c: &Cloud) -> Option<f64> {
    let id = c.around.as_ref()?;
    l.worlds.iter().find(|w| &w.id == id).map(|w| w.a_au)
}

/// The member as JSON, with its activity when it holds ice (SB4): at
/// `r_au` from the star, or where its orbit puts it (BV5b, `Member::place`;
/// a planet-bound body at its planet's distance). `cloud` gives the shares of its ices.
fn member_json(
    m: &Member,
    cloud: &Cloud,
    host: &Host,
    star: Option<f64>,
    r_au: Option<f64>,
    s: &Settings,
) -> serde_json::Value {
    let mut j = serde_json::to_value(m).expect("plain");
    if m.makeup.ice > 0.0 {
        let r = r_au.or(star).unwrap_or(m.place.r_au);
        let shares = sse_small::ice_shares(cloud, &s.comet);
        let a = sse_small::activity(m, &shares, r, host, s);
        j["activity"] = serde_json::to_value(a).expect("plain");
    }
    j
}

/// `small_body`: with `member` (a cloud member's address, `<cloud>/obj:<k>`)
/// or `cloud` and `rank`, that member resolved; with neither, the notable
/// bodies formation made, each resolved.
pub(crate) fn read(
    run: Option<&SystemRun>,
    member: Option<&str>,
    cloud: Option<&str>,
    rank: Option<u64>,
    r_au: Option<f64>,
) -> Result<Response, Response> {
    let run = run.ok_or_else(|| {
        err(
            "no_formation",
            "this system has no formation run, so its belts and rings have no members to resolve",
        )
    })?;
    let parts = parts(run);
    if parts.is_empty() {
        return Err(err(
            "no_formation",
            "this system's formation made no belts or rings",
        ));
    }
    let s = settings();
    let seed = seed_of(run);
    let find = |a: &str| find_cloud(&parts, a);
    let ((p, c), k) = match (member, cloud, rank) {
        (Some(mem), None, None) => {
            let a: Address = mem
                .parse()
                .map_err(|e| err("bad_address", format!("{e}")))?;
            let k = sse_small::rank_of(&a).ok_or_else(|| {
                err(
                    "bad_address",
                    format!("{mem} is not a cloud member (…/obj:<k>)"),
                )
            })?;
            let parent = mem.rsplit_once("/obj:").map(|x| x.0).unwrap_or_default();
            (
                find(parent)
                    .ok_or_else(|| err("not_found", format!("no cloud {parent} in this system")))?,
                k,
            )
        }
        (None, Some(ca), r) => (
            find(ca).ok_or_else(|| err("not_found", format!("no cloud {ca} in this system")))?,
            r.unwrap_or(1),
        ),
        (None, None, None) => {
            let bodies = parts
                .iter()
                .flat_map(|p| {
                    p.u.map(|u| sse_small::notables(u, p.l))
                        .unwrap_or_default()
                        .into_iter()
                        .filter_map(|nb| {
                            let c =
                                p.l.clouds
                                    .iter()
                                    .find(|c| c.address.to_string() == nb.cloud)?;
                            let at = star_au(p.l, c);
                            let m = sse_small::resolve(&seed, c, nb.rank, &p.host, at, p.u, &s);
                            let mut j = member_json(&m, c, &p.host, at, r_au, &s);
                            j["why"] = nb.why.into();
                            Some(j)
                        })
                })
                .collect();
            return Ok(Response::SmallBodyIs {
                body: None,
                notables: Some(bodies),
            });
        }
        _ => {
            return Err(err(
                "bad_request",
                "give a member address, or a cloud and a rank, or neither for the notable bodies",
            ))
        }
    };
    if k == 0 {
        return Err(err("bad_request", "members are ranked from 1"));
    }
    let at = star_au(p.l, c);
    let m = sse_small::resolve(&seed, c, k, &p.host, at, p.u, &s);
    Ok(Response::SmallBodyIs {
        body: Some(member_json(&m, c, &p.host, at, r_au, &s)),
        notables: None,
    })
}

/// What `make_small_body` is asked for.
pub(crate) struct Make<'a> {
    pub address: &'a str,
    pub kind: &'a str,
    pub diameter_km: Option<f64>,
    pub mass_kg: Option<f64>,
    pub a_au: f64,
    pub e: Option<f64>,
    /// The designer's pins (RW16a); `pair` here overrides the kind's.
    pub pins: Pins,
}

/// The run's star, or a Sun-like one where there is no run.
pub(crate) fn host_or_sunlike(run: Option<&SystemRun>) -> Host {
    run.map(host_of).unwrap_or_else(sunlike)
}

/// A belt member as facts for the comet chain, and the star its belt is round.
pub(crate) fn comet_row(
    run: Option<&SystemRun>,
    member: &str,
) -> Result<(crate::comet::Row, Option<Address>), Response> {
    let none = || err("not_found", format!("no member {member} in this system"));
    let run = run.ok_or_else(none)?;
    let parts = parts(run);
    let (cloud, k) = member.rsplit_once("/obj:").ok_or_else(none)?;
    let k: u64 = k.parse().ok().filter(|k| *k > 0).ok_or_else(none)?;
    let (p, c) = find_cloud(&parts, cloud).ok_or_else(none)?;
    if c.around.is_some() {
        return Err(err(
            "bad_request",
            format!("{member} goes round a planet; only bodies round a star are lit so far"),
        ));
    }
    let s = settings();
    let m = sse_small::resolve(&seed_of(run), c, k, &p.host, None, p.u, &s);
    let star = run.history.stars.get(p.star).map(|x| x.address.clone());
    Ok((
        crate::comet::row_of(&m, &sse_small::ice_shares(c, &s.comet), &s),
        star,
    ))
}

/// A Sun-like host for a body designed in a system with no formation record
/// (fudge SB-designed-field).
fn sunlike() -> Host {
    Host {
        luminosity_lsun: 1.0,
        mass_msun: 1.0,
        age_myr: 4_570.0,
    }
}

/// The makeup the designer pins, as mass shares of metal, rock, carbon and ice.
pub(crate) fn makeup_pin(v: Option<&[f64]>) -> Result<Option<Makeup>, Response> {
    let Some(v) = v else { return Ok(None) };
    if v.len() != 4 || v.iter().any(|x| !x.is_finite() || *x < 0.0) || v.iter().sum::<f64>() <= 0.0
    {
        return Err(err(
            "bad_request",
            "makeup is four shares, metal, rock, carbon and ice, none below 0",
        ));
    }
    Ok(Some(Makeup::from_array([v[0], v[1], v[2], v[3]])))
}

/// The answer for a made or designed body: the member, what it was made
/// from, and what an implausible design takes (only when it takes something).
fn made_json(m: &Member, template: Option<&Cloud>, host: &Host, s: &Settings) -> serde_json::Value {
    let mut j = match template {
        Some(t) => member_json(m, t, host, None, None, s),
        None => {
            let mut j = serde_json::to_value(m).expect("plain");
            if m.makeup.ice > 0.0 {
                // A designed field's ice is all water.
                let shares = [1.0, 0.0, 0.0];
                let r = m.orbit.a_au * (1.0 - m.orbit.e);
                let a = sse_small::activity(m, &shares, r, host, s);
                j["activity"] = serde_json::to_value(a).expect("plain");
            }
            j
        }
    };
    if m.makeup.ice > 0.0 {
        let shares = template.map_or_else(
            || vec![1.0, 0.0, 0.0],
            |c| sse_small::ice_shares(c, &s.comet),
        );
        let mut row = crate::comet::row_of(m, &shares, s);
        // Lit at its closest to the star, as its activity is given.
        row.remove("orbit.mean_anomaly_at_epoch");
        j["comet_facts"] = serde_json::to_value(row).expect("plain");
    }
    let t = sse_small::takes(m, s);
    if !t.is_empty() {
        j["takes"] = serde_json::to_value(t).expect("plain");
    }
    j
}

/// `make_small_body`: a body a GM adds by hand, made of the system's own
/// nearest cloud (a comet nucleus of its icy reservoirs), or of a designed
/// field where the system has no formation record.
pub(crate) fn make(
    run: Option<&SystemRun>,
    universe_seed: &Seed,
    req: Make,
) -> Result<Response, Response> {
    let s = settings();
    let (kinds, pair, cloud_kind): (&[&str], Option<&str>, &str) = match req.kind {
        "asteroid" => (&[], None, "made"),
        "comet-nucleus" => (
            &["oort", "scattered-disc", "outer-belt"],
            None,
            "made-comet",
        ),
        "contact-binary" => (&[], Some("contact"), "made"),
        "binary-pair" => (&[], Some("separated"), "made"),
        k => {
            return Err(err(
                "bad_request",
                format!("kind {k}: asteroid, comet-nucleus, contact-binary or binary-pair"),
            ))
        }
    };
    if req.a_au.is_nan() || req.a_au <= 0.0 {
        return Err(err("bad_request", "a_au must be above 0"));
    }
    let address: Address = req
        .address
        .parse()
        .map_err(|e| err("bad_address", format!("{e}")))?;
    let mut pins = req.pins;
    pins.e = req.e;
    if pins.pair.is_none() {
        pins.pair = pair.map(str::to_string);
    }
    let clouds = run
        .and_then(|r| r.leftovers.as_ref())
        .map(|l| &l.clouds[..])
        .unwrap_or(&[]);
    let template = sse_small::nearest_cloud(clouds, req.a_au, kinds)
        .or_else(|| sse_small::nearest_cloud(clouds, req.a_au, &[]));
    let positive = |x: Option<f64>| x.filter(|v| *v > 0.0 && v.is_finite());
    let (field, host) = match (template, run) {
        (Some(t), Some(run)) => {
            let mass = match (positive(req.mass_kg), positive(req.diameter_km)) {
                (Some(m), _) => m,
                (_, Some(d)) => match pins.makeup {
                    Some(mk) => sse_small::mass_for_makeup(&mk, d, &s),
                    None => sse_small::mass_for_diameter(t, d, &s),
                },
                _ => {
                    return Err(err(
                        "bad_request",
                        "give a diameter_km or a mass_kg above 0",
                    ))
                }
            };
            (
                sse_small::made_field(t, address.clone(), cloud_kind, req.a_au, mass),
                host_of(run),
            )
        }
        _ => {
            // No cloud to make it of: a designed field of the pinned makeup,
            // or the recipe's own (rocky, or icy for a comet).
            let mk = pins.makeup.unwrap_or_else(|| {
                if req.kind == "comet-nucleus" {
                    Makeup::from_array([0.0, 0.3, 0.2, 0.5])
                } else {
                    Makeup::from_array([0.05, 0.85, 0.1, 0.0])
                }
            });
            let mass = match (positive(req.mass_kg), positive(req.diameter_km)) {
                (Some(m), _) => m,
                (_, Some(d)) => sse_small::mass_for_makeup(&mk, d, &s),
                _ => {
                    return Err(err(
                        "bad_request",
                        "give a diameter_km or a mass_kg above 0",
                    ))
                }
            };
            pins.makeup = Some(mk);
            (
                sse_small::designed_field(
                    address.clone(),
                    cloud_kind,
                    &mk,
                    req.a_au,
                    req.e.unwrap_or(0.1),
                    mass,
                ),
                run.map(host_of).unwrap_or_else(sunlike),
            )
        }
    };
    let seed = run.map(seed_of).unwrap_or(*universe_seed);
    let mut m = sse_small::resolve_pinned(&seed, &field, 1, &host, None, None, &s, &pins);
    m.address = address.to_string();
    let mut j = made_json(&m, template.filter(|_| run.is_some()), &host, &s);
    match template.filter(|_| run.is_some()) {
        Some(t) => j["made_from"] = t.address.to_string().into(),
        None => j["made_from"] = "designed".into(),
    }
    Ok(Response::SmallBodyIs {
        body: Some(j),
        notables: None,
    })
}

/// What `small_shape` is asked for.
pub(crate) struct Shape<'a> {
    pub address: &'a str,
    pub diameter_km: Option<f64>,
    pub mass_kg: Option<f64>,
    pub ice: Option<f64>,
    pub spin_hours: Option<f64>,
    pub a_au: Option<f64>,
}

/// `small_shape`: the body at an address as the one resolve makes it,
/// single, of the makeup its density or ice share says, with whether it is
/// round. The seed is the universe's (from `universe_seed`), so the same
/// address is the same lump everywhere.
pub(crate) fn shape(
    run: Option<&SystemRun>,
    universe_seed: &Seed,
    req: Shape,
) -> Result<Response, Response> {
    let s = settings();
    let address: Address = req
        .address
        .parse()
        .map_err(|e| err("bad_address", format!("{e}")))?;
    let positive = |x: Option<f64>| x.filter(|v| *v > 0.0 && v.is_finite());
    let (d, mass) = (positive(req.diameter_km), positive(req.mass_kg));
    let makeup = match (req.ice.filter(|x| x.is_finite()), d, mass) {
        (Some(ice), _, _) => {
            let ice = ice.clamp(0.0, 1.0);
            Makeup::from_array([0.0, 1.0 - ice, 0.0, ice])
        }
        (None, Some(d), Some(m)) => {
            let v = m::PI / 6.0 * m::pow(d * 1000.0, 3.0);
            sse_small::makeup_for_density_and_size(m / v, d, &s)
        }
        _ => Makeup::from_array([0.05, 0.85, 0.1, 0.0]),
    };
    let mass = match (mass, d) {
        (Some(m), _) => m,
        (None, Some(d)) => sse_small::mass_for_makeup(&makeup, d, &s),
        _ => {
            return Err(err(
                "bad_request",
                "give a diameter_km or a mass_kg above 0",
            ))
        }
    };
    let a_au = positive(req.a_au).unwrap_or(2.7);
    let field = sse_small::designed_field(address.clone(), "shape", &makeup, a_au, 0.1, mass);
    let pins = Pins {
        pair: Some("single".into()),
        spin_hours: positive(req.spin_hours),
        makeup: Some(makeup),
        ..Pins::default()
    };
    let host = run.map(host_of).unwrap_or_else(sunlike);
    let seed = *universe_seed;
    let mut b = sse_small::resolve_pinned(&seed, &field, 1, &host, None, None, &s, &pins);
    b.address = address.to_string();
    let mut j = serde_json::to_value(&b).expect("plain");
    j["round"] = (b.structure.kind == "relaxed").into();
    j["round_km"] = sse_small::round_km(&b.makeup, &s).into();
    Ok(Response::SmallBodyIs {
        body: Some(j),
        notables: None,
    })
}

/// `ring_structure` from a system's formation: the ring cloud at `cloud`, its
/// world, that world's moons and the ring's own largest members as the
/// sculptors (members big enough clear gaps; Cloud::resolve, the one method).
pub(crate) fn ring_ask_from_run(
    run: Option<&SystemRun>,
    cloud: &str,
    variant: u64,
    samples: Option<usize>,
    window: Option<[f64; 2]>,
) -> Result<sse_small::ring::RingAsk, Response> {
    use sse_small::ring::{RingAsk, RingHost, RingIn, Sculptor};
    let run = run.ok_or_else(|| {
        err(
            "no_formation",
            "this system has no formation run, so its rings have no makeup to read",
        )
    })?;
    let parts = parts(run);
    if parts.is_empty() {
        return Err(err("no_formation", "this system's formation made no rings"));
    }
    let (p, c) = find_cloud(&parts, cloud)
        .filter(|(_, c)| c.kind == "ring")
        .ok_or_else(|| err("not_found", format!("no ring {cloud} in this system")))?;
    let l = p.l;
    let around = c.around.clone().unwrap_or_default();
    let w = l.worlds.iter().find(|w| w.id == around).ok_or_else(|| {
        err(
            "not_found",
            format!("the world {around} that ring {cloud} goes round is gone"),
        )
    })?;
    let au = sse_core::sheet::AU;
    // Earth's mass and radius from the physics in force (the formation's worlds are in Earth units); a stack loaded
    // without a sheet (tests, toy stacks) reads the shipped one, as `ring_structure` does.
    let earth = |id: &str| {
        sse_physics::constant(id)
            .or_else(|| sse_reference::Reference::base().constant(id))
            .ok_or_else(|| err("eval", format!("no {id} on the data sheet")))
    };
    let (me, re) = (earth("M_earth")?, earth("R_earth_mean")?);
    let radius_m = w.radius_earth() * re;
    let mut sculptors: Vec<Sculptor> = l
        .moons
        .iter()
        .filter(|mo| mo.parent == around)
        .map(|mo| Sculptor {
            id: mo.address.to_string(),
            name: mo.address.to_string(),
            a_m: mo.a_planet_radii * radius_m,
            mass_kg: mo.mass_earth() * me,
        })
        .collect();
    let seed = seed_of(run);
    for k in 1..=3u64 {
        let b = c.resolve(&seed, k);
        sculptors.push(Sculptor {
            id: b.address.to_string(),
            name: b.address.to_string(),
            a_m: b.a_au * au,
            mass_kg: b.mass_kg,
        });
    }
    let s = c.solid.map(|x| x as f64);
    let t: f64 = s.iter().sum();
    let makeup = (t > 0.0).then(|| sse_small::Makeup {
        metal: s[0] / t,
        rock: s[1] / t,
        carbon: s[2] / t,
        ice: (s[3] + s[4] + s[5]) / t,
    });
    Ok(RingAsk {
        key: cloud.to_string(),
        variant,
        host: RingHost {
            mass_kg: w.mass_earth() * me,
            radius_m,
            ..Default::default()
        },
        sculptors,
        ring: RingIn {
            inner_m: c.a_min_au * au,
            outer_m: c.a_max_au * au,
            mass_kg: Some(c.mass_earth() * me),
            makeup,
            ..Default::default()
        },
        samples,
        window,
    })
}

/// BV5: a ring's world read from its own facts on the one body view, when
/// the ask's `key` names a world in the open universe with a mass and a
/// radius: its host and, with them, the bodies that go round it as sculptors
/// (a sculptor that is no body of the system stays as asked). Anything else
/// is left as asked. A ring formation made is read from its run
/// ([`ring_ask_from_run`]): the cloud is formation's alone.
pub(crate) fn host_from_facts(ch: &sse_chronicle::Chronicle, ask: &mut sse_small::ring::RingAsk) {
    let Ok(world) = ask.key.parse::<Address>() else {
        return;
    };
    let Some(system) = crate::system_of(&world) else {
        return;
    };
    let st = ch.state_at(sse_chronicle::UniverseTime::seconds(i64::MAX));
    let mut facts = st.facts;
    crate::withdraw::drop_withdrawn(&mut facts);
    let view = sse_core::body::Bodies::of(&facts, &system);
    let Some((host, mut sculptors)) = sse_small::ring::host_and_sculptors(&view, &world) else {
        return;
    };
    sculptors.extend(
        ask.sculptors
            .iter()
            .filter(|s| {
                !s.id
                    .parse::<Address>()
                    .is_ok_and(|a| view.get(&a).is_some())
            })
            .cloned(),
    );
    ask.host = host;
    ask.sculptors = sculptors;
}

/// `ring_structure`: one ring, whole (sse-small ring.rs).
pub(crate) fn ring_structure(
    ask: &sse_small::ring::RingAsk,
    seed: &Seed,
    sheet: &sse_reference::Reference,
) -> Result<Response, Response> {
    let s = settings();
    // The stack's sheet; a stack loaded without one (tests, toy stacks) reads the shipped sheet, as the settings do.
    let base_sheet = sheet.row("substances", &s.rings.ice).is_none();
    let rec = sse_small::ring::StructureAsk {
        ask,
        settings: &s.rings,
        grain_density_kg_m3: &s.makeup.grain_density_kg_m3,
        seed,
        base_sheet,
    };
    // Kept (stage `small.ring_structure`) where the sheet asked with is the
    // one in force, which the store's key names; worked out afresh otherwise.
    let ring = if base_sheet || std::ptr::eq(sheet, &**sse_physics::in_force().sheet()) {
        let r = sse_kept::get::<sse_small::ring::Structure>(&rec);
        serde_json::to_value(
            r.as_ref()
                .as_ref()
                .map_err(|e| err("bad_request", e.clone()))?,
        )
    } else {
        serde_json::to_value(
            sse_small::ring::structure(ask, &s.rings, &s.makeup.grain_density_kg_m3, seed, sheet)
                .map_err(|e| err("bad_request", e))?,
        )
    };
    Ok(Response::RingStructureIs {
        ring: ring.expect("plain"),
    })
}
