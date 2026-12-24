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
    /// The form is a caprock over softer beds (hoodoos, fins, buttes, cliff
    /// bands): where the place is bedded its cap and soft band are its own
    /// beds, and it stands only where they give a hard cap over a soft band
    /// ([`caprock_holds`]). Off (sea stacks cut by waves, towers by
    /// solution): the cap and band are the rule's shares.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub caprock: bool,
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
    /// Every band that wore back, top down (the one above among them): each
    /// weak run under a bed that resists, cut back as far as the rock over
    /// it holds up.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub bands: Vec<Band>,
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

/// One band of a standing form that wore back.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Band {
    /// Its foot and top, m above the feature's foot.
    pub soft_m: [f64; 2],
    /// How far it is cut back, m.
    pub undercut_m: f64,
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
    sse_physics::row_number(&sse_physics::row("mixtures", id)?, &[key])
}

/// A place's rock layers as the ground character gives them (GU3e), and the
/// stratigraphic height of the feature's foot along the bedding.
#[derive(Clone, Copy, Debug)]
pub struct Beds {
    pub seed: u32,
    pub bed_m: f64,
    pub contrast: f64,
    pub hard_share: f64,
    pub soluble_share: f64,
    pub foot_s_m: f64,
}

/// The cap and the bands that wear back, read from the beds (heights above
/// the foot, m). The topmost hard bed in the feature, with hard beds straight
/// under it, is its cap (soft beds above it do not stand, so the feature's
/// top is that bed's top). Under the cap the column splits at every hard bed
/// as thick as the cap (a bed that resists as the cap does); between them
/// lie weak runs of soft beds and thinner hard beds, each undercut under the
/// rock above it: a hoodoo's neck under its cap and the beads below, a fin's
/// band that may wear through. Runs top down. No hard bed in its height: no
/// cap and no runs. `None` when unbedded.
pub fn caprock(b: &Beds, height_m: f64) -> Option<(f64, f64, Vec<[f64; 2]>)> {
    let positive = |x: f64| x > 0.0;
    if !positive(b.bed_m) || !positive(height_m) {
        return None;
    }
    let at = |s_m: f64| {
        crate::ground::bed_at(
            b.seed,
            s_m,
            b.bed_m,
            b.contrast,
            b.hard_share,
            b.soluble_share,
        )
    };
    let (foot, top) = (b.foot_s_m, b.foot_s_m + height_m);
    let mut bed = at(top - 1e-6);
    let mut guard = 0;
    while bed.hardness < 1.0 && bed.base_m > foot && guard < 256 {
        bed = at(bed.base_m - 1e-6);
        guard += 1;
    }
    if bed.hardness < 1.0 || bed.top_m <= foot {
        return Some((height_m, 0.0, vec![]));
    }
    let cap_top = bed.top_m;
    let mut cap_base = bed.base_m;
    let mut guard = 0;
    while cap_base > foot && guard < 256 {
        let next = at(cap_base - 1e-6);
        if next.hardness < 1.0 {
            break;
        }
        cap_base = next.base_m;
        guard += 1;
    }
    let cap_base = cap_base.max(foot);
    let cap = cap_top - cap_base;
    // Walk down from the cap, closing a weak run at each bed as strong as
    // the cap and at the foot.
    let (mut runs, mut run_top, mut z) = (vec![], cap_base, cap_base);
    let mut guard = 0;
    while z > foot && guard < 512 {
        let next = at(z - 1e-6);
        let strong = next.hardness >= 1.0 && next.top_m - next.base_m >= cap;
        let bottom = if strong {
            next.top_m.max(foot)
        } else {
            next.base_m.max(foot)
        };
        if strong || bottom <= foot {
            if run_top - bottom > 1e-9 {
                runs.push([bottom - foot, run_top - foot]);
            }
            run_top = next.base_m;
        }
        z = next.base_m;
        guard += 1;
    }
    Some((cap_top - foot, cap, runs))
}

/// Whether a caprock form can stand at a place: unbedded ground (no beds to
/// say otherwise), or beds that give a hard cap over a band of softer rock
/// within its height. A row that needs a caprock is not placed where they do
/// not (a hoodoo needs both a cap and a soft neck).
pub fn caprock_holds(rule: &SolidRule, beds: Option<&Beds>, height_m: f64) -> bool {
    if !rule.caprock {
        return true;
    }
    match beds.and_then(|b| caprock(b, height_m).map(|c| (c, b.contrast))) {
        None => true,
        Some(((_, cap, runs), contrast)) => cap > 0.0 && !runs.is_empty() && contrast > 0.0,
    }
}

/// What a placed feature is as a solid, if it is one: rule `r` of a row of
/// shape `shape`, in `material`, `size_m` across and `height_m` high, under
/// `gravity`; `u` are three keyed units (thickness, cap, wear). With `beds`,
/// the cap and the soft band are the place's own beds and the undercut grows
/// with how much softer the soft beds are (none in even rock); without, they
/// are the rule's keyed draws (fudge GU13-solids-cap).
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
    beds: Option<&Beds>,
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
    let law = sse_physics::law("sse.surface.rock_overhang").ok()?;
    let half = 0.5 * size_m;
    let side = m::atan(steepest(shape) * height_m / half).to_degrees();
    if side < s.cliff_from_deg {
        return None;
    }
    // Only a caprock form reads its cap from the beds; its soft band wears
    // back wherever the beds differ at all (given time, the cap's reach is
    // the limit), and not at all in even rock.
    let layered = beds
        .filter(|_| rule.caprock)
        .and_then(|b| caprock(b, height_m).map(|c| (c, if b.contrast > 0.0 { 1.0 } else { 0.0 })));
    let bedded = layered.is_some();
    let (height_m, cap, runs, differ) = match layered {
        Some(((h, cap, runs), contrast)) => (h, cap, runs, contrast),
        None => {
            let cap = (lerp(rule.cap, u[1]) * height_m).max(0.0);
            let soft = [
                rule.soft[0].clamp(0.0, 1.0) * height_m,
                rule.soft[1].clamp(0.0, 1.0).min(1.0 - lerp(rule.cap, u[1])) * height_m,
            ];
            let runs = if soft[1] > soft[0] {
                vec![soft]
            } else {
                vec![]
            };
            (height_m, cap, runs, 1.0)
        }
    };
    if height_m.is_nan() || height_m <= 0.0 {
        return None;
    }
    // The footprint: `across` the larger half-size, `along` the facing's
    // share of it (a face: the face's half-length and its band).
    let (along, across) = match rule.form.as_str() {
        "face" => (0.3 * half, half),
        _ => (half * lerp(rule.thick, u[0]).clamp(0.02, 1.0), half),
    };
    let room = 1.6 * across - 2.0 * along;
    // Each band wears back as far as all the rock over it (the cap, and any
    // beds between) holds up as a cantilever. A standing form worn in from
    // both faces until a band meets opens an arch there, as wide as that rock
    // spans and the form's length leaves legs for (at least a metre).
    let reach = |run: &[f64; 2]| {
        let lintel = (height_m - run[1]).max(cap);
        // RB5: block `sse.surface.rock_overhang`; nothing holds where it refuses.
        let mut o = [0.0; 2];
        match law.run_into(&[sigma, lintel, rho, gravity], &mut o) {
            Ok(()) => (o[0], o[1]),
            Err(_) => (0.0, 0.0),
        }
    };
    let mut arch_at = None;
    let mut arch = 0.0;
    let mut bands = vec![];
    for (i, run) in runs.iter().enumerate() {
        let (holds, spans) = reach(run);
        let wear = lerp(rule.wear, u[2]) * holds * differ;
        let opens = if rule.form != "face" && wear >= along && room > 0.0 {
            spans.min(room)
        } else {
            0.0
        };
        if opens >= 1.0 && opens > arch {
            arch = opens;
            arch_at = Some(i);
        }
        bands.push(Band {
            soft_m: *run,
            undercut_m: wear,
        });
    }
    for (i, b) in bands.iter_mut().enumerate() {
        // A band that opens an arch is worn right through; any other keeps
        // at least a fifth of the thickness.
        b.undercut_m = if arch_at == Some(i) {
            b.undercut_m.min(along)
        } else {
            b.undercut_m.min(0.8 * along)
        };
    }
    // The band the record names: the arch's, else the deepest worn.
    let main = arch_at.or_else(|| {
        (0..bands.len()).fold(None, |best: Option<usize>, i| match best {
            Some(j) if bands[j].undercut_m >= bands[i].undercut_m => Some(j),
            _ => Some(i),
        })
    });
    let (soft, wear) = main.map_or(([0.0, 0.0], 0.0), |i| {
        (bands[i].soft_m, bands[i].undercut_m)
    });
    let (holds, spans) = match main {
        Some(i) => reach(&runs[i]),
        None => reach(&[height_m - cap, height_m - cap]),
    };
    let says = |x: f64| {
        if x >= 10.0 {
            format!("{x:.0} m")
        } else {
            format!("{x:.1} m")
        }
    };
    let mut why = format!(
        "Its sides stand at {side:.0}°, too steep for the ground's height map, so it is rock with real faces.",
    );
    if cap > 0.0 {
        why.push_str(&format!(
            " A {} hard bed of {material} caps it{}, and under {:.2} m/s² the rock over its worn band can reach out {} unsupported before it breaks off ({} if held at both ends).",
            says(cap),
            if bedded { " (its place's own beds)" } else { "" },
            gravity,
            says(holds),
            says(spans)
        ));
    } else {
        why.push_str(" No hard bed crosses it, so nothing caps it and its top weathers round.");
    }
    if wear > 0.05 {
        why.push_str(&format!(
            " The softer band from {} to {} above its foot has worn {} back under it.",
            says(soft[0]),
            says(soft[1]),
            says(wear)
        ));
    }
    let more = bands
        .iter()
        .filter(|b| b.undercut_m > 0.05 && b.soft_m != soft)
        .count();
    if more > 0 {
        why.push_str(&format!(
            " {more} more soft band{} between harder beds bead its sides.",
            if more == 1 { "" } else { "s" }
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
        bands,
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
