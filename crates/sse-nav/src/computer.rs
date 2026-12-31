//! The flight computer's course offer (TV15, ship flight design section 8A):
//! the aim on arrival, three dials (push, fuel to spend, risk accepted, and
//! a date to be there by), and a short list of named course families, each
//! with its real name, four facts, the path's ends and a strip along time.
//!
//! It charts nothing new: every row is one of NAV's own candidates (the
//! Hohmann transfer, the solved arcs, the torch flights, the spiral) read
//! through the dials and the aim. Turning a dial reorders and marks the list,
//! never empties it: a course over a limit stays, with what it breaks, and a
//! family the ship cannot fly stays with what it would need. The words and
//! names are data in `base-nav` (`computer`).

use crate::canfly::{best_landing, reason, Aim};
use crate::courses::{end_burn, end_state};
use crate::entry::at_world;
use crate::kepler::V3;
use crate::{plan, Course, Endpoint, NavSettings, NavSystem, RoutePlan, RouteRequest, Ship, G0};
use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_core::order::Order as _;
use std::collections::BTreeMap;

const DAY: f64 = sse_core::sheet::DAY;

/// The flight computer's settings (`provides.other.nav.computer` in base-nav).
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct ComputerSettings {
    /// Each family's words, real name and four facts, by family id.
    #[serde(default)]
    pub families: BTreeMap<String, Family>,
    /// The order rows are listed in before the recommendation.
    #[serde(default)]
    pub order: Vec<String>,
    /// The risk word (safe, some, high, deadly) for each difficulty band.
    #[serde(default)]
    pub risk_of: BTreeMap<String, String>,
    /// How much better (as a share) a later window must be to be offered as Delay launch.
    #[serde(default)]
    pub delay_margin: f64,
    /// Departures closer than this are the same departure, days.
    #[serde(default)]
    pub same_departure_days: f64,
    /// The place picker's rules (TV20).
    #[serde(default)]
    pub places: crate::places::PlaceSettings,
}

/// One family's words. `plain` may hold {wait}, {days}, {gain}, {speed}, {g}, {world}.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Family {
    pub plain: String,
    /// Words when leaving at once (Cheapest) or cruising part of the way (a hard burn).
    #[serde(default)]
    pub plain_now: String,
    #[serde(default)]
    pub plain_cruise: String,
    pub real_name: String,
    pub burns: String,
    pub time: String,
    pub best_for: String,
    /// What a ship needs to be offered it.
    pub needs: String,
}

/// What matters to the person: the most g, the share of the tank, the risk
/// accepted, the date to be there by. All optional.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Dials {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub push_g: Option<f64>,
    /// Share of the tank (0 to 1) this trip may use.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fuel_share: Option<f64>,
    /// safe, some or any.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub risk: Option<String>,
    /// Be there by, universe seconds.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub by_s: Option<f64>,
}

#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Facts {
    pub burns: String,
    pub time: String,
    pub best_for: String,
    pub why: String,
}

#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Hardest {
    pub g: f64,
    pub for_s: f64,
    pub what: String,
}

#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Risk {
    /// safe, some, high, deadly.
    pub level: String,
    pub worst: String,
}

/// A fly-past: the closest distance from the world's centre and the speed there.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Pass {
    pub closest_m: f64,
    pub speed_m_s: f64,
}

#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Span {
    /// wait, burn, coast, air.
    pub kind: String,
    pub from_s: f64,
    pub to_s: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub g: Option<f64>,
}

#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct StripHazard {
    pub at_s: f64,
    pub kind: String,
    pub text: String,
}

/// The course along time: spans, hazards where they fall, the tank's share left.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Strip {
    pub spans: Vec<Span>,
    pub hazards: Vec<StripHazard>,
    /// [universe seconds, share of a full tank].
    pub fuel_left: Vec<[f64; 2]>,
}

/// Where the two ends are for the path picture, in the star's frame (as `track`).
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Ends {
    pub from_at_leave_m: V3,
    pub to_at_leave_m: V3,
    pub to_at_arrive_m: V3,
}

/// One row of the offer.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Row {
    pub family: String,
    pub plain: String,
    pub real_name: String,
    pub facts: Facts,
    pub offered: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub needs: Option<String>,
    /// Index into the plan's candidates: its track, and what `solve_flight` flies.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub candidate: Option<usize>,
    pub leaves_s: f64,
    pub time_s: f64,
    /// Share of a full tank the trip uses.
    pub fuel_share: f64,
    pub dv_m_s: f64,
    pub hardest: Hardest,
    pub risk: Risk,
    pub breaks: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pass: Option<Pass>,
    /// Time in free fall on the flight, and under thrust.
    pub weightless_s: f64,
    pub thrust_s: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ends: Option<Ends>,
    pub strip: Strip,
    /// Notes that change what the row means (an aim not yet priced).
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub notes: Vec<String>,
}

#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct PushMark {
    pub g: f64,
    pub words: String,
    /// The slider is red from here up.
    pub red: bool,
}

/// The flight computer's answer beside the plan.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Offer {
    pub aim: Aim,
    pub dials: Dials,
    pub courses: Vec<Row>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub recommended: Option<usize>,
    pub decided_by: String,
    pub push_marks: Vec<PushMark>,
    pub push_max_g: f64,
    pub off_slider: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub why_no_delay: Option<String>,
}

/// A span of time in plain words.
pub fn span_words(t_s: f64) -> String {
    let d = t_s / DAY;
    if d < 1.0 {
        let h = t_s / 3600.0;
        if h < 1.0 {
            format!("{:.0} minutes", (t_s / 60.0).max(1.0))
        } else {
            format!("{h:.0} hours")
        }
    } else if d < 60.0 {
        format!("{d:.0} days")
    } else if d < 730.0 {
        format!("{:.0} months", d / 30.44)
    } else {
        format!("{:.1} years", d / 365.25)
    }
}

fn risk_rank(level: &str) -> u8 {
    match level {
        "safe" => 0,
        "some" => 1,
        "high" => 2,
        _ => 3,
    }
}

fn crewed(ship: &Ship) -> bool {
    ship.crew != Some(0)
}

fn tank(ship: &Ship) -> f64 {
    (ship.wet_t - ship.dry_t).max(0.0)
}

/// The share of the usable Δv that spending `share` of a full tank gives.
fn dv_fraction(ship: &Ship, share: f64) -> f64 {
    let usable = ship.usable_dv_m_s();
    let ve = ship.exhaust_km_s * 1000.0;
    if !usable.is_finite() || usable <= 0.0 || ve <= 0.0 {
        return 1.0;
    }
    let m0 = ship.dry_t + ship.propellant();
    let spend = (share.clamp(0.0, 1.0) * tank(ship)).min(ship.propellant());
    let dv = ve * m::ln(m0 / (m0 - spend).max(ship.dry_t.max(1e-9)));
    (dv / usable).clamp(0.0, 1.0)
}

/// The family a candidate belongs to, before the choice of one row per family.
fn is_torch_coast(c: &Course) -> bool {
    c.burns.iter().any(|b| b.what.starts_with("coast at"))
}

struct Ctx<'a> {
    s: &'a NavSettings,
    sys: &'a NavSystem,
    req: &'a RouteRequest,
    ship: &'a Ship,
    to: &'a Endpoint,
    t0: f64,
    aim: Aim,
    dials: &'a Dials,
    push: f64,
}

impl Ctx<'_> {
    fn family(&self, id: &str) -> Family {
        self.s
            .computer
            .families
            .get(id)
            .cloned()
            .unwrap_or_else(|| Family {
                plain: id.replace('_', " "),
                real_name: id.replace('_', " "),
                ..Family::default()
            })
    }

    fn to_body(&self) -> Option<&crate::NavBody> {
        match self.to {
            Endpoint::Body(a) => self.sys.body(a),
            Endpoint::State { .. } => None,
        }
    }

    fn ends(&self, leave: f64, arrive: f64) -> Ends {
        Ends {
            from_at_leave_m: end_state(self.sys, &self.req.from, self.t0, leave).0,
            to_at_leave_m: end_state(self.sys, self.to, self.t0, leave).0,
            to_at_arrive_m: end_state(self.sys, self.to, self.t0, arrive).0,
        }
    }

    fn risk(&self, c: &Course) -> Risk {
        let level = self
            .s
            .computer
            .risk_of
            .get(&c.difficulty.label)
            .cloned()
            .unwrap_or_else(|| "some".into());
        let worst = c
            .difficulty
            .reasons
            .first()
            .cloned()
            .or_else(|| c.hazards.first().map(|h| h.text.clone()))
            .unwrap_or_else(|| "nothing stands out".into());
        Risk { level, worst }
    }

    /// A row from one candidate, read through the aim. `air` swaps the
    /// arrival burn for a pass through the air (Aerocapture).
    fn row(&self, family: &str, ci: usize, c: &Course, air: bool) -> Row {
        let f = self.family(family);
        let torch = c.kind == "torch";
        let coasting = c.kind == "hohmann" || c.kind == "lambert" || c.kind == "flyby";
        let tb = self.to_body();
        let mut burns = c.burns.clone();
        let mut dv = c.dv_m_s;
        let mut arrive = c.arrive_s;
        let mut notes = vec![];
        let mut pass = None;
        let mut air_at = None;
        let parking_r = tb.map(|b| self.s.parking_radii * b.radius_m);
        // The arrival burn of a coast: the last short burn.
        let capture = if coasting {
            end_burn(self.s, tb, c.arrive_v_inf_m_s)
        } else {
            0.0
        };
        if air && coasting {
            dv = (dv - capture).max(0.0);
            burns.pop();
            air_at = Some(arrive);
            notes.push("solve_flight flies the arrival as a capture burn until passes through the air are pieces".into());
        }
        match self.aim {
            Aim::FlyPast if coasting && !air => {
                dv = (dv - capture).max(0.0);
                burns.pop();
                if let (Some(b), Some(r)) = (tb, parking_r) {
                    let v = m::sqrt(
                        c.arrive_v_inf_m_s * c.arrive_v_inf_m_s + 2.0 * b.mu() / r.max(1.0),
                    );
                    pass = Some(Pass {
                        closest_m: r,
                        speed_m_s: v,
                    });
                }
            }
            Aim::FlyPast if torch => {
                // No turnover: accelerate, then coast past at the cruise speed.
                let acc = burns.iter().find(|b| b.what == "accelerate").cloned();
                let cruise = burns
                    .iter()
                    .find(|b| b.what.starts_with("coast at"))
                    .map_or(0.0, |b| b.duration_s);
                if let Some(a) = acc {
                    let vc = c.peak_g * G0 * a.duration_s;
                    let d = vc * a.duration_s + vc * cruise;
                    let t = a.duration_s + (d - 0.5 * vc * a.duration_s) / vc.max(1e-9);
                    let vrel: f64 = burns
                        .iter()
                        .filter(|b| b.what.starts_with("match"))
                        .map(|b| b.dv_m_s)
                        .sum();
                    let brake: f64 = burns
                        .iter()
                        .filter(|b| b.what == "turn over and brake" || b.what.starts_with("match"))
                        .map(|b| b.dv_m_s)
                        .sum();
                    dv = (dv - brake).max(0.0);
                    burns.retain(|b| b.what == "accelerate");
                    if t > a.duration_s {
                        burns.push(crate::Burn {
                            at_s: a.duration_s,
                            dv_m_s: 0.0,
                            duration_s: t - a.duration_s,
                            what: format!("coast past at {:.0} km/s", vc / 1000.0),
                        });
                    }
                    arrive = c.depart_s + t;
                    pass = Some(Pass {
                        closest_m: parking_r.unwrap_or(0.0),
                        speed_m_s: vc + vrel,
                    });
                    notes.push("passes without the turnover; the target's own motion over the shorter flight is not solved again, and the passing speed is at most the figure given".into());
                } else {
                    notes.push(
                        "from a drift it brakes to the world's speed: flown as a hold".into(),
                    );
                }
            }
            Aim::FlyPast => {
                notes.push("a slow spiral ends matched with the world: flown as a hold".into())
            }
            Aim::Dock => notes.push(
                "docking reach and attitude are not checked yet: priced as holding beside the port"
                    .into(),
            ),
            _ => {}
        }
        // Fuel along the way.
        let full = tank(self.ship);
        let mut ship = self.ship.clone();
        let share = |x: f64| if full > 0.0 { x / full } else { 0.0 };
        let mut fuel_left = vec![[c.depart_s, share(ship.propellant())]];
        let mut spans = vec![];
        if c.depart_s > self.t0 + 1.0 {
            spans.push(Span {
                kind: "wait".into(),
                from_s: self.t0,
                to_s: c.depart_s,
                g: None,
            });
        }
        let mut hardest = Hardest {
            g: 0.0,
            for_s: 0.0,
            what: "no burn".into(),
        };
        let mut thrust_s = 0.0;
        let mut at = c.depart_s;
        let mut sorted = burns.clone();
        sorted.order_by(|a, b| a.at_s.total_cmp(&b.at_s));
        for b in &sorted {
            let from = c.depart_s + b.at_s;
            if from > at + 1.0 {
                spans.push(Span {
                    kind: "coast".into(),
                    from_s: at,
                    to_s: from,
                    g: None,
                });
            }
            let to = from + b.duration_s.max(0.0);
            if b.dv_m_s > 0.0 {
                // A torch or a spiral pushes at the drive's figure the course was charted at.
                let g = if torch || c.kind == "spiral" {
                    c.peak_g
                } else if b.duration_s > 0.0 {
                    b.dv_m_s / b.duration_s / G0
                } else {
                    self.push
                };
                spans.push(Span {
                    kind: "burn".into(),
                    from_s: from,
                    to_s: to,
                    g: Some(g),
                });
                thrust_s += b.duration_s.max(0.0);
                if g > hardest.g + 1e-9 || (g >= hardest.g - 1e-9 && b.duration_s > hardest.for_s) {
                    hardest = Hardest {
                        g,
                        for_s: b.duration_s,
                        what: b.what.clone(),
                    };
                }
                let used = ship.propellant_for(b.dv_m_s).min(ship.propellant());
                ship.propellant_t = Some(ship.propellant() - used);
                fuel_left.push([to, share(ship.propellant())]);
            } else {
                spans.push(Span {
                    kind: "coast".into(),
                    from_s: from,
                    to_s: to,
                    g: None,
                });
            }
            at = at.max(to);
        }
        if arrive > at + 1.0 {
            spans.push(Span {
                kind: "coast".into(),
                from_s: at,
                to_s: arrive,
                g: None,
            });
        }
        if let Some(t) = air_at {
            spans.push(Span {
                kind: "air".into(),
                from_s: t,
                to_s: t,
                g: None,
            });
        }
        // The landing, where that is the aim.
        let mut breaks = vec![];
        if self.aim == Aim::Land {
            match tb {
                None => breaks.push("no ground to land on at a point in space".into()),
                Some(b) => {
                    let v_inf = if torch { 0.0 } else { c.arrive_v_inf_m_s };
                    let w = at_world(
                        &self.s.entry,
                        &self.s.descent,
                        &ship,
                        b,
                        b.air.as_ref(),
                        v_inf,
                        "arriving on this course".into(),
                    );
                    match best_landing(&w.checks) {
                        Some(k) if k.verdict == "safe" || k.verdict == "risky" => {
                            if k.id == "powered-landing" {
                                let used = k.figures.get("propellant_t").copied().unwrap_or(0.0);
                                ship.propellant_t = Some((ship.propellant() - used).max(0.0));
                                fuel_left.push([arrive, share(ship.propellant())]);
                            }
                            if k.verdict == "risky" {
                                notes.push(format!("lands at a risk: {}", reason(k)));
                            }
                        }
                        Some(k) => breaks.push(format!("cannot land at {}: {}", b.name, reason(k))),
                        None => breaks.push(format!("cannot land at {}: no way down", b.name)),
                    }
                }
            }
        }
        let used = (self.ship.propellant() - ship.propellant()).max(0.0);
        let fuel_share = share(used);
        let mut risk = self.risk(c);
        let time_s = (arrive - c.depart_s).max(0.0);
        // What it breaks: the crew, the frame, the dials.
        if crewed(self.ship) && hardest.g > self.ship.g_limit + 1e-9 && hardest.for_s >= 600.0 {
            breaks.push(format!(
                "needs {:.2} g for {}: over this crew's {:.2} g limit",
                hardest.g,
                span_words(hardest.for_s),
                self.ship.g_limit
            ));
        }
        if let Some(sg) = self.ship.structure_g {
            if hardest.g > sg + 1e-9 {
                breaks.push(format!(
                    "needs {:.2} g: past the frame's {:.2} g limit, the structure gives way first",
                    hardest.g, sg
                ));
                risk = Risk {
                    level: "deadly".into(),
                    worst: format!("past the frame's {sg:.2} g limit"),
                };
            }
        }
        if let Some(f) = self.dials.fuel_share {
            if fuel_share > f + 1e-9 {
                breaks.push(format!(
                    "uses {:.0}% of the tank: over the {:.0}% allowed",
                    100.0 * fuel_share,
                    100.0 * f
                ));
            }
        }
        if let Some(by) = self.dials.by_s {
            if arrive > by + 1.0 {
                breaks.push(format!(
                    "arrives {} after the date wished",
                    span_words(arrive - by)
                ));
            }
        }
        if let Some(r) = self.dials.risk.as_deref() {
            let most = match r {
                "safe" => 0,
                "some" => 1,
                _ => 3,
            };
            if risk_rank(&risk.level) > most {
                breaks.push(format!(
                    "{} risk ({}): above the risk accepted",
                    risk.level, risk.worst
                ));
            }
        }
        let fill = |t: &str| {
            t.replace("{wait}", &span_words(c.depart_s - self.t0))
                .replace("{days}", &span_words(time_s))
                .replace("{g}", &format!("{:.2}", c.peak_g))
                .replace(
                    "{world}",
                    &tb.map_or("the destination".into(), |b| b.name.clone()),
                )
                .replace(
                    "{via}",
                    &c.via.as_ref().map_or("a world".into(), |v| v.name.clone()),
                )
                .replace(
                    "{push}",
                    &c.via
                        .as_ref()
                        .map_or(String::new(), |v| format!("{:.2} km/s", v.dv_m_s / 1000.0)),
                )
                .replace(
                    "{speed}",
                    &c.burns
                        .iter()
                        .find(|b| b.what.starts_with("coast at"))
                        .map_or(String::new(), |b| {
                            b.what.trim_start_matches("coast at ").into()
                        }),
                )
        };
        let plain = if family == "cheapest" && c.depart_s <= self.t0 + self.same_departure() {
            fill(&f.plain_now)
        } else if (torch && is_torch_coast(c)
            || c.via.as_ref().is_some_and(|v| v.dv_m_s > 0.05 * c.dv_m_s))
            && !f.plain_cruise.is_empty()
        {
            fill(&f.plain_cruise)
        } else {
            fill(&f.plain)
        };
        Row {
            family: family.into(),
            plain,
            real_name: f.real_name.clone(),
            facts: Facts {
                burns: f.burns.clone(),
                time: f.time.clone(),
                best_for: f.best_for.clone(),
                why: c.why.first().cloned().unwrap_or_default(),
            },
            offered: true,
            needs: None,
            candidate: Some(ci),
            leaves_s: c.depart_s,
            time_s,
            fuel_share,
            dv_m_s: dv,
            hardest,
            risk,
            breaks,
            pass,
            weightless_s: (time_s - thrust_s).max(0.0),
            thrust_s,
            ends: Some(self.ends(c.depart_s, arrive)),
            strip: Strip {
                spans,
                hazards: c
                    .hazards
                    .iter()
                    .filter_map(|h| {
                        h.at_s.map(|t| StripHazard {
                            at_s: c.depart_s + t,
                            kind: h.kind.clone(),
                            text: h.text.clone(),
                        })
                    })
                    .collect(),
                fuel_left,
            },
            notes,
        }
    }

    /// A row for a family the ship is not offered, with what it would need.
    fn refused(&self, family: &str, needs: String) -> Row {
        let f = self.family(family);
        Row {
            family: family.into(),
            plain: f
                .plain
                .replace("{wait}", "a while")
                .replace("{days}", "a while")
                .replace("{speed}", "cruising speed")
                .replace("{g}", "the crew's limit in")
                .replace("{gain}", "a better alignment")
                .replace(
                    "{world}",
                    &self
                        .to_body()
                        .map_or("the destination".into(), |b| b.name.clone()),
                ),
            real_name: f.real_name.clone(),
            facts: Facts {
                burns: f.burns.clone(),
                time: f.time.clone(),
                best_for: f.best_for.clone(),
                why: needs.clone(),
            },
            offered: false,
            needs: Some(needs),
            candidate: None,
            leaves_s: self.t0,
            time_s: 0.0,
            fuel_share: 0.0,
            dv_m_s: 0.0,
            hardest: Hardest {
                g: 0.0,
                for_s: 0.0,
                what: "not charted".into(),
            },
            risk: Risk {
                level: "safe".into(),
                worst: "not charted".into(),
            },
            breaks: vec![],
            pass: None,
            weightless_s: 0.0,
            thrust_s: 0.0,
            ends: None,
            strip: Strip {
                spans: vec![],
                hazards: vec![],
                fuel_left: vec![],
            },
            notes: vec![],
        }
    }

    fn same_departure(&self) -> f64 {
        self.s.computer.same_departure_days.max(0.0) * DAY
    }
}

/// The slider's marks from the ship and its crew, its end, and the limits it cannot reach.
fn push_marks(ship: &Ship) -> (Vec<PushMark>, f64, Vec<String>) {
    let now = ship.accel_g.max(0.0);
    let m_now = ship.dry_t + ship.propellant();
    let mut marks = vec![];
    let mut off = vec![];
    let mut put = |g: f64, words: String, red: bool, marks: &mut Vec<PushMark>| {
        if g <= now + 1e-9 {
            marks.push(PushMark { g, words, red });
        } else {
            off.push(format!(
                "{words} ({g:.2} g) is beyond this engine's {now:.2} g: only a pass through the air pushes that hard"
            ));
        }
    };
    if crewed(ship) {
        put(1.0, "home gravity".into(), false, &mut marks);
        put(
            ship.g_limit,
            "this crew's limit for hours or more".into(),
            false,
            &mut marks,
        );
    }
    if let Some(sg) = ship.structure_g {
        put(
            sg,
            "the frame's limit: past here the structure gives way first".into(),
            true,
            &mut marks,
        );
    }
    if ship.wet_t > 0.0 && m_now > 0.0 && ship.wet_t > m_now * (1.0 + 1e-6) {
        marks.push(PushMark {
            g: now * m_now / ship.wet_t,
            words: "the engine's most at full tanks".into(),
            red: false,
        });
    }
    marks.push(PushMark {
        g: now,
        words: "the engine's most now".into(),
        red: false,
    });
    if ship.dry_t > 0.0 && m_now > ship.dry_t * (1.0 + 1e-6) {
        off.push(format!(
            "as the tanks empty the same engine reaches {:.2} g",
            now * m_now / ship.dry_t
        ));
    }
    marks.order_by(|a, b| a.g.total_cmp(&b.g).then(a.words.cmp(&b.words)));
    (marks, now, off)
}

/// Chart the offer: NAV's plan for `req` through the dials and the aim, with
/// the flight computer's rows beside it.
pub fn chart(
    s: &NavSettings,
    sys: &NavSystem,
    req: &RouteRequest,
    aim: Aim,
    dials: &Dials,
) -> Result<(RoutePlan, Offer), String> {
    let (main, crew_idx) = charted(s, sys, req, dials)?;
    let o = offer(s, sys, req, &main, crew_idx, aim, dials);
    Ok((main, o))
}

/// One plan read for several aims (the place picker prices each kind of
/// arrival on the same courses).
pub fn chart_aims(
    s: &NavSettings,
    sys: &NavSystem,
    req: &RouteRequest,
    aims: &[Aim],
    dials: &Dials,
) -> Result<(RoutePlan, Vec<Offer>), String> {
    let (main, crew_idx) = charted(s, sys, req, dials)?;
    let offers = aims
        .iter()
        .map(|&a| offer(s, sys, req, &main, crew_idx, a, dials))
        .collect();
    Ok((main, offers))
}

/// NAV's plan through the dials, and the crew-limit course appended where the
/// push is past the crew.
fn charted(
    s: &NavSettings,
    sys: &NavSystem,
    req: &RouteRequest,
    dials: &Dials,
) -> Result<(RoutePlan, Option<usize>), String> {
    req.to
        .as_ref()
        .ok_or("the flight computer needs a destination")?;
    let ship = &req.ship;
    let engine = ship.accel_g.max(0.0);
    let push = match dials.push_g {
        Some(p) if p > 0.0 => p.min(engine),
        _ => engine,
    };
    let mut s2 = s.clone();
    if let Some(f) = dials.fuel_share {
        let fr = dv_fraction(ship, f);
        s2.torch_fractions = if (fr - 1.0).abs() < 1e-9 {
            vec![1.0]
        } else {
            vec![1.0, fr]
        };
    }
    let mut r2 = req.clone();
    r2.ship.accel_g = push;
    r2.flybys = true;
    let mut main = plan(&s2, sys, &r2)?;
    main.ship = ship.clone();
    // The hard burn at the crew's limit, where the push is past it.
    let crew_idx = if ship.sustained && crewed(ship) && ship.g_limit > 0.0 && ship.g_limit < push {
        let mut r3 = r2.clone();
        r3.ship.accel_g = ship.g_limit;
        let mut s3 = s2.clone();
        s3.torch_fractions = vec![1.0];
        plan(&s3, sys, &r3).ok().and_then(|p| {
            p.candidates
                .into_iter()
                .filter(|c| c.kind == "torch")
                .min_by(|a, b| a.days.total_cmp(&b.days))
                .map(|mut c| {
                    c.id = "torch-crew".into();
                    main.candidates.push(c);
                    main.candidates.len() - 1
                })
        })
    } else {
        None
    };
    Ok((main, crew_idx))
}

/// The flight computer's rows for one aim on a charted plan.
fn offer(
    s: &NavSettings,
    sys: &NavSystem,
    req: &RouteRequest,
    main: &RoutePlan,
    crew_idx: Option<usize>,
    aim: Aim,
    dials: &Dials,
) -> Offer {
    let to = req.to.as_ref().expect("charted checks the destination");
    let t0 = req.depart_s.unwrap_or(sys.t0_s);
    let ship = &req.ship;
    let push = match dials.push_g {
        Some(p) if p > 0.0 => p.min(ship.accel_g.max(0.0)),
        _ => ship.accel_g.max(0.0),
    };
    let cx = Ctx {
        s,
        sys,
        req,
        ship,
        to,
        t0,
        aim,
        dials,
        push,
    };
    let same = cx.same_departure();
    let margin = s.computer.delay_margin.max(0.0);
    let cands = &main.candidates;
    let pick = |f: &dyn Fn(&Course) -> bool, key: &dyn Fn(&Course) -> f64| -> Option<usize> {
        cands
            .iter()
            .enumerate()
            .filter(|(i, c)| Some(*i) != crew_idx && f(c))
            .min_by(|a, b| key(a.1).total_cmp(&key(b.1)).then(a.1.id.cmp(&b.1.id)))
            .map(|(i, _)| i)
    };
    // The cheapest row flies the cheapest real arc on the grid, which meets the
    // target where it will be; the ideal Hohmann ellipse ends where the target
    // would be only at the right phase, so it is the fallback when no arc is found.
    let hohmann = cands
        .iter()
        .position(|c| c.id == "lambert-fuel")
        .filter(|&i| Some(i) != crew_idx)
        .or_else(|| pick(&|c| c.kind == "hohmann", &|c| c.dv_m_s));
    let leaves_now = |i: usize| cands[i].depart_s <= t0 + same;
    let cheapest_now = hohmann.filter(|&h| cands[h].kind == "lambert" && leaves_now(h));
    // When the cheapest arc already leaves now there is no separate "cheapest now" row.
    let now_arc = if cheapest_now.is_some() {
        None
    } else {
        pick(&|c| c.kind == "lambert" && c.depart_s <= t0 + same, &|c| {
            c.dv_m_s
        })
    };
    let now_base = now_arc.or(cheapest_now);
    let fast_arc = pick(&|c| c.kind == "lambert" && c.depart_s <= t0 + same, &|c| {
        c.days
    })
    .filter(|&i| {
        now_base.is_some_and(|n| n != i && cands[i].days < cands[n].days * (1.0 - margin))
    });
    let later = pick(
        &|c| {
            c.kind == "lambert"
                && c.depart_s > t0 + same
                && hohmann.is_none_or(|h| cands[h].id != c.id)
        },
        &|c| c.dv_m_s,
    );
    let mut why_no_delay = None;
    let delay = later.filter(|&i| {
        let c = &cands[i];
        if hohmann.is_some_and(|h| (cands[h].depart_s - c.depart_s).abs() <= same) {
            return false;
        }
        match now_base {
            Some(n) => {
                let r = &cands[n];
                c.dv_m_s < r.dv_m_s * (1.0 - margin)
                    || c.arrive_s < r.arrive_s - margin * (r.arrive_s - r.depart_s)
            }
            None => hohmann.is_none_or(|h| {
                let r = &cands[h];
                c.dv_m_s < r.dv_m_s * (1.0 - margin)
                    || c.arrive_s < r.arrive_s - margin * (r.arrive_s - r.depart_s)
            }),
        }
    });
    if delay.is_none() {
        why_no_delay = Some(format!(
            "waiting buys nothing in the window searched: no later departure arrives sooner or uses less fuel by more than {:.0}%",
            100.0 * margin
        ));
    }
    // The hard burn is the fastest torch flight (on the whole tank it may still
    // cruise for a while); the steady push is a cheaper one with a long coast.
    let hard = pick(&|c| c.kind == "torch", &|c| c.days);
    let steady = match dials.fuel_share {
        Some(f) => pick(
            &|c| {
                c.kind == "torch"
                    && is_torch_coast(c)
                    && Some(c.id.as_str()) != hard.map(|h| cands[h].id.as_str())
            },
            &|c| (ship.propellant_for(c.dv_m_s) / tank(ship).max(1e-9) - f).abs(),
        ),
        None => pick(
            &|c| {
                c.kind == "torch"
                    && is_torch_coast(c)
                    && Some(c.id.as_str()) != hard.map(|h| cands[h].id.as_str())
            },
            &|c| c.dv_m_s,
        ),
    };
    let spiral = pick(&|c| c.kind == "spiral", &|c| c.days);
    // A slingshot is offered where it helps: less Δv than the best direct coast.
    let direct_dv = [hohmann, now_arc, later]
        .into_iter()
        .flatten()
        .map(|i| cands[i].dv_m_s)
        .fold(f64::INFINITY, f64::min);
    let sling = pick(&|c| c.kind == "flyby", &|c| c.dv_m_s)
        .filter(|&i| cands[i].dv_m_s < direct_dv * (1.0 - margin));
    let refused_why = |prefix: &str| -> Option<String> {
        main.refused
            .iter()
            .find(|r| r.kind.starts_with(prefix))
            .map(|r| r.why.clone())
    };
    let mut rows: Vec<Row> = vec![];
    let add =
        |rows: &mut Vec<Row>, fam: &str, idx: Option<usize>, needs: Option<String>, air: bool| {
            match idx {
                Some(i) => rows.push(cx.row(fam, i, &cands[i], air)),
                None => {
                    if let Some(n) = needs {
                        rows.push(cx.refused(fam, n));
                    }
                }
            }
        };
    let kick_needs = refused_why("hohmann").or_else(|| refused_why("lambert"));
    add(&mut rows, "cheapest", hohmann, kick_needs.clone(), false);
    if let Some(i) = delay {
        let c = &cands[i];
        let mut r = cx.row("delay", i, c, false);
        if let Some(n) = now_base.or(hohmann) {
            let rn = &cands[n];
            let sooner = rn.arrive_s - c.arrive_s;
            let fuel = c.dv_m_s / rn.dv_m_s.max(1e-9);
            let when = if sooner > DAY {
                format!("arrive {} sooner", span_words(sooner))
            } else if sooner < -DAY {
                format!("arrive {} later", span_words(-sooner))
            } else {
                "about the same arrival".into()
            };
            r.plain = r.plain.replace(
                "{gain}",
                &format!("{when} on {:.0}% of the Δv", 100.0 * fuel),
            );
        } else {
            r.plain = r
                .plain
                .replace("{gain}", "the first course this ship can fly");
        }
        rows.push(r);
    }
    let now_needs = kick_needs.filter(|_| cheapest_now.is_none()).or_else(|| {
        (cheapest_now.is_none() && (hohmann.is_some() || later.is_some()))
            .then(|| "no coast leaving now was found within this ship's fuel".to_string())
    });
    add(&mut rows, "cheapest_now", now_arc, now_needs, false);
    add(&mut rows, "faster_arc", fast_arc, None, false);
    add(&mut rows, "slingshot", sling, None, false);
    // Brake in the air: the cheapest coast with its arrival burn swapped for a pass.
    if matches!(aim, Aim::Hold | Aim::Land) {
        if let Some(b) = cx
            .to_body()
            .filter(|b| b.air.as_ref().is_some_and(|a| a.pressure_pa > 0.0))
        {
            let base = [hohmann, now_arc]
                .into_iter()
                .flatten()
                .min_by(|&x, &y| cands[x].dv_m_s.total_cmp(&cands[y].dv_m_s));
            if let Some(i) = base {
                let c = &cands[i];
                let w = at_world(
                    &s.entry,
                    &s.descent,
                    ship,
                    b,
                    b.air.as_ref(),
                    c.arrive_v_inf_m_s,
                    "arriving on this course".into(),
                );
                match w.checks.iter().find(|k| k.id == "aerocapture") {
                    Some(k) if k.verdict == "safe" || k.verdict == "risky" => {
                        let mut r = cx.row("air_brake", i, c, true);
                        if k.verdict == "risky" {
                            r.notes.push(format!("the pass is risky: {}", reason(k)));
                            if risk_rank(&r.risk.level) < 1 {
                                r.risk = Risk {
                                    level: "some".into(),
                                    worst: reason(k),
                                };
                            }
                        }
                        rows.push(r);
                    }
                    Some(k) => {
                        let n = if ship.shield.is_none() {
                            "a heat shield: this ship has none".to_string()
                        } else {
                            k.would_pass.first().cloned().unwrap_or_else(|| reason(k))
                        };
                        rows.push(cx.refused("air_brake", n));
                    }
                    None => {}
                }
            }
        }
    }
    let torch_needs = if ship.sustained {
        refused_why("torch")
    } else {
        Some(cx.family("hard_burn").needs)
    };
    add(&mut rows, "steady_push", steady, torch_needs.clone(), false);
    add(&mut rows, "hard_burn", hard, torch_needs, false);
    add(&mut rows, "crew_limit", crew_idx, None, false);
    let spiral_needs = refused_why("spiral")
        .or_else(|| (spiral.is_none() && !ship.sustained).then(|| cx.family("spiral").needs));
    add(&mut rows, "spiral", spiral, spiral_needs, false);
    let pos = |f: &str| {
        s.computer
            .order
            .iter()
            .position(|o| o == f)
            .unwrap_or(usize::MAX)
    };
    rows.order_by_key(|r| pos(&r.family));
    // The recommendation: the most efficient course that is enough.
    let wishes = dials.fuel_share.is_some() || dials.by_s.is_some() || dials.risk.is_some();
    let ok: Vec<usize> = (0..rows.len())
        .filter(|&i| rows[i].offered && rows[i].breaks.is_empty())
        .collect();
    let cheapest_of = |set: &[usize]| -> Option<usize> {
        set.iter().copied().min_by(|&a, &b| {
            rows[a]
                .fuel_share
                .total_cmp(&rows[b].fuel_share)
                .then(rows[a].time_s.total_cmp(&rows[b].time_s))
        })
    };
    let offered: Vec<usize> = (0..rows.len()).filter(|&i| rows[i].offered).collect();
    let direct = ok
        .iter()
        .copied()
        .filter(|&i| rows[i].family == "hard_burn" || rows[i].family == "crew_limit")
        .min_by(|&a, &b| rows[a].time_s.total_cmp(&rows[b].time_s));
    let (recommended, decided_by) = if offered.is_empty() {
        (None, "no course this ship can fly to there".to_string())
    } else if !wishes && direct.is_some() {
        (
            direct,
            "no wish given: the direct burn, since the engine and fuel allow it".into(),
        )
    } else if let Some(best) = cheapest_of(&ok) {
        let overall = cheapest_of(&offered).expect("offered is not empty");
        let words = if !wishes {
            "no wish given: the cheapest course".to_string()
        } else if overall == best {
            "the cheapest course meets every wish".to_string()
        } else {
            let why = rows[overall].breaks.first().cloned().unwrap_or_default();
            let wish = if why.contains("date wished") {
                "the date to be there by"
            } else if why.contains("allowed") {
                "the fuel to spend"
            } else if why.contains("risk accepted") {
                "the risk accepted"
            } else {
                "the ship and crew's limits"
            };
            format!("{wish} decided it: the {} {why}", rows[overall].real_name)
        };
        (Some(best), words)
    } else {
        let best = offered.iter().copied().min_by(|&a, &b| {
            rows[a]
                .breaks
                .len()
                .cmp(&rows[b].breaks.len())
                .then(rows[a].fuel_share.total_cmp(&rows[b].fuel_share))
        });
        (
            best,
            "nothing meets every wish: this one breaks the fewest".into(),
        )
    };
    let (marks, max_g, off) = push_marks(ship);
    Offer {
        aim,
        dials: dials.clone(),
        courses: rows,
        recommended,
        decided_by,
        push_marks: marks,
        push_max_g: max_g,
        off_slider: off,
        why_no_delay,
    }
}

#[cfg(test)]
#[path = "computer_tests.rs"]
mod computer_tests;
