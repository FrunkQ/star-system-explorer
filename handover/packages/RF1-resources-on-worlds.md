# RF1: what worlds hold, and where

Thread "Show where resources and fuel are", 1 Jan 2027. Plan: https://claude.ai/artifact/ANR9Psu8nokkHPhLJDk433 (steps 1 to 3 here; fuel
and autopilot refuelling follow as RF2 and RF3).

## Asked for

Alex, 1 Jan 2027, 14:27 UTC: resource tags "SHOULD be added", in 4.0 if "the physics can estimate where resources are and in rough quantities - so
we know where to put mining bases"; "fuel is resources too". 16:54 UTC: yes to all five steps.

## What it does

- A world's card has Resources: 16 kinds under Metals, Gases, Ices and the rest, with about how much is within reach. "Not known" where
  nothing says, "at least" where part is known, "out of reach" for what lies under a giant's deep gas. Pressing one lights every world here that has
  it, in three tones by how much there is beside the richest (ten times, a thousand times less), with a key. One thing is lit at a time: a tag or a resource.
- The world's map and globe have a Likely mines switch: old volcano chains, mountain belts, lava floods, impact melts, ice in endless shadow. Pressing one
  says what a tonne of its ore holds.
- `packs/base-resources` is in the app's own stack (it was a sample to add). A kind with a `family` is listed; without one it only serves a label.

## The amounts, mended

- Water: read from an icy world's density (Europa, Ceres, Callisto, Ganymede, Enceladus read zero before), lying outside the rock when over a twentieth of the world.
- Air: each known gas by its mass. Seas that are not water count as what they are.
- Iron the core did not take is in the rock (`sse.composition.rock_iron`): a mass balance capped by what the rock's density allows. Rock FeO: Earth 6.5% (measured 8.05),
  Mars 13.7% (13.7 ± 0.4, Khan et al. 2022), Moon 7.0%, Mercury 0. Earth's whole iron about 27% against 32% (was 24%); the rest waits on MP14.
- A small body that never melted has its metal at the surface (`sse.composition.unsorted_skin`).
- Ice in cold traps is counted (`sse.composition.cold_trap_ice`). Platinum metals in lava floods and impact melts: Hughes et al. 2021, Table 2.
- A giant's solids are under its gas, so none of them is a crust to dig.

## Left, known

- Tags. Alex ruled at 16:52 UTC that tags are put on inside flows by an "add a tag" block. That block is not on main yet, so the four labels
  (`resource.metal-rich`, `water`, `hydrogen`, `helium-3`) stay as they were and move into flows when it lands. They do nothing new here but are on by default now.
- Mars's polar ice has no mass fact, so its water is "not known".
- `sse.surface.rust_iron_share` keeps its own fixed 0.32 whole-world iron and so puts far more iron in the Moon's rock than this does: two answers to one question, to be joined.
- The Moon's famous polar ice is missing. A cold trap is found from how high the Sun climbs at the pole, read from the body's tilt; a moon's tilt is kept to
  its own orbit (the Moon's 6.68°), not to the Sun's path (1.54°). The same reading drives every moon's seasons (Titan's should follow Saturn's 26.7°), so it
  wants one mend in the climate, with its own golden changes, not a patch here.
- The Moon's deposits are sites of the same kinds as anywhere; KREEP and ilmenite seas are not kinds yet.

## Traps

- `packs/base-physics/pack.json` is compiled into its own re-bless: a wrong worked example in it must be mended by hand first, then re-blessed twice.
- `survey.holdings.places` holds kept point sites first, then provinces (ids `<kind>@cell-<n>`), up to the survey's `limit` for each kind; 0 is all.

Checks: see the pull request. Browser test `tests/ui/resources.e2e.mjs`; pictures `sse4/handover-screens/RF1-screens/`.
