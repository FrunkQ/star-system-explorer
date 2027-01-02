//! What a base on the ground needs of its people and its world (BM1): the wall
//! that holds its air, the soil that stops radiation, heat through its walls,
//! sunlight, the night's store, the wind's push and how far off its reactor
//! stands. Each is an editable block (`formulas/base.json`; room, panels,
//! radiators and the density of air are the ship, station and air blocks), run
//! with the physics in force. The base maker (renderer base-maker.ts) arranges
//! rooms to these figures and works out none of them.
//!
//! The sums come in two asks, as a station's do: the first gives what the base
//! is laid out from, the second, given the walls the layout drew, adds the
//! heat they lose and the power, panels and radiators that follow.

use crate::sums::{self, run};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

pub const PRESSURE_WALL: &str = "sse.base.pressure_wall";
pub const COVER_DEPTH: &str = "sse.base.cover_depth";
pub const WALL_HEAT: &str = "sse.base.wall_heat";
pub const MEAN_SUNLIGHT: &str = "sse.base.day_mean_sunlight";
pub const NIGHT_STORE: &str = "sse.base.night_store";
pub const WIND_PUSH: &str = "sse.base.wind_push";
pub const REACTOR_STANDOFF: &str = "sse.base.reactor_standoff";
pub const RESERVE: &str = "sse.base.reserve";
pub const FLOAT: &str = "sse.base.float";
pub const GAS_DENSITY: &str = "sse.air.ideal_gas_density";
pub const DISH_GAIN: &str = "sse.ship.dish_gain";
pub const LINK_RATE: &str = "sse.ship.link_rate";

/// base-ships `base_design`: the numbers the sums read (rooms, purposes and
/// words stay in the pack, for the maker).
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct BaseRules {
    pub people: Vec<People>,
    pub wall: WallRule,
    pub cover: CoverRule,
    pub heat: HeatRule,
    pub power: BasePower,
    pub reactor: ReactorRule,
    /// A fusion plant's own figures, for a base asked to run on one.
    #[serde(default)]
    pub fusion: Option<ReactorRule>,
    pub wind: WindRule,
    /// What a room or a thing that stands by draws on top of its people.
    #[serde(default)]
    pub loads: Vec<Load>,
    /// What it keeps in store, and for how long.
    #[serde(default)]
    pub stores: Option<StoreRules>,
    /// What holds one up in a world's air (BM4).
    #[serde(default)]
    pub float: Option<FloatRule>,
    /// Who it talks to and what it listens for (BM7).
    #[serde(default)]
    pub radio: Option<RadioRule>,
}

/// A base's dishes (BM7; Alex, 27 Dec 2026: "antennas, dishes, comms panels.
/// We need them in most bases. Science sites more. Surveillance/spy sites
/// LOADS"): each link is a job, and the dish block says how wide a dish it
/// takes.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct RadioRule {
    /// Share of a dish that works.
    pub aperture_efficiency: f64,
    /// Energy per bit over the noise that can still be read.
    pub bit_energy_ratio: f64,
    pub links: Vec<LinkRule>,
}

#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct LinkRule {
    pub id: String,
    /// Who or what is at the other end, in words that end a sentence.
    pub says: String,
    /// It listens to what others send, and sends nothing itself.
    #[serde(default)]
    pub listens: bool,
    pub wavelength_m: f64,
    /// How far off the other end is: metres, or times the world's own
    /// distance from its star.
    #[serde(default)]
    pub distance_m: Option<f64>,
    #[serde(default)]
    pub star_distances: Option<f64>,
    /// Power sent, by it or (listening) by what it hears.
    pub send_w: f64,
    /// How much the other end's own antenna concentrates.
    pub far_gain: f64,
    pub noise_k: f64,
    /// What must get through, bits a second, and so much more a person.
    pub bits_s: f64,
    #[serde(default)]
    pub bits_s_person: f64,
    /// How many ways it looks at once, each with dishes of its own.
    pub at_once: u32,
    /// A dish is no narrower and no wider than this; a wider one is shared
    /// out between several that work as one, and no more than `most` in all.
    pub least_dish_m: f64,
    pub most_dish_m: f64,
    pub most: u32,
}

/// One job its dishes do.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Link {
    pub id: String,
    pub says: String,
    pub listens: bool,
    pub distance_m: f64,
    /// What it wants to get through, and what its dishes do carry over that
    /// distance: less where it would take more than anyone would build.
    pub bits_s: f64,
    pub carries_bits_s: f64,
    /// Dishes in all, how many ways they look at once, and how wide each is.
    pub count: u32,
    pub at_once: u32,
    pub dish_m: f64,
    /// How far off what it wants still gets through.
    pub reach_m: f64,
}

/// What holds a base up where there is no ground to stand on, or none worth
/// standing on (Alex, 26 Dec 2026: "same as orbit in many ways, just deeper",
/// "option for aerostat to hold higher in dense atmo"): one round envelope
/// with the rooms, the tanks and the plant hung under it.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct FloatRule {
    /// Mass of the rooms and all that is in them, for each cubic metre.
    pub kg_m3: f64,
    /// A tank's own mass, as a share of what it holds.
    pub tank_share: f64,
    /// The envelope's skin, and the heat it lets through.
    pub skin_kg_m2: f64,
    pub u_w_m2_k: f64,
    /// How much hotter than the air outside "hot" is held.
    pub hotter_k: f64,
    /// The least of the outside air's own weight a filling should lift, for
    /// it to be taken without being asked for.
    pub least_lift: f64,
    /// Where nobody says how deep: the level as warm as its people keep it
    /// inside, and no deeper than this.
    pub deepest_bar: f64,
    /// Wider than this is called implausible, and still built.
    pub most_radius_m: f64,
    /// What it may be filled with, the first that will do first.
    pub fills: Vec<Fill>,
}

/// Something an envelope can be filled with. "air" is what its people
/// breathe, kept as warm as they like it, so they can live in it; "hot" is
/// the world's own air, heated; any other id is a gas on the data sheet.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Fill {
    pub id: String,
    pub name: String,
    /// It burns in air with oxygen in it.
    #[serde(default)]
    pub burns: bool,
}

/// The air at the level it floats at, read by the kernel, and what it is
/// asked to be filled with.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Afloat {
    pub density_kg_m3: f64,
    /// Molar masses of the rules' gases, kg, by id.
    pub molar_kg: BTreeMap<String, f64>,
    #[serde(default)]
    pub fill: Option<String>,
    /// A thing already made that hangs under it in place of rooms, kg.
    #[serde(default)]
    pub hangs_kg: f64,
    /// What craft may weigh, docked to it at once, kg: its envelope is made
    /// big enough to hold them up too.
    #[serde(default)]
    pub docks_kg: f64,
}

/// What holds it up there.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Lift {
    /// The rules' fill, and whether it was asked for.
    pub fill: String,
    pub name: String,
    pub asked: bool,
    /// All that hangs under the envelope.
    pub hung_kg: f64,
    /// Of that, what craft docked to it may weigh.
    #[serde(default)]
    pub docks_kg: f64,
    /// Of the weight of the air it pushes aside, the share it lifts beyond
    /// its own filling (none or less: it cannot float so filled).
    pub lift_share: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub radius_m: Option<f64>,
    pub inside_k: f64,
    /// Heat that must go into it to keep it that warm.
    pub heat_w: f64,
    /// Why nobody would build it so, where nobody would.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub implausible: Option<String>,
}

/// What a base keeps in store (Alex, 26 Dec 2026): how long for, by where it
/// can be had, and in how many stores, so that one hit never takes it all.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct StoreRules {
    pub kinds: Vec<StoreKind>,
    pub days: StoreDays,
    /// Days kept over that with nothing won back, for when the recycling is
    /// what was hit.
    pub broken_days: f64,
    /// The air its people breathe, a mixture on the data sheet.
    pub air: String,
    pub split: StoreSplit,
    /// Air thinner than this stops no small stones.
    pub airless_pa: f64,
    /// Oxygen a person can breathe unaided, least and most, Pa.
    pub breathable_o2_pa: [f64; 2],
    /// Carbon dioxide thick enough to be split for its oxygen, Pa.
    pub made_co2_pa: f64,
    /// What a works wins and keeps till a ship takes it.
    #[serde(default)]
    pub wares: Vec<Ware>,
}
/// One thing a works wins from the ground, the sea or the air.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Ware {
    pub id: String,
    /// How it is kept: "pressure", "tall" or "silo".
    pub keep: String,
    /// What one person's work wins in a day, kg, and how many days of it wait.
    pub kg_day: f64,
    pub days: f64,
    pub kg_m3: f64,
    /// The size of one store, until there are this many of them.
    pub each_m3: f64,
    pub most: u32,
    /// The hole it comes out of, where it is dug.
    #[serde(default)]
    pub dug: Option<Dug>,
}
/// What digging a ware moves. A hole is as big as the base that dug it: so much
/// rock for each of its people, and no date in it.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Dug {
    /// Rock moved for each person there, kg.
    pub kg_each: f64,
    pub kg_m3: f64,
    /// Broken rock lies this much looser than it was in the ground, and this
    /// much of it is thrown away.
    pub swell: f64,
    pub waste: f64,
}
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct StoreKind {
    pub id: String,
    /// What one person uses in a day, kg, and the share of it won back.
    pub kg_day: f64,
    pub recycled: f64,
    pub kg_m3: f64,
    /// Fillings of every room kept besides.
    #[serde(default)]
    pub refills: f64,
    /// One ship's fill, kg.
    #[serde(default)]
    pub ship_kg: f64,
    /// Kept in its rooms, not in tanks.
    #[serde(default)]
    pub indoors: bool,
}
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct StoreDays {
    pub outside: f64,
    pub made: f64,
    pub kept: f64,
}
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct StoreSplit {
    pub airless: u32,
    pub sealed: u32,
    pub open: u32,
}

/// One kind of room or thing beside the base, and the power one of it draws.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Load {
    pub id: String,
    pub w: f64,
}

/// A kind of people and what they live in. Any species is a row.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct People {
    pub id: String,
    pub name: String,
    pub m3_per_person: f64,
    /// The air they keep inside: outside air pressing harder is matched, up to
    /// `inside_most_pa`, so the walls need not fight it. In standard
    /// atmospheres.
    pub inside_atm: f64,
    pub inside_most_pa: f64,
    pub inside_k: f64,
    /// Radiation they may take, Sv a year.
    pub yearly_dose_sv: f64,
    pub w_per_person: f64,
}
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct WallRule {
    /// A mixture on the data sheet with a yield strength.
    pub alloy: String,
    pub safety: f64,
    /// Half the width of the widest room, m.
    pub room_radius_m: f64,
    /// Thinner than this is a skin anyone would fit for knocks and weather.
    pub least_m: f64,
    /// Past this difference of pressure the walls want to be round.
    pub round_over_pa: f64,
}
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct CoverRule {
    pub attenuation_kg_m2: f64,
    pub soil_kg_m3: f64,
    /// Less than this is not worth heaping; more is dug in instead.
    pub least_m: f64,
    pub most_m: f64,
}
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct HeatRule {
    pub u_w_m2_k: f64,
}
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct BasePower {
    pub panel_efficiency: f64,
    pub store_efficiency: f64,
    /// Panels win while they take no more ground a head than this and the
    /// night is no longer than this.
    pub solar_most_m2_per_person: f64,
    pub solar_longest_night_h: f64,
    pub radiator_k: f64,
}
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct ReactorRule {
    pub electric_share: f64,
    pub gamma_share: f64,
    pub shield_share: f64,
    pub absorption_m2_kg: f64,
    /// Share of the people's allowed dose the reactor may give.
    pub dose_share: f64,
}
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct WindRule {
    pub drag: f64,
    /// Past this push a base keeps low and braced.
    pub strong_pa: f64,
}

/// The people and the spot. Anything left out is not known and not guessed:
/// the figures that need it are left out too.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct BaseAsk {
    pub population: f64,
    #[serde(default)]
    pub people: Option<String>,
    #[serde(default)]
    pub pressure_pa: Option<f64>,
    #[serde(default)]
    pub temperature_k: Option<f64>,
    #[serde(default)]
    pub dose_sv_s: Option<f64>,
    #[serde(default)]
    pub insolation_w_m2: Option<f64>,
    #[serde(default)]
    pub latitude_deg: Option<f64>,
    #[serde(default)]
    pub solar_day_s: Option<f64>,
    #[serde(default)]
    pub gust_m_s: Option<f64>,
    #[serde(default)]
    pub air_molar_mass_kg_mol: Option<f64>,
    /// The outer walls the layout drew, m2: the second ask.
    #[serde(default)]
    pub shell_m2: Option<f64>,
    /// How many of each of the rules' `loads` there are.
    #[serde(default)]
    pub loads: BTreeMap<String, f64>,
    /// What it is asked to run on: "solar", "fission", "fusion", or solar and
    /// one of the others. Empty takes what suits the spot.
    #[serde(default)]
    pub power: Vec<String>,
    /// Oxygen's and carbon dioxide's shares of the air outside, by number.
    #[serde(default)]
    pub o2_share: Option<f64>,
    #[serde(default)]
    pub co2_share: Option<f64>,
    /// Water lies open there, or lies frozen in the ground.
    #[serde(default)]
    pub open_water: Option<bool>,
    #[serde(default)]
    pub ground_ice: Option<bool>,
    /// How many ships it can fill before it must make or be brought more.
    #[serde(default)]
    pub ships_fuelled: Option<f64>,
    /// A mole of the rules' own air, kg, from the sheet in force.
    #[serde(default)]
    pub inside_molar_kg_mol: Option<f64>,
    /// Which of the rules' `wares` its people work at.
    #[serde(default)]
    pub wares: Vec<String>,
    /// It floats, in air like this.
    #[serde(default)]
    pub afloat: Option<Afloat>,
    /// What its dishes are for (the rules' `radio.links`).
    pub links: Vec<String>,
    /// How far its world is from its star.
    pub star_distance_m: Option<f64>,
}

/// One thing kept in store.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Stored {
    pub id: String,
    /// "outside" (there for the taking), "made" (from the world's own air,
    /// water or ice), "kept" (all of it brought, or not known to be had) or
    /// "won" (what a works is there for).
    pub from: &'static str,
    /// Absent for what is kept by the ship and not by the day.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub days: Option<f64>,
    /// What is left after any one store is lost, and what each store holds.
    pub mass_kg: f64,
    pub count: u32,
    pub each_kg: f64,
    pub each_m3: f64,
    pub indoors: bool,
    /// How a works' ware is kept (the rules' `keep`); absent for the base's
    /// own stores.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub keep: Option<String>,
}

#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct BaseSums {
    pub population: f64,
    pub people: String,
    pub volume_m3: f64,
    pub inside_pa: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub outside_pa: Option<f64>,
    /// "out" (its own air pushes the walls out), "in" (the world's air presses
    /// them in) or "even".
    #[serde(skip_serializing_if = "Option::is_none")]
    pub push: Option<&'static str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub wall_m: Option<f64>,
    /// The walls want to be round.
    pub round: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cover_m: Option<f64>,
    /// The soil wanted is deeper than a heap: the base is dug in.
    pub dug_in: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub open_dose_sv_s: Option<f64>,
    pub allowed_dose_sv_s: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub heat_w: Option<f64>,
    pub power_w: f64,
    /// What its rooms and what stands by it draw of that.
    pub loads_w: f64,
    /// Starlight above the air, as it was given or read, and its mean over a
    /// day at the spot.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub insolation_w_m2: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sunlight_w_m2: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub night_s: Option<f64>,
    /// "solar", "reactor" or "both", and what settled it: "sun", "dark",
    /// "faint", "long_night", "unknown" or "asked".
    pub source: &'static str,
    /// Which kind the reactor is, where there is one: "fission" or "fusion".
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reactor: Option<&'static str>,
    pub source_why: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub panels_m2: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub store_j: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reactor_heat_w: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub standoff_m: Option<f64>,
    pub radiator_m2: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub wind_pa: Option<f64>,
    pub braced: bool,
    /// What it keeps, and in how many places (nothing while the outside air
    /// is not known).
    pub stores: Vec<Stored>,
    /// Rock its mine has taken out, and the loose rock tipped beside it, m3.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pit_m3: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub spoil_m3: Option<f64>,
    /// What holds it up, where it floats.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lift: Option<Lift>,
    /// What its dishes do; a job whose distance is not known is left out.
    pub links: Vec<Link>,
    pub blocks: BTreeMap<&'static str, &'static str>,
}

/// The base sums. `yield_pa` is the wall alloy's strength on the sheet in
/// force, `r_gas` the gas constant, `atm_pa` a standard
/// atmosphere and `year_s` a year.
pub fn base_sums(
    rules: &BaseRules,
    radiator: &sums::RadiatorRule,
    a: &BaseAsk,
    yield_pa: f64,
    r_gas: f64,
    atm_pa: f64,
    year_s: f64,
) -> BaseSums {
    let population = a.population.max(1.0);
    let who = a
        .people
        .as_ref()
        .and_then(|id| rules.people.iter().find(|p| &p.id == id))
        .or(rules.people.first())
        .cloned()
        .unwrap_or_default();
    let volume = sums::crew_volume(population, who.m3_per_person, 1.0);
    // The air inside meets a heavier air outside halfway: as much pressure as
    // its people bear.
    let own = who.inside_atm * atm_pa;
    let inside_pa = a
        .pressure_pa
        .map_or(own, |p| p.max(own).min(who.inside_most_pa.max(own)));
    let apart = a.pressure_pa.map(|p| inside_pa - p);
    let round = apart.is_some_and(|d| d.abs() > rules.wall.round_over_pa);
    let wall_m = a.pressure_pa.map(|p| {
        let [t] = run(
            PRESSURE_WALL,
            &[
                inside_pa,
                p,
                rules.wall.room_radius_m,
                yield_pa,
                rules.wall.safety,
            ],
        );
        t.max(rules.wall.least_m)
    });

    let allowed = who.yearly_dose_sv / year_s;
    let cover = a.dose_sv_s.map(|d| {
        let [_, depth] = run(
            COVER_DEPTH,
            &[
                d,
                allowed,
                rules.cover.attenuation_kg_m2,
                rules.cover.soil_kg_m3,
            ],
        );
        if depth < rules.cover.least_m {
            0.0
        } else {
            depth
        }
    });

    let heat_w = match (a.shell_m2, a.temperature_k) {
        (Some(m2), Some(t)) => {
            let [q] = run(WALL_HEAT, &[rules.heat.u_w_m2_k, m2, who.inside_k, t]);
            Some(q)
        }
        _ => None,
    };
    // Warming and cooling both draw power.
    let loads_w: f64 = rules
        .loads
        .iter()
        .filter_map(|l| Some(l.w * a.loads.get(&l.id)?.max(0.0)))
        .sum();
    let power_w = population * who.w_per_person + loads_w + heat_w.map_or(0.0, f64::abs);

    let lat = a.latitude_deg.unwrap_or(0.0).to_radians();
    let sunlight = a.insolation_w_m2.map(|s| {
        let [f] = run(MEAN_SUNLIGHT, &[s, sse_core::math::cos(lat).max(0.0)]);
        f
    });
    let night_s = a.solar_day_s.map(|d| d / 2.0);
    let panels_for = |w: f64| {
        sunlight.filter(|f| *f > 0.0).map(|f| {
            let [m2] = run(
                crate::station::SOLAR_AREA,
                &[w, rules.power.panel_efficiency, f],
            );
            m2
        })
    };
    let panels = panels_for(power_w);
    let asked = |id: &str| a.power.iter().any(|p| p == id);
    let burns = asked("fission") || asked("fusion");
    let (source, source_why) = match (panels, night_s) {
        // Asked for, and there is a sun to do it by.
        (Some(_), _) if asked("solar") => (if burns { "both" } else { "solar" }, "asked"),
        (_, _) if burns => ("reactor", "asked"),
        (None, _) if sunlight.is_some() => ("reactor", "dark"),
        (None, _) => ("reactor", "unknown"),
        (Some(m2), _) if m2 / population > rules.power.solar_most_m2_per_person => {
            ("reactor", "faint")
        }
        (Some(_), Some(n)) if n <= rules.power.solar_longest_night_h * 3600.0 => ("solar", "sun"),
        (Some(_), Some(_)) => ("reactor", "long_night"),
        (Some(_), None) => ("reactor", "unknown"),
    };
    let solar = source == "solar";
    // Beside a reactor the panels carry the day and the reactor the night, so
    // they are sized for the half of the work done in the light.
    let panels = match source {
        "both" => panels_for(power_w / 2.0),
        "solar" => panels,
        _ => None,
    };
    let store_j = night_s.filter(|_| solar).map(|n| {
        let [e] = run(NIGHT_STORE, &[power_w, n, rules.power.store_efficiency]);
        e
    });
    let reactor = (!solar).then(|| match &rules.fusion {
        Some(r) if asked("fusion") => ("fusion", r),
        _ => ("fission", &rules.reactor),
    });
    let mut stores = rules
        .stores
        .as_ref()
        .and_then(|r| stored(r, a, population, volume, inside_pa, who.inside_k, r_gas))
        .unwrap_or_default();
    if let Some(r) = &rules.stores {
        stores.extend(won(r, a, population));
    }
    let lift = rules
        .float
        .as_ref()
        .zip(a.afloat.as_ref())
        .and_then(|(r, at)| held_up(r, at, a, &stores, volume, who.inside_k, r_gas));
    // An envelope kept hot takes what the reactor has over, and more of it
    // where that is not enough.
    let warm_w = lift.as_ref().map_or(0.0, |l| l.heat_w);
    let reactor_heat_w = reactor.map(|(_, r)| (power_w / r.electric_share).max(power_w + warm_w));
    let standoff_m = reactor.zip(reactor_heat_w).map(|((_, r), p)| {
        let [m] = run(
            REACTOR_STANDOFF,
            &[
                r.gamma_share,
                p,
                r.shield_share,
                r.absorption_m2_kg,
                allowed * r.dose_share,
            ],
        );
        m
    });
    // Every watt used ends as heat, a reactor's waste with it.
    let shed_w = reactor_heat_w.unwrap_or(power_w);
    let faces = if radiator.two_sided { 2.0 } else { 1.0 };
    let radiator_m2 =
        sums::radiator_area(shed_w, rules.power.radiator_k, radiator.emissivity, faces);

    let wind_pa = match (
        a.gust_m_s,
        a.pressure_pa,
        a.temperature_k,
        a.air_molar_mass_kg_mol,
    ) {
        (Some(v), Some(p), Some(t), Some(m)) if t > 0.0 => {
            let [rho] = run(GAS_DENSITY, &[p, m, t, r_gas]);
            let [w] = run(WIND_PUSH, &[rules.wind.drag, rho, v]);
            Some(w)
        }
        _ => None,
    };

    let mut holes = (0.0, 0.0);
    if let Some(r) = &rules.stores {
        let dug = r.wares.iter().filter(|w| a.wares.contains(&w.id));
        // One hole feeds everything won from it: the deepest dug is it.
        for d in dug.filter_map(|w| w.dug.as_ref()) {
            let m3 = population * d.kg_each / d.kg_m3;
            if m3 > holes.0 {
                holes = (m3, m3 * d.waste * d.swell);
            }
        }
    }

    BaseSums {
        population,
        people: who.id.clone(),
        volume_m3: volume,
        inside_pa,
        outside_pa: a.pressure_pa,
        push: apart.map(|d| {
            if d > 0.01 * inside_pa {
                "out"
            } else if d < -0.01 * inside_pa {
                "in"
            } else {
                "even"
            }
        }),
        wall_m,
        round,
        cover_m: cover.map(|c| c.min(rules.cover.most_m)),
        dug_in: cover.is_some_and(|c| c > rules.cover.most_m),
        open_dose_sv_s: a.dose_sv_s,
        allowed_dose_sv_s: allowed,
        heat_w,
        power_w,
        loads_w,
        insolation_w_m2: a.insolation_w_m2,
        sunlight_w_m2: sunlight,
        night_s,
        source,
        reactor: reactor.map(|(id, _)| id),
        source_why,
        panels_m2: panels,
        store_j,
        reactor_heat_w,
        standoff_m,
        radiator_m2,
        wind_pa,
        braced: wind_pa.is_some_and(|w| w > rules.wind.strong_pa),
        stores,
        pit_m3: (holes.0 > 0.0).then_some(holes.0),
        spoil_m3: (holes.1 > 0.0).then_some(holes.1),
        links: rules
            .radio
            .as_ref()
            .map_or(vec![], |r| links(r, a, population)),
        blocks: blocks(lift.is_some()),
        lift,
    }
}

/// What it keeps in store; None while the outside air is not known.
fn stored(
    r: &StoreRules,
    a: &BaseAsk,
    population: f64,
    volume_m3: f64,
    inside_pa: f64,
    inside_k: f64,
    r_gas: f64,
) -> Option<Vec<Stored>> {
    let p = a.pressure_pa?;
    let part = |x: Option<f64>| x.map_or(0.0, |x| x * p);
    let [o2_least, o2_most] = r.breathable_o2_pa;
    let breathable = (o2_least..=o2_most).contains(&part(a.o2_share));
    let water = match (a.open_water, a.ground_ice) {
        (Some(true), _) => "outside",
        (_, Some(true)) => "made",
        _ => "kept",
    };
    let count = if p < r.airless_pa {
        r.split.airless
    } else if breathable {
        r.split.open
    } else {
        r.split.sealed
    }
    .max(2);
    let out = r
        .kinds
        .iter()
        .filter_map(|k| {
            let by_ship = k.ship_kg > 0.0;
            let from = match k.id.as_str() {
                "air" if breathable => "outside",
                // Split from carbon dioxide, or from water.
                "air" if part(a.co2_share) > r.made_co2_pa || water != "kept" => "made",
                "water" => water,
                // Hydrogen from water, wherever the water lies.
                "fuel" if water != "kept" => "made",
                _ => "kept",
            };
            let days = match from {
                "outside" => r.days.outside,
                "made" => r.days.made,
                _ => r.days.kept,
            };
            let day_s = sse_core::sheet::DAY;
            let fixed = if by_ship {
                a.ships_fuelled.unwrap_or(0.0).max(0.0) * k.ship_kg
            } else if k.refills > 0.0 {
                let mole = a.inside_molar_kg_mol?;
                let [rho] = run(GAS_DENSITY, &[inside_pa, mole, inside_k, r_gas]);
                k.refills * volume_m3 * rho
            } else {
                0.0
            };
            let reserve = |fixed: f64, won_back: f64, days: f64| {
                let use_kg_s = k.kg_day / day_s;
                let t = days * day_s;
                let [m, each] = run(
                    RESERVE,
                    &[fixed, population, use_kg_s, won_back, t, f64::from(count)],
                );
                (m, each)
            };
            // First with nothing won back, then the days it all works.
            let broken = if k.recycled > 0.0 { r.broken_days } else { 0.0 };
            let (fixed, _) = reserve(fixed, 0.0, broken);
            let (mass_kg, each_kg) = reserve(fixed, k.recycled, days);
            (mass_kg > 0.0).then(|| Stored {
                id: k.id.clone(),
                from,
                days: (!by_ship).then_some(days),
                mass_kg,
                count,
                each_kg,
                each_m3: each_kg / k.kg_m3,
                indoors: k.indoors,
                keep: None,
            })
        })
        .collect();
    Some(out)
}

/// What it is filled with and how big that makes its envelope: what was asked
/// for, else the first of the rules' fills that lifts enough, else whatever
/// lifts most. None where the air outside is not known.
fn held_up(
    r: &FloatRule,
    at: &Afloat,
    a: &BaseAsk,
    stores: &[Stored],
    volume_m3: f64,
    inside_k: f64,
    r_gas: f64,
) -> Option<Lift> {
    let (p, t, own) = (a.pressure_pa?, a.temperature_k?, a.air_molar_mass_kg_mol?);
    let rho = at.density_kg_m3;
    let filled = |f: &Fill| -> Option<(f64, f64)> {
        let (mole, k) = match f.id.as_str() {
            "air" => (a.inside_molar_kg_mol?, inside_k),
            "hot" => (own, t + r.hotter_k),
            id => (*at.molar_kg.get(id)?, t),
        };
        let [d] = run(GAS_DENSITY, &[p, mole, k, r_gas]);
        Some((d, k))
    };
    let fills: Vec<(&Fill, f64, f64)> = r
        .fills
        .iter()
        .filter_map(|f| filled(f).map(|(d, k)| (f, d, k)))
        .collect();
    let share = |d: f64| (rho - d) / rho;
    let oxygen = a.o2_share.is_some_and(|x| x > 0.0);
    let asked = at
        .fill
        .as_ref()
        .and_then(|id| fills.iter().find(|f| &f.0.id == id));
    let (fill, d, k) = asked
        .or_else(|| {
            fills
                .iter()
                .find(|(f, d, _)| share(*d) >= r.least_lift && !(f.burns && oxygen))
        })
        .or_else(|| fills.iter().min_by(|x, y| x.1.total_cmp(&y.1)))?;
    let held: f64 = stores
        .iter()
        .map(|s| s.each_kg * f64::from(s.count) * (1.0 + r.tank_share))
        .sum();
    let hung_kg = volume_m3 * r.kg_m3 + held + at.hangs_kg + at.docks_kg;
    let floats = share(*d) > 0.0;
    let size: Option<[f64; 2]> = floats.then(|| run(FLOAT, &[hung_kg, rho, *d, r.skin_kg_m2]));
    let heat_w = size.map_or(0.0, |[_, m2]| {
        let [q] = run(WALL_HEAT, &[r.u_w_m2_k, m2, *k, t]);
        q.max(0.0)
    });
    let implausible = match size {
        None => Some(format!(
            "{} is no lighter than the air there, so it would sink",
            fill.name
        )),
        Some([m, _]) if m > r.most_radius_m => Some(format!(
            "it would take an envelope {:.0} m across to hold it up there",
            2.0 * m
        )),
        _ => None,
    };
    Some(Lift {
        fill: fill.id.clone(),
        name: fill.name.clone(),
        asked: asked.is_some(),
        hung_kg,
        docks_kg: at.docks_kg,
        lift_share: share(*d),
        radius_m: size.map(|[m, _]| m),
        inside_k: *k,
        heat_w,
        implausible,
    })
}

/// What its works has won and not yet sent off, in as many stores as it fills.
fn won(r: &StoreRules, a: &BaseAsk, population: f64) -> Vec<Stored> {
    let day_s = sse_core::sheet::DAY;
    r.wares
        .iter()
        .filter(|w| a.wares.contains(&w.id))
        .filter_map(|w| {
            let kept = |stores: f64| -> [f64; 2] {
                run(
                    RESERVE,
                    &[
                        0.0,
                        population,
                        w.kg_day / day_s,
                        0.0,
                        w.days * day_s,
                        stores,
                    ],
                )
            };
            let [mass_kg, _] = kept(2.0);
            if mass_kg <= 0.0 {
                return None;
            }
            let count = (mass_kg / w.kg_m3 / w.each_m3)
                .ceil()
                .clamp(1.0, f64::from(w.most.max(1)));
            // Every one is filled: none is spare, so the block's one over.
            let [_, each_kg] = kept(count + 1.0);
            Some(Stored {
                id: w.id.clone(),
                from: "won",
                days: Some(w.days),
                mass_kg,
                count: count as u32,
                each_kg,
                each_m3: each_kg / w.kg_m3,
                indoors: false,
                keep: Some(w.keep.clone()),
            })
        })
        .collect()
}

/// The dishes each of its jobs takes.
fn links(r: &RadioRule, a: &BaseAsk, population: f64) -> Vec<Link> {
    let gain = |d: f64, wave: f64| -> f64 {
        let [g] = run(DISH_GAIN, &[d, wave, r.aperture_efficiency]);
        g
    };
    r.links
        .iter()
        .filter(|l| a.links.contains(&l.id))
        .filter_map(|l| {
            let far = match (l.distance_m, l.star_distances, a.star_distance_m) {
                (Some(d), _, _) => d,
                (None, Some(n), Some(d)) => n * d,
                _ => return None,
            };
            let rate = |g: f64, d: f64| -> f64 {
                let [bits] = run(
                    LINK_RATE,
                    &[
                        l.send_w,
                        g,
                        l.far_gain,
                        l.wavelength_m,
                        d,
                        l.noise_k,
                        r.bit_energy_ratio,
                    ],
                );
                bits
            };
            let bits_s = l.bits_s + l.bits_s_person * population;
            let at_once = l.at_once.max(1);
            let most_each = (l.most / at_once).max(1);
            // The widest dish, as many as it takes: signals from several
            // pointed the same way add as if they were one wide dish.
            let widest = gain(l.most_dish_m, l.wavelength_m);
            let each = (bits_s / rate(widest, far)).ceil();
            if !each.is_finite() {
                return None;
            }
            let each = each.clamp(1.0, f64::from(most_each));
            // The narrowest that will do, by halving, so that whatever the
            // blocks in force say is what is built.
            let does = |d: f64| rate(each * gain(d, l.wavelength_m), far) >= bits_s;
            let (mut lo, mut hi) = (l.least_dish_m, l.most_dish_m);
            if does(lo) {
                hi = lo;
            } else if does(hi) {
                for _ in 0..40 {
                    let mid = 0.5 * (lo + hi);
                    if does(mid) {
                        hi = mid;
                    } else {
                        lo = mid;
                    }
                }
            }
            let whole = each * gain(hi, l.wavelength_m);
            let carries_bits_s = rate(whole, far);
            // A signal thins as the square of the way it has come.
            let reach_m = far * sse_core::math::sqrt(carries_bits_s / bits_s);
            Some(Link {
                id: l.id.clone(),
                says: l.says.clone(),
                listens: l.listens,
                distance_m: far,
                bits_s,
                carries_bits_s,
                count: each as u32 * at_once,
                at_once,
                dish_m: hi,
                reach_m,
            })
        })
        .collect()
}

/// Each figure's block id; the lift's only where the base is held up by it.
pub fn blocks(aloft: bool) -> BTreeMap<&'static str, &'static str> {
    let mut all = BTreeMap::from([
        ("volume_m3", sums::CREW_VOLUME),
        ("wall_m", PRESSURE_WALL),
        ("cover_m", COVER_DEPTH),
        ("heat_w", WALL_HEAT),
        ("sunlight_w_m2", MEAN_SUNLIGHT),
        ("panels_m2", crate::station::SOLAR_AREA),
        ("store_j", NIGHT_STORE),
        ("standoff_m", REACTOR_STANDOFF),
        ("radiator_m2", sums::RADIATOR_AREA),
        ("wind_pa", WIND_PUSH),
        ("stores", RESERVE),
        ("links", LINK_RATE),
        ("dish_m", DISH_GAIN),
    ]);
    if aloft {
        all.insert("lift", FLOAT);
    }
    all
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_built_in_rules_read() {
        let pack: serde_json::Value =
            serde_json::from_str(sse_builtin::text("packs/base-ships/pack.json")).unwrap();
        let r: BaseRules =
            serde_json::from_value(pack["provides"]["other"]["base_design"].clone()).unwrap();
        assert_eq!(r.people[0].id, "human");
        assert!(r.cover.attenuation_kg_m2 > 0.0);
    }
}
