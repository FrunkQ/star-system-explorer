// Goldilocks and the mine on it, as they grew: the asteroid is one of the app's own generated small bodies (the kernel's
// `small_shape`, held in rock-asked.json by ask-rock.mjs), and what stands on it is counted from the kernel's sums for
// eighty people. One end is cut flat, a stepped shaft goes down from it with lifts on trusses inside, and the homes, the
// silos and the crushers stand round the shaft's edge; power and cooling are on a mast at the far end, as the app's own
// works on an asteroid has them (`makeRock`). Where each thing stands is ours. Writes goldilocks.json beside this file,
// which build_craft.py puts in the pack. Run: node scripts/for-all-mankind/rock.mjs [--check]
import { readFileSync, writeFileSync } from "node:fs";
import { makeRock } from "../../packages/renderer/src/base-rock.ts";
import { plantOf, tanksOf } from "../../packages/renderer/src/base-farm.ts";
import { faceReach, pitVolume, pitWalls, rockLength, rockMesh, rockPaint } from "../../packages/renderer/src/mined-rock.ts";

const root = new URL("../../", import.meta.url);
const read = (p) => JSON.parse(readFileSync(new URL(p, root), "utf8"));
const asked = read("scripts/for-all-mankind/rock-asked.json");
const palette = read("packs/base-parts/pack.json").provides.other.palette;
const rules = read("packs/base-ships/pack.json").provides.other.base_design;
const parts = new Map(palette.parts.map((p) => [p.id, p]));
const near = (x) => Math.round(x * 100) / 100;

const PEOPLE = asked.asks.base.population;
const { shape: figure, base, station } = asked;
const seed = asked.asks.shape.address;
const axis = figure.axes_m[0];

/** How far out the first camp stands, before there is a shaft to stand round, m. */
const CAMP = 25;
/** The mine by its days (ours; the show has the station at work by 2012): how far along the long axis the end is cut, how much
 * of the five years' digging `base_sums` gives eighty people is done, the shaft's edge, and how many crushers are up. */
const RIM = 58;
const DAYS = [
  { from: "2005-03-01", face: 0.98, dug: 0, crushers: 0, why: "the first camp, on a small flat cut at one end" },
  { from: "2007-06-01", face: 0.93, dug: 0.5, crushers: 1, why: "the end cut back and the shaft begun" },
  { from: "2009-06-01", face: 0.93, dug: 0.75, crushers: 2, why: "the shaft deeper, a second crusher beside it" },
  { from: "2012-01-01", face: 0.93, dug: 1, crushers: 2, why: "as deep as eighty people dig in five years" },
];

/** What a shut mesh holds, m3. */
function held(s) {
  const p = rockMesh(s, 96).positions;
  let v = 0;
  for (let i = 0; i < p.length; i += 9) v += (p[i] * (p[i + 4] * p[i + 8] - p[i + 5] * p[i + 7]) - p[i + 1] * (p[i + 3] * p[i + 8] - p[i + 5] * p[i + 6]) + p[i + 2] * (p[i + 3] * p[i + 7] - p[i + 4] * p[i + 6])) / 6;
  return v;
}
const bare = (face) => ({ seed, figure: { ...figure, lobes: [] }, face_m: near(face * axis) });
/** As it was found: whole, its nose reached at 1.02 of its half length. */
const found = bare(1.02);
const rockOf = (d) => {
  const s = bare(d.face);
  const left = d.dug * base.pit_m3 - (held(found) - held(s));
  if (!d.dug) return s;
  if (left <= 0) throw new Error(`${d.from}: the flat alone is more than was dug`);
  const deep = left / pitVolume({ rim_m: RIM, deep_m: 1, benches: 6 });
  return { ...s, pit: { rim_m: RIM, deep_m: near(deep), benches: 6 } };
};

const elements = [];
/** One thing and where it was from each day on. */
const thing = (key, part, placements, why) => elements.push({ key, part, placements, why });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** A place for every day from `since`, said again only when it changes. */
const byDay = (since, at) => {
  const out = [];
  for (const [i, d] of DAYS.entries()) {
    if (i < since) continue;
    const p = at(d, i);
    if (!out.length || !same(p, out.at(-1).p)) out.push({ from: d.from, p });
  }
  return out.map(({ from, p }) => ({ from, ...p }));
};

const wide = near(figure.axes_m[1]);
const asRock = (rock) => ({ length_m: near(rockLength(rock)), radius_m: wide, paint: rockPaint(figure), rock });
const rocks = DAYS.map(rockOf);
thing("rock", "works-rock", [{ from: "2003-01-01", ...asRock(found) }, ...DAYS.map((d, i) => ({ from: d.from, ...asRock(rocks[i]) }))], "one of the app's own generated asteroids, 1.1 km long as the show has it; the cut and the shaft are what was dug");

// What stands on the flat, going round it: homes together, then what they breathe, drink and burn, then the ore.
const can = parts.get("habitat-10m");
const cans = Math.ceil(station.volume_m3 / can.figures.volume_m3.v);
const homes = Array.from({ length: cans }, (_, i) => ({ key: `home-${i + 1}`, part: can.id, length_m: can.shape.length_m, radius_m: can.shape.radius_m, paint: "#D3D0C6" }));
const kept = tanksOf(base, (k) => ["#C9C5B8", "#C8602C", "#8E9291"][k % 3]);
const [stores, ore] = [kept.filter((x) => !x.key.startsWith("ore")), kept.filter((x) => x.key.startsWith("ore"))];
const works = plantOf(rules.purposes.find((p) => p.id === "mining"), PEOPLE, palette);
const crusher = parts.get(works[0]).shape;
const quay = { key: "quay", part: "truss", length_m: 36, radius_m: 1.4, paint: "#B8792E" };

/** Clocks round a ring so nothing touches its neighbour: `gaps` metres between, and the runs spread by what is left. */
function round(runs, ring) {
  const turn = (m) => (360 * m) / (2 * Math.PI * ring);
  const total = runs.flat().reduce((t, x) => t + turn(x.wide), 0);
  const gap = (360 - total) / runs.length;
  if (gap < turn(2)) throw new Error("the flat is too small for what stands on it");
  let at = 0;
  const out = new Map();
  for (const r of runs) {
    for (const x of r) (out.set(x.key, near(at + turn(x.wide) / 2)), (at += turn(x.wide)));
    at += gap;
  }
  return out;
}
const w = (x) => ({ ...x, wide: 2 * x.radius_m + 1.2 });
const mills = works.map((id, i) => ({ key: `crusher-${i + 1}`, part: id, wide: crusher.span_m + 3 }));
const deepest = crusher.radius_m;
/** How far a crusher's corner is from the middle of the flat, lying along the ring. */
const corner = (ring) => Math.hypot(ring + deepest, crusher.span_m / 2);
const ring = near(RIM + deepest + 4);
const half = Math.ceil(ore.length / 2);
const clocks = round([[...homes.map(w), w(quay)], [mills[0], ...ore.slice(0, half).map(w)], stores.map(w), [mills[1], ...ore.slice(half).map(w)]], ring);
const camp = round([[...homes.map(w)], [w(quay)], stores.map(w)], CAMP);
const onFace = (x, k) => ({ on: "rock", place: "front", ring_m: k ? ring : CAMP, clock_deg: (k ? clocks : camp).get(x.key), length_m: x.length_m, radius_m: x.radius_m, ...(x.paint ? { paint: x.paint } : {}) });
for (const x of [...homes, quay, ...stores]) thing(x.key, x.part, byDay(0, (_, i) => onFace(x, i)), x === quay ? "a tower for ships to lie at" : homes.includes(x) ? `room for ${PEOPLE} people` : "what they keep, by the kernel's sums");
thing("dock", "docking-port", [{ from: DAYS[0].from, on: "quay", place: "front" }], "where ships come in");
for (const x of ore) thing(x.key, x.part, byDay(1, (_, i) => onFace(x, i)), "ten days' ore");
mills.forEach((m, i) => {
  const first = DAYS.findIndex((d) => d.crushers > i);
  const c = clocks.get(m.key);
  thing(m.key, m.part, byDay(first, () => ({ on: "rock", place: "front", ring_m: ring, clock_deg: c, turn_deg: near(90 - c), paint: i ? "#8A8E8D" : "#B8792E" })), "crushes what comes up");
});
const lastPit = rocks.at(-1).pit;
thing("lifts", "works-lift", byDay(1, (_, i) => {
  const p = rocks[i].pit;
  return { on: "rock", place: "front", sink_m: p.deep_m, length_m: near(p.deep_m + 0.6 * RIM), radius_m: near(0.88 * pitWalls(p).at(-1).r_m), paint: "#C98A35" };
}), "lifts on trusses, from the shaft's floor to over its edge");
for (let b = 0; b < lastPit.benches; b++)
  for (let i = 0; i < 3; i++)
    thing(`lamp-${b + 1}-${i + 1}`, "area-light", byDay(1, (_, k) => {
      const wall = pitWalls(rocks[k].pit)[b];
      return { on: "rock", place: "front", ring_m: near(0.94 * wall.r_m), clock_deg: 60 * (b % 2) + 120 * i, sink_m: near(wall.from_m + 1) };
    }), "a lamp on the shaft's wall");

// Power and cooling at the far end, as the app's own works on an asteroid has them.
const own = makeRock({ name: "", people: PEOPLE, purpose: "mining", seed: 1 }, rules, palette, station, base, { seed, figure }).recipe.parts;
const mast = new Set(["mast"]);
for (const p of own) if (mast.has(p.on)) mast.add(p.key);
for (const { key, part, ...at } of own.filter((p) => mast.has(p.key))) thing(key, part, [{ from: DAYS[0].from, ...at }], "power, cooling and the reactor's shield, sized by the kernel's sums");

for (const [i, d] of DAYS.entries()) {
  const [reach, need] = [faceReach(rocks[i]), i ? corner(ring) : CAMP + can.shape.radius_m];
  if (need > reach) throw new Error(`${d.from}: the flat reaches ${reach} m and ${need} m is wanted`);
}
const text = JSON.stringify({ seed, days: DAYS.map(({ from, why }) => ({ from, why })), elements }, null, 1) + "\n";
const file = new URL("goldilocks.json", import.meta.url);
if (process.argv.includes("--check")) {
  if (readFileSync(file, "utf8") !== text) throw new Error("stale: run node scripts/for-all-mankind/rock.mjs");
} else {
  writeFileSync(file, text);
  console.log(DAYS.map((d, i) => `${d.from} ${near(rockLength(rocks[i]))} m, flat ${near(faceReach(rocks[i]))} m, pit ${JSON.stringify(rocks[i].pit ?? null)}`).join("\n"), "\nfound", near(rockLength(found)), "ring", ring, "elements", elements.length);
}
