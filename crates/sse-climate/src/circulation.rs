//! The circulation every reader shares: how far the Hadley cell reaches, how
//! many cells a hemisphere holds, where air rises and sinks, where the storm
//! tracks run and which way the wind blows near the ground. Weather draws
//! its belts and storms from this; cover reads its prevailing winds from it.
//! No other crate computes any of it.
//!
//! - Hadley cell edge from Held and Hou (1980): the cell reaches
//!   φ_H = sqrt(5/3 · g H Δh / (Ω² a²)) radians, so it shrinks as spin rises.
//! - Cells per hemisphere from the Rhines scale (Rhines 1975): the arrest
//!   wavenumber is k_β = (β / 2U)^½, β = 2Ω / a, jets sit π / k_β apart, so a
//!   hemisphere holds ½ sqrt(a Ω / U).
//! - The wind scale U is the thermal wind (W7b, [`crate::strengths`]), so the
//!   cell count follows each world's own forcing, not one tuned speed.
//! - The layout reads only these numbers; the regime is a label read off the
//!   strengths and facts afterwards, the first pack rule whose conditions hold.
//!
//! Lengths and rates read the spin's magnitude; its sign turns the winds.

use crate::conditions::Conditions;
use crate::settings::ClimateSettings;
use crate::strengths::{strengths, Strengths};
use serde::{Deserialize, Serialize};
use sse_core::math as m;

/// Where the cells, rising and sinking air and storm tracks sit.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Circulation {
    pub regime: String,
    pub regime_label: String,
    pub because: String,
    /// Overturning cells per hemisphere, as laid out.
    pub cells: u32,
    /// Cells per hemisphere from the Rhines scale, before layout.
    pub cells_raw: f64,
    /// Hadley edge before layout, degrees (at most 90).
    pub hadley_raw_deg: f64,
    /// Hadley edge as laid out.
    pub hadley_edge_deg: f64,
    /// Cell boundaries, equator to pole (first 0, last 90).
    pub edges_deg: Vec<f64>,
    /// Latitudes of air sinking (dry) and rising (wet) at the cell edges.
    pub sinking_deg: Vec<f64>,
    pub rising_deg: Vec<f64>,
    /// Centres of the storm tracks (one per eddy-driven cell).
    pub storm_tracks_deg: Vec<f64>,
    pub solar_day_hours: f64,
    /// +1 for a forward spin, −1 for a backward one: the sense of every wind.
    pub spin_sign: f64,
    /// Wind scale used, m/s.
    pub wind_m_s: f64,
    /// The share of the circulation's own wind its heat engine keeps up
    /// near the ground against the drag there, 0 to 1 (`wind::surface_scale`):
    /// the prevailing wind's strength.
    #[serde(default = "one")]
    pub surface_k: f64,
    /// EV2: the share of its pattern wind each cell keeps near the ground,
    /// equator to pole (`sea_air::held_by_ground`); all of it where empty.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub ground_hold: Vec<f64>,
    /// Tropopause height used, m.
    pub tropopause_m: f64,
    /// The process strengths (W7b) the layout and winds read.
    pub strengths: Strengths,
    /// Every step, in words, for "Why?".
    pub why: Vec<String>,
}

fn one() -> f64 {
    1.0
}

fn deg(x: f64) -> f64 {
    x * 180.0 / m::PI
}

/// The regime and cell layout.
// code block: sse.climate.circulation
pub fn circulation(cs: &ClimateSettings, c: &Conditions) -> Circulation {
    let cc = &cs.circulation;
    let omega = c.spin_rate();
    let a = c.radius_m;
    let h = cc.tropopause_scale_heights * c.scale_height_m();
    let phi_h = m::sqrt(5.0 / 3.0 * c.gravity_m_s2 * h * cc.delta_h / (omega * omega * a * a));
    let hadley_raw = deg(phi_h).min(90.0);
    // Rhines: k_β = (β / 2U)^½ with β = 2Ω/a; one jet, or one cell, is
    // π / k_β wide (eastward jets sit 2π / k_β apart), so a quarter
    // circumference (π a / 2) holds ½ sqrt(a Ω / U) cells. U is the eddy
    // speed, not the jet's.
    let st = strengths(cs, c);
    let wind = st.eddy_wind_m_s.max(1e-6);
    let n_raw = 0.5 * m::sqrt(a * omega / wind);
    let cells = (m::round(n_raw) as u32).clamp(1, 20);
    let day = c.solar_day_hours();
    let q = |k: &str| -> f64 {
        match k {
            "pressure_bar" => c.pressure_bar,
            "solid" => c.solid_surface as u8 as f64,
            "star_locked" => c.star_locked as u8 as f64,
            "hadley_edge_deg" => hadley_raw,
            "cells" => cells as f64,
            "solar_day_hours" => day,
            "radiative_days" => st.radiative_s / sse_core::sheet::DAY,
            "super_rotation" => st.super_rotation,
            "baroclinic" => st.baroclinic,
            "day_night" => st.day_night,
            "collapse" => st.collapse,
            "collisional" => st.collisional,
            "thermal_rossby" => st.thermal_rossby,
            _ => f64::NAN,
        }
    };
    let rule = cc
        .rules
        .iter()
        .find(|r| r.when.iter().all(|(k, rg)| rg.holds(q(k))))
        .expect("fallback rule");
    let mut why = vec![
        format!(
            "Hadley cell edge {hadley_raw:.0}° (Held and Hou 1980: g {:.2} m/s², tropopause {:.0} km, spin {:.1} h{}, radius {:.0} km).",
            c.gravity_m_s2,
            h / 1000.0,
            c.rotation_hours.abs(),
            if c.retrograde() { " backwards" } else { "" },
            a / 1000.0
        ),
        format!(
            "{n_raw:.1} cells per hemisphere from the Rhines scale with eddy winds of {wind:.1} m/s from the thermal wind (Rhines 1975).",
        ),
        rule.because.clone(),
    ];
    // Lay out the cells from the numbers alone: a cell that reaches the pole,
    // or a single Rhines cell, is one cell; otherwise the Hadley cell keeps at
    // least 8° and leaves 8° for each cell poleward (a registered layout rule).
    let (cells_n, hadley) = if hadley_raw >= 90.0 || cells <= 1 {
        (1, 90.0)
    } else {
        let room = 90.0 - 8.0 * (cells - 1) as f64;
        (cells, hadley_raw.min(room).max(8.0))
    };
    let mut edges = vec![0.0, hadley];
    for i in 1..cells_n {
        edges.push(hadley + (90.0 - hadley) * i as f64 / (cells_n - 1) as f64);
    }
    edges.dedup();
    // Edges alternate sinking (at the Hadley edge) and rising, poleward.
    let (mut sinking, mut rising, mut storms) = (vec![], vec![0.0], vec![]);
    for (i, e) in edges.iter().enumerate().skip(1) {
        if i % 2 == 1 {
            sinking.push(*e);
        } else {
            rising.push(*e);
        }
        // Eddy-driven (Ferrel-type) cells: between a sinking and a rising edge.
        if i % 2 == 1 && i + 1 < edges.len() {
            storms.push(0.5 * (e + edges[i + 1]));
        }
    }
    if !storms.is_empty() {
        why.push(format!(
            "Storm tracks near {} from the eddy-driven cells.",
            storms
                .iter()
                .map(|x| format!("{x:.0}°"))
                .collect::<Vec<_>>()
                .join(", ")
        ));
    }
    let spin_sign = if c.retrograde() { -1.0 } else { 1.0 };
    if c.retrograde() {
        why.push("The spin runs backwards, so trade winds blow from the west and storms turn the other way.".into());
    }
    let mut out = Circulation {
        regime: rule.regime.clone(),
        regime_label: cc.regimes[&rule.regime].clone(),
        because: rule.because.clone(),
        cells: cells_n,
        cells_raw: n_raw,
        hadley_raw_deg: hadley_raw,
        hadley_edge_deg: hadley,
        edges_deg: edges,
        sinking_deg: sinking,
        rising_deg: rising,
        storm_tracks_deg: storms,
        solar_day_hours: day,
        spin_sign,
        wind_m_s: wind,
        surface_k: 1.0,
        ground_hold: vec![],
        tropopause_m: h,
        why: why.into_iter().chain(st.why.iter().cloned()).collect(),
        strengths: st,
    };
    out.ground_hold = crate::sea_air::held_by_ground(cs, c, &out);
    out.surface_k = crate::wind::surface_scale(cs, c, &out);
    out
}

impl Circulation {
    /// Near-surface eastward wind at a latitude (degrees): easterly trades in
    /// the rising cells, westerlies in the eddy-driven ones (sign alternates
    /// cell by cell), all reversed on a backward-spinning world.
    pub fn prevailing_wind(&self, lat_deg: f64) -> f64 {
        self.surface_k * self.ground_pattern(lat_deg)
    }

    /// The pattern wind as the ground lets it blow (EV2): what blows aloft
    /// is the pattern wind itself, and that is what carries air from place
    /// to place.
    pub fn ground_pattern(&self, lat_deg: f64) -> f64 {
        let a = lat_deg.abs().min(90.0);
        let cell = self.edges_deg.iter().skip(1).position(|e| a <= *e);
        let hold = cell.and_then(|i| self.ground_hold.get(i)).copied();
        hold.unwrap_or(1.0) * self.pattern_wind(lat_deg)
    }

    /// Where in the year's belts a latitude stands in a season whose air rises at `rises` (degrees): the trade winds'
    /// belts stretch and shrink to meet at the rising air.
    // plumbing: moves a latitude along its circulation cell.
    pub fn under(&self, rises: f64, lat_deg: f64) -> f64 {
        let edge = self.hadley_edge_deg;
        if rises.abs() >= edge || lat_deg.abs() >= edge {
            lat_deg
        } else if lat_deg > rises {
            (lat_deg - rises) / (edge - rises) * edge
        } else {
            (lat_deg - rises) / (edge + rises) * edge
        }
    }

    /// The circulation's own wind pattern at a latitude, before the ground's
    /// drag holds it down: the eddy wind across each cell, peaking at its
    /// middle (the storm track, where the eddies' momentum lands, in an
    /// eddy-driven cell).
    // code block: sse.climate.circulation
    pub fn pattern_wind(&self, lat_deg: f64) -> f64 {
        let a = lat_deg.abs();
        let e = &self.edges_deg;
        for i in 0..e.len().saturating_sub(1) {
            if a >= e[i] && a <= e[i + 1] {
                let f = (a - e[i]) / (e[i + 1] - e[i]).max(1e-9);
                let shape = m::sin(f * m::PI);
                let easterly = i % 2 == 0;
                let sign = if easterly { -1.0 } else { 1.0 };
                let amp = if easterly { self.easterly_share() } else { 1.0 };
                // Air that is not a fluid moves no wind (collisional strength).
                return self.spin_sign
                    * sign
                    * amp
                    * self.wind_m_s
                    * shape
                    * self.strengths.collisional;
            }
        }
        0.0
    }

    /// EW0: the easterly cells' strength against the westerlies'. The ground
    /// can give the air no net spin over a year, so the torque the easterlies
    /// put in, the stress (as u|u|) times the arm cos φ over the area cos φ,
    /// balances what the westerlies take out (Peixoto and Oort 1992, ch. 11):
    /// the eddy-driven westerlies carry the eddy wind, and the easterlies
    /// whatever squares the account. 1 with no westerly cell.
    ///
    /// The laws are blocks (RB2): `sse.climate.surface_torque_weight`, summed
    /// over each cell here by the midpoint rule, and
    /// `sse.climate.easterly_share`. It rests on the cells' edges alone, and
    /// every place under the trade winds asks for it, so it is worked out
    /// once for each set of edges (SR3).
    pub fn easterly_share(&self) -> f64 {
        let e = &self.edges_deg;
        *sse_physics::memo_for("sse.climate.easterly_share", e, || {
            let Ok(weight) = sse_physics::law("sse.climate.surface_torque_weight") else {
                return 1.0;
            };
            let (mut east, mut west) = (0.0, 0.0);
            for i in 0..e.len().saturating_sub(1) {
                let steps = 24;
                let mut s = 0.0;
                for k in 0..steps {
                    let f = (k as f64 + 0.5) / steps as f64;
                    let lat = (e[i] + f * (e[i + 1] - e[i])) * m::PI / 180.0;
                    let w = weight.run1(&[f, lat]).unwrap_or(0.0);
                    s += w * (e[i + 1] - e[i]) / steps as f64;
                }
                if i % 2 == 0 {
                    east += s;
                } else {
                    west += s;
                }
            }
            sse_physics::run("sse.climate.easterly_share", &[west, east])
                .map(|v| v[0])
                .unwrap_or(1.0)
        })
    }

    /// Whether the prevailing surface wind at a latitude blows from the east.
    pub fn easterly(&self, lat_deg: f64) -> bool {
        let a = lat_deg.abs().min(90.0);
        let e = &self.edges_deg;
        let mut i = 0;
        while i + 2 < e.len() && a > e[i + 1] {
            i += 1;
        }
        (i % 2 == 0) == (self.spin_sign > 0.0)
    }
}

/// A giant's prograde jets pole to pole from the Rhines scale, 1 to 60 (the
/// S6 cloud deck and the giant weather read this one count). One jet is
/// π sqrt(2U/β) wide and eastward jets sit twice that apart. With β = 2Ω cos φ / a
/// and the eddy speed U falling poleward with the band winds' own cos φ
/// envelope (the jets' local speed sets their spacing: Rhines 1975 with the
/// local speed, as Jupiter's jets sit near u_yy ≈ β, Ingersoll et al. 1981),
/// the width is the same at every latitude, so the half circumference π a
/// holds round(½ sqrt(a |Ω| / U)) of them, U the equator's eddy speed (10 to
/// 40 m/s on Jupiter), not the jet speed (Rhines 1975). Gastine et al. 2014 find
/// the same form in simulations, but with U from the whole flow, which on the
/// giants is mostly the jets' own speed.
/// The count is block `sse.climate.giant_jet_count` (RB2b), rounded and held
/// to 1 to 60 here; 1 where the block refuses.
pub fn giant_jets(radius_m: f64, spin_rate: f64, eddy_m_s: f64) -> u32 {
    sse_physics::run(
        "sse.climate.giant_jet_count",
        &[radius_m, spin_rate, eddy_m_s],
    )
    .map(|v| m::round(v[0]).clamp(1.0, 60.0) as u32)
    .unwrap_or(1)
}

/// The Rhines width of one jet at a latitude, m: π sqrt(2U/β) with
/// β = 2Ω cos φ / a and U the equator's eddy speed (the width with the eddy
/// speed held; [`giant_jets`] lets it fall with the winds' cos φ envelope).
/// The width is block `sse.climate.rhines_jet_width` (RB2b); 0 where it refuses.
pub fn rhines_width_m(radius_m: f64, spin_rate: f64, eddy_m_s: f64, lat_deg: f64) -> f64 {
    sse_physics::run(
        "sse.climate.rhines_jet_width",
        &[radius_m, spin_rate, eddy_m_s, lat_deg * m::PI / 180.0],
    )
    .map(|v| v[0])
    .unwrap_or(0.0)
}

/// How a giant's bands lie over latitude, each hemisphere holding `jets` of them from the equator. The one mapping
/// every band reader uses (zones, winds, storms, eddies, stirring, the renderer's carry).
#[derive(Clone, Copy, Debug, PartialEq, serde::Serialize, serde::Deserialize)]
pub struct GiantBands {
    pub jets: u32,
    /// Where the equator's own stream ends ([`equatorial_edge_deg`]): how many of the bands lie inside it, and its
    /// latitude, degrees. None: the bands are even from equator to pole.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub edge: Option<(u32, f64)>,
}

/// The latitude where a hydrogen giant's equatorial stream ends, degrees: the cylinder that touches the depth its
/// winds reach (`sse.climate.equatorial_jet_edge`).
pub fn equatorial_edge_deg(radius_m: f64, gravity_m_s2: f64) -> Option<f64> {
    sse_physics::run("sse.climate.equatorial_jet_edge", &[radius_m, gravity_m_s2])
        .ok()
        .map(|v| v[0] * 180.0 / m::PI)
}

impl GiantBands {
    // plumbing: whole bands shared out on either side of one latitude.
    /// The bands of a giant whose Rhines count is `jets` ([`giant_jets`]). Inside the equatorial stream an eastward
    /// peak and then a westward one; poleward of it, bands of one Rhines width as before. The winds of a giant too
    /// shallow or too slow for the stream to hold two bands are even throughout, as `edge_deg` None gives.
    pub fn new(jets: u32, edge_deg: Option<f64>) -> Self {
        let jets = jets.max(1);
        let wide = 90.0 / jets as f64;
        match edge_deg {
            Some(e) if e > wide && e < 90.0 - wide => {
                let inside = 2 * m::round(e / (2.0 * wide)).max(1.0) as u32;
                let outside = m::round((90.0 - e) / wide).max(1.0) as u32;
                GiantBands {
                    jets: inside + outside,
                    edge: Some((inside, e)),
                }
            }
            _ => GiantBands { jets, edge: None },
        }
    }

    // plumbing: a latitude put on a line of two straight pieces.
    /// The band coordinate at a latitude: whole numbers at the bands' edges, 0 at the equator.
    pub fn x(&self, lat_deg: f64) -> f64 {
        let n = self.jets.max(1) as f64;
        let a = lat_deg.abs();
        match self.edge {
            Some((k, e)) if a < e => k as f64 * a / e,
            Some((k, e)) => k as f64 + (n - k as f64) * ((a - e) / (90.0 - e)).min(1.0),
            None => (a / 90.0).min(1.0) * n,
        }
    }

    // plumbing: the inverse of `x`.
    /// The latitude, degrees north, of a band coordinate.
    pub fn lat(&self, x: f64) -> f64 {
        let n = self.jets.max(1) as f64;
        match self.edge {
            Some((k, e)) if x < k as f64 => e * x / k as f64,
            Some((k, e)) => e + (90.0 - e) * ((x - k as f64) / (n - k as f64)).min(1.0),
            None => 90.0 * (x / n).min(1.0),
        }
    }

    /// The bands' edges pole to pole, degrees.
    pub fn edges(&self) -> Vec<f64> {
        let n = self.jets as i64;
        if self.edge.is_none() {
            let nb = 2 * self.jets;
            return (0..=nb)
                .map(|i| -90.0 + 180.0 * i as f64 / nb as f64)
                .collect();
        }
        (-n..=n)
            .map(|k| {
                let lat = self.lat(k.unsigned_abs() as f64);
                if k < 0 {
                    -lat
                } else {
                    lat
                }
            })
            .collect()
    }
}

/// A giant's circumpolar jet latitude: one polar Rhines length
/// L = (U a² / 2|Ω|)^⅓ from the pole (Rhines arrest on the polar γ-plane).
/// The length is block `sse.climate.polar_rhines_length` (RB2b), turned into
/// degrees from the pole here; the equator where it refuses (no spin, no
/// arrest).
pub fn polar_jet_lat(radius_m: f64, spin_rate: f64, wind_m_s: f64) -> f64 {
    let l = sse_physics::run(
        "sse.climate.polar_rhines_length",
        &[radius_m, spin_rate, wind_m_s],
    )
    .map(|v| v[0])
    .unwrap_or(f64::INFINITY);
    (90.0 - l / radius_m * (180.0 / m::PI)).max(0.0)
}
