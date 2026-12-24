import { test } from "node:test";
import assert from "node:assert/strict";
import { shareLights, strew, STREWN, strandsOf } from "../src/strewn.ts";
import { tornPaths, tornReach, tornStars } from "../src/torn-marks.ts";
import { columnLight } from "../src/multi-exposure.ts";
import type { GalaxyLightPart } from "../../ui-contract/src/index.ts";

type V3 = [number, number, number];
/** A bead as the kernel writes it (remains.rs): side² I + 0.25 d dᵀ + (deep² − side²) r̂ r̂ᵀ. */
const bead = (at: V3, d: V3, side: number, deep: number, stars: number, strand: number, along: number) => {
  const l = Math.hypot(...at);
  const r = at.map((v) => v / l) as V3;
  const c = (a: number, b: number) => (a === b ? side * side : 0) + 0.25 * d[a]! * d[b]! + (deep * deep - side * side) * r[a]! * r[b]!;
  return [...at, c(0, 0), c(1, 1), c(2, 2), c(0, 1), c(0, 2), c(1, 2), stars, strand, along];
};
/** A quarter turn of a round stream 20 kpc out, 0.5 kpc across and 0.3 deep. */
const R = 20;
const N = 24;
const stream = Array.from({ length: N }, (_, i) => {
  const a = (i / (N - 1)) * (Math.PI / 2);
  const step = (R * Math.PI) / 2 / (N - 1);
  return bead([R * Math.cos(a), R * Math.sin(a), 0], [-step * Math.sin(a), step * Math.cos(a), 0], 0.5, 0.3, 1e6, 0, (4 * i) / (N - 1) - 2);
});
/** A strand turning back 30 kpc out along x, 9 kpc wide there and 0.4 deep: a shell seen from the side. */
const shell = Array.from({ length: N }, (_, i) => {
  const u = (2 * i) / (N - 1) - 1;
  return bead([30 - 12 * u * u, 1.5 * u, 0], [(-48 * u) / (N - 1), 3 / (N - 1), 0], 9, 0.4, 1e6, 0, 2 * u);
});
const rms = (xs: number[]) => Math.sqrt(xs.reduce((a, x) => a + x * x, 0) / xs.length);

test("a strand's width and depth are read back from its beads", () => {
  for (const b of strandsOf(stream)[0]!.slice(1, -1)) {
    assert.ok(Math.abs(b.side - 0.5) < 0.02, `${b.side}`);
    assert.ok(Math.abs(b.deep - 0.3) < 0.02, `${b.deep}`);
  }
});

test("strewn stars keep all the light, stay put, and lie as wide and as deep as the strand", () => {
  const s = strew(stream, 4000, 7);
  assert.equal(s.length, 4000);
  assert.ok(Math.abs(s.reduce((a, x) => a + x.stars, 0) / (N * 1e6) - 1) < 1e-9);
  assert.deepEqual(strew(stream, 4000, 7), s);
  assert.notDeepEqual(strew(stream, 4000, 8), s);
  // A light's own size counts in the width, for the wash and for the grains.
  for (const part of [s.slice(0, 1000), s.slice(1000)]) {
    const own = Math.sqrt(part[0]!.c[0]);
    assert.ok(Math.abs(Math.hypot(rms(part.map((x) => x.at[2])), own) / 0.5 - 1) < 0.1, "as wide");
    assert.ok(Math.abs(Math.hypot(rms(part.map((x) => Math.hypot(...x.at) - R)), own) / 0.3 - 1) < 0.1, "as deep");
  }
});

test("a turning edge is a curved shell, its stars no farther out than it is thick", () => {
  const s = strew(shell, 4000, 3, 1);
  const wide = s.filter((x) => Math.hypot(x.at[1], x.at[2]) > 12);
  assert.ok(wide.length > 200);
  // On a flat slab a star 12 kpc to the side would lie at 32.3 kpc, over five times the depth past the edge.
  assert.ok(Math.max(...s.map((x) => Math.hypot(...x.at))) < 30 + 4 * 0.4);
});

test("a faint stream gets lights enough to show, and nothing gets none", () => {
  const n = shareLights([1e9, 1e5, 0]);
  assert.equal(n[2], 0);
  assert.ok(n[1]! >= STREWN.fewest && n[0]! > 50 * n[1]!);
  assert.ok(n[0]! + n[1]! <= STREWN.most + STREWN.fewest);
});

test("light strewn as grains is metered by its column, however finely it is strewn", () => {
  const meter = (n: number) => {
    const s = strew(stream, n, 7);
    return columnLight({ at: new Float32Array(s.flatMap((x) => x.at)), lum: new Float64Array(s.map((x) => x.stars * 1e29)) }, 3.0857e19);
  };
  assert.ok(meter(4000) > 0);
  assert.ok(Math.abs(meter(16000) / meter(4000) - 1) < 0.1);
});

const parts = [
  { part: "remains", from: "a", kind: "stream", stars_msun: N * 1e6, blobs: stream },
  { part: "remains", from: "b", kind: "shell", stars_msun: N * 1e6, blobs: shell, shells: [{ strand: 0, dir: [1, 0, 0], radius_kpc: 30, thick_kpc: 1, half_angle_deg: 20, stars_msun: 1e7 }] },
  { part: "remains", from: "c", kind: "mixed remains", stars_msun: 1e9, blobs: stream },
  { part: "remains", from: "d", kind: "stream", stars_msun: 10, blobs: stream },
] as unknown as GalaxyLightPart[];

test("the chart marks streams and shells, and leaves out what has mixed or is next to nothing", () => {
  const t = tornStars(parts)!;
  assert.deepEqual(t.of.map((s) => s.from), ["a", "b"]);
  assert.equal(t.stream_msun, N * 1e6);
  assert.equal(tornStars(parts.slice(2)), null);
  const dots = (m: number) => tornStars([{ ...parts[0], stars_msun: m } as GalaxyLightPart])!.of[0]!.dots.length;
  assert.ok(dots(1e5) < 0.4 * dots(1e8) && dots(1e9) === dots(1e8), "a trace of a stream looks like one");
  const reach = tornReach(t, 15);
  assert.ok(reach > 28 && reach < 40, `${reach}`);
  assert.ok(tornReach(t, 100) > 114.9, "never inside the disc's edge");
});

test("a shell's arc is its outline: from above and from the side it lies at its radius, inside its opening angle", () => {
  const f = { cx: 100, cy: 100, k: 2, outer_kpc: 50 };
  for (const side of ["above", "side"] as const) {
    const [a, b] = tornPaths(tornStars(parts)!, side, f);
    assert.equal(a!.arcs.length, 0);
    assert.ok(a!.dots.every((d) => d.length > 0));
    const pts = [...b!.arcs[0]!.d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map((m) => [(Number(m[1]) - 100) / 2, (100 - Number(m[2])) / 2] as const);
    assert.ok(pts.length > 10);
    for (const [x, y] of pts) {
      assert.ok(Math.abs(Math.hypot(x, y) - 30) < 0.1);
      assert.ok(Math.abs(Math.atan2(y, x)) <= (20.2 * Math.PI) / 180);
    }
    assert.equal(b!.arcs[0]!.d.match(/M/g)!.length, 1, "one unbroken arc");
  }
  // Facing the one who looks, a cap has no outline to draw.
  const facing = tornStars([{ ...(parts[1] as object), shells: [{ strand: 0, dir: [0, 0, 1], radius_kpc: 30, thick_kpc: 1, half_angle_deg: 20, stars_msun: 1e7 }] } as unknown as GalaxyLightPart])!;
  assert.equal(tornPaths(facing, "above", f)[0]!.arcs.length, 0);
  assert.equal(tornPaths(facing, "side", f)[0]!.arcs.length, 1);
});
