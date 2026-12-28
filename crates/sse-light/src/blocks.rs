//! Light on a wire (ND2 part 2d): the general light blocks, so a chain can
//! carry a spectrum from what glows, through gas, to an eye.
//!
//! They are code blocks over the functions every other reader calls
//! ([`crate::gas::pass`], [`crate::colour::colour_of`]): one writing. Each
//! works on lists the length of the eye's wavelengths, so any Equation over
//! a list (a glow, a law of absorption from a paper) wires between them.
//! None of them names a kind of body, and none knows any gas: what a gas
//! does to light is its rows on the data sheet in force.

use crate::colour::colour_of;
use crate::gas::{pass, Amount, GasOptics, Layer, Passage};
use crate::table::Eye;
use serde_json::Value as J;
use sse_core::Dimension;
use sse_flow::decl::ExplainText;
use sse_flow::{
    Atom, AtomDecl, AtomError, AtomRegistry, BlockClass, Call, CostClass, Out, Param, Port,
    Reference, Shape, Val,
};
use std::collections::BTreeMap;

/// The wavelengths the eye is summed over, as a list.
pub const EYE_WAVELENGTHS: &str = "sse.eye.wavelengths";
/// Light on those wavelengths, as the eye sees it.
pub const EYE_COLOUR: &str = "sse.eye.colour";
/// A gas of known make-up, as a layer light can cross.
pub const GAS_LAYER: &str = "sse.gas.layer";
/// Light through that layer.
pub const THROUGH_GAS: &str = "sse.gas.light_through";
/// How much of one gas a make-up holds.
pub const SHARE_OF: &str = "sse.gas.share_of";
/// A make-up with one gas's share set.
pub const WITH_GAS: &str = "sse.gas.with_gas";

/// The kind a gas's make-up travels as: a share of its particles by gas.
pub const MAKEUP_KIND: &str = "atmosphere.makeup";
/// The kinds a chain publishes a surface's colour as.
pub const SURFACE_COLOUR: [&str; 3] = [
    "light.surface_red",
    "light.surface_green",
    "light.surface_blue",
];

/// What the new kinds carry, in words, for whoever wires a block.
pub const PORT_SAYS: &[(&str, &str)] = &[
    (MAKEUP_KIND, "what a gas is made of: the share of its particles that each gas is, by the data sheet's name for it (h, he, na), adding up to about one"),
    ("gas.layer", "a layer of gas light can cross: its temperature (K), how far through it the light goes (m) and how many particles of each gas there are in a cubic metre"),
    ("gas.share", "the share of a mix's particles that one gas is, 0 to 1"),
    ("gas.path_length", "how far through a gas the light goes"),
    ("gas.optical_depth_by_wavelength", "how hard a gas is to see through at each wavelength of a list: at 1 about a third of the light gets through"),
    ("light.surface_red", "how much red a surface's light looks to have on a screen, beside its strongest colour as 1"),
    ("light.surface_green", "how much green a surface's light looks to have on a screen, beside its strongest colour as 1"),
    ("light.surface_blue", "how much blue a surface's light looks to have on a screen, beside its strongest colour as 1"),
    ("light.chromaticity_x", "where a colour sits on the eye's colour chart, across (CIE 1931 x)"),
    ("light.chromaticity_y", "where a colour sits on the eye's colour chart, up (CIE 1931 y)"),
];

const CIE: (&str, Option<&str>) = (
    "Wyman, C., Sloan, P.-P. and Shirley, P. 2013, Journal of Computer Graphics Techniques 2(2), 1: simple analytic approximations to the CIE XYZ color matching functions.",
    None,
);
const RL79: (&str, Option<&str>) = (
    "Rybicki, G. B. and Lightman, A. P. 1979, Radiative Processes in Astrophysics, Wiley: light through an absorbing gas.",
    Some("10.1002/9783527618170"),
);

type Run = fn(&[Val], &[f64], Option<&J>) -> Result<Vec<Val>, String>;

/// One light block behind a code block's face.
struct LightBlock {
    decl: AtomDecl,
    /// Its config names one gas of the data sheet.
    names_a_gas: bool,
    run: Run,
}

impl Atom for LightBlock {
    fn decl(&self) -> &AtomDecl {
        &self.decl
    }
    fn eval(&self, _: &[f64], _: &[f64]) -> Result<Vec<f64>, AtomError> {
        Err(AtomError(format!(
            "{} carries lists or records; it runs through its typed form",
            self.decl.id
        )))
    }
    fn eval_typed(&self, v: &[Val], p: &[f64], cx: &mut Call) -> Result<Out, AtomError> {
        (self.run)(v, p, cx.config)
            .map(Out::values)
            .map_err(|e| AtomError(format!("{}: {e}", self.decl.id)))
    }
    fn check_config(&self, config: Option<&J>) -> Result<(), String> {
        if self.names_a_gas {
            return gas_of(config).map(|_| ());
        }
        match config {
            None => Ok(()),
            Some(_) => Err(format!("{} takes no config", self.decl.id)),
        }
    }
}

fn gas_of(config: Option<&J>) -> Result<&str, String> {
    config
        .and_then(|c| c.get("gas"))
        .and_then(J::as_str)
        .filter(|g| !g.is_empty())
        .ok_or_else(|| "say which gas: {\"gas\": \"<its id on the data sheet>\"}".into())
}

fn port(name: &str, kind: &str, dim: Dimension, shape: Shape) -> Port {
    Port {
        name: name.into(),
        kind: kind.into(),
        dim,
        valid: None,
        shape: (shape != Shape::Number).then_some(shape),
        any_dim: false,
    }
}
fn list(name: &str, kind: &str, dim: Dimension) -> Port {
    port(name, kind, dim, Shape::List(Box::new(Shape::Number)))
}
fn number(name: &str, kind: &str, dim: Dimension) -> Port {
    port(name, kind, dim, Shape::Number)
}
fn record(name: &str, kind: &str) -> Port {
    port(name, kind, Dimension::NONE, Shape::Record)
}

fn block(
    id: &str,
    ports: (Vec<Port>, Vec<Port>),
    refs: &[(&str, Option<&str>)],
    says: [&str; 2],
    run: Run,
) -> LightBlock {
    LightBlock {
        decl: AtomDecl {
            id: id.into(),
            version: "1.0.0".into(),
            inputs: ports.0,
            outputs: ports.1,
            params: vec![],
            cost_class: CostClass::Light,
            references: refs
                .iter()
                .map(|(t, d)| Reference {
                    text: (*t).into(),
                    doi: d.map(Into::into),
                    url: None,
                })
                .collect(),
            explain: ExplainText {
                curious: says[0].into(),
                science: says[1].into(),
                formula: String::new(),
            },
            class: Some(BlockClass::Code),
            dims: None,
        },
        names_a_gas: false,
        run,
    }
}

fn eye() -> Result<Eye, String> {
    crate::scenario::light_model()
        .table
        .eye
        .clone()
        .ok_or_else(|| "the light table has no eye".into())
}
fn numbers(v: &Val, what: &str) -> Result<Vec<f64>, String> {
    v.list()
        .and_then(|l| l.iter().map(Val::num).collect())
        .ok_or_else(|| format!("{what} is a list of numbers"))
}
fn as_list(v: Vec<f64>) -> Val {
    Val::List(v.into_iter().map(Val::Number).collect())
}
fn makeup(v: &Val) -> Result<BTreeMap<String, f64>, String> {
    v.to_serde()
        .map_err(|e| format!("the make-up is a share for each gas: {e}"))
}

/// The absorption of every gas of a layer, from the data sheet in force. A
/// gas with no row there is read as clear, as [`pass`] reads one whose row
/// has no absorption yet.
fn optics_of(layer: &Layer, sheet: &sse_reference::Reference) -> Result<Vec<GasOptics>, String> {
    layer
        .gases
        .iter()
        .map(|a| match sheet.row("substances", &a.gas) {
            Some(_) => GasOptics::from_sheet(sheet, &a.gas),
            None => Ok(GasOptics {
                gas: a.gas.clone(),
                particle_mass_kg: 0.0,
                features: None,
                polarisability_m3: None,
                ionisation_j: None,
            }),
        })
        .collect()
}

fn blocks() -> Vec<LightBlock> {
    let metre = Dimension::LENGTH;
    let per_m3 = Dimension([-3, 0, 0, 0, 0, 0, 0]);
    // Light per wavelength: W m-2 for each metre of wavelength.
    let radiance = Dimension([-1, 1, -3, 0, 0, 0, 0]);
    let none = Dimension::NONE;
    let kelvin = Dimension::TEMPERATURE;
    let waves = || list("wavelengths", "light.wavelength", metre);
    let light = |n: &str| list(n, "light.spectral_radiance", radiance);

    let mut through = block(
        THROUGH_GAS,
        (
            vec![waves(), light("light"), record("layer", "gas.layer")],
            vec![
                light("light"),
                list("optical_depth", "gas.optical_depth_by_wavelength", none),
            ],
        ),
        &[RL79],
        [
            "Shines light through a layer of gas and gives what comes out the far side: each gas takes its own colours away.",
            "Every absorption row the data sheet in force holds for each gas of the layer (a measured band, a line widened by heat and by crowding, a pair of colliding molecules) adds to one optical depth at each wavelength; the light falls as the exponential of it (Beer and Lambert). Absorption only: no light is scattered in, and a gas with no rows is clear.",
        ],
        |v, p, _| {
            let wl = numbers(&v[0], "wavelengths")?;
            let light = numbers(&v[1], "light")?;
            let layer: Layer = v[2].to_serde().map_err(|e| format!("the layer: {e}"))?;
            let sheet = sse_physics::sheet_with("substances");
            let gases = optics_of(&layer, &sheet)?;
            let passage = Passage {
                address: String::new(),
                layers: vec![layer],
                path_factor: p[0],
            };
            let out = pass(&passage, &gases, &wl, &light, &sheet)?;
            Ok(vec![as_list(out.light_out), as_list(out.optical_depth)])
        },
    );
    through.decl.params = vec![Param {
        name: "paths".into(),
        dim: none,
        default: 1.0,
        range: Some((0.0, 100.0)),
        description: "how many times over the light crosses the layer: 1 for a body's own glow seen straight on, 2 for light that comes down and goes back up".into(),
    }];

    let mut share = block(
        SHARE_OF,
        (
            vec![record("makeup", MAKEUP_KIND)],
            vec![number("share", "gas.share", none)],
        ),
        &[RL79],
        [
            "Reads how much of one gas there is in a mix, so a formula can use it.",
            "The share of the particles that are the gas named in the block's settings; none of it is 0.",
        ],
        |v, _, c| {
            let g = gas_of(c)?;
            Ok(vec![Val::Number(
                makeup(&v[0])?.get(g).copied().unwrap_or(0.0),
            )])
        },
    );
    share.names_a_gas = true;

    let mut with = block(
        WITH_GAS,
        (
            vec![
                record("makeup", MAKEUP_KIND),
                number("share", "gas.share", none),
            ],
            vec![record("makeup", MAKEUP_KIND)],
        ),
        &[RL79],
        [
            "Puts an amount of one gas into a mix, such as molecules that form where it is cool.",
            "Sets the share of the gas named in the block's settings, counted beside the particles already there. The other gases keep their own shares, so a gas made out of another needs that one's share set too.",
        ],
        |v, _, c| {
            let g = gas_of(c)?;
            let x = v[1].num().ok_or("the share is a number")?;
            if x < 0.0 {
                return Err(format!("{g} can't have a share below nothing ({x})"));
            }
            let mut m = makeup(&v[0])?;
            m.insert(g.into(), x);
            Ok(vec![Val::from_serde(&m)?])
        },
    );
    with.names_a_gas = true;

    vec![
        block(
            EYE_WAVELENGTHS,
            (vec![], vec![waves()]),
            &[CIE],
            [
                "The colours of the rainbow an eye can see, as a list of wavelengths for other blocks to work along.",
                "The wavelengths the light table sums the eye's response over (380 to 780 nm in 5 nm steps as shipped).",
            ],
            |_, _, _| Ok(vec![as_list(eye()?.wavelengths_m())]),
        ),
        block(
            EYE_COLOUR,
            (
                vec![light("light")],
                vec![
                    number("red", SURFACE_COLOUR[0], none),
                    number("green", SURFACE_COLOUR[1], none),
                    number("blue", SURFACE_COLOUR[2], none),
                    number("x", "light.chromaticity_x", none),
                    number("y", "light.chromaticity_y", none),
                ],
            ),
            &[CIE],
            [
                "Turns light into the colour a person would see.",
                "The light at the eye's wavelengths is summed against the eye's three responses (CIE 1931 standard observer) and turned into a screen's red, green and blue as amounts of light, the strongest as 1: colour, not brightness. A colour no screen can show is held to the nearest edge.",
            ],
            |v, _, _| {
                let c = colour_of(&eye()?, &numbers(&v[0], "light")?)?;
                Ok(c.linear_srgb
                    .iter()
                    .chain(&c.chromaticity)
                    .map(|x| Val::Number(*x))
                    .collect())
            },
        ),
        block(
            GAS_LAYER,
            (
                vec![
                    record("makeup", MAKEUP_KIND),
                    number("temperature", "gas.temperature", kelvin),
                    number("particles", "gas.partner_density", per_m3),
                    number("depth", "gas.path_length", metre),
                ],
                vec![record("layer", "gas.layer")],
            ),
            &[RL79],
            [
                "Makes a layer of gas out of what it is made of, how warm and crowded it is, and how deep.",
                "Shares the particles in each cubic metre out by the make-up. One temperature and one mix through the whole depth; stack several for a gas that changes with height.",
            ],
            |v, _, _| {
                let get = |i: usize, what: &str| {
                    v[i].num()
                        .filter(|x| *x >= 0.0)
                        .ok_or_else(|| format!("{what} is a number of zero or more"))
                };
                let n = get(2, "particles")?;
                let layer = Layer {
                    t_k: get(1, "temperature")?,
                    path_m: get(3, "depth")?,
                    gases: makeup(&v[0])?
                        .into_iter()
                        .map(|(gas, share)| Amount {
                            gas,
                            number_density_m3: share * n,
                        })
                        .collect(),
                };
                Ok(vec![Val::from_serde(&layer)?])
            },
        ),
        through,
        share,
        with,
    ]
}

/// Add the light blocks to a registry (the kernel does, at start).
pub fn register(r: &mut AtomRegistry) {
    for b in blocks() {
        r.insert(Box::new(b));
    }
}
