# ED1a part 3: "seen from" readings in the units engine

Thread "Show sizes as angular diameters", 28 Nov 2026. Asked by Alex (28 Nov 19:53: "Can we have that as a 'unit' on
the units engine"; 19:54: "It adds capability without complicating the UI. Do similar for positions etc IF you can").
The moon illusion part of the original user request is left out on Alex's word: it is a perception, not physics.

## What it does

A reading in `figures-said.json` may now be said **through** something else (`Reading.through` in `figures.ts`). Its
rungs are units of another quantity, and the value is turned into that quantity before it is said. Pressing the unit
steps to it like any other reading, remembered per class, so no new control was added.

| `through` | On | Says | Needs |
|---|---|---|---|
| `seen` | a size (`*.size`, `moon.size`, `giant.size`, `star.size`) | the angle the body spans from its host, farthest to nearest: "29.5′ to 32.9′ from Earth" | the host |
| `host_sky` | an orbit (`*.orbit`, `moon.orbit`) | the angle the host spans from the body: "Sun 31.4′ to 32.5′ wide" | the host's radius |
| `host_radii` | an orbit | the orbit in the host's radii: "60.3 Earth radii", "215 Sun radii" | the host's radius |
| `light` | an orbit | the time light takes over the distance: "8.32 light minutes", "1.28 light seconds" | nothing |

- **The angle** is 2·atan(r / d), centre to centre, with d from a(1 + e) (farthest, smallest) to a(1 − e) (nearest,
  largest). Both ends are said on one rung (″, ′, then °), so they read alike. A round orbit gives one figure. This is
  the textbook geocentric figure, so the Moon reads 29.5′ to 32.9′ for a = 384,400 km and e = 0.0549. Someone standing
  on the surface with the Moon overhead is one Earth radius nearer and sees about 1.7% more. That is not shown.
- **The host** is `About.host` (`HostView`: its name, its radius, and this body's a and e). `hostView(scene, subject)`
  in `handles.ts` builds it from the scene. The host is the body's parent, or the system's primary for a body with an
  orbit and no parent. Its radius is any `radius_*` fact the parent has. The body card passes it to `sayFact` and to
  `parseFact`. A pericentre or apocentre fact is a single distance, so it gets no eccentricity.
- **Offered only where it can be said:** `readingsFor` leaves out a `seen`, `host_sky` or `host_radii` reading when
  the about has no host, or no host radius for the last two. A remembered choice that is not offered falls back to
  the first reading, so a handle or a chart readout without a host keeps saying km and AU.
- **Typing back** (`readFact(f, text, shownUnit, host)`):
  - An angle typed over a size is the radius that spans it at the mean distance ("0.5°" from 384,400 km is 1,677 km).
    The figure as shown ("29.5′ to 32.9′ from Earth") takes each end at its own distance.
  - Over an orbit, an angle sets the distance at which the host spans it, so typing "Sun 1° wide" moves Earth to 0.533 AU.
  - "100 Sun radii" or a bare number, when radii are on screen, is that many host radii.
  - Light time ("8.3 light minutes") reads anywhere a length does, through `readFigure`.
  - A bare number is in the unit on screen. `through: true` on the result tells `parseFact` to keep the typed
    value's display in the fact's own unit.
- Reference's Units page names each through-reading ("as seen from its host: ″ ′ °").

## Click order

- `*.orbit`: Scientific, light time, host's width, host's radii, SI, Imperial.
- `moon.orbit`: Scientific, host's radii, host's width, light time, SI, Imperial.
- `moon.size`: Scientific, sky, Moon radii, Earth radii, SI, Imperial. A moon's sky size is one press away.
- Other sizes: the sky comes after the reference bodies, before SI.

## What was not done, and why

- **Positions on the sky from a third place** (Venus's greatest elongation from Earth, a moon's separation from its
  planet seen from another world): these need a second body as the viewer. That is a choice of viewer, not a unit, so
  it belongs on the sky view (Y2 `sky_from_here`), not on a card's unit.
- **The star seen from each planet on the star's own card:** a star has many viewers. The planet's orbit says it
  instead ("Sun 31.4′ to 32.5′ wide").
- **Handles and strips** still say these figures without the host, so km and AU while dragging. Giving `aboutFor` the
  host would let a strip drag "until the Sun looks 1° wide". That is a small follow-up for the editing thread.
- **The moon illusion:** left out on Alex's word.

## Checks

- `packages/ui-contract/test/figures.test.ts`, four new tests:
  - the Moon from Earth at 29.5′ to 32.9′, Curious and Science, the rung climbing to ″ and °, no host meaning no sky
    reading;
  - the orbit readings for Earth and the Moon;
  - typing back through each reading;
  - `hostView` on a three-level scene, and a pericentre with no eccentricity.
- `tests/ui/editing.e2e.mjs`: Mars's orbit now has six readings, so the "round the readings and back" loop allows eight
  presses.
- Display only: nothing reaches the kernel, and no golden moves.
