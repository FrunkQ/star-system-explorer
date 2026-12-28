//! A giant's cells' colours seen from above (picture quality P2), for the
//! weather op's `field` and `patch` with `colour: true`: the world's gas mix
//! read once into what one molecule does to light (Rayleigh from the light
//! table, absorption from the data sheet's rows), each cell's decks and
//! hazes stacked on it layer by layer (`sse_light::column`). The renderer
//! draws the colour as given and keeps no colour sum of its own.

use sse_climate::Conditions;
use sse_light::column::{
    condensate_optics, haze_table, retrieved_size_rule, substance_named, AirShape, Deck, DepthRule,
    GasLight, Haze, Material, Optics, Painter, CLOUD_G, HAZE_G,
};
use sse_weather::contract::Cell;

/// A haze with no index on the sheet is drawn from its stand-in colour, its
/// depth carried from the wavelength it is given at to the visible by an
/// Ångström exponent of 1.5, the stand-in the renderer used (fudge register:
/// haze that absorbs, TA3a). A haze with an index reaches the visible through
/// its particles' own extinction.
const STAND_IN_ANGSTROM: f64 = 1.5;

/// The wavelength an aerosol's optical depth is given at (TC1: a colourant
/// keeps its reference world's; else 550 nm).
fn haze_at_nm(a: &sse_weather::contract::Aerosol) -> f64 {
    if a.at_nm > 0.0 {
        a.at_nm
    } else {
        550.0
    }
}

/// What the colours come with: one per cell, and plain words on what was
/// stood in for.
pub(crate) struct Coloured {
    pub seen: Vec<[f64; 3]>,
    pub said: Vec<String>,
}

fn note(said: &mut Vec<String>, s: String) {
    if !said.contains(&s) {
        said.push(s);
    }
}

/// Keys a material by what it is made from, so each is read once.
#[derive(Clone, PartialEq)]
enum Key {
    Deck(String, f64),
    /// Kind, stand-in colour, radius µm, reference wavelength nm, absorption factor.
    Haze(String, [f64; 3], f64, f64, f64),
}

/// What is the same for every cell of one world: the eye, the star's light,
/// what one molecule of the air does to light and the air's shape. Shared by
/// the colour from above and the light down the column ("From here").
pub(crate) struct Prepared {
    pub eye: sse_light::table::Eye,
    pub wl: Vec<f64>,
    /// The star's light at the eye's wavelengths (black body, any scale).
    pub light: Vec<f64>,
    pub t_light_k: f64,
    pub gas: GasLight,
    pub shape: AirShape,
    /// The air's gases the data sheet holds absorption rows for, and how much.
    pub gas_optics: Vec<sse_light::gas::GasOptics>,
    pub amounts: Vec<sse_light::gas::Amount>,
}

pub(crate) fn prepare(
    gs: &sse_weather::giants::GiantSettings,
    c: &Conditions,
    sheet: &sse_reference::Reference,
    light_t_k: Option<f64>,
    said: &mut Vec<String>,
) -> Result<Prepared, String> {
    let model = sse_light::emit::Model::base();
    let table = &model.table;
    let eye = table.eye.as_ref().ok_or("the light table has no eye")?;
    let wl = eye.wavelengths_m();
    let t_light = light_t_k.filter(|t| *t > 0.0).unwrap_or(
        sheet
            .constant("T_sun")
            .or_else(|| sse_physics::constant("T_sun"))
            .ok_or("the data sheet has no T_sun")?,
    );
    let light: Vec<f64> = wl.iter().map(|l| sse_light::planck(*l, t_light)).collect();

    // Rayleigh per molecule of the mix, over the gases the light table knows.
    let known = table.gases.as_ref().ok_or("the light table has no gases")?;
    let mut shares: Vec<sse_light::air::Share> = c
        .gases
        .iter()
        .filter(|(g, x)| **x > 0.0 && known.list.iter().any(|k| k.id == **g))
        .map(|(g, x)| sse_light::air::Share {
            gas: g.clone(),
            fraction: *x,
        })
        .collect();
    let total: f64 = shares.iter().map(|s| s.fraction).sum();
    if total <= 0.0 || !total.is_finite() {
        return Err(
            "none of the air's gases is in the light table, so its scattering is not known".into(),
        );
    }
    if total < 0.98 {
        note(said, format!("{:.1}% of the air is gases the light table has no scattering for; the rest stands in for it", 100.0 * (1.0 - total)));
    }
    for s in &mut shares {
        s.fraction /= total;
    }
    let air = sse_light::air::Air {
        address: c.address.to_string(),
        gases: shares,
        surface_pressure_pa: c.pressure_bar * 1.0e5,
        surface_temperature_k: c.t_surface_k,
        gravity_m_s2: c.gravity_m_s2,
    };
    let optics = sse_light::air::optics(&air, &wl, table)?;
    let rayleigh_m2: Vec<f64> = optics.at.iter().map(|a| a.cross_section_m2).collect();

    // Absorption per molecule of the mix: each gas at its mole fraction over
    // one metre of one molecule a cubic metre.
    let mut gas_optics = vec![];
    let mut amounts = vec![];
    for (g, x) in c.gases.iter().filter(|(_, x)| **x > 0.0) {
        // TC1: a gas the sheet marks as absorbing only in the ultraviolet is clear here, and said so plainly.
        let clear = sheet
            .row("substances", g)
            .and_then(|r| r.get("optical")?.get("visible_clear")?.get("v")?.as_bool())
            .unwrap_or(false);
        if clear {
            continue;
        }
        match sse_light::gas::GasOptics::from_sheet(sheet, g) {
            Ok(o) => {
                gas_optics.push(o);
                amounts.push(sse_light::gas::Amount {
                    gas: g.clone(),
                    number_density_m3: *x,
                });
            }
            Err(e) => note(said, format!("{g}: read as clear ({e})")),
        }
    }
    let (absorb_m2, pairs_m5) = if amounts.is_empty() {
        (vec![0.0; wl.len()], vec![])
    } else {
        let unit = sse_light::gas::Passage {
            address: c.address.to_string(),
            layers: vec![sse_light::gas::Layer {
                t_k: c.t_surface_k,
                path_m: 1.0,
                gases: amounts.clone(),
            }],
            path_factor: 1.0,
        };
        let (alone, paired): (Vec<_>, Vec<_>) =
            gas_optics.iter().map(|g| g.alone_and_paired()).unzip();
        let alone = sse_light::gas::pass(&unit, &alone, &wl, &light, sheet)?;
        let pairs = sse_light::gas::pass(&unit, &paired, &wl, &light, sheet)?;
        let notes = alone.not_looked_up.iter().chain(&alone.outside_measured);
        for s in notes.chain(&pairs.outside_measured) {
            note(said, s.clone());
        }
        let any = pairs.optical_depth.iter().any(|d| *d > 0.0);
        let pairs = if any { pairs.optical_depth } else { vec![] };
        (alone.optical_depth, pairs)
    };
    // L4: a gas that condenses is held to its vapour curve above its deck, so the gas above counts only what it
    // can hold there (methane over an ice giant's methane cloud), not its deep share.
    let mut held = vec![];
    let h = c.scale_height_m();
    for (g, rows) in sse_weather::giants::held_shares(gs, c) {
        let Some(i) = amounts.iter().position(|a| a.gas == g) else {
            continue;
        };
        let one = sse_light::gas::Passage {
            address: c.address.to_string(),
            layers: vec![sse_light::gas::Layer {
                t_k: c.t_surface_k,
                path_m: 1.0,
                gases: vec![sse_light::gas::Amount {
                    gas: g.clone(),
                    number_density_m3: 1.0,
                }],
            }],
            path_factor: 1.0,
        };
        let per = sse_light::gas::pass(&one, &gas_optics[i..=i], &wl, &light, sheet)?;
        let p0 = c.pressure_bar.max(1e-9);
        held.push(sse_light::column::HeldGas {
            absorb_m2: per.optical_depth,
            deep_share: amounts[i].number_density_m3,
            heights_m: rows
                .iter()
                .map(|(p, _)| h * sse_core::math::ln(p0 / p))
                .collect(),
            shares: rows.iter().map(|(_, x)| *x).collect(),
        });
    }
    let gas = GasLight {
        wavelengths_m: wl.clone(),
        rayleigh_m2,
        absorb_m2,
        pairs_m5,
        held,
    };
    let shape = AirShape {
        p0_pa: c.pressure_bar * 1.0e5,
        scale_height_m: c.scale_height_m(),
        molecule_kg: c.mean_molar_kg
            / sheet
                .constant("N_A")
                .or_else(|| sse_physics::constant("N_A"))
                .ok_or("the data sheet has no N_A")?,
        gravity_m_s2: c.gravity_m_s2,
    };
    Ok(Prepared {
        eye: eye.clone(),
        wl,
        light,
        t_light_k: t_light,
        gas,
        shape,
        gas_optics,
        amounts,
    })
}

/// The materials of one world's decks and hazes, each read once.
pub(crate) struct Book {
    keys: Vec<Key>,
    pub materials: Vec<Material>,
    wl: Vec<f64>,
    /// Each haze as asked (kind, radius, colour, wavelength, as bits) with
    /// its material and the rule that carries its depth: the sheet is
    /// searched by name and the Mie series run once per haze, not once per
    /// cell (audit `slow-work-2026-12-06` item 1).
    hazes: Vec<(HazeAsk, usize, DepthRule)>,
    /// Each haze kind's index table on the sheet, if any, searched once.
    tables: Vec<(String, Option<sse_light::haze::IndexTable>)>,
}

/// A haze as a cell asks for it, less its depth.
#[derive(PartialEq)]
struct HazeAsk {
    kind: String,
    radius_um: u64,
    colour: [u64; 3],
    at_nm: u64,
    absorption: u64,
}

impl Book {
    pub fn new(wl: &[f64]) -> Self {
        Book {
            keys: vec![],
            materials: vec![],
            wl: wl.to_vec(),
            hazes: vec![],
            tables: vec![],
        }
    }

    /// A deck's material: its condensate from the sheet at its particles' radius.
    pub fn deck(
        &mut self,
        sheet: &sse_reference::Reference,
        name: &str,
        radius_um: f64,
        said: &mut Vec<String>,
    ) -> Result<usize, String> {
        self.index(sheet, Key::Deck(name.to_string(), radius_um), said)
    }

    /// A haze's material and its optical depth. A haze whose index was
    /// retrieved together with a particle size is drawn at that size, its
    /// mass held.
    pub fn haze(
        &mut self,
        sheet: &sse_reference::Reference,
        a: &sse_weather::contract::Aerosol,
        said: &mut Vec<String>,
    ) -> Result<(usize, f64), String> {
        let ask = HazeAsk {
            kind: a.kind.clone(),
            radius_um: a.particle_radius_um.to_bits(),
            colour: a.colour.map(f64::to_bits),
            at_nm: haze_at_nm(a).to_bits(),
            absorption: a.absorption.to_bits(),
        };
        if let Some((_, i, rule)) = self.hazes.iter().find(|(k, _, _)| *k == ask) {
            return Ok((*i, rule.depth(a.optical_depth)));
        }
        let (radius_um, rule) =
            match self.haze_optics(sheet, &a.kind, a.particle_radius_um * 1e-6)? {
                Some(o) => match retrieved_size_rule(o, haze_at_nm(a))? {
                    (Optics::Index { radius_m, .. }, r) => (radius_m * 1e6, r),
                    (_, r) => (a.particle_radius_um, r),
                },
                None => (a.particle_radius_um, DepthRule::AsGiven),
            };
        let i = self.index(
            sheet,
            Key::Haze(
                a.kind.clone(),
                a.colour,
                radius_um,
                haze_at_nm(a),
                a.absorption,
            ),
            said,
        )?;
        self.hazes.push((ask, i, rule));
        Ok((i, rule.depth(a.optical_depth)))
    }

    /// `sse_light::column::haze_optics`, the sheet searched once per kind.
    fn haze_optics(
        &mut self,
        sheet: &sse_reference::Reference,
        kind: &str,
        radius_m: f64,
    ) -> Result<Option<Optics>, String> {
        if radius_m <= 0.0 {
            return Ok(None);
        }
        let table = match self.tables.iter().find(|(k, _)| k == kind) {
            Some((_, t)) => t.clone(),
            None => {
                let t = haze_table(sheet, kind)?;
                self.tables.push((kind.to_string(), t.clone()));
                t
            }
        };
        Ok(table.map(|table| Optics::Index { table, radius_m }))
    }

    fn index(
        &mut self,
        sheet: &sse_reference::Reference,
        key: Key,
        said: &mut Vec<String>,
    ) -> Result<usize, String> {
        if let Some(i) = self.keys.iter().position(|k| *k == key) {
            return Ok(i);
        }
        let wl = &self.wl.clone();
        let (mat, stretched) = match &key {
            Key::Deck(name, radius_um) => {
                // A substance's condensate; else a mixture with a retrieved index (L4: a haze held at a
                // condensation level), drawn as haze particles.
                let (optics, g) = match substance_named(sheet, name) {
                    Some(id) => (condensate_optics(sheet, &id, radius_um * 1e-6)?, CLOUD_G),
                    None => match self.haze_optics(sheet, name, radius_um * 1e-6)? {
                        Some(o) => (Some(o), HAZE_G),
                        None => (None, CLOUD_G),
                    },
                };
                let optics = optics.unwrap_or_else(|| {
                    note(said, format!("{name}: the data sheet gives no colour or index for it, so it is drawn white"));
                    Optics::Colour([1.0, 1.0, 1.0])
                });
                let m = Material::new(&optics, g, 550.0, 0.0, wl)?;
                if let Optics::Colour(_) = optics {
                    note(said, format!("{name}: drawn from its condensed colour (no measured index on the sheet yet)"));
                }
                m
            }
            Key::Haze(kind, colour, radius_um, at, absorption) => {
                match self.haze_optics(sheet, kind, radius_um * 1e-6)? {
                    Some(optics) => {
                        // L4: a photochemical haze's particles darker or paler than the sheet's by the
                        // sunlight they have taken in.
                        let optics = match optics {
                            Optics::Index {
                                mut table,
                                radius_m,
                            } if *absorption != 1.0 => {
                                for k in table.k.iter_mut() {
                                    *k *= absorption.max(0.0);
                                }
                                Optics::Index { table, radius_m }
                            }
                            o => o,
                        };
                        Material::new(&optics, HAZE_G, *at, 0.0, wl)?
                    }
                    None => {
                        let ang = if *at != 550.0 {
                            note(said, format!("{kind}: drawn from its stand-in colour, its depth carried from {at} nm to the visible by the stand-in's slope, until the sheet holds its optics"));
                            STAND_IN_ANGSTROM
                        } else {
                            0.0
                        };
                        Material::new(&Optics::Colour(*colour), HAZE_G, *at, ang, wl)?
                    }
                }
            }
        };
        if stretched {
            note(said, "a material's index table does not cover all of visible light, so the nearest measured value is used beyond it".into());
        }
        self.keys.push(key);
        self.materials.push(mat);
        Ok(self.materials.len() - 1)
    }
}

/// A cell's column exactly as the painter reads it: each deck's material,
/// cover, depth and height, then each haze's material and depth, as bits.
fn column_key(decks: &[Deck], hazes: &[Haze]) -> Vec<u64> {
    let mut k = Vec::with_capacity(2 + 6 * decks.len() + 4 * hazes.len());
    k.push(decks.len() as u64);
    for d in decks {
        k.extend([
            d.material as u64,
            d.cover.to_bits(),
            d.optical_depth.to_bits(),
            d.height_m.to_bits(),
            d.base_m.to_bits(),
            d.top_m.to_bits(),
        ]);
    }
    k.push(hazes.len() as u64);
    for h in hazes {
        k.extend([
            h.material as u64,
            h.optical_depth.to_bits(),
            h.height_m.map_or(u64::MAX, f64::to_bits),
            h.half_m.to_bits(),
        ]);
    }
    k
}

/// Each cell's decks and hazes as the painter reads them, with what is the
/// same for the whole world.
type Stacked = (Prepared, Book, Vec<Vec<Deck>>, Vec<Vec<Haze>>);

fn stack_cells(
    gs: &sse_weather::giants::GiantSettings,
    c: &Conditions,
    sheet: &sse_reference::Reference,
    light_t_k: Option<f64>,
    cells: &[Cell],
    said: &mut Vec<String>,
) -> Result<Stacked, String> {
    if c.solid_surface {
        return Err("a cell's colour from above is worked out for a world with no ground under its air (a giant); a world with ground is drawn over its ground".into());
    }
    let prep = prepare(gs, c, sheet, light_t_k, said)?;
    let mut book = Book::new(&prep.wl);
    let mut cell_decks = vec![];
    let mut cell_hazes = vec![];
    for cell in cells {
        let mut decks = vec![];
        for l in cell
            .layers
            .iter()
            .filter(|l| !l.condensate.is_empty() && l.cloud_cover > 0.0 && l.optical_depth > 0.0)
        {
            let material = book.deck(sheet, &l.condensate, l.particle_radius_um, said)?;
            decks.push(Deck {
                material,
                cover: l.cloud_cover,
                optical_depth: l.optical_depth,
                height_m: 0.5 * (l.base_m + l.top_m),
                base_m: l.base_m.min(l.top_m),
                top_m: l.base_m.max(l.top_m),
            });
        }
        let mut hazes = vec![];
        for a in cell.aerosols.iter().filter(|a| a.optical_depth > 0.0) {
            let (material, optical_depth) = book.haze(sheet, a, said)?;
            // Heights as the decks' (`set_heights`), z = H ln(1 bar / p).
            let height_m = a
                .at_bar
                .filter(|p| *p > 0.0)
                .map(|p| -c.scale_height_m() * sse_core::math::ln(p));
            // Its thickness: a Gaussian in ln p of width w spread evenly over ±w (Braude et al. 2020's profile).
            let half_m = if height_m.is_some() {
                c.scale_height_m() * a.width_ln_p
            } else {
                0.0
            };
            hazes.push(Haze {
                material,
                optical_depth,
                height_m,
                half_m,
            });
        }
        cell_decks.push(decks);
        cell_hazes.push(hazes);
    }
    Ok((prep, book, cell_decks, cell_hazes))
}

/// Each cell's reflectance from above at the given wavelengths, nm (the
/// light the colour is read from, before the eye): for checks against
/// narrowband pictures such as Hubble's.
#[cfg(test)]
pub(crate) fn reflectance_at_nm(
    gs: &sse_weather::giants::GiantSettings,
    c: &Conditions,
    sheet: &sse_reference::Reference,
    cells: &[Cell],
    nm: &[f64],
) -> Result<Vec<Vec<f64>>, String> {
    let mut said = vec![];
    let (prep, book, cell_decks, cell_hazes) = stack_cells(gs, c, sheet, None, cells, &mut said)?;
    let w: Vec<f64> = prep.wl.iter().map(|x| x * 1e9).collect();
    let mut painter = Painter::new(&prep.eye, &prep.light, prep.shape, prep.gas, book.materials)?;
    let mut out = vec![];
    for (d, h) in cell_decks.iter().zip(&cell_hazes) {
        let r = painter.reflectance(d, h)?;
        out.push(
            nm.iter()
                .map(|&x| {
                    let i = w.iter().position(|v| *v >= x).unwrap_or(w.len() - 1).max(1);
                    let f = ((x - w[i - 1]) / (w[i] - w[i - 1])).clamp(0.0, 1.0);
                    r[i - 1] + (r[i] - r[i - 1]) * f
                })
                .collect(),
        );
    }
    Ok(out)
}

pub(crate) fn colour_cells(
    gs: &sse_weather::giants::GiantSettings,
    c: &Conditions,
    sheet: &sse_reference::Reference,
    light_t_k: Option<f64>,
    cells: &[Cell],
) -> Result<Coloured, String> {
    let mut said = vec![];
    let (prep, book, cell_decks, cell_hazes) =
        stack_cells(gs, c, sheet, light_t_k, cells, &mut said)?;
    let mut painter = Painter::new(&prep.eye, &prep.light, prep.shape, prep.gas, book.materials)?;
    // A giant's face has thousands of cells but only a few hundred distinct
    // columns (Jupiter 213, Saturn 427: audit `slow-work-2026-12-06` item 1),
    // so each distinct column is worked out once. Within one painter a column
    // always gives the same colour, so this changes no answer.
    let mut columns: std::collections::BTreeMap<Vec<u64>, [f64; 3]> = Default::default();
    let mut seen = Vec::with_capacity(cells.len());
    for (d, h) in cell_decks.iter().zip(&cell_hazes) {
        let key = column_key(d, h);
        if let Some(rgb) = columns.get(&key) {
            seen.push(*rgb);
            continue;
        }
        let rgb = painter.seen_rgb(d, h)?;
        columns.insert(key, rgb);
        seen.push(rgb);
    }
    Ok(Coloured { seen, said })
}

/// SSE4's giant gallery (P2; Alex, 1 Dec: "show how every atmo mix changes
/// the atmosphere colours"): one giant swept through its temperature and its
/// methane, each face's mean colour from its own decks and gas. Printed with
/// `--nocapture`; held to the trends the physics gives.
#[cfg(test)]
mod gallery {
    use super::colour_cells;
    use sse_surface::atlas::TileKey;
    use sse_weather::{Date, WeatherBlock};

    fn mean(c: &sse_climate::Conditions) -> [f64; 3] {
        let block = sse_weather::rules::in_force();
        let key = TileKey::new(0, 0, 0, 0).unwrap();
        let tile = block.field(c, Date { day: 0.0 }, key, 8, &[]);
        let sheet = sse_reference::Reference::base();
        let k = colour_cells(
            &sse_weather::giants::base_settings(),
            c,
            &sheet,
            None,
            &tile.cells,
        )
        .unwrap();
        let mut s = [0.0; 3];
        for v in &k.seen {
            for (i, x) in v.iter().enumerate() {
                assert!(x.is_finite() && (0.0..=1.0).contains(x), "{v:?}");
                s[i] += x / k.seen.len() as f64;
            }
        }
        s
    }

    fn giant(t_k: f64, ch4: f64) -> sse_climate::Conditions {
        let mut c = sse_weather::scenario::fixture("Jupiter");
        c.t_surface_k = t_k;
        let h2 = c.gases.get("h2").copied().unwrap_or(0.0);
        c.gases.insert("ch4".into(), ch4);
        c.gases.insert("h2".into(), h2 - ch4 + 0.003);
        // Methane also makes colourants (TC1: the chromophore and the hydrocarbon haze need it), which would
        // redden the step from none to some; held at none here so the row isolates the gas's own absorption.
        c.colourants = [
            "chromophore",
            "hydrocarbon_haze",
            "sulphur_haze",
            "phosphorus_haze",
        ]
        .into_iter()
        .map(|k| (k.to_string(), 0.0))
        .collect();
        c
    }

    /// L4: the condensation haze's depth at 550 nm, kept in the weather pack beside the retrieved one, is the
    /// retrieved depth carried through the sheet's index by the Mie series (a radius or index edit that leaves them
    /// apart fails here).
    #[test]
    fn the_condensation_haze_depths_agree_with_the_sheet() {
        let sheet = sse_reference::Reference::base();
        let gs = sse_weather::giants::base_settings();
        assert!(
            !gs.clouds.condensation_hazes.is_empty(),
            "the base pack holds the ice giants' hazes"
        );
        for h in &gs.clouds.condensation_hazes {
            if let Some(dark) = &h.darkened {
                assert!(
                    sse_light::column::haze_optics(&sheet, dark, h.particle_um * 1e-6)
                        .unwrap()
                        .is_some(),
                    "the sheet holds the darkened {dark}'s index"
                );
            }
            let optics = sse_light::column::haze_optics(&sheet, &h.material, h.particle_um * 1e-6)
                .unwrap()
                .expect("the sheet holds the haze's index");
            let sse_light::column::Optics::Index { table, radius_m } = optics else {
                panic!("an index")
            };
            let q = |nm: f64| {
                let (n, k, _) = table.at(nm);
                sse_physics::run(
                    "sse.light.mie_size_spread",
                    &[
                        radius_m,
                        table
                            .size_variance
                            .unwrap_or(sse_light::column::SIZE_VARIANCE),
                        nm * 1e-9,
                        n,
                        k,
                    ],
                )
                .unwrap()[0]
            };
            for a in &h.anchors {
                let want = a.tau * q(550.0) / q(a.at_nm);
                eprintln!(
                    "{} tau {} at {} nm is {want:.4} at 550 nm",
                    a.world, a.tau, a.at_nm
                );
                assert!(
                    (a.tau_550 - want).abs() <= 0.01 * want,
                    "{}: pack {} against {want}",
                    a.world,
                    a.tau_550
                );
            }
        }
    }

    /// The main cloud's retrieval (Braude et al. 2020 table 5, optical depth per bar at 890 nm) carried to the
    /// colour column's 550 nm, and its extinction efficiency there, both by Mie over the size spread from the
    /// sheet's `main-cloud` index: the pack's two derived numbers must agree with the sheet.
    #[test]
    fn the_main_cloud_depth_agrees_with_the_sheet() {
        let sheet = sse_reference::Reference::base();
        let gs = sse_weather::giants::base_settings();
        let ml = gs
            .clouds
            .main_layer
            .expect("the base pack holds the main cloud");
        let optics = sse_light::column::haze_optics(&sheet, &ml.condensate, ml.particle_um * 1e-6)
            .unwrap()
            .expect("the sheet holds the main cloud's index");
        let sse_light::column::Optics::Index { table, radius_m } = optics else {
            panic!("an index")
        };
        let q = |nm: f64| {
            let (n, k, _) = table.at(nm);
            sse_physics::run(
                "sse.light.mie_size_spread",
                &[
                    radius_m,
                    table
                        .size_variance
                        .unwrap_or(sse_light::column::SIZE_VARIANCE),
                    nm * 1e-9,
                    n,
                    k,
                ],
            )
            .unwrap()[0]
        };
        let (q550, q_at) = (q(550.0), q(ml.at_nm));
        let want = ml.per_bar * q550 / q_at;
        eprintln!(
            "main cloud {} per bar at {} nm is {want:.3} at 550 nm, Q {q550:.3}",
            ml.per_bar, ml.at_nm
        );
        assert!(
            (ml.per_bar_550 - want).abs() <= 0.01 * want,
            "pack {} against {want}",
            ml.per_bar_550
        );
        assert!(
            (ml.extinction_550 - q550).abs() <= 0.01 * q550,
            "pack {} against {q550}",
            ml.extinction_550
        );
    }

    #[test]
    fn the_giant_gallery_follows_the_mix() {
        let blue = |c: [f64; 3]| c[2] / c[0].max(1e-9);
        let mut rows = vec![];
        for t in [76.0, 110.0, 165.0] {
            let mut last = 0.0;
            for x in [0.0, 0.003, 0.01, 0.023, 0.05] {
                let c = mean(&giant(t, x));
                rows.push(format!(
                    "{t:>5.0} K  CH4 {:>4.1}%  rgb {:.3} {:.3} {:.3}",
                    100.0 * x,
                    c[0],
                    c[1],
                    c[2]
                ));
                // More methane takes out more red, never less.
                assert!(
                    blue(c) >= last - 1e-9,
                    "{t} K, CH4 {x}: {c:?} after blue/red {last}"
                );
                last = blue(c);
            }
        }
        eprintln!("{}", rows.join("\n"));
    }
}
