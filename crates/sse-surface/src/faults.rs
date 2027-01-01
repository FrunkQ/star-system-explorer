//! TX: an icy crust that cracks and drops into great cliffs, for any world.
//!
//! An ocean under ice swells as it freezes and stretches the crust over it;
//! what the crust cannot stretch, it breaks. This module only walks a
//! world's life and hands each step to the blocks: how fast the ocean
//! freezes (`sse.fault.shell_growth`), how far that swells the world
//! (`ocean_swelling`), what the crust bears and what breaks it
//! (`crust_strain`), then the flow `sse.base.fault-cliffs` for how tall,
//! steep, long and many the cliffs are. Nothing asks a world's name or its
//! class: a world with no water, no cold or no change has no cliffs here.
//!
//! Each cliff grows to its full drop before the next one breaks, so they
//! are made in turn as the stretch adds up, each at its own date. Later
//! renewal and craters take the old ones as they take any fossil landform.

use crate::core::Ice;
use crate::laws::{ask, ask_all, held, run};
use crate::{Body, SurfaceEnvelope, SurfaceSettings};
use sse_core::math as m;
use sse_physics::starts;
use std::collections::BTreeMap;

/// A moment of a world's life: its own age then, s, the heat coming up through
/// its ground (W/m²) and how warm the ground is (K).
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct HeatDate {
    pub age_s: f64,
    pub heat_w_m2: f64,
    pub t_surface_k: f64,
}

/// The state of an icy crust after one step of its life.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct ShellStep {
    pub age_s: f64,
    pub shell_m: f64,
    /// Heat flowing out through the shell, W/m² (more than comes from below
    /// while the ocean freezes).
    pub heat_out_w_m2: f64,
    pub t_surface_k: f64,
    /// Stretch taken up by opening cracks over this step, and squeeze taken
    /// up by ground pushed over ground.
    pub pulled: f64,
    pub pushed: f64,
}

/// What the flow says of the cliffs one step's stretch makes.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Cliffs {
    pub drop_m: f64,
    pub bend_m: f64,
    pub face_m: f64,
    pub length_m: f64,
    /// How many full-grown cliffs that stretch makes (most often under one).
    pub count: f64,
}

/// A world's icy crust from its first day to the last of `dates`. Empty for a
/// world with no layer of water, or none cold enough to freeze over.
pub fn shell_history(body: &Body, env: &SurfaceEnvelope, dates: &[HeatDate]) -> Vec<ShellStep> {
    let layer = crate::water_layer_m(body);
    let g = env.gravity_m_s2;
    if layer <= 0.0 || g <= 0.0 {
        return vec![];
    }
    let ice = Ice::in_force();
    let (rho, melts) = (ice.density, ice.melts);
    let (grow, swell, bear) = (
        held("sse.fault.shell_growth"),
        held("sse.fault.ocean_swelling"),
        held("sse.fault.crust_strain"),
    );
    let r = env.reference_radius_m;
    let swelling = |d: f64| ask(&swell, &[layer, d, g, r, rho, ice.ocean_density]);
    let mut out = vec![];
    // The shell, its swelling, the stretch held, and when.
    let mut now: Option<(f64, f64, f64, f64)> = None;
    for x in dates {
        if x.t_surface_k >= melts || x.heat_w_m2 <= 0.0 {
            // No ice holds here: a crust that forms later starts unstretched.
            now = None;
            continue;
        }
        let Some((d, s, e, t)) = now else {
            let d = crate::ice_shell_m(x.t_surface_k, x.heat_w_m2).min(layer);
            now = (d > 0.0).then(|| (d, swelling(d), 0.0, x.age_s));
            continue;
        };
        let dt = x.age_s - t;
        let (q, ts) = (x.heat_w_m2, x.t_surface_k);
        let step = [d, layer, q, ts, melts, rho, ice.latent, dt];
        let [d2, flux] = ask_all::<2>(&grow, &step);
        if d2 <= 0.0 {
            return out;
        }
        let s2 = swelling(d2);
        let [e2, pulled, pushed] = ask_all::<3>(&bear, &[e, s, s2, r, ice.rigidity, ice.poisson]);
        out.push(ShellStep {
            age_s: x.age_s,
            shell_m: d2,
            heat_out_w_m2: flux,
            t_surface_k: ts,
            pulled,
            pushed,
        });
        now = Some((d2, s2, e2, x.age_s));
    }
    out
}

/// What the flow in force makes of one step's stretch; None where it starts
/// none.
pub fn cliffs(law: &starts::Started, env: &SurfaceEnvelope, x: &ShellStep) -> Option<Cliffs> {
    let ice = Ice::in_force();
    let ins = BTreeMap::from(
        [
            ("pulled_apart", x.pulled),
            ("shell", x.shell_m),
            ("heat_out", x.heat_out_w_m2),
            ("surface_temperature", x.t_surface_k),
            ("gravity", env.gravity_m_s2),
            ("radius", env.reference_radius_m),
            ("ice_density", ice.density),
            ("sea_density", ice.ocean_density),
            ("rigidity", ice.rigidity),
            ("poisson_ratio", ice.poisson),
        ]
        .map(|(k, v)| (k.to_string(), v)),
    );
    let ran = law.run(&ins, &[], &env.address.to_string()).ok()?;
    let get = |k: &str| ran.published(k).filter(|v| v.is_finite() && *v > 0.0);
    Some(Cliffs {
        drop_m: get(starts::FAULT_DROP)?,
        bend_m: get("fault.bend_length")?,
        face_m: get("fault.face_width")?,
        length_m: get("fault.length")?,
        count: get("fault.count")?,
    })
}

/// The flow that says what the cliffs are like.
pub fn law() -> std::sync::Arc<starts::Started> {
    starts::base(
        "sse-surface.faults",
        starts::WORLD_RESOLVED,
        starts::FAULT_DROP,
    )
}

/// The least share of its full drop a cliff has reached when the next one
/// breaks (fudge register tx2a-drop-spread): no two faults are alike.
pub const LEAST_GROWN: f64 = 0.5;

/// One cliff as it was made, before age has touched it.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Made {
    /// Its number in the order they broke.
    pub n: u64,
    pub age_s: f64,
    pub size: Cliffs,
    pub shell_m: f64,
    pub heat_out_w_m2: f64,
}

/// Every cliff a world's crust has made by the last of `dates`, in the order
/// they broke. `draw(n)`, 0 to 1, says how far cliff `n` grew; `most` is the
/// most a world is given.
// plumbing: shares a running total out over the cliffs in turn; how many a
// stretch makes, and their sizes, are the flow's.
pub fn made(
    s: &SurfaceSettings,
    body: &Body,
    env: &SurfaceEnvelope,
    old_s: f64,
    draw: impl Fn(u64) -> f64,
    most: usize,
) -> Vec<Made> {
    if crate::water_layer_m(body) <= 0.0 {
        return vec![];
    }
    let steps = shell_history(body, env, &crate::heat_dates(s, body, env, old_s));
    let law = law();
    let grown = held("sse.chance.even_in_log");
    let share = |n: u64| ask(&grown, &[LEAST_GROWN, 1.0, draw(n)]);
    let mut out: Vec<Made> = vec![];
    let mut owed = 0.0;
    let mut next = share(0);
    let mut before = 0.0;
    for x in steps.iter() {
        let from = if before > 0.0 { before } else { x.age_s };
        before = x.age_s;
        let size = match (x.pulled > 0.0).then(|| cliffs(&law, env, x)).flatten() {
            Some(c) => c,
            None => continue,
        };
        let (had, n0) = (owed, size.count);
        owed += size.count;
        let mut used = 0.0;
        while owed >= next && out.len() < most {
            owed -= next;
            used += next;
            // The date in the step at which the total reached this one.
            let way = ((used - had) / n0).clamp(0.0, 1.0);
            out.push(Made {
                n: out.len() as u64,
                age_s: from + (x.age_s - from) * way,
                size: Cliffs {
                    drop_m: size.drop_m * next,
                    face_m: size.face_m * next,
                    ..size
                },
                shell_m: x.shell_m,
                heat_out_w_m2: x.heat_out_w_m2,
            });
            next = share(out.len() as u64);
        }
    }
    out
}

/// How far apart a world's cliffs stand and how far the ground stays bent by
/// one that alone would bend it `bend_m`, m: `all_m` is the length of them all.
pub fn spacing_m(bend_m: f64, all_m: f64, radius_m: f64) -> [f64; 2] {
    let law = held("sse.fault.cliff_spacing");
    ask_all(&law, &[bend_m, all_m, radius_m])
}

/// How wide a cliff's face is once loose ground has crept `crept_m2` down it,
/// m.
pub fn worn_face_m(face_m: f64, crept_m2: f64) -> f64 {
    run("sse.fault.worn_face", &[face_m, crept_m2])
}

/// How far from a cliff its bent ground is drawn, m: five bend lengths, by
/// where the bend has died away, and never past a quarter of the world.
// plumbing: where a drawn shape ends.
pub fn reach_m(bend_m: f64, radius_m: f64) -> f64 {
    (5.0 * bend_m).min(0.5 * m::PI * radius_m)
}
