//! RB4: an edit to a core, composition, ore, ice or weathering block reaches
//! the world. Each block's outputs are scaled and the answer must move; a Rust
//! copy of the block's sum would leave it where it was.
use crate::composition::{compose, holdings, Bulk, Level, Sheet};
use crate::scenario::{fixtures, settings};
use crate::Body;
use sse_physics::probe::scaled;

fn body(name: &str) -> Body {
    let f = fixtures().into_iter().find(|f| f.body.label == name);
    f.unwrap_or_else(|| panic!("no fixture {name}")).body
}

/// A small rock of the Moon's own matter that never melted.
fn rubble() -> Body {
    let mut b = body("Moon");
    b.mass_earth *= 1e-9;
    b.radius_earth *= 1e-3;
    b
}

fn moves(id: &str, by: f64, read: &dyn Fn() -> String) {
    assert_ne!(
        read(),
        scaled(id, by, read),
        "an edit to {id} does not reach the answer"
    );
}

#[test]
fn an_edit_to_a_dynamo_block_reaches_earths_core() {
    let (s, b) = (settings(), body("Earth"));
    let core = || {
        let e = crate::envelope(&s, &b);
        let f = crate::core::field_facts(&e, &b).unwrap();
        format!("{f:?}{:?}", e.core.map(|c| c.steps))
    };
    for (id, by) in [
        ("sse.dynamo.convected_flux", 1.1),
        ("sse.dynamo.compositional_power", 1.1),
        ("sse.dynamo.flow_speed", 1.1),
        ("sse.dynamo.reynolds", 1.1),
        ("sse.dynamo.rossby", 1.1),
        ("sse.dynamo.onset", 0.5),
        ("sse.magnetic.dynamo_field", 1.1),
        ("sse.dynamo.kept_field", 1.1),
        ("sse.magnetic.surface_dipole", 1.1),
    ] {
        moves(id, by, &core);
    }
}

#[test]
fn an_edit_to_the_lid_block_reaches_mars() {
    let (s, b) = (settings(), body("Mars"));
    moves("sse.heat.lid_growth", 1.5, &|| {
        format!("{:?}", crate::envelope(&s, &b).core.map(|c| c.steps))
    });
}

#[test]
fn an_edit_to_a_dynamo_block_reaches_a_giant() {
    let b = body("Jupiter");
    let read = || format!("{:?}", crate::giant_field::field_facts(&b).unwrap());
    for id in [
        "sse.dynamo.flow_speed",
        "sse.dynamo.reynolds",
        "sse.magnetic.dynamo_field",
        "sse.dynamo.kept_field",
        "sse.magnetic.surface_dipole",
    ] {
        moves(id, 1.1, &read);
    }
}

#[test]
fn an_edit_to_a_composition_block_reaches_the_elements() {
    let sheet = Sheet::read(&sse_reference::Reference::base());
    let read = |name: &'static str| {
        let sheet = &sheet;
        move || {
            let bulk = Bulk::of_body(&if name == "Vesta-like" {
                rubble()
            } else {
                body(name)
            });
            let c = compose(sheet, &bulk, &Default::default(), Level::Survey);
            format!("{:?}", c.unwrap())
        }
    };
    let earth = read("Earth");
    for id in [
        "sse.composition.share_in_material",
        "sse.composition.core_share",
        "sse.composition.crust_share",
        "sse.composition.crust_fraction",
    ] {
        moves(id, 1.1, &earth);
    }
    moves("sse.composition.separation_strength", 0.5, &earth);
    moves("sse.composition.rock_iron", 0.5, &read("Mars"));
    // Only a world that never sorted itself has its matter mixed to the top.
    moves("sse.composition.unsorted_skin", 1.1, &read("Vesta-like"));
    moves("sse.composition.heavy_element_share", 1.1, &|| {
        let b = Bulk::of_body(&body("Jupiter")).with_envelope(0.014);
        format!("{:?}", b.unwrap())
    });
}

#[test]
fn an_edit_to_the_ore_block_reaches_the_deposits() {
    let sheet = Sheet::read(&sse_reference::Reference::base());
    let bulk = Bulk::of_body(&body("Earth"));
    let c = compose(&sheet, &bulk, &Default::default(), Level::Survey).unwrap();
    let mut layers = crate::ocean_cover_tests::layers().clone();
    layers.deposits = vec![crate::cover::Deposit {
        id: "sudbury".into(),
        kind: "nickel-impact".into(),
        dir: [1.0, 0.0, 0.0],
        lat_deg: 0.0,
        lon_deg: 0.0,
        radius_km: 30.0,
        cause: String::new(),
    }];
    let ores = settings().cover.ores;
    let read = || format!("{:?}", holdings(&c, &layers, &ores).unwrap());
    moves("sse.composition.deposit_amount", 1.1, &read);
    let mut cold = layers.clone();
    cold.deposits[0].kind = "ice-shadowed".into();
    moves("sse.composition.cold_trap_ice", 2.0, &|| {
        format!("{:?}", holdings(&c, &cold, &ores).unwrap())
    });
}

#[test]
fn an_edit_to_a_ground_block_reaches_the_moons() {
    let s = settings();
    let moon = body("Moon");
    let e = crate::envelope(&s, &moon);
    let read = || {
        let w = crate::weathering::weathering(&moon, &e, Some(1.0)).unwrap();
        format!(
            "{:?} {:?} {:?}",
            w.maturity(500.0),
            w.factors(0.5),
            w.tau_myr
        )
    };
    moves("sse.surface.space_weathering", 0.9, &read);
    moves("sse.surface.weathered_reflectance", 0.9, &read);
    let mut icy = body("Europa");
    icy.water_fraction = 0.0;
    icy.water_from_density = true;
    let ice = || {
        let g = crate::ice_ground::ice_ground(&s, &icy, &e, Some(5.2));
        format!("{:?}", g.unwrap())
    };
    moves("sse.surface.ice_share_from_density", 1.1, &ice);
    moves("sse.surface.open_ice_loss", 10.0, &ice);
    // A light rubble heap with no gaps to speak of would have to be ice.
    let mut heap = rubble();
    heap.water_from_density = true;
    heap.radius_earth *= 1.2;
    let share = || crate::ice_ground::water_share(&heap).to_string();
    moves("sse.surface.void_share", 0.1, &share);
}

/// RB8: an ice shell's depth, and the cracking that goes with it.
#[test]
fn an_edit_to_the_ice_shell_block_reaches_the_shell() {
    let id = "sse.heat.ice_shell_thickness";
    moves(id, 1.5, &|| crate::ice_shell_m(100.0, 0.05).to_string());
    moves(id, 1.5, &|| crate::shell_activity(100.0, 0.05).to_string());
}
