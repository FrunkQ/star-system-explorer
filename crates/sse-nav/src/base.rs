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
pub const GAS_DENSITY: &str = "sse.air.ideal_gas_density";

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
/// What digging a ware moves, and for how long it has been dug.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Dug {
    /// Rock one person's work moves in a day, kg.
    pub kg_day: f64,
    pub days: f64,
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
    let reactor_heat_w = reactor.map(|(_, r)| power_w / r.electric_share);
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

    let mut stores = rules
        .stores
        .as_ref()
        .and_then(|r| stored(r, a, population, volume, inside_pa, who.inside_k, r_gas))
        .unwrap_or_default();
    let mut holes = (0.0, 0.0);
    if let Some(r) = &rules.stores {
        stores.extend(won(r, a, population));
        let dug = r.wares.iter().filter(|w| a.wares.contains(&w.id));
        // One hole feeds everything won from it: the deepest dug is it.
        for d in dug.filter_map(|w| w.dug.as_ref()) {
            let day_s = sse_core::sheet::DAY;
            let moved = [0.0, population, d.kg_day / day_s, 0.0, d.days * day_s, 2.0];
            let [kg, _] = run(RESERVE, &moved);
            if kg / d.kg_m3 > holes.0 {
                holes = (kg / d.kg_m3, kg / d.kg_m3 * d.waste * d.swell);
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
        blocks: blocks(),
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

/// Each figure's block id.
pub fn blocks() -> BTreeMap<&'static str, &'static str> {
    BTreeMap::from([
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
    ])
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
