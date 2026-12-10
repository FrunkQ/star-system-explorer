# LT3: the world layer's light, part 1

Thread "Build lamps for caves and thick air" (Opus, 8 Dec 2026). Design `handover/design/SSE4-one-light-design.md`
(LT3 row); status `handover/status/lights.md`. Follows LT1 (PR 1019).

## Asked (coordinator, 7 and 8 Dec 2026)

1. One luminous-efficacy sum: the ground sky's `sunLux` used one fixed lumens-per-watt for every star.
2. The ice giants' pink limb: thought to be long limb paths reddening in an air with no gas absorption.
3. The aurora's brightness in True from its real visible emission, through the one eye sum and the lens exposure;
   fix at the cause, no clamp or special case for ice giants.
4. City lights on the world layer (not in this part).

## What landed

- **One sum for starlight as the eye weighs it.** `ground-air.ts` `sunLux(host_lsun, orbit_m, star_k)` calls
  `lights.ts` `starLuxAtTop` (black-body efficacy at the star's own temperature, LT1); Land passes the star's
  temperature. Fudge row GU1-eye-in-view names it. `lights.ts` `luxOfStar` gives the same for a star's flux and
  temperature, or the Sun's at Earth where unknown.
- **Gas absorption in the air (extinction only).** `true-air.ts` `readGasAbsorb` / `withGasAbsorb`: the kernel's
  `light_through_gas` cross-sections for the air's absorbing gases (methane, sodium, potassium) averaged over the
  three colour channels, per metre at the surface density, as `Air.absorb_m`. `air-luts.ts` `AirShape.absorb`
  (per globe radius) joins Rayleigh and haze in the extinction of the LUTs, the shell (`gpu-air-shell.ts`), the lamp
  air (`lights.ts` `airHere`) and the ground's view tables (`ground-air.ts`); keys carry it. Read by Land, the Body's
  surface facts and `readTrueAir`. Giants' Body shell is built elsewhere (`globe-scene.ts` `airOf`), which scales it.
- **The pink limb was the aurora, not the air.** With absorption in, the arc stayed: it sits on the night limb and is
  the aurora's shell, so item 2 became item 3.
- **Aurora brightness from its lines.** `aurora.ts`:
  - `exposeAurora` and `auroraSky` take the star's light in lux, and weigh the lines alike (683 lm/W times the
    photopic curve at each line). Before, eye-weighted line watts were set against the star's raw watts: every
    aurora was about 7 times too faint under Eye.
  - `loadAurora` returns the star's flux and temperature at the world (`starFluxAt`, up the chain of hosts);
    before, the Body globe used the Sun's light at Earth for every world (Neptune's aurora drawn about 900 times too
    faint beside its own daylight under Eye).
  - Long exposure now puts the brightest the camera sees (the limb at midnight, where the path through the layer is
    √(2r/t) times the face-on column, exactly as `gpu-aurora.ts` draws it) at the target of the sunlit ground, as
    the ground view already did with its long paths. Before, the face-on glow sat at the target and the limb, up to
    ten times brighter, outshone the sunlit cloud.
  - Line strengths are the light pack's (base-light `lines[].aurora.from[].yield`, fudge F59); none added here.
- Callers: Body (via runtime and photograph), System 3D (`starLuxAtTop(daylightFlux(day), t_k)`), Land.

## Shots that change

Every aurora under Long exposure: the limb arc is dimmer and the face-on oval fainter (Neptune, Uranus, Earth,
Jupiter, Saturn on the Body globe, System True and postcards; the Land sky only through the lux units, its lift was
already set by the brightest seen). Under Eye an aurora is brighter by the efficacy ratio and, away from Earth, by its
own world's dimmer daylight; still far below sunlit cloud. Land's sky brightness changes slightly round stars other
than the Sun (efficacy by temperature). Methane-rich airs lose a little red along long paths.
Screens: `sse4/handover-screens/LT3-screens/` (Neptune and Uranus Long before and after, Earth after; headless WebGL2).

## Checks

Unit tests (renderer, ui-contract, tests/ui) all pass, with new tests: Eye's luminance against the photometric sum
(absolute), a redder star's daylight, the star up the chain of hosts, the limb at the Long target (absolute).
`aurora.e2e`, `surface.e2e` pass locally; side-door and band-list guards pass. No kernel change, no golden moved.

## Next

City lights on the world layer (night side, from the same light record; needs a source of where people live and how
much light they make: settlements and `settlements.population` are the nearest facts), ship lights on the ship views.
