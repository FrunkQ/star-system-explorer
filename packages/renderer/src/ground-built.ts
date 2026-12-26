// Built things standing on a world's ground (GC1 to GC3): a base, a landing pad, a parked ship, a wreck. Each is a
// Shipyard design drawn from its parts (ship-build.ts), in its own paint, so a thing on the ground is the thing the
// Shipyard shows. A design stands on its stern: its x is up. Four ways to stand, read from what it is made of:
//   a design with a slab (a part of kind `deck`) is founded: level, its slab at the highest ground under it, its
//     foundation carried down to the lowest;
//   a design with no slab rests on the ground as a landed craft does (lander-rest.ts), tilted with it;
//   a winged craft lies level on its belly;
//   a wreck lies along the ground on its side, sunk a little, turned and rolled by a draw keyed to its address.
// Its own light parts are lamps in the one light system. Pure numbers in this file but for `createBuilt`, which the
// surface's GPU path (gpu-surface.ts `setBuilt`) draws with the lander's own paint hooks.
import { lineRgb } from "./line-colour.ts";
import { lightsSetting, runningLights } from "./running-lights.ts";
import { BufferAttribute, BufferGeometry, DoubleSide, Group, Matrix4, Mesh, SphereGeometry, Vector3 } from "three";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import { attribute, uniform, vec3 } from "three/tsl";
import { keyedShare, type PartsPalette } from "../../ui-contract/src/index.ts";
import { settle, shipFooting } from "./lander-rest.ts";
import { doorOf, isRoom, roomSkirt } from "./room-pieces.ts";
import { buildPieces, frameOf, placeBuild, roomAt, type BuildRecipe, type BuiltWay, type PlacedPart } from "./ship-build.ts";
import { shipMesh, SURFACE_OF, type ShipMesh, type Surface } from "./ship-mesh.ts";
import type { Piece } from "./ship-design.ts";
import { linear255 } from "./srgb.ts";
import type { LanderPaint } from "./surface-lander.ts";

type V3 = [number, number, number];
type Ground = (x: number, y: number) => number;

/** A deck to land on, as the kernel's landing verdict takes it (`plan_descent` `deck`). */
export interface BuiltDeck {
  name: string;
  rated_kg: number;
  radius_m: number;
  /** Its top above the design's stern, metres. */
  height_m: number;
}

/** A lamp the design carries: where, and which way it looks, in the design's frame (x from the stern). */
export interface BuiltLamp {
  at: V3;
  aim: V3;
  flux_lm: number;
  beam_deg: number;
  colour_k?: number;
  colour_nm?: number;
  /** A marker that flashes: once in this many seconds, lit for `lit` of it (half when not given). Absent: steady. */
  flash_s?: number;
  lit?: number;
}

/** A design ready to stand on the ground: one mesh with a colour at each corner, and what the ground needs of it. */
export interface BuiltModel {
  positions: Float32Array;
  normals: Float32Array;
  colours: Float32Array;
  indices: Uint32Array;
  /** Its corners in metres, x from the stern. */
  bounds: [V3, V3];
  mesh: ShipMesh;
  /** Its slab, when it has one: what is founded on the ground. */
  slab?: { radius_m: number; sides: number; top_m: number };
  /** With no slab but rooms on legs (room-pieces.ts): where the legs stand, (y, z), and how far out the rooms reach.
   * It is founded as a slab is, level over the highest ground, each leg carried down. */
  legs?: { at: [number, number][]; radius_m: number };
  /** Rooms that sit on the ground, or under soil: their outlines at the ground, (y, z), carried down as walls on a slope. */
  skirts?: { o: [number, number][]; soil: boolean }[];
  /** Its ways in, (y, z), a little outside each: where a track worn to it ends. */
  doors: [number, number][];
  /** A winged craft by itself (not on its launcher): it stands on its belly, as one rolls to a stop. */
  winged?: boolean;
  /** The deck a craft may land on, when a part of it is one and nothing stands on that part but its marking. */
  deck?: BuiltDeck;
  lamps: BuiltLamp[];
  /** Ways laid out with it, metres east and north of its middle (ground-tracks.ts). */
  ways?: readonly BuiltWay[];
}

const HULL: V3 = [0.6, 0.58, 0.54];
/** Glass and openings, and frames and legs, whatever the part is painted: authored for the picture (fudge register, JD3-rooms). */
export const TONES: Record<NonNullable<Piece["tone"]>, V3> = { dark: [0.025, 0.028, 0.03], trim: [0.16, 0.155, 0.145], glass: [0.07, 0.13, 0.12], light: [0.6, 0.6, 0.56], soil: [0.2, 0.175, 0.145] };

/** A part's paint as a linear albedo; a named finish (or none) leaves the style's own colour. */
export function paintOf(p: string | undefined): V3 | null {
  if (!p || !/^#[0-9a-f]{6}$/i.test(p)) return null;
  return [1, 3, 5].map((i) => linear255(parseInt(p.slice(i, i + 2), 16))) as V3;
}

/** Floodlights on the ground look out and down, as the lander's do (fudge register, "The lander on the ground"). */
const FLOOD_DOWN = (40 * Math.PI) / 180;

/** No lamp flashes faster than twice a second: inside the three a second anything here may show (WCAG 2.2, 2.3.1). */
const FLASH_MIN_S = 0.5;
/** How brightly a flashing lamp burns at a moment, 0 to 1: on for half its beat (or `lit` of it), with a filament's soft edges. Null time: steady. */
export function flashAt(flash_s: number | undefined, t_s: number | null, lit = 0.5): number {
  if (!flash_s || t_s === null) return 1;
  const x = t_s / flash_s - Math.floor(t_s / flash_s);
  const edge = Math.min(0.08, lit / 2);
  return x < edge ? x / edge : x < lit ? 1 : x < lit + edge ? 1 - (x - lit) / edge : 0;
}

/** A coloured lamp's glass as a share of a white one's light, brightest channel 1. */
export function hueOf(l: { colour_nm?: number }): V3 {
  return l.colour_nm === undefined ? [1, 1, 1] : lineRgb(l.colour_nm * 1e-9);
}

function lampsOf(placed: readonly PlacedPart[]): BuiltLamp[] {
  const out: BuiltLamp[] = [];
  for (const q of placed) {
    const l = q.part.light;
    if (!l) continue;
    const { c } = frameOf(q);
    const a = (q.roll_deg * Math.PI) / 180;
    const k = Math.cos(FLOOD_DOWN);
    out.push({ at: [c[0], c[1], c[2]], aim: [-Math.sin(FLOOD_DOWN), k * Math.sin(a), k * Math.cos(a)], flux_lm: l.flux_lm, beam_deg: l.beam_deg, ...(l.colour_k !== undefined ? { colour_k: l.colour_k } : {}), ...(l.flash_s ? { flash_s: Math.max(FLASH_MIN_S, l.flash_s) } : {}) });
  }
  return out;
}

/** The deck of a build: a part rated to be landed on (`deck_rated_kg`), with nothing standing on its middle. */
export function deckOf(placed: readonly PlacedPart[]): BuiltDeck | undefined {
  for (const q of placed) {
    const rated = q.part.figures.deck_rated_kg?.v;
    if (!(typeof rated === "number" && rated > 0)) continue;
    const R = q.part.shape.radius_m;
    // What stands on it at its edge (a mast, a fence) leaves it a deck; what stands within half its reach does not.
    const covered = placed.some((o) => o !== q && o.built.on === q.key && o.built.place === "front" && o.part.shape.look !== "marking" && Math.hypot(o.y - q.y, o.z - q.z) - o.part.shape.radius_m < R / 2);
    if (!covered) return { name: q.part.name, rated_kg: rated, radius_m: R, height_m: q.x0 + q.part.shape.length_m };
  }
  return undefined;
}

/** What stands among a base's rooms on a round foot of its own (a dome, a tank): the foot's outline, carried down as a room's is. */
function roundSkirts(placed: readonly PlacedPart[], floor: number): { o: [number, number][]; soil: boolean }[] {
  return placed.flatMap((q) => {
    const s = q.part.shape;
    const r = (s.radius_m ?? 0) * (s.profile?.[0]?.[1] ?? 1);
    if (isRoom(s) || s.hint !== "lathe" || q.m || r < 1 || Math.abs(q.x0 - floor) > 0.3) return [];
    return [{ o: Array.from({ length: 24 }, (_, i): [number, number] => [q.y + r * Math.cos((i * Math.PI) / 12), q.z + r * Math.sin((i * Math.PI) / 12)]), soil: false }];
  });
}

/** A build as a thing to stand on the ground; null when none of its parts is on the palette. */
export function builtModel(recipe: BuildRecipe, palette: PartsPalette, albedo: Partial<Record<Surface, readonly number[]>> = {}, segments = 20): BuiltModel | null {
  const { placed } = placeBuild(recipe, palette);
  // Radiators are stowed on a craft with a drive (as the lander's are); a plant's cooling panels stay out.
  const flies = placed.some((q) => q.part.kind === "engine");
  const pieces = buildPieces(placed).filter((p) => SURFACE_OF[p.system] && !(flies && p.system === "radiators"));
  if (!pieces.length) return null;
  const mesh = shipMesh({ pieces }, { segments, panel_m: 1 });
  const paint = new Map(placed.map((q) => [q.key, paintOf(q.built.paint)]));
  const byColour = new Map<string, typeof pieces>();
  for (const p of pieces) {
    const k = p.tone ? (paintOf(p.hue) ?? TONES[p.tone]).join() : p.part ? (paint.get(p.part)?.join() ?? "") : "";
    (byColour.get(k) ?? (byColour.set(k, []), byColour.get(k)!)).push(p);
  }
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  for (const [k, list] of byColour) {
    const m = shipMesh({ pieces: list }, { segments, panel_m: 1 });
    for (const [surface, b] of Object.entries(m.surfaces) as [Surface, NonNullable<ShipMesh["surfaces"][Surface]>][]) {
      const c = k ? k.split(",").map(Number) : (albedo[surface] ?? HULL);
      const base = pos.length / 3;
      for (const v of b.positions) pos.push(v);
      for (const v of b.normals) nor.push(v);
      for (let i = 0; i < b.positions.length / 3; i++) col.push(c[0]!, c[1]!, c[2]!);
      for (const i of b.indices) idx.push(base + i);
    }
  }
  const slab = placed.filter((q) => q.part.kind === "deck").sort((a, b) => a.x0 - b.x0 || b.part.shape.radius_m - a.part.shape.radius_m)[0];
  const deck = deckOf(placed);
  const rooms = placed.filter((q) => isRoom(q.part.shape)).map(roomAt);
  // A leg is a room's post that starts at the ground.
  const legs = slab ? [] : pieces.filter((p) => rooms.some((r) => r.key === p.part && !r.upper) && p.tone === "trim" && !p.prism && p.x1 - p.x0 > 1 && p.x0 <= mesh.bounds[0][0] + 1e-3).map((p): [number, number] => [p.y, p.z]);
  const skirts = slab ? [] : [...rooms.map((r) => roomSkirt(r, rooms)).filter((x) => x !== null), ...(rooms.length ? roundSkirts(placed, mesh.bounds[0][0]) : [])];
  // What sits on the ground is founded as legs are: level over the highest ground under any corner of it.
  const feet = [...legs, ...skirts.flatMap((k) => k.o)];
  return {
    positions: new Float32Array(pos),
    normals: new Float32Array(nor),
    colours: new Float32Array(col),
    indices: new Uint32Array(idx),
    bounds: mesh.bounds,
    mesh,
    ...(slab ? { slab: { radius_m: slab.part.shape.radius_m, sides: slab.part.shape.sides ?? 24, top_m: slab.x0 + slab.part.shape.length_m } } : {}),
    ...(feet.length ? { legs: { at: feet, radius_m: Math.max(...feet.map((p) => Math.hypot(...p))) } } : {}),
    ...(skirts.length ? { skirts } : {}),
    ...(deck ? { deck } : {}),
    // One riding a launcher's side, or with boosters on its own, still points up.
    ...(placed.some((q) => q.part.kind === "wing") && !placed.some((q) => q.part.kind === "stage" && q.built.place === "hull") ? { winged: true } : {}),
    doors: rooms.map(doorOf).filter((d) => d !== null),
    lamps: [...lampsOf(placed), ...runningLights(placed, lightsSetting(recipe, placed)).map(({ key: _on, ...l }): BuiltLamp => ({ ...l, aim: [1, 0, 0] }))],
    ...(recipe.ways?.length ? { ways: recipe.ways } : {}),
  };
}

/** A built thing at a spot on the site's ground. */
export interface BuiltThing {
  /** Its address. */
  id: string;
  name: string;
  /** East and north of the site, metres. */
  at_m: [number, number];
  model: BuiltModel;
  /** It lies there a wreck. */
  wrecked: boolean;
}

/** How it stands: its own frame in the site's metres, and how far its foundation reaches below its stern. */
export interface BuiltStand {
  origin: V3;
  /** The design's x, y and z in the site's frame (east, north, up): unit columns, right-handed. */
  axes: [V3, V3, V3];
  foundation_m: number;
}

const norm = (v: V3): V3 => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** How far out from its spot a thing covers, metres: plants and rocks keep off this disc. */
export function footprint(t: BuiltThing): number {
  const [lo, hi] = t.model.bounds;
  if (t.model.legs) return t.model.legs.radius_m + 2;
  if ((t.wrecked || t.model.winged) && !t.model.slab) return Math.max((hi[0] - lo[0]) / 2, Math.abs(lo[1]), hi[1]);
  return t.model.slab ? t.model.slab.radius_m * 1.1 : Math.max(-lo[1], hi[1], -lo[2], hi[2]);
}

/** Ground read over a disc: its highest and lowest, at the centre and three rings. */
function overDisc(ground: Ground, at: readonly [number, number], r: number): { hi: number; lo: number } {
  let hi = ground(at[0], at[1]);
  let lo = hi;
  for (const k of [1 / 3, 2 / 3, 1])
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      const z = ground(at[0] + r * k * Math.cos(a), at[1] + r * k * Math.sin(a));
      hi = Math.max(hi, z);
      lo = Math.min(lo, z);
    }
  return { hi, lo };
}

/** How far a wrecked building's slab has tipped, radians, least and most: authored for the picture (fudge register, "Built things on the ground"). */
const SUBSIDED = [0.05, 0.16] as const;

/** How a built thing stands on the drawn ground (see the head of this file). */
export function standBuilt(t: BuiltThing, ground: Ground): BuiltStand {
  const [lo, hi] = t.model.bounds;
  const len = Math.max(1e-3, hi[0] - lo[0]);
  // A wreck's way of lying is its own, the same on every screen and every visit. What had a slab under it is still on
  // it, subsided to one side; anything else lies along the ground.
  if (t.wrecked && !t.model.slab && !t.model.legs) {
    const h = 2 * Math.PI * keyedShare(`${t.id}/heading`);
    const roll = 2 * Math.PI * keyedShare(`${t.id}/roll`);
    const r = Math.max(0.1, Math.min(Math.max(hi[1], -lo[1]), Math.max(hi[2], -lo[2])));
    const [e, n] = [Math.sin(h), Math.cos(h)];
    const at = (d: number) => ground(t.at_m[0] + d * e, t.at_m[1] + d * n);
    const a = at(-len / 2);
    const b = at(len / 2);
    const rise = (b - a) / len;
    // The line through the ground at its ends, lifted clear of the worst of what lies between, then sunk a fifth of its radius.
    let over = 0;
    for (let i = 1; i < 8; i++) over = Math.max(over, at(len * (i / 8 - 0.5)) - (a + ((b - a) * i) / 8));
    const x = norm([e, n, rise]);
    const side = norm(cross([0, 0, 1], x));
    const up = cross(x, side);
    const c = Math.cos(roll);
    const s = Math.sin(roll);
    const y = [0, 1, 2].map((k) => side[k]! * c + up[k]! * s) as V3;
    const z = cross(x, y);
    const mid: V3 = [t.at_m[0], t.at_m[1], (a + b) / 2 + over + 0.8 * r];
    const half = lo[0] + len / 2;
    return { origin: [mid[0] - x[0] * half, mid[1] - x[1] * half, mid[2] - x[2] * half], axes: [x, y, z], foundation_m: 0 };
  }
  if (t.model.winged) {
    // Its own way of facing, as a wreck has; level on the highest ground under it, belly down.
    const h = 2 * Math.PI * keyedShare(`${t.id}/heading`);
    const x: V3 = [Math.sin(h), Math.cos(h), 0];
    const mid = lo[0] + len / 2;
    const g = overDisc(ground, t.at_m, len / 2);
    return { origin: [t.at_m[0] - x[0] * mid, t.at_m[1] - x[1] * mid, g.hi - lo[2]], axes: [x, [-x[1], x[0], 0], [0, 0, 1]], foundation_m: 0 };
  }
  // Standing: x up, y east, z north (a turn of the axes, so faces keep their winding).
  if (t.model.slab || t.model.legs) {
    const reach = t.model.slab?.radius_m ?? t.model.legs!.radius_m;
    const zs = t.model.legs?.at.map(([y, z]) => ground(t.at_m[0] + y, t.at_m[1] + z));
    const g = zs ? { hi: Math.max(...zs), lo: Math.min(...zs) } : overDisc(ground, t.at_m, reach);
    if (t.wrecked) {
      const h = 2 * Math.PI * keyedShare(`${t.id}/heading`);
      const lean = SUBSIDED[0] + (SUBSIDED[1] - SUBSIDED[0]) * keyedShare(`${t.id}/lean`);
      const x = norm([Math.sin(h) * Math.sin(lean), Math.cos(h) * Math.sin(lean), Math.cos(lean)]);
      const z = norm(cross(x, [1, 0, 0]));
      const at = g.hi - x[2] * lo[0];
      return { origin: [t.at_m[0] - x[0] * lo[0], t.at_m[1] - x[1] * lo[0], at], axes: [x, cross(z, x), z], foundation_m: g.hi - g.lo + 0.3 + reach * Math.tan(lean) };
    }
    return { origin: [t.at_m[0], t.at_m[1], g.hi - lo[0]], axes: [[0, 0, 1], [1, 0, 0], [0, 1, 0]], foundation_m: g.hi - g.lo + 0.3 };
  }
  const rest = settle(shipFooting(t.model.mesh), len, 0, t.at_m, ground);
  const x = norm([-rest.slope[0], -rest.slope[1], 1]);
  const z = norm(cross(x, [1, 0, 0]));
  const y = cross(z, x);
  return { origin: [t.at_m[0] - x[0] * lo[0], t.at_m[1] - x[1] * lo[0], rest.base_m - x[2] * lo[0]], axes: [x, y, z], foundation_m: 0 };
}

/** A point of the design in the site's frame. */
export const builtPoint = (s: BuiltStand, p: readonly number[]): V3 => [0, 1, 2].map((k) => s.origin[k]! + s.axes[0][k]! * p[0]! + s.axes[1][k]! * p[1]! + s.axes[2][k]! * p[2]!) as V3;
/** A direction of the design in the site's frame. */
export const builtWay = (s: BuiltStand, d: readonly number[]): V3 => [0, 1, 2].map((k) => s.axes[0][k]! * d[0]! + s.axes[1][k]! * d[1]! + s.axes[2][k]! * d[2]!) as V3;

/** The foundation under a slab, in the design's frame: an upright prism from its stern down, a little wider than it. */
function foundation(slab: { radius_m: number; sides: number }, stern: number): { positions: number[]; normals: number[]; indices: number[] } {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const n = slab.sides;
  // Corners as ship-mesh's flat-sided body puts them: the radius is to the flats.
  const R = (slab.radius_m * 1.02) / Math.cos(Math.PI / n);
  for (let i = 0; i < n; i++) {
    const [a, b] = [((2 * i + 1) * Math.PI) / n, ((2 * i + 3) * Math.PI) / n];
    const m = (a + b) / 2;
    const base = positions.length / 3;
    // Its depth is the stand's: drawn one metre deep here and stretched when placed.
    for (const [x, t] of [[stern, a], [stern, b], [stern - 1, b], [stern - 1, a]] as const) {
      positions.push(x, R * Math.cos(t), R * Math.sin(t));
      normals.push(0, Math.cos(m), Math.sin(m));
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return { positions, normals, indices };
}

/** Legs carried down from a design's stern, one metre long here and stretched when placed, four-sided. */
function legsDown(at: readonly [number, number][], stern: number): { positions: number[]; normals: number[]; indices: number[] } {
  const out = { positions: [] as number[], normals: [] as number[], indices: [] as number[] };
  const r = 0.09;
  for (const [y, z] of at)
    for (const [ny, nz] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) {
      const base = out.positions.length / 3;
      for (const [x, s] of [[stern, -1], [stern, 1], [stern - 1, 1], [stern - 1, -1]] as const) {
        out.positions.push(x, y + r * (ny - s * nz), z + r * (nz + s * ny));
        out.normals.push(0, ny, nz);
      }
      out.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  return out;
}

/** Walls carried down from outlines at a design's stern, one metre deep here and stretched when placed. */
function skirtsDown(outlines: readonly (readonly (readonly [number, number])[])[], stern: number): { positions: number[]; normals: number[]; indices: number[] } {
  const out = { positions: [] as number[], normals: [] as number[], indices: [] as number[] };
  for (const o of outlines)
    o.forEach((a, i) => {
      const b = o[(i + 1) % o.length]!;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const base = out.positions.length / 3;
      for (const [x, p] of [[stern, a], [stern, b], [stern - 1, b], [stern - 1, a]] as const) {
        out.positions.push(x, p[0], p[1]);
        out.normals.push(0, (b[1] - a[1]) / l, -(b[0] - a[0]) / l);
      }
      out.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    });
  return out;
}

/** Bare concrete's reflectance and a wreck's scorched share of its own: authored for the picture (fudge register, "Built things on the ground"). */
const CONCRETE: V3 = [0.3, 0.29, 0.27];
const SCORCHED = 0.45;

export interface BuiltOnGround {
  readonly group: Group;
  /** The things to draw and how each stands; `lit` lights their lamps at `lamp_rgb` radiance for a lamp `lamp_r_m` in radius. */
  set(things: readonly { thing: BuiltThing; stand: BuiltStand }[], lamp: { lit: boolean; rgb: readonly number[]; r_m: (flux_lm: number) => number }): void;
  /** `t_s` is the lamps' clock, for those that flash; null: steady. */
  place(eye: readonly [number, number, number], look: "true" | "3d" | "wireframe", t_s?: number | null): void;
  dispose(): void;
}

export function createBuilt(paint: LanderPaint): BuiltOnGround {
  const group = new Group();
  const uLamp = uniform(new Vector3(0, 0, 0));
  const uShade = (s: number) => {
    const m = new MeshBasicNodeMaterial({ side: DoubleSide });
    m.colorNode = paint.lit((attribute("albedo", "vec3") as Node<"vec3">).mul(s));
    return m;
  };
  const whole = uShade(1);
  const burnt = uShade(SCORCHED);
  const footing = new MeshBasicNodeMaterial({ side: DoubleSide });
  footing.colorNode = paint.lit(attribute("albedo", "vec3") as Node<"vec3">);
  const lampMat = new MeshBasicNodeMaterial();
  lampMat.colorNode = paint.glow(uLamp);
  // One more material for each colour and each beat a marker flashes at.
  const beats = new Map<string, { mat: MeshBasicNodeMaterial; on: { value: number }; l: BuiltLamp }>();
  const beatOf = (l: BuiltLamp) => {
    const id = `${l.flash_s ?? 0}|${l.lit ?? ""}|${l.colour_nm ?? ""}`;
    const had = beats.get(id);
    if (had) return had;
    const on = uniform(1);
    const mat = new MeshBasicNodeMaterial();
    mat.colorNode = paint.glow(uLamp.mul(vec3(...hueOf(l))).mul(on) as Node<"vec3">);
    const b = { mat, on, l };
    beats.set(id, b);
    return b;
  };
  const ink = new MeshBasicNodeMaterial();
  ink.colorNode = paint.ink;
  const inkWire = new MeshBasicNodeMaterial({ wireframe: true });
  inkWire.colorNode = paint.ink;
  const ball = new SphereGeometry(1, 8, 6);
  // One geometry per design, however many of it stand here.
  const geoms = new Map<BuiltModel, { body: BufferGeometry; foot: BufferGeometry | null }>();
  const geomOf = (m: BuiltModel) => {
    const had = geoms.get(m);
    if (had) return had;
    const body = new BufferGeometry();
    body.setAttribute("position", new BufferAttribute(m.positions, 3));
    body.setAttribute("normal", new BufferAttribute(m.normals, 3));
    body.setAttribute("albedo", new BufferAttribute(m.colours, 3));
    body.setIndex(new BufferAttribute(m.indices, 1));
    let foot: BufferGeometry | null = null;
    if (m.slab || m.legs) {
      const stern = m.bounds[0][0];
      const onLegs = new Set(m.skirts?.flatMap((k) => k.o));
      const f = m.slab ? foundation(m.slab, stern) : legsDown(m.legs!.at.filter((p) => !onLegs.has(p)), stern);
      const tones = f.positions.length / 3;
      const rgb: number[] = Array.from({ length: tones }, () => CONCRETE).flat();
      for (const soil of [false, true]) {
        const k = skirtsDown((m.skirts ?? []).filter((x) => x.soil === soil).map((x) => x.o), stern);
        const base = f.positions.length / 3;
        f.positions.push(...k.positions);
        f.normals.push(...k.normals);
        f.indices.push(...k.indices.map((i) => i + base));
        for (let i = 0; i < k.positions.length / 3; i++) rgb.push(...(soil ? TONES.soil : CONCRETE));
      }
      foot = new BufferGeometry();
      foot.setAttribute("position", new BufferAttribute(new Float32Array(f.positions), 3));
      foot.setAttribute("normal", new BufferAttribute(new Float32Array(f.normals), 3));
      foot.setAttribute("albedo", new BufferAttribute(new Float32Array(rgb), 3));
      foot.setIndex(f.indices);
    }
    const g = { body, foot };
    geoms.set(m, g);
    return g;
  };
  let parts: { mesh: Mesh; lit: MeshBasicNodeMaterial }[] = [];
  let at: { root: Group; origin: V3 }[] = [];
  let look = "";
  const put = (root: Group, geo: BufferGeometry, lit: MeshBasicNodeMaterial) => {
    const m = new Mesh(geo, lit);
    m.frustumCulled = false;
    root.add(m);
    parts.push({ mesh: m, lit });
    return m;
  };
  return {
    group,
    set(things, lamp) {
      group.clear();
      parts = [];
      at = [];
      look = "";
      uLamp.value.set(lamp.rgb[0] ?? 0, lamp.rgb[1] ?? 0, lamp.rgb[2] ?? 0);
      for (const { thing, stand } of things) {
        const g = geomOf(thing.model);
        const root = new Group();
        const [x, y, z] = stand.axes;
        root.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(new Vector3(...x), new Vector3(...y), new Vector3(...z)));
        put(root, g.body, thing.wrecked ? burnt : whole);
        if (g.foot && stand.foundation_m > 0) {
          const f = put(root, g.foot, footing);
          const stern = thing.model.bounds[0][0];
          f.scale.x = stand.foundation_m;
          f.position.x = stern * (1 - stand.foundation_m);
        }
        // Lamps shrink to nothing rather than hide, so the first lit frame builds nothing new (as the lander's do).
        if (!thing.wrecked)
          for (const l of thing.model.lamps) {
            const b = put(root, ball, l.flash_s || l.colour_nm ? beatOf(l).mat : lampMat);
            b.position.set(...l.at);
            b.scale.setScalar(lamp.lit ? lamp.r_m(l.flux_lm) : 0);
          }
        group.add(root);
        at.push({ root, origin: stand.origin });
      }
      const used = new Set(things.map((t) => t.thing.model));
      for (const [m, g] of geoms) if (!used.has(m)) (g.body.dispose(), g.foot?.dispose(), geoms.delete(m));
    },
    place(eye, l, t_s = null) {
      for (const b of beats.values()) b.on.value = flashAt(b.l.flash_s, t_s, b.l.lit);
      for (const { root, origin } of at) root.position.set(origin[0] - eye[0], origin[1] - eye[1], origin[2] - eye[2]);
      if (l !== look) {
        look = l;
        for (const p of parts) p.mesh.material = l === "true" ? p.lit : l === "wireframe" ? inkWire : ink;
      }
    },
    dispose() {
      for (const g of geoms.values()) (g.body.dispose(), g.foot?.dispose());
      for (const m of [whole, burnt, footing, lampMat, ink, inkWire, ...[...beats.values()].map((b) => b.mat)]) m.dispose();
      ball.dispose();
    },
  };
}
