// Which pieces of a megastructure's hull are drawn from where the eye is (MY1; design 5). As the ground does, a hull keeps
// one small grid and draws it once for each tile in view, large far off and small close to (gpu-hull.ts). A tile's key comes
// from its parent's, so nothing is listed or stored. Where a block is wide enough to see it is handed over as a shape of its
// own, with real walls; the rest is worked out at the pixel by the same rule (hull-rule.ts).
import { KeptStore } from "../../ui-contract/src/index.ts";
import { cutOf, CUTS, districtOf, fateOf, LEAST_M, PORT_M, toneOf, wayWidth } from "./hull-rule.ts";
import { NUM_H } from "./hull-ops.ts";
import { MAX_DISTRICTS, type District } from "./hull-dress.ts";
import { dot, meets, plus, standAt, type Hull, type Sheet, type V3 } from "./hull-sheets.ts";
import { placeHash } from "./place-noise.ts";

/** What a smooth sheet is dressed in: plates and seams, no blocks. The last row of the card's table. */
export const SMOOTH: District = { id: "smooth", name: "Smooth", raise: 0, stop: 0.05, port: 0, relief: 0, cap_m: 1, street_m: 1.2, tone: 1.02, rough: 0.42, metal: 0.25, windows: 0, lamps: 0.03 };
/** Numbers a tile and a block take on the card: whole rows of four. */
export const TILE_FLOATS = 40;
export const BLOCK_FLOATS = 28;
/** Quarterings the card follows below a tile it is given. */
export const STEPS = 9;

export interface HullEye {
  /** In the structure's own frame, metres. */
  at: V3;
  forward: V3;
  /** Half the picture's diagonal, radians. */
  half: number;
  px_per_rad: number;
}
export interface HullLimits {
  /** A tile wider than this is drawn as four, pixels. */
  tile_px: number;
  /** Blocks wider than this are shapes, and at most this many. */
  block_px: number;
  blocks: number;
  /** Time a frame may spend working out blocks it has not met before, ms. */
  budget_ms: number;
}
export const HULL_LIMITS: Record<"webgpu" | "webgl2", HullLimits> = {
  webgpu: { tile_px: 300, block_px: 7, blocks: 26000, budget_ms: 4 },
  webgl2: { tile_px: 340, block_px: 14, blocks: 7000, budget_ms: 4 },
};
export interface Drawn {
  tiles: Float32Array;
  tile_count: number;
  blocks: Float32Array;
  block_count: number;
  /** Which carved places are drawn. */
  cut: boolean[];
  /** Blocks in view are not worked out yet: another frame brings them. Those left out for want of room are not this. */
  short: boolean;
}

const low3 = (n: number) => Math.min(3, Math.max(0, n));
/** How large the squares are that end at line `i` of a level: how many times it halves, up to 3. `below`: levels from there to the plots. */
function rank(i: number, level: number, below: number): number {
  let n = below;
  for (let k = level; k > 0 && n < 3 && i % 2 === 0; k--, i /= 2) n++;
  return low3(n);
}

/** One plot of hull. */
export interface Plot {
  sheet: Sheet;
  i: number;
  j: number;
  key: number;
  district: number;
  ranks: [number, number, number, number];
  tone: number;
}
/** Where a point of a plot stands: metres from the structure's middle, the ways along it in metres a metre of plot, and out. */
export function onPlot(p: Plot, x: number, y: number): { p: V3; t: V3; b: V3; n: V3 } {
  const s = p.sheet;
  const many = 2 ** s.plot_level;
  const [du, dv] = [1 / (s.round * many), 1 / many];
  const st = standAt(s, (p.i + x / s.plot_m) * du, (p.j + y / s.plot_m) * dv);
  const k = du / s.plot_m;
  const l = dv / s.plot_m;
  return { p: st.p, t: [st.t[0] * k, st.t[1] * k, st.t[2] * k], b: [st.b[0] * l, st.b[1] * l, st.b[2] * l], n: st.n };
}

interface Frame {
  p: V3;
  t: V3;
  b: V3;
  n: V3;
  x: number;
  y: number;
  z: number;
}
interface Piece {
  x: number;
  y: number;
  w: number;
  h: number;
  z: number;
  key: number;
  depth: number;
  frame: Frame | null;
}
export interface HullPort {
  /** Its lasting name: the sheet, the plot and the piece it is on. */
  id: string;
  /** The middle of its door, metres from the structure's middle; the way out; the way its long side runs. */
  at: V3;
  out: V3;
  along: V3;
  /** The door's sides, metres. */
  wide_m: number;
  high_m: number;
}
/** Two cuts' worth of a plot, worked out once. */
interface Chunk {
  middle: V3;
  reach: number;
  blocks: Float64Array;
  count: number;
  kids: { piece: Piece; at: V3; reach: number; chunk: Chunk | null }[];
  ports: HullPort[];
}

const at = (plot: Plot, q: Piece, x: number, y: number): { p: V3; t: V3; b: V3; n: V3 } => {
  const f = q.frame;
  if (!f) return onPlot(plot, x, y);
  return { p: plus(plus(plus(f.p, f.t, x - f.x), f.b, y - f.y), f.n, q.z - f.z), t: f.t, b: f.b, n: f.n };
};

function grow(hull: Hull, plot: Plot, rule: District, from: Piece): Chunk {
  const o = NUM_H;
  const rows: number[] = [];
  const kids: Chunk["kids"] = [];
  const ports: HullPort[] = [];
  const s = plot.sheet;
  const split = (q: Piece, left: number) => {
    const c = cutOf(o, q.key, q.w, q.h);
    for (const right of c.byU ? [0, 1] : [0])
      for (const up of c.byV ? [0, 1] : [0]) {
        const p: Piece = { ...q, x: q.x + right * c.u, y: q.y + up * c.v, w: !c.byU ? q.w : right ? q.w - c.u : c.u, h: !c.byV ? q.h : up ? q.h - c.v : c.v, key: o.child(q.key, right, up), depth: q.depth + 1 };
        const f = fateOf(o, p.key, p.w, p.h, rule);
        const [mx, my] = [p.x + p.w / 2, p.y + p.h / 2];
        if (f.port) {
          const m = at(plot, p, mx, my);
          const [kx, ky] = [Math.hypot(...m.t), Math.hypot(...m.b)];
          if (s.part >= 0 || !meets(hull.carved, m.p, Math.max(p.w, p.h) / 2)) {
            const wide = p.w >= p.h;
            const run = wide ? m.t : m.b;
            const k = 1 / Math.hypot(...run);
            ports.push({ id: `port:${s.id}:${plot.i}:${plot.j}:${p.key.toString(36)}`, at: m.p, out: m.n, along: [run[0] * k, run[1] * k, run[2] * k], wide_m: 0.84 * Math.max(p.w * kx, p.h * ky), high_m: 0.84 * Math.min(p.w * kx, p.h * ky) });
          }
          continue;
        }
        if (f.raised) {
          const first = !p.frame;
          [p.x, p.y, p.w, p.h] = [p.x + f.margin, p.y + f.margin, p.w - 2 * f.margin, p.h - 2 * f.margin];
          const m = at(plot, p, mx, my);
          p.z += f.tall;
          const reach = Math.hypot(p.w, p.h) / 2;
          // Nothing overhangs what is carved.
          if (s.part < 0 && meets(hull.carved, m.p, reach)) continue;
          if (first) p.frame = { p: m.p, t: m.t, b: m.b, n: m.n, x: mx, y: my, z: p.z - f.tall };
          const top = plus(m.p, m.n, f.tall);
          // A flat floor stands clear of a curved hull at its corners, so its walls go down to meet it.
          const foot = first && s.horizon_m > 0 ? (reach * reach) / (2 * s.horizon_m) : 0;
          rows.push(...top, ...m.t, ...m.b, p.w / 2, p.h / 2, mx, my, f.tall + foot + 0.3, p.z, (p.key >>> 16) / 65536);
        }
        if (f.plain || p.depth >= CUTS || Math.max(p.w, p.h) < LEAST_M) continue;
        if (left > 1) split(p, left - 1);
        else kids.push({ piece: p, at: at(plot, p, p.x + p.w / 2, p.y + p.h / 2).p, reach: Math.hypot(p.w, p.h) / 2 + rule.cap_m, chunk: null });
      }
  };
  split(from, 2);
  return { middle: at(plot, from, from.x + from.w / 2, from.y + from.h / 2).p, reach: Math.hypot(from.w, from.h) / 2 + rule.cap_m, blocks: Float64Array.from(rows), count: rows.length / ROW, kids, ports };
}
/** A block as it is kept. */
const ROW = 16;

function rootPiece(plot: Plot, rule: District): Piece {
  const [l, r, n, f] = plot.ranks.map((k) => wayWidth(NUM_H, rule, k)) as [number, number, number, number];
  const S = plot.sheet.plot_m;
  return { x: l, y: n, w: S - l - r, h: S - n - f, z: 0, key: plot.key, depth: 0, frame: null };
}

export class HullTiles {
  readonly hull: Hull;
  readonly districts: readonly District[];
  readonly #seed: number;
  readonly #plots = new KeptStore("hull plots", 3000);
  #tiles = new Float32Array(TILE_FLOATS * 256);
  #blocks = new Float32Array(BLOCK_FLOATS * 1024);
  /** How many times wider than asked a block is before it is a shape, for all in view to fit. */
  #coarser = 1;

  constructor(hull: Hull, seed: number, districts: readonly District[]) {
    this.hull = hull;
    this.districts = [...districts, ...Array.from({ length: MAX_DISTRICTS - districts.length }, () => SMOOTH), SMOOTH];
    this.#seed = seed;
  }

  rootKey(s: Sheet, i: number): number {
    return placeHash(this.#seed, s.id, i);
  }

  /** The plot at (i, j) of a sheet. */
  plot(s: Sheet, i: number, j: number): Plot {
    const many = 2 ** s.plot_level;
    const root = Math.floor(i / many);
    let key = this.rootKey(s, root);
    let [zone, tone] = [key, toneOf(NUM_H, key)];
    for (let l = 1; l <= s.plot_level; l++) {
      const by = 2 ** (s.plot_level - l);
      key = NUM_H.child(key, Math.floor((i % many) / by) % 2, Math.floor(j / by) % 2);
      tone += toneOf(NUM_H, key);
      if (l <= s.plot_level - 2) zone = key;
    }
    return { sheet: s, i, j, key, tone, district: s.smooth ? MAX_DISTRICTS : districtOf(NUM_H, key, zone, s.upTo), ranks: [rank(i % many, s.plot_level, 0), rank((i % many) + 1, s.plot_level, 0), rank(j, s.plot_level, 0), rank(j + 1, s.plot_level, 0)] };
  }

  /** Every port of a plot. */
  ports(plot: Plot): HullPort[] {
    const rule = this.districts[plot.district]!;
    const out: HullPort[] = [];
    const walk = (c: Chunk) => {
      out.push(...c.ports);
      for (const k of c.kids) if (Math.max(k.piece.w, k.piece.h) > PORT_M[0]) walk(grow(this.hull, plot, rule, k.piece));
    };
    walk(grow(this.hull, plot, rule, rootPiece(plot, rule)));
    return out;
  }

  /**
   * What to draw from `eye`. `now` tells the time, for the budget. Where more blocks are in view than there is room for, the
   * smallest everywhere are left to the paint, and not whichever would have come last; they come back once there is room.
   */
  draw(eye: HullEye, lim: HullLimits, now: () => number = () => performance.now()): Drawn {
    const until = now() + lim.budget_ms;
    for (;;) {
      const d = this.#walk(eye, { ...lim, block_px: lim.block_px * this.#coarser }, until, now);
      if (d.block_count >= lim.blocks && this.#coarser < 100) this.#coarser *= 1.2;
      else {
        // Well under, for the step back not to fill it again: a fifth finer is about half as many more.
        if (this.#coarser > 1 && !d.short && d.block_count < lim.blocks * 0.5) (this.#coarser = Math.max(1, this.#coarser / 1.2)), (d.short = true);
        return d;
      }
    }
  }

  #walk(eye: HullEye, lim: HullLimits, until: number, now: () => number): Drawn {
    let [tiles, blocks, short] = [0, 0, false];
    let looked = 0;
    const [ex, ey, ez] = eye.at;
    // What is carved shows once it is wider than a pixel; till then the hull runs on over it.
    const cut = this.hull.carved.map((h) => (2 * h.half * eye.px_per_rad) / Math.max(1, Math.hypot(h.c[0] + h.mid[0] * h.lip - ex, h.c[1] + h.mid[1] * h.lip - ey, h.c[2] + h.mid[2] * h.lip - ez) - (h.cos <= -1 ? h.lip : h.kind === "slot" ? h.lip * Math.acos(h.cos) : 0)) > 1.5);
    /** How far off a ball is and whether any of it is in the picture. */
    const seen = (p: Readonly<V3>, reach: number): number => {
      const [x, y, z] = [p[0] - ex, p[1] - ey, p[2] - ez];
      const d = Math.sqrt(x * x + y * y + z * z);
      if (d <= reach) return Math.max(d - reach, 0.05);
      const c = (x * eye.forward[0] + y * eye.forward[1] + z * eye.forward[2]) / d;
      return Math.acos(Math.max(-1, Math.min(1, c))) > eye.half + Math.asin(reach / d) ? -1 : Math.max(d - reach, 0.05);
    };
    const putTile = (s: Sheet, i: number, j: number, level: number, wide: number, steps: number, key: number, zone: number, tone: number, plot: { i: number; j: number } | null) => {
      if ((tiles + 1) * TILE_FLOATS > this.#tiles.length) this.#tiles = grown(this.#tiles);
      const f = this.#tiles;
      let n = tiles++ * TILE_FLOATS;
      const many = 2 ** level;
      const [du, dv] = [wide / (s.round * many), 1 / many];
      const m = standAt(s, (i + wide / 2) / (s.round * many), (j + 0.5) * dv);
      const p = s.profile;
      const side = s.root_m / many;
      const phi = p.arc ? p.f0 + (p.f1 - p.f0) * (j + 0.5) * dv : 0;
      const put = (...v: number[]) => v.forEach((x) => (f[n++] = x));
      put(m.p[0] - ex, m.p[1] - ey, m.p[2] - ez, (s.to - s.from) * du);
      put(...m.rhat, m.r);
      put(...s.z, p.arc ? (p.f1 - p.f0) * dv : side);
      put(...(p.arc ? [p.a, Math.cos(phi), Math.sin(phi)] : [0, (p.r1 - p.r0) / s.root_m, (p.z1 - p.z0) / s.root_m]), s.side);
      put(key >>> 16, key & 0xffff, zone >>> 16, zone & 0xffff);
      const per = 2 ** (level - s.plot_level);
      const below = s.plot_level - level;
      put(...(plot ? [i / per - plot.i, j / per - plot.j, 1 / per] : [0, 0, 1]), steps, side, plot ? s.plot_m : side / 2 ** Math.max(0, steps), tone, s.horizon_m);
      if (plot) put(...this.#edges(s, plot.i, plot.j, s.plot_level, 0));
      else put(...this.#edges(s, i, j, level, below));
      put(...s.upTo.slice(0, 6), s.smooth ? 1 : 0, s.part);
    };
    const eachBlock = (plot: Plot, c: Chunk) => {
      const d = seen(c.middle, c.reach);
      if (d < 0) return;
      const r = c.blocks;
      const least = (lim.block_px * d) / eye.px_per_rad;
      for (let i = 0; i < c.count; i++) {
        const k = i * ROW;
        if (2 * Math.max(r[k + 9]!, r[k + 10]!) < least) continue;
        if (blocks >= lim.blocks) return;
        if ((blocks + 1) * BLOCK_FLOATS > this.#blocks.length) this.#blocks = grown(this.#blocks);
        const f = this.#blocks;
        let n = blocks++ * BLOCK_FLOATS;
        f[n++] = r[k]! - ex;
        f[n++] = r[k + 1]! - ey;
        f[n++] = r[k + 2]! - ez;
        f[n++] = plot.sheet.plot_m;
        for (let a = 3; a < 6; a++) f[n++] = r[k + a]!;
        f[n++] = r[k + 9]!;
        for (let a = 6; a < 9; a++) f[n++] = r[k + a]!;
        f[n++] = r[k + 10]!;
        for (let a = 11; a < 15; a++) f[n++] = r[k + a]!;
        f[n++] = plot.key >>> 16;
        f[n++] = plot.key & 0xffff;
        f[n++] = plot.district;
        f[n++] = plot.tone;
        for (const v of plot.ranks) f[n++] = v;
        f[n++] = r[k + 15]!;
        f[n++] = plot.sheet.horizon_m;
        f[n++] = plot.sheet.part;
        f[n++] = plot.sheet.side;
      }
      for (const kid of c.kids) {
        if (blocks >= lim.blocks) return;
        const away = seen(kid.at, kid.reach);
        if (away < 0 || (Math.max(kid.piece.w, kid.piece.h) * eye.px_per_rad) / away < lim.block_px) continue;
        if (!kid.chunk) {
          if (looked++ % 16 === 15 && now() > until) (short = true), (looked = 15);
          if (short && now() > until) continue;
          kid.chunk = grow(this.hull, plot, this.districts[plot.district]!, kid.piece);
        }
        eachBlock(plot, kid.chunk);
      }
    };
    const visit = (s: Sheet, i: number, j: number, level: number, key: number, zone: number, tone: number, drawn: boolean, plot: Plot | null) => {
      const many = 2 ** level;
      const m = standAt(s, (i + 0.5) / (s.round * many), (j + 0.5) / many);
      const side = s.root_m / many;
      const wide = Math.hypot(...m.t) / (s.round * many);
      const reach = Math.hypot(side, wide) / 2 + (level <= s.plot_level ? 500 : 0);
      const d = seen(m.p, reach);
      if (d < 0) return;
      // Its back, allowing for how it bends and for what stands on it.
      const away = Math.hypot(m.p[0] - ex, m.p[1] - ey, m.p[2] - ez);
      const bend = (s.to - s.from) / (s.round * many) / 2 + (s.profile.arc ? Math.abs(s.profile.f1 - s.profile.f0) / many / 2 : 0);
      const lean = bend + reach / away + (s.horizon_m > 0 ? Math.sqrt(900 / s.horizon_m) : 0);
      if (away > reach && lean < 1.5 && -(m.n[0] * (m.p[0] - ex) + m.n[1] * (m.p[1] - ey) + m.n[2] * (m.p[2] - ez)) / away < -Math.sin(lean)) return;
      if (s.part < 0 && this.#gone(cut, m.p, Math.hypot(side, wide) / 2)) return;
      const px = (Math.max(side, wide) * eye.px_per_rad) / d;
      if (level === s.plot_level) {
        plot = this.plot(s, i, j);
        if (!s.smooth && px > 3 * lim.block_px) {
          const rule = this.districts[plot.district]!;
          const name = `${s.id}|${i}|${j}`;
          const kept = this.#plots.get<Chunk>(name, "") ?? (now() > until ? ((short = true), null) : this.#plots.put(name, "", grow(this.hull, plot, rule, rootPiece(plot, rule)), 4000));
          if (kept) eachBlock(plot, kept);
        }
      }
      // A tile bends no further than its grid can follow.
      const more = (px > lim.tile_px || bend > 0.45) && side > 6;
      if (!drawn && !more) {
        drawn = true;
        putTile(s, i, j, level, 1, plot ? 0 : Math.min(STEPS, s.plot_level - level), plot ? plot.key : key, zone, tone, plot);
      }
      if (drawn && (plot || s.smooth || (s.plot_m * eye.px_per_rad) / d < 3 * lim.block_px)) return;
      for (let q = 0; q < 4; q++) {
        const [r, u] = [q & 1, q >> 1];
        const k = NUM_H.child(key, r, u);
        visit(s, 2 * i + r, 2 * j + u, level + 1, k, level + 1 <= s.plot_level - 2 ? k : zone, level + 1 <= s.plot_level ? tone + toneOf(NUM_H, k) : tone, drawn, plot);
      }
    };
    /** `many` squares round a sheet from the `i`th: a ring a thousand times as long as it is wide is not gone through one by one. */
    const run = (s: Sheet, i: number, many: number) => {
      if (many === 1) {
        const key = this.rootKey(s, i);
        return visit(s, i, 0, 0, key, key, toneOf(NUM_H, key), false, null);
      }
      const m = standAt(s, (i + many / 2) / s.round, 0.5);
      const wide = (Math.hypot(...m.t) * many) / s.round;
      const bend = ((s.to - s.from) * many) / s.round;
      const d = seen(m.p, bend > 3 ? 2.1 * this.hull.radius_m : Math.hypot(wide, s.root_m) / 2 + 500);
      if (d < 0) return;
      if ((s.root_m * eye.px_per_rad) / d < 2 && bend < 1.1) return void putTile(s, i, 0, 0, many, -1, 0, 0, 0, null);
      const half = Math.floor(many / 2);
      run(s, i, half);
      run(s, i + half, many - half);
    };
    for (const s of this.hull.sheets) if (s.part < 0 || cut[s.part]) run(s, 0, s.round);
    return { cut, tiles: this.#tiles, tile_count: tiles, blocks: this.#blocks, block_count: blocks, short };
  }

  #edges(s: Sheet, i: number, j: number, level: number, below: number): [number, number, number, number] {
    const many = 2 ** level;
    return [rank(i % many, level, below), rank((i % many) + 1, level, below), rank(j, level, below), rank(j + 1, level, below)];
  }
  /** Whether a tile is all cut away. */
  #gone(cut: readonly boolean[], p: V3, reach: number): boolean {
    return this.hull.carved.some((h, i) => {
      if (!cut[i]) return false;
      const d = plus(p, h.c, -1);
      if (h.kind === "round") return Math.hypot(...d) + reach < h.half;
      const off = dot(d, h.n);
      if (Math.abs(off) + reach > h.half) return false;
      const flat = plus(d, h.n, -off);
      const r = Math.hypot(...flat);
      return h.cos <= -1 || Math.acos(Math.max(-1, Math.min(1, dot(flat, h.mid) / r))) + reach / r < Math.acos(h.cos);
    });
  }
}
function grown(a: Float32Array): Float32Array<ArrayBuffer> {
  const b = new Float32Array(a.length * 2);
  b.set(a);
  return b;
}
