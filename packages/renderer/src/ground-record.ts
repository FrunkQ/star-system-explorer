// The caves a world is known for (GU10d): the kernel's record caves (`record_caves`, sse-surface record_caves.rs) as
// hollows, drawn and joined by the same rules as the hollows people dig (ground-dug.ts). Every pit, gallery and hall is
// one of them: nothing about a cave's shape is made up here.
//
// What is the picture's own: how a wall shows the site's rock layers. Each bed has its own shade about the rock's own
// colour, the soft ones darker and redder (they hold the clay and the iron), and soft beds stand back a little so hard
// ones make ledges (fudge register GU10-cave-beds).
import type { RecordCave, RecordPart } from "../../ui-contract/src/index.ts";
import { bedAt, bedHeight } from "./ground-beds.ts";
import { domeAt, type Door, type DugHollow } from "./ground-dug.ts";
import { lampOf, type LampLight } from "./lights.ts";
import { placeHash, seedOf } from "./place-noise.ts";
import { curveDrop } from "./surface-patch.ts";

/** How a hollow's walls show the rock's layers. */
export interface WallBeds {
  /** The rock's own colour at a place, as a factor on the ground's. */
  tint(x: number, y: number, z: number): [number, number, number];
  /** How far the beds sink per metre east and north. */
  lean: readonly [number, number];
  /** Heights between `z0` and `z1` at a place where one bed meets the next, lowest first, and how far the wall stands back just above each, m. */
  edges(x: number, y: number, z0: number, z1: number): { z: number; back: number; tint: [number, number, number] }[];
}

/** The thinnest band drawn, m: thinner beds are drawn in sets of this much. */
const BAND_M = 2.5;
/** How far a wholly soft bed stands back from a hard one, m. */
const BACK_M = 0.7;

export function wallBeds(c: RecordCave): WallBeds | undefined {
  const l = c.beds;
  const at = c.parts[0]?.points[0];
  if (!l || !at || !(l.bed_m > 0)) return undefined;
  const m = l.bed_m * Math.max(1, Math.ceil(BAND_M / l.bed_m));
  // Even ground with no soft beds still shows its layers faintly.
  const contrast = Math.max(0.15, l.contrast);
  const s = (x: number, y: number, z: number) => bedHeight(l, z, x - at.x_m, y - at.y_m);
  const bed = (h: number) => bedAt(l.seed, h, m, contrast, l.hard_share, l.soluble_share);
  const shade = (b: { index: number; hardness: number }): [number, number, number] => {
    const u = (salt: number) => placeHash(l.seed, b.index | 0, 77, salt) / 2 ** 32;
    const soft = 1 - b.hardness;
    const even = 0.82 + 0.36 * u(1);
    // The iron shows in some beds and not others.
    const red = 0.1 + soft * 0.5 * u(2);
    return [even * (1 - 0.35 * soft) * (1 + 0.35 * red), even * (1 - 0.35 * soft) * (1 - 0.1 * red), even * (1 - 0.35 * soft) * (1 - 0.5 * red)];
  };
  const fall = Math.tan((l.dip_deg * Math.PI) / 180);
  return {
    lean: [fall * Math.cos(l.dip_dir_rad), fall * Math.sin(l.dip_dir_rad)],
    tint: (x, y, z) => shade(bed(s(x, y, z))),
    edges: (x, y, z0, z1) => {
      const up = s(x, y, 0);
      const out: { z: number; back: number; tint: [number, number, number] }[] = [];
      let b = bed(z0 + up);
      for (let guard = 0; guard < 4000; guard++) {
        out.push({ z: Math.max(z0, b.base_m - up), back: BACK_M * (1 - b.hardness), tint: shade(b) });
        if (b.top_m - up >= z1) break;
        b = bed(b.top_m + 1e-6);
      }
      return out;
    },
  };
}

/** A record cave's parts as hollows, each knowing where the others open into it. */
export function recordHollows(c: RecordCave): DugHollow[] {
  const beds = wallBeds(c);
  const room = (p: RecordPart) => p.points.length === 1;
  const doors = c.parts.map(() => [] as Door[]);
  const inside = (q: { x_m: number; y_m: number; floor_m: number }, p: RecordPart, r = 0) => p.points.some((a, i) => near(q.x_m, q.y_m, a, p.points[i + 1]) < p.half_m + r && q.floor_m < a.floor_m + p.high_m && q.floor_m > a.floor_m - p.high_m - 1);
  c.parts.forEach((p, i) =>
    c.parts.forEach((q, k) => {
      if (i === k) return;
      if (room(p) && room(q)) {
        // A pit through a hall's roof, or rooms side by side: both keep their line up to where the lower one closes.
        const [a, b] = [p.points[0]!, q.points[0]!];
        if (Math.hypot(a.x_m - b.x_m, a.y_m - b.y_m) > p.half_m + q.half_m) return;
        const [z0, z1] = [Math.max(a.floor_m, b.floor_m), Math.min(a.floor_m + p.high_m, b.floor_m + q.high_m)];
        if (z1 > z0) doors[i]!.push({ x: b.x_m, y: b.y_m, r: q.half_m, z0: z0 - 1, z1: z1 + 1 });
        return;
      }
      if (room(p)) {
        // A passage's end in this room: its mouth is where its line crosses the wall.
        const a = p.points[0]!;
        for (const [e, on] of [[q.points[0]!, q.points[1]!], [q.points[q.points.length - 1]!, q.points[q.points.length - 2]!]] as const) {
          if (!inside(e, p)) continue;
          const l = Math.hypot(on.x_m - e.x_m, on.y_m - e.y_m) || 1;
          const [ux, uy] = [(on.x_m - e.x_m) / l, (on.y_m - e.y_m) / l];
          const [ex, ey] = [e.x_m - a.x_m, e.y_m - a.y_m];
          const along = ex * ux + ey * uy;
          const t = -along + Math.sqrt(Math.max(0, along * along - ex * ex - ey * ey + p.half_m ** 2));
          const [x, y, z] = [e.x_m + t * ux, e.y_m + t * uy, e.floor_m + (t / l) * (on.floor_m - e.floor_m)];
          const r = 1.3 * q.half_m;
          doors[i]!.push({ x, y, r, z0: z - 1, z1: z + q.high_m + 1 });
          doors[k]!.push({ x, y, r, z0: z - 2, z1: z + q.high_m });
        }
        return;
      }
      // A side passage out of a passage.
      if (room(q)) return;
      const e = q.points[0]!;
      if (inside(e, p)) (doors[i]!.push({ x: e.x_m, y: e.y_m, r: p.half_m + q.half_m, z0: e.floor_m - 2, z1: e.floor_m + q.high_m }), doors[k]!.push({ x: e.x_m, y: e.y_m, r: 1.5 * p.half_m, z0: e.floor_m - 2, z1: e.floor_m + q.high_m }));
    }),
  );
  return c.parts.map((p, i) => ({ id: p.id, points: p.points.map((q) => ({ x: q.x_m, y: q.y_m, floor_m: q.floor_m })), half_m: p.half_m, high_m: p.high_m, open: p.open, doors: doors[i]!, ...(beds ? { beds } : {}) }));
}

/** Sides and rings of a dripstone. */
const DRIP = { round: 8, rows: 6 } as const;
/** Dripstones in a hall: one for this much floor, m², and at most this many; the longest as a share of the roof's height. */
const DRIPS = { floor_m2: 26, most: 110, longest: 0.55 } as const;
/**
 * Dripstone: what water leaves as it comes through the roof of a cave in rock that dissolves. Cones hang from a hall's
 * roof and stand on its floor below them, and the oldest pairs have met. None stands under a pit, where water falls.
 */
export function dripsMesh(c: RecordCave, rockAt: (x: number, y: number) => readonly [number, number, number], radius_m: number): { positions: Float32Array; indices: Uint32Array; albedo: Float32Array; kind: Float32Array; under: Float32Array } | null {
  const [pos, idx, alb]: [number[], number[], number[]] = [[], [], []];
  /** A spike from `z0` (its foot, `r` across half) to `z1` (its tip), its radius at each share of the way `thin`. */
  const spike = (x: number, y: number, z0: number, z1: number, r: number, tint: readonly number[], seed: number, tip = 0.04) => {
    const from = pos.length / 3;
    const { round, rows } = DRIP;
    for (let k = 0; k <= rows; k++) {
      const t = k / rows;
      for (let i = 0; i < round; i++) {
        const u = placeHash(seed, k, i) / 2 ** 32;
        const a = (2 * Math.PI * i) / round;
        const w = r * (tip + (1 - tip) * (1 - t) ** 1.5) * (0.8 + 0.4 * u);
        const [px, py] = [x + w * Math.cos(a), y + w * Math.sin(a)];
        pos.push(px, py, z0 + t * (z1 - z0) - curveDrop(Math.hypot(px, py), radius_m));
        const v = 0.9 + 0.2 * u;
        alb.push(...tint.map((q) => Math.min(0.9, q * v)));
      }
    }
    const up = z1 > z0;
    for (let k = 0; k < rows; k++)
      for (let i = 0; i < round; i++) {
        const [a, b] = [from + k * round + i, from + k * round + ((i + 1) % round)];
        if (up) idx.push(a, b, a + round, b, b + round, a + round);
        else idx.push(a, a + round, b, b, a + round, b + round);
      }
  };
  c.parts.forEach((h, n) => {
    if (h.kind !== "hall" && h.kind !== "great-hall") return;
    const at = h.points[0]!;
    const rock = rockAt(at.x_m, at.y_m);
    // Clean dripstone is paler than the rock it came from.
    const pale = [1.5, 1.42, 1.25].map((k, i) => Math.min(0.85, rock[i]! * k));
    const many = Math.min(DRIPS.most, Math.round((Math.PI * h.half_m ** 2) / DRIPS.floor_m2));
    for (let k = 0; k < many; k++) {
      const u = (salt: number) => placeHash(seedOf(c.id), n, k, salt) / 2 ** 32;
      const [d, a] = [h.half_m * Math.sqrt(0.06 + 0.84 * u(1)), 2 * Math.PI * u(2)];
      const [x, y] = [at.x_m + d * Math.cos(a), at.y_m + d * Math.sin(a)];
      if (c.parts.some((q) => q !== h && q.points.some((w, i) => near(x, y, w, q.points[i + 1]) < q.half_m * 1.3 + 1))) continue;
      const roof = h.high_m * domeAt(d / h.half_m);
      const long = roof * DRIPS.longest * u(3) ** 2.2 + 0.2;
      const r = long * (0.07 + 0.07 * u(4));
      const old = u(5);
      const [floor, top] = [at.floor_m - 0.05, at.floor_m + roof * 1.01 + 0.3];
      if (old > 0.93) {
        // A pair that met: a column.
        spike(x, y, floor, floor + 0.55 * (top - floor), 0.05 * roof + 0.3, pale, k * 2, 0.5);
        spike(x, y, top, floor + 0.5 * (top - floor), 0.05 * roof + 0.3, pale, k * 2 + 1, 0.5);
        continue;
      }
      spike(x, y, top, top - long - 0.3, r, pale, k * 2);
      if (old > 0.45) spike(x, y, floor, floor + long * (0.4 + 0.4 * u(6)), r * 1.8, pale, k * 2 + 1, 0.25);
    }
  });
  return inMatter(pos, idx, alb);
}

/** How far a place is from a line's stretch, m. */
function near(x: number, y: number, a: { x_m: number; y_m: number }, b?: { x_m: number; y_m: number }): number {
  if (!b) return Math.hypot(x - a.x_m, y - a.y_m);
  const [ux, uy] = [b.x_m - a.x_m, b.y_m - a.y_m];
  const t = Math.max(0, Math.min(1, ((x - a.x_m) * ux + (y - a.y_m) * uy) / (ux * ux + uy * uy || 1)));
  return Math.hypot(x - a.x_m - t * ux, y - a.y_m - t * uy);
}

/** Pale things in the dark, in the ground's own material: no sun, and no daylight of their own. */
function inMatter(pos: number[], idx: number[], alb: number[], sun = 0) {
  if (!idx.length) return null;
  const v = pos.length / 3;
  return { positions: new Float32Array(pos), indices: new Uint32Array(idx), albedo: new Float32Array(alb), kind: new Float32Array(v), under: Float32Array.from({ length: 2 * v }, (_, i) => (i % 2 ? 1e-10 : sun)) };
}

/** A fall's threads of water: so many to each metre it drops, at most this many, each this wide and this long, m. */
const THREADS = { per_m: 9, most: 1500, wide: [0.03, 0.16], long: [0.5, 3.2] } as const;
/**
 * Water coming down a cave's pits: threads of it that start together at the lip and part on the way down, longer as
 * they fall faster, with the spray thrown up round its foot. Drawn as pale matter in the ground's own material, so a
 * lamp finds it as it finds the wall (fudge register GU10-cave-water).
 */
export function fallsMesh(c: RecordCave, radius_m: number): { positions: Float32Array; indices: Uint32Array; albedo: Float32Array; kind: Float32Array; under: Float32Array } | null {
  const [pos, idx, alb]: [number[], number[], number[]] = [[], [], []];
  // The width a stream keeps as it goes over a lip (broad-crested: its depth about a tenth of its width).
  const lip = Math.max(0.3, Math.min(6, 0.9 * Math.sqrt(Math.max(0, c.stream_m3_s))));
  const thread = (x: number, y: number, z0: number, z1: number, wide: number, turn: number, white: number) => {
    const from = pos.length / 3;
    const [ux, uy] = [0.5 * wide * Math.cos(turn), 0.5 * wide * Math.sin(turn)];
    const drop = curveDrop(Math.hypot(x, y), radius_m);
    // Narrow at both ends, as a falling sheet tears.
    for (const [t, w] of [[0, 0.15], [0.35, 1], [1, 0.1]] as const) {
      const z = z1 + t * (z0 - z1) - drop;
      pos.push(x - w * ux, y - w * uy, z, x + w * ux, y + w * uy, z);
      alb.push(white, white, white, white, white, white);
    }
    // Each side with its own corners, so each has its own way of facing.
    pos.push(...pos.slice(from * 3));
    alb.push(...alb.slice(from * 3));
    for (const a of [from, from + 2]) idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2, a + 6, a + 8, a + 7, a + 7, a + 8, a + 9);
  };
  c.falls.forEach((f, n) => {
    const high = f.top_m - f.foot_m;
    if (!(high > 0.5)) return;
    const many = Math.round(Math.min(THREADS.most, high * THREADS.per_m * Math.max(1, lip / 0.6)));
    for (let k = 0; k < many; k++) {
      const u = (salt: number) => placeHash(seedOf(c.id), n * 4096 + k, salt, 7) / 2 ** 32;
      const t = (k + u(1)) / many;
      const spread = lip * (0.35 + 0.75 * Math.sqrt(t));
      const [d, a] = [spread * u(2) ** 0.8, 2 * Math.PI * u(3)];
      const [l0, l1] = THREADS.long;
      const long = Math.min(high * (1 - t) + 0.1, (l0 + (l1 - l0) * Math.sqrt(t)) * (0.5 + u(4)));
      const top = f.top_m + 0.1 - t * high;
      thread(f.x_m + d * Math.cos(a), f.y_m + d * Math.sin(a), top - long, top, THREADS.wide[0] + (THREADS.wide[1] - THREADS.wide[0]) * u(5), 2 * Math.PI * u(6), 0.75 + 0.2 * u(7));
    }
    const spray = Math.round(Math.min(160, 12 * lip * Math.sqrt(high)));
    for (let k = 0; k < spray; k++) {
      const u = (salt: number) => placeHash(seedOf(c.id), n * 4096 + k, salt, 8) / 2 ** 32;
      const [d, a] = [lip * (0.5 + 2.2 * u(1)), 2 * Math.PI * u(2)];
      const z = f.foot_m + (1.4 * u(3) * lip) / (0.6 + d);
      thread(f.x_m + d * Math.cos(a), f.y_m + d * Math.sin(a), z, z + 0.05 + 0.15 * u(4), 0.03 + 0.05 * u(5), 2 * Math.PI * u(6), 0.6);
    }
  });
  return inMatter(pos, idx, alb, -1);
}

/** A lamp stands at least this far up, m, and no more than this many hollow-widths from the next up a pit. */
const LAMP_UP_M = 2.5;
const LAMP_EVERY = 5;
/** A hall wider than this from its middle to its wall has three lamps, m. */
const HALL_M = 15;
/**
 * The lamps a cave is lit by for a visitor, as people who photograph big caves light them: one to a hall, a few down a
 * pit and along a passage, each as strong as its own hollow needs (the rule's `lamp_lux` on the wall). Kept near the
 * middle line and off it, so no lamp stands in a fall or under a pit.
 */
export function caveLamps(c: RecordCave, radius_m: number): LampLight[] {
  const out: LampLight[] = [];
  const put = (id: string, x: number, y: number, z: number, wall_m: number) => out.push(lampOf(id, { flux_lm: 4 * Math.PI * wall_m ** 2 * c.lamp_lux, beam_deg: 180, colour_k: c.lamp_k }, [x, y, z - curveDrop(Math.hypot(x, y), radius_m)]));
  c.parts.forEach((p, n) => {
    const turn = (2 * Math.PI * placeHash(seedOf(c.id), n, 9, 3)) / 2 ** 32;
    if (p.points.length === 1) {
      const a = p.points[0]!;
      const many = Math.max(1, Math.round(p.high_m / (LAMP_EVERY * p.half_m)));
      if (many === 1 && p.half_m > HALL_M) {
        // A hall is lit from round its edge, so no one lamp is all there is to see.
        for (let k = 0; k < 3; k++) put(`${p.id}/lamp-${k}`, a.x_m + 0.7 * p.half_m * Math.cos(turn + k * 2.1), a.y_m + 0.7 * p.half_m * Math.sin(turn + k * 2.1), a.floor_m + Math.max(LAMP_UP_M, 0.4 * p.high_m), 0.6 * p.half_m);
        return;
      }
      for (let k = 0; k < many; k++) {
        const t = turn + k * 2.4;
        const up = many === 1 ? Math.max(LAMP_UP_M, 0.18 * p.high_m) : ((k + 0.3) / many) * p.high_m;
        put(`${p.id}/lamp-${k}`, a.x_m + 0.55 * p.half_m * Math.cos(t), a.y_m + 0.55 * p.half_m * Math.sin(t), a.floor_m + up, Math.max(p.half_m, (0.5 * p.high_m) / many));
      }
      return;
    }
    p.points.slice(1).forEach((b, i) => {
      const a = p.points[i]!;
      const long = Math.hypot(b.x_m - a.x_m, b.y_m - a.y_m);
      const many = Math.max(1, Math.round(long / (2 * LAMP_EVERY * p.half_m)));
      for (let k = 0; k < many; k++) {
        const t = (k + 0.5) / many;
        const side = (k % 2 ? -0.5 : 0.5) * p.half_m;
        put(`${p.id}/lamp-${i}-${k}`, a.x_m + t * (b.x_m - a.x_m) - (side * (b.y_m - a.y_m)) / (long || 1), a.y_m + t * (b.y_m - a.y_m) + (side * (b.x_m - a.x_m)) / (long || 1), a.floor_m + t * (b.floor_m - a.floor_m) + Math.min(0.6 * p.high_m, LAMP_UP_M), 1.5 * p.half_m);
      }
    });
  });
  return out;
}

/** Whether nothing but the cave's own space lies between two places in it, read every few metres. */
export function caveClear(c: RecordCave, a: readonly number[], b: readonly number[]): boolean {
  const far = Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!);
  const n = Math.max(1, Math.ceil(far / 3));
  for (let i = 1; i < n; i++) {
    const [x, y, z] = [0, 1, 2].map((k) => a[k]! + (i / n) * (b[k]! - a[k]!)) as [number, number, number];
    if (!holds(c, [x, y, z])) return false;
  }
  return true;
}

/** Whether a place is in the cave's own space. */
const holds = (c: RecordCave, [x, y, z]: readonly [number, number, number]): boolean => c.parts.some((p) => p.points.some((q, k) => near(x, y, q, p.points[k + 1]) < 1.15 * p.half_m && z > Math.min(q.floor_m, p.points[k + 1]?.floor_m ?? q.floor_m) - 1 && z < Math.max(q.floor_m, p.points[k + 1]?.floor_m ?? q.floor_m) + p.high_m + 1));

/** Whether an eye is in the cave where it sees no sky: no clear line to any of the ways in, at their tops. */
export function caveSealed(c: RecordCave, eye: readonly [number, number, number]): boolean {
  if (!holds(c, eye)) return false;
  return c.parts.every((p) => {
    if (!p.open) return true;
    const a = p.points[0]!;
    return [0.2, 0.5, 0.8, 1].every((up) => [[0, 0], [0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]].every(([i, j]) => !caveClear(c, eye, [a.x_m + i! * p.half_m, a.y_m + j! * p.half_m, a.floor_m + up * p.high_m])));
  });
}

/** Still and running water on a cave's floor: how deep the river lies, as a share of its passage's half-width, and its edge. */
const RIVER_DEEP = 0.12;
/**
 * The river at the bottom: a sheet of water along its passage and a pool in the great hall it ends in. Clear cave water
 * over pale rock looks blue-green: water takes the red out of what comes back from its bed. Drawn in the ground's own
 * material, so it does not mirror the lamps yet (fudge register GU10-cave-water).
 */
export function caveRiver(c: RecordCave, radius_m: number): ReturnType<typeof inMatter> {
  if (!(c.stream_m3_s > 0)) return null;
  const [pos, idx, alb]: [number[], number[], number[]] = [[], [], []];
  const hue = [0.05, 0.1, 0.095];
  const sheet = (rows: [number, number, number][][]) => {
    const from = pos.length / 3;
    const w = rows[0]!.length;
    rows.forEach((row, r) =>
      row.forEach(([x, y, z], k) => {
        const u = placeHash(r, k, 41) / 2 ** 32;
        pos.push(x, y, z - curveDrop(Math.hypot(x, y), radius_m));
        // Paler where it is shallow, at its edges.
        const edge = Math.abs((2 * k) / (w - 1) - 1) ** 3;
        alb.push(...hue.map((h, i) => h * (0.85 + 0.3 * u) * (1 - edge) + edge * [0.2, 0.26, 0.22][i]!));
      }),
    );
    for (let r = 0; r + 1 < rows.length; r++)
      for (let k = 0; k + 1 < w; k++) {
        const a = from + r * w + k;
        idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1);
      }
  };
  for (const p of c.parts) {
    if (p.kind !== "river-passage") continue;
    const deep = RIVER_DEEP * p.half_m;
    const rows: [number, number, number][][] = [];
    const way = p.points.slice(1).map((b, i) => Math.atan2(b.y_m - p.points[i]!.y_m, b.x_m - p.points[i]!.x_m));
    /** Half the turn from one stretch to the next, which the water has made by the time it is at the bend. */
    const turn = (i: number) => (way[i] === undefined || way[i + 1] === undefined ? 0 : Math.atan2(Math.sin(way[i + 1]! - way[i]!), Math.cos(way[i + 1]! - way[i]!)) / 2);
    p.points.slice(1).forEach((b, i) => {
      const a = p.points[i]!;
      const long = Math.hypot(b.x_m - a.x_m, b.y_m - a.y_m);
      const n = Math.max(2, Math.ceil(long / 3));
      for (let r = i ? 1 : 0; r <= n; r++) {
        const t = r / n;
        const az = way[i]! + Math.max(0, 2 * t - 1) * turn(i) - Math.max(0, 1 - 2 * t) * turn(i - 1);
        // It keeps to one side and then the other, leaving a bank to walk on.
        const mid = 0.3 * p.half_m * Math.sin((i + t) * 2.1);
        rows.push([-1, -0.6, -0.2, 0.2, 0.6, 1].map((s) => {
          const off = mid + 0.42 * s * p.half_m;
          return [a.x_m + t * (b.x_m - a.x_m) - off * Math.sin(az), a.y_m + t * (b.y_m - a.y_m) + off * Math.cos(az), a.floor_m + t * (b.floor_m - a.floor_m) + deep];
        }));
      }
    });
    if (rows.length > 1) sheet(rows);
  }
  return inMatter(pos, idx, alb);
}
