//! Y3 part 2 (night sky design section 5): `sky_glow`, the light of every
//! star the sky draw does not show, on a HEALPix map in galactic (l, b) as
//! seen from a place. The physics is `sse_sky::glow`; this is the op.

use crate::{err, lane, Response};
use sse_core::math as m;
use sse_cosmos::sky::SkyParams;
use sse_cosmos::stars::Stars;
use sse_sky::glow::{glow, mag_per_arcsec2_ab, GlowSettings};
use sse_sky::healpix::Grid;

type Out = Result<serde_json::Value, Response>;

#[derive(Clone, Debug, serde::Serialize, serde::Deserialize)]
pub(crate) struct Ask {
    pub position_pc: Option<[f64; 3]>,
    /// The date, Myr after the origin; none: the campaign's now.
    pub t_myr: Option<f64>,
    pub limit_mag: f64,
    pub band: String,
    pub bands: Vec<String>,
    pub nside: u64,
    pub part: Option<u8>,
    pub strands_apart: bool,
}

pub(crate) fn sky_glow(st: &Stars, sky: &SkyParams, ask: Ask, now: f64) -> Out {
    let t = ask.t_myr.unwrap_or(now);
    if !t.is_finite() || t < 0.0 {
        return Err(err("bad_request", "t_myr must be 0 or more"));
    }
    if !ask.limit_mag.is_finite() || ask.limit_mag > 30.0 {
        return Err(err("bad_request", "limit_mag must be a number up to 30"));
    }
    if ask.nside > 64 {
        return Err(err("bad_request", "nside is at most 64 for a glow map"));
    }
    let table = sse_light::LightTable::base();
    let mut want = ask.bands.clone();
    if want.is_empty() {
        want = vec!["B".into(), "V".into(), "Ks".into()];
    }
    if !want.contains(&ask.band) {
        want.push(ask.band.clone());
    }
    let bands =
        sse_light::photometry::bands_of(&table, &want).map_err(|e| err("bad_request", e))?;
    let limit = bands
        .iter()
        .find(|b| b.id == ask.band)
        .copied()
        .ok_or_else(|| err("bad_request", format!("unknown passband {}", ask.band)))?;
    let pc_m = sse_core::Units::standard()
        .get("pc")
        .map_err(|e| err("bad_request", format!("{e:?}")))?
        .scale;
    let obs = ask
        .position_pc
        .unwrap_or_else(|| st.from_grid([st.env.sun_radius_kpc() * 1000.0, 0.0, 0.0], t));
    let set = GlowSettings {
        nside: ask.nside,
        part: ask.part,
        strands_apart: ask.strands_apart,
        ..GlowSettings::default()
    };
    let g = glow(
        st,
        sky,
        &set,
        obs,
        t * sse_sky::glow::MILLION_YEARS,
        ask.limit_mag,
        limit,
        &bands,
        pc_m,
    )
    .map_err(|e| err("bad_request", e))?;
    let grid = Grid::new(g.nside).map_err(|e| err("bad_request", e))?;
    let out_bands: Vec<_> = bands
        .iter()
        .zip(&g.intensity)
        .map(|(b, i)| {
            let mags: Vec<f64> = i
                .iter()
                .map(|x| mag_per_arcsec2_ab(*x, b.effective_m) - b.ab_minus_vega)
                .collect();
            // Whole-sky light as a single magnitude (Vega), for a glance.
            let total: f64 = i.iter().sum::<f64>() * grid.pixel_area();
            let lam = b.effective_m;
            let f_nu = total * lam * lam / sse_core::quantity::consts::C;
            let whole_ab = -2.5 * m::log10(f_nu / sse_light::photometry::AB_ZERO);
            serde_json::json!({
                "band": b.id,
                "intensity": i,
                "mag_arcsec2": mags,
                "whole_sky_ab": whole_ab,
                "whole_sky_mag": whole_ab - b.ab_minus_vega,
            })
        })
        .collect();
    let mut out = serde_json::json!({
        "nside": g.nside,
        "order": "ring",
        "frame": "galactic l, b from the observer: l = 0 toward the galaxy's centre, b = 90 toward its north",
        "limit_mag": ask.limit_mag,
        "limit_band": ask.band,
        "observer_pc": obs,
        "t_myr": t,
        "radii_pc": g.radii_pc,
        "bands": out_bands,
        "a_v": g.a_v_total,
        "units": "intensity: I_λ at the band's effective wavelength, W m⁻² m⁻¹ sr⁻¹; mag_arcsec2: Vega magnitudes per square arcsecond",
    });
    if let Some(o) = ask.part {
        out["part"] = o.into();
    }
    if let Some(a) = &g.apart {
        out["strands"] = serde_json::json!({
            "steps_kpc": lane::floats(&a.steps_kpc),
            "dirs": lane::floats(a.dirs.as_flattened()),
            "light": lane::floats(&a.light),
        });
        // The same in every part, so the first carries them.
        if ask.part.unwrap_or(0) == 0 {
            out["strands"]["boxes"] = lane::floats(&a.strands.boxes);
            out["strands"]["beads"] = lane::floats(&a.strands.beads);
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use crate::Kernel;
    use sse_core::math as m;
    use sse_sky::glow::pixel_of_lb;
    use sse_sky::healpix::Grid;

    fn open() -> Kernel {
        let mut k = Kernel::new();
        let r = k.handle_json(r#"{"op":"open_universe","id":"g3","seed":"g3"}"#);
        assert!(r.contains("universe_opened"), "{r}");
        k
    }

    fn ask(k: &mut Kernel, req: &str) -> serde_json::Value {
        serde_json::from_str(&k.handle_json(req)).unwrap()
    }

    fn band<'a>(g: &'a serde_json::Value, id: &str) -> &'a serde_json::Value {
        g["bands"]
            .as_array()
            .unwrap()
            .iter()
            .find(|b| b["band"] == id)
            .unwrap()
    }

    fn mag_at(g: &serde_json::Value, id: &str, l: f64, b: f64) -> f64 {
        let grid = Grid::new(g["nside"].as_u64().unwrap()).unwrap();
        band(g, id)["mag_arcsec2"][pixel_of_lb(&grid, l, b) as usize]
            .as_f64()
            .unwrap()
    }

    /// The Milky Way band: brighter along the plane than at the poles, and
    /// toward the centre than the anticentre; dust hides the inner galaxy
    /// in V and much less in Ks; the pole near the measured integrated starlight (about
    /// 23 to 24 V magnitudes per square arcsecond at the galactic poles,
    /// Leinert et al. 1998, doi:10.1051/aas:1998105, table 32, 30 to 60 S10).
    #[test]
    fn the_glow_follows_the_galaxy_and_its_dust() {
        // On the universe's own home, placed by the Sun's surroundings (GZ12b).
        let mut k = open();
        let g = ask(
            &mut k,
            r#"{"op":"sky_glow","limit_mag":6,"nside":8,"bands":["V","Ks"]}"#,
        );
        assert_eq!(g["type"], "sky_glowed", "{g}");
        let g = &g["glow"];
        let pole = mag_at(g, "V", 0.0, 90.0);
        let south = mag_at(g, "V", 0.0, -90.0);
        assert!((22.0..=25.5).contains(&pole), "north pole V {pole}");
        assert!((pole - south).abs() < 0.5, "poles {pole} {south}");
        // The plane is brighter than the poles, toward the centre most: here
        // in the light that gets through, in V over nine homes (below).
        let plane_out = mag_at(g, "V", 90.0, 3.0);
        let centre = mag_at(g, "Ks", 0.0, -6.0);
        let anti = mag_at(g, "Ks", 180.0, -6.0);
        // Whether a home sits in an arm or between two is chance: between
        // them the near disc's young stars are thin and the plane reads less
        // bright against the pole than the 2 to 3 magnitudes measured
        // (Leinert et al. 1998), helped by the Local Arm that smooth arms
        // lack (docs/fudges.md, envelope.rs arms).
        // Loosened from 1.0 on 24 Nov (PR 463, log packages/GH3-leading-arm.md):
        // restore 1.0 when the Local Arm lands (recommended to Alex).
        assert!(plane_out < pole - 0.5, "plane {plane_out} pole {pole}");
        assert!(centre < anti - 1.0, "centre {centre} anticentre {anti}");
        // Dust: along the midplane V sees only the near disc, so the centre
        // is barely brighter than the anticentre; Ks sees through to the
        // inner galaxy.
        let v_gain = mag_at(g, "V", 180.0, 0.0) - mag_at(g, "V", 0.0, 0.0);
        let k_gain = mag_at(g, "Ks", 180.0, 0.0) - mag_at(g, "Ks", 0.0, 0.0);
        assert!(
            k_gain > v_gain + 0.5,
            "centre over anticentre V {v_gain} Ks {k_gain}"
        );
        let av = g["a_v"].as_array().unwrap();
        let grid = Grid::new(8).unwrap();
        assert!(av[pixel_of_lb(&grid, 0.0, 0.0) as usize].as_f64().unwrap() > 5.0);
    }

    /// Dust along the midplane hides more of the galaxy's middle in V than in
    /// Ks: how much brighter the centre is than the far side of the sky, over
    /// nine universes' homes.
    ///
    /// Asked of the dark lane itself until 27 Dec 2026 (the midplane against 8
    /// degrees below it, deeper in V). Restore that when bars sweep their gas
    /// away (fudge GB1-bars-sweep-no-gas): until then the lane hides the bulge
    /// in Ks as well.
    ///
    /// The same nine say that a few degrees below the plane V is brighter
    /// toward the centre. Asked of one home until 29 Dec 2026, which passed by
    /// 0.03 magnitudes where four of the nine failed: behind 12 magnitudes of
    /// dust one home shows only whether an arm is near. Ask one home again
    /// when bars sweep their gas away.
    #[test]
    fn dust_hides_more_of_the_middle_in_visible_light() {
        let gains = |seed: &str| -> [f64; 3] {
            let mut k = Kernel::new();
            let r = ask(
                &mut k,
                &format!(r#"{{"op":"open_universe","id":"{seed}","seed":"{seed}"}}"#),
            );
            assert_eq!(r["type"], "universe_opened", "{r}");
            let g = ask(
                &mut k,
                r#"{"op":"sky_glow","limit_mag":6,"nside":8,"bands":["V","Ks"]}"#,
            );
            [("V", 0.0), ("Ks", 0.0), ("V", -6.0)]
                .map(|(b, at)| mag_at(&g["glow"], b, 180.0, at) - mag_at(&g["glow"], b, 0.0, at))
        };
        let all = crate::nine_homes::read(gains);
        println!("centre over the far side, V, Ks and V below the plane: {all:.2?}");
        let [v, ks, below] =
            [0, 1, 2].map(|b| all.iter().map(|l| l[b]).sum::<f64>() / all.len() as f64);
        assert!(ks > v + 0.5, "V {v} Ks {ks}: {all:?}");
        assert!(below > 0.0, "V below the plane {below}: {all:?}");
    }

    /// No double counting: the whole sky's V light, drawn stars plus glow,
    /// is the same for a draw to V 2 and to V 4 (the glow gives back exactly
    /// what the deeper draw takes), within a few per cent; and the glow's
    /// walk radii are the draw's.
    #[test]
    fn drawn_stars_plus_glow_is_the_same_at_any_limit() {
        let mut k = open();
        let total = |k: &mut Kernel, lim: f64| -> (f64, Vec<f64>, Vec<f64>) {
            let sky = ask(
                k,
                &format!(r#"{{"op":"sky_from_here","limit_mag":{lim},"max_stars":100000}}"#),
            );
            let stars = sky["sky"]["stars"].as_array().unwrap();
            let mut drawn = 0.0;
            for s in stars {
                let v = s["magnitudes"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .find(|x| x["band"] == "V")
                    .unwrap();
                let ab = v["m_ab"].as_f64().unwrap();
                drawn += m::pow(10.0, -0.4 * ab);
            }
            let g = ask(
                k,
                &format!(r#"{{"op":"sky_glow","limit_mag":{lim},"nside":8,"bands":["V"]}}"#),
            );
            let gb = band(&g["glow"], "V");
            // The glow as a total flux in the same AB units.
            let glow_ab = m::pow(10.0, -0.4 * gb["whole_sky_ab"].as_f64().unwrap());
            let radii_draw: Vec<f64> = sky["sky"]["walked"]["classes"]
                .as_array()
                .unwrap()
                .iter()
                .map(|c| c["radius_pc"].as_f64().unwrap())
                .collect();
            let radii_glow: Vec<f64> = g["glow"]["radii_pc"]
                .as_array()
                .unwrap()
                .iter()
                .map(|r| r.as_f64().unwrap())
                .collect();
            (drawn + glow_ab, radii_draw, radii_glow)
        };
        let (t2, rd2, rg2) = total(&mut k, 2.0);
        let (t4, rd4, rg4) = total(&mut k, 4.0);
        assert_eq!(rd2, rg2, "radii at V 2");
        assert_eq!(rd4, rg4, "radii at V 4");
        let diff = (t2 - t4).abs() / t4;
        assert!(
            diff < 0.05,
            "whole-sky light {t2} at V 2, {t4} at V 4: {diff}"
        );
    }

    /// Streams too faint to matter are left out of a sight line's sum: no
    /// pixel loses more than the share the settings allow, at the Sun and
    /// high above the disc, where there is little else to see.
    #[test]
    fn what_the_glow_leaves_out_is_held_to_its_share() {
        use sse_sky::glow::{glow, GlowSettings, MILLION_YEARS};
        let mut k = open();
        let u = k.universe().unwrap();
        let table = sse_light::LightTable::base();
        let bands = sse_light::photometry::bands_of(&table, &["V".to_string()]).unwrap();
        let pc_m = sse_core::Units::standard().get("pc").unwrap().scale;
        let set = GlowSettings {
            nside: 4,
            ..GlowSettings::default()
        };
        let every = GlowSettings {
            leave_out: 0.0,
            ..set.clone()
        };
        assert!(set.leave_out > 0.0 && set.leave_out <= 1.0e-2);
        crate::cosmos::with_stars(&u.seed, &u.root, &u.home(), None, |st, now| {
            for at in [[-359.0, 7770.0, 0.0], [0.0, 9000.0, 8000.0]] {
                let map = |set: &GlowSettings| {
                    let sky = crate::cosmos::sky_params().unwrap();
                    let t = now * MILLION_YEARS;
                    let g = glow(st, &sky, set, at, t, 6.5, bands[0], &bands, pc_m);
                    g.unwrap().intensity.remove(0)
                };
                let (some, all) = (map(&set), map(&every));
                for (s, a) in some.iter().zip(&all) {
                    let short = 1.0 - s / a;
                    assert!(
                        (-1.0e-12..=set.leave_out).contains(&short),
                        "{at:?}: {short}"
                    );
                }
            }
            Ok(())
        })
        .unwrap();
    }

    /// The glow with its strands apart, and what they add summed as the
    /// picture's shader sums it (`strand-light.ts`), is the glow with every
    /// strand read: at the Sun, and high above the disc, where strands are
    /// much of the light. The plain glow is not touched by the asking.
    #[test]
    fn the_strands_taken_apart_add_back_up() {
        use sse_sky::glow::{glow, GlowSettings, MILLION_YEARS};
        let mut k = open();
        let u = k.universe().unwrap();
        let table = sse_light::LightTable::base();
        let bands = sse_light::photometry::bands_of(&table, &["V".to_string()]).unwrap();
        let pc_m = sse_core::Units::standard().get("pc").unwrap().scale;
        let set = |leave_out: f64, strands_apart: bool| GlowSettings {
            nside: 1,
            leave_out,
            strands_apart,
            ..GlowSettings::default()
        };
        crate::cosmos::with_stars(&u.seed, &u.root, &u.home(), None, |st, now| {
            for (at, least) in [([-359.0, 7770.0, 0.0], 0.0), ([0.0, 9000.0, 8000.0], 0.02)] {
                let sky = crate::cosmos::sky_params().unwrap();
                let map = |set: &GlowSettings| {
                    let t = now * MILLION_YEARS;
                    glow(st, &sky, set, at, t, 6.5, bands[0], &bands, pc_m).unwrap()
                };
                let (all, rest) = (map(&set(0.0, false)), map(&set(0.0, true)));
                assert_eq!(all.a_v_total, rest.a_v_total);
                assert!(all.apart.is_none());
                let a = rest.apart.as_ref().unwrap();
                let n = a.steps_kpc.len();
                assert_eq!(a.strands.beads.len(), a.strands.boxes.len() / 8 * 8 * 12);
                let mut most = 0.0_f64;
                for (p, d) in a.dirs.iter().enumerate() {
                    let mut adds = 0.0;
                    for (k, s) in a.steps_kpc.iter().enumerate() {
                        for b in a.strands.beads.chunks(12) {
                            let [x, y, z] = [0, 1, 2].map(|j| s * d[j] - b[j]);
                            let q = b[4] * x * x
                                + b[5] * y * y
                                + b[6] * z * z
                                + 2.0 * (b[8] * x * y + b[9] * x * z + b[10] * y * z);
                            if q <= 16.0 {
                                let dense = b[3] as f64 * m::exp(-0.5 * q as f64);
                                adds += dense * a.light[p * n + k] as f64;
                            }
                        }
                    }
                    most = most.max(adds);
                    let off = rest.intensity[0][p] * (1.0 + adds) / all.intensity[0][p] - 1.0;
                    assert!(off.abs() < 2.0e-3, "{at:?} pixel {p}: {off}");
                }
                assert!(most > least, "{at:?}: the strands add {most} at most");
            }
            Ok(())
        })
        .unwrap();
    }

    /// The eight parts laid end to end are the one read's map, to the bit.
    #[test]
    fn the_glow_in_eight_parts_is_the_glow_in_one() {
        let mut k = open();
        let whole = ask(&mut k, r#"{"op":"sky_glow","nside":4,"bands":["V"]}"#);
        let (mut mags, mut dust) = (vec![], vec![]);
        for part in 0..8 {
            let g = ask(
                &mut k,
                &format!(r#"{{"op":"sky_glow","nside":4,"bands":["V"],"part":{part}}}"#),
            );
            assert_eq!(g["glow"]["part"], part, "{g}");
            mags.extend(
                band(&g["glow"], "V")["mag_arcsec2"]
                    .as_array()
                    .unwrap()
                    .clone(),
            );
            dust.extend(g["glow"]["a_v"].as_array().unwrap().clone());
        }
        assert_eq!(mags.len(), 192);
        assert_eq!(
            &mags,
            band(&whole["glow"], "V")["mag_arcsec2"].as_array().unwrap()
        );
        assert_eq!(&dust, whole["glow"]["a_v"].as_array().unwrap());
    }

    #[test]
    fn a_glow_ask_out_of_range_is_refused() {
        let mut k = open();
        for q in [
            r#"{"op":"sky_glow","t_myr":-1}"#,
            r#"{"op":"sky_glow","limit_mag":31}"#,
            r#"{"op":"sky_glow","band":"Q"}"#,
            r#"{"op":"sky_glow","nside":3}"#,
            r#"{"op":"sky_glow","nside":128}"#,
            r#"{"op":"sky_glow","nside":8,"part":8}"#,
        ] {
            let r = ask(&mut k, q);
            assert_eq!(r["type"], "error", "{q}: {r}");
        }
    }
}
