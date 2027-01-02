# VE3: one eruption chain

Alex, 1 January 2027: "Do we also use the same eruption system for cryovolcanoes?" It was partly so: an ice moon's jets shared
the gas's speed and the height, and had their own drawing. Now everything that throws gas and dust out of the ground is one
chain with three ways to start it.

## The chain
`scripts/build-eruption-blocks.py` writes it. All of it can be edited in the Workshop.

- How it starts, one flow each, giving the gas a second, its warmth, the pressure it is held at, and its grains:
  - `sse.base.eruption-lava`: lava over a hot mantle (VE1's).
  - `sse.base.eruption-ocean`: a sea whose tides keep its shell cracked (Enceladus, Europa). How strong is `cracked_sea`.
  - `sse.base.eruption-sunlit`: sunlight that warms dark ground under clear ice until the gas breaks out (Triton).
- `sse.base.eruption`, whatever started it: the gas's speed into the air there is, the grains' own, the height, the reach, whether
  air holds it up (`jet_in_air`), the dust aloft, its depth in each colour and how strongly it throws light onward.
- `sse.base.eruption-spell`: when it throws and rests.

`crates/sse-surface/src/eruption.rs` runs them; `vents.rs` (lava) and `plumes.rs` (seas) call it. `read_eruptions` answers with
all three kinds. Nothing goes by a world's name.

## The picture
One file draws all (`gpu-eruptions.ts`), in space, on the globes and from the ground. The shape follows the chain's facts: grains
at one speed make an umbrella; grains at every speed a narrow jet (`slow`); a column that air holds up trails a cloud downwind
(`drift_m_s`). It now dims what is behind it, so dark dust can show against bright snow. The old grains drawing (`plumes.ts`, 1,800
points) is gone.

## What the physics gives, and what was measured
| | Here | Measured |
|---|---|---|
| Enceladus: gas | 280 kg/s | about 200 (Hansen et al. 2011) |
| Enceladus: ice aloft | about 50 tonnes | 25 to 166 (Gao et al. 2015) |
| Enceladus: grains leave at | 121 m/s | 140 to 148 (Sharma et al. 2023) |
| Triton, 1989: geysers at once | 5 in the middle of twelve made universes, 0 to 25; our own opens with none that year and a few in 2000 | 2 to 4 (Soderblom et al. 1990) |
| Triton: height | 5.7 to 8.7 km | 8 km |
| Triton, 2027 | none throwing | not seen since |
| Europa | 16 jets, 6 km, 8 t/s in all | claimed now and then, up to 200 km, not proven |
| Pluto, 2015 | 12 | none seen: **a mismatch** |

Pluto is left as it comes out. Hofgartner et al. 2021 say sunlight is not proven to drive Triton's either.

## Facts added
- Triton's tilt (`body.obliquity` 129.1 degrees, from the IAU pole). Without one the climate takes 20 degrees for any moon; **every
  other moon of Sol's without the fact still gets that guess**, which is a job for another thread.
- `surface.jets_pole`: which pole a sea's jets stand at, -1 for Enceladus (Howett et al. 2011). Any other world draws it.

## Learnt
- The Sun's height is counted from the climate's own north; a world whose named north spins it backwards has it the other way up.
- A block may have eight answers at most.
- A column's wind is the whole wind, not the share of it felt at the ground (`eddy_share`).
- From hundreds of radii away the sight line is reckoned from the plume's own ball, not from the eye: a geyser is half a hundredth
  of a radius high.
- A quiet world is asked again when its answer runs out (`tests/ui/quiet-worlds-wake.test.ts`); before, it was asked once for good.
- From the ground a plume stands on its vent's own ground (`ground_m`), not on the world's level.
- Every geyser noting its own run pushed every other chain out of the kernel's list of what ran: they note once for the world.

Fudges: `docs/fudges/0680-power-books-track-rk-rk9/ve3-*.md`. Pictures: project files `sse4/handover-screens/VE3-screens/`.

## Triton's geysers wait for its tilt

A moon's seasons go by its planet's path round the Sun. For a while this change gave Triton that angle (129.1 degrees, from its published pole) as `body.obliquity`, but the record's meaning of that fact is the tilt to a body's own orbit, and once moons stood on fitted orbits (PR 1600) it turned Triton's face 36 degrees from where it is. So it is gone from the pack, and the kernel test gives it by hand. Until the moon tilts from "Put every moon in its right place" are in (`orbits::seasons`, about 130 for Triton), Triton's climate uses the guessed 20 degrees and no geyser wakes. When they are in: drop the test's own tilt and check the dates again. The climate reads the tilt at the atlas's date, in steps of a thousand years, so Triton's 690-year sway needs its own date asked for.

Which pole Enceladus jets from (`surface.jets_pole`) is written by `scripts/build-base-sol.py`; it was at first only in the built pack, and a rebuild lost it.
