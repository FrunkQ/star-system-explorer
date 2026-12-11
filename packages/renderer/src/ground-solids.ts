// True 3D pieces joined to the drawn ground (GU10, ground design 4.1 and the "openings and passages" rule).
//
// The drawn ground is a height map (GU2's clipmap): one height per place, so it cannot hold a hole, an overhang or
// a passage under it. This is the one general slot where it hands over to real 3D: a solid says
//   - where the height-map ground is removed (`holes`: strips along a line, or discs), cut exactly in the ground's
//     fragment stage (gpu-ground.ts), never by bending the heights;
//   - its own surfaces, a mesh in the site's frame that meets the ground at the edge of its holes;
//   - where one can stand inside it (`pieces`, read by `standAt`), so walking in is the same walk as on the ground.
// Caves are the first kind (`caveSolids`, from the kernel's cave survey, sse-surface caves.rs). Anything else that
// needs real 3D at the ground (an arch, a sea stack's undercut, ground inside a megastructure) is another producer
// of the same record, not a new path through the ground or the renderer.
//
// Interiors are plain on purpose (Alex, 6 Dec: "topology NOW features Later"): rock coloured as the ground over it.
// The sun reaches no roofed rock; in an open cut it reaches what its ray can see through the opening (the shader
// works that out from each vertex's place in the cut's cross-section); the rest is light scattered in, at a share of
// daylight that falls off with distance from the nearest opening (fudge register, GU10-cave-daylight). So a mouth
// reads dark against the sunlit ground. Formations, wet rock, lamps and things to find come later.

import { curveDrop } from "./surface-patch.ts";

/** Where the height-map ground is removed: a strip of half-width `half` along a→b, or a disc where a = b. */
export interface Hole {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  half: number;
}

/** One straight stretch of a solid's walkable inside: floor heights at each end, its height, whether open to the sky. */
export interface Piece {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  half: number;
  fa: number;
  fb: number;
  h: number;
  open: boolean;
}

/**
 * Rock standing out of the ground (ground-standing.ts): an upright prism between `z0` and `z1`, its footprint an
 * ellipse (`round`) or a rectangle of half-sizes `hx` along `(cos, sin)` and `hy` across it, centred at (cx, cy). Feet
 * cannot pass into it below its top less a step; feet at its top stand on it.
 */
export interface Block {
  /** The kernel's id of the feature it belongs to. */
  id: string;
  cx: number;
  cy: number;
  cos: number;
  sin: number;
  hx: number;
  hy: number;
  round: boolean;
  z0: number;
  z1: number;
}

export interface GroundSolid {
  /** The kernel's stable id (the same for everyone; names and finds key on it). */
  id: string;
  kind: string;
  holes: Hole[];
  pieces: Piece[];
  /** Rock standing out of the ground, which the walk goes round or stands on (outward solids). */
  blocks?: Block[];
  /** `cave` and `caveSide` as gpu-surface.ts reads them: where the sun reaches inside, and the scattered share. */
  mesh: { key: string; positions: Float32Array; albedo: Float32Array; chart: Float32Array; kernel_z: Float32Array; cave: Float32Array; caveSide: Float32Array; indices: Uint32Array; layer: number };
}

type Node = { x_m?: number; y_m?: number; ground_m?: number; floor_m?: number };
type Segment = { from?: number; to?: number; width_m?: number; height_m?: number; roofed?: boolean };
type OpeningRec = { form?: string; node?: number; to_node?: number; width_m?: number; kind?: string };
type PassageRec = { id?: string; kind?: string; nodes?: Node[]; segments?: Segment[]; openings?: OpeningRec[] };

/** The cross-section of a roofed passage, inward: (across, up) as shares of the half-width and the height. */
const ARCH: readonly (readonly [number, number])[] = [
  [-1, 0],
  [1, 0],
  [1, 0.6],
  [0.7, 0.92],
  [0, 1],
  [-0.7, 0.92],
  [-1, 0.6],
];
/** Rock thinner than this share of the height (and under 0.3 m) over a roof is no roof: the passage is open there. */
const THIN_ROOF = 0.1;
/**
 * Walls of an opening reach this far above the ground they meet (m), so the drawn ground's finer detail never leaves
 * a gap at the rim. They face inward, so from outside the hole the part above the ground is never drawn.
 */
const WALL_ABOVE = 0.5;
/** Darkest share of daylight drawn deep inside (fudge register, "ground-solids.ts daylight share"). */
const DARKEST = 0.02;

/** Distance from (x, y) off the line a→b and how far along it, 0..1 (unclamped `t`). */
function along(ax: number, ay: number, bx: number, by: number, x: number, y: number): { off: number; t: number } {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? ((x - ax) * dx + (y - ay) * dy) / l2 : 0;
  return { off: Math.abs((x - ax) * dy - (y - ay) * dx) / Math.sqrt(Math.max(l2, 1e-12)), t };
}

/** Whether a hole removes the ground at (x, y). */
export function inHole(h: Hole, x: number, y: number): boolean {
  if (h.ax === h.bx && h.ay === h.by) return Math.hypot(x - h.ax, y - h.ay) < h.half;
  const { off, t } = along(h.ax, h.ay, h.bx, h.by, x, y);
  return t >= 0 && t <= 1 && off < h.half;
}

/** Whether a block's footprint holds (x, y). */
export function inBlock(b: Block, x: number, y: number, pad = 0): boolean {
  const dx = x - b.cx;
  const dy = y - b.cy;
  const u = (dx * b.cos + dy * b.sin) / (b.hx + pad);
  const v = (-dx * b.sin + dy * b.cos) / (b.hy + pad);
  return b.round ? u * u + v * v < 1 : Math.abs(u) < 1 && Math.abs(v) < 1;
}

/**
 * Whether rock stands in the way of feet at `feet` stepping to (x, y): a block whose footprint holds the point, whose
 * top is more than a step above the feet, and whose bottom is below the top of a body `body` tall (so one walks under
 * an overhang or an arch that clears one's head, never into the rock). The body is `reach` wide each side, so the
 * eye never comes nearer the rock than the camera's near plane and sees through it (seen on the RTX 4070, 11 Dec).
 */
export function blockedAt(solids: readonly GroundSolid[], x: number, y: number, feet: number, step = 0.6, body = 1.8, reach = 0.4): boolean {
  for (const s of solids)
    for (const b of s.blocks ?? []) if (feet < b.z1 - step && feet + body > b.z0 && inBlock(b, x, y, reach)) return true;
  return false;
}

/**
 * Where feet at height `feet` come to stand at (x, y): the floor of a solid's open piece there (the ground is gone,
 * so one drops in), the floor of a roofed piece when already inside it (feet below its ceiling), the top of standing
 * rock when already up on it, else `surface`. Of several, the highest floor not above the feet by more than a step.
 */
export function standAt(solids: readonly GroundSolid[], x: number, y: number, feet: number, surface: number, step = 0.6): number {
  let best: number | null = null;
  let top: number | null = null;
  for (const s of solids)
    for (const b of s.blocks ?? []) if (b.z1 > surface && feet >= b.z0 && feet >= b.z1 - step && (top === null || b.z1 > top) && inBlock(b, x, y)) top = b.z1;
  for (const s of solids)
    for (const p of s.pieces) {
      if (x < Math.min(p.ax, p.bx) - p.half || x > Math.max(p.ax, p.bx) + p.half || y < Math.min(p.ay, p.by) - p.half || y > Math.max(p.ay, p.by) + p.half) continue;
      const { off, t } = along(p.ax, p.ay, p.bx, p.by, x, y);
      if (t < 0 || t > 1 || off >= p.half) continue;
      const f = p.fa + t * (p.fb - p.fa);
      if (!p.open && feet >= f + p.h - 0.3) continue;
      if (f > feet + step && best !== null) continue;
      if (best === null || (f <= feet + step && (best > feet + step || f > best))) best = f;
    }
  // Out of the passage onto the ground only where the ground is within a step (a mouth, a ramp); else stay inside.
  if (best === null) return top ?? surface;
  return top !== null && top > best ? top : best;
}

/** Whether (x, y) with feet at `feet` is inside a solid (under its roof or down in its opening). */
export function insideSolid(solids: readonly GroundSolid[], x: number, y: number, feet: number, surface: number): boolean {
  return standAt(solids, x, y, feet, surface) < surface - 0.3;
}

/**
 * The kernel's cave survey (`survey_caves`'s `caves`) as solids: every passage cut into short straight pieces, each
 * roofed or open (a fallen roof, a shaft, or where the passage rises out of the ground at a mouth), its holes and its
 * surfaces. `groundZ` is the drawn ground's height at a point (the walls meet it), `rockAt` the rock's reflectance
 * at a point (the ground's own, over the passage), `radius_m` the world's (the mesh follows its curve).
 */
export function caveSolids(survey: unknown, groundZ: (x: number, y: number) => number, rockAt: (x: number, y: number) => [number, number, number], radius_m: number): GroundSolid[] {
  const ps = (survey as { passages?: PassageRec[] } | null)?.passages;
  if (!Array.isArray(ps)) return [];
  const out: GroundSolid[] = [];
  for (const p of ps) {
    const s = passageSolid(p, groundZ, rockAt, radius_m);
    if (s) out.push(s);
  }
  return out;
}

function passageSolid(p: PassageRec, groundZ: (x: number, y: number) => number, rockAt: (x: number, y: number) => [number, number, number], radius_m: number): GroundSolid | null {
  const nodes = p.nodes ?? [];
  const segs = p.segments ?? [];
  if (nodes.length < 2 || !segs.length) return null;
  const nx = (i: number) => Number(nodes[i]?.x_m ?? 0);
  const ny = (i: number) => Number(nodes[i]?.y_m ?? 0);
  // The kernel's heights are against its own datum and the drawn frame's against the site's: hang the passage from
  // the drawn ground by its nodes' mean offset, so the floor keeps the kernel's grade and depth below the ground.
  let lift = 0;
  let lifted = 0;
  for (let i = 0; i < nodes.length; i++) {
    const g = Number(nodes[i]?.ground_m);
    const d = groundZ(nx(i), ny(i));
    if (Number.isFinite(g) && Number.isFinite(d)) ((lift += d - g), lifted++);
  }
  lift = lifted ? lift / lifted : 0;
  const shafts = (p.openings ?? []).filter((o) => o.form === "shaft").map((o) => ({ x: nx(o.node ?? 0), y: ny(o.node ?? 0), r: Number(o.width_m ?? 0) / 2 }));
  // The side (left) unit vector of each segment, and each node's mitred side (constant width round a bend).
  const segSide = segs.map((s) => {
    const dx = nx(s.to ?? 0) - nx(s.from ?? 0);
    const dy = ny(s.to ?? 0) - ny(s.from ?? 0);
    const l = Math.hypot(dx, dy) || 1;
    return [-dy / l, dx / l] as const;
  });
  const nodeSide = nodes.map((_, i) => {
    const a = segSide[i - 1];
    const b = segSide[i];
    if (!a || !b) return (a ?? b)!;
    const mx = a[0] + b[0];
    const my = a[1] + b[1];
    const ml = Math.hypot(mx, my);
    if (ml < 1e-6) return b;
    const scale = Math.min(2, 2 / ml);
    return [(mx / ml) * scale, (my / ml) * scale] as const;
  });
  // Pieces: each segment cut into lengths of about its width (at least 2 m).
  type P = Piece & { sa: readonly [number, number]; sb: readonly [number, number]; s0: number; s1: number };
  const pieces: P[] = [];
  let run = 0;
  for (let si = 0; si < segs.length; si++) {
    const sg = segs[si]!;
    const i = sg.from ?? si;
    const j = sg.to ?? si + 1;
    const w = Math.max(0.5, Number(sg.width_m ?? 1));
    const h = Math.max(0.5, Number(sg.height_m ?? w * 0.6));
    const len = Math.hypot(nx(j) - nx(i), ny(j) - ny(i));
    const n = Math.max(1, Math.min(200, Math.ceil(len / Math.max(2, w))));
    const fi = Number(nodes[i]?.floor_m ?? 0) + lift;
    const fj = Number(nodes[j]?.floor_m ?? 0) + lift;
    for (let k = 0; k < n; k++) {
      const u0 = k / n;
      const u1 = (k + 1) / n;
      const ax = nx(i) + u0 * (nx(j) - nx(i));
      const ay = ny(i) + u0 * (ny(j) - ny(i));
      const bx = nx(i) + u1 * (nx(j) - nx(i));
      const by = ny(i) + u1 * (ny(j) - ny(i));
      const fa = fi + u0 * (fj - fi);
      const fb = fi + u1 * (fj - fi);
      const mx = (ax + bx) / 2;
      const my = (ay + by) / 2;
      const roofTop = (fa + fb) / 2 + h;
      const thin = Math.max(0.3, THIN_ROOF * h);
      const shaft = shafts.some((q) => Math.hypot(mx - q.x, my - q.y) < q.r + len / n / 2);
      const open = sg.roofed === false || shaft || groundZ(mx, my) - roofTop < thin;
      pieces.push({ ax, ay, bx, by, half: w / 2, fa, fb, h, open, sa: k === 0 ? nodeSide[i]! : segSide[si]!, sb: k === n - 1 ? nodeSide[j]! : segSide[si]!, s0: run + u0 * len, s1: run + u1 * len });
    }
    run += len;
  }
  // Daylight share at a point `s` metres along: falls off over one width from the nearest open piece.
  const opens = pieces.filter((q) => q.open).map((q) => [q.s0, q.s1, q.half * 2] as const);
  const light = (s: number) => {
    let d = Infinity;
    let w = 1;
    for (const [a, b, ww] of opens) {
      const dd = s < a ? a - s : s > b ? s - b : 0;
      if (dd < d) ((d = dd), (w = ww));
    }
    return d === Infinity ? DARKEST : Math.max(DARKEST, Math.exp(-d / w));
  };
  const pos: number[] = [];
  const alb: number[] = [];
  const cav: number[] = [];
  const cside: number[] = [];
  const idx: number[] = [];
  const rock = rockAt(nx(0), ny(0));
  /** A vertex `off` metres across a piece of half-width `half` and side `sd`, `depth` below the rim; open or roofed. */
  const vert = (x: number, y: number, z: number, share: number, off: number, half: number, depth: number, sd: readonly [number, number], open: boolean) => {
    pos.push(x, y, z - curveDrop(Math.hypot(x, y), radius_m));
    alb.push(rock[0], rock[1], rock[2]);
    cav.push(off, half, depth, share);
    const l = Math.hypot(sd[0], sd[1]) || 1;
    cside.push(sd[0] / l, sd[1] / l, open ? 1 : 2);
    return pos.length / 3 - 1;
  };
  /** A quad a, b, c, d (in order round it), wound so its face points along `want`. */
  const quad = (a: number, b: number, c: number, d: number, want: readonly [number, number, number]) => {
    const P = (k: number) => [pos[k * 3]!, pos[k * 3 + 1]!, pos[k * 3 + 2]!] as const;
    const [A, B, C] = [P(a), P(b), P(c)];
    const e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
    const e2 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    const n = [e1[1]! * e2[2]! - e1[2]! * e2[1]!, e1[2]! * e2[0]! - e1[0]! * e2[2]!, e1[0]! * e2[1]! - e1[1]! * e2[0]!];
    if (n[0]! * want[0] + n[1]! * want[1] + n[2]! * want[2] >= 0) idx.push(a, b, c, a, c, d);
    else idx.push(a, c, b, a, d, c);
  };
  /** A point of a piece's end cross-section: `c` across (−1 right … 1 left), `z` absolute height. */
  const at = (q: P, end: 0 | 1, c: number, z: number, share: number) => {
    const [x, y] = end ? [q.bx, q.by] : [q.ax, q.ay];
    const sd = end ? q.sb : q.sa;
    const px = x + sd[0] * q.half * c;
    const py = y + sd[1] * q.half * c;
    return vert(px, py, z, share, q.half * c, q.half, q.open ? groundZ(px, py) - z : 0, sd, q.open);
  };
  const top = (q: P, end: 0 | 1, c: number) => {
    const [x, y] = end ? [q.bx, q.by] : [q.ax, q.ay];
    const sd = end ? q.sb : q.sa;
    return groundZ(x + sd[0] * q.half * c, y + sd[1] * q.half * c) + WALL_ABOVE;
  };
  const holes: Hole[] = [];
  for (let k = 0; k < pieces.length; k++) {
    const q = pieces[k]!;
    const la = light(q.s0);
    const lb = light(q.s1);
    const fz = [q.fa, q.fb] as const;
    const mid: [number, number, number] = [0, 0, 0];
    const dirx = q.bx - q.ax;
    const diry = q.by - q.ay;
    const dl = Math.hypot(dirx, diry) || 1;
    const t = [dirx / dl, diry / dl] as const;
    const side = [-t[1], t[0]] as const;
    if (!q.open) {
      // Roofed: the arch swept from end to end, faces inward.
      for (let e = 0; e < ARCH.length; e++) {
        const [c0, u0] = ARCH[e]!;
        const [c1, u1] = ARCH[(e + 1) % ARCH.length]!;
        const a0 = at(q, 0, c0, fz[0] + u0 * q.h, la);
        const a1 = at(q, 0, c1, fz[0] + u1 * q.h, la);
        const b1 = at(q, 1, c1, fz[1] + u1 * q.h, lb);
        const b0 = at(q, 1, c0, fz[1] + u0 * q.h, lb);
        // Inward: toward the middle of the cross-section from this edge.
        const cm = (c0 + c1) / 2;
        const um = (u0 + u1) / 2;
        mid[0] = -side[0] * cm;
        mid[1] = -side[1] * cm;
        mid[2] = 0.5 - um;
        quad(a0, a1, b1, b0, [mid[0], mid[1], mid[2]]);
      }
    } else {
      // Open: floor, and walls up to the ground; the ground is cut away above it.
      const f0 = at(q, 0, -1, fz[0], la);
      const f1 = at(q, 0, 1, fz[0], la);
      const g1 = at(q, 1, 1, fz[1], lb);
      const g0 = at(q, 1, -1, fz[1], lb);
      quad(f0, f1, g1, g0, [0, 0, 1]);
      for (const c of [-1, 1]) {
        const lo0 = at(q, 0, c, fz[0], la);
        const lo1 = at(q, 1, c, fz[1], lb);
        const hi1 = at(q, 1, c, Math.max(fz[1] + q.h, top(q, 1, c)), 1);
        const hi0 = at(q, 0, c, Math.max(fz[0] + q.h, top(q, 0, c)), 1);
        quad(lo0, lo1, hi1, hi0, [-side[0] * c, -side[1] * c, 0]);
      }
      holes.push({ ax: q.ax - t[0] * 0.01, ay: q.ay - t[1] * 0.01, bx: q.bx + t[0] * 0.01, by: q.by + t[1] * 0.01, half: q.half });
      // Round a bend in an open stretch, a disc fills the gap between two strips.
      if (k > 0 && pieces[k - 1]!.open && q.sa !== pieces[k - 1]!.sb) holes.push({ ax: q.ax, ay: q.ay, bx: q.ax, by: q.ay, half: q.half });
    }
    // Where open meets roofed (or a passage ends), a wall closes the cross-section: above the arch up to the ground
    // into an opening (the lintel of a mouth), or the whole arch at a blind end.
    for (const end of [0, 1] as const) {
      const nb = pieces[k + (end ? 1 : -1)];
      const face: [number, number, number] = end ? [-t[0], -t[1], 0] : [t[0], t[1], 0];
      const sh = end ? lb : la;
      const z0 = fz[end];
      if (!nb) {
        if (!q.open) {
          // A blind end: the arch closed, as a fan from its middle.
          const c = at(q, end, 0, z0 + q.h * 0.5, sh);
          for (let e = 0; e < ARCH.length; e++) {
            const [c0, u0] = ARCH[e]!;
            const [c1, u1] = ARCH[(e + 1) % ARCH.length]!;
            const a = at(q, end, c0, z0 + u0 * q.h, sh);
            const b = at(q, end, c1, z0 + u1 * q.h, sh);
            quad(c, a, b, b, face);
          }
        } else {
          const a = at(q, end, -1, z0, sh);
          const b = at(q, end, 1, z0, sh);
          const tb = top(q, end, 1);
          const ta = top(q, end, -1);
          if (tb > z0 + 0.05 || ta > z0 + 0.05) quad(a, b, at(q, end, 1, Math.max(z0, tb), 1), at(q, end, -1, Math.max(z0, ta), 1), face);
        }
      } else if (q.open && !nb.open) {
        // The lintel over the roofed neighbour's mouth, seen from this open piece, cut to the neighbour's own arch.
        const r = nb.half / q.half;
        for (let e = 2; e < ARCH.length; e++) {
          const [c0, u0] = ARCH[e]!;
          const [c1, u1] = ARCH[(e + 1) % ARCH.length]!;
          const a = at(q, end, c0 * r, z0 + u0 * nb.h, sh);
          const b = at(q, end, c1 * r, z0 + u1 * nb.h, sh);
          const tb = at(q, end, c1 * r, Math.max(z0 + u1 * nb.h, top(q, end, c1 * r)), 1);
          const ta = at(q, end, c0 * r, Math.max(z0 + u0 * nb.h, top(q, end, c0 * r)), 1);
          quad(a, b, tb, ta, face);
        }
      }
      // Where the passage changes width at a joint, the rock between the two cross-sections, seen from the wider
      // piece (else a slit in the walls that shows the ground beyond). Up to the ground beside an open piece, up the
      // arch's upright sides beside a roofed one.
      if (end === 1 && nb && Math.abs(nb.half - q.half) > 0.01 * q.half && Math.hypot(nb.ax - q.bx, nb.ay - q.by) < 0.5) {
        const W = nb.half > q.half ? nb : q;
        const we = W === nb ? 0 : 1;
        const lo = Math.min(nb.half, q.half) / W.half;
        const wf: [number, number, number] = W === nb ? [t[0], t[1], 0] : [-t[0], -t[1], 0];
        for (const c of [-1, 1]) {
          const zt = (cc: number) => (W.open ? Math.max(z0, top(W, we, cc)) : z0 + ARCH[2]![1] * W.h);
          quad(at(W, we, c * lo, z0, sh), at(W, we, c, z0, sh), at(W, we, c, zt(c), W.open ? 1 : sh), at(W, we, c * lo, zt(c * lo), W.open ? 1 : sh), wf);
        }
      }
    }
  }
  const n = pos.length / 3;
  const positions = new Float32Array(pos);
  const kernel_z = new Float32Array(n);
  for (let i = 0; i < n; i++) kernel_z[i] = positions[i * 3 + 2]!;
  const albedo = new Float32Array(alb);
  return {
    id: String(p.id ?? ""),
    kind: String(p.kind ?? "cave"),
    holes,
    pieces: pieces.map(({ ax, ay, bx, by, half, fa, fb, h, open }) => ({ ax, ay, bx, by, half, fa, fb, h, open })),
    mesh: { key: `solid:${p.id ?? out_key++}`, positions, albedo, chart: new Float32Array(albedo.length).fill(0.35), kernel_z, cave: new Float32Array(cav), caveSide: new Float32Array(cside), indices: new Uint32Array(idx), layer: 0 },
  };
}
let out_key = 0;

/** Every solid's holes, nearest the eye first, at most `max`. */
export function holesNear(solids: readonly { holes: readonly Hole[] }[], x: number, y: number, max: number): Hole[] {
  const all = solids.flatMap((s) => s.holes);
  const d = (h: Hole) => {
    const { off, t } = along(h.ax, h.ay, h.bx, h.by, x, y);
    const tt = Math.max(0, Math.min(1, t));
    return tt === t ? off : Math.hypot(x - (h.ax + tt * (h.bx - h.ax)), y - (h.ay + tt * (h.by - h.ay)));
  };
  return all
    .map((h) => [d(h), h] as const)
    .sort((a, b) => a[0] - b[0])
    .slice(0, max)
    .map((e) => e[1]);
}
