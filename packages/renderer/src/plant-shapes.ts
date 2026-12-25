// The shapes of a world's plants (VG5), made from the kernel's kinds (sse-life plants.rs, VG4): a stem and collectors
// held up to a star, which is all a plant that lives on light has to be. Leaves are real geometry, not cut-out
// pictures, so they shade the ground and each other by the one shadow map. Every shape is a unit plant: foot at the
// origin, 1 tall, its crown 1 wide, scaled by the plant's own height and width when drawn.
import type { PlantKind } from "../../ui-contract/src/index.ts";
import { crownRadius } from "./ground-plants.ts";
import { strange } from "./plant-strange.ts";
import { mix32, unit24 } from "./place-noise.ts";

/** What a vertex is: wood takes no plant colour, a leaf does, a cap is a rotter's own. */
export const PART = { stem: 0, leaf: 1, cap: 2 } as const;

export interface PlantShape {
  /** x, y, z per vertex (triangles, not indexed). */
  position: Float32Array;
  normal: Float32Array;
  /** Per vertex: what it is (PART), how much open sky it sees (0..1), and its leaf's own number (0..1; below 0 to -1, a great sheet's dark bands). */
  look: Float32Array;
  /**
   * Per vertex: where on its spray (along it 0..1, across it -1..1) and how many pairs of leaves the spray carries; the
   * shader cuts the leaves out of it. No pairs: whole (a blade, a cap, wood).
   */
  spray: Float32Array;
}

export type V = [number, number, number];
export const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const unit = (a: V): V => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export class Builder {
  p: number[] = [];
  n: number[] = [];
  l: number[] = [];
  s: number[] = [];
  tri(a: V, b: V, c: V, na: V, nb: V, nc: V, part: number, sky: readonly [number, number, number], own: number, spray: readonly number[] = [0, 0, 0, 0, 0, 0, 0, 0, 0]) {
    this.s.push(...spray);
    this.p.push(...a, ...b, ...c);
    this.n.push(...na, ...nb, ...nc);
    this.l.push(part, sky[0], own, part, sky[1], own, part, sky[2], own);
  }
  /** A tapering round limb from `a` to `b`, `ra` and `rb` thick (half-widths), `sides` round. */
  limb(a: V, b: V, ra: number, rb: number, sides: number, sky: number, flat: V = [1, 1, 1]) {
    const d = unit(add(b, a, -1));
    const u = unit(cross(d, Math.abs(d[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1]));
    const v = cross(d, u);
    const ring = (o: V, r: number, i: number): [V, V] => {
      const t = (i / sides) * 2 * Math.PI;
      const nrm: V = [u[0] * Math.cos(t) + v[0] * Math.sin(t), u[1] * Math.cos(t) + v[1] * Math.sin(t), u[2] * Math.cos(t) + v[2] * Math.sin(t)];
      return [[o[0] + nrm[0] * r * flat[0], o[1] + nrm[1] * r * flat[1], o[2] + nrm[2] * r * flat[2]], nrm];
    };
    for (let i = 0; i < sides; i++) {
      const [a0, n0] = ring(a, ra, i);
      const [a1, n1] = ring(a, ra, i + 1);
      const [b0] = ring(b, rb, i);
      const [b1] = ring(b, rb, i + 1);
      this.tri(a0, a1, b0, n0, n1, n0, PART.stem, [sky, sky, sky], 0);
      this.tri(a1, b1, b0, n1, n1, n0, PART.stem, [sky, sky, sky], 0);
    }
  }
  /** A leaf from its foot along `dir`, `len` long and `wide` across, its face up `face`; shaded as part of the crown it is on (`out`). */
  leaf(foot: V, dir: V, face: V, len: number, wide: number, out: V, sky: number, own: number, pairs = 0) {
    const side = unit(cross(dir, face));
    const mid = add(foot, dir, len * 0.45);
    const tip = add(foot, dir, len);
    // Folded a little along its middle, so its halves catch the light apart.
    const lift = add(mid, face, -wide * 0.18);
    const l = add(mid, side, -wide / 2);
    const r = add(mid, side, wide / 2);
    const nl = unit(add(add(out, face, 0.8), side, -0.35));
    const nr = unit(add(add(out, face, 0.8), side, 0.35));
    const s: readonly [number, number, number] = [sky * 0.85, sky, sky];
    const at = { foot: [0, 0, pairs], mid: [0.45, 0, pairs], l: [0.45, -1, pairs], r: [0.45, 1, pairs], tip: [1, 0, pairs] };
    this.tri(foot, lift, l, nl, nl, nl, PART.leaf, s, own, [...at.foot, ...at.mid, ...at.l]);
    this.tri(l, lift, tip, nl, nl, nl, PART.leaf, s, own, [...at.l, ...at.mid, ...at.tip]);
    this.tri(foot, r, lift, nr, nr, nr, PART.leaf, s, own, [...at.foot, ...at.r, ...at.mid]);
    this.tri(r, tip, lift, nr, nr, nr, PART.leaf, s, own, [...at.r, ...at.tip, ...at.mid]);
  }
  /**
   * A curved sheet, `at(u, v)` for u and v 0..1, `nu` by `nv` patches, smooth-shaded. `out` leans its light toward the crown
   * it is part of; `tone` numbers each patch (a leaf's own shade), so bands and ribs show; `cut` drops a patch.
   */
  sheet(at: (u: number, v: number) => V, nu: number, nv: number, sky: (u: number, v: number) => number, tone: (u: number, v: number) => number, cut?: (u: number, v: number) => boolean) {
    const e = 1e-3;
    const pt: V[] = [];
    const nr: V[] = [];
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const [u, v] = [i / nu, j / nv];
        const [u0, u1] = [Math.max(0, u - e), Math.min(1, u + e)];
        const [v0, v1] = [Math.max(0, v - e), Math.min(1, v + e)];
        // A sheet that closes to a point there takes its side from just inside.
        const du = add(at(u1, Math.min(0.98, Math.max(0.02, v))), at(u0, Math.min(0.98, Math.max(0.02, v))), -1);
        const dv = add(at(Math.min(0.98, Math.max(0.02, u)), v1), at(Math.min(0.98, Math.max(0.02, u)), v0), -1);
        const n = cross(du, dv);
        pt.push(at(u, v));
        nr.push(unit(n));
      }
    const id = (i: number, j: number) => j * (nu + 1) + i;
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const [u, v] = [(i + 0.5) / nu, (j + 0.5) / nv];
        if (cut?.(u, v)) continue;
        const [a, b, c, d] = [id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j + 1)];
        const s = [sky(i / nu, j / nv), sky((i + 1) / nu, j / nv), sky((i + 1) / nu, (j + 1) / nv), sky(i / nu, (j + 1) / nv)] as const;
        const own = 2 * tone(u, v) - 1;
        this.tri(pt[a]!, pt[b]!, pt[c]!, nr[a]!, nr[b]!, nr[c]!, PART.leaf, [s[0], s[1], s[2]], own);
        this.tri(pt[a]!, pt[c]!, pt[d]!, nr[a]!, nr[c]!, nr[d]!, PART.leaf, [s[0], s[2], s[3]], own);
      }
  }
  done(): PlantShape {
    return { position: new Float32Array(this.p), normal: new Float32Array(this.n), look: new Float32Array(this.l), spray: new Float32Array(this.s) };
  }
}

/** Leaves of a tall plant's shape and of a bush's, near and farther off: each stands for a spray of the real ones. */
export const LEAVES = { tall: [1000, 380], bush: [260, 90] } as const;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/**
 * A tall plant or a bush of a kind, `variant` telling its shapes apart. The crown's outline, its layers, how its
 * collectors hang and how far apart its stem stands clear are the kind's; which spray sits where is drawn.
 */
function crowned(k: PlantKind, variant: number, weight: number): PlantShape {
  const b = new Builder();
  const seed = mix32((0x506c616e ^ (variant * 7919)) >>> 0);
  let c = 0;
  const rnd = () => unit24(mix32((seed ^ mix32(++c)) >>> 0));
  const tall = k.part === "tall";
  const clear = Math.min(0.85, Math.max(0.02, k.clear));
  const stem = Math.max(0.004, k.stem / 2);
  const lean = Math.tan(Math.min(0.45, ((k.lean_deg + 1.5) * Math.PI) / 180));
  const axis = (z: number): V => [lean * z * z, 0.35 * lean * Math.sin(z * 5 + variant), z];
  // The unit crown is 1 wide, but the plant's own width is laid on by the draw: stems are thinned to match.
  const thin = 1 / Math.max(0.05, k.width);
  const steps = tall && !weight ? 5 : 2;
  const top = 0.94;
  for (let i = 0; i < steps; i++) {
    const z0 = (i / steps) * top;
    const z1 = ((i + 1) / steps) * top;
    const r = (z: number) => stem * thin * (1 - 0.86 * z) * (z < 0.02 ? 1.5 : 1);
    b.limb(axis(z0), axis(z1), r(z0), r(z1), tall && !weight ? 7 : 4, 0.35 + 0.4 * z0);
  }
  const tiers = Math.max(1, k.tiers);
  const n = LEAVES[tall ? "tall" : "bush"][weight]!;
  // Limbs out to each layer, two or three a layer, holding what hangs on them.
  const limbs = Math.min(weight ? 5 : tall ? 16 : 7, tiers * 3);
  for (let i = 0; i < limbs; i++) {
    const t = (i + 0.5) / limbs;
    const z = clear + (1 - clear) * t * 0.86;
    const a = i * GOLDEN + variant;
    const r = 0.5 * crownRadius(k.crown, Math.min(0.97, t + 0.06)) * 0.8;
    if (r < 0.03) continue;
    const foot = axis(Math.max(0.02, z - r * (0.55 - 0.7 * k.droop)));
    b.limb(foot, [foot[0] + Math.cos(a) * r, foot[1] + Math.sin(a) * r, z], stem * thin * 0.34 * (1 - 0.6 * t), stem * thin * 0.1, 3, 0.4);
  }
  // A spray's size: enough of them to close the crown about three times over, never smaller than one leaf.
  const spray = Math.max(k.leaf_m / Math.max(0.2, k.height_m * k.width), (tall ? 2.4 : 2.3) / Math.sqrt(n));
  // Pairs of leaves along a spray: as many as fit, leaves being the size the kernel gives, up to what can be told apart.
  const pairs = Math.max(3, Math.min(weight ? 5 : 9, Math.round((spray * k.height_m * k.width) / Math.max(0.02, 2.2 * k.leaf_m))));
  const aspect = Math.max(0.22, Math.min(0.85, k.leaf_aspect));
  for (let i = 0; i < n; i++) {
    // Layers: collectors gather on the crown's tiers, more of them where the crown is wide.
    let t = 0.5;
    for (let q = 0; q < 6; q++) {
      t = 0.02 + 0.96 * rnd();
      if (rnd() < 0.12 + 0.88 * crownRadius(k.crown, t)) break;
    }
    const layer = (Math.floor(t * tiers) + 0.5) / tiers;
    const tt = Math.min(0.985, Math.max(0.015, layer + (t - layer) * (tiers <= 2 ? 1 : 0.62)));
    const a = i * GOLDEN + 0.6 * rnd();
    const R = 0.5 * crownRadius(k.crown, tt);
    // Most on the outside, where the light is.
    const f = Math.pow(rnd(), 0.42);
    const o = axis(clear + (1 - clear) * tt);
    const foot: V = [o[0] + Math.cos(a) * R * f, o[1] + Math.sin(a) * R * f, o[2] + (rnd() - 0.5) * (0.35 / tiers) * (1 - clear)];
    const outward: V = [Math.cos(a), Math.sin(a), 0];
    // Held flat to a high star or stood toward a low one, then let hang by its droop.
    const rise = 0.35 - 1.25 * k.droop + 0.5 * (rnd() - 0.5);
    const turn = a + 1.1 * (rnd() - 0.5);
    // Heights are stretched by the plant's height over its width when drawn; undo it so a spray keeps its shape.
    const squash = k.width;
    const dir = unit([Math.cos(turn), Math.sin(turn), rise]);
    const up = unit([-Math.cos(turn) * rise + 0.4 * (rnd() - 0.5), -Math.sin(turn) * rise + 0.4 * (rnd() - 0.5), 1]);
    const size = spray * (0.75 + 0.5 * rnd());
    const out = unit([outward[0] * (0.25 + f), outward[1] * (0.25 + f), 1.7 * (tt - 0.38)]);
    const depth = 0.3 + 0.7 * f * (0.45 + 0.55 * tt);
    b.leaf(foot, [dir[0], dir[1], dir[2] * squash], [up[0], up[1], up[2] * squash], size, size * aspect * 1.5, out, depth, rnd(), pairs);
  }
  return b.done();
}

/** A tuft of the low cover: blades that bend, or a rosette of leaves lying low. */
function tuft(k: PlantKind, variant: number): PlantShape {
  const b = new Builder();
  const seed = mix32((0x74756674 ^ (variant * 7919)) >>> 0);
  let c = 0;
  const rnd = () => unit24(mix32((seed ^ mix32(++c)) >>> 0));
  if (k.form.includes("rosette")) {
    const n = 9;
    for (let i = 0; i < n; i++) {
      const a = i * GOLDEN + 0.4 * rnd();
      const up = 0.35 + 0.5 * (1 - k.droop) * rnd() + (i / n) * 0.5;
      b.leaf([0.02 * Math.cos(a), 0.02 * Math.sin(a), 0.03], unit([Math.cos(a), Math.sin(a), up]), unit([-Math.cos(a) * up, -Math.sin(a) * up, 1]), 0.5 * (0.7 + 0.5 * rnd()), 0.42 * Math.max(0.3, k.leaf_aspect), [0, 0, 1], 0.6 + 0.4 * rnd(), rnd());
    }
    return b.done();
  }
  const blades = 17;
  for (let i = 0; i < blades; i++) {
    const a = i * GOLDEN + rnd();
    const r = 0.36 * Math.sqrt(rnd());
    const h = 0.55 + 0.45 * rnd();
    const bend = (0.1 + 0.5 * k.droop) * (0.5 + rnd());
    const wide = 0.035 + 0.02 * rnd();
    const dir: V = [Math.cos(a), Math.sin(a), 0];
    const side: V = [-dir[1], dir[0], 0];
    const foot: V = [r * Math.cos(a * 1.7), r * Math.sin(a * 1.7), -0.03];
    const mid: V = [foot[0] + dir[0] * bend * 0.3, foot[1] + dir[1] * bend * 0.3, h * 0.58];
    const tip: V = [foot[0] + dir[0] * bend, foot[1] + dir[1] * bend, h * (1 - 0.35 * k.droop * bend)];
    // Lit as the meadow they are part of, more than as a blade edge on.
    const nrm = unit([dir[0] * 0.35, dir[1] * 0.35, 1]);
    const own = rnd();
    const [fl, fr] = [add(foot, side, -wide), add(foot, side, wide)];
    const [ml, mr] = [add(mid, side, -wide * 0.75), add(mid, side, wide * 0.75)];
    b.tri(fl, fr, ml, nrm, nrm, nrm, PART.leaf, [0.35, 0.35, 0.75], own);
    b.tri(fr, mr, ml, nrm, nrm, nrm, PART.leaf, [0.35, 0.75, 0.75], own);
    b.tri(ml, mr, tip, nrm, nrm, nrm, PART.leaf, [0.75, 0.75, 1], own);
  }
  return b.done();
}

/** A rotter: a stalk and a cap that sheds rain off what it drops. */
function stalkAndCap(k: PlantKind, variant: number): PlantShape {
  const b = new Builder();
  const w = 1 / Math.max(0.1, k.width);
  const r = Math.min(0.24, Math.max(0.03, k.stem / 2) * w);
  const bend = 0.05 * Math.sin(variant * 2.3);
  b.limb([0, 0, -0.04], [bend, 0, 0.45], r * 1.15, r * 0.9, 8, 0.45);
  b.limb([bend, 0, 0.45], [bend * 1.5, 0, 0.86], r * 0.9, r * 0.8, 8, 0.3);
  // The cap, as rings from its rim to its crown.
  const under = Math.min(0.9, Math.max(0.5, k.clear));
  const sides = 14;
  const rings: [number, number][] = [[0.5, under], [0.46, under + (1 - under) * 0.42], [0.33, under + (1 - under) * 0.76], [0.16, under + (1 - under) * 0.95], [0, 1]];
  const at = (q: number, i: number): V => {
    const t = (i / sides) * 2 * Math.PI;
    const [rad, z] = rings[q]!;
    const wave = q === 0 ? 1 + 0.04 * Math.sin(5 * t + variant) : 1;
    return [bend * 1.5 + rad * wave * Math.cos(t), rad * wave * Math.sin(t), z];
  };
  const nrm = (q: number, i: number): V => {
    const t = (i / sides) * 2 * Math.PI;
    const s = [1, 0.8, 0.5, 0.25, 0][q]!;
    return unit([s * Math.cos(t), s * Math.sin(t), 0.35 + q * 0.3]);
  };
  for (let i = 0; i < sides; i++) {
    for (let q = 0; q + 1 < rings.length; q++) {
      b.tri(at(q, i), at(q, i + 1), at(q + 1, i), nrm(q, i), nrm(q, i + 1), nrm(q + 1, i), PART.cap, [0.9, 0.9, 1], q / 5);
      if (q + 2 < rings.length) b.tri(at(q, i + 1), at(q + 1, i + 1), at(q + 1, i), nrm(q, i + 1), nrm(q + 1, i + 1), nrm(q + 1, i), PART.cap, [0.9, 1, 1], q / 5);
    }
    // The gills beneath, in their own shade.
    b.tri(at(0, i + 1), at(0, i), [bend * 1.5, 0, under + 0.06], [0, 0, -1], [0, 0, -1], [0, 0, -1], PART.cap, [0.3, 0.3, 0.12], 0.9);
  }
  return b.done();
}

/** The unit shape of a kind: `variant` tells its shapes apart, `weight` 1 is the lighter one for farther off. */
export function plantShape(k: PlantKind, variant = 0, weight: 0 | 1 | number = 0): PlantShape {
  if (k.plan && k.plan !== "branches") return strange(k, variant, weight ? 1 : 0);
  return k.part === "fungal" ? stalkAndCap(k, variant) : k.part === "ground" ? tuft(k, variant) : crowned(k, variant, weight ? 1 : 0);
}
