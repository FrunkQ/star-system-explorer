//! The settings door's load check (SD1; proposal
//! `handover/design/SSE4-settings-door-proposal.md`, Alex's "Yes to all",
//! 6 Dec 2026).
//!
//! When a stack loads, after the physics in force is built:
//! - every settings type the kernel reads through the door
//!   (`sse_physics::read`) is parsed from the settings stack, when a loaded
//!   pack carries one of its keys or a data sheet; a block that does not
//!   read refuses the stack, naming the pack, the key and the reason (two
//!   blocks used to fail silently and the built-in was used);
//! - a thing defined twice under a by-id key, differently, refuses the stack
//!   unless the later pack names it in `replaces` (one of the three layering
//!   rules; `sse_pack::keys`).
//!
//! The parsed settings stay with the physics, so the first op that reads
//! them pays nothing.
//!
//! **Adding a typed read**: implement `sse_physics::Settings` for the type
//! in its crate, read it with `sse_physics::read::<T>()`, and add one line
//! to [`READS`] with every key its loader reads. The key-table test checks
//! that each listed key has a row.
use sse_pack::{PackManifest, StackIssue};
use sse_physics::{Physics, Settings};

type Check = fn(&Physics) -> Result<(), String>;

fn check<T: Settings>(p: &Physics) -> Result<(), String> {
    p.read::<T>().map(|_| ())
}

/// One typed read: every key its loader reads (the first is the one a
/// refusal names), whether its loader also reads the data sheet, and the check.
pub(crate) struct Read {
    pub keys: &'static [&'static str],
    pub sheet: bool,
    check: Check,
}

const fn read<T: Settings>(keys: &'static [&'static str], sheet: bool) -> Read {
    Read {
        keys,
        sheet,
        check: check::<T>,
    }
}

const WEATHER: &[&str] = &[
    "weather",
    "weather_formations",
    "weather_giants",
    "weather_aerosols",
    "weather_blooms",
    "climate",
];

/// Every settings type the kernel reads through the door.
pub(crate) const READS: &[Read] = &[
    read::<sse_weather::RuleBlock>(WEATHER, true),
    read::<sse_weather::giants::GiantSettings>(&["weather_giants"], true),
    read::<sse_surface::SurfaceSettings>(&["surface", "climate"], true),
    read::<sse_climate::ClimateSettings>(&["climate"], true),
    read::<sse_surface::ground::GroundSettings>(&["ground"], false),
    read::<sse_surface::landforms::LandformTable>(&["landforms"], false),
    read::<sse_surface::measured::GroundTable>(&["real_ground"], false),
    read::<sse_nav::NavSettings>(&["nav"], false),
    read::<sse_nav::ftl::FtlRules>(&["ftl_rules"], false),
    read::<sse_time::epoch::TimeSettings>(&["time"], false),
    read::<sse_cosmos::scenario::CosmologyPack>(&["cosmology"], true),
    read::<sse_cosmos::tails::TailParams>(&["galaxy_tails"], false),
    read::<crate::tech::Tech>(&["tech"], false),
    read::<sse_physics::repeat::Repeats>(&[sse_physics::repeat::KEY], false),
    read::<sse_nav::build::ShipParts>(
        &[
            "palette",
            "ship_design",
            "builds",
            "station_design",
            "base_design",
            "tech",
            "sensors",
            "designs",
        ],
        false,
    ),
];

/// Keys read from the loaded packs without a typed read.
const READ_BY_HAND: &[&str] = &["water_zone"];

/// Whether what a pack puts under `key` reaches the kernel's answers.
pub(crate) fn is_read(key: &str) -> bool {
    READ_BY_HAND.contains(&key) || READS.iter().any(|r| r.keys.contains(&key))
}

/// Why a change to `key`'s settings would do nothing yet; none when it
/// reaches. A key joins the door with its line in [`READS`], and this turns
/// with it.
pub(crate) fn not_yet(key: &str) -> Option<String> {
    (!is_read(key)).then(|| {
        format!("SSE4 still reads the built-in {key} settings whatever a pack says, so a change would do nothing")
    })
}

/// The stack's refusals from the settings door, empty when it may load.
pub(crate) fn refusals(physics: &Physics, loaded: &[PackManifest]) -> Vec<StackIssue> {
    let mut out = sse_pack::keys::by_id_refusals(physics.stack());
    let sheet = loaded
        .iter()
        .rev()
        .find(|p| !p.provides.reference.is_empty());
    for r in READS {
        let carrier = loaded
            .iter()
            .rev()
            .find(|p| r.keys.iter().any(|k| p.provides.other.contains_key(*k)))
            .or(if r.sheet { sheet } else { None });
        let Some(carrier) = carrier else {
            continue;
        };
        if let Err(e) = (r.check)(physics) {
            out.push(StackIssue {
                pack: carrier.id.clone(),
                message: format!(
                    "{} settings do not read: {e}. Load the stack without this pack, or fix the block.",
                    r.keys[0]
                ),
            });
        }
    }
    out.extend(crate::figures::name_problems(physics.stack()));
    out
}
