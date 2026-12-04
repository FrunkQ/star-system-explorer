| Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|
| `packs/base-physics/formulas/light.json` `sse.light.seen_in_the_dark` (Last light, First glow) | The light on the eye is weighed by the day eye (the CIE photopic curve) and compared with a full-field threshold measured for the night eye (Dey et al. 2020, 499 nm). | The night eye's curve (CIE 1951 scotopic) is not on the sheet yet; FH5's eye blocks bring it. | Weigh the light by the scotopic curve for the threshold, as the FH5 eye blocks will. | open |
