//! VG4: the shapes a world's land life takes to collect light (golden shot
//! plan, section 4). One generator, no list of Earth's plants: a stem holds
//! collectors up to a star, and the world's own numbers set the proportions.
//! A stand-in until 4.1 grows life properly (Alex, 19 Dec 2026: "the basic
//! plant shape, a means of collecting light, is going to be pretty
//! universal").
//!
//! - **Stem.** Thick enough not to buckle under its own weight (Greenhill
//!   1881, as McMahon 1973 applies it to trees: h = 0.792 (E / ρg)^⅓ d^⅔,
//!   times a safety share), and not to snap in the world's strong winds (the
//!   drag on the crown bends the base). Heavy worlds and thick air grow
//!   stout stems; light worlds grow wands.
//! - **Tiers.** Light enough to feed leaves in the shade of others stacks
//!   them (Horn 1971): tiers = ln(light / the least a leaf lives on) / k. A
//!   dim world's plants hold one flat layer. That is the most the light can
//!   feed; Givnish 2020 shows Horn's reason for using it all fails when growth
//!   per unit spent is what counts, and offers others (less water lost, less
//!   branch, less glare).
//! - **Crown.** A crown catches most when it is broad to a high sun and tall
//!   to a low one (Kuuluvainen 1992): height over width follows the
//!   cotangent of the noon sun's height. Kinds are spread over sun heights,
//!   so each latitude has its own.
//! - **Collectors.** Large where water is plentiful and small where it is
//!   not (Wright et al. 2017); they hang where their weight beats their
//!   stiffness.
//! - **Rotters.** Where the biosphere has decomposers on land, a few kinds
//!   are stalk and cap: they feed on what falls, so they do not chase light
//!   and carry colours of their own.
//! - **Body plans.** Branches with small leaves are one answer. A world less
//!   like Earth grows others that hold as much to the light (Alex, 25 Dec
//!   2026: "crazy sizes/shaped leaves different symmetries"): great sails,
//!   fans, spirals, dishes, globes, hoops and ribbons. A lineage keeps its
//!   own symmetry on every kind, as Earth's keep theirs.
//!
//! What this gives is statistics: which kinds there are, their proportions
//! and where each does best. The particular plant is drawn by the renderer
//! from the place's own hash, as a rock is.

use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_core::{Address, Draws, Seed, Stream};
use std::collections::BTreeMap;

/// Settings (`provides.other.life_plants`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct PlantParams {
    /// Kinds of each part of the stand.
    pub tall_kinds: u32,
    pub bush_kinds: u32,
    pub ground_kinds: u32,
    pub fungal_kinds: u32,
    /// Photons per m² and second (400 to 700 nm on Earth) a shaded leaf can
    /// just live on, and how fast light fades per leaf layer.
    pub least_light_m2_s: f64,
    pub fade_per_layer: f64,
    pub tiers_max: f64,
    /// Collector length in the driest and wettest places plants grow, m.
    pub leaf_dry_m: f64,
    pub leaf_wet_m: f64,
    /// Collector length at which it hangs under Earth's gravity, m.
    pub droop_m: f64,
    /// Share of the stand the rarer second colour takes, and the rotters'.
    pub second_share: f64,
    pub fungal_share: f64,
    /// How unlike Earth a world must be before any kind leaves branches
    /// behind, and how far strange kinds run in height and width (as a
    /// natural logarithm, either way).
    pub strange_from: f64,
    pub strange_spread: f64,
    /// How many body plans a world's strange kinds share.
    pub strange_plans: u32,
    /// The thicker growths a world may be set to, by name.
    #[serde(default)]
    pub growths: BTreeMap<String, Growth>,
    #[serde(default)]
    pub sources: Vec<String>,
}

impl PlantParams {
    pub fn from_packs(stack: &[sse_pack::PackManifest]) -> Result<Self, String> {
        let v = stack
            .iter()
            .rev()
            .find_map(|p| p.provides.other.get("life_plants"))
            .ok_or("no pack provides life_plants")?;
        serde_json::to_value(v)
            .and_then(serde_json::from_value)
            .map_err(|e| format!("life_plants: {e}"))
    }
}

/// How a world set to grow thicker than its climate feeds is packed (VG7;
/// Alex, 25 Dec 2026: "SUPER dense", "not see the ground", "maybe larger
/// leaves"). A maker's choice, not physics (fudge VG7-thick-growth).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Growth {
    /// Stands laid over each other: cover c becomes 1 - (1 - c)^stands, so
    /// bare ground stays bare and nothing passes a full cover.
    pub stands: u32,
    /// How many times bigger the low plants are, and how many times as far
    /// apart.
    pub leaf: f64,
    pub apart: f64,
    /// Share of the low cover's ground its bushes take.
    pub bushes: f64,
    /// Share of their light the plants leave on the ground under them.
    pub floor: f64,
    /// What is left of the share of thin blades, which hide little.
    pub blades: f64,
}

impl Growth {
    /// Cover `c` under this many stands.
    pub fn over(&self, c: f64) -> f64 {
        1.0 - (0..self.stands).fold(1.0, |open, _| open * (1.0 - c.clamp(0.0, 1.0)))
    }
}

/// What a world's record says of its plants, over what its physics would
/// give (Alex, 25 Dec 2026: "let the player tune the vegetation type there").
#[derive(Clone, PartialEq, Debug, Default)]
pub struct Chosen {
    /// `life.plants.growth`: one of the settings' `growths`.
    pub growth: Option<String>,
    /// `life.plants.shapes`: `branches` and `PLANS`, by commas.
    pub shapes: Option<String>,
}

impl Chosen {
    pub fn growth_in<'a>(&self, p: &'a PlantParams) -> Option<(&str, &'a Growth)> {
        let id = self.growth.as_deref()?;
        Some((id, p.growths.get(id)?))
    }

    /// The body plans named, in the order named, once each; `branches` too.
    fn plans(&self) -> Vec<&'static str> {
        let mut out = vec![];
        for s in self.shapes.as_deref().unwrap_or("").split(',') {
            let known = PLANS.iter().chain([&"branches"]).find(|p| **p == s.trim());
            if let Some(p) = known.filter(|p| !out.contains(*p)) {
                out.push(*p);
            }
        }
        out
    }
}

/// What the generator reads of a world.
#[derive(Clone, PartialEq, Debug)]
pub struct PlantWorld {
    pub gravity_m_s2: f64,
    pub air_kg_m3: f64,
    /// Mean wind over land, m/s.
    pub wind_m_s: f64,
    /// Photons reaching the ground at noon, per m² and second.
    pub photons_m2_s: f64,
    /// Red photons (600 to 700 nm) over blue (400 to 500 nm) there.
    pub redness: f64,
    /// The tallest canopy the climate feeds anywhere, m.
    pub canopy_m: f64,
    /// The star keeps one place in the sky.
    pub locked: bool,
    pub fungi: bool,
}

/// One kind of plant.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct PlantKind {
    pub id: String,
    /// `tall`, `bush`, `ground` or `fungal`.
    pub part: String,
    /// A plain name for the shape, never a species'.
    pub form: String,
    /// Which lineage's colour it wears: `flora`, `second` or `fungal`.
    pub colour: String,
    /// Full height over the local canopy's (tall and bush), or in metres.
    pub height: f64,
    pub height_m: f64,
    /// Stem diameter over height, at full height.
    pub stem: f64,
    /// Height of the lowest collectors over the whole.
    pub clear: f64,
    /// How it is built: `branches`, or one of `PLANS`.
    pub plan: String,
    /// How many times its shape repeats round the stem (2: one flat plane).
    pub fold: u32,
    /// Turns its parts make about the stem from foot to top.
    pub twist: f64,
    /// Lobes on the edge of each collector (0: a whole edge).
    pub lobes: u32,
    /// Crown width over height.
    pub width: f64,
    /// 0 a spire, 1 a dome, 2 a flat top.
    pub crown: f64,
    /// Layers of collectors.
    pub tiers: u32,
    /// Collector length, m, and width over length.
    pub leaf_m: f64,
    pub leaf_aspect: f64,
    /// 0 held out flat, 1 hanging.
    pub droop: f64,
    /// Lean from upright, degrees; toward the star where it never moves.
    pub lean_deg: f64,
    pub to_star: bool,
    /// Best noon sun height, degrees, and best moisture index, 0 to 1.
    pub sun_deg: f64,
    pub moist: f64,
    /// Share of its part of the stand where it does best.
    pub share: f64,
}

/// The body plans besides `branches`.
pub const PLANS: [&str; 7] = [
    "sails", "fan", "spiral", "dishes", "globes", "hoops", "ribbons",
];

/// 0 where a world is to a plant as Earth is, toward 1 where nothing is.
pub fn unlike_earth(w: &PlantWorld) -> Result<f64, String> {
    run(
        "sse.life.unlike_earth",
        &[
            w.gravity_m_s2.max(0.0),
            w.air_kg_m3.max(0.0),
            w.photons_m2_s.max(0.0),
            w.redness.max(0.0),
            f64::from(u8::from(w.locked)),
        ],
    )
}

fn run(id: &str, x: &[f64]) -> Result<f64, String> {
    Ok(sse_physics::run(id, x)?[0])
}

/// The stem a plant `h` tall with a crown `width_m` wide needs, m across: the
/// wider of what its weight and the wind ask.
pub fn stem_m(w: &PlantWorld, h: f64, width_m: f64, depth_m: f64) -> Result<f64, String> {
    run(
        "sse.life.stem_width",
        &[
            h,
            width_m,
            depth_m,
            w.gravity_m_s2.max(0.0),
            w.air_kg_m3.max(0.0),
            w.wind_m_s.max(0.0),
        ],
    )
}

/// A world's kinds; empty where it has no canopy and no ground cover to grow.
pub fn kinds(
    p: &PlantParams,
    w: &PlantWorld,
    chosen: &Chosen,
    seed: Seed,
    body: &Address,
) -> Result<Vec<PlantKind>, String> {
    let d = Draws::new(
        seed,
        body.clone(),
        Stream::new("life.plants.v1").map_err(|e| e.to_string())?,
    );
    let tiers = run(
        "sse.life.leaf_layers",
        &[
            w.photons_m2_s,
            p.least_light_m2_s.max(1.0),
            p.fade_per_layer.max(1.0e-6),
            p.tiers_max.max(1.0),
        ],
    )?;
    let g_rel = w.gravity_m_s2 / sse_physics::constant_or_base("g0").unwrap_or(f64::NAN);
    // The share of kinds that are strange, and what this world's share: a few
    // plans, and a symmetry for each lineage.
    let from = p.strange_from.clamp(0.0, 0.99);
    let mut strange = ((unlike_earth(w)? - from) / (1.0 - from)).clamp(0.0, 1.0);
    let theme = |k: u64| d.unit(7 * 4096 + k);
    let mut plans = PLANS.to_vec();
    for k in 0..plans.len() - 1 {
        let left = plans.len() - k;
        let j = k + ((theme(k as u64) * left as f64) as usize).min(left - 1);
        plans.swap(k, j);
    }
    plans.truncate(p.strange_plans.clamp(1, PLANS.len() as u32) as usize);
    // Shapes named for this world take the place of its own, evenly.
    let named = chosen.plans();
    if !named.is_empty() {
        let odd: Vec<_> = named.iter().copied().filter(|s| *s != "branches").collect();
        strange = odd.len() as f64 / named.len() as f64;
        if !odd.is_empty() {
            plans = odd;
        }
    }
    let blades = chosen.growth_in(p).map_or(1.0, |(_, g)| g.blades);
    let folds = [theme(20), theme(21)].map(|u| 3 + (u * u * 6.0) as u32);
    let mut out = vec![];
    let parts = [
        ("tall", p.tall_kinds, 0u64),
        ("bush", p.bush_kinds, 1),
        ("ground", p.ground_kinds, 2),
        ("fungal", if w.fungi { p.fungal_kinds } else { 0 }, 3),
    ];
    for (part, n, base) in parts {
        for i in 0..n {
            let u = |k: u64| d.unit(base * 4096 + u64::from(i) * 64 + k);
            let near = |k: u64, a: f64| 1.0 + a * (2.0 * u(k) - 1.0);
            // Kinds are spread evenly over sun height and moisture, then moved.
            let slot = (f64::from(i) + 0.2 + 0.6 * u(0)) / f64::from(n);
            let sun_deg = 15.0 + 75.0 * slot;
            let moist = (0.25 + 0.75 * ((f64::from(i) * 0.618 + u(1)) % 1.0)).clamp(0.0, 1.0);
            let sun = sun_deg.to_radians();
            // Height over width to the noon sun.
            let slim = run("sse.life.crown_slimness", &[sun])? * near(2, 0.25);
            let leaf = run(
                "sse.life.leaf_length",
                &[moist * near(3, 0.3), p.leaf_dry_m, p.leaf_wet_m],
            )?;
            let second = part != "fungal" && i > 0 && u(4) < 2.0 * p.second_share;
            // Spread over a part's kinds, so the share is met in each.
            let turn = theme(30 + base) + f64::from(i) / f64::from(n);
            let odd = part != "fungal" && turn % 1.0 < strange;
            let far = |k: u64| m::exp(p.strange_spread * (2.0 * u(k) - 1.0));
            let mut k = match part {
                "tall" | "bush" => {
                    let height = if part == "tall" {
                        0.75 + 0.5 * u(5)
                    } else {
                        0.05 + 0.1 * u(5)
                    } * if odd { far(20) } else { 1.0 };
                    let height_m = (height * w.canopy_m).max(0.3);
                    let clear = if part == "tall" {
                        // More of the stem is bare where the light comes from above.
                        (0.15 + 0.5 * slot * near(6, 0.3)).min(0.8)
                    } else {
                        0.05
                    };
                    let mut width = ((1.0 - clear) / slim.max(0.35)).clamp(0.15, 1.6);
                    if odd {
                        width = (width * far(21)).clamp(0.2, 2.5);
                    }
                    let t = m::round((tiers * near(7, 0.35)).max(1.0));
                    let crown = if t <= 1.5 {
                        2.0
                    } else {
                        (2.0 * slot * near(8, 0.4)).clamp(0.0, 2.0)
                    };
                    let stem =
                        stem_m(w, height_m, width * height_m, (1.0 - clear) * height_m)? / height_m;
                    PlantKind {
                        height,
                        height_m,
                        stem,
                        clear,
                        width,
                        crown,
                        tiers: t as u32,
                        leaf_aspect: 0.08 + 0.6 * u(9) * u(9),
                        lean_deg: 8.0 * u(10),
                        ..blank()
                    }
                }
                "ground" => {
                    let height_m = run(
                        "sse.life.low_height",
                        &[0.12 + 0.6 * u(5) * moist, w.gravity_m_s2],
                    )?;
                    PlantKind {
                        height: 0.0,
                        height_m,
                        stem: 0.02,
                        width: 0.6 + 1.2 * u(6),
                        crown: if i % 2 == 0 { 0.0 } else { 2.0 },
                        tiers: 1,
                        leaf_aspect: if i % 2 == 0 { 0.04 } else { 0.5 + 0.4 * u(9) },
                        lean_deg: 20.0 * u(10),
                        ..blank()
                    }
                }
                _ => {
                    let height_m = (0.1 + 0.9 * u(5) * u(5)) / g_rel.max(0.1);
                    let width = 0.4 + 0.9 * u(6);
                    PlantKind {
                        height: 0.0,
                        height_m,
                        stem: (stem_m(w, height_m, width * height_m, 0.2 * height_m)? / height_m)
                            .max(0.08)
                            * near(7, 0.3),
                        clear: 0.75,
                        width,
                        crown: 1.0 + u(8),
                        tiers: 1,
                        leaf_aspect: 1.0,
                        lean_deg: 6.0 * u(10),
                        ..blank()
                    }
                }
            };
            k.id = format!("{part}-{i}");
            k.part = part.into();
            k.colour = match (part, second) {
                ("fungal", _) => "fungal",
                (_, true) => "second",
                _ => "flora",
            }
            .into();
            k.leaf_m = match part {
                "ground" => k.height_m,
                "fungal" => k.width * k.height_m,
                _ => leaf.min(0.4 * k.height_m),
            };
            k.plan = "branches".into();
            if odd {
                k.plan = plans[(i as usize + base as usize) % plans.len()].into();
                k.fold = if k.plan == "fan" {
                    2
                } else {
                    folds[usize::from(second)]
                };
                k.twist = 3.0 * u(22) * u(22) * if u(23) < 0.5 { -1.0 } else { 1.0 };
                k.lobes = [0, 0, 3, 5, 9, 14][((u(24) * 6.0) as usize).min(5)];
                k.leaf_aspect = 0.15 + 0.85 * u(25);
                if part != "ground" {
                    // One collector is a good part of the plant.
                    k.leaf_m = 0.5 * k.width * k.height_m;
                }
            }
            k.droop = if part == "fungal" {
                0.0
            } else {
                (k.leaf_m * g_rel / p.droop_m * near(11, 0.4)).clamp(0.0, 1.0)
            };
            k.to_star = w.locked && part != "fungal";
            k.sun_deg = sun_deg;
            k.moist = moist;
            k.share = match k.colour.as_str() {
                "second" => p.second_share,
                "fungal" => p.fungal_share,
                _ => 1.0,
            };
            k.form = form(&k).into();
            if k.form == "blades" {
                k.share *= blades;
            }
            out.push(k);
        }
    }
    Ok(out)
}

fn blank() -> PlantKind {
    PlantKind {
        id: String::new(),
        part: String::new(),
        form: String::new(),
        colour: String::new(),
        height: 0.0,
        height_m: 0.0,
        stem: 0.0,
        clear: 0.0,
        plan: String::new(),
        fold: 0,
        twist: 0.0,
        lobes: 0,
        width: 0.0,
        crown: 0.0,
        tiers: 1,
        leaf_m: 0.0,
        leaf_aspect: 0.0,
        droop: 0.0,
        lean_deg: 0.0,
        to_star: false,
        sun_deg: 0.0,
        moist: 0.0,
        share: 0.0,
    }
}

/// A shape's plain name, read off its numbers.
fn form(k: &PlantKind) -> &'static str {
    match k.plan.as_str() {
        "sails" => return "great sails",
        "fan" => return "standing fan",
        "spiral" => return "spiral ribbon",
        "dishes" => return "stacked dishes",
        "globes" => return "globes on arms",
        "hoops" => return "nested hoops",
        "ribbons" => return "tall ribbons",
        _ => {}
    }
    match k.part.as_str() {
        "fungal" => "stalk and cap",
        "ground" if k.leaf_aspect < 0.1 => "blades",
        "ground" => "low rosettes",
        "bush" => "bush",
        _ if k.tiers <= 1 => "single flat sail",
        _ if k.crown < 0.6 => "spire",
        _ if k.crown > 1.4 => "tiered flat top",
        _ if k.droop > 0.7 => "weeping dome",
        _ => "dome",
    }
}
