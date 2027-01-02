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

import { placeHash, seedOf, unit } from "./place-noise.ts";
import { above, hollowOf, welded, type Hollow, type HollowFace, type HollowMesh, type P3 } from "./ground-hollows.ts";
import { curveDrop } from "./surface-patch.ts";

/** Where the height-map ground is removed: a strip of half-width `half` along a→b, or a disc where a = b. */
export interface Hole {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  half: number;
  /**
   * A roof's arched edge at a mouth (see `wide`): the strip opens from nothing at a to `half` at b as a quarter
   * ellipse each side, plus this much more (the slumped rim) all along. Absent: a plain strip or disc.
   */
  arch?: number;
}

/** How far across a hole reaches at `t` along it (0 at a, 1 at b): its half-width, or its arch's there. */
export function holeHalfAt(h: Hole, t: number): number {
  return h.arch === undefined ? h.half : h.half * Math.sqrt(Math.max(0, 1 - (1 - t) * (1 - t))) + h.arch;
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
  /**
   * An open piece's rim: the loose top layer's depth (m) and how far beyond `half` it slumps back (m), so the ground
   * falls from `rim` out to the rock's broken edge `loose` below it. Absent: the walls go straight up to the ground.
   */
  loose?: number;
  rim?: number;
  /** Rubble on an open piece's floor at each end, read by `heapAt` (absent: a bare floor). */
  heap?: { tan: number; a: Heap; b: Heap };
}

/** The rubble across one end of an open piece: see `heapAt`. */
export interface Heap {
  /** Its height at the walls, m above the floor (below 0: its toe stops short of them). */
  e: number;
  /** Highest it can lie, m above the floor (the rock's broken edge). */
  cap: number;
  /** Highest it lies here because it slopes down to a mouth at its angle of repose, m. */
  taper: number;
}

/** The rubble's height above the floor at `off` metres from the middle of a piece of half-width `half`. */
export function heapAt(h: Heap, tan: number, half: number, off: number): number {
  return Math.max(0, Math.min(h.cap, h.taper, h.e + (half - Math.abs(off)) * tan));
}

/**
 * How high the broken roof's rubble lies (`e`, see `heapAt`) when `area` square metres of it fill a cut `half` wide
 * each side: it heaps in the middle at its angle of repose (`tan`), against the walls once it is deep enough, and no
 * higher than `cap`. The area is the roof that fell (swollen as it broke) and the loose rim that slumped in.
 */
export function heapLevel(area: number, half: number, tan: number, cap: number): number {
  if (!(area > 0) || !(half > 0) || !(cap > 0)) return -half * tan;
  if (area >= 2 * half * cap) return cap;
  const across = (e: number) => {
    // Twice the integral over one side of clamp(e + (half − o) tan, 0, cap), o from 0 to half: closed form.
    if (!(tan > 0)) return 2 * half * Math.max(0, Math.min(cap, e));
    const hi = (cap - e) / tan; // o past which the heap is under cap: half − hi
    const lo = -e / tan; // o past which it is at 0: half − lo
    let a = 0;
    const o0 = Math.max(0, Math.min(half, half - hi)); // [0, o0): at cap
    const o1 = Math.max(0, Math.min(half, half - lo)); // [o0, o1): sloping
    a += cap * o0;
    const f = (o: number) => (e + half * tan) * o - (tan * o * o) / 2;
    a += f(o1) - f(o0);
    return 2 * a;
  };
  let lo = -half * tan;
  let hi = cap;
  for (let i = 0; i < 48; i++) {
    const mid = (lo + hi) / 2;
    if (across(mid) < area) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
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
  mesh: { key: string; positions: Float32Array; albedo: Float32Array; chart: Float32Array; kernel_z: Float32Array; cave: Float32Array; caveSide: Float32Array; indices: Uint32Array; layer: number; ground?: Float32Array; pin?: Float32Array };
  /**
   * The rock open to the sky (an open cut's rim, walls and rubble), to be drawn in the ground's own material and light
   * (True: gpu-standing.ts, the one lighting system's sun and shadow picture, the ground's rock faces and bounce),
   * where `mesh` keeps only what lies under a roof (`inside`: its triangles' indices into `mesh`). Absent: none open.
   */
  open?: { positions: Float32Array; albedo: Float32Array; indices: Uint32Array; inside: Uint32Array; ground?: Float32Array; pin?: Float32Array; under?: Float32Array };
  /** Its middle line on its floor as drawn (a passage's), and how wide each side and how high it is from each point on. */
  line?: { x: number; y: number; floor_m: number; half_m: number; high_m: number }[];
  /** Somebody dug it (ground-dug.ts). */
  dug?: boolean;
  /** The space inside it, in convex pieces, worked out when first asked for: where it opens into another. */
  hollows?: () => Hollow[];
}

export type PassageNode = { x_m?: number; y_m?: number; ground_m?: number; floor_m?: number };
type Segment = { from?: number; to?: number; width_m?: number; height_m?: number; roofed?: boolean };
type OpeningRec = { form?: string; node?: number; to_node?: number; width_m?: number; kind?: string };
export type PassageRec = { id?: string; kind?: string; nodes?: PassageNode[]; segments?: Segment[]; openings?: OpeningRec[] };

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
/**
 * How far a cave's rock at height `z` follows the ground over it when the drawn ground stands `dz` from the ground it
 * was built on (the eye's height and the bake choose how fine a level is drawn, and the levels differ: by the
 * landforms stamped on the finer ones, 5 m at one Moon pit, RTX 4070, 16 Dec): all of it at and above the ground, none
 * at the passage's floor `floor`, in proportion between, so the rim stays on the drawn ground, the walls stretch and
 * the floor stays put.
 */
export function follow(z: number, ground: number, floor: number): number {
  if (z >= ground) return 1;
  if (!(ground > floor) || z <= floor) return 0;
  return (z - floor) / (ground - floor);
}
/**
 * For each vertex that follows the ground (`pin` > 0), the vertex whose reading of the drawn ground it takes: itself
 * when it is at or above the ground (`pin` 1: a rim reads exactly), else one vertex for each 4 m cell of the site it
 * lies in (one on the ground there if any). -1: stays. So a pass reads the drawn ground at the rim's vertices and one
 * point per cell, never at every vertex of the walls, and a long roofed tube costs one read per cell over it. (The
 * nearest rim vertex instead took 35 s for a 2 km tube with one opening: the search had to reach the whole tube.)
 */
export function followTops(positions: Float32Array, pin: Float32Array): Int32Array {
  const n = pin.length;
  const top = new Int32Array(n).fill(-1);
  const CELL = 4;
  const keyOf = (i: number) => (Math.floor(positions[i * 3]! / CELL) + 32768) * 65536 + (Math.floor(positions[i * 3 + 1]! / CELL) + 32768);
  const rep = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    if (!(pin[i]! > 0)) continue;
    const k = keyOf(i);
    const r = rep.get(k);
    if (r === undefined || (pin[i]! >= 1 && pin[r]! < 1)) rep.set(k, i);
  }
  for (let i = 0; i < n; i++) if (pin[i]! > 0) top[i] = pin[i]! >= 1 ? i : rep.get(keyOf(i))!;
  for (const r of rep.values()) top[r] = r;
  return top;
}
/**
 * Rock that follows the ground moved onto the ground as drawn (`heightAt` at a site point; NaN: none drawn there): each
 * ground vertex (`top` its own index) by how far the drawn ground stands from the ground it was built on, the rest by
 * their ground vertex's move times their `pin` (follow). `positions`' heights are rewritten from `built`; `dz` keeps
 * each reading between passes (zeros at first: as built). True when any height moved by more than a centimetre (the drawn ground's float noise).
 */
/** The vertices that read the drawn ground themselves (`top` their own index). */
export function readersOf(top: Int32Array): Int32Array {
  let n = 0;
  for (let i = 0; i < top.length; i++) if (top[i] === i) n++;
  const out = new Int32Array(n);
  n = 0;
  for (let i = 0; i < top.length; i++) if (top[i] === i) out[n++] = i;
  return out;
}
export function followGround(positions: Float32Array, built: Float32Array, ground: Float32Array, pin: Float32Array, top: Int32Array, dz: Float32Array, heightAt: (x: number, y: number) => number, readers?: Int32Array): boolean {
  const each = readers ?? readersOf(top);
  // The readings first: when none has changed by a centimetre since the last pass, nothing moves, and the (often
  // millions of) other vertices are not visited (2.1M at one Mars landing).
  return followRead(positions, ground, each, 0, each.length, dz, heightAt) && followApply(positions, built, pin, top, dz);
}
/** Readers `from` to `to` (of `readers`) read the drawn ground into `dz`; true when any reading moved a centimetre. */
export function followRead(positions: Float32Array, ground: Float32Array, readers: Int32Array, from: number, to: number, dz: Float32Array, heightAt: (x: number, y: number) => number): boolean {
  let changed = false;
  for (let k = from; k < to; k++) {
    const i = readers[k]!;
    const h = heightAt(positions[i * 3]!, positions[i * 3 + 1]!);
    const d = Number.isFinite(h) ? h - ground[i]! : 0;
    if (Math.abs(d - dz[i]!) > 0.01) changed = true;
    dz[i] = d;
  }
  return changed;
}
/** Every following vertex moved by its reader's reading times its `pin`; true when any moved a centimetre. */
export function followApply(positions: Float32Array, built: Float32Array, pin: Float32Array, top: Int32Array, dz: Float32Array): boolean {
  let moved = false;
  for (let i = 0; i < built.length; i++) {
    const t = top[i]!;
    if (t < 0) continue;
    const z = built[i]! + pin[i]! * dz[t]!;
    if (Math.abs(z - positions[i * 3 + 2]!) > 0.01) ((positions[i * 3 + 2] = z), (moved = true));
  }
  return moved;
}
/**
 * The least daylight drawn inside, a share: none to speak of (a tenth of a lux at noon, as by moonlight). It was 0.02, a
 * good deal of light by day, so no cave was ever dark and a hand lamp showed nothing in one (fudge register GU10-cave-daylight).
 */
export const DARKEST = 1e-6;

/**
 * The share of an upward-facing floor's view (cosine-weighted: its view factor) that a passage's opening fills, `d`
 * metres in from it, the opening `half` wide each side of the floor and `h` high above it: the view factor from a plane
 * element to a rectangle in a plane at right angles to it, one corner rectangle each side (the test checks it by
 * sampling): ½ at the opening itself, where the roof over it hides the other half of the sky, and about
 * 2 half h / (π d²) deep inside.
 */
export function openingView(d: number, half: number, h: number): number {
  if (!(half > 0) || !(h > 0)) return 0;
  const dd = Math.max(d, 1e-6);
  const A = half / dd;
  const r = Math.hypot(1, h / dd);
  return (Math.atan(A) - Math.atan(A / r) / r) / Math.PI;
}
/**
 * How much more room rock takes once broken into rubble (its swell, or bulking, factor): about 1.5 for broken hard rock
 * (Hoek and Bray, "Rock Slope Engineering", and mining practice, 1.3 to 1.7). Fudge register GU10-cave-rims.
 */
const SWELL = 1.5;
/** Rubble's angle of repose where no loose layer is read: tan 35 degrees, as tan² stored (talus rests at 34 to 37). */
const RUBBLE_TAN = Math.sqrt(0.49029059656570206);
/** Rows drawn down each wall of an open cut, so a rough face can bend. */
const WALL_ROWS = 6;
/** A loose layer thinner than this (m) is drawn as no rim. */
const MIN_LOOSE = 0.05;
/** The ground is cut this far (m) inside a slumped rim's outer edge, so the drawn ground laps over the seam. */
const HOLE_INSIDE = 0.05;

/** An open piece's end: its loose rim and the rubble on its floor. */
interface Rim {
  /** Depth of the loose layer the cut goes through, m (0: none drawn). */
  loose: number;
  /** How far back from the rock's broken edge that layer slumps, m: loose / tan. */
  rim: number;
  tan: number;
  heap: Heap;
}

/**
 * Where an open run meets a standing roof (a mouth) at `a` or `b` metres along the passage (null: no roof there): the
 * roof's broken edge stands as an arch in plan, half an ellipse `Ra` (`Rb`) long across the run's width `Ha` (`Hb`)
 * there, so the opening narrows to nothing at the mouth and the passage runs on under the roof's edge.
 */
interface Zone {
  a: number | null;
  b: number | null;
  Ra: number;
  Rb: number;
  Ha: number;
  Hb: number;
  /** The standing roof's passage at each mouth (its half-width and height), which the open run's own tapers to. */
  Na?: { half: number; h: number };
  Nb?: { half: number; h: number };
}

/**
 * How much of a piece's width is open to the sky `s` metres along the passage, as a share of its half-width: all of it
 * away from a mouth; nearer one, the half-ellipse of the roof's edge (a roof breaks back to an arch, never to a
 * straight edge across the span, so collapse pits are round to oval: Robinson et al. 2012, Wagner and Robinson 2014).
 */
function wide(q: { half: number; zone?: Zone }, s: number): number {
  const z = q.zone;
  if (!z) return 1;
  let h = q.half;
  const arc = (d: number, R: number, H: number) => (d >= R ? Infinity : H * Math.sqrt(Math.max(0, 1 - ((R - Math.max(0, d)) / R) ** 2)));
  if (z.a !== null && z.Ra > 0) h = Math.min(h, arc(s - z.a, z.Ra, z.Ha));
  if (z.b !== null && z.Rb > 0) h = Math.min(h, arc(z.b - s, z.Rb, z.Hb));
  return Math.max(0, h / q.half);
}

/**
 * The passage's own cross-section under a roof's arched edge, `s` metres along: its half-width as a share of the
 * piece's and its height, running from the piece's own to the roofed neighbour's at the mouth, so the passage meets
 * the passage under the roof with no step (a step across the full height drew as a flat slab, RTX 4070, 15 Dec).
 */
function tube(q: { half: number; h: number; zone?: Zone }, s: number): { w: number; h: number } {
  const z = q.zone;
  let w = 1;
  let h = q.h;
  let best = 0;
  const near = (d: number, R: number, N?: { half: number; h: number }) => {
    if (!N || !(R > 0) || d >= R) return;
    const g = 1 - Math.max(0, d) / R;
    if (g <= best) return;
    best = g;
    w = 1 + g * (N.half / q.half - 1);
    h = q.h + g * (N.h - q.h);
  };
  if (z && z.a !== null) near(s - z.a, z.Ra, z.Na);
  if (z && z.b !== null) near(z.b - s, z.Rb, z.Nb);
  return { w, h };
}

/** Whether any of the stretch s0..s1 lies where a roof's edge narrows the opening. */
function zoned(q: { zone?: Zone }, s0: number, s1: number): boolean {
  const z = q.zone;
  return !!z && ((z.a !== null && s0 - z.a < z.Ra) || (z.b !== null && z.b - s1 < z.Rb));
}

/** The roof's underside over a passage (ARCH) at `a` across (share of the half-width, 0 middle to 1 wall), as a share of its height. */
function archU(a: number): number {
  const x = Math.min(1, Math.abs(a));
  return x <= 0.7 ? 1 - (0.08 * x) / 0.7 : 0.92 - (0.32 * (x - 0.7)) / 0.3;
}

/**
 * An open piece's rim and rubble at one end, from the place itself: the loose layer there cannot stand in a wall, so
 * it slumps back at its angle of repose to the rock's broken edge (never deeper than the rock over the passage, never
 * wider than the cut); the roof that fell lies on the floor as rubble, swollen as it broke (`SWELL`), with the slumped
 * loose layer on top, heaped at the same angle, no higher than the broken edge and sloping down to a mouth `toMouth`
 * metres along (Infinity: none). `cleared`: somebody dug it and carted the rock away, so its floor is bare.
 */
function rimOf(q: Piece, end: 0 | 1, toMouth: number, groundZ: (x: number, y: number) => number, looseAt?: LooseAt, cleared = false): Rim {
  const [x, y] = end ? [q.bx, q.by] : [q.ax, q.ay];
  const fz = end ? q.fb : q.fa;
  const depth = groundZ(x, y) - fz;
  const roof = depth - q.h;
  const lo = looseAt?.(x, y);
  const tan = lo && lo.tan > 0 ? lo.tan : RUBBLE_TAN;
  let loose = lo && Number.isFinite(lo.depth_m) ? Math.min(Math.max(0, lo.depth_m), Math.max(0, roof), q.half * tan) : 0;
  if (loose < MIN_LOOSE) loose = 0;
  const rim = loose > 0 ? loose / tan : 0;
  const area = cleared ? 0 : SWELL * Math.max(0, roof - loose) * 2 * q.half + loose * rim;
  const cap = Math.max(0, depth - loose);
  return { loose, rim, tan, heap: { e: heapLevel(area, q.half, tan, cap), cap, taper: Number.isFinite(toMouth) ? Math.max(0, toMouth) * tan : cap } };
}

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
  return t >= 0 && t <= 1 && off < holeHalfAt(h, t);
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
      const reach = p.half + (p.open ? (p.rim ?? 0) : 0);
      if (x < Math.min(p.ax, p.bx) - reach || x > Math.max(p.ax, p.bx) + reach || y < Math.min(p.ay, p.by) - reach || y > Math.max(p.ay, p.by) + reach) continue;
      const { off, t } = along(p.ax, p.ay, p.bx, p.by, x, y);
      if (t < 0 || t > 1 || off >= reach) continue;
      // On the slumped rim the ground falls from the drawn ground to the rock's broken edge; below it, the rubble.
      const heap = p.heap ? heapAt(p.heap.a, p.heap.tan, p.half, off) * (1 - t) + heapAt(p.heap.b, p.heap.tan, p.half, off) * t : 0;
      const f = off >= p.half ? surface - (p.loose ?? 0) * (1 - (off - p.half) / Math.max(p.rim ?? 1, 1e-6)) : p.fa + t * (p.fb - p.fa) + heap;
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
export function caveSolids(survey: unknown, groundZ: (x: number, y: number) => number, rockAt: (x: number, y: number) => [number, number, number], radius_m: number, loose?: LooseAt, rough?: Roughness): GroundSolid[] {
  const ps = (survey as { passages?: PassageRec[] } | null)?.passages;
  if (!Array.isArray(ps)) return [];
  const out: GroundSolid[] = [];
  for (const p of ps) {
    const s = passageSolid(p, groundZ, rockAt, radius_m, loose, rough);
    if (s) out.push(s);
  }
  return out;
}

/**
 * The survey with only the passages that come within `reach_m` east, north, south or west of the site: what the baked
 * ground can ever show or the walk reach. The kernel looks for caves 25 km round, and under one landing on Earth lay
 * 131 of them, the nearest 2.8 km off: shaping them all held the page for seconds, for rock nobody could see (the
 * ground is opened only where it is baked).
 */
export function cavesWithin(survey: unknown, reach_m: number): { passages: PassageRec[] } {
  const ps = (survey as { passages?: PassageRec[] } | null)?.passages;
  const near = (p: PassageRec) =>
    (p.segments ?? []).some((s, i) => {
      const [a, b] = [p.nodes?.[s.from ?? i], p.nodes?.[s.to ?? i + 1]];
      // Its own width again each side: the slumped rim, and the bend of a turning.
      const r = reach_m + Number(s.width_m ?? 1) + Number(s.height_m ?? 0);
      const clear = (u: number, v: number) => Math.min(u, v) > r || Math.max(u, v) < -r;
      return !clear(Number(a?.x_m ?? 0), Number(b?.x_m ?? 0)) && !clear(Number(a?.y_m ?? 0), Number(b?.y_m ?? 0));
    });
  return { passages: Array.isArray(ps) ? ps.filter(near) : [] };
}

/**
 * The ground's loose top layer at a point: how deep (m) and the tangent of the angle it rests at. Where none is given
 * an opening's walls go straight up to the ground and its rubble heaps at `RUBBLE_TAN`.
 */
export type LooseAt = (x: number, y: number) => { depth_m: number; tan: number };

/**
 * The ground's roughness as the kernel gives it: RMS height `sigma_m` over a baseline `baseline_m` (its fact floor),
 * growing with baseline L as (L / baseline)^hurst (Shepard et al. 2001). Rock faces cut through that ground bend by it.
 */
export interface Roughness {
  sigma_m: number;
  baseline_m: number;
  hurst: number;
}

/** One passage as a solid; `dug`: somebody cut it, so no fallen roof lies where it is open. */
export function passageSolid(p: PassageRec, groundZ: (x: number, y: number) => number, rockAt: (x: number, y: number) => [number, number, number], radius_m: number, looseAt?: LooseAt, rough?: Roughness, dug = false): GroundSolid | null {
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
  type P = Piece & { sa: readonly [number, number]; sb: readonly [number, number]; s0: number; s1: number; rimAt?: [Rim, Rim]; zone?: Zone };
  const pieces: P[] = [];
  let run = 0;
  for (let si = 0; si < segs.length; si++) {
    const sg = segs[si]!;
    const i = sg.from ?? si;
    const j = sg.to ?? si + 1;
    // A size within a hundredth of the last stretch's is drawn as that one's: the walls run on with no step.
    const as = (was: number | undefined, is: number) => (was !== undefined && Math.abs(was - is) <= 0.01 * was ? was : is);
    const last = pieces[pieces.length - 1];
    const w = as(last && 2 * last.half, Math.max(0.5, Number(sg.width_m ?? 1)));
    const h = as(last?.h, Math.max(0.5, Number(sg.height_m ?? w * 0.6)));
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
  // Each open piece's rim and rubble at each end, worked out from that end's own place, so two pieces meeting there
  // agree. Its rubble slopes down at its angle of repose to wherever the run of open pieces meets a standing roof (a
  // mouth), so the passage under the roof stays open beyond it.
  for (let k = 0; k < pieces.length; k++) {
    const q = pieces[k]!;
    if (!q.open) continue;
    let i0 = k;
    while (i0 > 0 && pieces[i0 - 1]!.open) i0--;
    let i1 = k;
    while (i1 < pieces.length - 1 && pieces[i1 + 1]!.open) i1++;
    const mouthA = i0 > 0 ? pieces[i0]!.s0 : null;
    const mouthB = i1 < pieces.length - 1 ? pieces[i1]!.s1 : null;
    const toMouth = (sAt: number) => Math.min(mouthA === null ? Infinity : sAt - mouthA, mouthB === null ? Infinity : mouthB - sAt);
    q.rimAt = [rimOf(q, 0, toMouth(q.s0), groundZ, looseAt, dug), rimOf(q, 1, toMouth(q.s1), groundZ, looseAt, dug)];
    q.loose = Math.min(q.rimAt[0].loose, q.rimAt[1].loose);
    q.rim = Math.min(q.rimAt[0].rim, q.rimAt[1].rim);
    q.heap = { tan: q.rimAt[0].tan, a: q.rimAt[0].heap, b: { ...q.rimAt[1].heap } };
    // Where the run meets a standing roof, the roof's edge holds as an arch in plan (`wide`): half an ellipse across
    // the run's own width, no longer than the run (half of it with a roof at both ends).
    const runL = pieces[i1]!.s1 - pieces[i0]!.s0;
    const both = mouthA !== null && mouthB !== null;
    const [Ha, Hb] = [pieces[i0]!.half, pieces[i1]!.half];
    const [na, nb] = [i0 > 0 ? pieces[i0 - 1]! : null, i1 < pieces.length - 1 ? pieces[i1 + 1]! : null];
    q.zone = {
      a: mouthA,
      b: mouthB,
      Ra: Math.min(Ha, both ? runL / 2 : runL),
      Rb: Math.min(Hb, both ? runL / 2 : runL),
      Ha,
      Hb,
      ...(na ? { Na: { half: na.half, h: na.h } } : {}),
      ...(nb ? { Nb: { half: nb.half, h: nb.h } } : {}),
    };
  }
  // Daylight share at a point `s` metres along: all of it in an open piece; under a roof, the share of its view the
  // nearest opening fills (`openingView`, the passage's own cross-section `half` and `h` as the aperture `d` along).
  const opens = pieces.filter((q) => q.open).map((q) => [q.s0, q.s1] as const);
  const light = (s: number, roof?: { half: number; h: number }) => {
    let d = Infinity;
    for (const [a, b] of opens) d = Math.min(d, s < a ? a - s : s > b ? s - b : 0);
    if (d === Infinity) return DARKEST;
    return roof ? Math.max(DARKEST, openingView(d, roof.half, roof.h)) : 1;
  };
  const pos: number[] = [];
  const alb: number[] = [];
  const cav: number[] = [];
  const cside: number[] = [];
  const gnd: number[] = [];
  const fol: number[] = [];
  const idx: number[] = [];
  const rock = rockAt(nx(0), ny(0));
  /**
   * A vertex `off` metres across a piece of half-width `half` and side `sd`, `depth` below the rim; open or roofed;
   * `floor` the passage's floor under it. It keeps the ground it was built on and how far it follows that ground when
   * the drawn ground stands elsewhere (`follow`).
   */
  const vert = (x: number, y: number, z: number, share: number, off: number, half: number, depth: number, sd: readonly [number, number], open: boolean, floor: number) => {
    const g = groundZ(x, y);
    pos.push(x, y, z - curveDrop(Math.hypot(x, y), radius_m));
    gnd.push(g);
    fol.push(follow(z, g, floor));
    alb.push(rock[0], rock[1], rock[2]);
    cav.push(off, half, depth, share);
    const l = Math.hypot(sd[0], sd[1]) || 1;
    cside.push(sd[0] / l, sd[1] / l, open ? 1 : 2);
    return pos.length / 3 - 1;
  };
  /** A quad a, b, c, d (in order round it), wound so its face points along `want`. */
  const quad = (a: number, b: number, c: number, d: number, want: readonly [number, number, number]) => {
    const P = (k: number) => [pos[k * 3]!, pos[k * 3 + 1]!, pos[k * 3 + 2]!] as const;
    const [A, B, C, D] = [P(a), P(b), P(c), P(d)];
    // By its diagonals, so a quad with two corners in one place (the middle of a round floor) still has a face.
    const e1 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    const e2 = [D[0] - B[0], D[1] - B[1], D[2] - B[2]];
    const n = [e1[1]! * e2[2]! - e1[2]! * e2[1]!, e1[2]! * e2[0]! - e1[0]! * e2[2]!, e1[0]! * e2[1]! - e1[1]! * e2[0]!];
    if (n[0]! * want[0] + n[1]! * want[1] + n[2]! * want[2] >= 0) idx.push(a, b, c, a, c, d);
    else idx.push(a, c, b, a, d, c);
  };
  /** How deep the loose layer an open piece's end cuts through lies (0: none, or a roofed piece). */
  const looseOf = (q: P, end: 0 | 1) => q.rimAt?.[end].loose ?? 0;
  /**
   * A point of a piece's end cross-section: `c` across (−1 right … 1 left), `z` absolute height. In an open piece the
   * sun's test takes the rock's broken edge as the opening's rim (the slumped loose layer above it never shades);
   * `onRim` marks a point on that slumped slope, which the sun reaches as it reaches the ground.
   */
  const at = (q: P, end: 0 | 1, c: number, z: number, share: number, onRim = false) => {
    const [x, y] = end ? [q.bx, q.by] : [q.ax, q.ay];
    const sd = end ? q.sb : q.sa;
    const px = x + sd[0] * q.half * c;
    const py = y + sd[1] * q.half * c;
    const fl = end ? q.fb : q.fa;
    if (onRim) return vert(px, py, z, 1, 0, q.half, 0, sd, true, fl);
    return vert(px, py, z, share, q.half * c, q.half, q.open ? groundZ(px, py) - looseOf(q, end) - z : 0, sd, q.open, fl);
  };
  /** Where an open piece's wall ends at the top: the rock's broken edge under a loose rim, else a little over the ground. */
  const top = (q: P, end: 0 | 1, c: number) => {
    const [x, y] = end ? [q.bx, q.by] : [q.ax, q.ay];
    const sd = end ? q.sb : q.sa;
    const L = looseOf(q, end);
    return groundZ(x + sd[0] * q.half * c, y + sd[1] * q.half * c) + (L > 0 ? -L : WALL_ABOVE);
  };
  /**
   * An open piece's cross-section `u` of the way along it (0 at a, 1 at b), left to right, with `k` of its width open
   * to the sky (`wide`): the rim where the slumped loose layer meets the ground, the rock's broken edge, the face down
   * to the roof's underside, the underside out to the passage's wall, the wall down to the rubble, the rubble across,
   * and the same up the other side. With all of it open the underside has no width and the face runs down to the
   * rubble. `c` across as in `at`; a rim point sits on the edge itself when there is no loose layer, so every section
   * has the same points.
   */
  const ACROSS = 12;
  const UP = 3;
  const LOW = 3;
  /** Index of the left foot (the first rubble point) in a section. */
  const FOOT = 2 + UP + 3 + LOW;
  /**
   * A section point. Rock under the roof's arched edge is drawn with the open cut's own (the ground's material and
   * light): the roof's underside over it is a caster in the shadow picture, so the sun leaves it where the roof
   * shades it, the edge of that shade as soft as any shadow's. (Drawn on the roofed rock's path instead, its seam
   * with the sunlit rubble followed the rubble's points, saw-toothed, and its rock read flat brown: RTX 4070, 15 Dec.)
   */
  type Pt = { c: number; z: number; kind: "rim" | "edge" | "wall" | "rubble"; t: number };
  const section = (q: P, u: number, kOpen: number): Pt[] => {
    const A = q.rimAt![0];
    const B = q.rimAt![1];
    const cx = q.ax + u * (q.bx - q.ax);
    const cy = q.ay + u * (q.by - q.ay);
    const sd = [q.sa[0] + u * (q.sb[0] - q.sa[0]), q.sa[1] + u * (q.sb[1] - q.sa[1])] as const;
    const fz = q.fa + u * (q.fb - q.fa);
    const sAt = q.s0 + u * (q.s1 - q.s0);
    const lo = looseOf(q, 0) * (1 - u) + looseOf(q, 1) * u;
    const rw = lo > 0 ? lo / A.tan : 0;
    // The passage's own width (W, a share of the piece's) and height here: the piece's, or tapering to a roofed
    // neighbour's under the roof's edge.
    const T = tube(q, sAt);
    const W = T.w;
    const H = T.h;
    const k = Math.min(kOpen, W);
    const g = (c: number) => groundZ(cx + sd[0] * q.half * c, cy + sd[1] * q.half * c);
    const edge = (c: number) => (lo > 0 ? g(c) - lo : Math.max(fz + H, g(c) + WALL_ABOVE));
    const heap = (c: number) => heapAt(A.heap, A.tan, q.half * W, c * q.half) * (1 - u) + heapAt(B.heap, B.tan, q.half * W, c * q.half) * u;
    const rub = (c: number) => fz + heap(c);
    const half = (sg: -1 | 1): Pt[] => {
      const e = edge(sg * k);
      const foot = rub(sg * W);
      const tOf = (z: number) => (e > foot ? Math.max(0, Math.min(1, (z - foot) / (e - foot))) : 0);
      const am = Math.max(k, 0.7 * W);
      const z1 = Math.min(e, Math.max(fz + archU(k / W) * H, rub(sg * k)));
      const zm = Math.min(z1, Math.max(fz + archU(am / W) * H, rub(sg * am)));
      const z2 = Math.min(zm, Math.max(fz + archU(1) * H, foot));
      const out: Pt[] = [
        { c: sg * (k + rw / q.half), z: lo > 0 ? g(sg * (k + rw / q.half)) : e, kind: "rim", t: 0 },
        { c: sg * k, z: e, kind: "edge", t: 1 },
      ];
      for (let i = 1; i <= UP; i++) {
        const z = e + (i / (UP + 1)) * (z1 - e);
        out.push({ c: sg * k, z, kind: "wall", t: tOf(z) });
      }
      out.push({ c: sg * k, z: z1, kind: "wall", t: tOf(z1) }, { c: sg * am, z: zm, kind: "wall", t: tOf(zm) }, { c: sg * W, z: z2, kind: "wall", t: tOf(z2) });
      for (let i = 1; i <= LOW; i++) {
        const z = z2 + (i / (LOW + 1)) * (foot - z2);
        out.push({ c: sg * W, z, kind: "wall", t: tOf(z) });
      }
      return out;
    };
    const across: Pt[] = [];
    for (let i = 0; i <= ACROSS; i++) {
      const c = W * (-1 + (2 * i) / ACROSS);
      across.push({ c, z: rub(c) + rubbleRough(q, sAt, c / W, heap(c)), kind: "rubble", t: 0 });
    }
    return [...half(-1), ...across, ...half(1).reverse()];
  };
  const holes: Hole[] = [];
  const extra: Piece[] = [];
  /** The cut ends that are round (`roundEnd`): where, outward, sideways, and how wide and deep. */
  const rounds: { x: number; y: number; o: readonly [number, number]; su: readonly [number, number]; half: number; floor: number; heap: Heap; tan: number }[] = [];
  /** Where a cross-section point `c` across lies, site metres. */
  const offAt = (q: P, end: 0 | 1, c: number): [number, number] => {
    const [x, y] = end ? [q.bx, q.by] : [q.ax, q.ay];
    const sd = end ? q.sb : q.sa;
    return [x + sd[0] * q.half * c, y + sd[1] * q.half * c];
  };
  /** How wide the ground is cut over an open piece: to just inside its rim (the narrower end's). */
  const holeHalf = (q: P) => q.half + Math.max(0, (q.rim ?? 0) - HOLE_INSIDE);
  /**
   * An open run that ends with the passage: its cross-section's right half turned through half a circle about the
   * end, so the cut ends round, as a roof falls (rock arches over a hole, so a fall stops in a curve, not a corner).
   */
  const roundEnd = (q: P, end: 0 | 1, share: number, t: readonly [number, number]) => {
    const R = q.rimAt![end];
    const [x, y] = end ? [q.bx, q.by] : [q.ax, q.ay];
    const sd = end ? q.sb : q.sa;
    const sl = Math.hypot(sd[0], sd[1]) || 1;
    const su = [sd[0] / sl, sd[1] / sl] as const;
    const o = end ? t : ([-t[0], -t[1]] as const);
    const fz = end ? q.fb : q.fa;
    rounds.push({ x, y, o, su, half: q.half, floor: fz, heap: R.heap, tan: R.tan });
    const half = section(q, end, 1).filter((pt) => pt.c >= 0);
    const TURN = 10;
    const rows: number[][] = [];
    const dirs: (readonly [number, number])[] = [];
    for (let j = 0; j <= TURN; j++) {
      const th = (j / TURN - 0.5) * Math.PI;
      const r = [o[0] * Math.cos(th) + su[0] * Math.sin(th), o[1] * Math.cos(th) + su[1] * Math.sin(th)] as const;
      dirs.push(r);
      rows.push(
        half.map((pt) => {
          const rho = pt.c * q.half;
          const px = x + r[0] * rho;
          const py = y + r[1] * rho;
          const g = groundZ(px, py);
          const edge = R.loose > 0 ? g - R.loose : Math.max(fz + q.h, g + WALL_ABOVE);
          if (pt.kind === "rim") return vert(px, py, R.loose > 0 ? g : edge, 1, 0, q.half, 0, r, true, fz);
          const foot = fz + heapAt(R.heap, R.tan, q.half, q.half);
          const z = pt.kind === "edge" ? edge : pt.kind === "wall" ? foot + pt.t * (edge - foot) : pt.z;
          return vert(px, py, z, pt.kind === "edge" ? 1 : share, rho, q.half, g - R.loose - z, r, true, fz);
        }),
      );
    }
    for (let j = 0; j < TURN; j++) {
      const rm = [(dirs[j]![0] + dirs[j + 1]![0]) / 2, (dirs[j]![1] + dirs[j + 1]![1]) / 2] as const;
      for (let i = 0; i + 1 < half.length; i++) {
        const dr = (half[i + 1]!.c - half[i]!.c) * q.half;
        // A wall's own height is set per direction; its face is upright whatever the profile's ends say.
        const upright = Math.abs(dr) < 1e-9;
        const up = upright ? 1 : half[i + 1]!.z - half[i]!.z;
        quad(rows[j]![i]!, rows[j + 1]![i]!, rows[j + 1]![i + 1]!, rows[j]![i + 1]!, [rm[0] * -up, rm[1] * -up, upright ? 0 : dr]);
      }
    }
    // Half a disc beyond the end (a quarter-ellipse hole from the tip back to the end is a half circle): a whole disc
    // reached back past a short run's other end into the roof there (seen as a flat sheet in the pit, 15 Dec).
    // Inside the drawn edge's chords (TURN of them round the half circle), so no sliver of cut ground shows past it.
    const rr = (q.half + R.rim) * Math.cos(Math.PI / (2 * TURN)) - HOLE_INSIDE;
    holes.push({ ax: x + o[0] * rr, ay: y + o[1] * rr, bx: x, by: y, half: rr, arch: 0 });
    // Feet over the rounded end stand on its floor (a strip most of the way out, so feet never stand in the air).
    const reach = q.half * 0.7;
    extra.push({ ax: x, ay: y, bx: x + o[0] * reach, by: y + o[1] * reach, half: reach, fa: fz, fb: fz, h: q.h, open: true, heap: { tan: R.tan, a: R.heap, b: R.heap } });
  };
  /**
   * At a mouth the opening has narrowed to nothing under the roof's arched edge; the loose layer slumps round that
   * tip too, as half a cone from the rock's edge back to the ground, so the rim runs on round the cut's end.
   */
  const tipRim = (q: P, end: 0 | 1, t: readonly [number, number]) => {
    const R = q.rimAt![end];
    if (!(R.loose > 0)) return;
    const [x, y] = end ? [q.bx, q.by] : [q.ax, q.ay];
    const sd = end ? q.sb : q.sa;
    const sl = Math.hypot(sd[0], sd[1]) || 1;
    const su = [sd[0] / sl, sd[1] / sl] as const;
    const o = end ? t : ([-t[0], -t[1]] as const);
    const v = (pp: readonly [number, number], z: number) => vert(pp[0], pp[1], z, 1, 0, q.half, 0, sd, true, end ? q.fb : q.fa);
    const ci = v([x, y], groundZ(x, y) - R.loose);
    const ARC = 8;
    let prev = -1;
    let pd: readonly [number, number] = [0, 0];
    for (let i = 0; i <= ARC; i++) {
      const ph = (i / ARC) * Math.PI;
      const d = [-su[0] * Math.cos(ph) + o[0] * Math.sin(ph), -su[1] * Math.cos(ph) + o[1] * Math.sin(ph)] as const;
      const pp = [x + R.rim * d[0], y + R.rim * d[1]] as const;
      const pi = v(pp, groundZ(pp[0], pp[1]));
      if (prev >= 0) quad(ci, prev, pi, pi, [-(d[0] + pd[0]) / 2, -(d[1] + pd[1]) / 2, 1]);
      prev = pi;
      pd = d;
    }
    const inside = Math.max(0, R.rim - HOLE_INSIDE);
    if (inside > 0) holes.push({ ax: x, ay: y, bx: x, by: y, half: inside });
  };
  // Rough walls: the broken rock face bent by the ground's own roughness law (σ(L) = σ₀ (L / L₀)^H, the kernel's
  // roughness at its fact floor), keyed to the passage and the place along it, two scales a face's height apart.
  const seed = seedOf(String(p.id ?? ""));
  const fold = (si: number, a: number, b: number, o: number) => unit(placeHash(seed, si, a, b, o)) * 2 - 1;
  const valueNoise = (si: number, x: number, y: number, o: number) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const a = fold(si, ix, iy, o) + sx * (fold(si, ix + 1, iy, o) - fold(si, ix, iy, o));
    const b = fold(si, ix, iy + 1, o) + sx * (fold(si, ix + 1, iy + 1, o) - fold(si, ix, iy + 1, o));
    return a + sy * (b - a);
  };
  // Where the face may not move: the ends of every open run (a mouth's lintel, a rounded end) and wherever an open
  // run changes width (the rock closing the step there is drawn straight).
  const fixedAt: number[] = [];
  for (let k = 0; k < pieces.length; k++) {
    const q = pieces[k]!;
    if (!q.open) continue;
    const pv = pieces[k - 1];
    const nx = pieces[k + 1];
    if (!pv || !pv.open || Math.abs(pv.half - q.half) > 0.01 * q.half) fixedAt.push(q.s0);
    if (!nx || !nx.open || Math.abs(nx.half - q.half) > 0.01 * q.half) fixedAt.push(q.s1);
  }
  /** How far the broken face stands out (+) or back (−) from the kernel's width at `sAt` metres along, height z, m. */
  const faceOff = (q: P, sideSign: number, sAt: number, z: number, faceH: number) => {
    if (!rough || !(rough.sigma_m > 0) || !(faceH > 0)) return 0;
    const l1 = Math.max(2, faceH / 3);
    const sig = (l: number) => rough.sigma_m * Math.pow(l / Math.max(1, rough.baseline_m), rough.hurst);
    const room = Math.min(1, Math.min(...fixedAt.map((f) => Math.abs(sAt - f))) / l1);
    const amp = Math.min(0.12 * q.half, sig(l1));
    const si = sideSign > 0 ? 1 : 2;
    const v = valueNoise(si, sAt / l1, z / l1, 1) * amp + valueNoise(si, sAt / (l1 / 2), z / (l1 / 2), 2) * Math.min(0.06 * q.half, sig(l1 / 2));
    return v * room;
  };
  /**
   * The fallen roof's rubble is broken rock, as rough as the faces it fell from: its top bent by the same law at the
   * scale of the blocks (a third of the passage's height), never by more than half the heap's own depth there, so a
   * bare floor stays bare and the heap never sinks below it.
   */
  const rubbleRough = (q: P, sAt: number, c: number, depth: number) => {
    if (!rough || !(rough.sigma_m > 0) || !(depth > 0)) return 0;
    const l1 = Math.max(2, q.h / 3);
    const amp = Math.min(0.5 * depth, 0.12 * q.half, rough.sigma_m * Math.pow(l1 / Math.max(1, rough.baseline_m), rough.hurst));
    return valueNoise(3, sAt / l1, (c * q.half) / l1, 3) * amp * (1 - c * c);
  };
  /**
   * An open piece drawn: its cross-sections (`section`) in slices along it, each as wide open as the roof's edge
   * leaves it (`wide`), the rim and the broken edge set on the drawn ground at every slice, the rock face bent by
   * `faceOff`, and the ground cut away over it out to a little inside the rim, so the drawn ground laps over the
   * rim's outer edge.
   */
  const sweepOpen = (q: P, la: number, lb: number, side: readonly [number, number]) => {
    const p0 = section(q, 0, 1);
    const p1 = section(q, 1, 1);
    const len = Math.hypot(q.bx - q.ax, q.by - q.ay);
    const faceH = Math.max(p0[1]!.z - p0[FOOT]!.z, p1[1]!.z - p1[FOOT]!.z);
    const step = rough && rough.sigma_m > 0 ? Math.max(2, Math.min(q.half / 2, faceH / 8)) : len;
    const z = q.zone;
    const narrow = zoned(q, q.s0, q.s1);
    // Where the roof's edge curves, slices close enough to draw the curve (an eighth of its length each).
    const curve = narrow && z ? Math.min(z.a !== null ? z.Ra : Infinity, z.b !== null ? z.Rb : Infinity) / 8 : Infinity;
    const J = Math.max(1, Math.min(64, Math.ceil(len / Math.min(step, Math.max(1, curve)))));
    const tan = q.rimAt![0].tan;
    const rows: number[][] = [];
    const secs: Pt[][] = [];
    const ks: number[] = [];
    for (let j = 0; j <= J; j++) {
      const u = j / J;
      const cx = q.ax + u * (q.bx - q.ax);
      const cy = q.ay + u * (q.by - q.ay);
      const sd = [q.sa[0] + u * (q.sb[0] - q.sa[0]), q.sa[1] + u * (q.sb[1] - q.sa[1])] as const;
      const sl = Math.hypot(sd[0], sd[1]) || 1;
      const sAt = q.s0 + u * (q.s1 - q.s0);
      const fz = q.fa + u * (q.fb - q.fa);
      const share = la + u * (lb - la);
      const lo = looseOf(q, 0) * (1 - u) + looseOf(q, 1) * u;
      const k = wide(q, sAt);
      const pts = section(q, u, k);
      secs.push(pts);
      ks.push(k);
      rows.push(
        pts.map((A) => {
          const px0 = cx + sd[0] * q.half * A.c;
          const py0 = cy + sd[1] * q.half * A.c;
          const g = groundZ(px0, py0);
          if (A.kind === "rim") return vert(px0, py0, A.z, 1, 0, q.half, 0, sd, true, fz);
          // The face bends where it is rock: not at its foot (the rubble meets it there) nor, without a loose rim, at
          // its top (the ground's cut edge is straight).
          const rockFace = A.kind === "edge" || A.kind === "wall";
          const w = rockFace ? (lo > 0 ? A.t || 1 : 4 * A.t * (1 - A.t)) : 0;
          const d = w > 0 ? faceOff(q, Math.sign(A.c), sAt, A.z, faceH) * w : 0;
          const px = px0 + (sd[0] / sl) * Math.sign(A.c) * d;
          const py = py0 + (sd[1] / sl) * Math.sign(A.c) * d;
          return vert(px, py, A.z, A.kind === "edge" ? 1 : share, q.half * A.c, q.half, g - lo - A.z, sd, true, fz);
        }),
      );
    }
    for (let j = 0; j < J; j++) {
      // Which way a face looks is read at the slice's wider end: at a mouth's tip the cut has no width, so left and right
      // are the same there and the left wall came out facing away (ground seen through it in every pit, 2 Jan 2027).
      const S = ks[j]! >= ks[j + 1]! ? secs[j]! : secs[j + 1]!;
      for (let i = 0; i + 1 < S.length; i++) {
        const [U, V] = [S[i]!, S[i + 1]!];
        // The face's normal in the cross-section, (−dz, d across): up off the rubble and the rim, in off the walls,
        // down and in off the roof's underside.
        const dc = (V.c - U.c) * q.half;
        const upright = Math.abs(dc) < 1e-9;
        const dz = upright ? (U.c < 0 ? -1 : 1) : V.z - U.z;
        quad(rows[j]![i]!, rows[j]![i + 1]!, rows[j + 1]![i + 1]!, rows[j + 1]![i]!, [side[0] * -dz, side[1] * -dz, upright ? 0 : dc]);
      }
    }
    // The ground cut away: one strip along an open piece; where the roof's edge narrows it at a mouth in this piece,
    // one half-ellipse there (`Hole.arch`) and a strip for the rest. The ground draws only the nearest few dozen
    // cuts, so a strip per slice left far openings half cut (ragged, with ground across them: RTX 4070, 15 Dec).
    const t = [(q.bx - q.ax) / (len || 1), (q.by - q.ay) / (len || 1)] as const;
    const at0 = (u: number): [number, number] => [q.ax + u * (q.bx - q.ax), q.ay + u * (q.by - q.ay)];
    let u0 = 0;
    let u1 = 1;
    const rimW = (end: 0 | 1) => Math.max(0, q.rimAt![end].rim - HOLE_INSIDE);
    if (z && z.a !== null && Math.abs(q.s0 - z.a) < 1e-6 && z.Ra > 0 && z.Ra <= len + 1e-6) {
      u0 = z.Ra / len;
      const [ex, ey] = at0(u0);
      holes.push({ ax: q.ax, ay: q.ay, bx: ex + t[0] * 0.01, by: ey + t[1] * 0.01, half: q.half, arch: rimW(0) });
    }
    if (z && z.b !== null && Math.abs(q.s1 - z.b) < 1e-6 && z.Rb > 0 && z.Rb <= len - u0 * len + 1e-6) {
      u1 = 1 - z.Rb / len;
      const [sx, sy] = at0(u1);
      holes.push({ ax: q.bx, ay: q.by, bx: sx - t[0] * 0.01, by: sy - t[1] * 0.01, half: q.half, arch: rimW(1) });
    }
    if (!narrow || !zoned(q, q.s0 + u0 * len, q.s0 + u1 * len)) {
      if (u1 - u0 > 1e-6) {
        const [ax, ay] = at0(u0);
        const [bx, by] = at0(u1);
        holes.push({ ax: ax - t[0] * 0.01, ay: ay - t[1] * 0.01, bx: bx + t[0] * 0.01, by: by + t[1] * 0.01, half: holeHalf(q) });
      }
      return;
    }
    // A roof's edge reaching past this piece (rare: a run shorter than its neighbours' pieces): a strip per slice.
    for (let j = 0; j < J; j++) {
      const k = Math.min(ks[j]!, ks[j + 1]!);
      const v0 = j / J;
      const v1 = (j + 1) / J;
      if (v1 <= u0 || v0 >= u1) continue;
      const lo = Math.min(looseOf(q, 0) * (1 - v0) + looseOf(q, 1) * v0, looseOf(q, 0) * (1 - v1) + looseOf(q, 1) * v1);
      const hh = q.half * k + Math.max(0, (lo > 0 ? lo / tan : 0) - HOLE_INSIDE);
      if (hh > 0) holes.push({ ax: q.ax + v0 * (q.bx - q.ax) - t[0] * 0.01, ay: q.ay + v0 * (q.by - q.ay) - t[1] * 0.01, bx: q.ax + v1 * (q.bx - q.ax) + t[0] * 0.01, by: q.ay + v1 * (q.by - q.ay) + t[1] * 0.01, half: hh });
    }
  };
  for (let k = 0; k < pieces.length; k++) {
    const q = pieces[k]!;
    const la = light(q.s0, q.open ? undefined : q);
    const lb = light(q.s1, q.open ? undefined : q);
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
      // Open: the cross-section swept from end to end (rim, walls, rubble), the ground cut away above it.
      sweepOpen(q, la, lb, side);
      // Round a bend in an open stretch the two strips' square ends leave a wedge of ground outside the bend (seen as a
      // thin beam across the opening: RTX 4070, 15 Dec). The walls meet in a mitre on the node's bisector, so each
      // strip runs on past the node by half · tan(bend / 2), which ends it exactly at the mitre's corner. (A disc there
      // reached back past the run's roofed ends into the roof: a flat sheet in the pits, 15 Dec.)
      const pv = pieces[k - 1];
      if (pv && pv.open) {
        const pl = Math.hypot(pv.bx - pv.ax, pv.by - pv.ay) || 1;
        const tp = [(pv.bx - pv.ax) / pl, (pv.by - pv.ay) / pl] as const;
        const cos = Math.max(-1, Math.min(1, tp[0] * t[0] + tp[1] * t[1]));
        const tanHalf = Math.sqrt((1 - cos) / (1 + cos));
        // Where the roof's arched edge narrows the run, no further than that half ellipse is long.
        const along = (w: P) => (w.zone ? Math.min(w.zone.a !== null ? w.zone.Ra : Infinity, w.zone.b !== null ? w.zone.Rb : Infinity) : Infinity);
        const hA = pv.half * wide(pv, pv.s1) + Math.max(0, (pv.rimAt![1].rim ?? 0) - HOLE_INSIDE);
        const hB = q.half * wide(q, q.s0) + Math.max(0, (q.rimAt![0].rim ?? 0) - HOLE_INSIDE);
        const eA = Math.min(hA * tanHalf, dl, along(q));
        const eB = Math.min(hB * tanHalf, pl, along(pv));
        if (eA > 1e-3) holes.push({ ax: q.ax, ay: q.ay, bx: q.ax + tp[0] * eA, by: q.ay + tp[1] * eA, half: hA });
        if (eB > 1e-3) holes.push({ ax: q.ax, ay: q.ay, bx: q.ax - t[0] * eB, by: q.ay - t[1] * eB, half: hB });
      }
    }
    // Where a passage ends, a wall closes the cross-section (the whole arch at a blind end); where open meets roofed
    // the opening has narrowed to nothing under the roof's arched edge, and only its rim runs on round the tip.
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
        } else if (groundZ(...offAt(q, end, 0)) - z0 > WALL_ABOVE) {
          // An open run that ends with the passage below the ground: the cut ends round, its half cross-section
          // turned about the end.
          roundEnd(q, end, sh, t);
        } else {
          // A floor that has come up to the ground (a mouth where the passage meets daylight): closed where the
          // ground beside it stands higher.
          const a = at(q, end, -1, z0, sh);
          const b = at(q, end, 1, z0, sh);
          const tb = top(q, end, 1);
          const ta = top(q, end, -1);
          if (tb > z0 + 0.05 || ta > z0 + 0.05) quad(a, b, at(q, end, 1, Math.max(z0, tb), 1), at(q, end, -1, Math.max(z0, ta), 1), face);
        }
      } else if (q.open && !nb.open) {
        tipRim(q, end, t);
      }
      // Where the passage changes width at a joint, the rock between the two cross-sections, seen from the wider
      // piece (else a slit in the walls that shows the ground beyond). Up to the ground beside an open piece, all
      // round the arch between two roofed ones. Not at a mouth: there the open run's own passage tapers to the
      // roofed one's under the roof's edge (`tube`).
      const meets = end === 1 && nb && q.open === nb.open && Math.hypot(nb.ax - q.bx, nb.ay - q.by) < 0.5;
      if (meets && !q.open && (nb.half !== q.half || nb.h !== q.h)) {
        const pt = (w: P, e: number) => {
          const [c, u] = ARCH[e % ARCH.length]!;
          return at(w, w === q ? 1 : 0, c, z0 + u * w.h, sh);
        };
        // The floor (edge 0) runs on; each other edge's step faces the piece that stands out there, by its width up
        // the sides and its height over the roof.
        for (let e = 1; e < ARCH.length; e++) {
          const upright = ARCH[e]![0] === ARCH[(e + 1) % ARCH.length]![0];
          const out = upright ? nb.half - q.half : nb.h - q.h || nb.half - q.half;
          if (out !== 0) quad(pt(q, e), pt(q, e + 1), pt(nb, e + 1), pt(nb, e), out > 0 ? [t[0], t[1], 0] : [-t[0], -t[1], 0]);
        }
      }
      if (meets && q.open && Math.abs(nb.half - q.half) > 0.01 * q.half) {
        const W = nb.half > q.half ? nb : q;
        const we = W === nb ? 0 : 1;
        const lo = Math.min(nb.half, q.half) / W.half;
        const wf: [number, number, number] = W === nb ? [t[0], t[1], 0] : [-t[0], -t[1], 0];
        // Where the roof's edge narrows the opening at the joint, the step lies under the roof, as beside a roofed piece.
        const sJ = we === 0 ? W.s0 : W.s1;
        const Wopen = W.open && wide(W, sJ) >= 1;
        for (const c of [-1, 1]) {
          const zt = (cc: number) => (Wopen ? Math.max(z0, top(W, we, cc)) : z0 + ARCH[2]![1] * W.h);
          quad(at(W, we, c * lo, z0, sh), at(W, we, c, z0, sh), at(W, we, c, zt(c), Wopen ? 1 : sh), at(W, we, c * lo, zt(c * lo), Wopen ? 1 : sh), wf);
          // Both open with a slumped rim: the narrower rim's slope carried round to the wider one's.
          const N = W === nb ? q : nb;
          const ne = W === nb ? 1 : 0;
          if (Wopen && N.open && looseOf(W, we) > 0 && N.rimAt) {
            const wo = 1 + W.rimAt![we].rim / W.half;
            const no = lo + N.rimAt[ne as 0 | 1].rim / W.half;
            quad(at(W, we, c * lo, zt(c * lo), 1), at(W, we, c, zt(c), 1), at(W, we, c * wo, groundZ(...offAt(W, we, c * wo)), 1, true), at(W, we, c * no, groundZ(...offAt(W, we, c * no)), 1, true), [0, 0, 1]);
          }
        }
      }
    }
  }
  /**
   * A piece as the walk reads it. Where the roof's edge narrows an opening, the piece is cut in short lengths, each
   * open only as wide as the narrower end of it is, with the roof standing over the full width beside it, so feet on
   * the ground over the roof's edge stay up and feet under it walk the passage's floor.
   */
  const walkPieces = (q: P): Piece[] => {
    const base = { ax: q.ax, ay: q.ay, bx: q.bx, by: q.by, half: q.half, fa: q.fa, fb: q.fb, h: q.h, open: q.open };
    if (!q.open || !q.heap) return [base];
    if (!zoned(q, q.s0, q.s1)) return [{ ...base, loose: q.loose, rim: q.rim, heap: q.heap }];
    const N = 8;
    const out: Piece[] = [];
    const lerp = (a: number, b: number, u: number) => a + u * (b - a);
    const heapAtU = (u: number): Heap => ({ e: lerp(q.heap!.a.e, q.heap!.b.e, u), cap: lerp(q.heap!.a.cap, q.heap!.b.cap, u), taper: lerp(q.heap!.a.taper, q.heap!.b.taper, u) });
    for (let i = 0; i < N; i++) {
      const [u0, u1] = [i / N, (i + 1) / N];
      const seg = { ax: lerp(q.ax, q.bx, u0), ay: lerp(q.ay, q.by, u0), bx: lerp(q.ax, q.bx, u1), by: lerp(q.ay, q.by, u1), fa: lerp(q.fa, q.fb, u0), fb: lerp(q.fa, q.fb, u1), h: q.h };
      const k = Math.min(wide(q, lerp(q.s0, q.s1, u0)), wide(q, lerp(q.s0, q.s1, u1)));
      if (k < 1) out.push({ ...seg, half: q.half, open: false });
      if (k > 0.01) out.push({ ...seg, half: q.half * k, open: true, loose: q.loose, rim: q.rim, heap: { tan: q.heap.tan, a: heapAtU(u0), b: heapAtU(u1) } });
    }
    return out;
  };
  let voids: Hollow[] | null = null;
  const faceBend = (q: P) => (rough && rough.sigma_m > 0 ? 0.18 * q.half : undefined);
  /** The passage's inside in convex pieces: under its roof, and open to the sky above the rubble. */
  const hollows = (): Hollow[] => {
    if (voids) return voids;
    voids = [];
    const lerp = (a: number, b: number, u: number) => a + u * (b - a);
    for (const q of pieces) {
      const pt = (u: number, c: number, z: number): P3 => [lerp(q.ax, q.bx, u) + lerp(q.sa[0], q.sb[0], u) * q.half * c, lerp(q.ay, q.by, u) + lerp(q.sa[1], q.sb[1], u) * q.half * c, lerp(q.fa, q.fb, u) + z];
      /** The stretch u0 to u1 whose cross-section is `at` (across, up), in order round it. */
      const stretch = (u0: number, u1: number, at: (u: number) => (readonly [number, number])[], lap?: number): Hollow => {
        const [A, B] = [at(u0).map(([c, z]) => pt(u0, c, z)), at(u1).map(([c, z]) => pt(u1, c, z))];
        const faces: HollowFace[] = [{ ring: A, seam: q.open || u0 > 0 || q !== pieces[0] }, { ring: B, seam: q.open || u1 < 1 || q !== pieces[pieces.length - 1] }];
        A.forEach((a, e) => {
          const n = (e + 1) % A.length;
          faces.push({ ring: [a, A[n]!, B[n]!, B[e]!], lap: e % 2 ? lap : undefined });
        });
        return hollowOf(faces);
      };
      const arch = (u: number) => {
        const T = tube(q, lerp(q.s0, q.s1, u));
        return ARCH.map(([c, z]) => [c * T.w, z * T.h] as const);
      };
      if (!q.open || !q.heap) {
        voids.push(stretch(0, 1, arch));
        continue;
      }
      // Over the rubble: its top is the lowest of four flat sheets, so what is above it is what is above any of them.
      const { a, b, tan } = q.heap;
      const sheets = [(h: Heap) => [h.cap, h.cap], (h: Heap) => [h.taper, h.taper], (h: Heap) => [h.e, h.e + 2 * q.half * tan], (h: Heap) => [h.e + 2 * q.half * tan, h.e]];
      const bare = Math.max(heapAt(a, tan, q.half, 0), heapAt(b, tan, q.half, 0)) <= 0;
      const N = zoned(q, q.s0, q.s1) ? 8 : 1;
      for (let i = 0; i < N; i++) {
        const [u0, u1] = [i / N, (i + 1) / N];
        const k = Math.min(wide(q, lerp(q.s0, q.s1, u0)), wide(q, lerp(q.s0, q.s1, u1)));
        const up = Math.max(groundZ(q.ax, q.ay) - q.fa, groundZ(q.bx, q.by) - q.fb, q.h) + 4 * q.half;
        const sky = (): (readonly [number, number])[] => [[-k, 0], [k, 0], [k, up], [-k, up]];
        for (const h of [stretch(u0, u1, arch), ...(k > 0.01 ? [stretch(u0, u1, sky, faceBend(q))] : [])]) {
          if (bare) voids.push(h);
          else for (const f of sheets) voids.push(above(h, [pt(u0, -1, lerp(f(a)[0]!, f(b)[0]!, u0)), pt(u0, 1, lerp(f(a)[1]!, f(b)[1]!, u0)), pt(u1, 1, lerp(f(a)[1]!, f(b)[1]!, u1)), pt(u1, -1, lerp(f(a)[0]!, f(b)[0]!, u1))]));
        }
      }
    }
    // A cut that ends round: the half circle beyond its end.
    for (const { x, y, o, su, half, floor, heap, tan } of rounds) {
      const TURN = 10;
      const rubble = Math.max(0, Math.min(heap.cap, heap.taper, heap.e + half * tan));
      const top_ = groundZ(x, y) + 4 * half;
      const ring = (z: number) => Array.from({ length: TURN + 1 }, (_, j): P3 => {
        const th = (j / TURN - 0.5) * Math.PI;
        return [x + (o[0] * Math.cos(th) + su[0] * Math.sin(th)) * half, y + (o[1] * Math.cos(th) + su[1] * Math.sin(th)) * half, z];
      });
      const [lo, hi] = [ring(floor + rubble), ring(top_)];
      voids.push(hollowOf([{ ring: lo }, { ring: hi }, { ring: [lo[0]!, lo[TURN]!, hi[TURN]!, hi[0]!], seam: true }, ...lo.slice(1).map((p, j) => ({ ring: [lo[j]!, p, hi[j + 1]!, hi[j]!] }))]));
    }
    return voids;
  };
  const positions = new Float32Array(pos);
  const kernel_z = new Float32Array(pos.length / 3);
  for (let i = 0; i < kernel_z.length; i++) kernel_z[i] = positions[i * 3 + 2]!;
  const albedo = new Float32Array(alb);
  return finished({
    id: String(p.id ?? ""),
    kind: String(p.kind ?? "cave"),
    holes,
    pieces: [...pieces.flatMap(walkPieces), ...extra],
    line: nodes.map((q, i) => {
      const sg = segs[Math.min(i, segs.length - 1)]!;
      const w = Math.max(0.5, Number(sg.width_m ?? 1));
      return { x: nx(i), y: ny(i), floor_m: Number(q.floor_m ?? 0) + lift, half_m: w / 2, high_m: Math.max(0.5, Number(sg.height_m ?? w * 0.6)) };
    }),
    ...(dug ? { dug } : {}),
    hollows,
    mesh: welded({ key: `solid:${p.id ?? out_key++}`, positions, albedo, chart: new Float32Array(albedo.length).fill(0.35), kernel_z, cave: new Float32Array(cav), caveSide: new Float32Array(cside), indices: new Uint32Array(idx), layer: 0, ground: new Float32Array(gnd), pin: new Float32Array(fol) }, (i) => cside[i * 3 + 2] === 2),
  });
}

/** A solid with its triangles sorted: those wholly open to the sky go to the ground's own material, the rest stay under the roof. */
export function finished(s: Omit<GroundSolid, "mesh" | "open"> & { mesh: HollowMesh & { key: string; layer: number } }): GroundSolid {
  const { positions, albedo, cave, caveSide, ground, pin, indices } = s.mesh;
  const remap = new Map<number, number>();
  const oPos: number[] = [];
  const oAlb: number[] = [];
  const oIdx: number[] = [];
  const oGnd: number[] = [];
  const oPin: number[] = [];
  const oUnder: number[] = [];
  const inside: number[] = [];
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [indices[t]!, indices[t + 1]!, indices[t + 2]!];
    if (caveSide[a * 3 + 2] !== 1 || caveSide[b * 3 + 2] !== 1 || caveSide[c * 3 + 2] !== 1) {
      inside.push(a, b, c);
      continue;
    }
    for (const v of [a, b, c]) {
      let o = remap.get(v);
      if (o === undefined) {
        o = oPos.length / 3;
        remap.set(v, o);
        oPos.push(positions[v * 3]!, positions[v * 3 + 1]!, positions[v * 3 + 2]!);
        oAlb.push(albedo[v * 3]!, albedo[v * 3 + 1]!, albedo[v * 3 + 2]!);
        oGnd.push(ground?.[v] ?? 0);
        oPin.push(pin?.[v] ?? 0);
        oUnder.push(1, cave[v * 4 + 3]!);
      }
      oIdx.push(o);
    }
  }
  // How much of the sky a dug shaft's walls still see is worked out (ground-dug.ts); a fallen roof's pit is as before.
  return { ...s, ...(oIdx.length ? { open: { positions: new Float32Array(oPos), albedo: new Float32Array(oAlb), indices: new Uint32Array(oIdx), inside: new Uint32Array(inside), ground: new Float32Array(oGnd), pin: new Float32Array(oPin), ...(s.dug ? { under: new Float32Array(oUnder) } : {}) } } : {}) };
}
let out_key = 0;

/**
 * Rock drawn in the ground's own material (gpu-standing.ts) from several solids as one mesh: standing rock with its
 * ground structure per vertex, and open cuts' faces (structure -1 until the baked ground's recipe refines it, 0 drawn
 * meanwhile).
 */
export function groundMaterialMesh(parts: readonly { positions: Float32Array; indices: Uint32Array; albedo: Float32Array; kind?: Float32Array; under?: Float32Array; ground?: Float32Array; pin?: Float32Array }[]): { positions: Float32Array; indices: Uint32Array; albedo: Float32Array; kind: Float32Array; under: Float32Array; ground: Float32Array; pin: Float32Array } | null {
  const nv = parts.reduce((a, m) => a + m.positions.length / 3, 0);
  const ni = parts.reduce((a, m) => a + m.indices.length, 0);
  if (!ni) return null;
  const positions = new Float32Array(nv * 3);
  const albedo = new Float32Array(nv * 3);
  const kind = new Float32Array(nv).fill(-1);
  const under = new Float32Array(nv * 2).fill(1);
  const ground = new Float32Array(nv);
  const pin = new Float32Array(nv);
  const indices = new Uint32Array(ni);
  let v = 0;
  let i = 0;
  for (const m of parts) {
    positions.set(m.positions, v * 3);
    albedo.set(m.albedo, v * 3);
    if (m.kind) kind.set(m.kind, v);
    if (m.under) under.set(m.under, v * 2);
    if (m.ground && m.pin) (ground.set(m.ground, v), pin.set(m.pin, v));
    for (let k = 0; k < m.indices.length; k++) indices[i + k] = m.indices[k]! + v;
    v += m.positions.length / 3;
    i += m.indices.length;
  }
  return { positions, indices, albedo, kind, under, ground, pin };
}

/** Every solid's holes, nearest the eye first, at most `max`. */
export function holesNear(solids: readonly { holes: readonly Hole[] }[], x: number, y: number, max: number): Hole[] {
  const all = solids.flatMap((s) => s.holes);
  const d = (h: Hole) => {
    if (h.ax === h.bx && h.ay === h.by) return Math.hypot(x - h.ax, y - h.ay);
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
