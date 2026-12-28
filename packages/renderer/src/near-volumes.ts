// The soft volumes near the eye, ready to draw (one render engine design 28; the split rule is soft-volumes.ts). A
// level hands over its glowing and its dark clouds as roots, with how each kind splits; each frame this gives one more
// light cloud (gpu-light-cloud.ts) holding whatever has split, in depth order along the view, with the shared detail
// inside each. A cloud the eye is inside is no longer a thing on the picture: it becomes an even fog, its glow over
// everything and its dust in front of everything. Nothing here knows what level it is drawing.
import type { Vec3 } from "./frames.ts";
import type { GivesWay, LightCloud, VolumeDetail } from "./gpu-light-cloud.ts";
import { softVolumes, volumeDraw, volumesHeld, widest, type Cov, type LiveVolume, type Looking, type SplitLook, type VolumeRoots } from "./soft-volumes.ts";
import { volumeTile } from "./volume-tile.ts";

/** One kind of cloud: places, shapes and brightness (or depth) as its light cloud has them. */
export interface VolumeKind {
  at: Float32Array;
  sigma: Float32Array;
  shape: Float32Array;
  /** Per volume, r g b at the middle of a round one of width sigma: luminance, or optical depth. */
  value: Float32Array;
  /** Longest widths, 0 for one that never splits. */
  wide: Float32Array;
  look: SplitLook;
  /** No cloudy detail inside: a cluster, which splits into stars. */
  plain?: boolean;
  /** What the keys are drawn from. */
  seed: number;
}

export interface NearVolumes {
  /** This frame's near clouds, for an eye and the way it looks; null with none. */
  cloud(eye: Vec3, view: Looking): Pick<LightCloud, "key" | "at" | "sigma" | "rgb" | "shape" | "weight" | "phase" | "detail" | "dust" | "order" | "origin" | "live"> | null;
  /** For the light cloud the roots are in: how its glowing and its dark ones make room for these. */
  gives: { glow: GivesWay | null; dark: GivesWay | null };
  /** What is drawn and held now, and its memory (bytes: buffers on both sides and the splits kept). */
  stats(): { glow: number; dark: number; held: number; bytes: number; bytes_each: number };
}

/** How the near clouds are drawn, the same at every level: only shares and counts. */
export const NEAR = {
  /** Its detail repeats after this many of a volume's longest widths. */
  tile_widths: 5,
  finer: 2.7,
  layings: 2,
  /** A volume turns from a thing into fog as the eye comes within these many of its widths. */
  fog_from: 2.2,
  fog_to: 0.9,
  /**
   * A small volume right at the eye is let go: thinning within the second of these shares of the middling distance and
   * gone within the first. One a few parsecs wide would fill the picture for a frame or two as the eye went through it,
   * a black or a coloured flash.
   */
  gone: 0.04,
  thins: 0.2,
} as const;

/** The longest widths of a kind's volumes; those `not` asked for never split. */
export function widths(shape: Float32Array, splits: (i: number) => boolean): Float32Array {
  const out = new Float32Array(shape.length / 6);
  for (let i = 0; i < out.length; i++) if (splits(i)) out[i] = widest(shape.subarray(6 * i, 6 * i + 6) as unknown as Cov);
  return out;
}

/** How near the eye comes before each volume of these kinds starts to give way (`GivesWay`). */
function givesWay(kinds: readonly VolumeKind[]): GivesWay {
  const within = new Float32Array(kinds[0]?.wide.length ?? 0);
  for (const k of kinds) for (let i = 0; i < within.length; i++) if (k.wide[i]! > 0) within[i] = k.wide[i]! / k.look.from;
  return { within, ease: 1 };
}

/** What stands in a volume's phase for the size of its detail where it is the fog: drawn whole however near its middle. */
export const FOG = -1;

const BYTES = 4;
/** Floats a volume takes in the buffers: place 3, width 1, value 3, weight 1, shape 6, phase 4. */
const FLOATS = 18;
/** A split held: its volumes' numbers as the processor keeps them, 8 bytes each and their arrays' own. */
const HELD_EACH = 200;

export function nearVolumes(key: string, kinds: { glow: readonly VolumeKind[]; dark: readonly VolumeKind[] }, most: number): NearVolumes {
  const side = (all: readonly VolumeKind[]) => {
    if (!all.length) return null;
    const n = volumesHeld(most, all.map((k) => k.look)) + 1;
    const lod = softVolumes(all.map((k) => ({ roots: rootsOf(k), look: k.look })), { most });
    return { kinds: all, lod, gives: givesWay(all), n: 0, at: new Float32Array(3 * n), sigma: new Float32Array(n), value: new Float32Array(3 * n), weight: new Float32Array(n), shape: new Float32Array(6 * n), phase: new Float32Array(4 * n) };
  };
  const rootsOf = (k: VolumeKind): VolumeRoots => {
    return {
      at: k.at,
      wide: k.wide,
      root(i) {
        const area = k.sigma[i]! * k.sigma[i]!;
        return {
          key: Math.floor(volumeDraw(k.seed, i) * 4294967296) >>> 0,
          at: [k.at[3 * i]!, k.at[3 * i + 1]!, k.at[3 * i + 2]!],
          cov: Array.from(k.shape.subarray(6 * i, 6 * i + 6)) as unknown as Cov,
          amount: [k.value[3 * i]! * area, k.value[3 * i + 1]! * area, k.value[3 * i + 2]! * area],
          depth: 0,
        };
      },
    };
  };
  const glow = side(kinds.glow);
  const dark = side(kinds.dark);
  const detail: VolumeDetail = { tile: volumeTile(), finer: NEAR.finer, layings: NEAR.layings };
  let stamp = 0;

  const fill = (s: NonNullable<ReturnType<typeof side>>, live: readonly (LiveVolume & { source: number })[], eye: Vec3, mid: Vec3, forward: Vec3, half: number) => {
    const ahead = 0.02 * half;
    let n = 0;
    const fog: Vec3 = [0, 0, 0];
    for (const { v, weight: share, distance, source } of live) {
      const [xx, yy, zz, xy, xz, yz] = v.cov;
      const det = xx * (yy * zz - yz * yz) - xy * (xy * zz - yz * xz) + xz * (xy * yz - yy * xz);
      const sigma = Math.cbrt(Math.sqrt(Math.max(det, 1e-60)));
      const t = Math.max(0, Math.min(1, (distance / sigma - NEAR.fog_to) / (NEAR.fog_from - NEAR.fog_to)));
      const d: Vec3 = [v.at[0] - eye[0], v.at[1] - eye[1], v.at[2] - eye[2]];
      // How far ahead its middle is, in its own widths that way. As that falls to none it is no longer a thing on the
      // picture either, and what is left of it ahead goes over to the fog: dropped whole as its middle passed the eye, a
      // cloud over half the picture went out in one frame (27 Dec 2026).
      const [fx, fy, fz] = forward;
      const deep = Math.sqrt(Math.max(1e-60, fx * fx * xx + fy * fy * yy + fz * fz * zz + 2 * (fx * fy * xy + fx * fz * xz + fy * fz * yz)));
      const along = d[0] * fx + d[1] * fy + d[2] * fz;
      const a = Math.max(0, Math.min(1, along / deep));
      const thing = t * t * (3 - 2 * t) * a * a * (3 - 2 * a);
      const area = sigma * sigma;
      const room = Math.max(0, Math.min(1, (Math.max(distance, sigma) / half - NEAR.gone) / (NEAR.thins - NEAR.gone)));
      const weight = share * room * room * (3 - 2 * room);
      if (!(weight > 0)) continue;
      if (thing < 1) {
        // What a line of sight straight ahead still crosses: less the farther to the side its middle lies, and only the
        // share of the way through that is in front (half from its middle; the normal curve's sum, to within a hundredth).
        const aside = Math.max(0, distance * distance - along * along);
        const f = (weight * (1 - thing) * Math.exp((-0.5 * aside) / area)) / (1 + Math.exp((-1.702 * along) / deep)) / area;
        for (let k = 0; k < 3; k++) fog[k]! += f * v.amount[k]!;
      }
      if (!(thing > 0) || n >= s.sigma.length - 1) continue;
      const wide = widest(v.cov);
      s.at.set([v.at[0] - mid[0], v.at[1] - mid[1], v.at[2] - mid[2]], 3 * n);
      s.sigma[n] = sigma;
      s.value.set([v.amount[0] / area, v.amount[1] / area, v.amount[2] / area], 3 * n);
      s.weight[n] = weight * thing;
      s.shape.set(v.cov, 6 * n);
      // Its own place in the tile: its key's, so the detail stays with it as the eye moves.
      s.phase.set([volumeDraw(v.key, 20), volumeDraw(v.key, 21), volumeDraw(v.key, 22), s.kinds[source]!.plain ? 0 : 1 / (NEAR.tile_widths * wide)], 4 * n);
      n++;
    }
    if (fog[0] + fog[1] + fog[2] > 0) {
      // The fog is one more volume just before the eye, so wide that the whole picture is its flat middle.
      const wide = 40 * ahead;
      s.at.set([eye[0] + forward[0] * ahead - mid[0], eye[1] + forward[1] * ahead - mid[1], eye[2] + forward[2] * ahead - mid[2]], 3 * n);
      s.sigma[n] = wide;
      s.value.set(fog, 3 * n);
      s.weight[n] = 1;
      s.shape.set([wide * wide, wide * wide, wide * wide, 0, 0, 0], 6 * n);
      s.phase.set([0, 0, 0, FOG], 4 * n);
      n++;
    }
    s.n = n;
  };

  return {
    gives: { glow: glow?.gives ?? null, dark: dark?.gives ?? null },
    cloud(eye, view) {
      const { forward } = view;
      const near = (s: typeof glow) => {
        if (!s) return [];
        const { volumes, ease } = s.lod.live(eye, view);
        s.gives.ease = ease;
        return volumes;
      };
      const g = near(glow);
      const d = near(dark);
      if (glow) glow.n = 0;
      if (dark) dark.n = 0;
      if (g.length + d.length === 0) return null;
      // Depth order over the clouds there are: their middling distance (the mean of its logs, which moves smoothly).
      let logs = 0;
      for (const x of g) logs += Math.log(Math.max(x.distance, 1e-9));
      for (const x of d) logs += Math.log(Math.max(x.distance, 1e-9));
      const half = Math.exp(logs / (g.length + d.length));
      const mid: Vec3 = [eye[0] + forward[0] * half, eye[1] + forward[1] * half, eye[2] + forward[2] * half];
      if (glow) fill(glow, g, eye, mid, forward, half);
      if (dark) fill(dark, d, eye, mid, forward, half);
      const e = glow ?? dark!;
      return {
        key,
        at: glow ? glow.at : new Float32Array(3),
        sigma: glow ? glow.sigma : new Float32Array(1),
        rgb: glow ? glow.value : new Float32Array(3),
        shape: glow ? glow.shape : new Float32Array(6),
        weight: glow ? glow.weight : new Float32Array(1),
        phase: glow ? glow.phase : new Float32Array(4),
        detail,
        dust: dark ? { at: dark.at, sigma: dark.sigma, shape: dark.shape, depth: dark.value, weight: dark.weight, phase: dark.phase } : null,
        order: { toward: [-forward[0], -forward[1], -forward[2]], half: 0.7 * half },
        origin: [eye[0] - mid[0], eye[1] - mid[1], eye[2] - mid[2]],
        live: { stamp: ++stamp, count: glow ? e.n : 0, dark: dark?.n ?? 0 },
      };
    },
    stats() {
      const sides = [glow, dark].filter((s) => s !== null);
      const held = sides.reduce((a, s) => a + s.lod.held * Math.max(...s.kinds.map((k) => k.look.children)), 0);
      // As given, as packed to send, and on the card.
      const each = FLOATS * BYTES * 3;
      return { glow: glow?.n ?? 0, dark: dark?.n ?? 0, held, bytes: sides.reduce((a, s) => a + s.sigma.length, 0) * each + held * HELD_EACH + detail.tile.bytes.length * 2, bytes_each: each };
    },
  };
}
