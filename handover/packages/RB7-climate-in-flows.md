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
