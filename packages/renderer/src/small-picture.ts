// A small still picture of built models, drawn without the graphics card (BM1): the base maker shows each roll as it is
// laid out, beside whatever the card is busy with. One sun, one fill, a depth buffer; the ground a plain colour with its
// roads. The models are ground-built.ts's, so what is shown is what will stand there.
import type { BuiltModel } from "./ground-built.ts";
import type { BuiltWay } from "./ship-build.ts";
import { WAY_HALF_M } from "./ground-tracks.ts";

export interface SmallScene {
  /** Each model, its middle's place east and north, m. `space`: it floats, its long axis level. */
  models: { model: Pick<BuiltModel, "positions" | "normals" | "colours" | "indices" | "bounds">; east_m: number; north_m: number }[];
  ways?: readonly BuiltWay[];
  space?: boolean;
  /** Linear colours, 0 to 1. */
  ground: [number, number, number];
  sky: [number, number, number];
}

const SUN = [0.52, -0.42, 0.74] as const;

/** Draw it `w` by `h` pixels, looked at from `turn_deg` round it (0: from the south) and `tilt_deg` above. */
export function smallPicture(s: SmallScene, w: number, h: number, turn_deg = 28, tilt_deg = 33): Uint8ClampedArray<ArrayBuffer> {
  const [a, t] = [(turn_deg * Math.PI) / 180, (tilt_deg * Math.PI) / 180];
  // Right, up and towards the eye, in east, north, up.
  const R = [Math.cos(a), Math.sin(a), 0];
  const B = [Math.sin(a) * Math.cos(t), -Math.cos(a) * Math.cos(t), Math.sin(t)];
  const U = [B[1]! * R[2]! - B[2]! * R[1]!, B[2]! * R[0]! - B[0]! * R[2]!, B[0]! * R[1]! - B[1]! * R[0]!];
  // The build's x is up on the ground, its y east and z north; afloat it lies along the east.
  const put = (m: SmallScene["models"][number], x: number, y: number, z: number): [number, number, number] => (s.space ? [x + m.east_m, y + m.north_m, z] : [y + m.east_m, z + m.north_m, x - m.model.bounds[0][0]]);
  const on = (p: readonly number[]) => [p[0]! * R[0]! + p[1]! * R[1]! + p[2]! * R[2]!, p[0]! * U[0]! + p[1]! * U[1]! + p[2]! * U[2]!, p[0]! * B[0]! + p[1]! * B[1]! + p[2]! * B[2]!] as const;
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  const flat = s.models.map((m) => {
    const n = m.model.positions.length / 3;
    const at = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const q = on(put(m, m.model.positions[3 * i]!, m.model.positions[3 * i + 1]!, m.model.positions[3 * i + 2]!));
      at.set(q, 3 * i);
      x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]);
      y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]);
    }
    return at;
  });
  const k = 0.92 * Math.min(w / Math.max(1, x1 - x0), h / Math.max(1, y1 - y0));
  const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
  const px = new Float32Array(w * h * 3);
  const depth = new Float32Array(w * h).fill(-Infinity);
  const back = s.space ? s.sky : s.ground;
  for (let i = 0; i < w * h; i++) px.set(back, 3 * i);
  const fill = (p: ArrayLike<number>, i0: number, i1: number, i2: number, c: readonly number[], lift = 0) => {
    const [ax, ay, az] = [(p[i0]! - cx) * k + w / 2, h / 2 - (p[i0 + 1]! - cy) * k, p[i0 + 2]! + lift];
    const [bx, by, bz] = [(p[i1]! - cx) * k + w / 2, h / 2 - (p[i1 + 1]! - cy) * k, p[i1 + 2]! + lift];
    const [dx, dy, dz] = [(p[i2]! - cx) * k + w / 2, h / 2 - (p[i2 + 1]! - cy) * k, p[i2 + 2]! + lift];
    const area = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
    if (Math.abs(area) < 1e-9) return;
    const [xa, xb] = [Math.max(0, Math.ceil(Math.min(ax, bx, dx) - 0.5)), Math.min(w - 1, Math.floor(Math.max(ax, bx, dx) + 0.5))];
    const [ya, yb] = [Math.max(0, Math.ceil(Math.min(ay, by, dy) - 0.5)), Math.min(h - 1, Math.floor(Math.max(ay, by, dy) + 0.5))];
    for (let y = ya; y <= yb; y++)
      for (let x = xa; x <= xb; x++) {
        const [qx, qy] = [x + 0.5, y + 0.5];
        const u = ((bx - qx) * (dy - qy) - (by - qy) * (dx - qx)) / area;
        const v = ((dx - qx) * (ay - qy) - (dy - qy) * (ax - qx)) / area;
        const l = 1 - u - v;
        if (u < 0 || v < 0 || l < 0) continue;
        const z = u * az + v * bz + l * dz;
        const i = y * w + x;
        if (z <= depth[i]!) continue;
        depth[i] = z;
        px[3 * i] = c[0]!; px[3 * i + 1] = c[1]!; px[3 * i + 2] = c[2]!;
      }
  };
  // Roads first, a hair above the ground.
  for (const way of s.ways ?? []) {
    const c = back.map((g) => g * (way.kind === "road" ? 0.45 : way.kind === "track" ? 0.62 : 0.76));
    const half = Math.max(WAY_HALF_M[way.kind], 0.8 / k);
    way.points.forEach((q, i) => {
      const o = way.points[i - 1];
      if (!o) return;
      const l = Math.hypot(q[0] - o[0], q[1] - o[1]) || 1;
      const [ux, uy] = [((q[0] - o[0]) / l) * half, ((q[1] - o[1]) / l) * half];
      const quad = [[o[0] - ux + uy, o[1] - uy - ux], [q[0] + ux + uy, q[1] + uy - ux], [q[0] + ux - uy, q[1] + uy + ux], [o[0] - ux - uy, o[1] - uy + ux]].flatMap(([e, n]) => [...on([e!, n!, 0.02])]);
      fill(quad, 0, 3, 6, c);
      fill(quad, 0, 6, 9, c);
    });
  }
  s.models.forEach((m, n) => {
    const { indices: idx, normals: nor, colours: col } = m.model;
    for (let i = 0; i < idx.length; i += 3) {
      const [a0, b0, c0] = [idx[i]! * 3, idx[i + 1]! * 3, idx[i + 2]! * 3];
      const nm = s.space ? [nor[a0]!, nor[a0 + 1]!, nor[a0 + 2]!] : [nor[a0 + 1]!, nor[a0 + 2]!, nor[a0]!];
      let sun = nm[0]! * SUN[0] + nm[1]! * SUN[1] + nm[2]! * SUN[2];
      // A flat panel is lit on whichever face is seen.
      if (nm[0]! * B[0]! + nm[1]! * B[1]! + nm[2]! * B[2]! < 0) sun = -sun;
      const lit = 0.3 + 0.12 * Math.max(0, nm[2]!) + 1.25 * Math.max(0, sun);
      fill(flat[n]!, a0, b0, c0, [col[a0]! * lit, col[a0 + 1]! * lit, col[a0 + 2]! * lit], 0.05);
    }
  });
  const out = new Uint8ClampedArray(new ArrayBuffer(w * h * 4));
  for (let i = 0; i < w * h; i++) {
    for (let c = 0; c < 3; c++) {
      const x = px[3 * i + c]!;
      out[4 * i + c] = 255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(Math.min(1, x), 1 / 2.4) - 0.055);
    }
    out[4 * i + 3] = 255;
  }
  return out;
}
