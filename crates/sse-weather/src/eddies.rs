//! A giant's eddies, from the heat it sends out (track WS, package WS2; design
//! `handover/design/SSE4-stirred-clouds-design.md` sections 3.2 and 3.3).
//!
//! - **How fast**: the heat flowing through the weather layer feeds its eddies at
//!   ε = η F g / p₀ (`sse.weather.eddy_power`), and an eddy of width L runs at
//!   C (ε L)^(1/3) (`sse.weather.cascade_speed`, Kraichnan's cascade).
//! - **What sizes**: from the deformation radius up to the band's width, each
//!   doubling of size covering the pack's share of the band.
//! - **What fate**: the band's shear holds an eddy turning its way as a steady
//!   ellipse and tears one turning against it past Moore and Saffman's limit, in
//!   one shear time (`sse.weather.torn_by_shear`).
//! - **When**: drawn per window, keyed by the window's index, the band, the size
//!   and the world, as the storm families are, so any date gives the same eddies.
//!
//! Eddies are too many and too brief to name: they are not in the systems list
//! ("special bodies tracked; gravel is a sum"), only in the flow table.

use crate::conditions::Conditions;
use crate::giants::{
    deformation_m, draws, drift_lon, spin_sign, storm_r_at, wear_life_years, zonal_vorticity,
    zonal_wind, GiantLayout, GiantSettings, Vortex, DEG,
};
use serde::{Deserialize, Serialize};
use sse_core::math as m;

const DAY_S: f64 = sse_core::sheet::DAY;
/// A bar in pascals (a unit).
pub(crate) const BAR_PA: f64 = 1e5;

/// What the shear does to a vortex (`sse.weather.torn_by_shear`).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Shear {
    /// The steady shape's length along the wind over its width.
    pub aspect: f64,
    pub torn: bool,
    /// How long a torn vortex lasts, s (0 when it holds).
    pub life_s: f64,
}

/// Moore and Saffman's elliptical vortex in a band's shear, through the block in force. `zeta` is the band's
/// vorticity and `omega` the vortex's core vorticity, both in the same sense convention.
pub fn torn_by_shear(zeta: f64, omega: f64) -> Shear {
    if omega == 0.0 || !omega.is_finite() || !zeta.is_finite() {
        return Shear {
            aspect: 1.0,
            torn: false,
            life_s: 0.0,
        };
    }
    let v = sse_physics::run("sse.weather.torn_by_shear", &[zeta, omega])
        .expect("sse.weather.torn_by_shear takes two finite vorticities");
    Shear {
        aspect: v[0],
        torn: v[1] > 0.5,
        life_s: v[2],
    }
}

/// Heat the air sends out, W/m²: from inside plus the sunlight it absorbs, averaged over the sphere.
pub fn heat_out_w_m2(c: &Conditions) -> f64 {
    c.internal_flux_w_m2.max(0.0) + c.absorbed_w_m2().max(0.0)
}

/// Power into the eddies per kilogram of the weather layer, W/kg (`sse.weather.eddy_power`).
pub fn eddy_power(gs: &GiantSettings, c: &Conditions) -> f64 {
    let p0 = gs.stirring.weather_layer_bar * BAR_PA;
    sse_physics::run(
        "sse.weather.eddy_power",
        &[heat_out_w_m2(c), c.gravity_m_s2, p0],
    )
    .map(|v| v[0])
    .unwrap_or(0.0)
}

/// An eddy's speed at its edge, m/s, for its width in metres (`sse.weather.cascade_speed`).
pub fn eddy_speed(c: &Conditions, eps: f64, width_m: f64) -> f64 {
    if eps <= 0.0 || width_m <= 0.0 {
        return 0.0;
    }
    sse_physics::run(
        "sse.weather.cascade_speed",
        &[eps, width_m, c.t_surface_k, c.mean_molar_kg],
    )
    .map(|v| v[0])
    .unwrap_or(0.0)
}

/// The laws asked for each eddy, held for a whole draw.
struct EddyLaws {
    speed: Option<sse_physics::Law>,
    core: Option<sse_physics::Law>,
    shear: Option<sse_physics::Law>,
}

impl EddyLaws {
    fn take() -> Self {
        let held = |id: &str| sse_physics::law(id).ok();
        EddyLaws {
            speed: held("sse.weather.cascade_speed"),
            core: held("sse.weather.vortex_core_vorticity"),
            shear: held("sse.weather.torn_by_shear"),
        }
    }
    /// As [`eddy_speed`].
    fn speed(&self, c: &Conditions, eps: f64, width_m: f64) -> f64 {
        if eps <= 0.0 || width_m <= 0.0 {
            return 0.0;
        }
        let x = [eps, width_m, c.t_surface_k, c.mean_molar_kg];
        let l = self.speed.as_ref();
        l.and_then(|l| l.run1(&x).ok()).unwrap_or(0.0)
    }
    /// The core's vorticity, s⁻¹, without its sense.
    fn core(&self, speed: f64, radius_m: f64) -> f64 {
        let l = self.core.as_ref();
        l.and_then(|l| l.run1(&[speed, radius_m]).ok())
            .unwrap_or(0.0)
    }
    /// As [`torn_by_shear`].
    fn shear(&self, zeta: f64, omega: f64) -> Shear {
        let mut v = [1.0, 0.0, 0.0];
        if omega != 0.0 && omega.is_finite() && zeta.is_finite() {
            let l = self.shear.as_ref();
            l.and_then(|l| l.run_into(&[zeta, omega], &mut v).ok())
                .expect("sse.weather.torn_by_shear takes two finite vorticities");
        }
        Shear {
            aspect: v[0],
            torn: v[1] > 0.5,
            life_s: v[2],
        }
    }
}

/// How long an eddy lives, s: the turns it lasts, each once round its edge (`sse.weather.eddy_life`).
fn eddy_life_s(turns: f64, width_m: f64, speed: f64) -> f64 {
    sse_physics::run("sse.weather.eddy_life", &[turns, width_m, speed])
        .map_or(f64::INFINITY, |v| v[0])
}

// plumbing: how a thing is faded in and out over its life so that nothing pops; what is drawn goes as its square.
/// The sine over a life: 0 at birth and death, 1 half way.
fn life_sine(born: f64, ends: f64, day: f64) -> f64 {
    if day < born || day >= ends || ends <= born {
        return 0.0;
    }
    m::sin(m::PI * (day - born) / (ends - born))
}

/// One band of a hemisphere: band `k` (0 at the equator) spans latitude from 90° k/jets to 90° (k+1)/jets, one
/// Rhines width each (`sse_climate::circulation::GiantBands`).
#[derive(Clone, Copy, Debug)]
pub struct Band {
    pub north: bool,
    pub k: u32,
    pub lat_lo_deg: f64,
    pub lat_hi_deg: f64,
}

impl Band {
    /// Its width north to south, m.
    pub fn width_m(&self, a_m: f64) -> f64 {
        (self.lat_hi_deg - self.lat_lo_deg).abs() / DEG * a_m
    }
    // plumbing: geometry, the area between two latitudes.
    /// Its area, m²: 2π a² (sin φ_hi − sin φ_lo).
    pub fn area_m2(&self, a_m: f64) -> f64 {
        2.0 * m::PI
            * a_m
            * a_m
            * (m::sin(self.lat_hi_deg / DEG) - m::sin(self.lat_lo_deg / DEG)).abs()
    }
    // plumbing: geometry, the latitude that halves a band's area.
    /// The latitude at its middle (by area), degrees, signed.
    pub fn mid_deg(&self) -> f64 {
        let s = (m::sin(self.lat_lo_deg / DEG) + m::sin(self.lat_hi_deg / DEG)) / 2.0;
        m::asin(s) * DEG
    }
    // plumbing: geometry, a latitude drawn evenly by area.
    /// The latitude with a share `x` of the band's area on its equator side, degrees, without its sign.
    fn lat_by_area(&self, x: f64) -> f64 {
        let s_lo = m::sin(self.lat_lo_deg.abs() / DEG);
        let s_hi = m::sin(self.lat_hi_deg.abs() / DEG);
        m::asin(s_lo + (s_hi - s_lo) * x) * DEG
    }
}

/// Every band, north and south, equator first.
pub fn bands(l: &GiantLayout) -> Vec<Band> {
    let j = l.jets.max(1);
    let mut out = vec![];
    for north in [true, false] {
        let h = if north { 1.0 } else { -1.0 };
        for k in 0..j {
            let lo = l.bands().lat(k as f64);
            let hi = l.bands().lat((k + 1) as f64);
            out.push(Band {
                north,
                k,
                lat_lo_deg: h * lo,
                lat_hi_deg: h * hi,
            });
        }
    }
    out
}

/// The eddies' sizes in one band: one class per doubling from the deformation radius up to the band's width
/// (one class at the band's width when the deformation radius is wider), m, each [smallest, largest).
pub fn size_classes(gs: &GiantSettings, c: &Conditions, b: &Band) -> Vec<[f64; 2]> {
    let wide = b.width_m(c.radius_m);
    let ld = deformation_m(gs, c, b.mid_deg());
    if ld.is_nan() || wide.is_nan() || ld <= 0.0 || wide <= 0.0 {
        return vec![];
    }
    if ld >= wide {
        return vec![[wide, wide]];
    }
    let mut out = vec![];
    let mut lo = ld;
    while lo < wide && out.len() < 12 {
        let hi = (2.0 * lo).min(wide);
        out.push([lo, hi]);
        lo = hi;
    }
    out
}

// plumbing: the middle of a size class, evenly in the logarithm.
pub(crate) fn middle_width(lo: f64, hi: f64) -> f64 {
    m::sqrt(lo * hi)
}

// plumbing: a width drawn inside a size class, evenly in the logarithm.
fn width_at(lo: f64, hi: f64, x: f64) -> f64 {
    lo * m::exp(x * m::ln(hi / lo))
}

/// One eddy (design 3.3). Its centre at a date is `lon_deg` at `born`, drifting with `drift_m_s`.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Eddy {
    pub lat_deg: f64,
    /// Longitude when it is born, degrees.
    pub lon_deg: f64,
    /// Width, km (as a storm's `size_km`: the vortex's radius is half of it).
    pub size_km: f64,
    /// Peak wind of its Gaussian vortex, m/s (at its full strength).
    pub strength: f64,
    /// +1 cyclonic, −1 anticyclonic.
    pub sense: f64,
    /// Its steady shape in the band's shear, east-west over north-south.
    pub aspect: f64,
    /// Turning against the shear past the steady limit: it is drawn out and gone in one shear time.
    pub torn: bool,
    pub born: f64,
    pub ends: f64,
    /// The zonal wind at its centre, m/s eastward, which carries it.
    pub drift_m_s: f64,
    /// A lasting spot or barge ([`spots_between`]), not one of the eddies that come and go.
    #[serde(skip)]
    pub lasting: bool,
}

impl Eddy {
    /// Where its centre is on a day, degrees longitude.
    pub fn lon_at(&self, a_m: f64, day: f64) -> f64 {
        drift_lon(
            self.drift_m_s,
            a_m,
            self.lat_deg,
            self.lon_deg,
            self.born,
            day,
        )
    }
    /// Its strength on a day: rising and falling as sin² over its life, so nothing pops.
    pub fn strength_at(&self, day: f64) -> f64 {
        let x = life_sine(self.born, self.ends, day);
        self.strength * x * x
    }
}

/// The eddies' bookkeeping for one world: the power the heat feeds them and their speed by size.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct EddyFacts {
    /// Heat the air sends out, W/m².
    pub heat_out_w_m2: f64,
    /// Power into the eddies, W/kg.
    pub eddy_power_w_kg: f64,
}

pub fn facts(gs: &GiantSettings, c: &Conditions) -> EddyFacts {
    EddyFacts {
        heat_out_w_m2: heat_out_w_m2(c),
        eddy_power_w_kg: eddy_power(gs, c),
    }
}

/// The counter for (band, size class, window, slot) in the eddy stream.
fn ectr(band: u64, class: u64, window: i64, slot: u64) -> u64 {
    let w = (window.wrapping_add(1 << 35) as u64) & ((1u64 << 36) - 1);
    (band << 56) | ((class & 0xf) << 52) | (w << 16) | (slot & 0xffff)
}

/// Every eddy alive at some moment from `day0` to `day1` (days since the campaign epoch).
pub fn eddies_between(
    gs: &GiantSettings,
    c: &Conditions,
    l: &GiantLayout,
    day0: f64,
    day1: f64,
) -> Vec<Eddy> {
    let st = &gs.stirring;
    let eps = eddy_power(gs, c);
    let a = c.radius_m;
    let mut out = vec![];
    if eps <= 0.0 || st.eddy_area_share_per_octave <= 0.0 || st.eddy_life_turns <= 0.0 {
        return out;
    }
    let d = draws(c, "weather.giant_eddies.v1");
    let turn = spin_sign(l);
    let laws = EddyLaws::take();
    for (bi, b) in bands(l).iter().enumerate() {
        let h = if b.north { 1.0 } else { -1.0 };
        for (ci, [lo, hi]) in size_classes(gs, c, b).into_iter().enumerate() {
            let mid = middle_width(lo, hi);
            let u_mid = laws.speed(c, eps, mid);
            if u_mid <= 0.0 {
                continue;
            }
            // One turn of the class's middle eddy at its edge; a window is its life.
            let window = eddy_life_s(st.eddy_life_turns, mid, u_mid) / DAY_S;
            let alive = sse_physics::run(
                "sse.weather.eddies_alive",
                &[st.eddy_area_share_per_octave, b.area_m2(a), mid],
            )
            .map_or(0.0, |v| v[0]);
            let first = m::floor(day0 / window) as i64 - 1;
            let last = m::floor(day1 / window) as i64;
            for wi in first..=last {
                // A whole number with the right mean: the count rounded up with the chance of its fraction.
                let n = (alive + d.unit(ectr(bi as u64, ci as u64, wi, 0))) as u64;
                for j in 0..n.min(0x1fff) {
                    let u = |k: u64| d.unit(ectr(bi as u64, ci as u64, wi, 1 + 8 * j + k));
                    let born = (wi as f64 + u(0)) * window;
                    if born > day1 || born + window < day0 {
                        continue;
                    }
                    let width = width_at(lo, hi, u(1));
                    let lat = h * b.lat_by_area(u(2));
                    let lon0 = 360.0 * u(3) - 180.0;
                    let sense = if u(4) < 0.5 { 1.0 } else { -1.0 };
                    let strength = laws.speed(c, eps, width);
                    let r = 0.5 * width;
                    let omega = sense * h * turn * laws.core(strength, r);
                    let sh = laws.shear(zonal_vorticity(gs, l, a, lat), omega);
                    let life_d = if sh.torn {
                        (sh.life_s / DAY_S).min(window)
                    } else {
                        window
                    };
                    let ends = born + life_d;
                    if ends < day0 {
                        continue;
                    }
                    out.push(Eddy {
                        lat_deg: lat,
                        lon_deg: lon0,
                        size_km: width / 1000.0,
                        strength,
                        sense,
                        aspect: sh.aspect,
                        torn: sh.torn,
                        lasting: false,
                        born,
                        ends,
                        drift_m_s: zonal_wind(gs, l, a, lat),
                    });
                }
            }
        }
    }
    out.extend(spots_between(gs, c, l, day0, day1));
    out
}

/// Every lasting spot alive at some moment from `day0` to `day1`: the small ovals that fill a giant's high-pressure
/// zones, far more of them than its great ones, and the dark barges of its low-pressure belts. Each turns the way the
/// winds round it do, which is why it holds together where a loose patch of cloud is drawn out within days. Born by the eddies about a deformation radius wide, they grow by
/// merging, so there are fewer the wider they are (`sse.weather.spots_alive`, `spot_width`), none wider than its zone.
/// Each lasts until the eddies have worn it to a deformation radius (`sse.weather.vortex_wear_life`) and then one
/// eddy's life more; a barge no longer than its belt takes to recharge (`sse.weather.outbreak_interval`), because the
/// belt's next outbreak breaks it up (Rogers 2017, arXiv:1707.03343: a new set after each of the northern belt's). Too many to name: they ride in the flow table as eddies and are drawn as small ovals.
pub fn spots_between(
    gs: &GiantSettings,
    c: &Conditions,
    l: &GiantLayout,
    day0: f64,
    day1: f64,
) -> Vec<Eddy> {
    let mut out = vec![];
    let eps = eddy_power(gs, c);
    if eps <= 0.0 {
        return out;
    }
    let d = draws(c, "weather.giant_spots.v1");
    let turn = spin_sign(l);
    let a = c.radius_m;
    let laws = EddyLaws::take();
    let recharge = crate::giants::recharge_s(c, l)
        .filter(|s| *s > 0.0)
        .map_or(f64::INFINITY, |s| s / DAY_S);
    for (bi, b) in bands(l).iter().enumerate() {
        // The equator's own stream and the polar regime hold none.
        if b.k == 0 || l.bands().lat((b.k + 1) as f64) > l.polar_jet_lat_deg {
            continue;
        }
        // Zones are the even bands, turning the high-pressure way; belts the odd ones, the low-pressure way.
        let sense = if b.k % 2 == 0 { -1.0 } else { 1.0 };
        let h = if b.north { 1.0 } else { -1.0 };
        let least = deformation_m(gs, c, b.mid_deg());
        let wider = |w: f64| {
            sse_physics::run("sse.weather.spots_alive", &[b.area_m2(a), least, w])
                .map_or(0.0, |v| v[0])
        };
        for (ci, [lo, hi]) in size_classes(gs, c, b).into_iter().enumerate() {
            let alive = wider(lo) - wider(hi);
            let turned = eddy_life_s(gs.stirring.eddy_life_turns, lo, laws.speed(c, eps, lo));
            // plumbing: a window is the group's life, so as many are born in it as are alive at once
            let lasts = |w: f64| {
                let worn = wear_life_years(c, l, gs, b.mid_deg(), w / 1000.0)
                    * crate::giants::YEAR_D
                    + turned / DAY_S;
                if sense > 0.0 {
                    worn.min(recharge)
                } else {
                    worn
                }
            };
            let window = lasts(middle_width(lo, hi));
            if alive <= 0.0 || !window.is_finite() || window <= 0.0 {
                continue;
            }
            let first = m::floor(day0 / window) as i64 - 1;
            let last = m::floor(day1 / window) as i64;
            for wi in first..=last {
                let at = |slot: u64| d.unit(ectr(bi as u64, ci as u64, wi, slot));
                let n = (alive + at(0)) as u64;
                for j in 0..n.min(0x1fff) {
                    let u = |k: u64| at(1 + 8 * j + k);
                    let born = (wi as f64 + u(0)) * window;
                    let ends = born + window;
                    if born > day1 || ends < day0 {
                        continue;
                    }
                    let Ok(width) = sse_physics::run("sse.weather.spot_width", &[u(1), lo, hi])
                    else {
                        continue;
                    };
                    let width = width[0];
                    // plumbing: whole inside its band, as the jets either side hold it
                    let edge = (0.5 * width / b.width_m(a)).min(0.5);
                    let lat = h * b.lat_by_area(edge + (1.0 - 2.0 * edge) * u(2));
                    let zeta = zonal_vorticity(gs, l, a, lat);
                    // A spot turns at least as hard as the winds round it, or they would draw it out.
                    let r = 0.5 * width;
                    let strength = laws
                        .speed(c, eps, width)
                        .max(zeta.abs() / laws.core(1.0, r).max(f64::MIN_POSITIVE));
                    let omega = sense * h * turn * laws.core(strength, r);
                    let sh = laws.shear(zeta, omega);
                    if sh.torn {
                        continue;
                    }
                    out.push(Eddy {
                        lat_deg: lat,
                        lon_deg: 360.0 * u(3) - 180.0,
                        size_km: width / 1000.0,
                        strength,
                        sense,
                        aspect: sh.aspect,
                        torn: false,
                        lasting: true,
                        born,
                        ends,
                        drift_m_s: zonal_wind(gs, l, a, lat),
                    });
                }
            }
        }
    }
    out
}

/// A lasting spot on one day.
#[derive(Clone, Debug, PartialEq)]
pub(crate) struct Spot {
    pub vortex: Vortex,
    /// How far it is from fading in or out, 0 to 1.
    pub fade: f64,
    /// 1 turning the low-pressure way, -1 the high-pressure way.
    pub sense: f64,
}

/// The lasting spots on one day, filed by the degree of latitude.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Spots {
    all: Vec<Spot>,
    rows: Vec<Vec<u32>>,
}

impl Spots {
    /// Those alive on a day, less any a great oval has already taken in.
    pub fn on(
        gs: &GiantSettings,
        c: &Conditions,
        l: &GiantLayout,
        great: &[crate::contract::WeatherSystem],
        day: f64,
    ) -> Self {
        let a = c.radius_m;
        let mut out = Spots {
            all: vec![],
            rows: vec![vec![]; 180],
        };
        for e in spots_between(gs, c, l, day, day) {
            let v = Vortex {
                lat_deg: e.lat_deg,
                lon_deg: e.lon_at(a, day),
                size_km: e.size_km,
                aspect: e.aspect,
                strength: e.strength,
            };
            let taken = great.iter().any(|s| {
                s.kind == "oval" && storm_r_at(a, &Vortex::of(s), v.lat_deg, v.lon_deg) < 2.0
            });
            if taken {
                continue;
            }
            // plumbing: the rows it reaches, out to three of its radii
            let reach = 1.5 * v.size_km * 1000.0 / a * DEG;
            let row = |lat: f64| (m::floor(lat + 90.0).max(0.0) as usize).min(179);
            for k in row(v.lat_deg - reach)..=row(v.lat_deg + reach) {
                out.rows[k].push(out.all.len() as u32);
            }
            out.all.push(Spot {
                vortex: v,
                fade: e.strength_at(day) / e.strength,
                sense: e.sense,
            });
        }
        out
    }

    /// How many there are.
    pub fn count(&self) -> usize {
        self.all.len()
    }

    /// Those that may reach a latitude.
    pub(crate) fn near(&self, lat: f64) -> impl Iterator<Item = &Spot> {
        let row = (m::floor(lat + 90.0).max(0.0) as usize).min(179);
        self.rows
            .get(row)
            .into_iter()
            .flatten()
            .map(|&i| &self.all[i as usize])
    }
}

/// What one eddy does to the cloud it turns: a small zone where it turns the high-pressure way, a small belt where
/// it turns the low-pressure way.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Lift {
    pub lat_deg: f64,
    pub lon_deg: f64,
    pub radius_m: f64,
    /// Its length along the wind over its width.
    pub aspect: f64,
    /// Towards a zone's cloud (above 0) or a belt's (below), as a share of the whole difference between them.
    pub amount: f64,
    /// Days the winds have drawn it out since its eddy stopped turning (0 while the eddy lives).
    pub adrift_days: f64,
}

/// The eddies' lifts on a day, filed by the whole degree of latitude (0 at the south pole) each one reaches.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Lifts {
    all: Vec<Lift>,
    rows: Vec<Vec<u32>>,
    /// How far the winds carry cloud, degrees of longitude a day, every quarter degree from the south pole.
    carried: Vec<f64>,
    /// The lifts' average round each of those rows: the bands' own law has it already, so it is taken off.
    even: Vec<f64>,
}

/// How far out an eddy's lift is read, in its radii: past it its bell curve is under 2% of its middle.
const LIFT_REACH: f64 = 2.0;
/// Rows a degree in the table of how far the winds carry cloud.
const CARRIED_A_DEGREE: f64 = 4.0;
/// Lifts under this share of the bands' whole difference are not worth drawing; it also sets how far back to look.
const LIFT_LEAST: f64 = 0.01;

/// The eddies' lifts on a day (empty where the pack leaves them out). Air rises in an eddy turning the
/// high-pressure way and sinks in one turning the low-pressure way, by the law that lifts the bands at the eddy's own
/// speed and width (`sse.weather.band_overturning`). The deck is made anew over its renewal time
/// (`sse.weather.share_left`), so an eddy's cloud grows that slowly while it turns and is lost that slowly after it
/// stops: most of the cloud to be seen was made by eddies already gone, and the winds draw it out into streaks.
pub fn lifts(gs: &GiantSettings, c: &Conditions, l: &GiantLayout, day: f64) -> Lifts {
    let full = gs.bands.overturning_full_m_s;
    if !gs.stirring.eddies_lift || full <= 0.0 {
        return Lifts::default();
    }
    let Some(tau) = renewal_s(gs, &sse_climate::settings(), c, l) else {
        return Lifts::default();
    };
    let tau = tau / DAY_S;
    let (Ok(rise), Ok(left)) = (
        sse_physics::law("sse.weather.band_overturning"),
        sse_physics::law("sse.weather.share_left"),
    ) else {
        return Lifts::default();
    };
    let n = (180.0 * CARRIED_A_DEGREE) as usize;
    let mut out = Lifts {
        all: vec![],
        rows: vec![vec![]; 180],
        carried: (0..=n)
            .map(|i| {
                let lat = (i as f64 / CARRIED_A_DEGREE - 90.0).clamp(-89.9, 89.9);
                // plumbing: metres a second along the row as degrees a day
                zonal_wind(gs, l, c.radius_m, lat) * DAY_S / (c.radius_m * m::cos(lat / DEG)) * DEG
            })
            .collect(),
        even: vec![0.0; n + 1],
    };
    // Cloud drawn thinner than the smallest eddies there are is stirred into the rest by them.
    let eddies = eddies_between(gs, c, l, day - LIFT_MEMORY * tau, day);
    let finest = eddies.iter().map(|e| e.size_km).fold(f64::MAX, f64::min) * 500.0;
    for e in &eddies {
        let width = e.size_km * 1000.0;
        let asked = [
            e.strength,
            c.scale_height_m(),
            c.spin_rate(),
            e.lat_deg.abs() / DEG,
            width,
        ];
        let adrift = (day - e.ends).max(0.0);
        // plumbing: the days it has turned at full strength so far, its sin² life summed
        let life = e.ends - e.born;
        let x = ((day.min(e.ends) - e.born) / life).clamp(0.0, 1.0);
        let turned = life * (0.5 * x - m::sin(2.0 * m::PI * x) / (4.0 * m::PI));
        let (Ok(w), Ok(unmade), Ok(kept)) = (
            rise.run1(&asked),
            left.run1(&[turned, tau]),
            left.run1(&[adrift, tau]),
        ) else {
            continue;
        };
        // Air rising faster makes cloud faster: the cap is on the cloud made, not on the speed.
        // plumbing: a share of the whole difference, never more than all of it
        let amount = -e.sense * (w / full * (1.0 - unmade)).min(1.0) * kept;
        if amount.abs() < LIFT_LEAST {
            continue;
        }
        let lift = Lift {
            lat_deg: e.lat_deg,
            lon_deg: e.lon_at(c.radius_m, day),
            radius_m: if e.lasting {
                // plumbing: its outline's half width, as a storm is drawn (size over the root of its stretch)
                0.5 * width / crate::giants::stretch(e.aspect)
            } else {
                0.5 * width
            },
            aspect: e.aspect.max(1.0),
            amount,
            adrift_days: adrift,
        };
        out.add(lift, c.radius_m, finest);
    }
    // A plume brings fresh cloud up, which spreads and stays as long as the deck, in belts above all: plumes rise there.
    let (alive, ld) = plume_count(gs, c);
    for p in plumes_between(gs, c, l, day - LIFT_MEMORY * tau, day) {
        let life = p.ends - p.born;
        let adrift = (day - p.ends).max(0.0);
        let (Ok(spread), Ok(kept)) = (
            sse_physics::run(
                "sse.weather.plume_spread",
                &[c.radius_m, alive, life * DAY_S, tau * DAY_S, ld],
            ),
            left.run1(&[adrift, tau]),
        ) else {
            continue;
        };
        // plumbing: the whole way from a belt's cloud to a zone's (a lift is counted either side of the middle),
        // spreading evenly while the plume rises
        let amount = 2.0 * kept * ((day - p.born) / life).clamp(0.0, 1.0);
        let lift = Lift {
            lat_deg: p.lat_deg,
            lon_deg: p.lon_at(c.radius_m, day),
            radius_m: spread[0],
            aspect: 1.0,
            amount,
            adrift_days: adrift,
        };
        out.add(lift, c.radius_m, finest);
    }
    out
}

/// How many renewal times back an eddy's cloud is still looked for: e⁻³ of it is left.
const LIFT_MEMORY: f64 = 3.0;

impl Lifts {
    // plumbing: files a drawn thing by the rows it reaches and sums its share of each.
    /// Files a lift by the rows it reaches, unless the winds have drawn it thinner than `finest`, m.
    fn add(&mut self, lift: Lift, a_m: f64, finest: f64) {
        if self.thickness_m(&lift, a_m) < finest {
            return;
        }
        let reach = LIFT_REACH * lift.radius_m / a_m * DEG;
        let row = |lat: f64| (m::floor(lat + 90.0).max(0.0) as usize).min(179);
        for k in row(lift.lat_deg - reach)..=row(lift.lat_deg + reach) {
            self.rows[k].push(self.all.len() as u32);
        }
        for (i, sum) in self.even.iter_mut().enumerate() {
            let lat = i as f64 / CARRIED_A_DEGREE - 90.0;
            let y = (lat - lift.lat_deg) / DEG * a_m / lift.radius_m;
            if y.abs() < LIFT_REACH {
                let round = 2.0 * m::PI * a_m * m::cos(lat / DEG);
                let long = m::PI.sqrt() * lift.radius_m * lift.aspect;
                *sum += lift.amount * m::exp(-y * y) * (long / round.max(long)).min(1.0);
            }
        }
        self.all.push(lift);
    }

    // plumbing: reads a table between its rows.
    /// A table's value at a latitude.
    fn row_at(t: &[f64], lat: f64) -> f64 {
        let x = ((lat + 90.0) * CARRIED_A_DEGREE).clamp(0.0, (t.len() - 1) as f64);
        let i = (m::floor(x) as usize).min(t.len().saturating_sub(2));
        t[i] + (x - i as f64) * (t[i + 1] - t[i])
    }

    /// How far the winds carry cloud at a latitude, degrees of longitude a day.
    fn carried_at(&self, lat: f64) -> f64 {
        Self::row_at(&self.carried, lat)
    }

    // plumbing: the width of an ellipse slanted by the winds' difference across it.
    /// How thick a lift's streak still is across itself, m (half its width).
    fn thickness_m(&self, e: &Lift, a_m: f64) -> f64 {
        let dl = e.radius_m / a_m * DEG;
        let turn = self.carried_at(e.lat_deg + dl) - self.carried_at(e.lat_deg - dl);
        let slant = 0.5 * turn * e.adrift_days / dl * m::cos(e.lat_deg / DEG) / e.aspect;
        e.radius_m / (1.0 + slant * slant).sqrt()
    }

    // plumbing: bell curves on a sphere, drawn out along the wind, added up at a place.
    /// The eddies' lift at a place, as a share of the whole difference between a zone's cloud and a belt's.
    pub fn at(&self, a_m: f64, lat: f64, lon: f64) -> f64 {
        let row = (m::floor(lat + 90.0).max(0.0) as usize).min(179);
        let Some(near) = self.rows.get(row) else {
            return 0.0;
        };
        let (here, round) = (self.carried_at(lat), m::cos(lat / DEG) * a_m / DEG);
        let mut sum = -Self::row_at(&self.even, lat);
        for &i in near {
            let e = &self.all[i as usize];
            let y = (lat - e.lat_deg) / DEG * a_m / e.radius_m;
            if y.abs() > LIFT_REACH {
                continue;
            }
            let slid = (here - self.carried_at(e.lat_deg)) * e.adrift_days;
            let turn = crate::giants::wrap(lon - e.lon_deg - slid);
            let x = turn * round / (e.radius_m * e.aspect);
            let r2 = x * x + y * y;
            if r2 < LIFT_REACH * LIFT_REACH {
                sum += e.amount * m::exp(-r2);
            }
        }
        sum
    }
}

/// A plume: a tall storm carrying heat from inside up to the cloud tops (WS3, design 3.4). Fresh bright cloud on
/// the top deck, half a deformation radius across, drifting with the wind.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Plume {
    pub lat_deg: f64,
    /// Longitude when it is born, degrees.
    pub lon_deg: f64,
    pub size_km: f64,
    pub born: f64,
    pub ends: f64,
    pub drift_m_s: f64,
}

impl Plume {
    pub fn lon_at(&self, a_m: f64, day: f64) -> f64 {
        drift_lon(
            self.drift_m_s,
            a_m,
            self.lat_deg,
            self.lon_deg,
            self.born,
            day,
        )
    }
    /// 0 to 1 over its life, rising and falling as sin².
    pub fn fade_at(&self, day: f64) -> f64 {
        let x = life_sine(self.born, self.ends, day);
        x * x
    }
}

/// Plumes alive at once (`sse.weather.plume_count`), and the deformation radius they are sized by (at 45°), m.
pub fn plume_count(gs: &GiantSettings, c: &Conditions) -> (f64, f64) {
    let ld = deformation_m(gs, c, 45.0);
    if c.internal_flux_w_m2 <= 0.0 || ld <= 0.0 {
        return (0.0, ld);
    }
    let n = sse_physics::run(
        "sse.weather.plume_count",
        &[c.internal_flux_w_m2, c.radius_m, ld],
    )
    .map(|v| v[0])
    .unwrap_or(0.0);
    (n, ld)
}

// plumbing: draws the plumes; how many, how fast and how long are the blocks'.
/// Every plume alive at some moment from `day0` to `day1`. Each lives one turn of an eddy its own size and rises
/// where its band's shear turns the way the spin does (cyclonic: where Jupiter's lightning is seen). In a belt a great
/// oval leans on, most rise in the oval's wake ([`Wakes`]).
pub fn plumes_between(
    gs: &GiantSettings,
    c: &Conditions,
    l: &GiantLayout,
    day0: f64,
    day1: f64,
) -> Vec<Plume> {
    let (alive, ld) = plume_count(gs, c);
    let mut out = vec![];
    if alive <= 0.0 {
        return out;
    }
    let size = 0.5 * ld;
    let eps = eddy_power(gs, c);
    let u = eddy_speed(c, eps, size);
    if u <= 0.0 {
        return out;
    }
    let life = eddy_life_s(1.0, size, u) / DAY_S;
    let a = c.radius_m;
    let d = draws(c, "weather.giant_plumes.v1");
    let turn = spin_sign(l);
    let first = m::floor(day0 / life) as i64 - 1;
    let last = m::floor(day1 / life) as i64;
    let mut wakes: Option<Wakes> = None;
    for wi in first..=last {
        // plumbing: the great ovals are looked up once in each long span, whichever date asks
        let span = m::floor(wi as f64 * life / WAKE_SPAN_D) as i64;
        if wakes.as_ref().is_none_or(|w| w.span != span) {
            wakes = Some(Wakes::on(gs, c, l, span));
        }
        let wakes = wakes.as_ref().expect("just made");
        let n = (alive + d.unit(ectr(0, 0, wi, 0))) as u64;
        for j in 0..n.min(0x7ff) {
            let r = |k: u64| d.unit(ectr(0, 0, wi, 1 + 32 * j + k));
            let born = (wi as f64 + r(0)) * life;
            let ends = born + life;
            if born > day1 || ends < day0 {
                continue;
            }
            // Uniform by area until the shear is cyclonic there (up to eight tries).
            let Some(lat) = (0..8).find_map(|t| {
                let lat = m::asin(2.0 * r(2 + 2 * t) - 1.0) * DEG;
                let h = if lat >= 0.0 { 1.0 } else { -1.0 };
                (zonal_vorticity(gs, l, a, lat) * h * turn > 0.0).then_some(lat)
            }) else {
                continue;
            };
            out.push(Plume {
                lat_deg: lat,
                lon_deg: wakes
                    .lon(c, |p| zonal_wind(gs, l, a, p), lat, born, r(1), r(20))
                    .unwrap_or(360.0 * r(1) - 180.0),
                size_km: size / 1000.0,
                born,
                ends,
                drift_m_s: zonal_wind(gs, l, a, lat),
            });
        }
    }
    out
}

/// Days in each span the great ovals are looked up for once (they last years; a wake is a place to draw plumes in).
const WAKE_SPAN_D: f64 = 400.0;

/// The great ovals whose wakes gather a giant's tall storms. A belt's air slides past an oval leaning on it and is set
/// off as it goes by; where it comes round again before the heat from inside has recharged it, little is left to rise
/// anywhere else (`sse.weather.wake_share`), so the belt's storms trail the oval on the side its wind blows to
/// (`sse.weather.wake_length`).
struct Wakes {
    span: i64,
    ovals: Vec<Oval>,
    recharge_s: f64,
    /// How long air stays churned once it has passed, s: a deformation-wide eddy's life.
    churn_s: f64,
}

/// One great oval as its wake needs it.
struct Oval {
    lat_deg: f64,
    lon_deg: f64,
    /// Half its height north to south, and half its length, m.
    half_m: [f64; 2],
    wind_m_s: f64,
    day: f64,
}

impl Wakes {
    fn on(gs: &GiantSettings, c: &Conditions, l: &GiantLayout, span: i64) -> Self {
        let day = span as f64 * WAKE_SPAN_D;
        let a = c.radius_m;
        let mut ovals: Vec<Oval> =
            crate::giants::giant_systems(gs, c, crate::contract::Date { day })
                .into_iter()
                .filter(|s| s.kind == "oval")
                .map(|s| {
                    let k = crate::giants::stretch(s.aspect);
                    let r = 500.0 * s.size_km;
                    Oval {
                        lat_deg: s.lat_deg,
                        lon_deg: s.lon_deg,
                        half_m: [r / k, r * k],
                        wind_m_s: zonal_wind(gs, l, a, s.lat_deg),
                        day,
                    }
                })
                .collect();
        ovals.sort_by(|p, q| q.half_m[0].total_cmp(&p.half_m[0]));
        let ld = deformation_m(gs, c, 45.0);
        Wakes {
            span,
            ovals,
            recharge_s: crate::giants::recharge_s(c, l).unwrap_or(0.0),
            churn_s: eddy_life_s(
                gs.stirring.eddy_life_turns,
                ld,
                eddy_speed(c, eddy_power(gs, c), ld),
            ),
        }
    }

    /// Where a storm born at a latitude on a day rises, degrees of longitude, if it is one that a great oval sets off:
    /// `x` draws where in the wake, `y` whether it is one.
    fn lon(
        &self,
        c: &Conditions,
        slip: impl Fn(f64) -> f64,
        lat: f64,
        day: f64,
        x: f64,
        y: f64,
    ) -> Option<f64> {
        let a = c.radius_m;
        if self.recharge_s <= 0.0 {
            return None;
        }
        // The oval leans on the air just past its edge, where its own winds still run.
        let o = self.ovals.iter().find(|o| {
            let off = (lat - o.lat_deg).abs() / DEG * a / o.half_m[0];
            (1.0..WAKE_LEANS_R).contains(&off)
        })?;
        let round = 2.0 * m::PI * a * m::cos(lat / DEG);
        let u = slip(lat) - o.wind_m_s;
        let share =
            sse_physics::run("sse.weather.wake_share", &[self.recharge_s, round, u.abs()]).ok()?[0];
        if y >= share {
            return None;
        }
        let long = sse_physics::run("sse.weather.wake_length", &[u.abs(), self.churn_s]).ok()?[0];
        // plumbing: evenly along the wake from the oval's trailing edge, never more than once round
        let back = (o.half_m[1] + x * long).min(round);
        let at = drift_lon(o.wind_m_s, a, o.lat_deg, o.lon_deg, o.day, day);
        Some(crate::giants::wrap(at + u.signum() * back / round * 360.0))
    }
}

/// How far from its middle an oval's own winds still stir the next belt, in its half heights: its Gaussian winds turn the
/// belt's way from 1.4 and are spent by 3.
const WAKE_LEANS_R: f64 = 3.0;

/// How long the top deck lasts before it is made anew, s. Two causes, added as rates
/// (`sse.weather.overturn_time`, WS3b, note SSE4-cloud-renewal-rising-air-note.md):
/// - its particles fall out (`sse.weather.particle_fall_time`): the pack's particle radius for the deck's
///   condensate (or the fallback), the data sheet's density of its solid, the air in the middle of the deck,
///   and the deck's thickness;
/// - air rising and sinking through it replaces it: the heat the plumes carry (`sse.weather.plume_count`),
///   carried as the latent heat of the deepest deck's condensate the climate knows, crossing the deck's own air mass.
pub fn renewal_s(
    gs: &GiantSettings,
    cs: &sse_climate::settings::ClimateSettings,
    c: &Conditions,
    l: &GiantLayout,
) -> Option<f64> {
    let fall = fall_out_s(gs, cs, c, l)?;
    // The deepest deck whose condensate the climate knows (ammonium hydrosulphide is not one: it has no vapour curve).
    let Some(deep) = l.layers.iter().find_map(|d| {
        let name = d.trim_end_matches(" ice");
        cs.substances.iter().find(|s| s.name == name)
    }) else {
        return Some(fall);
    };
    let x = c
        .gases
        .get(&deep.gas)
        .copied()
        .filter(|x| *x > 0.0)
        .unwrap_or(gs.stirring.fallback_deep_mole_fraction);
    let dh = gs.clouds.heights.as_ref()?;
    let base = l.decks.last()?.base_bar;
    sse_physics::run(
        "sse.weather.overturn_time",
        &[
            convected_flux(gs, c),
            deep.latent_j_kg,
            x,
            deep.molar_kg,
            c.mean_molar_kg,
            base * BAR_PA,
            dh.thickness_h,
            c.gravity_m_s2,
            fall,
        ],
    )
    .ok()
    .map(|v| v[1])
}

/// The heat a giant's plumes carry up, averaged over the sphere, W/m² (`sse.weather.plume_count`).
pub fn convected_flux(gs: &GiantSettings, c: &Conditions) -> f64 {
    let ld = deformation_m(gs, c, 45.0);
    if c.internal_flux_w_m2 <= 0.0 || ld <= 0.0 {
        return 0.0;
    }
    sse_physics::run(
        "sse.weather.plume_count",
        &[c.internal_flux_w_m2, c.radius_m, ld],
    )
    .map(|v| v[1])
    .unwrap_or(0.0)
}

/// How long the top deck's particles take to fall through it, s (`sse.weather.particle_fall_time`).
pub fn fall_out_s(
    gs: &GiantSettings,
    cs: &sse_climate::settings::ClimateSettings,
    c: &Conditions,
    l: &GiantLayout,
) -> Option<f64> {
    let cl = &gs.clouds;
    let deck = l.layers.last()?;
    let r_um = cl
        .particle_radius_um
        .get(deck)
        .copied()
        .filter(|r| *r > 0.0)
        .unwrap_or(gs.stirring.fallback_particle_um);
    let name = deck.trim_end_matches(" ice");
    let gas = cs.substances.iter().find(|s| s.name == name)?.gas.clone();
    // The sheet in force, or the shipped one outside a call.
    static BASE: std::sync::OnceLock<sse_reference::Reference> = std::sync::OnceLock::new();
    let phys = sse_physics::now();
    let sheet: &sse_reference::Reference = match &phys {
        Some(p) => p.sheet(),
        None => BASE.get_or_init(sse_reference::Reference::base),
    };
    let rho = sheet
        .row("substances", &gas)?
        .get("phases")?
        .get("density_solid")?
        .get("v")?
        .as_f64()?;
    let dh = cl.heights.as_ref()?;
    let base = l.decks.last()?.base_bar;
    let mid = crate::giants::deck_top_bar(base, 0.5 * dh.thickness_h);
    let t = crate::giants::Profile::of(gs, c).t_at(mid);
    let dz = dh.thickness_h * c.scale_height_m();
    sse_physics::run(
        "sse.weather.particle_fall_time",
        &[
            r_um * 1e-6,
            rho,
            c.gravity_m_s2,
            t,
            c.mean_molar_kg,
            mid * BAR_PA,
            dz,
        ],
    )
    .ok()
    .map(|v| v[1])
}

/// The longest span one flow table covers, days.
pub const MAX_SPAN_DAYS: f64 = 60.0;
/// The jets' table step, degrees of latitude.
pub const JET_STEP_DEG: f64 = 0.25;

/// A pole's circumpolar jet, as the winds need it (WS1's stream function).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct FlowPole {
    pub north: bool,
    /// Sides of its polygon, 0 for a circle.
    pub polygon_sides: u32,
    pub orient_lon_deg: f64,
}

/// Everything that moves a giant's cloud over a span of dates, as one table (design section 6, `want: "flow"`):
/// the jets by latitude, the polar jet's shape, every storm and every eddy alive in the span. The winds at a
/// place are the jets' (`giants::giant_cell`'s stream function) plus each vortex's Gaussian, written in its
/// ellipse.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct FlowTable {
    pub day0: f64,
    pub day1: f64,
    pub radius_m: f64,
    /// Spins backwards: every wind and vortex is mirrored.
    pub retrograde: bool,
    /// Latitudes, degrees, south to north at `JET_STEP_DEG`, and the eastward wind there, m/s.
    pub jet_lat_deg: Vec<f64>,
    pub jet_u_m_s: Vec<f64>,
    pub polar_jet_lat_deg: f64,
    pub polar_jet_m_s: f64,
    /// The polar jet's width, km (its deformation radius).
    pub jet_deformation_km: f64,
    pub poles: Vec<FlowPole>,
    /// Storms alive on `day0`, as the systems read gives them (with their aspect).
    pub systems: Vec<crate::contract::WeatherSystem>,
    pub eddies: Vec<Eddy>,
    /// The jet cores (JB1), south to north, and per eddy the cores that hold it back.
    pub cores: Vec<crate::barriers::JetCore>,
    pub eddy_holds: Vec<Vec<crate::barriers::EddyHold>>,
    /// Plumes alive in the span (WS3).
    pub plumes: Vec<Plume>,
    /// How long cloud lasts before it falls out and is made anew, days (WS3); 0 where it cannot be worked out.
    pub renewal_days: f64,
    pub facts: EddyFacts,
    pub why: String,
}

/// The flow table from `day` over `span_days` (0 to `MAX_SPAN_DAYS`).
pub fn flow_table(
    gs: &GiantSettings,
    cs: &sse_climate::settings::ClimateSettings,
    c: &Conditions,
    day: f64,
    span_days: f64,
) -> FlowTable {
    let l = crate::giants::layout(gs, c);
    let a = c.radius_m;
    let span = span_days.clamp(0.0, MAX_SPAN_DAYS);
    let n = (180.0 / JET_STEP_DEG) as usize + 1;
    let jet_lat_deg: Vec<f64> = (0..n).map(|k| -90.0 + JET_STEP_DEG * k as f64).collect();
    let jet_u_m_s = jet_lat_deg
        .iter()
        .map(|&p| zonal_wind(gs, &l, a, p))
        .collect();
    let systems = crate::giants::giant_systems(gs, c, crate::contract::Date { day })
        .into_iter()
        .collect();
    let eddies = eddies_between(gs, c, &l, day, day + span);
    let plumes = plumes_between(gs, c, &l, day, day + span);
    let cores = crate::barriers::jet_cores(gs, c, &l);
    let eddy_holds = eddies
        .iter()
        .map(|e| crate::barriers::eddy_holds(&cores, e, a))
        .collect();
    let renewal_days = renewal_s(gs, cs, c, &l).map(|s| s / DAY_S).unwrap_or(0.0);
    let f = facts(gs, c);
    let why = format!(
        "{} eddies from {:.1} W/m² of heat ({:.2e} W/kg into the weather layer down to {} bar), sized from the deformation radius to the band's width; storms from the systems read; jets from the bands.",
        eddies.len(),
        f.heat_out_w_m2,
        f.eddy_power_w_kg,
        gs.stirring.weather_layer_bar
    );
    FlowTable {
        day0: day,
        day1: day + span,
        radius_m: a,
        retrograde: l.retrograde,
        jet_lat_deg,
        jet_u_m_s,
        polar_jet_lat_deg: l.polar_jet_lat_deg,
        polar_jet_m_s: spin_sign(&l) * l.polar_jet_m_s,
        jet_deformation_km: l.jet_deformation_km,
        poles: l
            .poles
            .iter()
            .map(|q| FlowPole {
                north: q.north,
                polygon_sides: q.polygon_sides,
                orient_lon_deg: q.orient_lon_deg,
            })
            .collect(),
        systems,
        eddies,
        cores,
        eddy_holds,
        plumes,
        renewal_days,
        facts: f,
        why,
    }
}

#[cfg(test)]
#[path = "eddies_tests.rs"]
mod tests;
