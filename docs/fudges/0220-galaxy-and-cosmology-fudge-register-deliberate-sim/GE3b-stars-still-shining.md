| Where | Instead of the physics | Why (as code/log says) | Real physics to replace it | Status |
|---|---|---|---|---|
| `packages/renderer/src/galaxy-motion.ts`, `SHINES` (GE3b) | 0.6 of the stars a companion made still shine, where its light tells no better | One less the kernel's `return_fraction`, 0.4; used only when no companion on the chart has both a body and torn stars | Tell it with the motion | plumbing |
