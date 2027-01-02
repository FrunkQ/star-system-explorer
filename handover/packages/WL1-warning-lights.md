# WL1: red warning lights on launch and landing pads

Alex, 1 Jan 2027: "landing pads need red warning lights at the top strobing", "authentically".

## What it is

`warningLights(placed)` in `packages/renderer/src/warning-lights.ts` works the lights out from a pad's own towers and masts.
No design lists them, so a pad made for any rocket, and one somebody builds by hand, has them too. They are in
`builtModel().lamps`, so they light at dusk, flash while time runs (the clock, or a landing or takeoff being watched), hold steady where the clock is stopped or motion is reduced, and go out when
the pad is wrecked. A pad is anything with no engine that has a launch part or a deck rated to be landed on.

| Pad | Lights |
|---|---|
| Apollo (155 m) | One beacon at the foot of the rod on the crane; two more half way up |
| Modern (103 m masts) | Two beacons on each of the four masts, 12 m below its tip; two small ones half way up |
| Catch tower (146 m) | Two beacons on the roof's corners; two more half way up |
| Frontier (24 m) | Two small flashing lights on the tower, two steady ones on the lamp mast |
| Landing pad (flat) | Two small flashing lights on each of its two lamp masts; its edge lights are as they were |

## Where the figures come from

FAA Advisory Circulars, read in full: 70/7460-1N (11 August 2026), sections 5.3 to 5.5 and figure A-6, for heights and
levels; 150/5345-43J, tables 3-4 and 3-5, for 2,000 and 32.5 candela, 30 flashes a minute in step, half to two thirds of each
beat alight for a bulb. Real ones are slow flashes, not strobes: strobes are the white ones used by day. Copies are on the PC
in `sse4/research/warning-lights/`. NASA's S72-54813 (Apollo 17
at night) shows one red light where ours is. No source was found for the real Starbase tower's lights: ours follow the rule.

## Rules that are easy to break

- A light goes on what stands still. Arms and the catch carriage move, so they have none.
- `unlit` on a part keeps it dark, and what stands on it.
- It does not follow `running_lights`: that is a ship's setting.

- A rocket on its pad is drawn by `asDesigned`, as everywhere else: read raw, a Saturn V had an airliner's green and white
  lights, and a Starship lost its bare steel.

## Checks

`packages/renderer/test/warning-lights.test.ts`: every look at three rocket sizes, Apollo's levels, low pads, dark parts, and
that no other design of ours gets any.

Left for later: by the heliport rules (EB-87) a landing pad's edge lights are steady green. Ours are amber and flash.
