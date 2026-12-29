// The launch pads any campaign can stand by a base (LP2): set out by the renderer's own launchPad for a rocket of each
// size, and kept in scripts/launch-pads.json, which scripts/build-base-parts.py puts in the parts pack.
// Usage: node scripts/launch-pads.mjs   (then python3 scripts/build-base-parts.py)
import { writeFileSync } from "node:fs";
import { STANDING_PADS, standingPad } from "../packages/renderer/src/launch-pad.ts";

writeFileSync(new URL("launch-pads.json", import.meta.url), `${JSON.stringify(STANDING_PADS.map(standingPad), null, 1)}\n`);
