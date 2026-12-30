import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { PartsPalette } from "../../ui-contract/src/index.ts";
import { builtModel } from "../src/ground-built.ts";
import { launchPad, PAD_LOOKS, STANDING_PADS, standingPad } from "../src/launch-pad.ts";
import { LAUNCH } from "../src/launch-pieces.ts";
import { buildPieces, placeBuild } from "../src/ship-build.ts";

const pack = JSON.parse(readFileSync(new URL("../../../packs/base-parts/pack.json", import.meta.url), "utf8")).provides.other as { palette: PartsPalette; designs: { id: string; class: string; made: { build: { parts: unknown } } }[] };
const palette = pack.palette;
const saturn = { length_m: 110.6, width_m: 10.06, hold_m: 3.7, widths_m: [[0, 10.06], [67, 6.6], [92, 3.9]] as [number, number][] };

test("a pad of every look stands on one slab for a rocket of any size, with nothing left out", () => {
  for (const look of PAD_LOOKS)
    for (const rocket of [saturn, { length_m: 18, width_m: 1.2 }, { length_m: 123, width_m: 9 }]) {
      const pad = launchPad({ look, rocket });
      const { placed, notes } = placeBuild(pad.build, palette);
      assert.deepEqual(notes, [], look);
      assert.equal(placed.length, pad.build.parts.length);
      const m = builtModel(pad.build, palette)!;
      assert.ok(m.slab && !m.floors, "founded as one");
      assert.ok(m.lamps.length > 0);
      assert.ok(m.indices.length / 3 < 40000, `${m.indices.length / 3} triangles`);
      assert.ok([...m.positions].every(Number.isFinite));
      assert.ok(pad.clear_m > pad.stand_m && pad.stand_m < m.bounds[1][0]);
    }
});

test("nothing of the pad stands where the rocket is, but the clamps that hold it and the arms at its skin", () => {
  for (const look of PAD_LOOKS) {
    const pad = launchPad({ look, rocket: saturn });
    const m = builtModel({ ...pad.build, parts: pad.build.parts.filter((p) => !p.key.startsWith("clamp") && !p.key.startsWith("arm")) }, palette)!;
    for (let i = 0; i < m.positions.length; i += 3) {
      const [x, y, z] = [m.positions[i]!, m.positions[i + 1]!, m.positions[i + 2]!];
      assert.ok(x < pad.stand_m + 0.01 || Math.hypot(y, z) > 5.03, `${look}: ${[x, y, z]}`);
    }
  }
});

test("an arm ends at the skin of the stage it reaches, and swings from the tower's face", () => {
  const pad = launchPad({ look: "apollo", rocket: { ...saturn, arms_m: [30, 80] } });
  const { placed } = placeBuild(pad.build, palette);
  for (const [i, r] of [5.03, 3.3].entries()) {
    const a = placed.find((q) => q.key === `arm-${i + 1}`)!;
    assert.ok(Math.abs(a.z - a.part.shape.radius_m - r) < 1e-6, `${a.z - a.part.shape.radius_m}`);
    assert.ok(Math.abs(a.x0 + a.part.shape.length_m / 2 - pad.stand_m - pad.moves.arms[i]!.height_m) < 1e-6);
    assert.ok(Math.abs(a.z + a.part.shape.radius_m - pad.moves.arms[i]!.hinge[1]) < 1e-6);
  }
});

test("the palette has a part for everything a pad is drawn from", () => {
  for (const roof of LAUNCH) assert.ok(palette.parts.some((p) => p.id === roof && p.shape.roof === roof), roof);
});

test("the parts pack holds a pad of each look as launchPad sets it out (node scripts/launch-pads.mjs, then build-base-parts.py)", () => {
  for (const p of STANDING_PADS) {
    const d = pack.designs.find((x) => x.id === p.id);
    assert.equal(d?.class, "site", p.id);
    assert.deepEqual(d!.made.build.parts, standingPad(p).parts, p.id);
  }
});

const stack = { length_m: 121.4, width_m: 9 };
/** The nearest a catch tower's two arms come to the middle, and where their tops are, at the height they are at. */
const armsOf = (pad: ReturnType<typeof launchPad>) => {
  const sides: [number, number] = [Infinity, Infinity];
  let top = -Infinity;
  for (const p of buildPieces(placeBuild(pad.build, palette).placed)) {
    if (!p.part?.startsWith("catch-")) continue;
    top = Math.max(top, p.x1);
    for (const o of [p.prism!.foot, p.prism!.head])
      for (const [i, [y0, z0]] of o.entries()) {
        const [y1, z1] = o[(i + 1) % o.length]!;
        const [y, z, dy, dz] = [p.y + y0, p.z + z0, y1 - y0, z1 - z0];
        const k = Math.min(1, Math.max(0, -(y * dy + z * dz) / Math.max(1e-9, dy * dy + dz * dz)));
        const side = p.part === "catch-1" ? 0 : 1;
        sides[side] = Math.min(sides[side], Math.hypot(y + k * dy, z + k * dz));
      }
  }
  return { near: Math.min(...sides), top, sides };
};

test("a catch tower's arms lie against what they hold, on both sides, with their rails where they were asked for", () => {
  for (const [held_m, at_m] of [[9, 63], [9, 40], [8, 100]] as const) {
    const pad = launchPad({ look: "catch", rocket: stack, catch: { stand: "holding", held_m, at_m } });
    const { top, sides } = armsOf(pad);
    for (const d of sides) assert.ok(Math.abs(d - held_m / 2) < 0.05, `${d} m for ${held_m} m wide`);
    assert.ok(Math.abs(top - pad.stand_m - at_m) < 0.02, `${top - pad.stand_m}`);
    assert.ok(Math.abs(pad.moves.catch!.rail_m - top) < 0.02);
    assert.equal(pad.moves.arms.length, 0, "the filling arm is out of the way");
  }
});

test("they stand clear of the rocket when closed and leave room for a stage to come down when open", () => {
  const at = (stand: "open" | "closed") => armsOf(launchPad({ look: "catch", rocket: stack, catch: { stand } })).near;
  assert.ok(at("closed") > 5 && at("closed") < 8, `${at("closed")}`);
  assert.ok(at("open") > 15, `${at("open")}`);
});

test("a known tower and arms come out at the size asked for, and the rails stay where the carriage can go", () => {
  const pad = launchPad({ look: "catch", rocket: stack, tower_m: 146, catch: { arm_m: 36, at_m: 500 } });
  assert.ok(Math.abs(pad.clear_m - 146) < 1e-9);
  assert.equal(pad.moves.catch!.arm_m, 36);
  assert.equal(pad.moves.catch!.rail_m, pad.moves.catch!.reach_m[1]);
  assert.ok(pad.moves.catch!.rail_m < 146);
  // Unasked, a tower for the same rocket is as tall as the real one.
  assert.ok(Math.abs(launchPad({ look: "catch", rocket: stack }).clear_m - 146.3) < 0.5);
  assert.equal(launchPad({ look: "modern", rocket: stack }).moves.catch, undefined);
});

test("no two pieces of different colours have their tops in one plane, which flickers as the eye moves", () => {
  type P = readonly (readonly [number, number])[];
  const inside = (q: P, y: number, z: number) => {
    let odd = false;
    for (const [i, [y0, z0]] of q.entries()) {
      const [y1, z1] = q[(i + 1) % q.length]!;
      if (z0 > z !== z1 > z && y < y0 + ((z - z0) / (z1 - z0)) * (y1 - y0)) odd = !odd;
    }
    return odd;
  };
  for (const look of PAD_LOOKS) {
    const tops = buildPieces(placeBuild(launchPad({ look, rocket: saturn }).build, palette).placed).flatMap((p) => {
      if (!p.prism) return [];
      const at = p.prism.head.map(([y, z]) => [p.y + y, p.z + z] as const);
      const [ys, zs] = [at.map((a) => a[0]), at.map((a) => a[1])];
      return [{ p, at, y: [Math.min(...ys), Math.max(...ys)] as const, z: [Math.min(...zs), Math.max(...zs)] as const }];
    });
    const bad = new Set<string>();
    for (const [i, a] of tops.entries())
      for (const b of tops.slice(i + 1)) {
        if (Math.abs(a.p.x1 - b.p.x1) > 0.004 || a.p.tone === b.p.tone) continue;
        const [y0, y1, z0, z1] = [Math.max(a.y[0], b.y[0]), Math.min(a.y[1], b.y[1]), Math.max(a.z[0], b.z[0]), Math.min(a.z[1], b.z[1])];
        if (!(y1 - y0 > 0.02 && z1 - z0 > 0.02)) continue;
        let both = 0;
        for (let j = 0; j < 100; j++) {
          const [y, z] = [y0 + ((j % 10) + 0.5) * 0.1 * (y1 - y0), z0 + (Math.floor(j / 10) + 0.5) * 0.1 * (z1 - z0)];
          if (inside(a.at, y, z) && inside(b.at, y, z)) both++;
        }
        const m2 = (both / 100) * (y1 - y0) * (z1 - z0);
        if (m2 > 0.5) bad.add(`${a.p.part} and ${b.p.part} at ${a.p.x1.toFixed(2)} m: ${m2.toFixed(1)} m2, ${a.p.tone} and ${b.p.tone}`);
      }
    assert.deepEqual([...bad], [], look);
  }
});
