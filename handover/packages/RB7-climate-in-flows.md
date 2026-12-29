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

## 29 Dec 2026: one answer to how bright a star is

Doubling the Sun's stated luminosity left the Moon at 270 K; raising its luminosity, size or heat left Earth at 288 K;
and a star the app grew could be given any light without its worlds feeling it.

- `sse-kernel/src/starshine.rs` settles each star's luminosity, size and temperature once, in the facts every reader of
  a system takes (`worlds_at`), so the card, the climate, navigation, dust and the drawings can't part. The three are
  one law. Where they part, the weakest sourced gives way: worked out, then formation's, then catalogued, then typed.
  Between light and another as weak the light follows; between size and heat the size does, so a star keeps its colour.
- All three equally well stated and over 1% apart: nothing is changed. The luminosity lights the worlds, size and heat
  draw the star, and its evidence carries `size_and_heat_w`, which the card says in words.
- A catalogued world temperature scales with its star's light since the catalogue, as it already did with its orbit and
  albedo; a typed one stays. Its evidence carries `scaled_by`, and the card says the catalogue's figure and what changed.
- A grown world follows its star's life line, now times `Climate::Star::brightness`: stated light over the line's own
  at the date it was stated (1, and unwritten, for a star nobody stated).
- A star's light the ageing model wrote is the model's own on both sides, so a kept look-ahead moves no measured world.
- Moved, of the 61 worlds in our packs, by more than 1 K: only the Hail Mary pack's, whose stars are catalogued brighter
  than their size and heat give. Tau Ceti (6%): h 1029.9 to 1044.1, g 575.6 to 583.5, Adrian 421.7 to 427.7, f 197.6 to
  200.3, Shepherd and its three moons 88.7 to 89.9. 40 Eridani A (16%): Planet Two 300.9 to 312.2, Threeworld 267.5 to
  278.3, Planet Four and its two moons 102.1 to 106.0. Neither the pack nor its table of the book's figures states a
  temperature for any of them, so they move; Erid's is stated and stays 483.
  The pack's 0.2.5 then took both stars' figures from one measurement, so the worlds ship nearer where they were:
  Threeworld at 268.7 K, Adrian at 423.6 (table in `HM1.md`).
- A kept look-ahead no longer loses a stated star. The ageing model works a star out from its mass alone, so what it
  writes is read as how the star changes: the stated light, size and heat, times the model's value over the star's own
  life line at the measured date (`starshine::as_stated`). It works whether the light was typed before or after the
  look-ahead was kept, and a measured star's facts read the same at any date with one kept as without. What it wrote
  in the record is unchanged. A grown star nobody stated is left as the model wrote it.
  The preview shows the same star the kept one reads as (`starshine::of_ages`). Once the star has died, its remnant
  is the model's: it is as wide and as hot as its mass and time make it.
- Not done: the ageing run itself still ages a star of that mass, so a typed light does not change which worlds are
  swallowed or when seas boil (fudge register, RB7-aged-by-mass).

## 29 Dec 2026: the climate's "Why?" on a world's page goes ahead of the page's own reads

The globe walk went red in Firefox on PR 1452: the panel was not up 20 s after the press.

- The kernel answers in about 25 ms, but `Body.svelte` asked in the ordinary queue, so the press waited behind the
  sky's, the weather's and the picture's reads. On one core in Chromium the page's other reads kept it over 2 s.
- The press, and "Show the map", now go through `session.urgently`: behind at most the read already running. A climate
  followed as the date moves keeps its ordinary place, as nobody is waiting on it.
- Not this: PR 1467's steps. They run only when a flow is opened, and PR 1452's branch did not have them.
- Not proven: there is no Firefox on the machine this was mended on, so its 20 s was not reproduced. What an urgent
  read still waits for is a busy page (Firefox draws the globe in software) and the one read already running.
