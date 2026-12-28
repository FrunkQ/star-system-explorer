//! What a built ship can keep up (VS4): whether its engines can hold a long
//! burn, and the push its frame is built for. Both come from its own parts,
//! by one rule for every build.
//!
//! **A long burn.** At the push she is flown at (the drive's, or the crew's
//! limit where that is lower: the planner holds her to it) full tanks must
//! last the rule's hours (`ship_design.long_burn`), and the radiators fitted
//! must shed the drive's waste heat at that push. Fuel, heat and area are the
//! ship's own sums (`sums::ship_sums`); nothing is worked out again here.
//!
//! **A ship with nobody aboard** has no crew to spare, so its limit is what
//! its joints are built for (`breakup::Ship::limits`), standing still.

use crate::breakup;
use crate::build::{Palette, Recipe, Totals};
use crate::sums::{ship_sums, DesignRules, Stores, SumsIn};
use crate::G0;
use serde::{Deserialize, Serialize};

const HOUR_S: f64 = 3600.0;

/// base-ships `ship_design.long_burn`: how long a burn must last before a
/// drive counts as sustained and not as one that gives short kicks.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct LongBurnRule {
    pub hours: f64,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub why: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub src: String,
}

/// Why a build cannot hold a long burn, in words; none: it can.
pub fn short_of_long(
    ship: &crate::Ship,
    t: &Totals,
    rules: &DesignRules,
    stores: &Stores,
) -> Option<String> {
    let Some(rule) = &rules.long_burn else {
        return Some("No pack says how long a long burn is (ship_design.long_burn).".into());
    };
    let mut flown = ship.clone();
    if flown.g_limit > 0.0 {
        flown.accel_g = flown.accel_g.min(flown.g_limit);
    }
    let needs = ship_sums(
        &flown,
        &SumsIn {
            rules,
            stores,
            shell_m2: None,
            waste_per_jet: None,
        },
    );
    if needs.drive.burn_s <= 0.0 {
        return Some("It has no engine with fuel to burn.".into());
    }
    if needs.drive.burn_s < rule.hours * HOUR_S {
        return Some(format!(
            "At {:.2} g its fuel lasts {:.1} minutes, so it burns in short kicks.",
            flown.accel_g,
            needs.drive.burn_s / 60.0
        ));
    }
    // The area is worked out from the same figures a designer sizes panels by: a hair under is the same panel.
    if t.radiator_m2 < needs.radiator_m2 * (1.0 - 1.0e-3) {
        return Some(format!(
            "At {:.2} g its drive needs {:.0} m² of radiator and it has {:.0}, so it cannot hold a long burn.",
            flown.accel_g, needs.radiator_m2, t.radiator_m2
        ));
    }
    None
}

/// The push an uncrewed build is held to, and what sets it.
#[derive(Clone, PartialEq, Debug)]
pub struct FrameLimit {
    /// What her joints are made for with the tanks dry, g: her engines push
    /// hardest then, and her joints carry least.
    pub g: f64,
    /// The same with the tanks full.
    pub full_g: f64,
    /// Her joints are only taken to be built for her own engines: no figure of
    /// how strong the metal is sets this.
    pub by_engines: bool,
}

impl FrameLimit {
    /// In words, for the ship's sums.
    pub fn says(&self) -> String {
        let by = if self.by_engines {
            "Her engines set this, not her metal: the mounts are taken to be built for the push of the engines on them."
        } else {
            "Her joints set this, taken to be built for her own engines and the air inside her."
        };
        format!(
            "Nobody aboard, so her limit is {:.1} g with dry tanks and {:.1} g with full ones. {by} The ride up on a launcher is not counted.",
            self.g, self.full_g
        )
    }
}

/// What a build's frame is made for; none where she is one piece.
pub fn frame_limit(
    r: &Recipe,
    t: &Totals,
    palette: &Palette,
    rules: &DesignRules,
    stores: &Stores,
) -> Option<FrameLimit> {
    let frame = breakup::Ship {
        bodies: breakup::bodies(r, palette, stores, t, &Default::default(), None),
        turns: vec![],
        outside_pa: 0.0,
    };
    let rules = rules.breakup.as_ref()?;
    let full = frame.limits(rules, None).rated_m_s2?;
    let dry = frame.rated_dry_m_s2(rules)?;
    (dry.is_finite() && dry > 0.0).then(|| FrameLimit {
        g: dry / G0,
        full_g: full / G0,
        by_engines: frame.engines_set_it(dry),
    })
}

#[cfg(test)]
#[path = "endurance_tests.rs"]
mod tests;
