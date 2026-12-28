# LP3: the film of a takeoff

## What was built

- **From where you stand on the ground**, pick a rocket the campaign's packs hold and a pad, stand it up and launch it
  (`TakeoffPanel.svelte`, `takeoff.svelte.ts`). A rocket too heavy for its engines lights, stays, and says why.
- **The film is data** (`takeoff-film.ts` `TAKEOFF_FILM`), cut by the climb's own marks: ignition, release, tower clear, the
  speed of sound, hardest wind, staging. Seven cameras, on the landing's bar with Moment and Play speed.
- **Fire and cloud** (`launch-fire.ts`, `gpu-launch.ts`) are closed functions of the climb's second, so the film can be
  stopped, run back or watched on another screen and shows the same picture. The jet widens as the air thins by the
  kernel's `jet_m`. The flame lights the pad, the cloud and the ground.
- **Players** see the same film from the same camera; their own screen works out the same climb.
- **Two old faults mended on the way**: the wide ground round a site was never drawn on Earth (an even grid's middle was
  read between two samples and came back empty), and the porthole was drawn over a ground view.

## Traps

- Find a stage's engines by their `mass_in`, never by key numbers: Apollo stacks hold interstages as parts.
- `data-film-now` gives the share of the climb the figures are for, not the one asked for a moment ago.
- For a clear sky at the Cape use 4 Dec 2026, 14:01.
- `drive-light.ts` (TV12) is an exhaust's own light in space; this flame is its soot burning on in air. They meet at the
  kernel's jet width. The air's flame could later take its soot from TV12's `sse.jet.*` in place of row LP3-fire's one heat.

## Not done

Sound (`handover/design/SSE4-engine-sound.md`), launching on the campaign's own clock, and the film in True on a real card.
Fudge rows LP3-fire, LP3-cloud, LP3-film. Tests: `takeoff-film.test.ts`, `tests/ui/takeoff.e2e.mjs`.
