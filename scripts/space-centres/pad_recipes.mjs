// The models of the space centres' pads (LS1), set out by the launch pad's own builder (packages/renderer/src/launch-pad.ts,
// LP2) for the rockets that flew from each: `pad-recipes.json`, which build.py stands at the real places.
// Usage: node scripts/space-centres/pad_recipes.mjs [--check]
import { readFileSync, writeFileSync } from "node:fs";
import { launchPad } from "../../packages/renderer/src/launch-pad.ts";

const here = new URL("./", import.meta.url);
const { pads } = JSON.parse(readFileSync(new URL("pads.json", here), "utf8"));

// A pad is set out for the tallest rocket it held and the widest foot, each to the next of these, metres, so that pads of
// one kind and size share a model.
const TALL = [20, 30, 40, 50, 60, 75, 110, 125];
const WIDE = [2, 3.5, 5, 8, 10.5, 12.5, 17];
// The launch catalogue gives a rocket's own width. Those with boosters strapped on stand on a wider foot, metres across,
// from their published plans, to about a metre.
const FEET = [
  [/^(Soyuz|Molniya|Voskhod|Vostok|Sputnik|Luna)/, 10.3], [/^N-1 11A52/, 17], [/^Energiya/, 17], [/^Ariane (5|6)/, 11.6], [/^Ariane 4/, 8], [/^H-?I?II?[AB]?/, 8], [/^H3/, 10],
  [/^Delta 4H/, 15.3], [/^Delta 4M/, 8], [/^Atlas V 5/, 8.5], [/^Titan (III[CDE]|34D|4)/, 10], [/^(Chang Zheng 5|LVM3)/, 11.6], [/^Chang Zheng (2F|3B|3C|6A|7|8)/, 8],
  [/^GSLV/, 7.5], [/^PSLV/, 5], [/^Angara A5/, 9], [/^Falcon Heavy/, 12.2], [/^Delta (2|7)/, 4.9], [/^New Glenn/, 8],
];
const footOf = (p) => Math.max(p.width_m, ...p.rockets.map((r) => FEET.find(([like]) => like.test(r))?.[1] ?? 0));
const next = (list, v) => list.find((x) => x >= v) ?? list.at(-1);
/** A small rocket's pad, or an early one, was a ring on legs with a light mast; the rest are a table over a trench. */
const lookOf = (p) => (p.height_m <= 24 || (p.height_m <= 42 && p.from < "1990") ? "frontier" : "modern");

// Where a rocket is caught by its tower as it comes back: each tower's own height, and its arms' length, metres.
const CATCH = {
  "Starbase OLP1": { tower_m: 146, arm_m: 36, why: "the tower's height is the one filed with the FAA (479 ft, as Wikipedia cites it); its arms' length is from press reports read in summary, and the rest is our guess" },
  "Starbase OLP2": { tower_m: 144.5, arm_m: 26, why: "the tower's height (474 ft) and its shorter arms are from a fan wiki and press reports read in summary, and the rest is our guess" },
};

const models = {};
const held = {};
for (const p of pads) {
  if (p.site === "Kennedy Space Center") continue;
  const own = CATCH[`${p.site} ${p.names[0]}`];
  if (own) {
    const [length_m, width_m] = [next(TALL, p.height_m), p.width_m];
    const pad = launchPad({ look: "catch", rocket: { length_m, width_m }, tower_m: own.tower_m, catch: { stand: "open", arm_m: own.arm_m } });
    const id = `pad-catch-${p.names[0].toLowerCase()}`;
    models[id] = { look: "catch", length_m, width_m, radius_m: pad.radius_m, clear_m: pad.clear_m, why: own.why, parts: pad.build.parts };
    held[`${p.site} ${p.names[0]}`] = id;
    continue;
  }
  const [look, length_m, width_m] = [lookOf(p), next(TALL, p.height_m), next(WIDE, footOf(p))];
  const id = `pad-${look}-${length_m}x${String(width_m).replace(".", "-")}`;
  if (!models[id]) {
    const pad = launchPad({ look, rocket: { length_m, width_m } });
    models[id] = { look, length_m, width_m, radius_m: pad.radius_m, clear_m: pad.clear_m, parts: pad.build.parts };
  }
  held[`${p.site} ${p.names[0]}`] = id;
}

// Launch Complex 39, in its three lives: the Moon rocket's mount and red tower, the Shuttle's fixed tower on the pad's west,
// and Falcon's own low mount.
const saturn = launchPad({ look: "apollo", rocket: { length_m: 110.6, width_m: 10.06, hold_m: 3.7, widths_m: [[0, 10.06], [67, 6.6], [92, 3.9]] } });
const falcon = launchPad({ look: "modern", rocket: { length_m: 70, width_m: 12.2 } });
const kennedy = {
  radius_m: saturn.radius_m,
  apollo: saturn.build.parts.filter((p) => !/^tank-/.test(p.key)),
  falcon: falcon.build.parts.filter((p) => p.key === "mount" || p.key.startsWith("clamp")).map((p) => ({ ...p, key: `${p.key}-falcon`, on: p.on === "mount" ? "mount-falcon" : p.on })),
};

const round = (_k, v) => (typeof v === "number" ? Math.round(v * 1e4) / 1e4 : v);
const text = `${JSON.stringify({ about: "Written by scripts/space-centres/pad_recipes.mjs: do not edit by hand.", models, held, kennedy }, round, 1)}\n`;
const file = new URL("pad-recipes.json", here);
if (process.argv.includes("--check")) {
  if (readFileSync(file, "utf8") !== text) {
    console.error("scripts/space-centres/pad-recipes.json is stale: run node scripts/space-centres/pad_recipes.mjs, then build.py");
    process.exit(1);
  }
} else writeFileSync(file, text);
console.log(`${Object.keys(models).length} pad models for ${Object.keys(held).length} pads`);
