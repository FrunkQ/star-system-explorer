// Soft volumes with a level of detail (Alex, 22 Dec 2026: "a cloud LoD... that is fine at distance, but needs to be
// evolved as it approaches the camera... mechanisms created here will be reused at other levels"; one render engine
// design 28.3, 28.8, 28.9). Anything diffuse, glowing or dark, is a soft volume: a Gaussian with a place, a shape and
// an amount. Far off it is drawn as one. As it grows on the picture it gives way to a handful of smaller ones inside
// it, drawn by key from its own amount, and they to theirs, so that near the camera there are always small clouds at
// different depths to pass. Nothing is made: a volume's children hold its amount between them, have its middle and,
// together, its shape, and the same key always gives the same children.
//
// One rule for every level. Nothing here knows what the volumes are: how many children, how clumpy and how deep to go
// are the caller's (the level's `look` row). Only what is near is split, and what is split is let go when it is far, so
// the memory held is bounded by the picture and never by the size of what is flown through.
import type { Vec3 } from "./frames.ts";

/** Covariance in the volume's units² (xx yy zz xy xz yz), as gpu-light-cloud.ts. */
export type Cov = readonly [number, number, number, number, number, number];

export interface SoftVolume {
  /** What its children are drawn from: a volume's own number, never its place in a list. */
  key: number;
  at: Vec3;
  cov: Cov;
  /** Its whole amount in each screen channel: what it glows, or what it takes away. */
  amount: Vec3;
  /** Times it has been split from its root. */
  depth: number;
}

/** How a kind of volume splits: numbers from the level's look, the same for every volume of the kind. */
export interface SplitLook {
  /** Children to a split. */
  children: number;
  /** The share of the parent's spread that is between the children (the rest is their own size): 0.75 halves them. */
  apart: number;
  /** How unequal they are: the spread of the log of their amounts. */
  clumpy: number;
  /** How far their colours part from the parent's (the spread of the log of each channel); each channel's sum is kept. */
  hues?: number;
  /** Splits from a root to the smallest. */
  deepest: number;
  /** How much of the room for near volumes one of its takes (1 where not given): less for points, which cost no pixels. */
  room?: number;
  /** A volume starts to give way when its longest width over its distance reaches this, and has at `GIVEN` times it. */
  from: number;
}

/** A volume has wholly given way at this many times the size it starts at: one rule for every kind. */
export const GIVEN = 1.8;

const mix = (h: number, k: number) => {
  let v = Math.imul(h ^ Math.imul(k + 1, 0x9e3779b1), 0x85ebca6b);
  v = Math.imul(v ^ (v >>> 13), 0xc2b2ae35);
  return (v ^ (v >>> 16)) >>> 0;
};
/** A keyed draw, 0 to 1. */
export const volumeDraw = (key: number, k: number): number => (mix(key, k) + 0.5) / 4294967296;

/** Two keyed draws from a bell curve. */
function bells(key: number, k: number): [number, number] {
  const r = Math.sqrt(-2 * Math.log(volumeDraw(key, k)));
  const t = 2 * Math.PI * volumeDraw(key, k + 1);
  return [r * Math.cos(t), r * Math.sin(t)];
}

/** The lower triangle that turns round draws into draws of this shape (Cholesky). */
function rootOf([xx, yy, zz, xy, xz, yz]: Cov): [number, number, number, number, number, number] {
  const a = Math.sqrt(Math.max(xx, 1e-30));
  const b = xy / a;
  const c = xz / a;
  const d = Math.sqrt(Math.max(yy - b * b, 1e-30));
  const e = (yz - b * c) / d;
  return [a, b, c, d, e, Math.sqrt(Math.max(zz - c * c - e * e, 1e-30))];
}

/** A volume's children: its amount shared out, its middle kept, and its shape kept in each and between them. */
export function splitVolume(v: SoftVolume, look: SplitLook): SoftVolume[] {
  const n = look.children;
  const key = (i: number) => mix(v.key, 1000 + i);
  const w = Array.from({ length: n }, (_, i) => Math.exp(look.clumpy * bells(key(i), 0)[0]));
  const all = w.reduce((s, x) => s + x, 0);
  const hues = look.hues ?? 0;
  const tint = w.map((x, i): Vec3 => {
    if (!hues) return [x, x, x];
    const [a, b] = bells(key(i), 6);
    return [x * Math.exp(hues * a), x * Math.exp(hues * b), x * Math.exp(hues * bells(key(i), 8)[0])];
  });
  const sum: Vec3 = [0, 0, 0];
  for (const t of tint) for (let k = 0; k < 3; k++) sum[k]! += t[k]!;
  const p = w.map((_, i): Vec3 => {
    const [a, b] = bells(key(i), 2);
    return [a, b, bells(key(i), 4)[0]];
  });
  // Their middles weighed together are the parent's middle, and their spread is as asked, whatever was drawn.
  const mid: Vec3 = [0, 0, 0];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) mid[k]! += (w[i]! / all) * p[i]![k]!;
  let spread = 0;
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) spread += ((w[i]! / all) * (p[i]![k]! - mid[k]!) ** 2) / 3;
  const f = Math.sqrt(look.apart / Math.max(spread, 1e-9));
  const [a, b, c, d, e, g] = rootOf(v.cov);
  const own = 1 - look.apart;
  const cov = v.cov.map((x) => x * own) as unknown as Cov;
  return p.map((q, i) => {
    const x = f * (q[0] - mid[0]);
    const y = f * (q[1] - mid[1]);
    const z = f * (q[2] - mid[2]);
    const s = tint[i]!;
    return { key: key(i), at: [v.at[0] + a * x, v.at[1] + b * x + d * y, v.at[2] + c * x + e * y + g * z], cov, amount: [(v.amount[0] * s[0]) / sum[0], (v.amount[1] * s[1]) / sum[1], (v.amount[2] * s[2]) / sum[2]], depth: v.depth + 1 };
  });
}

/** Its longest width, one sigma (the square root of the covariance's largest stretch, bounded by its trace). */
export function widest([xx, yy, zz, xy, xz, yz]: Cov): number {
  // The largest eigenvalue of a symmetric 3 by 3, in closed form (Smith 1961).
  const q = (xx + yy + zz) / 3;
  const p2 = (xx - q) ** 2 + (yy - q) ** 2 + (zz - q) ** 2 + 2 * (xy * xy + xz * xz + yz * yz);
  if (!(p2 > 1e-24 * q * q)) return Math.sqrt(q);
  const p = Math.sqrt(p2 / 6);
  const [a, b, c, d, e, f] = [(xx - q) / p, (yy - q) / p, (zz - q) / p, xy / p, xz / p, yz / p];
  const r = Math.max(-1, Math.min(1, (a * (b * c - f * f) - d * (d * c - f * e) + e * (d * f - b * e)) / 2));
  return Math.sqrt(q + 2 * p * Math.cos(Math.acos(r) / 3));
}

/** The share a volume keeps for itself at this size on the picture (width over distance); its children have the rest. */
export function keptShare(size: number, look: Pick<SplitLook, "from">): number {
  const t = Math.max(0, Math.min(1, (size / look.from - 1) / (GIVEN - 1)));
  return 1 - t * t * (3 - 2 * t);
}

/** A volume thins out once its middle is nearer in depth than this many of its longest widths. */
export const LEVEL = 0.6;
/**
 * How much of a volume is drawn when its middle is this far off in depth (the drawer's own rule). It is drawn flat at
 * its middle's depth, so level with the eye it would lie over the whole picture as a veil, and go in one frame once it
 * was behind; it thins out over the last of the way instead.
 */
export function aheadShare(depth: number, wide: number): number {
  const t = Math.max(0, Math.min(1, depth / (LEVEL * wide)));
  return t * t * (3 - 2 * t);
}

/** One volume to draw now, and how much of itself it is drawn at. */
export interface LiveVolume {
  v: SoftVolume;
  weight: number;
  distance: number;
}

/** The roots that may split, side by side: places, longest widths, and a volume made on demand. */
export interface VolumeRoots {
  at: Float32Array;
  /** Each root's longest width; 0: it never splits. */
  wide: Float32Array;
  root(i: number): SoftVolume;
}

/** One kind of volume to draw near the eye. */
export interface VolumeSource {
  roots: VolumeRoots;
  look: SplitLook;
}

/** Which way the eye looks (a unit direction) and the angle from there to the picture's corner, radians. */
export interface Looking {
  forward: Vec3;
  half: number;
}

/** Volumes held at the very most, however little room each takes, for this much room. */
export const volumesHeld = (most: number, looks: readonly Pick<SplitLook, "room">[]): number => (looks.some((l) => (l.room ?? 1) < 1) ? 3 * most : most);

/** The wait is tried in steps of a fiftieth. */
const STEP = 1.02;

/** How far out a volume still shows, in its longest widths (the drawer's own reach, and its children's strays). */
const REACH = 3;

/** Whether any of a volume this wide, this far off along (dx, dy, dz), can be on the picture. */
function onPicture(view: Looking | undefined, dx: number, dy: number, dz: number, distance: number, wide: number): boolean {
  if (!view || distance <= REACH * wide) return true;
  const c = (dx * view.forward[0] + dy * view.forward[1] + dz * view.forward[2]) / distance;
  return Math.acos(Math.max(-1, Math.min(1, c))) - Math.asin((REACH * wide) / distance) < view.half;
}

export interface SoftVolumes {
  /**
   * The volumes near the eye that stand in for their roots, for this eye, each with its source's index. A root's own
   * share is its drawer's to take off (`keptShare` at `ease`, the same rule in the shader), so these begin at its
   * children.
   */
  live(eye: Vec3, view?: Looking): { volumes: (LiveVolume & { source: number })[]; ease: number };
  /** Splits held now (each a handful of volumes). */
  readonly held: number;
}

/**
 * The volumes near a moving eye, `most` of them at the very most (each counted by its look's `room`). Where the picture asks for more, every kind waits
 * until it is `ease` times larger before it gives way (never less than `least`, the quality setting): the detail comes
 * a little later everywhere, and nothing is cut off or jumps. Splits are kept while they are in use and a little after,
 * the longest unused let go first past `keep`. What is drawn depends on the eye alone, never on how it got there.
 */
export function softVolumes(sources: readonly VolumeSource[], opts: { most: number; least?: number; keep?: number }): SoftVolumes {
  const { most, least = 1 } = opts;
  const held = volumesHeld(most, sources.map((s) => s.look));
  const keep = opts.keep ?? Math.ceil(most / 2);
  const splits = new Map<number, SoftVolume[]>();
  const rooted = sources.map(() => new Map<number, SoftVolume>());
  const rootOf = (source: number, i: number) => {
    const have = rooted[source]!;
    let v = have.get(i);
    if (!v) {
      if (have.size >= keep) have.clear();
      have.set(i, (v = sources[source]!.roots.root(i)));
    }
    return v;
  };
  let step = 0;
  const childrenOf = (v: SoftVolume, look: SplitLook) => {
    let c = splits.get(v.key);
    if (c) splits.delete(v.key);
    else c = splitVolume(v, look);
    splits.set(v.key, c);
    return c;
  };
  return {
    live(eye, view) {
      const near: { source: number; i: number; wide: number; distance: number; asks: number }[] = [];
      sources.forEach(({ roots, look }, source) => {
        for (let i = 0; i < roots.wide.length; i++) {
          const w = roots.wide[i]!;
          if (!(w > 0)) continue;
          const d2 = (roots.at[3 * i]! - eye[0]) ** 2 + (roots.at[3 * i + 1]! - eye[1]) ** 2 + (roots.at[3 * i + 2]! - eye[2]) ** 2;
          const from = look.from * least;
          if (w * w <= from * from * d2) continue;
          const distance = Math.sqrt(Math.max(d2, 1e-30));
          if (!onPicture(view, roots.at[3 * i]! - eye[0], roots.at[3 * i + 1]! - eye[1], roots.at[3 * i + 2]! - eye[2], distance, w)) continue;
          near.push({ source, i, wide: w, distance, asks: w / distance / look.from });
        }
      });
      // The largest asker first, so a count that is too many is found soon.
      near.sort((a, b) => b.asks - a.asks);
      let out: (LiveVolume & { source: number })[] = [];
      let drawn = 0;
      /** Everything drawn at this ease; false as soon as it is too much. */
      const draw = (ease: number) => {
        out = [];
        drawn = ease;
        let room = 0;
        const give = (v: SoftVolume, wide: number, share: number, distance: number, source: number): boolean => {
          const look = sources[source]!.look;
          const own = v.depth >= look.deepest ? 1 : keptShare(wide / Math.max(distance, 1e-30) / ease, look);
          // A root is drawn by its own drawer; what it does not keep is here.
          if (v.depth > 0 && own > 0) {
            room += look.room ?? 1;
            if (room > most + 1e-6 || out.length >= held) return false;
            out.push({ v, weight: share * own, distance, source });
          }
          if (own >= 1) return true;
          const narrower = wide * Math.sqrt(1 - look.apart);
          for (const x of childrenOf(v, look)) {
            const [dx, dy, dz] = [x.at[0] - eye[0], x.at[1] - eye[1], x.at[2] - eye[2]];
            const d = Math.hypot(dx, dy, dz);
            if (onPicture(view, dx, dy, dz, d, narrower) && !give(x, narrower, share * (1 - own), d, source)) return false;
          }
          return true;
        };
        for (const n of near) {
          if (n.asks <= ease) break;
          if (!give(rootOf(n.source, n.i), n.wide, 1, n.distance, n.source)) return false;
        }
        return true;
      };
      // The first step that fits, looked for from where it last was (it moves little from frame to frame, and which step
      // it is does not depend on where the looking began).
      const fits = (k: number) => draw(least * STEP ** k);
      if (fits(step)) {
        let jump = 1;
        while (step > 0 && fits(Math.max(0, step - jump))) (step = Math.max(0, step - jump)), (jump *= 2);
        let low = Math.max(-1, step - jump);
        while (step - low > 1) {
          const m = (step + low) >> 1;
          if (fits(m)) step = m;
          else low = m;
        }
      } else {
        let low = step;
        let jump = 1;
        while (!fits((step = low + jump))) (low = step), (jump *= 2);
        while (step - low > 1) {
          const m = (step + low) >> 1;
          if (fits(m)) step = m;
          else low = m;
        }
      }
      const ease = least * STEP ** step;
      if (drawn !== ease) draw(ease);
      for (const k of splits.keys()) {
        if (splits.size <= keep) break;
        splits.delete(k);
      }
      return { volumes: out, ease };
    },
    get held() {
      return splits.size;
    },
  };
}
