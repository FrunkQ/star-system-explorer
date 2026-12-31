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
    assert.ok(Math.abs(a.z + a.part.shape.radius_m - pad.moves.arms[i]!.hinge[1] - 0.15) < 1e-6);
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

/** Where faces of different colours that look the same way lie in one plane over one another, m2 for each plane: a depth
 * buffer can't tell which is in front, so they flicker as the eye moves. Every triangle of a drawn model is asked. */
function shared(m: { positions: Float32Array; colours: Float32Array; indices: Uint32Array }): Map<string, number> {
  type V = [number, number, number];
  type Tri = { q: [number, number][]; d: number; tone: string; lo: [number, number]; hi: [number, number] };
  const planes = new Map<string, Tri[]>();
  const at = (i: number): V => [m.positions[3 * i]!, m.positions[3 * i + 1]!, m.positions[3 * i + 2]!];
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => at(m.indices[t + k]!)) as [V, V, V];
    const [u, v] = [b.map((x, k) => x - a[k]!), c.map((x, k) => x - a[k]!)];
    const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
    const l = Math.hypot(...n);
    if (l < 2e-3) continue;
    // Faces square to an axis, which nearly all of a pad's are; a slanted one meets another only along a line.
    const k = n.findIndex((x) => Math.abs(x) / l > 0.99999);
    if (k < 0) continue;
    const q = [a, b, c].map((p) => [p[(k + 1) % 3]!, p[(k + 2) % 3]!] as [number, number]);
    const i = 3 * m.indices[t]!;
    const tri = { q, d: a[k]!, tone: [0, 1, 2].map((j) => m.colours[i + j]!.toFixed(2)).join(), lo: [0, 1].map((j) => Math.min(...q.map((p) => p[j]!))) as [number, number], hi: [0, 1].map((j) => Math.max(...q.map((p) => p[j]!))) as [number, number] };
    const key = `${n[k]! > 0 ? "+" : "-"}${"xyz"[k]}`;
    (planes.get(key) ?? planes.set(key, []).get(key)!).push(tri);
  }
  const area = (q: [number, number][]) => q.reduce((t, [x, y], i) => t + (x * q[(i + 1) % q.length]![1] - y * q[(i + 1) % q.length]![0]) / 2, 0);
  const over = (a: Tri, b: Tri): number => {
    let q = a.q;
    const w = area(b.q) > 0 ? b.q : [...b.q].reverse();
    for (let e = 0; e < 3 && q.length; e++) {
      const [p, r] = [w[e]!, w[(e + 1) % 3]!];
      const side = (z: [number, number]) => (r[0] - p[0]) * (z[1] - p[1]) - (r[1] - p[1]) * (z[0] - p[0]);
      q = q.flatMap((z, i) => {
        const y = q[(i + 1) % q.length]!;
        const [s0, s1] = [side(z), side(y)];
        const cut: [number, number][] = s0 >= 0 ? [z] : [];
        if (s0 >= 0 !== s1 >= 0) cut.push([z[0] + ((y[0] - z[0]) * s0) / (s0 - s1), z[1] + ((y[1] - z[1]) * s0) / (s0 - s1)]);
        return cut;
      });
    }
    return q.length > 2 ? Math.abs(area(q)) : 0;
  };
  const found = new Map<string, number>();
  for (const [way, list] of planes) {
    list.sort((a, b) => a.d - b.d);
    for (const [i, a] of list.entries())
      for (let j = i + 1; j < list.length && list[j]!.d - a.d < 0.004; j++) {
        const b = list[j]!;
        if (a.tone === b.tone || a.lo[0] >= b.hi[0] || b.lo[0] >= a.hi[0] || a.lo[1] >= b.hi[1] || b.lo[1] >= a.hi[1]) continue;
        const m2 = over(a, b);
        if (m2 > 0) found.set(`${way} at ${a.d.toFixed(2)}`, (found.get(`${way} at ${a.d.toFixed(2)}`) ?? 0) + m2);
      }
  }
  return new Map([...found].filter(([, m2]) => m2 > 0.02));
}

test("no two faces of different colours lie in one plane, which flickers as the eye moves", () => {
  const asked = new Set<string>();
  for (const look of PAD_LOOKS) {
    const { build } = launchPad({ look, rocket: saturn });
    // Each part at its size on this pad. What it stands on hides its underside, but not that of what hangs in the air.
    for (const { key, part, length_m, radius_m, paint, ...rest } of build.parts) {
      if (!part.startsWith("launch-")) continue;
      asked.add(part);
      const span_m = (rest as { span_m?: number }).span_m;
      const m = builtModel({ ...build, parts: [{ key, part, length_m, radius_m, paint, ...(span_m ? { span_m } : {}) }] } as typeof build, palette)!;
      const hangs = ["launch-arm", "launch-catcher", "launch-carriage", "launch-crane"].includes(part);
      assert.deepEqual([...shared(m)].filter(([k]) => hangs || k !== "-x at 0.00"), [], `${look}: ${key}`);
    }
    // And one part against another. A ball's legs end inside it, so the tanks are left out.
    const parts = build.parts.filter((p) => !p.part.startsWith("room-"));
    assert.deepEqual([...shared(builtModel({ ...build, parts }, palette)!)].filter(([k, m2]) => !k.startsWith("-x") && m2 > 0.1), [], look);
  }
  for (const part of LAUNCH) assert.ok(asked.has(part) || part === "launch-ramp", `${part} was never looked at`);
});
