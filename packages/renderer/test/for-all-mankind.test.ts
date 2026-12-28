// Goldilocks and its mine (the For All Mankind fan pack, FAM1): the app's own asteroid at every day, what stands on its
// flat end clear of the shaft, of the edge and of its neighbours, and as much rock gone as the kernel says was dug.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { assemblyAt, placeBuild, type Assembly } from "../src/index.ts";
import { rockLength, rockMesh, rockReach, type RockShape } from "../src/mined-rock.ts";
import type { PartsPalette } from "../../ui-contract/src/index.ts";

const read = (p: string) => JSON.parse(readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8"));
const palette = { parts: ["packs/base-parts", "store-packs/for-all-mankind-parts"].flatMap((p) => read(`${p}/pack.json`).provides.other.palette.parts) } as PartsPalette;
const rock = read("store-packs/for-all-mankind-parts/builds/goldilocks.json") as Assembly;
const on = (day: string) => assemblyAt(rock, day);

/** What a shut mesh holds, by the divergence theorem. */
function held(s: RockShape): number {
  const p = rockMesh(s, 96).positions;
  let v = 0;
  for (let i = 0; i < p.length; i += 9) v += (p[i]! * (p[i + 4]! * p[i + 8]! - p[i + 5]! * p[i + 7]!) - p[i + 1]! * (p[i + 3]! * p[i + 8]! - p[i + 5]! * p[i + 6]!) + p[i + 2]! * (p[i + 3]! * p[i + 7]! - p[i + 4]! * p[i + 6]!)) / 6;
  return v;
}

test("Goldilocks is whole when it is found and mined from 2005, as deep by 2012 as eighty people dig in five years", () => {
  const found = on("2003-10-07").build.parts;
  assert.deepEqual(found.map((p) => p.key), ["rock"]);
  assert.equal(found[0]!.rock!.pit, undefined);
  assert.ok(Math.abs(rockLength(found[0]!.rock!) - 1100) < 25, `${rockLength(found[0]!.rock!)} m long`);
  const whole = held(found[0]!.rock!);
  let last = 0;
  for (const day of ["2005-06-01", "2008-01-01", "2010-01-01", "2012-06-01"]) {
    const gone = whole - held(on(day).build.parts.find((p) => p.key === "rock")!.rock!);
    assert.ok(gone > last, `more is gone by ${day}`);
    last = gone;
  }
  const dug = read("scripts/for-all-mankind/rock-asked.json").base.pit_m3 as number;
  assert.ok(Math.abs(last / dug - 1) < 0.05, `${last} m3 gone of ${dug}`);
});

test("whatever the day, all of it stands on the flat: none over the shaft, none off the edge, none in its neighbour", () => {
  for (const day of ["2005-06-01", "2008-01-01", "2010-01-01", "2012-06-01"]) {
    const { build, notes } = on(day);
    const { placed, notes: more } = placeBuild(build, palette);
    assert.deepEqual([...notes, ...more], []);
    const s = placed.find((q) => q.key === "rock")!.built.rock!;
    const stood = placed.filter((q) => q.built.on === "rock" && q.built.place === "front" && !/^(lifts|lamp)/.test(q.key));
    assert.ok(stood.length > 10, day);
    // Each as the corners of its foot: a drum its circle, a box its long side along the ring.
    const feet = stood.map((q) => {
      const { radius_m: r, span_m } = q.part.shape;
      const long = q.key.startsWith("crusher") ? span_m! / 2 : r;
      const d = Math.hypot(q.y, q.z);
      const [u, t] = [[q.y / d, q.z / d], [-q.z / d, q.y / d]] as const;
      const at = (a: number, b: number) => [q.y + a * u[0]! + b * t[0]!, q.z + a * u[1]! + b * t[1]!] as const;
      return { key: q.key, pts: long === r ? Array.from({ length: 12 }, (_, i) => at(r * Math.cos((i * Math.PI) / 6), r * Math.sin((i * Math.PI) / 6))) : Array.from({ length: 9 }, (_, i) => [at(-r, (long * (i - 4)) / 4), at(r, (long * (i - 4)) / 4)]).flat() };
    });
    for (const [i, f] of feet.entries()) {
      for (const [y, z] of f.pts) {
        const d = Math.hypot(y, z);
        assert.ok(d < rockReach(s, 1, (Math.atan2(y, z) * 180) / Math.PI), `${f.key} hangs off the rock, ${day}`);
        if (s.pit) assert.ok(d > s.pit.rim_m, `${f.key} hangs over the shaft, ${day}`);
      }
      const clocks = (g: typeof f) => g.pts.map(([y, z]) => Math.atan2(y, z));
      for (const g of feet.slice(i + 1)) {
        const mid = clocks(f)[0]!;
        const off = (a: number) => Math.atan2(Math.sin(a - mid), Math.cos(a - mid));
        const [a, b] = [clocks(f).map(off), clocks(g).map(off)];
        // Right across the ring from it, where a clock turns over.
        if (Math.min(...b.map(Math.abs)) > 2) continue;
        assert.ok(Math.max(...a) < Math.min(...b) || Math.max(...b) < Math.min(...a), `${f.key} is in ${g.key}, ${day}`);
      }
    }
  }
});
