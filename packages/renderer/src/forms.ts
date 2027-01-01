// MG1: the plain whole shape of a megastructure, for every view. The kernel works each one out as a list of parts in
// metres (`built_forms`, crates/sse-nav/src/forms.rs): a cable, a band, panels on a ring, a sheet. This turns the
// parts into surfaces and lines round their host, in the drawing's units; the views only place them. Pure sums: the
// GPU half is gpu-forms.ts, Wireframe draws the same faces and lines through wire-look.ts, and a 2D picture draws the
// lines.
//
// Everything is drawn at its true size and place. A cable a metre wide could not be seen from anywhere the whole of it
// can, so it is widened to `MIN_PX` on screen and no further; the views say so in their notes.
import type { FormDock, FormPart } from "../../ui-contract/src/index.ts";
import type { Vec3 } from "./frames.ts";

export type { FormPart };

/** A structure to draw, where the view has put its host. */
export interface FormDraw {
  id: string;
  parts: readonly FormPart[];
  /** From the eye to its host's middle, in the drawing's units. */
  rel: Vec3;
  /** The drawing's units in a metre, here. */
  per_m: number;
  /** The host's own axes: x to longitude 0, z its pole. */
  axes: readonly [Vec3, Vec3, Vec3];
  /** The way from the host to its star (a ring round a star: not used). */
  star: Vec3;
  /** It faces what it goes round: a cable on a locked moon leans that way instead of to a longitude. */
  hostward?: Vec3 | undefined;
  /** Seconds since the campaign's epoch: what turns has turned this far. */
  t_s: number;
  /** An angle on the screen one pixel across, radians. */
  pixel: number;
  colour: string;
  selected?: boolean;
}

/** A surface in the drawing's units from the host's middle. */
export interface FormMesh {
  key: string;
  what: "cable" | "band" | "wall" | "panel" | "mirror" | "shade" | "plate" | "ground" | "ball" | "jet";
  positions: Float32Array;
  normals: Float32Array;
  /** Along and across the surface, 0 to 1. */
  uv: Float32Array;
  index: Uint32Array;
  lines: Vec3[][];
}

/** The first thing that goes round a world: how far out it is, and how far it is drawn, in metres of the ball. */
export type FirstRound = { r_m: number; drawn_m: number };

/** A distance from a world's middle as such a chart draws it. */
export function logHeight(radius_m: number, first?: FirstRound | null): (r_m: number) => number {
  const rate = first && first.r_m > radius_m && first.drawn_m > radius_m ? (first.drawn_m - radius_m) / Math.log(first.r_m / radius_m) : radius_m;
  return (r) => (r > radius_m ? radius_m + rate * Math.log(r / radius_m) : r);
}

/**
 * A structure's heights where the chart draws distances as a logarithm: from the ground, drawn at its world's own size,
 * out to the first thing that goes round it (`first`: how far that is, and how far it is drawn, in metres of the ball),
 * so a cable that ends short of the Moon is drawn ending short of the Moon. With nothing going round it, a height of
 * e radii is drawn one radius up. Widths stay as they are, and a ring keeps its true shape.
 */
export function onLogScale(parts: readonly FormPart[], radius_m: number, first?: FirstRound | null): FormPart[] {
  const at = logHeight(radius_m, first);
  return parts.map((p) => {
    if (p.shape === "cable") return { ...p, to_m: at(p.to_m), balance_m: at(p.balance_m), from_m: at(p.from_m) };
    if (p.shape === "ball") return { ...p, orbit_m: at(p.orbit_m) };
    if (p.shape !== "sheet") return p;
    const d = Math.hypot(p.along_m, p.side_m);
    const k = d > 0 ? at(d) / d : 1;
    return { ...p, along_m: p.along_m * k, side_m: p.side_m * k };
  });
}

/** How far out from its host's middle a part stands, metres. */
export function standsAt(p: FormPart): number {
  if (p.shape === "cable") return p.to_m;
  if (p.shape === "sheet") return Math.hypot(p.along_m, p.side_m);
  return p.shape === "ball" ? p.orbit_m : p.shape === "engine" ? p.at_m : p.radius_m;
}

/** An engine by its star, where the star is drawn bigger than the distances round it are: as many of its star's radii
 * off as it is. `over` is the ball's scale over the distances' own. */
export function byItsStar(parts: readonly FormPart[], over: number): FormPart[] {
  return parts.map((p) => (p.shape === "engine" ? { ...p, at_m: p.at_m * over, radius_m: p.radius_m * over, length_m: p.length_m * over } : p));
}

/** How narrow a part may be drawn, pixels. */
export const MIN_PX = 1.4;

const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mul = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Vec3): Vec3 => (len(a) > 0 ? mul(a, 1 / len(a)) : [0, 0, 1]);

/** Any two directions square to `n`, the first as near "up" as it can be. */
export function squareTo(n: Vec3, up: Vec3 = [0, 0, 1]): [Vec3, Vec3] {
  const side = cross(up, n);
  const u = len(side) > 1e-6 ? unit(side) : unit(cross([1, 0, 0], n));
  return [u, cross(n, u)];
}

/** Where a spinning ring's zero has got to, radians. */
export function turned(turn_s: number, t_s: number): number {
  return turn_s > 0 ? ((((t_s / turn_s) % 1) + 1) % 1) * 2 * Math.PI : 0;
}

/** The way a cable leaves the ground. */
export function cableWay(p: Extract<FormPart, { shape: "cable" }>, f: Pick<FormDraw, "axes" | "hostward">): Vec3 {
  if (f.hostward) return unit(f.hostward);
  const a = (p.lon_deg * Math.PI) / 180;
  return unit(add(mul(f.axes[0], Math.cos(a)), f.axes[1], Math.sin(a)));
}

/** A cable's width at a height, over its width at the ground: its section grows so that every metre is pulled alike. */
export function cableSwell(p: Extract<FormPart, { shape: "cable" }>, r_m: number): number {
  const pull = (r: number) => p.from_m / r + (p.from_m * r * r) / (2 * p.balance_m ** 3);
  const all = pull(p.from_m) - pull(p.balance_m);
  const share = all > 0 ? (pull(p.from_m) - pull(r_m)) / all : 0;
  return Math.sqrt(p.taper ** Math.max(0, share));
}

/** Where a sheet's middle is from the host's, metres, and the way its lit face looks. */
export function sheetPlace(p: Extract<FormPart, { shape: "sheet" }>, star: Vec3): { at: Vec3; faces: Vec3 } {
  const s = unit(star);
  const [u, v] = squareTo(s);
  const a = (p.round_deg * Math.PI) / 180;
  const side = add(mul(u, Math.cos(a)), v, Math.sin(a));
  const at = add(mul(s, p.along_m), side, p.side_m);
  // A shade squares up to its star; a mirror splits the angle between its star and its world.
  return { at, faces: p.mirror ? unit(add(s, unit(mul(at, -1)))) : s };
}

function mesh(key: string, what: FormMesh["what"], rows: number, cols: number, at: (i: number, j: number) => { p: Vec3; n: Vec3; uv: [number, number] }, lines: Vec3[][]): FormMesh {
  const n = (rows + 1) * (cols + 1);
  const positions = new Float32Array(n * 3);
  const normals = new Float32Array(n * 3);
  const uv = new Float32Array(n * 2);
  const index = new Uint32Array(rows * cols * 6);
  let k = 0;
  for (let i = 0; i <= rows; i++)
    for (let j = 0; j <= cols; j++, k++) {
      const q = at(i, j);
      positions.set(q.p, k * 3);
      normals.set(q.n, k * 3);
      uv.set(q.uv, k * 2);
    }
  k = 0;
  for (let i = 0; i < rows; i++)
    for (let j = 0; j < cols; j++) {
      const a = i * (cols + 1) + j;
      const b = a + cols + 1;
      index.set([a, b, a + 1, a + 1, b, b + 1], k);
      k += 6;
    }
  return { key, what, positions, normals, uv, index, lines };
}

/** A strip of a drum round `z`: from `a0` over `arc` radians, `lo` to `hi` along the axis, facing in. */
function drum(key: string, what: FormMesh["what"], axes: FormDraw["axes"], r: number, lo: number, hi: number, a0: number, arc: number, seg: number, across: number): FormMesh {
  const [x, y, z] = axes;
  const out = (a: number): Vec3 => add(mul(x, Math.cos(a)), y, Math.sin(a));
  const pt = (a: number, h: number): Vec3 => add(mul(out(a), r), z, h);
  const ring = (h: number, n: number) => Array.from({ length: n + 1 }, (_, i) => pt(a0 + (arc * i) / n, h));
  const whole = arc >= 2 * Math.PI - 1e-9;
  const n = Math.min(seg, whole ? 128 : 8);
  const lines = [ring(lo, n), ring(hi, n)];
  // Spokes across it: eight round a whole ring, the two ends of a piece.
  for (let i = 0; i <= (whole ? 31 : 1); i++) {
    const a = a0 + (whole ? (arc * i) / 32 : arc * i);
    lines.push([pt(a, lo), pt(a, hi)]);
  }
  return mesh(key, what, seg, across, (i, j) => {
    const a = a0 + (arc * i) / seg;
    return { p: pt(a, lo + ((hi - lo) * j) / across), n: mul(out(a), -1), uv: [i / seg, j / across] };
  }, lines);
}

/** A round sheet at `at` facing `n`. */
function disc(key: string, what: FormMesh["what"], at: Vec3, n: Vec3, r: number): FormMesh {
  const [u, v] = squareTo(n);
  const SEG = 288;
  const RINGS = 6;
  const pt = (k: number, i: number): Vec3 => {
    const a = (2 * Math.PI * i) / SEG;
    return add(add(at, u, r * k * Math.cos(a)), v, r * k * Math.sin(a));
  };
  const lines: Vec3[][] = [1, 0.5].map((k) => Array.from({ length: SEG / 4 + 1 }, (_, i) => pt(k, i * 4)));
  for (let i = 0; i < 6; i++) lines.push([at, pt(1, (i * SEG) / 6)]);
  return mesh(key, what, RINGS, SEG, (i, j) => ({ p: pt(i / RINGS, j), n, uv: [i / RINGS, j / SEG] }), lines);
}

/** A number from 0 to 1 that is always the same for the same `i`. */
const lot = (i: number, k = 0): number => {
  const x = Math.sin(i * 127.1 + k * 311.7 + 1.7) * 43758.5453;
  return x - Math.floor(x);
};

let geodesic: Vec3[][] | null = null;
/** The faces of a ball made of flat plates: an icosahedron's, each cut into four three times. */
function plates(): Vec3[][] {
  if (geodesic) return geodesic;
  const g = (1 + Math.sqrt(5)) / 2;
  const v = ([[-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]] as Vec3[]).map(unit);
  const f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  let t: Vec3[][] = f.map((x) => x.map((i) => v[i]!));
  for (let n = 0; n < 3; n++)
    t = t.flatMap(([a, b, c]) => {
      const [ab, bc, ca] = [unit(add(a!, b!)), unit(add(b!, c!)), unit(add(c!, a!))];
      return [[a!, ab, ca], [ab, b!, bc], [ca, bc, c!], [ab, bc, ca]];
    });
  return (geodesic = t);
}

/** Many flat pieces, each a fan of its own corners facing `n`, as one surface. */
function pieces(key: string, what: FormMesh["what"], all: { at: Vec3[]; n: Vec3 }[]): FormMesh {
  const positions: number[] = [];
  const normals: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  all.forEach(({ at, n }, i) => {
    const o = positions.length / 3;
    for (const q of at) (positions.push(...q), normals.push(...n), uv.push(lot(i, 3), lot(i, 4)));
    for (let j = 1; j + 1 < at.length; j++) index.push(o, o + j, o + j + 1);
  });
  return { key, what, positions: new Float32Array(positions), normals: new Float32Array(normals), uv: new Float32Array(uv), index: new Uint32Array(index), lines: all.map(({ at }) => [...at, at[0]!]) };
}

/** How many collectors stand for a swarm of more than anyone could draw. */
export const SWARM = 1800;

/** The plates of a shell that stand still, a radius of one. */
function fixedPlates(p: Extract<FormPart, { shape: "shell" }>): { at: Vec3[]; mid: Vec3 }[] {
  return plates().filter((_, i) => p.cover >= 1 || lot(i) < p.cover).map((t) => {
    const mid = unit(add(add(t[0]!, t[1]!), t[2]!));
    return { at: t.map((q) => add(q, add(mid, q, -1), 0.045)), mid };
  });
}

let onPlates: { key: string; at: { at: Vec3; mid: Vec3 } | null } | null = null;
/**
 * A place on the equator of a shell of plates, well inside one: a radius of one. The plates are flat, so it stands a
 * little nearer the middle than the ball they make, which is farther than its whole strip of ground is wide. `mid` is
 * the way its plate faces, outward.
 */
export function onItsPlates(p: Extract<FormPart, { shape: "shell" }>): { at: Vec3; mid: Vec3 } | null {
  // The same for every shell as full and made the same; asked again at each moment of the clock.
  const key = `${p.made} ${p.cover}`;
  if (onPlates?.key === key) return onPlates.at;
  let best: { at: Vec3; mid: Vec3; clear: number } | null = null;
  for (const { at: [a, b, c], mid } of fixedPlates(p)) {
    if (Math.abs(mid[2]) > 0.2) continue;
    for (let i = 0; i < 360; i++) {
      const out: Vec3 = [Math.cos((i * Math.PI) / 180), Math.sin((i * Math.PI) / 180), 0];
      if (dot(out, mid) < 0.98) continue;
      const q = mul(out, dot(a!, mid) / dot(out, mid));
      // How far in from the nearest edge.
      const clear = Math.min(...[[a!, b!], [b!, c!], [c!, a!]].map(([u, v]) => {
        const along = unit(add(v!, u!, -1));
        const d = add(q, u!, -1);
        const side = add(d, along, -dot(d, along));
        const inward = add(mid, u!, -1);
        return Math.sign(dot(side, inward)) * len(side);
      }));
      if (clear > 0 && clear > (best?.clear ?? 0) + 1e-9) best = { at: q, mid, clear };
    }
  }
  onPlates = { key, at: best };
  return onPlates.at;
}

/** A shell round its host: plates with their seams, as many as are fixed; collectors, each on its own way round. */
function shell(key: string, p: Extract<FormPart, { shape: "shell" }>, f: FormDraw): FormMesh {
  const r = p.radius_m * f.per_m;
  const zero = turned(p.turn_s, f.t_s);
  if (p.made !== "swarm") {
    // Ground goes right round without a break; what only stands there is made of plates.
    if (p.made === "ground") return turnedOn(key, "ground", [0, 0, 0], f.axes[2], Array.from({ length: 129 }, (_, i) => [-r * Math.cos((Math.PI * i) / 128), r * Math.sin((Math.PI * i) / 128)] as const), 256);
    return pieces(key, "plate", fixedPlates(p).map(({ at, mid }) => ({ at: at.map((q) => mul(q, r)), n: mul(mid, -1) })));
  }
  // Each its own way round, tipped its own way, the number of them standing for the share they fill.
  const half = Math.sqrt((4 * Math.PI * Math.max(p.cover, 1e-4)) / SWARM) / 2;
  const [x, y, z] = f.axes;
  return pieces(key, "plate", Array.from({ length: SWARM }, (_, i) => {
    const tip = Math.acos(1 - 2 * lot(i, 1));
    const node = 2 * Math.PI * lot(i, 2);
    const a = 2 * Math.PI * lot(i) + zero;
    const e1 = add(mul(x, Math.cos(node)), y, Math.sin(node));
    const e2 = add(mul(add(mul(x, -Math.sin(node)), y, Math.cos(node)), Math.cos(tip)), z, Math.sin(tip));
    const out = add(mul(e1, Math.cos(a)), e2, Math.sin(a));
    // A little nearer or farther each, so that none meet.
    const at = mul(out, r * (0.97 + 0.06 * lot(i, 5)));
    const [u, w] = squareTo(out, f.axes[2]);
    const h = Math.max(half * r, len(add(f.rel, at)) * f.pixel * 0.5);
    return { at: ([[1, 0], [0, 1], [-1, 0], [0, -1]] as const).map(([i1, j1]) => add(add(at, u, h * 1.414 * i1), w, h * 1.414 * j1)), n: mul(out, -1) };
  }));
}

/** A surface of revolution about `z` from its outline: how far along, how wide, at each step. */
function turnedOn(key: string, what: FormMesh["what"], base: Vec3, z: Vec3, outline: readonly (readonly [number, number])[], seg: number, inward = false): FormMesh {
  const [x, y] = squareTo(z, [1, 0, 0]);
  const pt = (i: number, a: number): Vec3 => add(add(base, z, outline[i]![0]), add(mul(x, Math.cos(a)), y, Math.sin(a)), outline[i]![1]);
  const lines: Vec3[][] = [];
  const every = Math.max(1, Math.round((outline.length - 1) / 6));
  for (let i = 0; i < outline.length; i += every) if (outline[i]![1] > 0) lines.push(Array.from({ length: 49 }, (_, k) => pt(i, (2 * Math.PI * k) / 48)));
  for (let k = 0; k < 8; k++) lines.push(outline.map((_, i) => pt(i, (2 * Math.PI * k) / 8)));
  return mesh(key, what, outline.length - 1, seg, (i, j) => {
    const a = (2 * Math.PI * j) / seg;
    const [p0, p1] = [outline[Math.max(0, i - 1)]!, outline[Math.min(outline.length - 1, i + 1)]!];
    const [dz, dr] = [p1[0] - p0[0], p1[1] - p0[1]];
    const n = unit(add(mul(z, -dr), add(mul(x, Math.cos(a)), y, Math.sin(a)), dz));
    return { p: pt(i, a), n: inward ? mul(n, -1) : n, uv: [i / (outline.length - 1), j / seg] };
  }, lines);
}

/** Where a host's equator crosses the plane the system is drawn in: the zero of what goes round it by itself (sse-nav docks.rs `node`). */
export const equatorNode = (z: Vec3): Vec3 => (Math.hypot(z[0], z[1]) > 1e-9 ? unit([-z[1], z[0], 0]) : [1, 0, 0]);

/** Where a ball on its way round its host is now, metres from the host's middle. It does not turn with the ground. */
export function ballPlace(p: Extract<FormPart, { shape: "ball" }>, f: Pick<FormDraw, "axes" | "t_s">): Vec3 {
  const a = turned(p.turn_s, f.t_s);
  const x = equatorNode(f.axes[2]);
  return add(mul(x, p.orbit_m * Math.cos(a)), cross(f.axes[2], x), p.orbit_m * Math.sin(a));
}

/** A way given in a host's own axes, as drawn. */
const inAxes = (v: readonly [number, number, number], [x, y, z]: FormDraw["axes"]): Vec3 => unit(add(add(mul(x, v[0]), y, v[1]), z, v[2]));

/** Where a dock is now, from its host's middle in the drawing's units (sse-nav docks.rs `Place::of`); `at` is a height as
 * its cable is drawn. One let into a hull (`off_m`) stands off its middle: away from the host, along the way and north. */
export function dockPlace(d: Pick<FormDock, "at_m" | "way" | "turn_s" | "off_m">, f: Pick<FormDraw, "axes" | "hostward" | "t_s" | "per_m">, at: (r_m: number) => number = (r) => r): Vec3 {
  const [x, y, z] = f.axes;
  const r = at(d.at_m) * f.per_m;
  if (d.way.on === "ground") {
    const a = (d.way.lon_deg * Math.PI) / 180;
    return mul(f.hostward ? unit(f.hostward) : unit(add(mul(x, Math.cos(a)), y, Math.sin(a))), r);
  }
  if (d.way.on === "axis") {
    const [way, a] = [inAxes(d.way.along, f.axes), (d.way.from_deg * Math.PI) / 180];
    return add(mul(way, r * Math.cos(a)), equatorNode(way), r * Math.sin(a));
  }
  const [n, a] = [equatorNode(z), turned(d.turn_s, f.t_s)];
  const out = add(mul(n, Math.cos(a)), cross(z, n), Math.sin(a));
  const [away, along, north] = d.off_m ?? [0, 0, 0];
  return add(add(mul(out, r + away * f.per_m), cross(z, out), along * f.per_m), z, north * f.per_m);
}

/** A structure's surfaces. `eye` turns a cable's ribbon to face whoever looks. */
export function formMeshes(f: FormDraw): FormMesh[] {
  const out: FormMesh[] = [];
  const k = f.per_m;
  const least = (at: Vec3) => len(add(f.rel, at)) * f.pixel * MIN_PX;
  for (const p of f.parts) {
    const key = `${f.id}/${p.id}`;
    if (p.shape === "cable") {
      const way = cableWay(p, f);
      const N = 96;
      const at = (i: number) => {
        // More of its rows near the ground, where it is looked at from close.
        const r = p.from_m + (p.to_m - p.from_m) * (i / N) ** 2;
        const c = mul(way, r * k);
        const eye = add(f.rel, c);
        const side = unit(cross(way, eye));
        return { c, side, half: Math.max(p.width_m * cableSwell(p, r) * k, least(c)) / 2, n: unit(mul(eye, -1)) };
      };
      out.push(mesh(key, "cable", N, 1, (i, j) => {
        const q = at(i);
        return { p: add(q.c, q.side, j ? q.half : -q.half), n: q.n, uv: [i / N, j] };
      }, [Array.from({ length: 33 }, (_, i) => at(i * 3).c)]));
      // The station where it hangs still, and the weight at its end.
      for (const [name, r, share] of [["still", p.balance_m, 3.2], ["end", p.to_m, 4.2]] as const) {
        const c = mul(way, r * k);
        const s = Math.max(least(c) * share, p.width_m * k * share) / 2;
        const n = unit(mul(add(f.rel, c), -1));
        out.push({ ...disc(`${key}-${name}`, "cable", c, n, s), lines: [] });
      }
      continue;
    }
    if (p.shape === "band") {
      const r = p.radius_m * k;
      const half = Math.max(p.width_m * k, least([0, 0, 0]) * 1.5) / 2;
      out.push(drum(key, "band", f.axes, r, -half, half, 0, 2 * Math.PI, 1440, 8));
      const wall = p.wall_m * k;
      for (const s of [-1, 1]) {
        const m = drum(`${key}-wall${s}`, "wall", f.axes, r, 0, 0, 0, 2 * Math.PI, 720, 1);
        // The wall stands in from the floor's edge toward the star.
        for (let i = 0; i < m.positions.length / 3; i++) {
          const up = i % 2 ? wall : 0;
          for (let c = 0; c < 3; c++) {
            m.positions[i * 3 + c] = m.positions[i * 3 + c]! + m.normals[i * 3 + c]! * up + f.axes[2][c]! * s * half;
          }
        }
        for (let i = 0; i < m.normals.length / 3; i++) m.normals.set(mul(f.axes[2], -s), i * 3);
        out.push({ ...m, lines: [] });
      }
      continue;
    }
    if (p.shape === "panels") {
      const half = (p.width_m * k) / 2;
      const arc = (p.arc_deg * Math.PI) / 180;
      const zero = turned(p.turn_s, f.t_s);
      for (let i = 0; i < p.count; i++) out.push(drum(`${key}-${i}`, "panel", f.axes, p.radius_m * k, -half, half, zero + (2 * Math.PI * i) / p.count - arc / 2, arc, 12, 1));
      continue;
    }
    if (p.shape === "shell") {
      out.push(shell(key, p, f));
      continue;
    }
    const arc = (r: number, to: number, n: number) => Array.from({ length: n + 1 }, (_, i) => [r * Math.cos((to * i) / n), r * Math.sin((to * i) / n)] as const);
    if (p.shape === "ball") {
      const c = mul(ballPlace(p, f), k);
      out.push(turnedOn(key, "ball", c, f.axes[2], arc(Math.max(p.radius_m * k, least(c)), Math.PI, 48).reverse(), 96));
      continue;
    }
    if (p.shape === "cap") {
      out.push(turnedOn(key, "mirror", [0, 0, 0], inAxes(p.along, f.axes), arc(p.radius_m * k, (p.half_deg * Math.PI) / 180, 48).reverse(), 144, true));
      continue;
    }
    if (p.shape === "engine") {
      // Its mouth to the star it pushes; when it runs, one jet away from the star and one back at it, which holds it off.
      const on = inAxes(p.along, f.axes);
      const down = mul(on, -1);
      const c = mul(down, p.at_m * k);
      const [r, l] = [Math.max(p.radius_m * k, least(c)), Math.max(p.length_m * k, 4 * least(c))];
      out.push(turnedOn(key, "ball", c, down, [[0, 0], [0, r], [l * 0.18, r * 0.55], [l * 0.7, r * 0.55], [l * 0.8, r * 0.35], [l, r * 0.8]], 48));
      if (p.lit) {
        out.push(turnedOn(`${key}-out`, "jet", add(c, down, l), down, Array.from({ length: 13 }, (_, i) => [(l * 9 * i) / 12, r * (0.4 + (1.2 * i) / 12)] as const), 32));
        out.push(turnedOn(`${key}-back`, "jet", c, on, Array.from({ length: 13 }, (_, i) => [((p.at_m * k) * i) / 12, r * 0.16] as const), 24));
      }
      continue;
    }
    const { at, faces } = sheetPlace(p, f.star);
    const c = mul(at, k);
    out.push(disc(key, p.mirror ? "mirror" : "shade", c, faces, Math.max(p.radius_m * k, least(c) / 2)));
  }
  return out;
}

/** What a ring's panels do to its floor's light: where each night is now, its share and its soft edge, for the shader. */
export function nightsOf(parts: readonly FormPart[], t_s: number, star_radius_m: number): { count: number; share: number; edge: number; zero: number } | null {
  const p = parts.find((x) => x.shape === "panels");
  const b = parts.find((x) => x.shape === "band");
  if (p?.shape !== "panels" || b?.shape !== "band" || p.count < 1) return null;
  // From the floor the star is this wide, so a panel's edge crosses it over this much of the ring.
  const soft = (2 * star_radius_m * (b.radius_m / p.radius_m - 1)) / b.radius_m;
  return { count: p.count, share: (p.arc_deg * p.count) / 360, edge: Math.max(1e-4, (soft * p.count) / (2 * Math.PI)), zero: turned(p.turn_s, t_s) };
}

/** How the structures change what lights a world, for True: the star's own share left, and what each mirror sends. Each
 * comes with what it does there; what stands round the star takes light and sends none. */
export function formLight(forms: readonly { parts: readonly FormPart[]; takes: number; adds: number }[], star: Vec3): { left: number; mirrors: { from: Vec3; share: number }[] } {
  let left = 1;
  const mirrors: { from: Vec3; share: number }[] = [];
  for (const f of forms) {
    left *= 1 - Math.min(1, Math.max(0, f.takes));
    const m = f.parts.filter((p) => p.shape === "sheet" && p.mirror);
    if (!m.length || f.adds <= 0) continue;
    // Many mirrors stand all round the line behind the world: together they shine from straight behind it.
    const mid = m.map((p) => (p.shape === "sheet" ? sheetPlace(p, star).at : [0, 0, 0] as Vec3)).reduce((a, b) => add(a, b), [0, 0, 0] as Vec3);
    mirrors.push({ from: unit(mid), share: f.adds });
  }
  return { left, mirrors };
}

/** Where its name goes: the far end of a cable, the edge of a ring, the middle of a sheet; from its host's middle. */
export function formAnchor(f: FormDraw): Vec3 | null {
  const line = formMeshes(f).find((m) => m.lines.length)?.lines[0];
  if (!line?.length) return null;
  const p = f.parts[0]!;
  if (p.shape === "sheet") {
    const [a, b] = [line[0]!, line[Math.floor(line.length / 2)]!];
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  }
  return p.shape === "cable" ? line[line.length - 1]! : line[0]!;
}

/** How far out the shell of one is, where it has one, metres. */
export function shellRadius(parts: readonly FormPart[]): number | null {
  const s = parts.find((p) => p.shape === "shell");
  return s ? standsAt(s) : null;
}

/** How far out the part of one that goes right round its host is, metres; none where it does not. */
export function ringAt(parts: readonly FormPart[]): number | null {
  const p = parts.find((x) => x.shape === "band" || x.shape === "shell" || x.shape === "ball" || x.shape === "cap");
  return p ? standsAt(p) : null;
}
