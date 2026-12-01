# PQ2b: aurorae, the rest

Track PQ (picture quality of worlds), plan `handover/status/picture-quality.md` (owned by the guide thread). Builder
thread "Make aurorae visible in True", 1 Dec 2026, after PQ2 (PR 824).

## Fault 4: a flat grey disc with a hard edge, and thin black loops on Earth's ice and night side

Not the aurora. Reproduced in software rendering: the hard-edged grey cap is drawn in both Eye and Long exposure, and
the loops show on the sunlit ice where the aurora is masked by daylight. It is the ground and ice under the globe's
night fill (`gpu.ts` `lamps.ambient`, 0.04) with the surface texture's own artefacts. Handed to the picture guide with
shots in `sse4/handover-screens/PQ2b-screens/` (`sys-eye-crop.png`, `sys-long-crop.png`). In Eye exposure the
aurora itself is about 1e-9 of the frame's white (correctly invisible to an unaided eye beside a sunlit globe).

## Fault 5: the oval was one even ring with no brighter midnight side

- New block `sse.glow.oval_night_side` (`packs/base-physics/formulas/glow.json`): from the oval's magnetic latitude it
  gives how far the centre sits toward midnight (a share 0.2 of the oval's distance from the pole; Wagner and
  Neuhäuser 2019, about 4.5° at every Kp) and a midnight bias (0.5: 1 + 0.5 cos of magnetic local time, so three
  times noon's power at midnight; Newell et al. 2009). Both numbers are assumed from Earth: fudge F-AU2.
- `crates/sse-field`: a wind-driven oval carries `night_shift_deg` and `midnight_bias` (a spin oval, driven by the
  planet's own plasma, carries neither). Earth 4.8°, Jupiter 2.3°, Saturn 3.4°, Uranus and Neptune 3.0°.
- Renderer: `aurora.ts` `ringShare` (the processor twin) and `gpu-aurora.ts` draw each oval about its shifted centre
  with the cosine brightening, the oval's total power kept; the globe's sun direction is taken into the world's own
  frame. The note under the picture says the shift and the midnight ratio.
- Core golden: the read_field Sol line moves (the two new oval fields); reach file for the new block.

## The body card's globe wears its aurora with no press

`packages/views/body/src/BodyPicture.svelte`: a click on a world still builds nothing on the click itself; a world
kept chosen 1.2 s builds itself (Alex: "always a picture, no click to get it"), and the globe reads the aurora as the
Body screen does (`loadAurora`). `tests/ui/body-pictures.e2e.mjs` now waits for the build with no press and asserts
the click itself builds nothing. The sample V3 Earth has no modelled air, so its card globe shows no aurora; the
catalogued Solar System's Earth does.

## Gates

- `packages/renderer/test/aurora.test.ts` "the wind's oval sits toward midnight and is three times brighter there
  than at noon, its power kept": absolute values (share 1.5 at the midnight crest, 0.5 at noon), seen red with the
  shape removed.
- sse-field and sse-kernel tests, the blessed golden and the reach file.

## Not done (next package)

- Moon footprints on Jupiter and Saturn: the kernel gives each footprint's magnetic latitude only, no power and no
  longitude at the date. Drawing them honestly needs the spot's power from the moon's Alfvén wing (Saur et al. 2013)
  and the moon's magnetic longitude; that is kernel physics first.
- The ground view (`auroraSky`, `gpu-aurora-sky.ts`) still draws the even ring.
- Daylight from the kernel's light door per world (fudge `au-true-daylight`) is unchanged.
