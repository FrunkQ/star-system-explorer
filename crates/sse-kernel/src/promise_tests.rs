//! The determinism promise (docs/determinism.md, Alex 7 Dec 2026), held by tests.
//!
//! Tier 1, held: what the GM made, edited, kept or the table visited never
//! moves on its own. Tier 2, agreed: every fact is the same on every device
//! at one version, and a universe is its seed (its id is a label). Tier 3,
//! free: pictures, moving weather, detail below the fact floor.
//!
//! Tier 1 for grown systems and visited places is the collapse engine's keep
//! (R5, `redraw_kept`); its tests live there. These hold the identity half.

use crate::Kernel;
use serde_json::{json, Value};

fn ask(k: &mut Kernel, v: Value) -> Value {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

fn opened(id: &str, seed: &str) -> Kernel {
    let mut k = Kernel::new();
    let r = ask(
        &mut k,
        json!({"op": "open_universe", "id": id, "seed": seed}),
    );
    assert_eq!(r["type"], "universe_opened", "{r}");
    k
}

/// Tier 2: the same seed under two ids is one universe; another seed is
/// another universe.
#[test]
fn a_universe_is_its_seed_and_its_id_a_label() {
    let mut a = opened("kestrel", "kestrel reach campaign");
    let mut b = opened("cq7ms2f4xa", "kestrel reach campaign");
    let mut c = opened("kestrel", "another seed");
    let at = |id: &str, n: u32| json!({"op": "draw", "address": format!("u:{id}/sys:{n}/body:2"), "stream": "planets.count.v1", "counter": 3});
    for n in [0, 1, 7, 40] {
        let x = ask(&mut a, at("kestrel", n));
        assert_eq!(x["type"], "drawn", "{x}");
        assert_eq!(
            x,
            ask(&mut b, at("cq7ms2f4xa", n)),
            "same seed, other id, sys:{n}"
        );
        assert_ne!(x, ask(&mut c, at("kestrel", n)), "other seed, sys:{n}");
    }
}

/// Tier 2: a read asked without a seed, while a campaign is open, draws from
/// that campaign's seed, never from a fixed text everyone shares.
#[test]
fn a_lab_read_follows_the_campaign_seed() {
    let star = json!({"address": "u:x/sys:0/star:0", "mass_kg": 1.98840987e30, "radius_m": 6.957e8,
        "luminosity_w": 3.828e26, "teff_k": 5772, "age_s": 1.442e17, "rotation_period_s": 2254176});
    let read = |k: &mut Kernel, seed: Option<&str>| {
        let mut q = json!({"op": "read_activity", "stars": [star.clone()], "at_s": 144_200_000_000_000_000i64});
        if let Some(s) = seed {
            q["seed"] = json!(s);
        }
        let r = ask(k, q);
        assert!(r.get("code").is_none(), "{r}");
        r
    };
    let mut one = opened("x", "campaign one");
    let mut two = opened("x", "campaign two");
    let a = read(&mut one, None);
    assert_eq!(
        a,
        read(&mut one, Some("campaign one")),
        "no seed means the campaign's"
    );
    assert_ne!(a, read(&mut two, None), "two campaigns, two skies");
    // With no campaign open the documented default still answers.
    let mut none = Kernel::new();
    assert_eq!(read(&mut none, None), read(&mut none, Some("sse4")));
}

/// Tier 1's stamp: an export says which build and epoch wrote it, so a newer
/// generator can tell a campaign from older physics and offer "keep as it
/// was, or update" (the shell's note on reopening).
#[test]
fn an_export_says_what_made_it() {
    let mut k = opened("x", "s");
    k.set_stamp("build-a");
    let ex = ask(&mut k, json!({"op": "export_chronicle"}));
    assert_eq!(ex["export"]["build"], "build-a");
    assert_eq!(ex["export"]["generator_epoch"], sse_core::GENERATOR_EPOCH);
    // An export from before builds had ids still opens, saying nothing it does not know.
    let mut bare = ex["export"].clone();
    bare.as_object_mut().unwrap().remove("build");
    bare.as_object_mut().unwrap().remove("generator_epoch");
    let im = ask(
        &mut Kernel::new(),
        json!({"op": "import_chronicle", "export": bare}),
    );
    assert_eq!(im["type"], "chronicle_imported", "{im}");
    assert!(
        im.get("made_build").is_none() && im.get("made_epoch").is_none(),
        "{im}"
    );
}
