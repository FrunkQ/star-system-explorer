//! The climate's stages as code blocks (CB2; Alex 17 Dec 2026: per-step
//! laws stay kernel code but show in the chain as code blocks, inputs and
//! outputs visible, the working changed only in a PR or a fork).
//!
//! Each block (`BlockClass::Code`, by [`sse_flow::code`]) runs the same function `climate::orbit` calls (one writing),
//! with a kernel record carried through the flow by `Val::from_serde`, so
//! the flow `sse.base.world-climate` gives the kernel's climate bit for bit
//! (held by `world_climate_flow_is_the_kernel` in `stages_tests.rs`). The
//! kernel keeps calling the functions directly, so the chain costs no
//! speed. The cold laws inside each stage are formula blocks already (RB2,
//! RB2b).
//!
//! The per-place stages (the sea field and the rain march) need the map,
//! so they join a map flow later; the weather's moving storms are drawing,
//! not the world's climate.

use crate::climate::{self, Climate};
use crate::{Circulation, Conditions};
use sse_core::Dimension;
use sse_flow::code::{maybe, number, param, port, read, read_maybe, rec, recs, stage, Stage};
use sse_flow::{AtomRegistry, Param, Shape, Val};

/// The flow that wires the stages in the kernel's order, and then reads
/// numbers off the climate (RB7). The base climate pack
/// (`packs/base-climate`) carries it.
pub const WORLD_CLIMATE_FLOW: &str = "sse.base.world-climate";

/// Whether the kernel works the steps of flow `id` out itself, by calling
/// the same stages, so the flow only shows them.
pub fn is_kernel_flow(id: &str) -> bool {
    id == WORLD_CLIMATE_FLOW
}

/// The inputs any flow may name to be given a world: what its climate needs
/// to know of it, and the climate's name for that world and date.
pub const CONDITIONS_KIND: &str = "climate.conditions";
pub const KEY_KIND: &str = "climate.key";
pub fn is_world_kind(kind: &str) -> bool {
    kind == CONDITIONS_KIND || kind == KEY_KIND
}

const NC79: (&str, Option<&str>) = (
    "North, G. R. and Coakley, J. A. 1979, Journal of the Atmospheric Sciences 36, 1189: differences between seasonal and mean annual energy balance model calculations of climate.",
    Some("10.1175/1520-0469(1979)036<1189:DBSAMA>2.0.CO;2"),
);
const HH80: (&str, Option<&str>) = (
    "Held, I. M. and Hou, A. Y. 1980, Journal of the Atmospheric Sciences 37, 515: nonlinear axially symmetric circulations in a nearly inviscid atmosphere.",
    None,
);
const ST48: (&str, Option<&str>) = (
    "Stommel, H. 1948, Transactions, American Geophysical Union 29, 202: the westward intensification of wind-driven ocean currents.",
    Some("10.1029/TR029i002p00202"),
);
const MU50: (&str, Option<&str>) = (
    "Munk, W. H. 1950, Journal of Meteorology 7, 79: on the wind-driven ocean circulation.",
    Some("10.1175/1520-0469(1950)007<0080:OTWDOC>2.0.CO;2"),
);
const MJ93: (&str, Option<&str>) = (
    "Mellon, M. T. and Jakosky, B. M. 1993, Journal of Geophysical Research 98, 3345: geographic variations in the thermal and diffusive stability of ground ice on Mars.",
    None,
);
const CH55: (&str, Option<&str>) = (
    "Charnock, H. 1955, Quarterly Journal of the Royal Meteorological Society 81, 639: wind stress on a water surface.",
    Some("10.1002/qj.49708135027"),
);

const WI17: (&str, Option<&str>) = (
    "Williams, J.-P., Paige, D. A., Greenhagen, B. T. and Sefton-Nash, E. 2017, Icarus 283, 300: the global surface temperatures of the Moon as measured by the Diviner Lunar Radiometer Experiment.",
    Some("10.1016/j.icarus.2016.08.012"),
);

/// Rain or drying (kg/m² each second) as a depth of the world's own liquid,
/// metres each second.
fn depth(cl: &Climate, kg_m2_s: f64) -> Val {
    Val::Number(kg_m2_s / cl.liquid_kg_m3)
}

/// The climate's code blocks, in the kernel's order.
pub fn stages() -> Vec<Stage> {
    let cond = || rec("conditions", "climate.conditions");
    let seasons = || recs("seasons", "climate.seasons");
    let climate = || rec("climate", "climate.world");
    let k = Dimension::TEMPERATURE;
    let speed = Dimension::VELOCITY;
    let mut all = vec![
        stage(
            "sse.climate.energy_balance",
            "crates/sse-climate/src/climate.rs::energy_balance",
            vec![cond()],
            vec![seasons(), recs("exchange", "climate.exchange")],
            &[NC79],
            "Warms each band of latitude by its sunlight through the year, lets heat spread towards the poles, and settles each season's temperature, cloud, rain and ice.",
            "A seasonal energy-balance model in latitude bands with heat capacity (North and Coakley 1979): sunlight by band and season, albedo from each band's state, outgoing infrared fitted to the world's own mean, heat diffused poleward, land and sea as two columns where the world has both; stepped implicitly through the spin-up years, then each season's evaporation, rain and cloud diagnosed from its temperatures. A substance trading with its own ice (a carbon dioxide cap) runs that exchange here.",
            |v, _| {
                let cs = &crate::settings();
                let c: Conditions = read(v, 0, "conditions")?;
                let (s, ex) = climate::energy_balance(cs, &c);
                Ok(vec![Val::from_serde(&s)?, maybe(&ex)?])
            },
        ),
        stage(
            "sse.climate.circulation",
            "crates/sse-climate/src/circulation.rs::circulation",
            vec![cond()],
            vec![rec("circulation", "climate.circulation")],
            &[HH80, CH55],
            "Works out how many great wind belts the world has, where they meet, and how hard the wind blows at the surface.",
            "The Hadley cell's edge (Held and Hou 1980), the cells per hemisphere from the Rhines scale with the thermal wind as its speed, where air rises and sinks and the storm tracks run, and the surface wind's drag against the ground and sea (Charnock roughness at sea).",
            |v, _| {
                let cs = &crate::settings();
                let c: Conditions = read(v, 0, "conditions")?;
                Ok(vec![Val::from_serde(&crate::circulation::circulation(cs, &c))?])
            },
        ),
        stage(
            "sse.climate.ocean_gyres",
            "crates/sse-climate/src/climate.rs::ocean_of",
            vec![cond(), seasons()],
            vec![recs("ocean", "climate.ocean")],
            &[ST48, MU50],
            "Lays out the sea's great loops of current and the deep overturning, which sinks where the sea stays open all winter.",
            "Wind-driven gyres in each basin from the wind stress (Stommel 1948, Munk 1950), with western boundary currents; an overturning ring sized from the open sea by latitude, sinking at the winter ice margin. None on a world with no sea.",
            |v, _| {
                let cs = &crate::settings();
                let c: Conditions = read(v, 0, "conditions")?;
                let s: Vec<crate::ebm::Season> = read(v, 1, "seasons")?;
                Ok(vec![maybe(&climate::ocean_of(cs, &c, &s))?])
            },
        ),
        stage(
            "sse.climate.year",
            "crates/sse-climate/src/climate.rs::year",
            vec![
                cond(),
                port("key", "climate.key", Shape::Text),
                seasons(),
                recs("exchange", "climate.exchange"),
                rec("circulation", "climate.circulation"),
                recs("ocean", "climate.ocean"),
            ],
            vec![climate()],
            &[NC79],
            "Gathers the seasons into the year (labelled with the climate's key, which names the world and date): mean, coldest and warmest temperature by band, rain and evaporation in metres a year, and why.",
            "The year's means and ranges from the seasons, rain and evaporation in metres of the world's own liquid a year, the land's share of each band, and the explanation lines.",
            |v, _| {
                let cs = &crate::settings();
                let c: Conditions = read(v, 0, "conditions")?;
                let key = v.get(1).and_then(Val::text).ok_or("no key")?.to_string();
                let s = read(v, 2, "seasons")?;
                let ex = read_maybe(v, 3, "exchange")?;
                let cl: Circulation = read(v, 4, "circulation")?;
                let ocean = read_maybe(v, 5, "ocean")?;
                Ok(vec![Val::from_serde(&climate::year(cs, &c, key, s, ex, cl, ocean))?])
            },
        ),
        stage(
            "sse.climate.lasting_ice",
            "crates/sse-climate/src/climate.rs::with_lasting_ice",
            vec![climate()],
            vec![climate()],
            &[MJ93],
            "Finds where ice lies all year: the bands so cold, even in their warmest season, that ice there loses nothing to the air.",
            "An ice lasts the year where its warmest season, at its own albedo, leaves its vapour at the surface no denser than the air's (Mellon and Jakosky 1993).",
            |v, _| {
                let cs = &crate::settings();
                let cl: Climate = read(v, 0, "climate")?;
                Ok(vec![Val::from_serde(&climate::with_lasting_ice(cs, cl))?])
            },
        ),
        stage(
            "sse.climate.ground_wind",
            "crates/sse-climate/src/climate.rs::with_ground_wind",
            vec![climate()],
            vec![climate()],
            &[CH55],
            "Works out the wind you would feel standing on the ground: its everyday speed, its gusts, and the updraughts of warm air.",
            "The mean ten-metre wind per band and the spread of its gusts, from the circulation's surface drag, and what the daytime thermals add over dry ground (the free-convection limit of Panofsky et al. 1977).",
            |v, _| {
                let cs = &crate::settings();
                let cl: Climate = read(v, 0, "climate")?;
                Ok(vec![Val::from_serde(&climate::with_ground_wind(cs, cl))?])
            },
        ),
    ];
    all.push(stage(
        "sse.climate.read_world",
        "crates/sse-climate/src/stages.rs::world_numbers",
        vec![climate()],
        vec![
            number("mean", "climate.world_mean_temperature", k),
            number("coldest", "climate.world_coldest_temperature", k),
            number("warmest", "climate.world_warmest_temperature", k),
            number("rain", "climate.world_mean_rain", speed),
            number("cloud", "climate.world_mean_cloud", Dimension::NONE),
            number("belts", "climate.world_wind_belts", Dimension::NONE),
        ],
        &[NC79],
        "Reads a finished climate as a few plain numbers for the whole world, so any flow can go on from them.",
        "Means over the whole surface, each band of latitude weighted by its area; the coldest and warmest are the extremes of any band in any season; the wind belts are counted in one hemisphere. It reads the climate and works nothing out again.",
        |v, _| Ok(world_numbers(&read::<Climate>(v, 0, "climate")?)),
    ));
    let mut place = stage(
        "sse.climate.read_latitude",
        "crates/sse-climate/src/stages.rs::latitude_numbers",
        vec![climate()],
        vec![
            number("mean", "climate.latitude_mean_temperature", k),
            number("coldest", "climate.latitude_coldest_temperature", k),
            number("warmest", "climate.latitude_warmest_temperature", k),
            number("rain", "climate.latitude_rain", speed),
            number("evaporation", "climate.latitude_evaporation", speed),
            number("cloud", "climate.latitude_cloud", Dimension::NONE),
            number("wind", "climate.latitude_wind_speed", speed),
        ],
        &[NC79],
        "Reads a finished climate at one latitude: how warm, wet, cloudy and windy it is there over the year.",
        "The climate's bands read at the latitude set here, in a straight line between the middles of the two nearest bands. The wind is the mean speed ten metres up. It reads the climate and works nothing out again.",
        |v, p| Ok(latitude_numbers(&read::<Climate>(v, 0, "climate")?, p[0])),
    );
    place.decl.params = vec![Param {
        name: "latitude".into(),
        dim: Dimension::NONE,
        default: 0.0,
        range: Some((-90.0, 90.0)),
        description: "degrees north of the equator (south is negative)".into(),
    }];
    all.push(place);
    let mut day = stage(
        "sse.climate.airless_day",
        "crates/sse-climate/src/airless.rs::ground_day",
        vec![cond()],
        vec![
            rec("day", "climate.ground_day"),
            number("hottest", "climate.ground_hottest_temperature", k),
            number("coldest", "climate.ground_coldest_temperature", k),
            number("mean", "climate.ground_mean_temperature", k),
        ],
        &[WI17],
        "Follows bare ground through one day on a world with no air: how hot it bakes at noon and how cold it gets before dawn.",
        "Heat conducted down through the ground on a stretched grid, stepped implicitly until one day repeats the last. The surface takes the sun at its height for the hour, latitude and time of year, less what it reflects, adds the world's own heat, and glows as the fourth power of its temperature; the ground holds heat by the thermal inertia of its dust, and what a year has stored is handed back. Checked against Diviner's Moon (Williams et al. 2017).",
        |v, p| {
            let cs = &crate::settings();
            let c: Conditions = read(v, 0, "conditions")?;
            let d = crate::airless::ground_day(cs, &c, p[0], p[1], p[2])?;
            Ok(vec![
                Val::from_serde(&d)?,
                Val::Number(d.hottest_k()),
                Val::Number(d.coldest_k()),
                Val::Number(d.mean_k()),
            ])
        },
    );
    day.decl.params = vec![
        param(
            "latitude",
            0.0,
            (-90.0, 90.0),
            "degrees north of the equator (south is negative)",
        ),
        param(
            "longitude",
            0.0,
            (-180.0, 180.0),
            "degrees east of the point under the star; it matters only on a world that keeps one face to its star",
        ),
        param(
            "time_of_year",
            0.0,
            (0.0, 1.0),
            "how far through the year, 0 to 1, from the start of the northern spring",
        ),
    ];
    all.push(day);
    all
}

/// Read a climate as numbers for the whole world, in SI.
pub fn world_numbers(cl: &Climate) -> Vec<Val> {
    let least = cl.t_min_k.iter().copied().fold(f64::INFINITY, f64::min);
    let most = cl.t_max_k.iter().copied().fold(f64::NEG_INFINITY, f64::max);
    vec![
        Val::Number(cl.mean_of(&cl.t_k)),
        Val::Number(least),
        Val::Number(most),
        depth(cl, cl.mean_of(&cl.annual.precip)),
        Val::Number(cl.mean_of(&cl.cover)),
        Val::Number(f64::from(cl.circulation.cells)),
    ]
}

/// Read a climate at one latitude, in SI.
pub fn latitude_numbers(cl: &Climate, lat_deg: f64) -> Vec<Val> {
    vec![
        Val::Number(cl.t_at(lat_deg)),
        Val::Number(cl.lerp(&cl.t_min_k, lat_deg)),
        Val::Number(cl.lerp(&cl.t_max_k, lat_deg)),
        depth(cl, cl.lerp(&cl.annual.precip, lat_deg).max(0.0)),
        depth(cl, cl.lerp(&cl.annual.evap, lat_deg)),
        Val::Number(cl.lerp(&cl.cover, lat_deg)),
        Val::Number(cl.speed10_at(lat_deg)),
    ]
}

/// The ids of the climate's code blocks.
pub fn ids() -> Vec<String> {
    stages().iter().map(|s| s.decl.id.clone()).collect()
}

/// What each record a stage passes on holds, with its units: what somebody
/// wiring the block needs to know (Alex, 22 Dec 2026: "suitably described
/// for reuse", "and understanding").
pub const PORT_SAYS: &[(&str, &str)] = &[
    ("climate.conditions", "the world as its climate needs it: radius (m), gravity (m/s²), spin (hours), tilt (degrees), year (days), starlight (W/m²), Bond albedo, mean surface temperature (K), air pressure (bar) and its gases, its sea and how much of the world it covers, heat from inside (W/m²), and land by latitude"),
    ("climate.seasons", "one entry for each season, each by band of latitude from south to north: temperature (K), albedo, sunlight absorbed (W/m²), evaporation and rain (kg/m² each second), cloud cover (0 to 1) and wind near the ground (m/s)"),
    ("climate.exchange", "none, or the air's main gas freezing out and thawing: air pressure by season (Pa), ice on the ground by band (kg/m²), and which bands keep it all year"),
    ("climate.circulation", "the layout of the winds: wind belts in each hemisphere, their edges, where air sinks and rises and where storms run (degrees of latitude), the wind's scale (m/s) and the height of the weather layer (m)"),
    ("climate.ocean", "none, or the sea's currents: the great loops in each basin and the deep overturning, with the heat they carry (W)"),
    ("climate.key", "a name for this climate that says which world and which date it is for"),
    ("climate.world", "the finished climate by band of latitude: mean, coldest and warmest temperature (K), rain and evaporation (metres a year), cloud cover, wind and gusts at ten metres (m/s), every season, the circulation, the currents, lasting ice, and the reasons in words"),
    ("climate.world_mean_temperature", "the surface's mean temperature over the year and the whole world"),
    ("climate.world_coldest_temperature", "the coldest season of the coldest band of latitude"),
    ("climate.world_warmest_temperature", "the warmest season of the warmest band of latitude"),
    ("climate.world_mean_rain", "rain and snow over the whole world, as a depth of the world's own liquid in a given time"),
    ("climate.world_mean_cloud", "the share of the sky under cloud, over the year and the whole world, 0 to 1"),
    ("climate.world_wind_belts", "how many great wind belts each hemisphere has"),
    ("climate.latitude_mean_temperature", "the surface's mean temperature over the year at one latitude"),
    ("climate.latitude_coldest_temperature", "the surface's temperature in the coldest season at one latitude"),
    ("climate.latitude_warmest_temperature", "the surface's temperature in the warmest season at one latitude"),
    ("climate.latitude_rain", "rain and snow at one latitude, as a depth of the world's own liquid in a given time"),
    ("climate.latitude_evaporation", "what dries off at one latitude, as a depth of the world's own liquid in a given time"),
    ("climate.latitude_cloud", "the share of the sky under cloud at one latitude, 0 to 1"),
    ("climate.ground_day", "bare ground through one day, 48 entries from local midnight: its temperature (K) and the sunlight on it (W/m²)"),
    ("climate.ground_hottest_temperature", "the ground's temperature at the hottest hour of the day"),
    ("climate.ground_coldest_temperature", "the ground's temperature at the coldest hour of the day"),
    ("climate.ground_mean_temperature", "the ground's temperature averaged over the day and night"),
    ("climate.latitude_wind_speed", "the mean wind speed ten metres above the ground at one latitude"),
];

/// The kinds the stages' ports carry (records, and the climate's key), for
/// a context that compiles the flow.
pub fn kinds() -> std::collections::BTreeMap<String, sse_core::QuantityKind> {
    sse_flow::code::kinds(&stages(), PORT_SAYS)
}

/// Add the climate's code blocks to a registry (the kernel does, at start).
pub fn register(r: &mut AtomRegistry) {
    sse_flow::code::register(stages(), r);
}
