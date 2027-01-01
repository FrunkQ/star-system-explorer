# EC3: the other worlds in the sky from any ground, and eclipses there

Alex, 1 Jan 2027: "Just set agents off to build the things we're missing one by one. Ensure we build physics chains that
are editable for when these features appear, have their characteristics, and we should be good." Thread "Show moons and
eclipses from the ground". Brings in Y5j (PR 1152), which never merged.

## What it does
- **The light, in the kernel** (`crates/sse-light/src/eclipse.rs`, op `read_eclipse`): for a place, a star and up to
  eight bodies, how much of the star's face is hidden, its light left per colour (a body's own air can light its shadow),
  what is left of the sky's light each way and on level ground, and the corona when the face is wholly hidden. The laws
  are five blocks in `packs/base-physics/formulas/shadow.json` (`sse.shadow.apparent_discs`, `.light_left`,
  `.sight_weight`, `.sky_left`, `.corona_brightness`) joined by the flows `star-covered` and `eclipse-sky`, so an edit
  to either changes the picture. Any star, any body, any air, or none.
- **Where they are** (`renderer/src/ground-worlds.ts`): every body from the spot itself, so an eclipse is total at Luxor
  and not at Cairo. Placed by the system view's own `placedBodies`. One turn now serves the stars, the band and the
  worlds, taken from the world's axes where the kernel turns it, so the stars stand where they do on the date.
- **How they look** (`ground-world-stills.ts`, `gpu-ground-worlds.ts`): a world three pixels wide or more wears the
  system view's own True body, drawn once off screen and again only when its light, its turn or its look has moved. It
  hides the stars behind it and the sky's air lies before it. Narrower worlds and companion stars are points among the
  stars. Their light falls on the land. No texture is added to the ground's shader.
- **The camera**: Auto holds for a corona and for a world wide enough to show its face.
- **Players** see the same eclipse and the worlds wide enough not to miss, unnamed (`LandingShow.sky`).
- **From Y5j**: press a star or a world for its card; the HUD's Names names worlds.

## Checks
- Kernel: overhead in totality the sky keeps 1.2e-4 (red), 1.6e-4 (green), 1.9e-4 (blue) of its light; measured about
  1e-4 in 1973 (Shaw 1975), and slightly bluer than day in 2017 (Shaw and Shaw 2026, Applied Optics 65, C66). Low down 8e-3 red to 1e-3 blue: the sunset all round.
- `packages/renderer/test/ground-worlds.test.ts`, `sky-press.test.ts`; `tests/ui/sky-from-ground.e2e.mjs` (on the PC).
- Three new cases in `tests/contract/areas/light.json`. The core golden does not move.
- `LandingShow` gains `sky`; `starsOverSite` gains `turn`.

## Not done
- Moonlight casts no shadows; Baily's beads (the Moon's rim is a smooth circle); a look ahead to another age draws none.
- Earthshine on the Moon's dark side. Seen only on a software GPU so far: a look on the PC is owed.
