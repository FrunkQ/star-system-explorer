| # | Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|---|
| GV1-wheels | `packages/renderer/src/ground-built.ts` `onWheels`, `HEADLAMP_DOWN` | A parked vehicle rests on rigid wheels, its body square to the ground they touch, and its headlamps dip 6 degrees | No suspension or tyre give is stated for either vehicle; the dip lights the ground some ten vehicle heights ahead | Wheel and suspension stiffness from the part, loaded by the world's gravity | Open; the driving work (GV2) needs it |
