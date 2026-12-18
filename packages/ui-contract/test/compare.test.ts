// V14 in Node: the reference objects check; items come only from radius
// facts; the lineup sits on one true scale, marks what is under a pixel,
// draws a body that dwarfs the rest as a limb; the size words; and the
// chart's measurement from the scene's orbits.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkReferences, itemFromReference, itemFromSubject, layoutLineup, scaleBar, sizeWords, starColour, type ReferenceDoc } from "../src/compare.ts";
import { distanceWords, lightWords, separation } from "../src/measure.ts";
import type { SystemScene } from "../src/scene.ts";

const root = new URL("../../../", import.meta.url);
const json = (p: string) => JSON.parse(readFileSync(new URL(p, root), "utf8"));
const refs = json("packages/shell/src/documents/reference-objects.json") as ReferenceDoc;
const kestrel = json("packages/shell/src/documents/kestrel.scene.json") as SystemScene;
const ref = (id: string) => itemFromReference(refs.objects.find((o) => o.id === id)!);

test("the reference objects are well formed: one of each planet and star type, each with a linked reference", () => {
  assert.deepEqual(checkReferences(refs), []);
  const groups = new Set(refs.objects.map((o) => o.group));
  assert.deepEqual([...groups].sort(), ["moons", "remnants", "stars", "worlds"]);
  for (const t of ["gas-giant", "ice-giant", "sub-neptune", "rocky", "iron-rich", "brown-dwarf"]) assert.ok(refs.objects.some((o) => o.tags.includes(`class:${t}`)), t);
  for (const k of ["M", "K", "G", "F", "A", "B"]) assert.ok(refs.objects.some((o) => o.tags.includes(`spectral:${k}`)), k);
  assert.ok(checkReferences({ ...refs, objects: [{ ...refs.objects[0]!, radius_km: -1 }] }).length > 0);
  assert.ok(checkReferences({ schema: "x" }).length > 0);
});

test("items come only from radius facts; the view never guesses one", () => {
  const items = kestrel.subjects.map((s) => itemFromSubject(s, kestrel.title));
  const tarn = items.find((i) => i?.label === "Tarn")!;
  assert.ok(Math.abs(tarn.radius_km - 0.95 * 6371) < 1e-6);
  assert.equal(tarn.where, kestrel.title);
  const withoutRadius = kestrel.subjects.filter((s) => !s.facts.some((f) => f.field === "radius_earth" || f.field === "radius_sun"));
  for (const s of withoutRadius) assert.equal(itemFromSubject(s, "x"), null, s.label);
});

test("one true scale on one baseline; tiny bodies marked, never dropped; slots keep labels apart", () => {
  const items = [ref("earth"), ref("jupiter"), ref("moon"), ref("neutron-star")];
  const l = layoutLineup(items, 200, 800, "true", 12, 70);
  assert.equal(l.limb, null);
  assert.equal(l.placed.length, 4);
  const by = (id: string) => l.placed.find((p) => p.item.key === `ref:${id}`)!;
  // Same scale: radius ratio is the true ratio where both are above a pixel.
  assert.ok(Math.abs(by("jupiter").r / by("earth").r - 69911 / 6371) < 1e-9);
  assert.ok(by("jupiter").r * 2 <= 200 + 1e-9);
  assert.ok(by("neutron-star").tiny && by("neutron-star").r >= 1.5);
  // Slots: centres at least the slot apart.
  const xs = l.placed.map((p) => p.x);
  for (let i = 1; i < xs.length; i++) assert.ok(xs[i]! - xs[i - 1]! >= 70);
});

test("a body that dwarfs the rest becomes a limb, and the scale is set by the rest", () => {
  const l = layoutLineup([ref("sun"), ref("earth"), ref("moon")], 200, 800, "true", 12, 70);
  assert.equal(l.limb?.item.key, "ref:sun");
  assert.ok(l.limb!.x + l.limb!.r > 0 && l.limb!.x < 0, "the limb's edge shows at the left");
  const e = l.placed.find((p) => p.item.key === "ref:earth")!;
  assert.ok(Math.abs(e.r * 2 - 200) < 1, "Earth, the largest of the rest, fills the height");
  assert.ok(Math.abs(l.limb!.r / e.r - 695700 / 6371) < 1e-9, "the limb is at the same true scale");
  // The Sun is under twelve times Jupiter's radius, so with Jupiter in the row the Sun stays in the row too.
  assert.equal(layoutLineup([ref("sun"), ref("jupiter"), ref("earth")], 200, 800, "true", 12).limb, null);
  // At the default (five times the next) the Sun is a limb beside Jupiter.
  assert.equal(layoutLineup([ref("sun"), ref("jupiter"), ref("earth")], 200, 800).limb?.item.key, "ref:sun");
  // Two stars of similar size: no limb.
  assert.equal(layoutLineup([ref("sun"), ref("alpha-cen-b"), ref("earth")], 200, 800).limb, null);
});

test("log mode orders by size and is marked not to scale", () => {
  const l = layoutLineup([ref("neutron-star"), ref("earth"), ref("betelgeuse")], 200, 800, "log");
  const [a, b, c] = l.placed.map((p) => p.r);
  assert.ok(a! < b! && b! < c!);
  assert.ok(Number.isNaN(l.km_per_px));
});

test("size words, scale bar and star colours", () => {
  assert.equal(sizeWords(6371), "1.00 × Earth");
  assert.equal(sizeWords(69911), "1.00 × Jupiter");
  assert.equal(sizeWords(695700), "1.00 × Sun");
  assert.equal(sizeWords(531500000), "764 × Sun");
  assert.equal(sizeWords(1737.4), "0.27 × Earth");
  const b = scaleBar(100, 120);
  assert.equal(b.km, 10000);
  assert.equal(b.px, 100);
  assert.notEqual(starColour(3000), starColour(20000));
});

test("measure: distances between Kestrel's bodies from the scene's orbits", () => {
  const sub = (n: string) => kestrel.subjects.find((s) => s.label === n)!;
  const tarn = sub("Tarn");
  const star = kestrel.subjects.find((s) => s.kind === "star" && !s.orbit)!;
  const s1 = separation(kestrel, star.address, tarn.address)!;
  assert.ok(Math.abs(s1.now_au - tarn.orbit!.a_au) < 1e-12, "from the star: the orbit's radius");
  assert.ok(Math.abs(s1.light_s - (tarn.orbit!.a_au * 149_597_870.7) / 299_792.458) < 1e-6);
  const other = kestrel.subjects.find((s) => s.orbit && s.parent === tarn.parent && s !== tarn)!;
  const s2 = separation(kestrel, tarn.address, other.address)!;
  assert.ok(s2.range_au);
  assert.ok(s2.now_au >= s2.range_au[0] - 1e-12 && s2.now_au <= s2.range_au[1] + 1e-12);
  assert.equal(separation(kestrel, tarn.address, tarn.address), null);
  assert.equal(distanceWords(1), "1 AU (150 million km)");
  assert.equal(distanceWords(384400 / 149_597_870.7), "384,400 km");
  assert.equal(lightWords(499), "8.3 light minutes");
});

test("a subject brings its tilt, its day and its rings; a lineup that draws rings makes room for them", async () => {
  const { itemFromSubject, layoutLineup, reachKm } = await import("../src/compare.ts");
  const planet = { address: "p", label: "Ringed", kind: "planet", tags: [], facts: [{ field: "radius_earth", value: 9, source: "set" }, { field: "day_h", value: 10.7, source: "set" }], stamps: [], tilt_rad: 0.47 } as never;
  const ring = { address: "r", label: "Main ring", kind: "belt", parent: "p", tags: [], facts: [], stamps: [], ring: { inner_m: 7e7, outer_m: 1.4e8, tau: 1, albedo: 0.5 } } as never;
  const i = itemFromSubject(planet, "Here", [planet, ring])!;
  assert.equal(i.tilt_rad, 0.47);
  assert.equal(i.day_h, 10.7);
  assert.equal(i.locked, undefined, "a world the tides do not hold turns in the lineup");
  const held = itemFromSubject({ ...(planet as object), locked: true } as never, "Here")!;
  assert.equal(held.locked, true, "a locked world says so, so the Sizes lineup keeps it still (issue 1236)");
  assert.equal(i.rings?.[0]?.outer_km, 1.4e5);
  assert.equal(reachKm(i), 1.4e5);
  const other = { ...i, key: "q", rings: undefined };
  const flat = layoutLineup([i, other], 200, 2000, "true", 5, 0);
  const ringed = layoutLineup([i, other], 200, 2000, "true", 5, 0, true);
  const gap = (l: typeof flat) => l.placed[1]!.x - l.placed[0]!.x;
  assert.ok(gap(ringed) / ringed.placed[0]!.r > gap(flat) / flat.placed[0]!.r, "the ringed body takes its rings' room");
});

test("a lump takes the room of its long end where globes are drawn, and only there (RW16a)", () => {
  const rock = (key: string, lump_reach?: number) => ({ key, label: key, kind: "moon", tags: [], radius_km: 10, where: "Here", basis: "set", ...(lump_reach ? { lump_reach } : {}) });
  const gap = (l: ReturnType<typeof layoutLineup>) => l.placed[1]!.x - l.placed[0]!.x;
  const round = layoutLineup([rock("a"), rock("b")], 200, 2000, "true", 5, 0, true);
  const long = layoutLineup([rock("a", 1.6), rock("b", 1.6)], 200, 2000, "true", 5, 0, true);
  const chart = layoutLineup([rock("a", 1.6), rock("b", 1.6)], 200, 2000, "true", 5, 0);
  // Two lumps reaching 1.6 of their mean radius, centre to centre: at least their two long ends apart.
  assert.ok(gap(long) >= 2 * 1.6 * long.placed[0]!.r, `${gap(long)} against ${long.placed[0]!.r}`);
  assert.ok(gap(round) < 2 * 1.6 * round.placed[0]!.r, "round bodies keep their own room");
  assert.equal(gap(chart) / chart.placed[0]!.r, gap(round) / round.placed[0]!.r, "the flat chart draws discs: no extra room");
});

test("a Solar System reference body takes its day, tilt and rings from base-sol; the Sun its day from the sheet", () => {
  const sol = JSON.parse(readFileSync(new URL("../../../packs/base-sol/pack.json", import.meta.url), "utf8")).provides.other.systems.sol;
  const doc = JSON.parse(readFileSync(new URL("../../shell/src/documents/reference-objects.json", import.meta.url), "utf8")) as ReferenceDoc;
  const of = (id: string) => itemFromReference(doc.objects.find((o) => o.id === id)!, sol);
  const saturn = of("saturn");
  assert.ok(Math.abs(saturn.day_h! - 10.656) < 0.01, `${saturn.day_h}`);
  assert.ok(Math.abs((saturn.tilt_rad! * 180) / Math.PI - 26.73) < 1e-9);
  assert.ok(saturn.rings!.length >= 4 && saturn.rings!.every((r) => r.outer_km > r.inner_km));
  assert.ok(Math.abs(of("sun").day_h! - 609.12) < 0.1, `${of("sun").day_h}`);
  assert.equal(of("rigel").day_h, undefined, "no day on record: it stands still");
  assert.equal(itemFromReference(doc.objects.find((o) => o.id === "earth")!).day_h, undefined, "without base-sol, none");
});

test("a whole system's lineup fits the view in both scales: crowded rows narrow their slots instead of scrolling", () => {
  const items = ["sun", "mercury", "earth", "moon", "mars", "ceres", "jupiter", "saturn", "neptune", "titan", "europa"].map(ref);
  for (const mode of ["true", "log"] as const) {
    const l = layoutLineup(items, 220, 728, mode, 5, 76, true);
    assert.ok(l.width <= 728 + 1, `${mode}: ${l.width}`);
    assert.ok(l.slot < 76 && l.slot >= 28, `${mode} slot ${l.slot}`);
    for (let n = 1; n < l.placed.length; n++) assert.ok(l.placed[n]!.x > l.placed[n - 1]!.x, "in order, apart");
  }
  // Room to spare keeps the asked slot.
  assert.equal(layoutLineup([ref("earth"), ref("mars")], 220, 728, "true", 5, 76).slot, 76);
});

test("portraits (PQ1): every world one disc size in a grid that fits the width, rings in their own wider cell", async () => {
  const { layoutPortraits } = await import("../src/compare.ts");
  const sol = JSON.parse(readFileSync(new URL("../../../packs/base-sol/pack.json", import.meta.url), "utf8")).provides.other.systems.sol;
  const items = ["sun", "mercury", "earth", "moon", "mars", "ceres", "jupiter", "saturn", "neptune", "titan", "europa"].map((id) => itemFromReference(refs.objects.find((o) => o.id === id)!, sol));
  const desk = layoutPortraits(items, 1400, false);
  assert.equal(desk.placed.length, items.length);
  assert.ok(desk.disc >= 180, `${desk.disc}`);
  const saturn = desk.placed.find((p) => p.item.key.endsWith("saturn"))!;
  for (const p of desk.placed) {
    // One disc size for all, whatever the radius (absolute: a Sun and a Ceres both 180 px across).
    assert.equal(2 * p.r, desk.disc, `${p.item.label} ${p.r}`);
    assert.ok(p.cy! > 0 && p.cy! < desk.height, "inside the grid");
    assert.ok(p.x - p.r >= 0 && p.x + p.r <= 1400, `${p.item.label} inside the width`);
  }
  // Neighbours in a row never overlap: the ringed one takes its rings' room.
  const rows = new Map<number, typeof desk.placed>();
  for (const p of desk.placed) rows.set(p.cy!, [...(rows.get(p.cy!) ?? []), p]);
  assert.ok(rows.size >= 2, "wraps into rows");
  const halfW = (p: (typeof desk.placed)[number]) => Math.max(p.r, (p.r * (p.item.rings ? Math.max(...p.item.rings.map((r) => r.outer_km)) : p.item.radius_km)) / p.item.radius_km);
  for (const row of rows.values()) for (let n = 1; n < row.length; n++) assert.ok(row[n]!.x - halfW(row[n]!) >= row[n - 1]!.x + halfW(row[n - 1]!), `${row[n]!.item.label} clears ${row[n - 1]!.item.label}`);
  assert.ok(saturn.item.rings?.length, "the reference Saturn has rings");
  // A phone: two discs across.
  const phone = layoutPortraits(items.filter((i) => !i.rings), 390, true);
  assert.equal(phone.placed[0]!.cy, phone.placed[1]!.cy, "two to a row");
  assert.notEqual(phone.placed[1]!.cy, phone.placed[2]!.cy);
  assert.ok(phone.placed[1]!.x + phone.placed[1]!.r <= 390);
});

test("a canvas never passes the GPU's largest picture: the shoot's tall portrait grid at scale 2 (PQ1)", async () => {
  const { canvasScale, MOST_CANVAS_PX } = await import("../src/compare.ts");
  // The 4070 shoot: a 1400 x 1000 window at device scale 2 laid a 1346 x 8716 grid, and every globe drew blank.
  const k = canvasScale(1346, 8716, 2);
  assert.ok(Math.round(8716 * k) <= 8192 && Math.round(1346 * k) <= 8192, `${k}`);
  assert.equal(MOST_CANVAS_PX, 8192);
  assert.equal(canvasScale(1400, 300, 2), 2, "a lineup keeps the screen's sharpness");
  assert.equal(canvasScale(1400, 300, 3), 2, "at most 2");
  assert.equal(canvasScale(1400, 300, 0), 1);
});
