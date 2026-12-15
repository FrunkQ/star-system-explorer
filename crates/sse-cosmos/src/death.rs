//! What a star leaves when it dies, through the one set of remnant blocks
//! (`sse.remnant.core_at_death`, `sse.remnant.white_dwarf_mass`,
//! `sse.remnant.from_core` in the base-physics pack). The galaxy map, the
//! formation life line and pair ageing all ask here, so a star ends the
//! same way wherever it is looked at, and a star stripped by a partner ends
//! by its own bare core. There are no Rust copies of the rules.

use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Kind {
    WhiteDwarf,
    NeutronStar,
    BlackHole,
}

impl Kind {
    pub fn label(self) -> &'static str {
        match self {
            Kind::WhiteDwarf => "white dwarf",
            Kind::NeutronStar => "neutron star",
            Kind::BlackHole => "black hole",
        }
    }
    pub fn collapses(self) -> bool {
        self != Kind::WhiteDwarf
    }
}

#[derive(Clone, Copy, PartialEq, Debug, Serialize, Deserialize)]
pub struct Remnant {
    pub kind: Kind,
    /// M☉.
    pub mass_msun: f64,
    /// The helium core it died with, M☉.
    pub core_msun: f64,
}

fn m_sun() -> f64 {
    sse_physics::constant_or_base("M_sun").expect("the sheet has M_sun")
}

fn run(id: &str, inputs: &[f64]) -> Vec<f64> {
    sse_physics::run(id, inputs).unwrap_or_else(|e| panic!("{id}: {e}"))
}

/// Helium core (M☉) a star of initial mass `mi` (M☉) and metallicity `feh`
/// ([Fe/H], dex) grows before it dies.
pub fn core_msun(mi: f64, feh: f64) -> f64 {
    let ms = m_sun();
    run("sse.remnant.core_at_death", &[mi * ms, feh])[0] / ms
}

/// The remnant of a star born with `mi` M☉ at `feh` that dies weighing
/// `mf` M☉. `bare` is the mass of a bare helium star (its envelope taken by
/// a partner), which is then its whole core.
pub fn remnant(mi: f64, mf: f64, feh: f64, bare: Option<f64>) -> Remnant {
    let ms = m_sun();
    let core = bare.unwrap_or_else(|| core_msun(mi, feh)).min(mf);
    let wd = run("sse.remnant.white_dwarf_mass", &[mi * ms])[0];
    let out = run("sse.remnant.from_core", &[mf * ms, core * ms, wd]);
    let kind = if out[1] < 0.5 {
        Kind::WhiteDwarf
    } else if out[1] < 1.5 {
        Kind::NeutronStar
    } else {
        Kind::BlackHole
    };
    Remnant {
        kind,
        mass_msun: out[0] / ms,
        core_msun: core,
    }
}

/// A lone star's remnant (no mass lost but what the blocks take).
pub fn lone(mi: f64, feh: f64) -> Remnant {
    remnant(mi, mi, feh, None)
}

/// The lightest lone star that collapses at this metallicity, M☉ (the
/// remnant blocks solved for their white dwarf limit).
pub fn collapse_min_msun(feh: f64) -> f64 {
    kept("death.collapse_min", feh, || solve_collapse_min(feh))
}

/// A wall worked out once per metallicity and kept with the physics in
/// force (an edit to the blocks starts afresh).
fn kept(key: &'static str, feh: f64, make: impl FnOnce() -> f64) -> f64 {
    use std::collections::BTreeMap;
    use std::sync::Mutex;
    let table = sse_physics::memo(key, || Mutex::new(BTreeMap::<u64, f64>::new()));
    if let Some(v) = table.lock().expect("walls lock").get(&feh.to_bits()) {
        return *v;
    }
    let v = make();
    table.lock().expect("walls lock").insert(feh.to_bits(), v);
    v
}

fn solve_collapse_min(feh: f64) -> f64 {
    let (mut lo, mut hi) = (1.0_f64, 100.0_f64);
    for _ in 0..50 {
        let mid = 0.5 * (lo + hi);
        if lone(mid, feh).kind.collapses() {
            hi = mid;
        } else {
            lo = mid;
        }
    }
    hi
}

/// The lightest lone star that ends as a black hole at this metallicity, M☉.
pub fn black_hole_min_msun(feh: f64) -> f64 {
    kept("death.black_hole_min", feh, || {
        let (mut lo, mut hi) = (collapse_min_msun(feh), 100.0_f64);
        for _ in 0..50 {
            let mid = 0.5 * (lo + hi);
            if lone(mid, feh).kind == Kind::BlackHole {
                hi = mid;
            } else {
                lo = mid;
            }
        }
        hi
    })
}

/// The initial mass of a star whose shed envelope (initial less white
/// dwarf) was `envelope` M☉, and its white dwarf's mass.
pub fn white_dwarf_for_envelope(envelope: f64, feh: f64) -> (f64, f64) {
    let (mut lo, mut hi) = (0.5_f64, collapse_min_msun(feh));
    for _ in 0..50 {
        let mid = 0.5 * (lo + hi);
        let r = lone(mid, feh);
        if mid - r.mass_msun < envelope {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    let r = lone(hi, feh);
    (hi, r.mass_msun)
}
