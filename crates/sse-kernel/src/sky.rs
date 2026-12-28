//! Y2: `sky_from_here`, the stars seen from a place at a time (night sky
//! design section 4.3).
//!
//! The walk (which stars) is `sse_cosmos::sky`; this module gives each star
//! its light. A system's components are summed as blackbody photospheres
//! (`sse_light::planck`), seen through the dust column along its own sight
//! line, in the light it sent when it left: its position is read at the
//! time of emission, so a star 1 kpc away is placed where it was 3,262
//! years ago.

use crate::{err, Response};
use sse_core::math as m;
use sse_core::quantity::consts::{C, JULIAN_YEAR, L_SUN};
use sse_cosmos::sky::SkyParams;
use sse_cosmos::stars::{StarSystem, Stars};
use sse_light::photometry::{photometry_of, Sight};

type Out = Result<serde_json::Value, Response>;

/// A campaign system's place in the galaxy: the star it was put at (GZ13),
/// or the Sun's place for the Solar System before it is given one.
pub(crate) enum Seat {
    Star(Box<StarSystem>),
    Sun,
}

pub(crate) struct Ask<'a> {
    pub observer: Option<&'a str>,
    /// Where the observer is, when it is a campaign system and not a star.
    pub seat: Option<Seat>,
    pub position_pc: Option<[f64; 3]>,
    pub t_myr: f64,
    pub limit_mag: f64,
    pub band: &'a str,
    pub bands: Vec<String>,
    pub cone: Option<crate::protocol::SkyCone>,
    pub max_stars: usize,
    /// Y4: also the other galaxies.
    pub galaxies: bool,
    /// The stars (false: galaxies only).
    pub stars: bool,
    /// GZ6: home's satellites' paths since infall (Galaxies nearby's Play).
    pub satellite_paths: bool,
    /// GZ15b: the galaxies' light (see `GalaxyAsk::light`).
    pub galaxy_light: bool,
    /// GZ15b: the lightest halo whose galaxy is listed.
    pub min_halo_msun: f64,
    /// GZ15b: how far out to list galaxies (Mpc).
    pub galaxy_reach_mpc: Option<f64>,
    /// Y5b: the stars as columns for drawing (`points`), with `sun_mag`.
    pub points: bool,
    /// Y5n1: the glowing regions round hot young stars.
    pub nebulae: bool,
    /// One octant of the stars round the observer (`Stars::octant_of`).
    pub part: Option<u8>,
}

/// A number kept to `k` decimal places, for the drawing form's columns
/// (a direction to 1e-6 is a fifth of an arcsecond; a magnitude to 1e-4).
fn keep(x: f64, k: f64) -> f64 {
    (x * k).round() / k
}

/// Y5b: the stars as columns, one number a star in each: what a picture of
/// the sky needs and its card reads, without the per-star field names.
fn columns(
    stars: &[(f64, serde_json::Value)],
    bands: &[&sse_light::Passband],
) -> serde_json::Value {
    let col = |f: &dyn Fn(&serde_json::Value) -> serde_json::Value| {
        serde_json::Value::Array(stars.iter().map(|s| f(&s.1)).collect())
    };
    let num = |v: &serde_json::Value, k: f64| serde_json::json!(keep(v.as_f64().unwrap_or(0.0), k));
    let dir = serde_json::Value::Array(
        stars
            .iter()
            .flat_map(|s| (0..3).map(move |i| num(&s.1["dir"][i], 1e6)))
            .collect(),
    );
    let mags: serde_json::Map<String, serde_json::Value> = bands
        .iter()
        .enumerate()
        .map(|(i, b)| {
            (
                b.id.clone(),
                col(&|s| num(&s["magnitudes"][i]["m_vega"], 1e4)),
            )
        })
        .collect();
    serde_json::json!({
        "n": stars.len(),
        "address": col(&|s| s["address"].clone()),
        "dir": dir,
        "distance_pc": col(&|s| num(&s["distance_pc"], 1e4)),
        "light_time_yr": col(&|s| num(&s["light_time_yr"], 1e2)),
        "teff_k": col(&|s| num(&s["teff_k"], 1.0)),
        "luminosity_lsun": col(&|s| s["luminosity_lsun"].clone()),
        "double": col(&|s| serde_json::json!(s["double"].as_bool().unwrap_or(false))),
        "pinned": col(&|s| serde_json::json!(s["pinned"].as_bool().unwrap_or(false))),
        "mag": mags,
    })
}

/// Y5b: the Sun's photosphere seen from 1 au in each band, Vega magnitudes:
/// the light that makes a white surface read white in True, against which
/// a picture takes each star's share. The same blackbody sum the stars get.
fn sun_mags(bands: &[&sse_light::Passband]) -> serde_json::Value {
    use sse_core::quantity::consts::{AU, R_SUN};
    let Some(t) = sse_physics::in_force().sheet().constant("T_sun") else {
        return serde_json::json!({});
    };
    let dil = (R_SUN / AU) * (R_SUN / AU);
    let p = photometry_of(
        |lam| m::PI * sse_light::planck(lam, t) * dil,
        &Sight {
            distance_m: AU,
            a_v: 0.0,
            r_v: 3.1,
        },
        bands,
    );
    serde_json::Value::Object(
        p.magnitudes
            .iter()
            .map(|g| (g.band.clone(), serde_json::json!(keep(g.m_vega, 1e4))))
            .collect(),
    )
}

fn unit(v: [f64; 3]) -> [f64; 3] {
    let n = m::sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
    if n > 0.0 {
        [v[0] / n, v[1] / n, v[2] / n]
    } else {
        [1.0, 0.0, 0.0]
    }
}
fn dot(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

/// The observer's sky axes: x toward the galaxy's centre in the plane, z
/// toward the galaxy's north (+z), y completing a right-handed set.
pub(crate) fn axes(obs: [f64; 3]) -> [[f64; 3]; 3] {
    let ex = unit([-obs[0], -obs[1], 0.0]);
    let ez = [0.0, 0.0, 1.0];
    let ey = [
        ez[1] * ex[2] - ez[2] * ex[1],
        ez[2] * ex[0] - ez[0] * ex[2],
        ez[0] * ex[1] - ez[1] * ex[0],
    ];
    [ex, ey, ez]
}

/// A galactocentric direction in the observer's sky axes: what every `dir`
/// of a sky read holds, so it agrees with its own l and b.
pub(crate) fn along(ax: &[[f64; 3]; 3], d: [f64; 3]) -> [f64; 3] {
    [dot(d, ax[0]), dot(d, ax[1]), dot(d, ax[2])]
}

pub(crate) fn lb(ax: &[[f64; 3]; 3], d: [f64; 3]) -> (f64, f64) {
    let (x, y, z) = (dot(d, ax[0]), dot(d, ax[1]), dot(d, ax[2]));
    let mut l = m::atan2(y, x).to_degrees();
    if l < 0.0 {
        l += 360.0;
    }
    (l, m::asin(z.clamp(-1.0, 1.0)).to_degrees())
}

fn from_lb(ax: &[[f64; 3]; 3], l_deg: f64, b_deg: f64) -> [f64; 3] {
    let (l, b) = (l_deg.to_radians(), b_deg.to_radians());
    let (cl, sl, cb, sb) = (m::cos(l), m::sin(l), m::cos(b), m::sin(b));
    let mut v = [0.0; 3];
    for (i, vi) in v.iter_mut().enumerate() {
        *vi = cb * cl * ax[0][i] + cb * sl * ax[1][i] + sb * ax[2][i];
    }
    v
}

/// The components of a system that shine: (temperature K, radius m).
fn shining(st: &Stars, s: &StarSystem, t_myr: f64) -> Vec<(f64, f64)> {
    let age = t_myr / 1000.0 - s.birth_gyr;
    std::iter::once(s.mass_msun)
        .chain(s.companions.iter().map(|c| c.mass_msun))
        .map(|mass| st.params.state(mass, age))
        .filter(|x| x.teff_k > 0.0 && x.luminosity_lsun > 0.0)
        .map(|x| {
            let t2 = x.teff_k * x.teff_k;
            let l = x.luminosity_lsun * L_SUN;
            let r = m::sqrt(l / (4.0 * m::PI * sse_light::SIGMA * t2 * t2));
            (x.teff_k, r)
        })
        .collect()
}

pub(crate) fn sky_from_here(
    st: &Stars,
    world: &crate::cosmos::World,
    pins: &[StarSystem],
    sky: &SkyParams,
    ask: Ask,
) -> Out {
    let t = ask.t_myr;
    if !t.is_finite() || t < 0.0 {
        return Err(err("bad_request", "t_myr must be 0 or more"));
    }
    if !ask.limit_mag.is_finite() || ask.limit_mag > 30.0 {
        return Err(err("bad_request", "limit_mag must be a number up to 30"));
    }
    if let Some(o) = ask.part {
        if o > 7 {
            return Err(err("bad_request", "part is an octant, 0 to 7"));
        }
        if ask.galaxies {
            return Err(err(
                "bad_request",
                "part splits the stars and nebulae only: ask galaxies without it",
            ));
        }
    }
    let table = sse_light::LightTable::base();
    let mut want = ask.bands.clone();
    if !want.is_empty() && !want.iter().any(|b| b == ask.band) {
        want.push(ask.band.to_string());
    }
    let bands =
        sse_light::photometry::bands_of(&table, &want).map_err(|e| err("bad_request", e))?;
    let limit_band = bands
        .iter()
        .find(|b| b.id == ask.band)
        .copied()
        .ok_or_else(|| err("bad_request", format!("unknown passband {}", ask.band)))?;
    let pc_m = sse_core::Units::standard()
        .get("pc")
        .map_err(|e| err("bad_request", format!("{e:?}")))?
        .scale;

    // Where the observer is.
    let sun = || st.from_grid([st.env.sun_radius_kpc() * 1000.0, 0.0, 0.0], t);
    let mut obs_star = None;
    let (obs_addr, obs) = match (ask.observer, ask.position_pc) {
        (Some(a), _) if ask.seat.is_some() => (
            Some(a.to_string()),
            match &ask.seat {
                Some(Seat::Star(s)) => {
                    obs_star = Some(s.address.to_string());
                    st.at(s, t).xyz_pc
                }
                _ => sun(),
            },
        ),
        (Some(a), _) => {
            let addr: sse_core::Address = a
                .parse()
                .map_err(|e| err("bad_address", format!("{e:?}")))?;
            let s = pins
                .iter()
                .find(|p| p.address == addr)
                .cloned()
                .or(st.draw_one(&addr).map_err(|e| err("bad_address", e))?)
                .ok_or_else(|| err("bad_address", format!("{a}: no such star system")))?;
            obs_star = Some(a.to_string());
            (Some(a.to_string()), st.at(&s, t).xyz_pc)
        }
        (None, Some(p)) => (None, p),
        (None, None) => (None, sun()),
    };
    let ax = axes(obs);
    let cone = ask.cone.as_ref().map(|c| {
        (
            from_lb(&ax, c.l_deg, c.b_deg),
            m::cos(c.half_angle_deg.clamp(0.0, 180.0).to_radians()),
        )
    });

    // The visibility radius of each class (one rule with the glow:
    // `sse_sky::glow::class_radii`).
    let classes = st.params.class_edges_lsun.len() + 1;
    let tops: Vec<f64> = (0..classes).map(|c| st.class_top_lsun(c, sky)).collect();
    let brightest =
        sse_sky::glow::class_brightest(st, limit_band, pc_m, t * sse_sky::glow::MILLION_YEARS);
    let radii = sse_sky::glow::radii_from(st, sky, ask.limit_mag, &brightest);
    // Y5n1: a region is taken to be no brighter to the eye than the stars
    // that light it (see `sky_nebulae`), and one fainter than
    // NEBULA_LIMIT_MAG in all is lost in the band,
    // so the nebula walk takes each class's radius at that limit.
    let nebula_radii: Vec<f64> = if ask.nebulae {
        let lim = ask.limit_mag.min(crate::sky_nebulae::NEBULA_LIMIT_MAG);
        sse_sky::glow::radii_from(st, sky, lim, &brightest)
    } else {
        vec![]
    };
    let (found, per, reads) = if ask.stars {
        st.sky_walk_part(&radii, obs, t, ask.part)
            .map_err(|e| err("bad_request", e))?
    } else {
        (vec![], vec![0; classes], 0)
    };
    let walked: Vec<_> = (0..classes)
        .map(|c| serde_json::json!({"class": c, "top_lsun": tops[c], "radius_pc": radii[c], "found": per[c]}))
        .collect();
    let mut found: Vec<_> = found.into_iter().map(|f| (f.system, f.class)).collect();
    // Pins drawn from a reached cell and frame replace that slot; pins from
    // elsewhere are added (fudge F35).
    let frame = st.frame_of(t);
    found.retain(|(s, _)| {
        !pins
            .iter()
            .any(|p| p.cell == s.cell && p.frame == s.frame && p.slot == s.slot)
    });
    let centre = st.walk_centre(obs, t);
    for p in pins
        .iter()
        .filter(|_| ask.stars)
        .filter(|p| ask.part.is_none_or(|o| st.octant_of(p.cell, centre) == o))
    {
        let l = st.at(p, t).state.luminosity_lsun;
        found.push((p.clone(), st.params.class_of(l)));
    }

    let mut stars = vec![];
    for (s, class) in &found {
        // Light time from where it is now, then its place when the light left.
        let now = st.at(s, t).xyz_pc;
        let d_now = [now[0] - obs[0], now[1] - obs[1], now[2] - obs[2]];
        let dist0 = m::sqrt(dot(d_now, d_now));
        if dist0 <= 0.0 {
            continue; // the observer's own system
        }
        let lt_yr = dist0 * pc_m / C / JULIAN_YEAR;
        let t_emit = (t - lt_yr / 1.0e6).max(0.0);
        let at = st.at(s, t_emit);
        let d = [
            at.xyz_pc[0] - obs[0],
            at.xyz_pc[1] - obs[1],
            at.xyz_pc[2] - obs[2],
        ];
        let dist = m::sqrt(dot(d, d));
        if dist <= 0.0 {
            continue;
        }
        let dir = unit(d);
        if let Some((c, cos_max)) = cone {
            if dot(dir, c) < cos_max {
                continue;
            }
        }
        let parts = shining(st, s, t_emit);
        if parts.is_empty() {
            continue;
        }
        let dm = dist * pc_m;
        let fl = |lam: f64| {
            parts
                .iter()
                .map(|(tk, r)| m::PI * sse_light::planck(lam, *tk) * (r / dm) * (r / dm))
                .sum::<f64>()
        };
        // Dust only dims: a star too faint without it is never seen.
        let clear = Sight {
            distance_m: dm,
            a_v: 0.0,
            r_v: 3.1,
        };
        if photometry_of(fl, &clear, &[limit_band]).magnitudes[0].m_vega > ask.limit_mag {
            continue;
        }
        let a_v = st.dust_av(obs, at.xyz_pc, t, sky);
        let sight = Sight {
            distance_m: dm,
            a_v,
            r_v: 3.1,
        };
        let lim = photometry_of(fl, &sight, &[limit_band]).magnitudes[0].m_vega;
        if lim > ask.limit_mag {
            continue;
        }
        let ph = photometry_of(fl, &sight, &bands);
        let (l, b) = lb(&ax, dir);
        stars.push((
            lim,
            serde_json::json!({
                "address": s.address.to_string(),
                "pinned": s.pinned,
                "class": class,
                "distance_pc": dist,
                "light_time_yr": lt_yr,
                "l_deg": l,
                "b_deg": b,
                "dir": along(&ax, dir),
                "a_v": a_v,
                "teff_k": at.state.teff_k,
                "luminosity_lsun": at.state.luminosity_lsun,
                "phase": at.state.phase,
                "double": !s.companions.is_empty(),
                "components": parts
                    .iter()
                    .map(|(tk, r)| serde_json::json!({"teff_k": tk, "radius_m": r}))
                    .collect::<Vec<_>>(),
                "mag": lim,
                "magnitudes": ph.magnitudes,
                "colours": ph.colours,
            }),
        ));
    }
    // Brightest first; ties by address, so the list is the same everywhere.
    stars.sort_by(|a, b| {
        a.0.total_cmp(&b.0)
            .then_with(|| a.1["address"].as_str().cmp(&b.1["address"].as_str()))
    });
    let mut counts = vec![];
    let mut k = m::floor(stars.first().map_or(0.0, |s| s.0));
    while k <= m::floor(ask.limit_mag) {
        let n = stars.iter().filter(|s| s.0 < k + 1.0).count();
        counts.push(serde_json::json!({"mag": k + 1.0, "n": n}));
        k += 1.0;
    }
    // Y4: the other galaxies, the same way one level up.
    let (galaxies, galaxy_walk) = if ask.galaxies {
        let (g, w) = crate::galaxies::galaxies_seen(
            world.c,
            world.hs,
            &world.cp.galaxy,
            st,
            sky,
            world.host,
            crate::galaxies::GalaxyAsk {
                observer_pc: obs,
                axes: &ax,
                cone,
                limit_mag: ask.limit_mag,
                limit_band,
                bands: &bands,
                t_myr: t,
                paths: ask.satellite_paths,
                light: ask.galaxy_light,
                min_halo_msun: ask.min_halo_msun,
                reach_mpc: ask.galaxy_reach_mpc,
            },
        )?;
        (g.into_iter().map(|g| g.1).collect::<Vec<_>>(), w)
    } else {
        (vec![], serde_json::Value::Null)
    };
    // Y5n1: the glowing regions round hot young stars.
    let nebulae = if ask.nebulae {
        Some(crate::sky_nebulae::nebulae_seen(
            st,
            sky,
            crate::sky_nebulae::Ask {
                obs,
                axes: &ax,
                t_myr: t,
                cone,
                limit_mag: ask.limit_mag.min(crate::sky_nebulae::NEBULA_LIMIT_MAG),
                radii_pc: &nebula_radii,
                pc_m,
                part: ask.part,
            },
        )?)
    } else {
        None
    };
    let truncated = stars.len() > ask.max_stars;
    stars.truncate(ask.max_stars);
    // When the list is cut, the faintest star kept: ask sky_glow with this
    // as its limit and the stars cut off are in the glow (ruling: the glow
    // absorbs what a tier cannot draw).
    let kept_to_mag = if truncated {
        stars.last().map_or(ask.limit_mag, |s| s.0)
    } else {
        ask.limit_mag
    };
    if ask.points {
        let mut out = serde_json::json!({
            "galaxy": st.galaxy.to_string(),
            "observer": {"address": obs_addr, "star": obs_star, "xyz_pc": obs},
            "t_myr": t,
            "frame": frame,
            "limit_mag": ask.limit_mag,
            "band": ask.band,
            "bands": bands.iter().map(|b| b.id.clone()).collect::<Vec<_>>(),
            "cone": ask.cone,
            "points": columns(&stars, &bands),
            "sun_mag": sun_mags(&bands),
            "counts": counts,
            "galaxies": galaxies,
            "galaxy_walk": galaxy_walk,
            "truncated": truncated,
            "kept_to_mag": kept_to_mag,
            "conventions": "points: one entry a star in each column, brightest first in the limit band; dir is a galactic unit vector, three numbers a star (x toward l 0, b 0; z the north galactic pole); mag holds Vega magnitudes per band; sun_mag is the Sun's photosphere from 1 au in each band; positions are where each star was when its light left",
        });
        if let Some((n, w)) = nebulae {
            out["nebulae"] = serde_json::Value::Array(n);
            out["nebula_walk"] = w;
        }
        if let Some(o) = ask.part {
            out["part"] = o.into();
        }
        return Ok(out);
    }
    let mut out = serde_json::json!({
        "galaxy": st.galaxy.to_string(),
        "observer": {"address": obs_addr, "star": obs_star, "xyz_pc": obs},
        "t_myr": t,
        "frame": frame,
        "limit_mag": ask.limit_mag,
        "band": ask.band,
        "bands": bands.iter().map(|b| b.id.clone()).collect::<Vec<_>>(),
        "cone": ask.cone,
        "stars": stars.into_iter().map(|s| s.1).collect::<Vec<_>>(),
        "counts": counts,
        "walked": {"classes": walked, "reads": reads},
        "galaxies": galaxies,
        "galaxy_walk": galaxy_walk,
        "truncated": truncated,
        "kept_to_mag": kept_to_mag,
        "conventions": "l is measured from the direction of the galaxy's centre, b from its plane toward +z; dir is the same direction as a unit vector (x toward l 0, b 0; z the north galactic pole); magnitudes are Vega unless m_ab; counts are cumulative (stars brighter than mag); positions are where each star was when its light left",
    });
    if let Some((n, w)) = nebulae {
        out["nebulae"] = serde_json::Value::Array(n);
        out["nebula_walk"] = w;
    }
    if let Some(o) = ask.part {
        out["part"] = o.into();
    }
    Ok(out)
}
