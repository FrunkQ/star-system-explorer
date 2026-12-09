# SSE4 one light system (track LT)

Status: built to Alex's own words of 6 Dec 2026 (thread "Build lamps for caves and thick air"); the first package
(LT1) is in the PR that carries this note. LT is a code only, never shown in the product.

## What Alex asked (6 Dec 2026, 15:31 to 15:33 UTC)

- "User has a light. Ships may have BIGGER lights. Should work in thick atmospheres and caves in the same way. Also
  the way to 'see the colour chart' I see normal light."
- "Just lighting in general. Cities may be lit. People may place lights on the cave or on the surface for many
  reasons. One system for all."
- "A light would just be a minor PoI maybe attached to a bigger one. Like lights on a ship. Work there has been done.
  So need to unify."

## The one record

A light is a small place of interest hung off a bigger one, its parent: a world, a generated feature (`feature:<id>`,
landform labels GU3d), a construct, a site. Its address is the parent's child `light:<id>`, so it is found, named and
renamed like any other place (the one `rename` op). Every light carries the same numbers, whatever it is:

| Number | Meaning |
|---|---|
| `flux_lm` | the light given out, lumens (a hand torch 1,000; a ship floodlight 20,000; a city its sum) |
| `beam_deg` | the beam's half-angle; 180 shines all round |
| `colour_k` | colour temperature; absent is white (the screen's own white, D65) |
| `spread_m` | many lamps rolled into one spread over this radius (a city seen from far off); 0 one lamp |
| `at`, `aim` | where it stands (`lat_deg, lon_deg, up_m` on a world's ground, or `x_m, y_m, z_m` in the parent's frame) and which way it points (`az_deg, el_deg`) |
| `on` | switched on or off |

Where lights come from, with nothing stored twice:

- **Placed lights** are deeds: the campaign record's `set_light` (one `record.light` event, replaced to switch or
  move it, withdrawn to take it away) and `lights_in` (under a bounds, at a date, for an audience). Code
  `crates/sse-record/src/lights.rs`. No physics flow reads them (rule 2.2.1): a lamp does not warm the climate.
- **Ship lights** are light parts in the parts palette (base-parts kind `light`: floodlight, searchlight, beacon),
  with the same numbers plus their light per watt drawn, so the power books can read what they cost. The lander's
  floodlamps on the ground (LR6) are floodlight and beacon parts and now light the ground, not only their own hull.
- **The walker's own lamp** is the palette's `hand-lamp` (`carried`, so the ship builder does not offer it), held
  beside the eye and pointing where the eye looks.
- **City lights** do not exist on main yet (megastructures design `built.emit`, MG3 and MG12, unbuilt). When cities
  come, a city is a parent whose lights roll up into one spread light: a glow on the night side from orbit, its own
  lamps on the ground. The record already takes `spread_m`.

## The one drawing path

`packages/renderer/src/lights.ts` holds the physics; `gpu-lights.ts` the same sums as shader nodes, which any layer
takes. The world stage (thread "Build one world stage in the renderer", project file
`sse4/designs/SSE4-world-stage-design.md`) passes the scene's `lights` list through to its layers; this track owns
that list's shape: `StageLight` is a star (as `GpuLight` today) or a lamp (the record above, in the layer's frame).

- **Light on a surface:** I cos θ / (d² + s²), with I = Φ / Ω and Ω = 2π(1 − cos β), dimmed by the air's extinction
  over the way, e^(−β_ext d). Added to the sun's and the sky's light before the albedo, so ground, sea, the baked
  ground and the lander's hull take it the same way.
- **Light in the air:** single scattering of the beam toward the eye along the eye's line, Rayleigh's phase for the
  gas and Henyey-Greenstein's for the haze, marched by angle from the lamp (Kulla and Fajardo 2012) in six steps
  per lamp. The air is the sky's own (air-luts.ts `AirShape`: the kernel's Rayleigh and the weather's haze), so a
  beam shows in thick air, in dust, under a Venus-like sky, and not in vacuum, with no number chosen for the look.
- **Units:** the star's lux at the top of the air (its flux there times its luminous efficacy, Planck's law against
  the CIE eye curve), so a lamp's lumens are as bright against a red dwarf's day or a Martian night as they really
  are.
- **The colour chart:** a white lamp is the screen's own white, so what it lights shows its own reflectance colours;
  the eye adapts to the lamp-lit ground when it outshines the sky (a grey card there reads mid grey).
- **Cost:** at most eight lamps lit per frame (the brightest at the eye), four of them glowing in the air.

## Packages

| Package | What | State |
|---|---|---|
| LT1 | The record (`set_light`, `lights_in`, area golden `lights`); light parts and the hand lamp; `lights.ts` and `gpu-lights.ts`; the ground view lit by the walker's lamp ("My lamp", key L), the lander's floodlights and placed lights ("Set a lamp down"); this note | in the PR that carries this note |
| LT2 | Inside caves: lamps on the cave meshes (PR 1007's `ground-solids.ts`), and lamps that cast shadows, through the ground's one shadow lookup (GU6, photoreal audit L3), so walls block light | after PR 1007 merges |
| LT3 | The world layer: a placed or city light seen from orbit on the night side (point or spread glow from the same record), a ship's lights on the ship views | after the world stage's step A |
| LT4 | The light door's `Added` slot (crates/sse-light-door) takes placed lights for readers that ask for light at a place (a sensor, a survey), the one place light is added up | when a reader needs it |
| LT5 | Lights driven by the power ledger and who is aboard (compound ships design 14A, question 18) | with the ship flight track |

Known gaps in LT1: lamps cast no shadows yet (a lamp behind a hill lights the far slope; LT2); a placed lamp
travels as a shared write (`writes.ts`, WD1), so every screen's record holds it, but a players' screen does not yet
draw lamps (the ground relay carries no carried or lander lamps); a spread light on the ground is
softened as one lamp lifted by its radius, a stand-in for the sum of its lamps (fudge register).
