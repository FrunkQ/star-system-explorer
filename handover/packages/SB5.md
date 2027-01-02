# SB5: comets as an editable chain, and Halley

Thread "Show Halley's comet properly", 1 Jan 2027. Alex: "As we're not cheating here, we're building the physics to visualize what we
see"; "Ensure we build physics chains that are editable for when these features appear, have their characteristics".

## Why Halley could not be shown

- The kernel gave production in kilograms a second and three lengths; the picture made up the rest (brightness on a log scale, straight
  tails, widths). Halley was not on the Solar System's list.
- The 3D view and the chart drew every orbit as a circle at its size: Halley would have stood 18 AU out on the day it passed inside Venus.

## Done

- **Chain** `sse.base.comet` (`packs/base-physics/flows/comet.json`, blocks `formulas/comet.json`, written by
  `scripts/build-comet-blocks.py`): 17 blocks. It starts when a body's ice is in sunlight strong enough to wake it and its gas leaves fast
  enough to get away (`sse.comet.sets_off`): conditions on what the body is and where, never on a name or a class.
  Then: sunlight taken, heat balance, gas speed, dust carried, largest grain, grain speed, how far gas gets, where the wind is held off,
  the ion tail, the light of grains and gas.
- **Engine** `sse-small` `comet.rs`, `comet_light.rs`: cuts the last 60 days and the grain sizes into pieces, steps each under starlight and
  the star's pull, and hands each to its blocks. The result is about 250 soft clouds with place, spread and light.
- **Op** `comet_light` {system, body, at_s?}: reads the body's facts (`makeup.ice`, `makeup.ices.*`, `body.active_fraction`, size, mass),
  takes the star that lights it most, and its places from `orbits_at`. Also says what it loses each time round.
- **Halley** in base-sol from its measured size, mass, ices and orbit.
- **Drawn** (`renderer/src/comet.ts`): those clouds and nothing else, one exposure for every comet. CO+ shines in its own 21 bands, which
  is why the gas tail is violet-blue. Long orbits are drawn as the ellipses they are in the 3D view and on the chart.

## Against the real comet

| | Chain | Measured |
|---|---|---|
| Water, Giotto's date | 4.0e29 a second | 5 to 7e29 |
| Gas speed | 851 m/s | 800 to 900 m/s |
| From the Sun, 14 Mar 1986 | 0.907 AU | 0.90 |
| From the Earth, 14 Mar and 11 Apr 1986 | 0.982, 0.428 AU | 0.96, 0.417 |
| Layer lost each time round | 8.6 m | some metres |
| Dust light near the head (Afρ) | 3 to 5 times too faint | 2 to 5e4 cm |
| At 35 AU | 3e25 CO a second, 4 kg/s of dust | asleep |

The last two are wrong and not tuned: fudges COMET-tails and SB-comet-mantle.

## Traps

- A light's luminance is not its strength on a screen: violet is almost none of the eye's luminance and fills blue. Add lines of unlike
  colour as `lineLight`, never by luminance times a hue (`line-colour.ts`).
- Too few ages or grain sizes show as false rays in the dust tail.
- Seen only in software drawing, not on the PC's card.

A body added by hand carries a mass and a size but no makeup. How icy it is then reads from its density, through the
same block the ground uses (`sse.surface.ice_share_from_density`), so any light small body on a long loop is a comet
near its star (Alex, 1 Jan 2027: "a user could add any small icy object on a crazy loop").

Mended on the way: a belt member handed to the chain had its orbit's angles in degrees where the record keeps radians.
Checks: `any_small_icy_body_sent_near_the_star_becomes_a_comet`, and `comet-by-hand.test.ts`, which adds one as the Edit
screen does. This PR also carries PR 1606's mend for Titan's low ground, unchanged.

Mended after the join with PR 1589 (1 Jan 2027): the line of Halley's path missed Halley. `motionsFrom` divided by the
difference of two universe times, which a JavaScript number holds only to 64 s, so every velocity came out 6% low; it now
uses the minute that was asked for. `stretchedPath` also takes the speed from the orbit's size, so the ellipse goes
through the body (`system3d-stretched-orbit.test.ts`). Tilted orbits (MP1) keep `wayOf`; stretched ones stand at `r_m`.

Mended 2 Jan 2027: a postcard of Halley could lose the whole comet. Its frame fits its light, so a drawn unit grows from
the body's own size to a tenth of the tails' reach when the kernel's answer comes, and the camera kept its units, not its
metres: a card opened before then was left far outside the comet, or held at the small frame's edge. The camera now stands
where the card asked again when the frame changes (`System3D.svelte`, `posed`; `sameMetres` in `bodies.ts`). A card whose
distance was tuned by eye on the old behaviour needs its `eye_m` set to what it showed. True is not run by CI, so the test
holds the sum and the wiring was checked by hand in software drawing.

Pictures: project files `sse4/handover-screens/SB5-screens/`. Fudges: `docs/fudges/0720-small-bodies-track-sb/` (COMET-*, SB-comet-*, F-SB5-*).

## Owed

- A phase function for dust, the star's own wind and ultraviolet, a nucleus with heat inside (the last mends the far-out activity).
