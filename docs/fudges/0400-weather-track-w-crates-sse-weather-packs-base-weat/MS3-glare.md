| Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|
| MS3-glare. `GLARE` in `packages/renderer/src/lamp-glare.ts`, `LAMP_DOT` in `packages/renderer/src/surface-lander.ts` | A running light's glare in the Shipyard has one size on the screen, and a landed ship's lamp never draws smaller than a dot | The Shipyard has no exposure to work a glare from, and a real lamp is far smaller than a dot of the screen | Scatter in the eye or lens from the lamp's own light at the camera's exposure, as the ground view's own glow does | stand-in |
