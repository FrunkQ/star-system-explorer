// SB5: a long, stretched orbit is drawn through where the body stands, and comes as near its star as it does.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sameMetres, stretchedPath } from "../../packages/views/system-3d/src/bodies.ts";

const AU = 1.495978707e11;
type V3 = [number, number, number];

test("Halley's path goes through Halley, and reaches in to 0.59 AU and out to 35", () => {
  // The kernel's own places for 14 March 1986, a minute apart.
  const r: V3 = [-77144875798.92378, -111479332566.45125, -3384575874.664429];
  const was: V3 = [-77142346065.79416, -111479261108.79636, -3383878528.807227];
  const v = r.map((x, i) => (x - was[i]!) / 60) as V3;
  const p = stretchedPath(r, v, 2671436496131.715, 2379972123.542753)!;
  assert.ok(Math.abs(p.near_m / AU - 0.593) < 0.02, `${p.near_m / AU} AU`);
  assert.ok(Math.abs(p.far_m / AU - 35.1) < 0.1, `${p.far_m / AU} AU`);
  // How far the body is from the nearest straight piece of the drawn line.
  const off = Math.min(
    ...p.points_m.slice(1).map((b, i) => {
      const a = p.points_m[i]!;
      const d = [0, 1, 2].map((k) => b[k]! - a[k]!);
      const t = Math.max(0, Math.min(1, [0, 1, 2].reduce((n, k) => n + (r[k]! - a[k]!) * d[k]!, 0) / d.reduce((n, x) => n + x * x, 0)));
      return Math.hypot(...[0, 1, 2].map((k) => r[k]! - a[k]! - t * d[k]!));
    }),
  );
  assert.ok(off / AU < 0.005, `${off / AU} AU off its own path`);
});

test("a camera stood in metres by a comet stays there when its light arrives and the frame grows to fit it", () => {
  // Halley, 14 March 1986: a drawn unit is the body's own size until the kernel has said how it looks, then a tenth of its light's reach.
  const [before, after] = [1 / 1.1e4, 1 / 2.2e9];
  const was = { dist: 2e9 * before, pan: [3e8 * before, -2e8 * before, 1e8 * before] as [number, number, number?], heldEye: [2e9 * before, 0, 1e9 * before] as V3 };
  const now = sameMetres(was, after / before);
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.abs(b), `${a} for ${b}`);
  near(now.dist / after, 2e9);
  [3e8, -2e8, 1e8].forEach((m, i) => near(now.pan[i]! / after, m));
  near(now.heldEye![2] / after, 1e9);
  assert.deepEqual(sameMetres({ dist: 1, pan: [0, 0] as [number, number, number?], heldEye: null }, 2), { dist: 2, pan: [0, 0], heldEye: null });
});
