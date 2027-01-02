//! LA5 through the kernel: a launch from the air, and a craft with a gas bag.

use crate::sol_tests::send;
use serde_json::{json, Value as J};

/// A small two-stage rocket, about an Electron's figures (from memory).
fn small() -> J {
    json!({"name":"small rocket","payload_kg":100.0,"length_m":18.0,"width_m":1.2,"stages":[
        {"name":"first","dry_kg":950.0,"propellant_kg":9250.0,"length_m":12.0,"width_m":1.2,
         "engines":[{"count":9,"thrust_n":21000.0,"isp_s":290.0,"vacuum_thrust_n":24000.0,"vacuum_isp_s":311.0}]},
        {"name":"second","dry_kg":250.0,"propellant_kg":2050.0,"length_m":3.0,"width_m":1.2,
         "engines":[{"count":1,"vacuum_thrust_n":25800.0,"vacuum_isp_s":343.0}]}]})
}

fn up(k: &mut crate::Kernel, on: &str, aloft: Option<J>) -> J {
    let mut q = json!({"op":"plan_ascent","fixture":on,"quick":true,"rocket":small(),"lat_deg":5.0,"lon_deg":10.0});
    if let Some(a) = aloft {
        q["aloft"] = a;
    }
    send(k, q)
}

#[test]
fn venus_is_left_from_the_air_and_not_from_the_ground() {
    let mut k = crate::Kernel::new();
    let ground = up(&mut k, "Venus", None);
    let air = up(&mut k, "Venus", Some(json!({"height_m":54000.0})));
    assert_ne!(ground["ascent"]["verdict"], "orbit", "{ground}");
    assert_eq!(air["ascent"]["verdict"], "orbit", "{air}");
}

/// The ready craft: a rocket the size of an Electron under a gas bag. Nothing but its sizes and weights is said.
#[test]
fn a_rocket_under_a_gas_bag_goes_from_where_it_hangs() {
    let mut k = crate::Kernel::new();
    crate::any_ship_tests::with_spaceflight(&mut k);
    for (on, orbit) in [("Venus", true), ("Mars", false)] {
        let a = up(&mut k, on, Some(json!({"design":"air-launch-balloon"})));
        println!("{on}: {} {}", a["ascent"]["aloft"], a["ascent"]["verdict"]);
        println!("{}", a["message"]);
        assert_eq!(a["ascent"]["verdict"] == "orbit", orbit, "{on}: {a}");
    }
}
