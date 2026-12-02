//! A giant's cells' colours seen from above (picture quality P2), for the
//! weather op's `field` and `patch` with `colour: true`: the world's gas mix
//! read once into what one molecule does to light (Rayleigh from the light
//! table, absorption from the data sheet's rows), each cell's decks and
//! hazes stacked on it layer by layer (`sse_light::column`). The renderer
//! draws the colour as given and keeps no colour sum of its own.

use sse_climate::Conditions;
use sse_light::column::{
    condensate_optics, substance_named, AirShape, Deck, GasLight, Haze, Material, Optics, Painter,
    CLOUD_G, HAZE_G,
};
use sse_weather::contract::Cell;

/// The chromophore's optical depth is given at 1 µm (Sromovsky et al.
/// 2017); with no index row for it yet, its depth is carried to the visible
/// by an Ångström exponent of 1.5, the stand-in the renderer used
/// (fudge register: haze that absorbs, TA3a).
const CHROMOPHORE_AT_NM: f64 = 1000.0;
const CHROMOPHORE_ANGSTROM: f64 = 1.5;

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
    Haze(String, [f64; 3], f64),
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
    let absorb_m2 = if amounts.is_empty() {
        vec![0.0; wl.len()]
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
        let p = sse_light::gas::pass(&unit, &gas_optics, &wl, &light, sheet)?;
        for s in p.not_looked_up.iter().chain(&p.outside_measured) {
            note(said, s.clone());
        }
        p.optical_depth
    };
    let gas = GasLight {
        wavelengths_m: wl.clone(),
        rayleigh_m2,
        absorb_m2,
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
}

impl Book {
    pub fn new(wl: &[f64]) -> Self {
        Book {
            keys: vec![],
            materials: vec![],
            wl: wl.to_vec(),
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

    /// A haze's material, from its colour.
    pub fn haze(
        &mut self,
        sheet: &sse_reference::Reference,
        kind: &str,
        colour: [f64; 3],
        radius_um: f64,
        said: &mut Vec<String>,
    ) -> Result<usize, String> {
        self.index(sheet, Key::Haze(kind.to_string(), colour, radius_um), said)
    }

    pub fn has_chromophore(&self) -> bool {
        self.keys
            .iter()
            .any(|k| matches!(k, Key::Haze(kind, _, _) if kind == "chromophore"))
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
        let wl = &self.wl;
        let (mat, stretched) = match &key {
            Key::Deck(name, radius_um) => {
                let optics = match substance_named(sheet, name) {
                    Some(id) => condensate_optics(sheet, &id, radius_um * 1e-6)?,
                    None => None,
                };
                let optics = optics.unwrap_or_else(|| {
                    note(said, format!("{name}: the data sheet gives no colour or index for it, so it is drawn white"));
                    Optics::Colour([1.0, 1.0, 1.0])
                });
                let m = Material::new(&optics, CLOUD_G, 550.0, 0.0, wl)?;
                if let Optics::Colour(_) = optics {
                    note(said, format!("{name}: drawn from its condensed colour (no measured index on the sheet yet)"));
                }
                m
            }
            Key::Haze(kind, colour, _) => {
                let (at, ang) = if kind == "chromophore" {
                    (CHROMOPHORE_AT_NM, CHROMOPHORE_ANGSTROM)
                } else {
                    (550.0, 0.0)
                };
                Material::new(&Optics::Colour(*colour), HAZE_G, at, ang, wl)?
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

pub(crate) fn colour_cells(
    c: &Conditions,
    sheet: &sse_reference::Reference,
    light_t_k: Option<f64>,
    cells: &[Cell],
) -> Result<Coloured, String> {
    if c.solid_surface {
        return Err("a cell's colour from above is worked out for a world with no ground under its air (a giant); a world with ground is drawn over its ground".into());
    }
    let mut said = vec![];
    let prep = prepare(c, sheet, light_t_k, &mut said)?;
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
            let material = book.deck(sheet, &l.condensate, l.particle_radius_um, &mut said)?;
            decks.push(Deck {
                material,
                cover: l.cloud_cover,
                optical_depth: l.optical_depth,
                height_m: 0.5 * (l.base_m + l.top_m),
            });
        }
        let mut hazes = vec![];
        for a in cell.aerosols.iter().filter(|a| a.optical_depth > 0.0) {
            let material = book.haze(sheet, &a.kind, a.colour, a.particle_radius_um, &mut said)?;
            hazes.push(Haze {
                material,
                optical_depth: a.optical_depth,
            });
        }
        cell_decks.push(decks);
        cell_hazes.push(hazes);
    }
    if book.has_chromophore() {
        note(&mut said, "The red chromophore is drawn from its colour, its depth carried from 1 µm to the visible as the stand-in has it, until the sheet holds its optics".into());
    }
    let mut painter = Painter::new(&prep.eye, &prep.light, prep.shape, prep.gas, book.materials)?;
    let mut seen = Vec::with_capacity(cells.len());
    for (d, h) in cell_decks.iter().zip(&cell_hazes) {
        seen.push(painter.seen_rgb(d, h)?);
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
        let block = sse_weather::scenario::block();
        let key = TileKey::new(0, 0, 0, 0).unwrap();
        let tile = block.field(c, Date { day: 0.0 }, key, 8, &[]);
        let sheet = sse_reference::Reference::base();
        let k = colour_cells(c, &sheet, None, &tile.cells).unwrap();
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
        c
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
