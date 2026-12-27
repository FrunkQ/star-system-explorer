//! The weather's per-cell and per-step laws as code blocks (RB6w; Alex
//! 17 Dec 2026: such laws stay kernel code but show in the chain as code
//! blocks, inputs and outputs visible, the working changed only in a PR or
//! a fork).
//!
//! Each block runs the same function the kernel's weather calls (one
//! writing), with the settings in force, so what a flow reads is what the
//! kernel draws, bit for bit (`stages_tests.rs`). The kernel keeps calling
//! the functions directly, so the blocks cost it no speed. The laws worked
//! once for a world are formula blocks already (`sse.weather.*`).
//!
//! A world comes in as the climate's own record (`climate.conditions`), so
//! a flow given a world can run these beside the climate's stages.

use crate::conditions::Conditions;
use crate::contract::{Cell, Date, WeatherSystem};
use crate::{giants, mixing, rules, stirred};
use sse_core::Dimension;
use sse_flow::decl::ExplainText;
use sse_flow::{
    Atom, AtomDecl, AtomError, AtomRegistry, BlockClass, Call, CostClass, Out, Param, Port,
    Reference, Shape, Val,
};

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
fn rec(name: &str, kind: &str) -> Port {
    port(name, kind, Dimension::NONE, Shape::Record)
}
fn recs(name: &str, kind: &str) -> Port {
    let list = Shape::List(Box::new(Shape::Record));
    port(name, kind, Dimension::NONE, list)
}
fn number(name: &str, kind: &str, dim: Dimension) -> Port {
    port(name, kind, dim, Shape::Number)
}
fn param(name: &str, default: f64, range: (f64, f64), says: &str) -> Param {
    Param {
        name: name.into(),
        dim: Dimension::NONE,
        default,
        range: Some(range),
        description: says.into(),
    }
}
/// A place: latitude then longitude.
fn place() -> Vec<Param> {
    vec![
        param(
            "latitude",
            0.0,
            (-90.0, 90.0),
            "degrees north of the equator (south is negative)",
        ),
        param("longitude", 0.0, (-180.0, 180.0), "degrees east"),
    ]
}

type Cite = (&'static str, &'static str);
const TOMPKINS: Cite = ("Tompkins, A. M. 2002, A prognostic parameterization for the subgrid-scale variability of water vapor and clouds in large-scale models and its use to diagnose cloud cover, J. Atmos. Sci. 59, 1917", "10.1175/1520-0469(2002)059<1917:APPFTS>2.0.CO;2");
const EADY: Cite = (
    "Eady, E. T. 1949, Long waves and cyclone waves, Tellus 1(3), 33-52",
    "10.1111/j.2153-3490.1949.tb01265.x",
);
const CARLSON: Cite = ("Carlson, T. N. 1980, Airflow through midlatitude cyclones and the comma cloud pattern, Mon. Wea. Rev. 108, 1498", "10.1175/1520-0493(1980)108<1498:ATMCAT>2.0.CO;2");
const VASAVADA: Cite = ("Vasavada, A. R. and Showman, A. P. 2005, Jovian atmospheric dynamics: an update after Galileo and Cassini, Rep. Prog. Phys. 68, 1935", "10.1088/0034-4885/68/8/R06");
const AREF: Cite = (
    "Aref, H. 1984, Stirring by chaotic advection, J. Fluid Mech. 143, 1",
    "10.1017/S0022112084001233",
);

type Run = fn(&rules::RuleBlock, &[Val], &[f64]) -> Result<Vec<Val>, String>;

/// One weather law behind a code block's face.
pub struct Stage {
    decl: AtomDecl,
    run: Run,
    /// The function the kernel calls, for the block's page ("Made in code").
    pub source: &'static str,
}

impl Atom for Stage {
    fn decl(&self) -> &AtomDecl {
        &self.decl
    }
    fn eval(&self, _: &[f64], _: &[f64]) -> Result<Vec<f64>, AtomError> {
        Err(AtomError(format!(
            "{} carries records; it runs through its typed form",
            self.decl.id
        )))
    }
    fn eval_typed(&self, v: &[Val], p: &[f64], _: &mut Call) -> Result<Out, AtomError> {
        (self.run)(&rules::in_force(), v, p)
            .map(Out::values)
            .map_err(|e| AtomError(format!("{}: {e}", self.decl.id)))
    }
}

#[allow(clippy::too_many_arguments)]
fn stage(
    id: &str,
    source: &'static str,
    inputs: Vec<Port>,
    outputs: Vec<Port>,
    params: Vec<Param>,
    refs: &[Cite],
    curious: &str,
    science: &str,
    run: Run,
) -> Stage {
    Stage {
        decl: AtomDecl {
            id: id.into(),
            version: "1.0.0".into(),
            inputs,
            outputs,
            params,
            cost_class: CostClass::Heavy,
            references: refs
                .iter()
                .map(|(text, doi)| Reference {
                    text: (*text).into(),
                    doi: Some((*doi).into()),
                    url: None,
                })
                .collect(),
            explain: ExplainText {
                curious: curious.into(),
                science: science.into(),
                formula: String::new(),
            },
            class: Some(BlockClass::Code),
            dims: None,
        },
        run,
        source,
    }
}

fn read<T: serde::de::DeserializeOwned>(v: &[Val], i: usize, what: &str) -> Result<T, String> {
    v.get(i)
        .ok_or_else(|| format!("no {what}"))?
        .to_serde()
        .map_err(|e| format!("{what}: {e}"))
}
fn world(v: &[Val]) -> Result<Conditions, String> {
    read(v, 0, "conditions")
}
fn date(v: &[Val]) -> Result<Date, String> {
    let day = v.get(1).and_then(Val::num).ok_or("no day")?;
    Ok(Date { day })
}
/// The bands and jets of a giant; a plain refusal for a world with ground.
fn banded(r: &rules::RuleBlock, c: &Conditions) -> Result<giants::GiantLayout, String> {
    if giants::is_giant(c) {
        Ok(giants::layout(&r.giants, c))
    } else {
        Err("this world has ground under its air, so it has no giant's bands".into())
    }
}

/// The weather's code blocks.
pub fn stages() -> Vec<Stage> {
    let cond = || rec("conditions", sse_climate::stages::CONDITIONS_KIND);
    let day = || number("day", "weather.time_days", Dimension::NONE);
    let storms = || recs("storms", "weather.storms");
    let speed = Dimension::VELOCITY;
    vec![
        stage(
            "sse.weather.storms",
            "crates/sse-weather/src/rules.rs::systems_at",
            vec![cond(), day()],
            vec![storms()],
            vec![],
            &[EADY, VASAVADA],
            "Lists every storm alive on a world on a day: cyclones, hurricanes and dust storms on a world with ground, great ovals, dark spots and polar storms on a giant.",
            "How many storms and how large come from the world's own formula blocks (the growing wave's length, storm rates, the giant's bands and its heat); which ones, and where, are keyed draws from the world's address, so the same storm is there on every device. On a giant, storms that touch in their band merge.",
            |r, v, _| {
                let (c, date) = (world(v)?, date(v)?);
                let list = r.systems_at(&c, &r.prepare(&c, date), date, &[]);
                Ok(vec![Val::List(
                    list.iter().map(Val::from_serde).collect::<Result<_, _>>()?,
                )])
            },
        ),
        stage(
            "sse.weather.sky",
            "crates/sse-weather/src/rules.rs::cell_at",
            vec![cond(), day(), storms()],
            vec![rec("sky", "weather.sky")],
            place(),
            &[TOMPKINS, CARLSON, VASAVADA],
            "Works out the sky over one place on one day: its clouds in three layers, wind, rain or snow, lightning, and the dust, smoke and haze in the air.",
            "On a world with ground: the season's average cloud and rain at that latitude, gathered into the day's pattern where a random field with the atmosphere's own scales passes saturation (Tompkins 2002), carried by the wind and wound round each storm, with each cyclone's fronts (Carlson 1980), the storms' own winds and rain, then ash, smoke, dust and spray. On a giant: belts and zones, jets, storms and colour at that place; a giant finds its own storms for the day and does not read the list given. No map of the ground is read here, so coasts and mountains do not count.",
            |r, v, p| {
                let (c, date) = (world(v)?, date(v)?);
                let storms: Vec<WeatherSystem> = v
                    .get(2)
                    .and_then(Val::list)
                    .ok_or("no storms")?
                    .iter()
                    .map(|s| s.to_serde().map_err(|e| format!("storms: {e}")))
                    .collect::<Result<_, _>>()?;
                let ready = r.prepare(&c, date);
                let cell = r.cell_at(&c, &ready, date, &storms, None, p[0], p[1]);
                Ok(vec![Val::from_serde(&cell)?])
            },
        ),
        stage(
            "sse.weather.read_sky",
            "crates/sse-weather/src/stages.rs::sky_numbers",
            vec![rec("sky", "weather.sky")],
            vec![
                number("cloud", "weather.share", Dimension::NONE),
                number("wind", "weather.wind_speed_10m", speed),
                number("falling", "weather.rain_mm_day", Dimension::NONE),
                number("warmer", "weather.warmer_than_usual", Dimension::TEMPERATURE),
                number("thunder", "weather.per_hour", Dimension::NONE),
            ],
            vec![],
            &[TOMPKINS],
            "Reads a finished sky as a few plain numbers, so any flow can go on from them.",
            "The cloud is the share of the sky hidden by all the layers together, each layer lying over the others by chance. The thunder is how many claps an hour are heard there (`sse.weather.thunder_heard`). The rest are the sky's own numbers. It reads the sky and works nothing out again.",
            |_, v, _| Ok(sky_numbers(&read::<Cell>(v, 0, "sky")?)),
        ),
        stage(
            "sse.weather.giant_wind",
            "crates/sse-weather/src/giants.rs::zonal_wind",
            vec![cond()],
            vec![number("wind", "weather.eastward_wind", speed)],
            place().into_iter().take(1).collect(),
            &[VASAVADA],
            "Tells how fast a giant's cloud tops blow east or west at one latitude, from its bands and jets.",
            "The bands' alternating jets, faster at the equator, with the polar jet blended in over its own width. How many jets there are and how fast they blow come from the giant's own size, spin and heat (Vasavada and Showman 2005).",
            |r, v, p| {
                let c = world(v)?;
                let l = banded(r, &c)?;
                let wind = giants::zonal_wind(&r.giants, &l, c.radius_m, p[0]);
                Ok(vec![Val::Number(wind)])
            },
        ),
        stage(
            "sse.weather.giant_carry",
            "crates/sse-weather/src/stirred.rs::stirred_patch",
            vec![cond(), day()],
            vec![rec("carried", "weather.carried")],
            {
                let mut p = place();
                p.push(param(
                    "half_width",
                    5000.0,
                    (1.0, 50000.0),
                    "kilometres from the middle of the patch to its edge",
                ));
                p.push(param(
                    "cells",
                    4.0,
                    (1.0, 32.0),
                    "how many cells the patch has along each side",
                ));
                p
            },
            &[AREF, VASAVADA],
            "Follows a giant's clouds backwards along the winds, to where each patch of cloud was made and how far it has been stretched since.",
            "Steps each cell back through the bands' winds, the polar jet and its polygon, the storms and every eddy, all from their stream functions, carrying the map's own stretching along the path (the chaotic stirring of Aref 1984). Strong jets hold eddies back from crossing them. Two generations of cloud are followed, each a deck's renewal time apart.",
            |r, v, p| {
                let (c, date) = (world(v)?, date(v)?);
                let l = banded(r, &c)?;
                let patch = stirred::stirred_patch(
                    &r.giants,
                    &r.settings.climate,
                    &c,
                    &l,
                    date.day,
                    p[0],
                    p[1],
                    p[2],
                    p[3] as u32,
                );
                Ok(vec![Val::from_serde(&patch)?])
            },
        ),
        stage(
            "sse.weather.giant_mixing",
            "crates/sse-weather/src/mixing.rs::mixing_profile",
            vec![cond()],
            vec![recs("mixing", "weather.mixing")],
            vec![],
            &[AREF, VASAVADA],
            "Works out how fast a giant's old clouds are blended away at each latitude, and how long a cloud keeps its shape.",
            "At each latitude the spreading by eddies of every size, each cut back where the band's shear tears it and where a strong jet holds it (`sse.weather.eddy_mixing`, `sse.weather.barrier_hold`); and the time the eddies take to fold a band's width down to nothing. None where the cloud deck is never renewed.",
            |r, v, _| {
                let c = world(v)?;
                let l = banded(r, &c)?;
                let found = mixing::mixing_profile(&r.giants, &r.settings.climate, &c, &l);
                let list = found.iter().map(Val::from_serde);
                Ok(vec![Val::List(list.collect::<Result<_, _>>()?)])
            },
        ),
    ]
}

/// Read a sky as plain numbers.
pub fn sky_numbers(cell: &Cell) -> Vec<Val> {
    let clear: f64 = cell
        .layers
        .iter()
        .map(|l| 1.0 - l.cloud_cover.clamp(0.0, 1.0))
        .product();
    vec![
        Val::Number(1.0 - clear),
        Val::Number(cell.wind10_m_s),
        Val::Number(cell.precip_mm_day),
        Val::Number(cell.temp_offset_k),
        Val::Number(crate::hooks::thunder_per_hour(cell)),
    ]
}

/// The ids of the weather's code blocks.
pub fn ids() -> Vec<String> {
    stages().iter().map(|s| s.decl.id.clone()).collect()
}

/// What each port that no formula block describes carries, with its units.
pub const PORT_SAYS: &[(&str, &str)] = &[
    ("weather.storms", "one entry for each storm alive on the day: its kind, where it is and the track it follows (day, degrees), its size (km), its strength (the strongest wind in m/s, or a plume's height in km), the days it is born and ends, and why it is there"),
    ("weather.sky", "the weather over one place: three layers of cloud from low to high, each with its cover (0 to 1), kind, optical depth, wind (m/s east and north) and heights (m); what falls (mm a day), lightning (flashes a year on each square kilometre), how much warmer than usual it is (K), the wind at ten metres (m/s), and what hangs in the air"),
    ("weather.carried", "a patch of cells, west to east then south to north, each with two generations of cloud: its age (days), its share, where it was made (degrees), how far it has been stretched (in doublings) and its area against the start"),
    ("weather.mixing", "none, or how a giant's old cloud is mixed: how fast it spreads at each latitude, with the jets holding it and without (m²/s), how long the deck takes to be renewed and stirred (days), and how much of the cloud is of each age"),
    ("weather.eastward_wind", "how fast the wind blows towards the east; a negative wind blows west"),
    ("weather.warmer_than_usual", "how much warmer the air near the ground is than its season's usual; negative is colder"),
];

/// Add the weather's code blocks to a registry (the kernel does, at start).
pub fn register(r: &mut AtomRegistry) {
    for s in stages() {
        r.insert(Box::new(s));
    }
}
