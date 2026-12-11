// Standing rock and cliff faces as true 3D (thread "Build overhangs, arches and cliffs"): the second producer of the
// one solids slot (ground-solids.ts), after caves.
//
// The kernel says which landforms are rock with real faces (landforms.rs `Placed::solid`, sse-surface solids.rs): a
// feature whose sides are steeper than a height map draws well. It gives the numbers, never a picture: the footprint,
// the height, the hard bed capping it, the band of softer rock under that bed and how far that band has worn back
// (an overhang, never past what the cap holds up), and the span of an arch where a thin fin wore right through. This
// file only draws them and says where the walk may go:
//
//   - standing rock (towers, stacks, hoodoos, buttes, fins) is a mesh of rings round its footprint, drawn instead of
//     the feature's stamp in the height map (whose sides would stretch, and which cannot lean out over anything); the
//     ground goes on under any overhang, so nothing is cut from it;
//   - a cliff face (a step steeper than the cliff angle) keeps its stamp for the land above and below, takes the
//     steep band out of the drawn ground as a hole, and fills it with a true face, undercut at its soft band;
//   - every piece of rock is also a block (ground-solids.ts `Block`): the walk goes round it, under an overhang or an
//     arch that clears a body, and stands on its top once up there.
//
// The rock is coloured as the ground it stands in (its own reflectance per bed waits for rock layers as a fact).
import { curveDrop } from "./surface-patch.ts";
import type { Block, GroundSolid, Hole } from "./ground-solids.ts";
import { recipeOf } from "./ground-materials.ts";
import { SURFACE_MATERIALS } from "../../ui-contract/src/index.ts";

/**
 * The ground structure a rock shows before the kernel's recipe there is baked (ground-materials.ts recipeOf from its
 * material alone, old and bare); the drawn rock takes the baked recipe's once it is there (gpu-standing.ts refine).
 */
export function rockStructure(rock: string, air: boolean): number {
  const material = (SURFACE_MATERIALS as readonly string[]).indexOf(rock);
  return recipeOf({ material: material < 0 ? 1 : material, era: 12, snow: 0, dust: 0, air }).a;
}

/** A landform as rock with true faces, as the kernel sends it (solids.rs `Solid`). */
export interface LandformSolid {
  form: "standing" | "face";
  rock: string;
  /** Standing: footprint half-size along the facing and across it. Face: the steep band's half-width, the face's half-length. */
  along_m: number;
  across_m: number;
  height_m: number;
  cap_m: number;
  /** The band that wore back, m above the foot. */
  soft_m: [number, number];
  undercut_m: number;
  /** Every band that wore back, top down (the one above among them); absent where there is only that one. */
  bands?: { soft_m: [number, number]; undercut_m: number }[];
  holds_m: number;
  arch_m: number;
  spans_m: number;
  side_deg: number;
  why: string;
}

/** The fields of a placed landform this file reads (landforms.rs `Placed`). */
export interface SolidLandform {
  row: string;
  lat_deg: number;
  lon_deg: number;
  size_m: number;
  height_m: number;
  facing_rad: number;
  cell?: readonly number[];
  solid?: LandformSolid | null;
}

/** Whether a landform is drawn as standing rock (so its stamp is left out of the height map). */
export function standsAsRock(f: { solid?: LandformSolid | null }): boolean {
  return f.solid?.form === "standing";
}

/** The kernel's id of a placed landform (the one feature identity scheme: `<row>@face.level.i.j`). */
export function landformId(f: SolidLandform): string {
  return f.cell?.length ? `${f.row}@${f.cell.join(".")}` : `${f.row}@${Math.round(f.lat_deg * 1e6)},${Math.round(f.lon_deg * 1e6)}`;
}

/** Below the drawn ground the rock reaches this far (m), so a wall never shows a gap at its foot on a slope. */
const SINK = 0.5;
/** The face mesh reaches this far past the hole's edge (m), under the ground, so their seam never opens. */
const PAST_EDGE = 0.3;

interface Build {
  pos: number[];
  alb: number[];
  kind: number[];
  idx: number[];
  rock: [number, number, number];
  structure: number;
  radius_m: number;
}

function vert(b: Build, x: number, y: number, z: number): number {
  b.pos.push(x, y, z - curveDrop(Math.hypot(x, y), b.radius_m));
  b.alb.push(b.rock[0], b.rock[1], b.rock[2]);
  b.kind.push(b.structure);
  return b.pos.length / 3 - 1;
}

/** A triangle a, b, c wound so its face points along `want`. */
function tri(b: Build, a: number, c1: number, c2: number, want: readonly [number, number, number]): void {
  const P = (k: number) => [b.pos[k * 3]!, b.pos[k * 3 + 1]!, b.pos[k * 3 + 2]!] as const;
  const [A, B, C] = [P(a), P(c1), P(c2)];
  const e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
  const e2 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
  const n = [e1[1]! * e2[2]! - e1[2]! * e2[1]!, e1[2]! * e2[0]! - e1[0]! * e2[2]!, e1[0]! * e2[1]! - e1[1]! * e2[0]!];
  if (n[0]! * want[0] + n[1]! * want[1] + n[2]! * want[2] >= 0) b.idx.push(a, c1, c2);
  else b.idx.push(a, c2, c1);
}

function quad(b: Build, a: number, c1: number, c2: number, d: number, want: readonly [number, number, number]): void {
  tri(b, a, c1, c2, want);
  tri(b, a, c2, d, want);
}

/** One level of a standing solid: its height and how far its outline is set in from the footprint. */
type Level = { z: number; inset: number };

/**
 * A prism of rings round an ellipse (half-sizes `A` along `(c, s)` and `B` across) at (cx, cy), from level to level,
 * each ring set in by its level's inset; capped on top with a fan, and below with one where `closeBelow`.
 */
function rings(b: Build, cx: number, cy: number, c: number, s: number, A: number, B: number, levels: readonly Level[], closeBelow: boolean): void {
  const n = Math.max(12, Math.min(48, Math.ceil((2 * Math.PI * Math.max(A, B)) / 1.5)));
  const at = (k: number, lv: Level) => {
    const th = (2 * Math.PI * k) / n;
    const a = Math.max(0.05 * A, A - lv.inset);
    const bb = Math.max(0.05 * B, B - lv.inset);
    const u = a * Math.cos(th);
    const v = bb * Math.sin(th);
    return [cx + u * c - v * s, cy + u * s + v * c, Math.cos(th) * bb, Math.sin(th) * a] as const;
  };
  let prev: number[] = [];
  for (let li = 0; li < levels.length; li++) {
    const lv = levels[li]!;
    const ring: number[] = [];
    for (let k = 0; k < n; k++) {
      const [x, y] = at(k, lv);
      ring.push(vert(b, x, y, lv.z));
    }
    if (li > 0) {
      const lo = levels[li - 1]!;
      // Outward in the profile's plane: (Δz, −Δr) with r the outline's reach (r = R − inset).
      const dz = lv.z - lo.z;
      const dr = lo.inset - lv.inset;
      for (let k = 0; k < n; k++) {
        const k1 = (k + 1) % n;
        const [, , ox, oy] = at(k + 0.5, lv);
        const ol = Math.hypot(ox, oy) || 1;
        const rx = (ox * c - oy * s) / ol;
        const ry = (ox * s + oy * c) / ol;
        quad(b, prev[k]!, prev[k1]!, ring[k1]!, ring[k]!, [rx * dz, ry * dz, -dr]);
      }
    }
    prev = ring;
  }
  const fan = (ring: number[], z: number, up: 1 | -1) => {
    const m = vert(b, cx, cy, z);
    for (let k = 0; k < ring.length; k++) tri(b, m, ring[k]!, ring[(k + 1) % ring.length]!, [0, 0, up]);
  };
  fan(prev, levels[levels.length - 1]!.z, 1);
  if (closeBelow) {
    const first: number[] = [];
    for (let k = 0; k < n; k++) {
      const [x, y] = at(k, levels[0]!);
      first.push(vert(b, x, y, levels[0]!.z));
    }
    fan(first, levels[0]!.z, -1);
  }
}

/** The ground under an ellipse's outline: its mean and its lowest. */
function groundUnder(groundZ: (x: number, y: number) => number, cx: number, cy: number, c: number, s: number, A: number, B: number): { mean: number; low: number } {
  let sum = 0;
  let low = Infinity;
  let k = 0;
  for (const [u, v] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]] as const) {
    const z = groundZ(cx + u * A * c - v * B * s, cy + u * A * s + v * B * c);
    if (!Number.isFinite(z)) continue;
    sum += z;
    low = Math.min(low, z);
    k++;
  }
  return k ? { mean: sum / k, low } : { mean: 0, low: 0 };
}

function standing(b: Build, blocks: Block[], id: string, f: SolidLandform, sd: LandformSolid, cx: number, cy: number, groundZ: (x: number, y: number) => number): void {
  const c = Math.cos(f.facing_rad);
  const s = Math.sin(f.facing_rad);
  const A = Math.max(0.2, sd.along_m);
  const B = Math.max(0.2, sd.across_m);
  const g = groundUnder(groundZ, cx, cy, c, s, A, B);
  const base = g.mean;
  const foot = g.low - SINK;
  const H = Math.max(0.5, sd.height_m);
  const top = base + H;
  const s0 = base + Math.max(0, Math.min(sd.soft_m[0], H));
  const s1 = base + Math.max(0, Math.min(sd.soft_m[1], H - Math.min(sd.cap_m, H)));
  const rim = Math.min(0.03 * H, 0.3, 0.3 * Math.min(A, B));
  const block = (hx: number, hy: number, z0: number, z1: number, ox = 0, oy = 0) => {
    if (z1 - z0 > 0.01) blocks.push({ id, cx: cx + ox * c - oy * s, cy: cy + ox * s + oy * c, cos: c, sin: s, hx, hy, round: true, z0, z1 });
  };
  const capLevels: Level[] = [
    { z: Math.min(top - rim, Math.max(s1, top - rim)), inset: 0 },
    { z: top, inset: rim },
  ];
  if (sd.arch_m > 0 && s1 > s0 + 0.2) {
    // Worn through: the lower rock, two legs at the fin's ends, and the cap spanning the gap between them.
    rings(b, cx, cy, c, s, A, B, [{ z: foot, inset: 0 }, { z: s0, inset: 0 }], false);
    block(A, B, foot, s0);
    const half = Math.min(0.8 * B, sd.arch_m / 2);
    const legHalf = (B - half) / 2;
    for (const side of [-1, 1]) {
      const yc = side * (half + legHalf);
      const legA = A * Math.sqrt(Math.max(0.15, 1 - (yc / B) ** 2));
      const lx = cx - yc * s;
      const ly = cy + yc * c;
      rings(b, lx, ly, c, s, legA, legHalf, [{ z: s0 - 0.1, inset: 0 }, { z: s1 + 0.1, inset: 0 }], false);
      block(legA, legHalf, s0, s1, 0, yc);
    }
    rings(b, cx, cy, c, s, A, B, [{ z: s1, inset: 0 }, ...capLevels], true);
    block(A, B, s1, top);
    return;
  }
  // Whole: the foot, each soft band set in by its wear (an overhang under the rock above it), the cap with a worn
  // rim. Bands bottom up, kept under the cap and apart from each other.
  const capBase = top - Math.min(sd.cap_m, H);
  const bands = (sd.bands?.length ? sd.bands : [{ soft_m: sd.soft_m, undercut_m: sd.undercut_m }])
    .map((q) => ({ z0: base + Math.max(0, Math.min(q.soft_m[0], H)), z1: Math.min(capBase, base + Math.max(0, Math.min(q.soft_m[1], H))), u: Math.max(0, q.undercut_m) }))
    .filter((q) => q.u > 0.02 && q.z1 > q.z0 + 0.1)
    .sort((p, q) => p.z0 - q.z0);
  const levels: Level[] = [{ z: foot, inset: 0 }];
  let below = foot;
  for (const q of bands) {
    const z0 = Math.max(q.z0, below + 0.02);
    if (q.z1 <= z0 + 0.1) continue;
    if (z0 > levels[levels.length - 1]!.z + 0.05) levels.push({ z: z0, inset: 0 });
    block(A, B, below, z0);
    const lip = Math.min(0.05 * H, 0.3 * (q.z1 - z0));
    for (const t of [0.2, 0.4, 0.6, 0.8]) {
      const w = Math.min(1, t / 0.6);
      levels.push({ z: z0 + t * (q.z1 - lip - z0), inset: q.u * w * w * (3 - 2 * w) });
    }
    levels.push({ z: q.z1 - lip, inset: q.u });
    levels.push({ z: q.z1, inset: 0 });
    block(Math.max(0.05 * A, A - q.u), Math.max(0.05 * B, B - q.u), z0, q.z1);
    below = q.z1;
  }
  for (const lv of capLevels) if (lv.z > levels[levels.length - 1]!.z + 0.01) levels.push(lv);
  rings(b, cx, cy, c, s, A, B, levels, false);
  block(A, B, below, top);
}

function face(b: Build, blocks: Block[], holes: Hole[], id: string, f: SolidLandform, sd: LandformSolid, cx: number, cy: number, groundZ: (x: number, y: number) => number): void {
  const c = Math.cos(f.facing_rad);
  const s = Math.sin(f.facing_rad);
  const band = Math.max(0.5, sd.along_m);
  const len = Math.max(1, sd.across_m) * 0.98;
  const at = (x: number, y: number) => [cx + x * c - y * s, cy + x * s + y * c] as const;
  const m = Math.max(4, Math.min(64, Math.ceil((2 * len) / 2)));
  const H = Math.max(0.5, sd.height_m);
  const sections: { y: number; pts: [number, number][] }[] = [];
  let tops = 0;
  let low = Infinity;
  for (let i = 0; i <= m; i++) {
    const y = -len + (2 * len * i) / m;
    const fx = band + PAST_EDGE;
    const tx = -band - PAST_EDGE;
    const [ax, ay] = at(fx, y);
    const [bx, by] = at(tx, y);
    const zF = groundZ(ax, ay) - 0.05;
    const zT = groundZ(bx, by) - 0.05;
    const hh = Math.max(0, zT - zF);
    const k = Math.min(1.5, hh / H);
    const a0 = sd.soft_m[0] * k;
    const a1 = Math.min(sd.soft_m[1] * k, Math.max(0, hh - sd.cap_m * k));
    const u = sd.undercut_m * Math.min(1, k);
    const lip = Math.min(0.05 * hh, 0.3 * Math.max(0, a1 - a0));
    const pts: [number, number][] = [[fx, zF], [0, zF]];
    if (u > 0.02 && a1 > a0 + 0.1) pts.push([0, zF + a0], [-u, zF + a0 + 0.25 * (a1 - a0)], [-u, zF + a1 - lip], [0, zF + a1]);
    pts.push([0, Math.max(zF, zT)], [tx, zT]);
    sections.push({ y, pts });
    tops += zT;
    low = Math.min(low, zF, zT);
  }
  // Every section must have the same points for the strips between them: a section with no undercut repeats its
  // face foot in place of the notch.
  const N = Math.max(...sections.map((q) => q.pts.length));
  for (const sc of sections) while (sc.pts.length < N) sc.pts.splice(2, 0, sc.pts[1]!);
  const ids = sections.map((sc) => sc.pts.map(([x, z]) => {
    const [px, py] = at(x, sc.y);
    return vert(b, px, py, z);
  }));
  for (let i = 0; i < m; i++)
    for (let p = 0; p < N - 1; p++) {
      const [x0, z0] = sections[i]!.pts[p]!;
      const [x1, z1] = sections[i]!.pts[p + 1]!;
      // Toward the air: (Δz, −Δx) in the section's (along, up) plane, going from the foot to the top.
      const nx = z1 - z0;
      const nz = -(x1 - x0);
      quad(b, ids[i]![p]!, ids[i]![p + 1]!, ids[i + 1]![p + 1]!, ids[i + 1]![p]!, [nx * c, nx * s, nz]);
    }
  // The ends: each section closed down to below the lowest ground.
  for (const [i, out] of [[0, -1], [m, 1]] as const) {
    const sc = sections[i]!;
    const [fx] = sc.pts[0]!;
    const [tx] = sc.pts[N - 1]!;
    const [ax, ay] = at(fx, sc.y);
    const [bx, by] = at(tx, sc.y);
    const fl = vert(b, ax, ay, low - SINK);
    const tl = vert(b, bx, by, low - SINK);
    const want: [number, number, number] = [-s * out, c * out, 0];
    for (let p = 0; p < N - 1; p++) quad(b, fl, ids[i]![p]!, ids[i]![p + 1]!, ids[i]![p + 1]!, want);
    quad(b, fl, ids[i]![N - 1]!, tl, tl, want);
  }
  const [hax, hay] = at(0, -len);
  const [hbx, hby] = at(0, len);
  holes.push({ ax: hax, ay: hay, bx: hbx, by: hby, half: band });
  const [bcx, bcy] = at(-band / 2, 0);
  blocks.push({ id, cx: bcx, cy: bcy, cos: c, sin: s, hx: band / 2, hy: len, round: false, z0: low - SINK, z1: tops / sections.length });
}

/**
 * The site's landforms that are rock with true faces, as one solid: one mesh for all of them (one draw), a block per
 * piece of rock, and a hole for each cliff face's steep band. `at` gives a landform's place in the site's frame (m),
 * `groundZ` the drawn ground's height there (without the stamps of standing rock), `rockAt` the ground's reflectance.
 */
export function landformSolids(landforms: readonly SolidLandform[], at: (lat_deg: number, lon_deg: number) => [number, number], groundZ: (x: number, y: number) => number, rockAt: (x: number, y: number) => [number, number, number], radius_m: number, air = true): (GroundSolid & { structures: Float32Array }) | null {
  const blocks: Block[] = [];
  const holes: Hole[] = [];
  const b: Build = { pos: [], alb: [], kind: [], idx: [], rock: [0.3, 0.3, 0.3], structure: 0, radius_m };
  for (const f of landforms) {
    const sd = f.solid;
    if (!sd || !(sd.height_m > 0) || !(f.size_m > 0)) continue;
    const [cx, cy] = at(f.lat_deg, f.lon_deg);
    if (!Number.isFinite(cx) || !Number.isFinite(cy)) continue;
    b.rock = rockAt(cx, cy);
    b.structure = rockStructure(sd.rock, air);
    const id = landformId(f);
    if (sd.form === "face") face(b, blocks, holes, id, f, sd, cx, cy, groundZ);
    else standing(b, blocks, id, f, sd, cx, cy, groundZ);
  }
  if (!b.idx.length) return null;
  const positions = new Float32Array(b.pos);
  const n = positions.length / 3;
  const kernel_z = new Float32Array(n);
  for (let i = 0; i < n; i++) kernel_z[i] = positions[i * 3 + 2]!;
  const albedo = new Float32Array(b.alb);
  return {
    id: "landform-solids",
    kind: "standing",
    holes,
    pieces: [],
    blocks,
    structures: new Float32Array(b.kind),
    mesh: { key: "solid:landforms", positions, albedo, chart: new Float32Array(albedo.length).fill(0.35), kernel_z, cave: new Float32Array(n * 4), caveSide: new Float32Array(n * 3), indices: new Uint32Array(b.idx), layer: 0 },
  };
}
