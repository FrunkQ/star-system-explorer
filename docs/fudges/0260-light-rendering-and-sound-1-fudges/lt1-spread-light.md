| Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|
| `renderer/src/lights.ts` `lampLux`, `lampGlow` with `spread_m` (LT1) | Many lamps rolled into one (a city) light the ground as one lamp lifted off it by the spread's radius, I / (d² + s²), and glow in the air the same way | No city has its own lamps yet; the stand-in keeps the total light and never makes an infinitely bright spot under the city's middle | A city's lamps from its own layout (megastructures design MG3), summed, or drawn one by one near the eye | stand-in |
