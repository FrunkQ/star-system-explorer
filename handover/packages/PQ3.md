# PQ3: the kernel's albedo sets a world's brightness

Track PQ (picture quality of worlds), plan `handover/status/picture-quality.md` (owned by the guide thread "Investigate
why worlds look blobby"). Builder thread "Draw worlds with their real brightness and haze", 30 Nov to 1 Dec 2026.

## What changed

- `packages/renderer/src/ground-optics.ts`: `withGround` now lays a colour on every bare sample by one rule. The hue
  is the material's sheet row (blended fresh to mature by `maturity`, as before), or the typed palette where the sheet
  has no row; the brightness is the kernel's own `albedo` for that sample: the hue is scaled until its 550 nm band
  equals it (`groundAtAlbedo`). The kernel's albedo is the 550 nm reflectance (`ice_ground.rs` `ground_optics` reads
  every row there) with weathering, the dust lag on old ice and stains already in, so nothing is counted twice.
- Before, ice was drawn from the pure `h2o` row whatever the kernel said, so every icy moon was white; rock was drawn
  at its lunar row's brightness, so Venus's, Earth's, Mars's and Titan's ground ignored the kernel too.
- Every view that colours from the tiles reads this (system True through `readTrueFace`, the Body globe, finer tiles,
  the Land screen), so a world looks the same everywhere.
- Fudge register: the "ground with no weathering age" row now says the row gives only the hue; a new row for the
  palette hue of materials with no sheet row.

## Gate

`packages/renderer/test/ground-albedo-sol.test.ts` (runs in `npm run ui:test`, about 160 s): on the catalogued Solar
System every world with ground is drawn with a mean 550 nm reflectance within 10% of the kernel's mean albedo, and,
absolute, Callisto below 0.4, Ganymede below 0.45, Europa above 0.7. Run with the change removed it goes red
("venus: drawn 0.063 against the kernel's 0.800"; Callisto, Ganymede and every icy moon drawn at 1.000).

## Kernel mean against the catalogue (printed by the gate, main of 1 Dec)

| World | Kernel mean albedo | Drawn before | Drawn now | Measured geometric albedo |
|---|---|---|---|---|
| Mercury | 0.132 | 0.130 | 0.130 | 0.14 |
| Venus (ground) | 0.800 | 0.063 | 0.80 | 0.69 (cloud tops) |
| Earth (land) | 0.280 | 0.154 | 0.28 | 0.43 (whole disc) |
| Moon | 0.126 | 0.123 | 0.125 | 0.12 |
| Mars | 0.300 | 0.107 | 0.30 | 0.17 |
| Io | 0.114 | 0.105 | 0.11 | 0.62 |
| Europa | 0.935 | 1.000 | 0.939 | 0.68 |
| Ganymede | 0.245 | 1.000 | 0.244 | 0.44 |
| Callisto | 0.241 | 1.000 | 0.240 | 0.19 |
| Mimas | 0.278 | 1.000 | 0.277 | 0.60 |
| Enceladus | 0.251 | 1.000 | 0.250 | 1.00 |
| Tethys | 0.262 | 1.000 | 0.261 | 0.80 |
| Dione | 0.320 | 1.000 | 0.318 | 0.70 |
| Rhea | 0.247 | 1.000 | 0.245 | 0.70 |
| Iapetus | 0.280 | 1.000 | 0.278 | none |
| Miranda | 0.344 | 1.000 | 0.342 | 0.32 |
| Ariel | 0.247 | 1.000 | 0.246 | 0.39 |
| Umbriel | 0.248 | 1.000 | 0.247 | 0.21 |
| Titania | 0.287 | 1.000 | 0.286 | 0.27 |
| Oberon | 0.273 | 1.000 | 0.272 | 0.23 |
| Titan (ground) | 0.300 | 0.105 | 0.301 | 0.22 (haze) |
| Triton | 0.258 | 1.000 | 0.257 | 0.72 |
| Charon | 0.245 | 1.000 | 0.244 | 0.42 |
| Pluto | 0.246 | 1.000 | 0.245 | 0.52 |
| Ceres | 0.137 | 0.136 | 0.137 | 0.09 |

## What this shows (for the guide and the physics owners)

The picture now tells the kernel's truth, and the truth is uneven. Callisto, Umbriel, Titania, Oberon, Miranda and
the rocky worlds land close to their measured albedo. Saturn's and Neptune's icy moons do not: the kernel's dust lag
(IG1, `lag_share` with one time constant for every world) darkens Enceladus to 0.25 where it is 1.0, Rhea, Dione and
Tethys to about 0.3 where they are 0.7 to 0.8, Triton to 0.26 where it is 0.72. Those worlds were white before only
because the picture ignored the kernel. The cause is in the kernel (fresh resurfacing by plumes, the E ring's
sandblasting, frost from the air on Triton and Pluto are not in the lag), so it is a physics package, not a renderer
one, and no colour is tuned here. Io and Mars are already known (heat flow; PQ6). Callisto's hue is still clean
ice's (grey) rather than its lag's dust: the kernel says how bright, not what the darkening is made of.

## Not checked

No screenshot: cloud sessions draw True blank. Thirty-second eyeball list for a GPU machine: Sizes in True, Callisto
and Ganymede dark grey with bright crater spots; Europa still bright; Rhea, Enceladus and Triton now dark grey (the
kernel's lag, above).
