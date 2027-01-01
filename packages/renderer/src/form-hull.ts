// MG1 meets MY1: which parts of a megastructure wear a hull (gpu-hull.ts), and where each stands in the frame. A station is
// one ball; a ringworld's outside and rims; the ground of a shell built round a star or a hole. Everything else a form is made
// of (cable, film, swarm, engine) stays as forms.ts draws it, and so does a hull while it is too small to tell from a dot, in
// its own mean colour and glow, so nothing changes as it comes near.
//
// A station keeps one face to what it goes round, as the kernel's docks do (sse-nav docks.rs): its hull's x is away from its
// host, y along its way and z north. A port's place on the hull is a dock's `off_m`.
import { checkDress, farLook, wear, type HullDress, type HullTables } from "./hull-dress.ts";
import type { GpuHull } from "./gpu-hull.ts";
import type { GpuForm } from "./gpu-forms.ts";
import { hullOf, usualFeatures, type HullShape } from "./hull-sheets.ts";
import { HullTiles } from "./hull-tiles.ts";
import { ballPlace, cableWay, onItsPlates, sheetPlace, squareTo, turned, type FormDraw, type FormPart } from "./forms.ts";
import type { Vec3 } from "./frames.ts";
import { placeHash } from "./place-noise.ts";
import { spaceLight } from "./space-built.ts";

/** What a form is dressed in, and by whose tables. */
export interface FormDress {
  tables: HullTables;
  dress: HullDress;
}
/** The dress a form wears: its own where it reads, else one of its own name's. */
export function dressOf(address: string, dress: unknown, tables: HullTables): FormDress {
  if (dress !== undefined && !checkDress(dress).length) return { tables, dress: dress as HullDress };
  return { tables, dress: { seed: [...address].reduce((h, c) => placeHash(h, c.codePointAt(0)!, 0), 0) } };
}

/** Narrower than this on the screen a hull is a dot of one colour, pixels. */
export const HULL_PX = 6;
/** How wide a star looks from where a world with a station goes round it, about: half its width, radians. */
const STAR_RAD = 0.0047;
const GROUND: Vec3 = [0.3, 0.3, 0.3];
/** What of its star's light a ring's floor, land and sea and cloud, throws on a wall at its edge: half the wall's view is floor. */
const FLOOR: Vec3 = [0.14, 0.15, 0.16];

const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => {
  const n = Math.hypot(...a) || 1;
  return [a[0] / n, a[1] / n, a[2] / n];
};

/** Whether any of it is a hull with plates and ports, not a cable or a film. */
export const hasHull = (f: { parts: readonly FormPart[] }): boolean => f.parts.some(wears);
const wears = (p: FormPart) => p.shape === "ball" || p.shape === "band" || (p.shape === "shell" && p.made === "ground");

/** How steeply the way down a strip of ground is looked along: its rise over its run. */
const LOW = 0.3;

/** How big round the hull is whose ports may be opened (a station's), or null: a ring's and a shell's cannot yet. */
export function portedHull(f: { parts: readonly FormPart[] }): number | null {
  for (const p of f.parts) if (p.shape === "ball") return p.radius_m;
  return null;
}
export interface FormMiddle {
  at: Vec3;
  r: number;
  solid: boolean;
  gap: (eye: Vec3) => number;
  /** The way to look at it from, where one side of it is the side to see. */
  from?: Vec3;
  /** What is overhead there, where that is not the pole. */
  up?: Vec3;
  /** How near the camera comes, as a share of `r`, where that is not a hull's: its ground is one map, and a blur from closer. */
  near?: number;
  /** Another place on it worth going to, and what to call each of the two. */
  other?: { name: string; back: string } & Omit<FormMiddle, "other">;
}
/**
 * Where to go to see it, from its host's middle in the drawing's units: a station; the whole of a shell, or a place on the strip people live on inside a spun one; a place on a ring,
 * whose own middle is a star; the lit face of a sheet; the foot of a cable, with the ground it leaves. `gap` is how far an eye is from its hull, `solid` whether it is a ball to stay out of.
 */
export function formMiddle(f: FormDraw & Pick<GpuForm, "nights" | "floor">): FormMiddle | null {
  const k = f.per_m;
  const p = f.parts.find(wears) ?? f.parts.find((x) => x.shape === "sheet" || x.shape === "cable" || x.shape === "shell");
  if (p?.shape === "sheet") {
    const s = sheetPlace(p, f.star);
    const at = add([0, 0, 0], s.at, k);
    const r = p.radius_m * k;
    // Its lit face, a little from one side, so it is seen to be a sheet.
    const from = unit(add(s.faces, squareTo(s.faces)[0], 0.6));
    const gap = (eye: Vec3) => {
      const d = add(eye, at, -1);
      const off = dot(d, s.faces);
      return Math.hypot(off, Math.max(0, Math.hypot(...add(d, s.faces, -off)) - r));
    };
    return { at, r, solid: false, gap, from };
  }
  if (p?.shape === "cable") {
    const way = cableWay(p, f);
    // Square to it, on the day side.
    const sun = unit(f.star);
    const lit = add(sun, way, -dot(sun, way));
    const from = Math.hypot(...lit) > 0.05 ? unit(lit) : squareTo(way)[0];
    const at = add([0, 0, 0], way, p.from_m * 1.6 * k);
    return { at, r: p.from_m * k, solid: false, gap: (eye) => Math.max(p.from_m * 1e-4 * k, Math.hypot(...eye) - p.from_m * k), from };
  }
  if (p?.shape === "band") {
    // Where it is noon, between two of its panels; the floor goes by underneath. With none it is day all round.
    const a = f.nights ? f.nights.zero + Math.PI / f.nights.count : turned(p.turn_s, f.t_s);
    const out = add(add([0, 0, 0], f.axes[0], Math.cos(a)), f.axes[1], Math.sin(a));
    const gap = (eye: Vec3) => fromBand(eye, f.axes[2], p, k) * k;
    // Low beside one of its rim walls and looking along it: a thousandth of its width, a wall is a line from anywhere else.
    const up = add([0, 0, 0], out, -1);
    const foot = add(add([0, 0, 0], out, p.radius_m * k), f.axes[2], (p.width_m / 2) * k);
    const back = cross(out, f.axes[2]);
    const wall: FormMiddle["other"] = {
      name: "By the rim wall",
      back: "Over the ground",
      at: add(foot, up, p.wall_m * 0.45 * k),
      r: p.wall_m * k,
      solid: false,
      gap: (eye) => Math.max(k, Math.min(gap(eye), Math.abs(dot(eye, f.axes[2]) - (p.width_m / 2) * k))),
      from: unit(add(add(back, f.axes[2], -0.4), up, 0.04)),
      up,
    };
    return { at: add([0, 0, 0], out, p.radius_m * k), r: (p.width_m / 2) * k, solid: false, gap, ...(p.wall_m > 0 ? { other: wall } : {}) };
  }
  if (p?.shape !== "ball" && p?.shape !== "shell") return null;
  if (p.shape === "shell" && f.floor?.lie === "strip") {
    // From inside, where it is always day: outside there is only its dark back. Low over the strip and along it, so it
    // runs off ahead and climbs with the wall, under the star overhead.
    const on = onItsPlates(p);
    if (on) {
      const k1 = p.radius_m * k;
      const flat = dot(on.at, on.mid) * k1;
      const up = add([0, 0, 0], on.mid, -1);
      const back = unit(cross(on.mid, [0, 0, 1]));
      return { at: add([0, 0, 0], on.at, k1), r: (f.floor.wide_m / 2) * k, solid: false, gap: (eye) => Math.max(k, flat - dot(eye, on.mid)), from: unit(add(back, up, LOW)), up };
    }
  }
  const at = p.shape === "ball" ? add([0, 0, 0], ballPlace(p, f), k) : ([0, 0, 0] as Vec3);
  const r = p.radius_m * k;
  return { at, r, solid: true, gap: (eye) => Math.hypot(...add(eye, at, -1)) - r, ...(f.floor ? { near: 1.2 } : {}) };
}
/** How far an eye, from the ring's middle, is from the nearest of the ring, metres. */
function fromBand(eye: Vec3, pole: Vec3, p: { radius_m: number; width_m: number }, k: number): number {
  const up = dot(eye, pole);
  const flat = Math.hypot(...add(eye, pole, -up)) / k;
  return Math.max(1, Math.hypot(flat - p.radius_m, Math.max(0, Math.abs(up) / k - p.width_m / 2)));
}

/** The hulls of a form that are near enough to be worth one, and the parts they are drawn in place of. */
export function hullsOf(f: GpuForm): { hulls: GpuHull[]; instead: string[] } {
  const hulls: GpuHull[] = [];
  const instead: string[] = [];
  if (!f.hull || f.emit !== undefined) return { hulls, instead };
  const k = f.per_m;
  for (const p of f.parts) {
    const id = `${f.id}/${p.id}`;
    const put = (h: Pick<GpuHull, "shape" | "rel" | "axes" | "sun" | "light"> & Partial<GpuHull>) => {
      hulls.push({ id, dress: f.hull!.dress, per_m: k, down: [0, 0, -1], ...h });
      instead.push(p.id);
    };
    if (p.shape === "ball") {
      const at = ballPlace(p, f);
      const rel = add(f.rel, at, k);
      const away = Math.max(1e-30, Math.hypot(...rel) - p.radius_m * k);
      if ((2 * p.radius_m * k) / away / f.pixel < HULL_PX) continue;
      const [x, z] = [unit(at), f.axes[2]];
      const sun = f.at_star ? unit([-at[0], -at[1], -at[2]]) : f.star;
      const light = f.at_star ? { star: 1, world: [0, 0, 0] as Vec3 } : spaceLight(at, f.host_radius_m ?? 0, sun, STAR_RAD, GROUND);
      put({ shape: { type: "ball", radius_m: p.radius_m }, rel, axes: [x, cross(z, x), z], sun, light, down: [-x[0], -x[1], -x[2]] });
    } else if (p.shape === "band") {
      if (p.width_m / fromBand([-f.rel[0], -f.rel[1], -f.rel[2]], f.axes[2], p, k) / f.pixel < HULL_PX) continue;
      const a = turned(p.turn_s, f.t_s);
      const [x, y, z] = f.axes;
      const x1 = add([x[0] * Math.cos(a), x[1] * Math.cos(a), x[2] * Math.cos(a)], y, Math.sin(a));
      put({ shape: { type: "band", radius_m: p.radius_m, width_m: p.width_m, wall_m: p.wall_m, thick_m: Math.max(p.thick_m, 1), floor: false }, rel: f.rel, axes: [x1, cross(z, x1), z], sun: f.star, ...(f.at_star ? { round_star: true, light: { star: 1, world: [0, 0, 0] }, floor: { light: FLOOR, nights: f.nights ? [f.nights.count, f.nights.share, f.nights.edge, (f.nights.zero - a) / (2 * Math.PI)] : [0, 0, 0, 0] } } : { light: { star: 1, world: [0.02, 0.02, 0.02] } }) });
    } else if (p.shape === "shell" && p.made === "ground") {
      // Ground that has been planned is drawn as ground (built-ground.ts), not as plating.
      if (f.floor) continue;
      const away = Math.max(1e-30, Math.hypot(...f.rel) - p.radius_m * k);
      if ((2 * p.radius_m * k) / away / f.pixel < HULL_PX) continue;
      // People live on its outside, which nothing lights but their lamps and its own warmth.
      put({ shape: { type: "ball", radius_m: p.radius_m }, rel: f.rel, axes: [...f.axes], sun: f.star, round_star: true, light: { star: 1, world: [0, 0, 0] }, ...(f.glow ? { heat: f.glow } : {}) });
    }
  }
  return { hulls, instead };
}

/** A form's mean paint and glow, for its hull as a dot. */
export const dotLook = (d: FormDress): ReturnType<typeof farLook> => farLook(wear(d.dress, d.tables));

/** A port as a dress keeps it (`docks`) and the kernel holds ships at it: its middle, half its own height out from its door. */
export interface OpenPort {
  id: string;
  name: string;
  off_m: [number, number, number];
  /** Its door, wide and high. */
  door_m: [number, number];
}
/** The first bay number not in use. */
function name(open: readonly { name: string }[]): string {
  let n = 1;
  while (open.some((o) => o.name === `Bay ${n}`)) n++;
  return `Bay ${n}`;
}
/**
 * The next port of a ball's hull to open: the largest not yet open of a few plots, away from its poles, taken in an order
 * that goes round the hull, so ports opened one after another are not side by side.
 */
export function nextPort(radius_m: number, d: FormDress, open: readonly { id: string; name: string }[]): OpenPort | null {
  const shape: HullShape = { type: "ball", radius_m };
  const w = wear(d.dress, d.tables);
  const hull = hullOf(shape, w, d.dress.features ?? usualFeatures(shape, w));
  const tiles = new HullTiles(hull, w.seed, w.districts);
  const sheets = hull.sheets.filter((s) => s.part < 0 && !s.smooth && Math.abs(s.profile.arc ? s.profile.f0 + s.profile.f1 : 9) < 1.8);
  const taken = new Set(open.map((o) => o.id));
  for (let n = open.length; n < open.length + 60; n++) {
    const s = sheets[n % sheets.length]!;
    const many = 2 ** s.plot_level;
    // Golden-ratio steps round the hull and up it.
    const i = Math.floor(((n * 0.618034 + 0.13) % 1) * s.round * many);
    const j = Math.floor(((n * 0.754878 + 0.37) % 1) * many);
    const best = tiles.ports(tiles.plot(s, i, j)).filter((p) => !taken.has(p.id)).sort((a, b) => b.high_m - a.high_m)[0];
    if (!best) continue;
    const off = add(best.at, best.out, best.high_m / 2).map((v) => Math.round(v * 10) / 10) as Vec3;
    return { id: best.id, name: name(open), off_m: off, door_m: [Math.floor(best.wide_m), Math.floor(best.high_m)] };
  }
  return null;
}
