# Fudges: a craft flying in by night (TV22)

| # | Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|---|
| TV22-night-flight | `packages/renderer/src/streaming.ts` `AIR_SOFT`, `packages/renderer/src/lit-rooms.ts` `CABIN_NIGHT_NITS` | The glowing air round a craft comes to its full light a fifth of its radius in from its rim, the same at every height; a cabin flown by night is lit at 0.5 cd/m², a dimmed instrument panel's, and turned up by the star's height | A real layer has depth, so it fades at its rim; crews turn the cabin down to see out. ESTIMATED, both figures typed | The layer's depth from the craft's speed and the air's density; a setting for a craft's own night lights | Open |
