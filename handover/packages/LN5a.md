# LN5a: thermal infrared in false colour

Thread "Give infrared a false-colour look", 27 Dec 2026. Alex: "infrared is just black to white - i would hope it would be more false colour
across the range"; then "blues and greens for lower colours - eg tanks cold against engine".

## Built

- **One ramp by temperature** (`ui-contract/src/heat-ramp.ts`): navy and blue cold, teal and green about room temperature, yellow, orange and
  red hot, white from 5,800 K. A colour is the temperature that would look this bright at 10 µm, on fixed stops, so it means the same beside
  any star and never shifts with what is in view. `heatRgb` and `heatHex` colour a temperature, `looksAt` turns a brightness against a star's
  into one. `renderer/src/heat-ramp-gpu.ts` (`heatColour`, `heatLooks`) is the same in a shader.
- **Read by** every body in System 3D's True infrared, hulls (`gpu-space-heat.ts`), engines (`gpu-drive-light.ts`; a far engine's point is
  coloured after its soft edge), the 2D fallback and the lens recipe that paints marks (`"ramp": "heat"` on the `mid-ir` lens).
- **The finish shows a key's colours as they are** (`finish.ts` `mapped`): no exposure and no tone map, or they would not match the key.
- **The key** (`chart-grammar/src/HeatKey.svelte`): on the picture with the HUD on, in the sensor panel and in "What the colours mean".
- **A composite still takes grey** (`heatColours={false}`, `BuiltHeat.grey`), since it lays each band in one colour of its own.

## Not done, and known

- A drive of light (Astrophage) reads as the heat that would look as bright, so it is white; that is not how hot it is.
- A hull is coloured by the light and heat falling on it, so a cold tank looks no colder than the hull beside it. Each part's own temperature
  is with the thread "Show ship engines burning in space".
- Each world is one temperature over its whole disc (LN5 maps it across).
- In True's system view the Near infrared lens still draws thermal infrared, as it did before (LN2 part 2).

Checks: `heat-ramp.test.ts`, `drive-light.test.ts`, `light.test.ts`, `engines-burning.e2e.mjs` (True, on the PC's list).
