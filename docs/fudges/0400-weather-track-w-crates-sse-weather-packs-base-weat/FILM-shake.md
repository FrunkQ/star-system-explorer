| Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|
| FILM-shake. `SHAKE_A_G`, `filmShake` in `packages/renderer/src/landing-film.ts` | The view swings a fixed small angle for each g of the kernel's jolt (`sse.flight.rough_ride`), at three fixed rates; the craft's tilt is three sines a direction, sized to the kernel's own root mean square | How a seat and a camera's mount give was never worked out, and the true swing is random | The mount's own spring, and a random swing with the craft's own spectrum | stand-in |
