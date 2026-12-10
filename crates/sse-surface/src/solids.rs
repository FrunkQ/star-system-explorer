//! Standing rock and cliff faces as true 3D (thread "Build overhangs,
//! arches and cliffs", 10 Dec 2026; the "openings and passages" rule's
//! second producer after caves).
//!
//! A landform whose sides are steeper than a height map can draw (the
//! table's `cliff_from_deg`) is a **solid**: rock with real faces, which
//! can lean out over the ground beside it. One rule on a landform row says
//! how: the share of its height that is a hard bed (the cap), the band of
//! height where softer rock wears back under it, and how far that wear has
//! gone. Nothing is chosen by the row's name:
//!
//! - **Overhang.** Soft rock under a hard bed wears back; the hard bed is
//!   left reaching out over it as a cantilever. The longest reach it holds
//!   is where the bending stress at its root meets the rock's tensile
//!   strength: for a slab of thickness `t`, density `ρ`, tensile strength
//!   `σ` under gravity `g`, `L = √(σ t / (3 ρ g))` (uniform load on a
//!   cantilever, Timoshenko and Gere). The wear drawn is a keyed share of
//!   that reach, so an overhang never passes what its rock holds up, and
//!   reaches further on a small world.
//! - **Arch.** Where a solid is thin (a fin) and the soft band has worn in
//!   from both faces until it meets, the band is gone right through: the
//!   cap now spans a gap, held at both ends. The widest span it holds is
//!   the same stress with both ends fixed, `L = √(2 σ t / (ρ g))`. An arch
//!   is what a worn-through fin becomes, never a row of its own.
//! - **Cliff face.** A step whose face is steeper than the cliff angle is
//!   drawn as a face, with the same undercut at its foot.
//!
//! Strength and density are the sheet's (named per ground material in the
//! table's `solids.rock`); a material with no entry there is not rock that
//! stands (regolith, ash, cloud), so it makes no solid. The cap's thickness
//! is a share of the height until rock layers are a fact (fudge GU13-solids-cap).

use serde::{Deserialize, Serialize};
use sse_core::math as m;
use std::collections::BTreeMap;

/// How a row's feature stands as rock (landform row `solid`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SolidRule {
    /// `standing`: a closed footprint standing from the ground (tower,
    /// stack, butte, fin); `face`: a step's face across its facing.
    pub form: String,
    /// Standing only: the footprint's thickness along the facing over its
    /// width across it (1 round, under 1 a fin), least and most.
    #[serde(default = "round")]
    pub thick: [f64; 2],
    /// The hard bed's thickness as a share of the height, least and most.
    pub cap: [f64; 2],
    /// The band of height, as shares from the foot, where softer rock wears
    /// back (it never reaches into the cap).
    pub soft: [f64; 2],
    /// How far the soft band has worn back, as a share of the reach its cap
    /// holds up, least and most.
    pub wear: [f64; 2],
}

fn round() -> [f64; 2] {
    [1.0, 1.0]
}

/// The forms a solid rule may name.
pub const FORMS: [&str; 2] = ["standing", "face"];

/// Where a ground material's strength and density are read on the sheet.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RockSource {
    /// Sheet mixture whose `density` the rock has.
    pub density: String,
    /// Sheet mixture whose `tensile_strength` the rock has at the scale of
    /// a landform (joints and flaws included).
    pub tensile: String,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SolidSettings {
    #[serde(default)]
    pub about: String,
    /// A feature whose steepest side passes this, degrees, is a solid (a
    /// height map draws gentler sides well, and stretches steeper ones).
    pub cliff_from_deg: f64,
    /// Ground materials that stand as rock, and where their numbers are.
    pub rock: BTreeMap<String, RockSource>,
}

impl Default for SolidSettings {
    fn default() -> Self {
        SolidSettings {
            about: String::new(),
            cliff_from_deg: 90.0,
            rock: BTreeMap::new(),
        }
    }
}

/// A placed feature as rock with true faces (`Placed::solid`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Solid {
    /// One of [`FORMS`].
    pub form: String,
    /// The ground material it stands in.
    pub rock: String,
    /// Standing: the footprint's half-size along the facing and across it,
    /// m. Face: the face's half-length (across) and the face band's
    /// half-width (along).
    pub along_m: f64,
    pub across_m: f64,
    /// Height of the top over the foot, m.
    pub height_m: f64,
    /// The hard bed's thickness, m (the top `cap_m` of the height).
    pub cap_m: f64,
    /// The band that wore back, m above the foot.
    pub soft_m: [f64; 2],
    /// How far the soft band is cut back under the rock above it, m.
    pub undercut_m: f64,
    /// The longest reach the cap holds up as a cantilever, m.
    pub holds_m: f64,
    /// The span of an arch through it (0 where none), m, and the widest the
    /// cap holds up as a span.
    pub arch_m: f64,
    pub spans_m: f64,
    /// Its steepest side, degrees.
    pub side_deg: f64,
    pub why: String,
}

/// A row's steepest side as a slope (rise over run) per unit of height over
/// half-size, from the shared profile.
fn steepest(shape: &str) -> f64 {
    let mut best = 0.0f64;
    let n = 200;
    for i in 0..n {
        let x = -1.0 + 2.0 * i as f64 / n as f64;
        let e = 1.0 / n as f64;
        let d = (crate::landforms::profile(shape, x + e, 0.0)
            - crate::landforms::profile(shape, x - e, 0.0))
        .abs()
            / (2.0 * e);
        best = best.max(d);
    }
    best
}

fn lerp(r: [f64; 2], u: f64) -> f64 {
    r[0] + (r[1] - r[0]) * u.clamp(0.0, 1.0)
}

/// A sheet number: `key`'s value on mixture `id` of the sheet in force.
/// Outside a kernel call (a test, a tool) the shipped sheet.
fn sheet_value(id: &str, key: &str) -> Option<f64> {
    static BASE: std::sync::OnceLock<sse_reference::Reference> = std::sync::OnceLock::new();
    let read = |r: &sse_reference::Reference| {
        let v = r.row("mixtures", id)?.get(key)?;
        v.get("v")
            .and_then(serde_json::Value::as_f64)
            .or_else(|| v.as_f64())
    };
    let ph = sse_physics::in_force();
    read(ph.sheet()).or_else(|| read(BASE.get_or_init(sse_reference::Reference::base)))
}

/// What a placed feature is as a solid, if it is one: rule `r` of a row of
/// shape `shape`, in `material`, `size_m` across and `height_m` high, under
/// `gravity`; `u` are three keyed units (thickness, cap, wear).
#[allow(clippy::too_many_arguments)]
pub fn form(
    rule: &SolidRule,
    s: &SolidSettings,
    shape: &str,
    material: &str,
    size_m: f64,
    height_m: f64,
    gravity: f64,
    u: [f64; 3],
) -> Option<Solid> {
    if !(height_m > 0.0 && size_m > 0.0 && gravity > 0.0) {
        return None;
    }
    let src = s.rock.get(material)?;
    let rho = sheet_value(&src.density, "density")?;
    let sigma = sheet_value(&src.tensile, "tensile_strength")?;
    if !(rho > 0.0 && sigma > 0.0) {
        return None;
    }
    let half = 0.5 * size_m;
    let side = m::atan(steepest(shape) * height_m / half).to_degrees();
    if side < s.cliff_from_deg {
        return None;
    }
    let cap = (lerp(rule.cap, u[1]) * height_m).max(0.0);
    let soft = [
        rule.soft[0].clamp(0.0, 1.0) * height_m,
        rule.soft[1].clamp(0.0, 1.0).min(1.0 - lerp(rule.cap, u[1])) * height_m,
    ];
    let holds = m::sqrt(sigma * cap / (3.0 * rho * gravity));
    let spans = m::sqrt(2.0 * sigma * cap / (rho * gravity));
    let mut wear = if soft[1] > soft[0] {
        lerp(rule.wear, u[2]) * holds
    } else {
        0.0
    };
    let (along, across, mut arch) = match rule.form.as_str() {
        "face" => (0.3 * half, half, 0.0),
        _ => {
            // The footprint: `across` the larger half-size, `along` the
            // facing's share of it.
            let thick = lerp(rule.thick, u[0]).clamp(0.02, 1.0);
            let (along, across) = (half * thick, half);
            // Worn in from both faces until the bands meet: an arch, as wide
            // as the cap spans and the fin's length leaves legs for.
            let room = 1.6 * across - 2.0 * along;
            let arch = if wear >= along && room > 0.0 {
                spans.min(room)
            } else {
                0.0
            };
            (along, across, arch)
        }
    };
    if rule.form != "face" {
        if arch > 0.0 {
            wear = wear.min(along);
        } else {
            // A neck keeps at least a fifth of its thickness.
            wear = wear.min(0.8 * along);
        }
    } else {
        wear = wear.min(0.8 * along);
    }
    if arch < 1.0 {
        arch = 0.0;
    }
    let says = |x: f64| {
        if x >= 10.0 {
            format!("{x:.0} m")
        } else {
            format!("{x:.1} m")
        }
    };
    let mut why = format!(
        "Its sides stand at {side:.0}°, too steep for the ground's height map, so it is rock with real faces. A {} hard bed of {material} caps it, and under {:.2} m/s² it can reach out {} unsupported before it breaks off ({} if held at both ends).",
        says(cap),
        gravity,
        says(holds),
        says(spans)
    );
    if wear > 0.05 {
        why.push_str(&format!(
            " The softer band from {} to {} above its foot has worn {} back under it.",
            says(soft[0]),
            says(soft[1]),
            says(wear)
        ));
    }
    if arch > 0.0 {
        why.push_str(&format!(
            " It is thin enough that the wear met from both faces: an arch {} wide opens through it.",
            says(arch)
        ));
    }
    Some(Solid {
        form: if rule.form == "face" {
            "face".into()
        } else {
            "standing".into()
        },
        rock: material.into(),
        along_m: along,
        across_m: across,
        height_m,
        cap_m: cap,
        soft_m: soft,
        undercut_m: wear,
        holds_m: holds,
        arch_m: arch,
        spans_m: spans,
        side_deg: side,
        why,
    })
}

/// Check a row's solid rule (named in its error by `row`).
pub fn check(row: &str, r: &SolidRule) -> Result<(), String> {
    let bad = |w: &str| Err(format!("landform {row}: solid {w}"));
    if !FORMS.contains(&r.form.as_str()) {
        return bad(&format!("form {:?}", r.form));
    }
    let ok = |x: [f64; 2], lo: f64, hi: f64| x[0] >= lo && x[1] >= x[0] && x[1] <= hi;
    if !ok(r.thick, 0.0, 1.0) || r.thick[0] <= 0.0 {
        return bad("thick must be [least, most] in (0, 1]");
    }
    if !ok(r.cap, 0.0, 1.0) || r.cap[0] <= 0.0 {
        return bad("cap must be [least, most] in (0, 1]");
    }
    if !ok(r.soft, 0.0, 1.0) {
        return bad("soft must be [from, to] in [0, 1]");
    }
    if !ok(r.wear, 0.0, 1.0) {
        return bad("wear must be [least, most] in [0, 1]");
    }
    Ok(())
}
