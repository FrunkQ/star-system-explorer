// The sizes of the app's own ready-made designs (DK2), written into packs/base-parts/pack.json: how long, wide and high
// each is in its states, and the way in and the room behind each door, as the Shipyard writes them when it keeps one
// (renderer door-sizes.ts). The kernel reads them when an order stops a ship inside another with nobody looking.
// Usage: node scripts/door-sizes.mjs [--check]
import { readFileSync, writeFileSync } from "node:fs";
import { designSizes } from "../packages/renderer/src/door-sizes.ts";
import { stackPalette } from "../packages/ui-contract/src/index.ts";

const file = new URL("../packs/base-parts/pack.json", import.meta.url);
const was = readFileSync(file, "utf8");
// The file keeps its numbers as they were typed, so a design's sizes go in as text and nothing else is written again.
const own = /\n {5}"sizes": \{\n(?: {6}.*\n)* {5}\},/g;
const bare = was.replace(own, "");
const other = JSON.parse(bare).provides.other;
const palette = stackPalette(other.palette, []);
let now = bare;
for (const d of other.designs) {
  const sizes = d.made.build ? designSizes(d.made.build, d.states ?? [], palette) : null;
  if (!sizes) continue;
  const id = `\n     "id": ${JSON.stringify(d.id)},`;
  const at = now.indexOf(id, now.indexOf('\n   "designs": ['));
  if (at < 0) throw new Error(`no design ${d.id} to write the sizes of`);
  const text = JSON.stringify(sizes, null, 1).replace(/\n/g, "\n     ");
  now = `${now.slice(0, at + id.length)}\n     "sizes": ${text},${now.slice(at + id.length)}`;
}
JSON.parse(now);
if (process.argv.includes("--check")) {
  if (now !== was) {
    console.error("packs/base-parts/pack.json: its designs' sizes are out of date; run node scripts/door-sizes.mjs");
    process.exit(1);
  }
} else if (now !== was) writeFileSync(file, now);
