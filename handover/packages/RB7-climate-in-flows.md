# RB7: the climate's code blocks in any flow

Asked by Alex, 22 Dec 2026: "can the code blocks for weather be used in other flows - just not edited themselves?" RB4
found that a flow could wire them but could not be given a world or give a number back.

## Done

- **A world as an input.** A flow input of kind `climate.conditions` (and `climate.key`) is filled by the kernel from a
  world: `derive`, `explain`, `edit_flow` and `try_changes` take `world` (a system and one of its bodies, or a weather
  fixture). It is built by `body_conditions`, the function the weather reads, so a flow and the weather agree to the bit.
  A flow asked without one says so.
- **Numbers back out.** Two more code blocks: `sse.climate.read_world` (mean, coldest, warmest, rain, cloud, wind belts)
  and `sse.climate.read_latitude` (temperature through the year, rain, drying, cloud, wind, at a latitude that is a
  setting). They only read; they work nothing out again.
- **`sse.base.world-climate` ships** in `packs/base-climate`, with the thirteen kinds it publishes. It shows in the flow
  editor for the selected world, every block padlocked; the latitude can be drafted like any setting.

## Held by tests

`stages_tests` (the flow is the kernel's climate bit for bit; Earth's numbers are Earth's), `code_blocks_tests` (a pack
flow wires them; Mars in the open system equals the weather's Mars; a drafted latitude moves the numbers),
`physics.test.ts`, `shell.e2e.mjs`.

## Not done

- A flow cannot publish back into the world: what it reads of a climate is shown, not fed to the ground or the air.
- The stages that need the map (the sea field, the rain march) are still not blocks.
- `edit_flow` and `try_changes` read the world at the campaign's now.

## 29 Dec 2026: every real world shows its steps

Found by the feature film on Ixora (Varrow): "planet.bond_albedo is not known for this world", and "No value of Ixora
moves" for a changed law.

- Cause, two parts, and not only authored worlds. The sample system goes through `deriveScene`, which gives each fact
  its flow; every system the kernel holds (grown, pack, imported, by hand) goes through `sceneFromResolved`, which gave
  none. And `known_of` handed a flow recorded facts only, so what the climate had filled in for itself (an albedo
  nobody stated, how much its air holds back) was "not known".
- `adopt::world_as_read` hands a flow the world's facts, where each came from (`SourceLabel`, with the new `Assumed` for
  a default), and what its climate was read with. The air's depth is the one grey depth that keeps the ground as warm
  as its own gases do (`Body::infrared_depth`, the grey block asked backwards), so the steps end on the card's figure,
  to the bit on every Solar System world whose figure is worked out.
- The climate works a star's light out from its size and heat and never reads a stated luminosity, so the flow is handed
  that light, marked worked out. On Varrow the stated one is 0.04% lower and the steps fell 0.06 K short.
- The card rounded to three figures in kelvin and then turned that into °C, so Ixora's 32.6 °C read 32.9. It now keeps
  the kernel's value, and the "why?" ends on the card's own words for it.
- A flow that reads a star's light reads its distance from that star (`LIT_FROM`): for a moon, its planet's orbit.
- A surface temperature the record states is shown as stated, with no steps. Where the kernel read more than the flow
  has (a giant's own heat, a drifted measurement, a second sun), the "why?" says what the card shows and why they part.
- Before and after are at the campaign's now: `try_changes` takes no date. A "why?" is at the date in view.
- No golden moves. The steps still say "Does not reach yet": the kernel's own climate runs the blocks, not this flow.
