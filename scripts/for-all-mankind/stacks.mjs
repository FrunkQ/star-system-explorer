// The real launchers the For All Mankind timeline stands on its pads, laid out by the Shipyard's own rocket layout
// from the Spaceflight history parts pack, each with what it carried on top. Writes rocket-stacks.json beside this
// file, which build_craft.py puts in the pack. Run: node scripts/for-all-mankind/stacks.mjs [--check]
import { readFileSync, writeFileSync } from "node:fs";
import { rocketRecipe } from "../../packages/renderer/src/rockets.ts";

const root = new URL("../../", import.meta.url);
const read = (p) => JSON.parse(readFileSync(new URL(p, root), "utf8"));
const src = "store-packs/spaceflight-parts";
const parts = [read("packs/base-parts/pack.json").provides.other.palette.parts, ...["parts", "rockets", "craft-parts", "studies"].map((f) => read(`${src}/builds/${f}.json`).parts)].flat();
const rockets = read(`${src}/builds/rockets.json`).rockets;
const designs = read(`${src}/pack.json`).provides.other.designs;

/** A real craft's parts, set on part `on` of the stack. */
const load = (id, at) => {
  const got = designs.find((d) => d.id === id).made.build.parts;
  return got.map((p) => ({ ...p, key: `load-${p.key}`, ...(p.on ? { on: `load-${p.on}` } : at), ...(p.mass_in ? { mass_in: `load-${p.mass_in}` } : {}), ...(p.sym ? { sym: `load-${p.sym}` } : {}) }));
};
const adaptor = (on, L, R, narrow) => ({ key: "adaptor", part: "hull-section", on, place: "front", length_m: L, radius_m: R, ends: [1, narrow], paint: { base: "#E8E6DF" } });

const STACKS = [
  ["saturn-v-apollo", "saturn-v", "Saturn V with Apollo", 1967, (top) => [adaptor(top, 8.5, 3.3, 0.6), ...load("apollo-csm", { on: "adaptor", place: "front" })]],
  ["saturn-v-cargo", "saturn-v-2", "Saturn V with a station or base", 1973, (top) => [adaptor(top, 25, 3.3, 1), { key: "nose", part: "hull-section", on: "adaptor", place: "front", length_m: 8, radius_m: 3.3, ends: [1, 0.2], paint: { base: "#E8E6DF" } }]],
  ["saturn-ib-apollo", "saturn-ib", "Saturn IB with Apollo", 1968, (top) => [adaptor(top, 8.5, 3.3, 0.6), ...load("apollo-csm", { on: "adaptor", place: "front" })]],
  ["n1", "n-1-11a52", "N1", 1969],
  ["soyuz-rocket", "soyuz-u", "Soyuz rocket", 1973],
  ["proton", "proton-k", "Proton", 1967],
  ["space-shuttle-stack", "space-shuttle", "Space Shuttle on its tank and boosters", 1981],
  ["energia-buran", "energiya-buran", "Energia with Buran", 1983, () => load("buran-orbiter", { on: "s1", place: "hull", along: 0.42, clock_deg: 0 })],
  ["titan-iiie", "titan-iiie", "Titan IIIE with Centaur", 1974],
];

const out = STACKS.map(([id, rocket, name, year, more]) => {
  const { build, notes } = rocketRecipe(rockets.find((r) => r.id === rocket), { parts });
  if (notes.length) throw new Error(notes.join("; "));
  const top = build.parts.filter((p) => /^s\d+$/.test(p.key)).at(-1).key;
  return { id, rocket, name, year, parts: [...build.parts, ...(more?.(top) ?? [])] };
});
const text = JSON.stringify(out, null, 1) + "\n";
const file = new URL("scripts/for-all-mankind/rocket-stacks.json", root);
if (process.argv.includes("--check")) {
  if (readFileSync(file, "utf8") !== text) throw new Error("stale: run node scripts/for-all-mankind/stacks.mjs");
} else writeFileSync(file, text);
