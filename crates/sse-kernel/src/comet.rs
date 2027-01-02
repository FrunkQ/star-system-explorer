//! `comet_light` (track SB5): what any icy body looks like at a date. Its
//! size, weight, ice and orbit are read from its facts, its star's light and
//! mass from the star's, and the rest is the comet chain (sse-small comet.rs
//! and comet_light.rs). A world of the record, a belt member and a body still
//! on the designer's bench are all a row of facts here, so nothing below
//! knows which it has.

use crate::*;
use sse_small::{comet_light as cl, Host, Nucleus, Settings, Waking};

pub(crate) type Row = BTreeMap<String, Value>;
type Facts = BTreeMap<Address, Row>;

/// Seconds either side of a moment its speed is read over.
const LOOK_S: i64 = 60;

fn num(row: &Row, k: &str) -> Option<f64> {
    match row.get(k)? {
        Value::Float(x) => Some(*x),
        Value::Int(x) => Some(*x as f64),
        _ => None,
    }
}

/// A belt member or a designed body as a row of facts. `shares` are its
/// ices, in the settings' order.
// plumbing: writes values down under their names, angles in the record's radians.
pub(crate) fn row_of(m: &sse_small::Member, shares: &[f64], s: &Settings) -> Row {
    let mut r: Row = [
        ("body.radius", m.diameter_km * 500.0),
        ("body.mass", m.mass_kg),
        ("body.albedo_geometric", m.albedo),
        ("makeup.ice", m.makeup.ice),
        ("orbit.semi_major_axis", m.orbit.a_au * s.comet.au_m),
        ("orbit.eccentricity", m.orbit.e),
        ("orbit.inclination", m.orbit.i_deg.to_radians()),
        ("orbit.ascending_node", m.orbit.node_deg.to_radians()),
        ("orbit.argument_of_periapsis", m.orbit.peri_deg.to_radians()),
        (
            "orbit.mean_anomaly_at_epoch",
            m.orbit.mean_anomaly_deg.to_radians(),
        ),
    ]
    .into_iter()
    .map(|(k, v)| (k.to_string(), Value::Float(v)))
    .collect();
    for (v, x) in s.comet.volatiles.iter().zip(shares) {
        r.insert(format!("makeup.ices.{}", v.id), Value::Float(*x));
    }
    if sse_small::keeps_surface_ice(m, s) {
        r.insert(
            "body.active_fraction".into(),
            Value::Float(s.comet.active_fraction),
        );
    }
    r
}

/// A star's row, for a system whose record has none.
pub(crate) fn star_row(h: &Host, s: &Settings) -> Row {
    [
        ("body.mass", h.mass_msun * s.comet.m_sun_kg),
        ("star.luminosity", h.luminosity_lsun * s.comet.l_sun_w),
    ]
    .into_iter()
    .map(|(k, v)| (k.to_string(), Value::Float(v)))
    .collect()
}

fn places(
    facts: &Facts,
    system: &Address,
    times: &[i64],
    seed: &Seed,
) -> BTreeMap<String, Vec<[f64; 3]>> {
    let mut out = BTreeMap::new();
    let mut tops: BTreeMap<String, Vec<[f64; 3]>> = BTreeMap::new();
    for p in orbits::orbits_at(facts, system, times, Some(seed)) {
        if !p.placed {
            continue;
        }
        // The star everything goes round has no orbit of its own, but it swings about the system's middle, and a wide
        // companion swings it hundreds of times further than a comet comes near it.
        if let Some(host) = &p.parent {
            tops.entry(host.clone()).or_insert_with(|| {
                (p.at.iter())
                    .map(|x| std::array::from_fn(|i| x.sys_m[i] - x.r_m[i]))
                    .collect()
            });
        }
        out.insert(p.address, p.at.iter().map(|x| x.sys_m).collect());
    }
    for (a, at) in tops {
        out.entry(a).or_insert(at);
    }
    out
}

/// How far from its star the body spends its time, metres: the size of the
/// orbit round the star that carries it (its own, or its world's).
fn lives_at_m(facts: &Facts, body: &Address, star: &Address) -> Option<f64> {
    let mut at = body.clone();
    for _ in 0..8 {
        let row = facts.get(&at)?;
        let host = sse_core::body::host_of(&at, Some(row))?;
        if host == *star || !facts.contains_key(&host) {
            return num(row, "orbit.semi_major_axis");
        }
        at = host;
    }
    None
}

/// Reads the body's facts and its star's, runs the chain now and back along
/// its path, and says what there is to see.
// plumbing: looks facts up, differences places for speeds, and hands on.
pub(crate) fn read(
    facts: &Facts,
    system: &Address,
    body: &Address,
    at_s: i64,
    seed: &Seed,
    s: &Settings,
) -> Result<serde_json::Value, Response> {
    let row = facts
        .get(body)
        .ok_or_else(|| err("not_found", format!("{body} is not in the record")))?;
    let need = |k: &str| {
        num(row, k)
            .filter(|x| *x > 0.0)
            .ok_or_else(|| err("bad_request", format!("{body} has no {k} on record")))
    };
    let (radius_m, mass_kg) = (need("body.radius")?, need("body.mass")?);

    // The star is whichever lights it most.
    let now = places(facts, system, &[at_s], seed);
    let here = *now
        .get(&body.to_string())
        .and_then(|x| x.first())
        .ok_or_else(|| err("bad_request", format!("{body} has no orbit that places it")))?;
    let (star, lum, star_kg) = facts
        .iter()
        .filter_map(|(a, r)| {
            let l = num(r, "star.luminosity").filter(|x| *x > 0.0)?;
            let at = now
                .get(&a.to_string())
                .and_then(|x| x.first())
                .copied()
                .unwrap_or([0.0; 3]);
            let d2: f64 = (0..3).map(|i| (here[i] - at[i]) * (here[i] - at[i])).sum();
            Some((a, l, num(r, "body.mass")?, l / d2.max(1.0)))
        })
        .max_by(|a, b| a.3.total_cmp(&b.3))
        .map(|(a, l, m, _)| (a.clone(), l, m))
        .ok_or_else(|| {
            err(
                "bad_request",
                format!("{system} has no star with its light on record"),
            )
        })?;
    let host = Host {
        luminosity_lsun: lum / s.comet.l_sun_w,
        mass_msun: star_kg / s.comet.m_sun_kg,
        ..Host::default()
    };

    // Ice at the surface: where the record says how much of it gives off gas,
    // or where the body lives cold enough to have kept it.
    let given = num(row, "body.active_fraction");
    let cold = || {
        lives_at_m(facts, body, &star).is_some_and(|d| {
            let bond = num(row, "body.albedo").unwrap_or(0.0);
            sse_physics::warmth::bare_at_k(lum, d, bond) < s.ice.survives_below_k
        })
    };
    // With no makeup on record, how icy it is reads from its density, as it
    // does for the ground.
    let typed = ["ice", "rock", "metal", "carbon", "gas"]
        .iter()
        .any(|p| row.contains_key(&format!("makeup.{p}")));
    let ice = if typed {
        num(row, "makeup.ice").unwrap_or(0.0)
    } else {
        sse_surface::ice_ground::share_from_density(mass_kg, radius_m)
    };
    let ices: Vec<f64> = (s.comet.volatiles.iter())
        .map(|v| num(row, &format!("makeup.ices.{}", v.id)).unwrap_or(0.0))
        .collect();
    let kept = given.is_some_and(|x| x > 0.0) || (given.is_none() && cold());
    let n = Nucleus {
        thing: body.to_string(),
        facts: [
            ("body.radius", radius_m),
            ("body.mass", mass_kg),
            (
                "body.albedo_geometric",
                num(row, "body.albedo_geometric")
                    .or_else(|| num(row, "body.albedo"))
                    .unwrap_or(s.comet.grain_albedo),
            ),
            (
                "body.active_fraction",
                given.unwrap_or(s.comet.active_fraction),
            ),
            ("makeup.ice", if kept { ice } else { 0.0 }),
        ]
        .into(),
        // Ice nobody has sorted is water.
        shares: if ices.iter().any(|x| *x > 0.0) {
            sse_small::shares_of(&ices)
        } else {
            (s.comet.volatiles.iter())
                .map(|v| if v.id == "h2o" { 1.0 } else { 0.0 })
                .collect()
        },
    };

    let w = Waking::new(&n, &host, &s.comet);
    let whens: Vec<i64> = (cl::ages_s(&w).iter())
        .map(|t| at_s.saturating_sub(*t as i64))
        .flat_map(|t| [t, t.saturating_sub(LOOK_S), t.saturating_add(LOOK_S)])
        .collect();
    let along = places(facts, system, &whens, seed);
    let still = vec![[0.0; 3]; whens.len()];
    let me = along.get(&body.to_string()).unwrap_or(&still);
    let it = along.get(&star.to_string()).unwrap_or(&still);
    let r = |k: usize| [0, 1, 2].map(|i| me[k][i] - it[k][i]);
    let past: Vec<cl::State> = (0..whens.len() / 3)
        .map(|j| {
            let (a, b) = (r(3 * j + 1), r(3 * j + 2));
            cl::State {
                r: r(3 * j),
                v: [0, 1, 2].map(|i| (b[i] - a[i]) / (2 * LOOK_S) as f64),
            }
        })
        .collect();
    let mut out = serde_json::to_value(cl::light(&w, &past)).expect("plain");
    out["body"] = body.to_string().into();
    out["star"] = star.to_string().into();
    out["r_m"] = serde_json::json!(past[0].r);
    out["v_m_s"] = serde_json::json!(past[0].v);
    if sse_core::body::host_of(body, Some(row))
        .is_some_and(|h| h == star || !facts.contains_key(&h))
    {
        if let (Some(a), Some(e)) = (
            num(row, "orbit.semi_major_axis"),
            num(row, "orbit.eccentricity"),
        ) {
            if let Some(l) = cl::round_once(&w, a / s.comet.au_m, e) {
                out["each_time_round"] = serde_json::to_value(l).expect("plain");
            }
        }
    }
    short(&mut out);
    Ok(out)
}

/// Numbers cut to seven figures: a picture needs no more, and it halves the answer.
// plumbing: rounds what is printed.
fn short(v: &mut serde_json::Value) {
    match v {
        serde_json::Value::Array(a) => a.iter_mut().for_each(short),
        serde_json::Value::Object(o) => o.values_mut().for_each(short),
        serde_json::Value::Number(n) => {
            if let Some(x) = n.as_f64().filter(|x| n.is_f64() && x.is_finite()) {
                if let Ok(y) = format!("{x:.6e}").parse::<f64>() {
                    *v = serde_json::json!(y);
                }
            }
        }
        _ => {}
    }
}
