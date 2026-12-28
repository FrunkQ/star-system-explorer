// The space centres pack (LS1): every real pad stands on its own days with a model that builds, a site is one pin on the
// map, and a laid way may be wider than its kind.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { besideSpot, heldList, heldPins, heldPlaces, MARKED_MOST } from "../../views/surface/src/held-here.ts";
import { bundlePack, type PartsPalette } from "../../ui-contract/src/index.ts";
import { craftModel, heldBuilds } from "../src/assembly.ts";
import { builtModel, standThings, type BuiltModel, type BuiltThing } from "../src/ground-built.ts";
import { WAY_HALF_M, wornGround } from "../src/ground-tracks.ts";

const DIR = new URL("../../../store-packs/space-centres/", import.meta.url);
const text = (p: string) => readFileSync(new URL(p, DIR), "utf8");
const json = (p: string) => JSON.parse(text(p));
const PALETTE = JSON.parse(readFileSync(new URL("../../../packs/base-parts/pack.json", import.meta.url), "utf8")).provides.other.palette as PartsPalette;
const bundled = (dir: URL) => {
  const read = (p: string) => JSON.parse(readFileSync(new URL(p, dir), "utf8"));
  return bundlePack(read("pack.json"), read, (d) => readdirSync(new URL(d, dir)).map((f) => `${d}${f}`)).pack;
};
const PACK = bundled(DIR);
const ROWS = json("logs/index.json").logs as { construct: string; name: string; site: string; from_s: number; to_s: number | null }[];
const EARTH = "u:anything/sys:sol/body:earth";
const at = (day: string) => (Date.parse(`${day}T12:00:00Z`) - Date.UTC(2000, 0, 1, 12)) / 1000;
const standing = (day: string) => heldPlaces([PACK], EARTH, at(day));

test("every building and pad has a model that builds, on the day it first stood", () => {
  const seen = new Set<string>();
  for (const r of ROWS) {
    const m = craftModel([PACK], r.construct, "2026-12-01");
    assert.ok(m, r.construct);
    if (seen.has(m.assembly!)) continue;
    seen.add(m.assembly!);
    assert.ok(m.build.parts.length, `${r.construct} stands`);
    const b = builtModel(m.build, PALETTE);
    assert.ok(b && b.bounds[1][0] - b.bounds[0][0] > 0.5, m.assembly);
  }
  assert.ok(seen.size < 65, `pads of one kind and size share a model: ${seen.size}`);
});

test("a pad stands from when it was built until it closed, and its deck after that", () => {
  const names = (day: string) => standing(day).filter((p) => p.site === "Cape Canaveral").map((p) => p.name);
  assert.ok(!names("1961-10-26").includes("Launch Complex 34"));
  assert.ok(names("1968-10-01").includes("Launch Complex 34") && !names("1968-10-01").includes("Launch Complex 34 (closed)"));
  assert.ok(!names("1969-07-16").includes("Launch Complex 34") && names("1969-07-16").includes("Launch Complex 34 (closed)"));
  // Kennedy in the week of Apollo 11 has its hall and both pads, and no Shuttle hangar.
  const ksc = standing("1969-07-16").filter((p) => p.site === "Kennedy Space Center").map((p) => p.name);
  assert.ok(["Vehicle Assembly Building", "Launch Pad 39A", "Launch Pad 39B"].every((n) => ksc.includes(n)));
  assert.ok(!ksc.some((n) => n?.startsWith("Orbiter")));
});

test("a space centre is one pin on the world's map, and a heading in the list with everything there under it", () => {
  const all = standing("2026-12-01");
  assert.ok(all.length > 120, `${all.length} stand in 2026`);
  const pins = heldPins(all);
  assert.equal(pins.length, new Set(all.map((p) => p.site)).size);
  assert.ok(pins.length <= MARKED_MOST);
  const ksc = pins.find((p) => p.name === "Kennedy Space Center")!;
  assert.equal(ksc.id, "held:ksc-vab", "on the biggest thing there");
  const list = heldList(all);
  assert.equal(list.reduce((n, g) => n + g.places.length, 0), all.length);
  assert.ok(list.every((g) => g.site));
});

test("things of no site keep a pin and a line each, ahead of the sites", () => {
  const lone = { id: "held:x", kind: "landing", name: "A lander", lat_deg: 0, lon_deg: 0, size_m: 0, notable: true, from: "place" as const };
  const all = [...standing("2026-12-01"), lone];
  assert.ok(heldPins(all).some((p) => p.id === "held:x" && p.name === "A lander"));
  assert.deepEqual(heldList(all)[0], { site: null, places: [lone] });
});

test("a laid way is as wide as it says, else as wide as its kind", () => {
  const end = (half_m?: number) => ({ at_m: [0, 0] as [number, number], radius_m: 5, ways: [{ kind: "road" as const, points: [[0, 0], [100, 0]] as [number, number][], ...(half_m ? { half_m } : {}) }] });
  const widest = (half?: number) => Math.max(...wornGround([end(half)]).filter((s) => s.ax !== s.bx).map((s) => s.r));
  assert.equal(widest(6.1), 6.1);
  assert.equal(widest(), WAY_HALF_M.road);
  // Both of Kennedy's lanes to both pads, once the second pad was there; only the first pad's before it.
  const ways = (day: string) => craftModel([PACK], "ksc-vab", day)!.build.ways?.length;
  assert.equal(ways("1966-06-01"), 2);
  assert.equal(ways("1969-07-16"), 4);
});

test("a rocket a pack stands at a pad stands on the pad's table, whatever tower is there that year", () => {
  // For All Mankind's own Apollo 11, which that pack stands at the middle of 39A.
  const packs = ["spaceflight-parts", "starship-parts", "for-all-mankind-parts", "for-all-mankind"].map((p) => bundled(new URL(`../${p}/`, DIR)));
  const m = craftModel(packs, "FAM-rocket-apollo-11-1969-jul-16", "1969-07-15")!;
  const saturn = builtModel(m.build, { ...PALETTE, parts: [...PALETTE.parts, ...heldBuilds(packs).parts] })!;
  assert.ok(saturn && !saturn.slab && !saturn.table);
  const thing = (id: string, model: BuiltModel, at_m: [number, number]): BuiltThing => ({ id, name: id, at_m, model, wrecked: false });
  for (const [day, high] of [["1969-07-15", 29.5], ["1985-07-01", 29.5], ["2020-05-30", 25.4]] as const) {
    const pad = builtModel(craftModel([PACK], "ksc-pad-a", day)!.build, PALETTE)!;
    const all = standThings([thing("rocket", saturn, [50, -40]), thing("pad", pad, [0, 0]), thing("far", saturn, [900, 0])], () => 3);
    const [rocket, , far] = all;
    assert.ok(Math.abs(rocket!.stand.origin[2] - (3 + high)) < 0.6, `${day}: ${rocket!.stand.origin}`);
    assert.deepEqual(rocket!.thing.at_m.map((v) => Math.abs(Math.round(v))), [0, 0]);
    assert.ok(Math.abs(far!.stand.origin[2] - 3) < 1, "one off the pad stands on the ground");
    // Nothing of the pad runs through it but what holds it.
    const bare = builtModel({ ...craftModel([PACK], "ksc-pad-a", day)!.build, parts: craftModel([PACK], "ksc-pad-a", day)!.build.parts.filter((p) => !/^(arm|clamp)/.test(p.key)) }, PALETTE)!;
    for (let i = 0; i < bare.positions.length; i += 3) assert.ok(bare.positions[i]! < high + 0.6 || Math.hypot(bare.positions[i + 1]!, bare.positions[i + 2]!) > 5, day);
  }
});

/** How far a point of the ground is from a triangle laid flat on it, m; 0 under it. */
function under(t: readonly number[], x: number, y: number): number {
  const turn = (i: number, j: number) => (t[j]! - t[i]!) * (y - t[i + 1]!) - (t[j + 1]! - t[i + 1]!) * (x - t[i]!);
  const s = [turn(0, 2), turn(2, 4), turn(4, 0)];
  if (s.every((v) => v > 0) || s.every((v) => v < 0)) return 0;
  const side = (i: number, j: number) => {
    const [dx, dy] = [t[j]! - t[i]!, t[j + 1]! - t[i + 1]!];
    const l = dx * dx + dy * dy;
    const k = l ? Math.max(0, Math.min(1, ((x - t[i]!) * dx + (y - t[i + 1]!) * dy) / l)) : 0;
    return Math.hypot(x - t[i]! - k * dx, y - t[i + 1]! - k * dy);
  };
  return Math.min(side(0, 2), side(2, 4), side(4, 0));
}

test("landing beside one of Kennedy's pads is on open ground, and so is where you first stand", () => {
  const R = 6_371_000;
  const k = (Math.PI / 180) * R;
  for (const day of ["1969-07-15", "1985-07-01", "2026-12-01"]) {
    for (const [id, name] of [["ksc-pad-a", "Launch Pad 39A"], ["ksc-pad-b", "Launch Pad 39B"]] as const) {
      const p = standing(day).find((q) => q.name === name)!;
      const to = besideSpot(p, R, p.beside_m);
      const [e, n] = [(to.lon - p.lon_deg) * k * Math.cos((p.lat_deg * Math.PI) / 180), (to.lat - p.lat_deg) * k];
      assert.ok(Math.abs(Math.hypot(e, n) - p.beside_m!) < 1, `${name}: ${e}, ${n}`);
      const m = builtModel(craftModel([PACK], id, day)!.build, PALETTE)!;
      const [at, lo] = [m.positions, m.bounds[0][0]];
      let room = Infinity;
      for (let i = 0; i + 8 < at.length; i += 9) {
        if (Math.max(at[i]!, at[i + 3]!, at[i + 6]!) - lo < 1) continue;
        const t = [at[i + 1]!, at[i + 2]!, at[i + 4]!, at[i + 5]!, at[i + 7]!, at[i + 8]!];
        // The longest craft one lands in is 37 m, and one first stands up to 70 m nearer than it (Surface.svelte `toGround`).
        for (let near = 0; near <= 70; near += 10) room = Math.min(room, under(t, e * (1 - near / p.beside_m!), n * (1 - near / p.beside_m!)));
      }
      assert.ok(room > 30, `${name} in ${day}: ${room.toFixed(0)} m of room`);
    }
  }
});

test("a place is landed beside on the side its pack says, else towards the equator", () => {
  const off = (220 / 6_371_000) * (180 / Math.PI);
  const near = (a: { lat: number; lon: number }, lat: number, lon: number) => assert.ok(Math.hypot(a.lat - lat, a.lon - lon) < 1e-9, JSON.stringify(a));
  near(besideSpot({ lat_deg: 10, lon_deg: 5 }, 6_371_000), 10 - off, 5);
  near(besideSpot({ lat_deg: -89.99, lon_deg: 5 }, 6_371_000), -89.99 + off, 5);
  near(besideSpot({ lat_deg: 60, lon_deg: 5, beside_deg: 270 }, 6_371_000), 60, 5 - off * 2);
  const pad = standing("1969-07-15").find((p) => p.name === "Launch Pad 39A")!;
  assert.equal(pad.beside_deg, 225);
});
