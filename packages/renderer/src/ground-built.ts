// Built things standing on a world's ground (GC1 to GC3): a base, a landing pad, a parked ship, a wreck. Each is a
// Shipyard design drawn from its parts (ship-build.ts), in its own paint, so a thing on the ground is the thing the
// Shipyard shows. A design stands on its stern: its x is up. Six ways to stand, read from what it is made of:
//   a design with a slab (a part of kind `deck`) is founded: level, its slab at the highest ground under it, its
//     foundation carried down to the lowest;
//   a design with no slab rests on the ground as a landed craft does (lander-rest.ts), tilted with it;
//   a winged craft lies level on its belly;
//   a design on wheels (parts whose look is `wheel`, lower than the rest of it) stands on them, nose forward, leaning
//     with the ground under each;
//   what floats (a boat, a dock: floating.ts) lies level at the top of the liquid there, as deep as it weighs, and on the
//     floor where there is none or too little;
//   a wreck lies along the ground on its side, sunk a little, turned and rolled by a draw keyed to its address.
// Its own light parts are lamps in the one light system. Pure numbers in this file but for `createBuilt`, which the
// surface's GPU path (gpu-surface.ts `setBuilt`) draws with the lander's own paint hooks.
import { createWireShapes, wireAskKey, type WireAsk } from "./gpu-wire-shapes.ts";
import { lineRgb } from "./line-colour.ts";
import { lightsSetting, runningLights } from "./running-lights.ts";
import { warningLights } from "./warning-lights.ts";
import { BufferAttribute, BufferGeometry, DoubleSide, Group, Matrix4, Mesh, SphereGeometry, Vector3, Vector4, LineSegments } from "three";
import { MeshBasicNodeMaterial, type Node, LineBasicNodeMaterial } from "three/webgpu";
import { attribute, distance, float, max, mix, mx_noise_float, normalGeometry, positionGeometry, select, smoothstep, uniform, vec2, vec3 } from "three/tsl";
import { keyedShare, type PartsPalette } from "../../ui-contract/src/index.ts";
import { discsOver } from "./ground-tracks.ts";
import { chunkLevels, floorsOf, liftOf, type Floors } from "./ground-levels.ts";
import { settle, shipFooting, tailFeet } from "./lander-rest.ts";
import { domePanes } from "./works-pieces.ts";
import { doorOf, isRoom, roomSkirt } from "./room-pieces.ts";
import { flyFigures } from "./fly.ts";
import { buildPieces, frameOf, isEnvelope, partToBuild, placeBuild, roomAt, type BuildRecipe, type BuiltWay, type PlacedPart } from "./ship-build.ts";
import { shipMesh, SURFACE_OF, type ShipMesh, type Surface } from "./ship-mesh.ts";
import type { Piece } from "./ship-design.ts";
import { beamShare } from "./lights.ts";
import { partShapes } from "./builder-shapes.ts";
import { formOf } from "./part-form.ts";
import { floatHullOf, lineOf, type Hull, type Liquid } from "./floating.ts";
import type { Dirt } from "./vehicle-dirt.ts";
import { litRooms, roomPanes, type LitRooms } from "./lit-rooms.ts";
import { materialColour, materialLook } from "./materials/gpu-material.ts";
import type { Library } from "./materials/library.ts";
import { linear255 } from "./srgb.ts";
import { disposeWireEdges, wireEdges } from "./wire-look.ts";
import type { LanderPaint } from "./surface-lander.ts";

type V3 = [number, number, number];
type Ground = (x: number, y: number) => number;
/** The liquid over a point, and what it weighs, kg/m³. */
export type AfloatOver = (x: number, y: number) => (Liquid & { density?: number }) | null;

/** A deck to land on, as the kernel's landing verdict takes it (`plan_descent` `deck`). */
export interface BuiltDeck {
  name: string;
  rated_kg: number;
  radius_m: number;
  /** Its top above the design's stern, metres; above the line its hull is drawn from on what floats. */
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
  /** A running light seen only from its own side (running-lights.ts). */
  arc?: { mid_deg: number; half_deg: number };
  /** The floor it stands on, where the design has more than one (ground-levels.ts). */
  on?: number;
}

/** What a part of a flying craft does while it flies: turns about a line through `at`, or beats up and down about it, `rate` times a second. */
export interface Moving {
  how: "turns" | "beats";
  at: V3;
  about: V3;
  rate: number;
  /** How far it beats either way, radians. */
  swing?: number;
}
/** A part that moves in flight: a rotor turns about its own length, and a beating wing about the line it is hinged on. A
 * wheel of blades seen sixty times a second would seem to stand still or run backwards, so they turn as fast as reads well (fudge register, GV3-blades). */
export function movingOf(q: PlacedPart): Moving | null {
  const f = (q.part as { figures?: Record<string, { v: number }> }).figures;
  const c = (k: string) => f?.[k]?.v;
  if (c("turns_hz") !== undefined) {
    const [at, top] = [partToBuild(q, [0, 0, 0]), partToBuild(q, [1, 0, 0])];
    return { how: "turns", at, about: [top[0] - at[0], top[1] - at[1], top[2] - at[2]], rate: c("turns_hz")! };
  }
  if (c("beats_hz") === undefined) return null;
  // A wing's hinge lies along the craft, at its own height and side.
  const hinge = (x: number) => partToBuild(q, [x, c("hinge_y_m") ?? 0, c("hinge_z_m") ?? 0]);
  const [at, on] = [hinge(0), hinge(1)];
  return { how: "beats", at, about: [on[0] - at[0], on[1] - at[1], on[2] - at[2]], rate: c("beats_hz")!, swing: c("swing") ?? 0.5 };
}
/** How far round a moving part is at a moment, radians. */
export const movedBy = (m: Moving, t_s: number): number => (m.how === "turns" ? 2 * Math.PI * ((m.rate * t_s) % 1) : (m.swing ?? 0.5) * Math.sin(2 * Math.PI * ((Math.abs(m.rate) * t_s) % 1)) * Math.sign(m.rate));

/** A design ready to stand on the ground: one mesh with a colour at each corner, and what the ground needs of it. */
export interface BuiltModel {
  positions: Float32Array;
  normals: Float32Array;
  colours: Float32Array;
  /** Where each corner is on its own wall, metres up it and along it: what its plates and grime are drawn by. One point
   * all over where the wall has no joints. */
  uvs: Float32Array;
  indices: Uint32Array;
  /** Its parts drawn to a form of their own (part-form.ts), where they were asked for: what is not in the mesh above. One for each material. */
  formed?: { material: string | null; positions: Float32Array; normals: Float32Array; colours: Float32Array; uvs: Float32Array; moves?: Moving }[];
  /** Its corners in metres, x from the stern. */
  bounds: [V3, V3];
  mesh: ShipMesh;
  /** Its slab, when it has one: what is founded on the ground. */
  slab?: { radius_m: number; sides: number; top_m: number };
  /** With no slab but rooms on legs (room-pieces.ts): where the legs stand, (y, z), and how far out the rooms reach.
   * It is founded as a slab is, level over the highest ground, each leg carried down. */
  legs?: { at: [number, number][]; radius_m: number };
  /** The ground its rooms and legs cover, as a few discs about (y, z): one where they stand together, more where they are spread. */
  ground?: { at: [number, number]; r: number }[];
  /** The ground its rooms cover, each an outline (y, z): what is made up under them on a slope. `legs`: it stands on legs,
   * and has a platform only where they would be long. `hollow`: only its edge stands on the ground, and its foundation is seen from inside too. */
  skirts?: { o: [number, number][]; soil: boolean; legs?: boolean; hollow?: boolean; on?: number }[];
  /** More than one level: its chunks and the ramps between them, the floor each corner of the mesh is on and each foot. */
  floors?: { plan: Floors; of: Uint16Array; feet: { at: [number, number]; on: number }[]; posts: { at: [number, number]; on: number }[] };
  /** Landing pads burnt by the drives that come down on them: each one's top above the stern, its middle (y, z) and its radius. */
  soot?: { top_m: number; at: [number, number]; r_m: number }[];
  /** It is only rows of panels: nothing is trodden round it. */
  field?: boolean;
  /** It is a ship standing on its own legs: where they stand, (y, z). */
  feet?: [number, number][];
  /** Its ways in, (y, z), a little outside each: where a track worn to it ends. */
  doors: [number, number][];
  /** A winged craft by itself (not on its launcher): it stands on its belly, as one rolls to a stop. */
  winged?: boolean;
  /** It stands on these: each wheel's middle in the design's frame (x to the nose, y to the left, z up), and its radius. */
  wheels?: { at: V3; r_m: number }[];
  /** It flies, on blades, wings or jets of its own (fly.ts). */
  flies?: boolean;
  /** It floats: the hull it does so on. Its frame is a vehicle's, x to the bow, y to the left, z up. */
  floats?: Hull;
  /** The deck a craft may land on, when a part of it is one and nothing stands on that part but its marking. */
  deck?: BuiltDeck;
  /** A launch pad's table: what stands on the pad stands on this, its top so far above the stern and its middle at (y, z). */
  table?: { height_m: number; at: [number, number] };
  lamps: BuiltLamp[];
  /** Its clear roofs' panes, each three corners, with the way out of each. */
  glass?: { positions: Float32Array; normals: Float32Array };
  /** Its windows, lit by the rooms behind them; absent: it has no lights, or no windows. */
  rooms?: LitRooms;
  /** The envelope it hangs from, for its name (name-paint.ts), and that part's own colour. */
  lettered?: { host: PlacedPart; name: string; on: V3 };
  /** Ways laid out with it, metres east and north of its middle (ground-tracks.ts). */
  ways?: readonly BuiltWay[];
}

/** The middle of a plate: a wall with no joints is all at this one point of the pattern. */
export const SMOOTH_AT = 1.2;
/** The library material whose plates and grime go over a built thing's own paint (base-ships `built_materials`). */
const WALL = "base-wall";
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

/** A vehicle's lamps look ahead and a little down, onto the ground some way in front of it (fudge register, GV1-wheels). */
const HEADLAMP_DOWN = (6 * Math.PI) / 180;

/** The wheels a build stands on: three or more, with nothing of it lower than they reach (a rover carried on a lander is not what that stands on). */
export function wheelsOf(placed: readonly PlacedPart[], low_m: number): NonNullable<BuiltModel["wheels"]> | null {
  const all = placed.filter((q) => q.part.shape.look === "wheel").map((q) => ({ at: [...frameOf(q).c] as V3, r_m: q.part.shape.radius_m }));
  if (all.length < 3) return null;
  const sole = Math.min(...all.map((w) => w.at[2] - w.r_m));
  return sole <= low_m + 0.1 * Math.min(...all.map((w) => w.r_m)) ? all : null;
}

function lampsOf(placed: readonly PlacedPart[], floorOf: ((key: string) => number) | null, ahead = false): BuiltLamp[] {
  const out: BuiltLamp[] = [];
  for (const q of placed) {
    const l = q.part.light;
    if (!l) continue;
    const { c } = frameOf(q);
    const a = (q.roll_deg * Math.PI) / 180;
    const k = Math.cos(FLOOD_DOWN);
    out.push({ at: [c[0], c[1], c[2]], aim: ahead ? [Math.cos(HEADLAMP_DOWN), 0, -Math.sin(HEADLAMP_DOWN)] : [-Math.sin(FLOOD_DOWN), k * Math.sin(a), k * Math.cos(a)], flux_lm: l.flux_lm, beam_deg: l.beam_deg, ...(l.colour_k !== undefined ? { colour_k: l.colour_k } : {}), ...(l.flash_s ? { flash_s: Math.max(FLASH_MIN_S, l.flash_s) } : {}), ...(floorOf ? { on: floorOf(q.key) } : {}) });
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
    if (!covered) return { name: q.part.name, rated_kg: rated, radius_m: R, height_m: q.part.figures.waterplane_m2 ? (q.part.figures.hull_deep_m?.v ?? 0) - (q.part.figures.hull_keel_m?.v ?? 0) : q.x0 + q.part.shape.length_m };
  }
  return undefined;
}

/** A launch pad's table (launch-pad.ts): the rocket's middle is the pad's own, on top of the mount or the ring. */
const TABLES = ["launch-mount", "launch-ring"];
function tableOf(placed: readonly PlacedPart[]): { height_m: number; at: [number, number] } | undefined {
  const q = placed.filter((p) => TABLES.includes(p.part.shape.roof ?? "")).sort((a, b) => b.x0 + b.part.shape.length_m - a.x0 - a.part.shape.length_m)[0];
  return q && { height_m: q.x0 + q.part.shape.length_m, at: [placed[0]!.y, placed[0]!.z] };
}

/** What stands on the ground among a base's rooms and is no room itself (a dome, a tank, a mast), clipped to nothing: each
 * stands level on ground made up under its own foot, as a room does. Its foot's outline, round. */
function looseFeet(placed: readonly PlacedPart[], floor: number): { key: string; o: [number, number][] }[] {
  return placed.flatMap((q) => {
    const s = q.part.shape;
    if (isRoom(s) || s.look === "table" || q.built.on !== undefined || Math.abs(q.x0 - floor) > 0.3) return [];
    // A ball rests on a point: what is made up under it is most of its width.
    const r = Math.max(0.5, s.radius_m * Math.max(0.6, s.hint === "lathe" ? (s.profile?.[0]?.[1] ?? 1) : 1));
    return [{ key: q.key, o: Array.from({ length: 24 }, (_, i): [number, number] => [q.y + r * Math.cos((i * Math.PI) / 12), q.z + r * Math.sin((i * Math.PI) / 12)]) }];
  });
}

/** Points over the ground a floor covers, so a hump under it is seen: round its `edge` every few metres (its legs say that
 * where it has them), and halfway in. */
function pointsOver(o: readonly [number, number][], edge: boolean): [number, number][] {
  const mid = [0, 1].map((k) => o.reduce((s, p) => s + p[k]!, 0) / o.length) as [number, number];
  const rim = o.flatMap((a, i): [number, number][] => {
    const b = o[(i + 1) % o.length]!;
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3));
    return Array.from({ length: n }, (_, k) => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  });
  return [...(edge ? rim : []), ...rim.map((p): [number, number] => [(p[0] + mid[0]) / 2, (p[1] + mid[1]) / 2]), mid];
}

/** A build as a thing to stand on the ground; null when none of its parts is on the palette. `o.only`: these parts of it
 * alone, where the whole build puts them (a stage that falls away, an arm that swings back). */
export function builtModel(recipe: BuildRecipe, palette: PartsPalette, albedo: Partial<Record<Surface, readonly number[]>> = {}, segments = 28, o: { /** The look library, for a picture that draws `formed`: without it such parts are plain. */ forms?: Library; only?: ReadonlySet<string> } = {}): BuiltModel | null {
  const whole = placeBuild(recipe, palette).placed;
  const placed = o.only ? whole.filter((q) => o.only!.has(q.key)) : whole;
  const forms = o.forms ? placed.filter((q) => formOf(q.part)) : [];
  const formed = new Set(forms.map((q) => q.key));
  // Radiators are stowed on a craft with a drive (as the lander's are); a plant's cooling panels stay out.
  const flies = placed.some((q) => q.part.kind === "engine");
  const all = buildPieces(placed).filter((p) => SURFACE_OF[p.system] && !(flies && p.system === "radiators"));
  // A burnt pad's soot is shaded on what it lies on, not laid over it as cut shapes.
  const pieces = all.filter((p) => p.soot_m === undefined);
  const soot = [...new Map(all.flatMap((p) => (p.soot_m === undefined ? [] : [[p.part ?? "", { top_m: p.x0, at: [p.y, p.z] as [number, number], r_m: p.soot_m }] as const]))).values()];
  if (!pieces.length) return null;
  const mesh = shipMesh({ pieces }, { segments, panel_m: 1 });
  const paint = new Map(placed.map((q) => [q.key, paintOf(q.built.paint)]));
  const rooms = placed.filter((q) => isRoom(q.part.shape)).map(roomAt);
  const tables = placed.filter((q) => q.part.shape.look === "table");
  const loose = rooms.length ? looseFeet(placed, mesh.bounds[0][0]) : [];
  const plan = placed.some((q) => q.part.kind === "deck") || flies ? null : floorsOf(rooms, [...tables, ...loose]);
  /** The floor a part is on: its own, or that of what it is clipped to. */
  const carriers = new Map(placed.map((q) => [q.key, q.built.on]));
  const floorOf = (key: string | undefined): number => {
    for (let k = key; k !== undefined; k = carriers.get(k)) if (plan?.of.has(k)) return plan.of.get(k)!;
    return 0;
  };
  // Cloth, foam and what was grown or heaped has no plates to join.
  const seamless = new Set(placed.filter((q) => isEnvelope(q) || (isRoom(q.part.shape) && roomAt(q).style?.seams === false)).map((q) => q.key));
  const plated = (p: Piece) => p.tone !== "soil" && p.tone !== "dark" && p.tone !== "glass" && !seamless.has(p.part ?? "");
  const byColour = new Map<string, typeof pieces>();
  for (const p of pieces) {
    if (p.part && formed.has(p.part)) continue;
    const k = `${plan ? floorOf(p.part) : ""}${plated(p) ? "+" : ""}|` + (p.tone ? (paintOf(p.hue) ?? TONES[p.tone]).join() : p.part ? (paint.get(p.part)?.join() ?? "") : "");
    (byColour.get(k) ?? (byColour.set(k, []), byColour.get(k)!)).push(p);
  }
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  const of: number[] = [];
  for (const [both, list] of byColour) {
    const k = both.slice(both.indexOf("|") + 1);
    const on = Number.parseInt(both, 10) || 0;
    const joints = both[both.indexOf("|") - 1] === "+";
    const m = shipMesh({ pieces: list }, { segments, panel_m: 1 });
    for (const [surface, b] of Object.entries(m.surfaces) as [Surface, NonNullable<ShipMesh["surfaces"][Surface]>][]) {
      const c = k ? k.split(",").map(Number) : (albedo[surface] ?? HULL);
      const base = pos.length / 3;
      for (const v of b.positions) pos.push(v);
      for (const v of b.normals) nor.push(v);
      for (const v of b.uvs) uvs.push(joints ? v : SMOOTH_AT);
      for (let i = 0; i < b.positions.length / 3; i++) (col.push(c[0]!, c[1]!, c[2]!), plan && of.push(on));
      for (const i of b.indices) idx.push(base + i);
    }
  }
  const held = placed.find(isEnvelope);
  const rooms_lit = litRooms(recipe, placed, pieces, { whole, on: plan ? floorOf : null });
  const panes = placed.flatMap((q) => {
    if (q.part.shape.roof !== "dome") return [];
    const at = roomAt(q);
    return domePanes(q.part.shape).map((p) => p.map(([x, y, z]): V3 => [at.x0 + x, at.y + y, at.z + z]));
  });
  // A gas bag is one smooth skin, however few faces it is drawn with.
  if (held) {
    const { length_m: L, radius_m: r } = held.part.shape;
    for (let i = 0; i < pos.length; i += 3) {
      const [x, y, z] = [pos[i]! - held.x0 - L / 2, pos[i + 1]! - held.y, pos[i + 2]! - held.z];
      const d = Math.hypot(x, y, z);
      if (Math.abs(d - r) < 0.01 * r) ((nor[i] = x / d), (nor[i + 1] = y / d), (nor[i + 2] = z / d));
    }
  }
  const slab = placed.filter((q) => q.part.kind === "deck").sort((a, b) => a.x0 - b.x0 || b.part.shape.radius_m - a.part.shape.radius_m)[0];
  const deck = deckOf(placed);
  const table = tableOf(placed);
  const wheels = slab || rooms.length ? null : wheelsOf(placed, mesh.bounds[0][2]);
  const floats = slab || rooms.length || wheels ? null : floatHullOf(placed);
  // A leg is a room's post, or a row of panels', that starts at the ground.
  const footed = new Set([...rooms.filter((r) => !r.upper), ...tables].map((r) => r.key));
  const posts = slab ? [] : pieces.filter((p) => p.part !== undefined && footed.has(p.part) && p.tone === "trim" && !p.prism && p.x1 - p.x0 > 0.5 && p.x0 <= mesh.bounds[0][0] + 1e-3).map((p) => ({ at: [p.y, p.z] as [number, number], on: floorOf(p.part) }));
  const legs = posts.map((p) => p.at);
  const skirts = slab ? [] : rooms.flatMap((r) => {
    const s = roomSkirt(r, rooms);
    return s ? [{ ...s, ...(plan ? { on: floorOf(r.key) } : {}) }] : [];
  });
  if (!slab) for (const { key, o } of loose) skirts.push({ o, soil: false, ...(plan ? { on: floorOf(key) } : {}) });
  // What sits on the ground is founded as legs are: level over the highest ground under any corner of it.
  const sat = skirts.filter((k) => !k.legs);
  const feet = [...legs, ...sat.flatMap((k) => k.o)];
  const own = feet.length || slab || floats ? null : (gearFeet(forms, mesh.bounds[0][0]) ?? tailFeet(placed, mesh.bounds[0][0]));
  return {
    positions: new Float32Array(pos),
    normals: new Float32Array(nor),
    colours: new Float32Array(col),
    uvs: new Float32Array(uvs),
    indices: new Uint32Array(idx),
    bounds: mesh.bounds,
    mesh,
    ...(forms.length ? { formed: formedOf(forms, paint, o.forms!, albedo.hull ?? HULL, segments < 28 ? segments : 48) } : {}),
    ...(rooms_lit ? { rooms: rooms_lit } : {}),
    ...(slab ? { slab: { radius_m: slab.part.shape.radius_m, sides: slab.part.shape.sides ?? 24, top_m: slab.x0 + slab.part.shape.length_m } } : {}),
    ...(feet.length ? { legs: { at: feet, radius_m: Math.max(...feet.map((p) => Math.hypot(...p))) }, ground: discsOver([...skirts.map((k) => k.o), ...legs.map((p) => [p])]) } : {}),
    ...(own ? { feet: own } : {}),
    ...(skirts.length ? { skirts } : {}),
    ...(plan ? { floors: { plan, of: Uint16Array.from(of), posts, feet: [...posts, ...skirts.flatMap((k) => pointsOver(k.o, !k.legs).map((at) => ({ at, on: k.on ?? 0 })))] } } : {}),
    ...(tables.length && !rooms.length ? { field: true } : {}),
    ...(deck ? { deck } : {}),
    ...(soot.length ? { soot } : {}),
    ...(table ? { table } : {}),
    // One riding a launcher's side, or with boosters on its own, still points up.
    ...(placed.some((q) => q.part.kind === "wing") && !placed.some((q) => q.part.kind === "stage" && q.built.place === "hull") ? { winged: true } : {}),
    ...(wheels ? { wheels } : {}),
    ...(wheels && flyFigures(placed) ? { flies: true } : {}),
    ...(floats ? { floats } : {}),
    doors: rooms.map(doorOf).filter((d) => d !== null),
    lamps: [...lampsOf(placed, plan ? floorOf : null, !!wheels || !!floats), ...runningLights(placed, lightsSetting(recipe, placed)).map(({ key: _on, ...l }): BuiltLamp => ({ ...l, aim: [1, 0, 0] })), ...warningLights(placed).map(({ key, ...l }): BuiltLamp => ({ ...l, aim: [1, 0, 0], ...(plan ? { on: floorOf(key) } : {}) }))],
    ...(panes.length
      ? {
          glass: {
            positions: new Float32Array(panes.flat(2)),
            normals: new Float32Array(panes.flatMap(([a, b, c]) => {
              const n = norm(cross([b![0] - a![0], b![1] - a![1], b![2] - a![2]], [c![0] - a![0], c![1] - a![1], c![2] - a![2]]));
              // Out: up, or away from its middle where a pane stands upright.
              const out = n[0] < 0 ? n.map((v) => -v) : n;
              return [...out, ...out, ...out];
            })),
          },
        }
      : {}),
    ...(held && recipe.name ? { lettered: { host: held, name: recipe.name, on: paint.get(held.key) ?? HULL } } : {}),
    ...(recipe.ways?.length ? { ways: recipe.ways } : {}),
  };
}

/** The parts of a placed build that have a form, drawn to it and gathered by material, and which parts those are: what a
 * craft that moves is drawn from (surface-lander.ts), as what stands here is by `builtModel`. */
export function formedParts(placed: readonly PlacedPart[], library: Library, plain: readonly number[] = HULL): { formed: NonNullable<BuiltModel["formed"]>; keys: ReadonlySet<string> } {
  const forms = placed.filter((q) => formOf(q.part));
  return { formed: formedOf(forms, new Map(placed.map((q) => [q.key, paintOf(q.built.paint)])), library, plain, 48), keys: new Set(forms.map((q) => q.key)) };
}

/** The parts with a form, gathered by material: each corner in the build's frame, its colour the piece's own, the part's paint or the material's. */
function formedOf(parts: readonly PlacedPart[], paint: ReadonlyMap<string, V3 | null>, library: Library, plain: readonly number[], segments: number): NonNullable<BuiltModel["formed"]> {
  const by = new Map<string, Record<"positions" | "normals" | "colours" | "uvs", number[]> & { material: string; moves?: Moving }>();
  for (const q of parts) {
    const moves = movingOf(q);
    for (const s of partShapes(q, segments)) {
      const material = s.material && library.material(s.material) ? s.material : "";
      const own = moves ? `${material}|${q.key}` : material;
      const to = by.get(own) ?? { material, positions: [], normals: [], colours: [], uvs: [], ...(moves ? { moves } : {}) };
      by.set(own, to);
      const c = paintOf(s.colour) ?? (material ? library.resolve(material).colour : (paint.get(q.key) ?? plain));
      const g = s.geometry.index ? s.geometry.toNonIndexed() : s.geometry;
      const [p, n, u] = [g.attributes.position!, g.attributes.normal!, g.attributes.uv!];
      for (let i = 0; i < p.count; i++) {
        to.positions.push(p.getX(i), p.getY(i), p.getZ(i));
        to.normals.push(n.getX(i), n.getY(i), n.getZ(i));
        to.colours.push(c[0]!, c[1]!, c[2]!);
        to.uvs.push(u.getX(i), u.getY(i));
      }
      if (g !== s.geometry) g.dispose();
      s.geometry.dispose();
    }
  }
  return [...by.values()].map((v) => ({ ...(v.moves ? { moves: v.moves } : {}), material: v.material || null, positions: new Float32Array(v.positions), normals: new Float32Array(v.normals), colours: new Float32Array(v.colours), uvs: new Float32Array(v.uvs) }));
}

/**
 * Where landing legs drawn to a form of their own meet the ground, (y, z) in the build: what the form draws at the height
 * the craft stands on, one point to each bunch as seen round its middle, so gear that is one part (the lunar module's) has
 * its feet too, and a leg whose form reaches further than its plain shape stands where it is drawn. What hangs under
 * that (a contact probe) goes into the soil. Null when it has fewer than three; plain legs are `tailFeet`'s.
 */
function gearFeet(forms: readonly PlacedPart[], stern: number): [number, number][] | null {
  const points = forms.filter((q) => q.part.kind === "legs").flatMap((q) => partShapes(q, 24)).flatMap((s) => {
    const p = s.geometry.attributes.position!;
    const out = Array.from({ length: p.count }, (_, i): V3 => [p.getX(i), p.getY(i), p.getZ(i)]);
    s.geometry.dispose();
    return out;
  });
  const low = points.filter((p) => Math.abs(p[0] - stern) < PAD_BAND_M);
  const far = Math.max(0, ...low.map((p) => Math.hypot(p[1], p[2])));
  const round = low.filter((p) => Math.hypot(p[1], p[2]) > far / 2).map((p) => ({ a: Math.atan2(p[2], p[1]), y: p[1], z: p[2] })).sort((p, q) => p.a - q.a);
  if (!round.length) return null;
  // Cut the circle at every gap wider than a pad.
  const bunches: (typeof round)[] = [[]];
  round.forEach((p, i) => {
    if (i && p.a - round[i - 1]!.a > PAD_GAP) bunches.push([]);
    bunches.at(-1)!.push(p);
  });
  if (bunches.length > 1 && round[0]!.a + 2 * Math.PI - round.at(-1)!.a <= PAD_GAP) bunches[0]!.push(...bunches.pop()!);
  const mid = (v: number[]) => (Math.min(...v) + Math.max(...v)) / 2;
  return bunches.length < 3 ? null : bunches.map((b) => [mid(b.map((p) => p.y)), mid(b.map((p) => p.z))]);
}
/** How near the height it stands on a leg's point counts as its foot, metres, and the angle between two feet's edges at the least. */
const PAD_BAND_M = 0.25;
const PAD_GAP = 0.3;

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
  /** Which way it is turned, degrees clockwise from north: its design's north, or a wreck's nose. */
  faces_deg?: number;
  /** How much of a wreck lies in the ground, 0 to 1 of its height; a tenth where nobody says. */
  buried?: number;
  /** What the ground has left on it, a vehicle (vehicle-dirt.ts). */
  dirt?: Dirt;
}

/** How it stands: its own frame in the site's metres, and how far its foundation reaches below its stern. */
export interface BuiltStand {
  origin: V3;
  /** The design's x, y and z in the site's frame (east, north, up): unit columns, right-handed. */
  axes: [V3, V3, V3];
  foundation_m: number;
  /** The made ground under a slab or under rooms that sit on the ground, in the design's frame, when the land falls away. */
  bank?: Bank;
  /** How far each of its floors is lifted over its root's, where it has more than one. */
  levels?: readonly number[];
}

/** Earth banked up to a level floor: its faces, and which of them are the concrete lip at the top. */
export interface Bank {
  positions: number[];
  normals: number[];
  colours: number[];
  indices: number[];
}

const norm = (v: V3): V3 => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

const DEG = Math.PI / 180;
/** The sine and cosine of which way a standing thing is turned. */
const turnOf = (t: Pick<BuiltThing, "faces_deg">): [number, number] => (t.faces_deg ? [Math.sin(t.faces_deg * DEG), Math.cos(t.faces_deg * DEG)] : [0, 1]);
/** Where a point of a standing design (its y east and z north before it is turned) comes to on the site, metres. */
export function onTheGround(t: Pick<BuiltThing, "at_m" | "faces_deg">, [y, z]: readonly [number, number]): [number, number] {
  const [s, c] = turnOf(t);
  return [t.at_m[0] + y * c + z * s, t.at_m[1] - y * s + z * c];
}

/** How far out from its spot a thing covers, metres: plants and rocks keep off this disc. */
export function footprint(t: BuiltThing): number {
  const [lo, hi] = t.model.bounds;
  if (t.model.legs) return t.model.legs.radius_m + 2;
  if ((t.wrecked || t.model.winged || t.model.wheels || t.model.floats) && !t.model.slab) return Math.max((hi[0] - lo[0]) / 2, Math.abs(lo[1]), hi[1]);
  return t.model.slab ? t.model.slab.radius_m * 1.1 : Math.max(-lo[1], hi[1], -lo[2], hi[2]);
}

/**
 * How far from its middle no tree or bush is let stand, metres: one rule for a base, a pad, a craft and the place one
 * comes down, on every world with plants. It is the ground the thing covers and some of its own heights past that: three
 * where people keep the ground (room to see it whole, for fire and for a flame), one where a craft only stands or lands (a
 * tree beside it can't lie across it). Fudge register, LP2-cleared.
 */
export function clearedTo(reach_m: number, height_m: number, kept = true): number {
  return reach_m + (kept ? 3 : 1) * height_m;
}

/** The ground a thing keeps clear of woods. A wreck keeps none but what it lies on (`covers`): nobody has cleared it. */
export function clearing(t: BuiltThing): { x: number; y: number; r: number; kept: boolean }[] {
  if (t.wrecked) return [];
  const [lo, hi] = t.model.bounds;
  const { winged, wheels, floats, slab, legs, skirts, floors, table, deck } = t.model;
  const high = (winged || wheels || floats) && !slab ? hi[2] - lo[2] : hi[0] - Math.max(0, lo[0]);
  // Founded for good, or only stood there. A deck is a place to land and keeps no more than a craft in the wild does, one
  // about as tall as the deck reaches out: a jungle stands close round its pad.
  const kept = !deck && !!(slab || legs || skirts?.length || floors || table);
  return [{ x: t.at_m[0], y: t.at_m[1], r: clearedTo(footprint(t), Math.max(high, deck?.radius_m ?? 0), kept), kept }];
}

/** Which way a wreck with nothing under it lies, radians clockwise from north: as it was laid, else its own way. */
const lies = (t: BuiltThing): number => (t.faces_deg !== undefined ? t.faces_deg * DEG : 2 * Math.PI * keyedShare(`${t.id}/heading`));

/** The most discs one wreck's length is covered with, and how far past its side they reach, m. */
const LYING = { most: 24, past_m: 2 } as const;

/**
 * The ground a thing covers, as discs plants and rocks keep off: one for what stands (its footprint), a few for rooms that
 * are spread about, and for a long
 * wreck a row of them along it, each as wide as it is there, so the woods come up to its sides.
 */
export function covers(t: BuiltThing): { x: number; y: number; r: number }[] {
  const [lo, hi] = t.model.bounds;
  const len = hi[0] - lo[0];
  const wide = Math.max(1, hi[1] - lo[1], hi[2] - lo[2]);
  if (t.model.ground && !t.model.slab) {
    return t.model.ground.map((g) => {
      const [x, y] = onTheGround(t, g.at);
      return { x, y, r: g.r + 2 };
    });
  }
  if (!t.wrecked || t.model.slab || t.model.legs || len < 2 * wide) return [{ x: t.at_m[0], y: t.at_m[1], r: footprint(t) }];
  const n = Math.min(LYING.most, Math.ceil((3 * len) / wide));
  const side = Array.from({ length: n }, () => [Infinity, -Infinity] as [number, number]);
  for (const b of Object.values(t.model.mesh.surfaces))
    for (let i = 0; b && i < b.positions.length; i += 3) {
      const k = side[Math.min(n - 1, Math.max(0, Math.floor(((b.positions[i]! - lo[0]) / len) * n)))]!;
      // One that rolled as it came down may lie on any side.
      const y = b.positions[i + 1]!;
      const out = t.faces_deg !== undefined ? null : Math.hypot(y, b.positions[i + 2]!);
      k[0] = Math.min(k[0], out === null ? y : -out);
      k[1] = Math.max(k[1], out ?? y);
    }
  const h = lies(t);
  const [e, m] = [Math.sin(h), Math.cos(h)];
  return side.flatMap(([a, b], i) => {
    if (a > b) return [];
    const [along, across] = [((i + 0.5) / n - 0.5) * len, (a + b) / 2];
    return [{ x: t.at_m[0] + along * e - across * m, y: t.at_m[1] + along * m + across * e, r: Math.max((b - a) / 2, len / n / 2) + LYING.past_m }];
  });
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

/** A vehicle on its wheels: settled as a craft is on its feet, its own frame laid along the ground. */
function onWheels(t: BuiltThing, wheels: NonNullable<BuiltModel["wheels"]>, ground: Ground): BuiltStand {
  const n = wheels.length;
  const mid = [0, 1].map((k) => wheels.reduce((a, w) => a + w.at[k]!, 0) / n) as [number, number];
  const sole = Math.min(...wheels.map((w) => w.at[2] - w.r_m));
  // Feet as the rest reads them: to the right and ahead of the middle, in order round.
  const feet = wheels.map((w): [number, number] => [-(w.at[1] - mid[1]), w.at[0] - mid[0]]).sort((a, b) => Math.atan2(a[1], a[0]) - Math.atan2(b[1], b[0]));
  const h = lies(t);
  const rest = settle({ feet, com: Math.max(0, (t.model.mesh.hull_bounds[0][2] + t.model.mesh.hull_bounds[1][2]) / 2 - sole), stroke: 0 }, 1, (h * 180) / Math.PI, t.at_m, ground);
  return wheelStand(wheels, [t.at_m[0], t.at_m[1], rest.base_m], h, rest.slope);
}

/** A vehicle with the middle of its wheels' treads at a point, facing `heading` (radians, clockwise from north), its floor along a slope (rise per metre east and north). */
export function wheelStand(wheels: NonNullable<BuiltModel["wheels"]>, at: readonly [number, number, number], heading: number, slope: readonly [number, number]): BuiltStand {
  const mid = [0, 1].map((k) => wheels.reduce((a, w) => a + w.at[k]!, 0) / wheels.length) as [number, number];
  const sole = Math.min(...wheels.map((w) => w.at[2] - w.r_m));
  const [e, n] = [Math.sin(heading), Math.cos(heading)];
  const z = norm([-slope[0], -slope[1], 1]);
  const x = norm([e, n, slope[0] * e + slope[1] * n]);
  const y = cross(z, x);
  const origin = [0, 1, 2].map((k) => at[k]! - x[k]! * mid[0] - y[k]! * mid[1] - z[k]! * sole);
  return { origin: [origin[0]!, origin[1]!, origin[2]!], axes: [x, y, z], foundation_m: 0 };
}

/** What floats, level: at the top of the liquid under its middle, or on the ground where there is none. `at`: its middle. */
export function floatStand(m: Pick<BuiltModel, "bounds">, h: Hull, at: readonly [number, number], heading: number, ground: number, l: (Liquid & { density?: number }) | null): BuiltStand {
  const [e, n] = [Math.sin(heading), Math.cos(heading)];
  const mid = (m.bounds[0][0] + m.bounds[1][0]) / 2;
  return { origin: [at[0] - e * mid, at[1] - n * mid, l ? lineOf(h, l.density, l) : ground + h.keel_m], axes: [[e, n, 0], [-n, e, 0], [0, 0, 1]], foundation_m: 0 };
}

/** How a built thing stands on the drawn ground (see the head of this file). */
export function standBuilt(t: BuiltThing, ground: Ground, wet?: AfloatOver): BuiltStand {
  const [lo, hi] = t.model.bounds;
  const len = Math.max(1e-3, hi[0] - lo[0]);
  // A wreck's way of lying is its own, the same on every screen and every visit. What had a slab under it is still on
  // it, subsided to one side; anything else lies along the ground.
  if (t.wrecked && !t.model.slab && !t.model.legs) {
    const h = lies(t);
    // One laid down on purpose lies as it was drawn, its top up.
    const roll = t.faces_deg !== undefined ? 0 : 2 * Math.PI * keyedShare(`${t.id}/roll`);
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
    // What was dug in by its fall lies through what stands between its ends.
    const mid: V3 = [t.at_m[0], t.at_m[1], (a + b) / 2 + (t.buried === undefined ? over : 0) + (1 - 2 * (t.buried ?? 0.1)) * r];
    const half = lo[0] + len / 2;
    return { origin: [mid[0] - x[0] * half, mid[1] - x[1] * half, mid[2] - x[2] * half], axes: [x, y, z], foundation_m: 0 };
  }
  if (t.model.wheels) return onWheels(t, t.model.wheels, ground);
  if (t.model.floats) return floatStand(t.model, t.model.floats, t.at_m, lies(t), ground(...t.at_m), wet?.(...t.at_m) ?? null);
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
    const [s, c] = turnOf(t);
    const land = (y: number, z: number) => ground(...onTheGround(t, [y, z]));
    const axes: BuiltStand["axes"] = [[0, 0, 1], [c, -s, 0], [s, c, 0]];
    const floors = t.wrecked ? undefined : t.model.floors;
    if (floors) {
      const level = chunkLevels(floors.plan, floors.feet, land);
      const root = level[0]!;
      const levels = level.map((v) => v - root);
      const lift = (on: number, y: number, z: number) => liftOf(floors.plan, levels, on, y, z).up;
      // A floor on legs stands on them while they are short, and past that on ground made up under it, as the rest do.
      const deep = new Map<number, number>();
      for (const p of floors.posts) deep.set(p.on, Math.max(deep.get(p.on) ?? 0, lift(p.on, ...p.at) + root - land(...p.at)));
      const rims = (t.model.skirts ?? []).filter((k) => !k.legs || (deep.get(k.on ?? 0) ?? 0) > LEGS_MOST_M).map((k) => ({ ...k, rise: (y: number, z: number) => lift(k.on ?? 0, y, z) }));
      const bank = bankUnder(rims, lo[0], (y, z) => land(y, z) - root, t.model.doors);
      return { origin: [t.at_m[0], t.at_m[1], root - lo[0]], axes, foundation_m: Math.max(0, ...deep.values()) + 0.3, levels, ...(bank ? { bank } : {}) };
    }
    const zs = t.model.legs?.at.map((p) => land(...p));
    const g = zs ? { hi: Math.max(...zs), lo: Math.min(...zs) } : overDisc(ground, t.at_m, reach);
    if (t.wrecked) {
      const h = 2 * Math.PI * keyedShare(`${t.id}/heading`);
      const lean = SUBSIDED[0] + (SUBSIDED[1] - SUBSIDED[0]) * keyedShare(`${t.id}/lean`);
      const x = norm([Math.sin(h) * Math.sin(lean), Math.cos(h) * Math.sin(lean), Math.cos(lean)]);
      const z = norm(cross(x, [1, 0, 0]));
      const at = g.hi - x[2] * lo[0];
      return { origin: [t.at_m[0] - x[0] * lo[0], t.at_m[1] - x[1] * lo[0], at], axes: [x, cross(z, x), z], foundation_m: g.hi - g.lo + 0.3 + reach * Math.tan(lean) };
    }
    const rims = t.model.slab ? [{ o: slabRim(t.model.slab), soil: false }] : (t.model.skirts ?? []).filter((k) => !k.legs || g.hi - g.lo > LEGS_MOST_M);
    const bank = g.hi - g.lo > 0.05 ? bankUnder(rims, lo[0], (y, z) => land(y, z) - g.hi, t.model.doors) : null;
    return { origin: [t.at_m[0], t.at_m[1], g.hi - lo[0]], axes, foundation_m: g.hi - g.lo + 0.3, ...(bank ? { bank } : {}) };
  }
  const rest = settle(shipFooting(t.model.mesh, undefined, t.model.feet), len, 0, t.at_m, ground);
  const x = norm([-rest.slope[0], -rest.slope[1], 1]);
  const z = norm(cross(x, [1, 0, 0]));
  const y = cross(z, x);
  return { origin: [t.at_m[0] - x[0] * lo[0], t.at_m[1] - x[1] * lo[0], rest.base_m - x[2] * lo[0]], axes: [x, y, z], foundation_m: 0 };
}

/** Everything here as it stands on the drawn ground. A rocket on a launch pad's slab stands on the pad's table and not on
 * the ground under it, so a pack may stand its rocket at a real pad without knowing how that pad is built. One rocket to a
 * pad, the nearest its middle; what has a slab, rooms or wings of its own, or lies wrecked, stays on the ground. */
export function standThings(things: readonly BuiltThing[], ground: Ground, wet?: AfloatOver): { thing: BuiltThing; stand: BuiltStand }[] {
  const out = things.map((thing) => ({ thing, stand: standBuilt(thing, ground, wet) }));
  for (const pad of [...out]) {
    const [m, slab] = [pad.thing.model.table, pad.thing.model.slab];
    if (!m || !slab || pad.thing.wrecked) continue;
    const off = (t: BuiltThing) => Math.hypot(t.at_m[0] - pad.thing.at_m[0], t.at_m[1] - pad.thing.at_m[1]);
    const free = ({ thing: t }: { thing: BuiltThing }) => !t.wrecked && !t.model.winged && !t.model.floats && !t.model.slab && !t.model.legs && off(t) < slab.radius_m;
    const rocket = out.filter(free).sort((a, b) => off(a.thing) - off(b.thing))[0];
    if (!rocket) continue;
    const at: V3 = builtPoint(pad.stand, [pad.thing.model.bounds[0][0] + m.height_m, ...m.at]);
    const lo = rocket.thing.model.bounds[0][0];
    out[out.indexOf(rocket)] = { thing: { ...rocket.thing, at_m: [at[0], at[1]] }, stand: { origin: [at[0], at[1], at[2] - lo], axes: [[0, 0, 1], [1, 0, 0], [0, 1, 0]], foundation_m: 0 } };
  }
  return out;
}

/** Where a lamp of the design is in the site's frame, on the floor it stands on. */
export function lampPoint(t: BuiltThing, s: BuiltStand, l: BuiltLamp): V3 {
  const up = s.levels && t.model.floors ? liftOf(t.model.floors.plan, s.levels, l.on ?? 0, l.at[1], l.at[2]).up : 0;
  return builtPoint(s, [l.at[0] + up, l.at[1], l.at[2]]);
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

/** A slab's outline, a little wider than it: corners as ship-mesh's flat-sided body puts them (the radius is to the flats). */
function slabRim(slab: { radius_m: number; sides: number }): [number, number][] {
  const n = slab.sides;
  const R = (slab.radius_m * 1.02) / Math.cos(Math.PI / n);
  return Array.from({ length: n }, (_, i) => [R * Math.cos(((2 * i + 1) * Math.PI) / n), R * Math.sin(((2 * i + 1) * Math.PI) / n)]);
}

/** A made bank stands at 45 degrees, as reinforced fill does, under a lip of concrete; it is followed out this far at most, m
 * (authored for the picture, fudge register "Built things on the ground"). */
const BANK = { lip_m: 0.5, along_m: 3, out_m: 40 } as const;
/** Legs longer than this give way to made ground, m; and before a door the bank is a way down, a fall for each metre out
 * (both authored, the same row). */
const LEGS_MOST_M = 1.5;
const DOOR_FALL = 0.4;

/** The ground made up to level floors on a slope: from each outline a lip, then a bank out and down to where it meets the
 * land. `land` is its height over the design's stern at a point of the design's (y, z), and `rise` the floor's over that
 * (none: level with it). Before one of its `doors` the bank is gentle enough to walk. */
function bankUnder(rims: readonly { o: readonly (readonly [number, number])[]; soil: boolean; hollow?: boolean; rise?: (y: number, z: number) => number }[], stern: number, land: (y: number, z: number) => number, doors: readonly (readonly [number, number])[] = []): Bank | null {
  const out: Bank = { positions: [], normals: [], colours: [], indices: [] };
  const quad = (p: readonly V3[], c: V3, away: readonly [number, number]) => {
    let n = cross([p[1]![0] - p[0]![0], p[1]![1] - p[0]![1], p[1]![2] - p[0]![2]], [p[2]![0] - p[0]![0], p[2]![1] - p[0]![1], p[2]![2] - p[0]![2]]);
    if (Math.hypot(...n) < 1e-9) n = [1, 0, 0];
    n = norm(n);
    const back = n[1] * away[0] + n[2] * away[1] < 0;
    if (back) n = [-n[0], -n[1], -n[2]];
    const base = out.positions.length / 3;
    for (const v of p) (out.positions.push(...v), out.normals.push(...n), out.colours.push(...c));
    out.indices.push(...(back ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]).map((i) => base + i));
  };
  for (const { o, soil, hollow, rise = () => 0 } of rims) {
    const fall = (p: readonly [number, number]) => land(...p) - rise(...p);
    const turn = Math.sign(o.reduce((s, a, i) => s + a[0] * o[(i + 1) % o.length]![1] - o[(i + 1) % o.length]![0] * a[1], 0)) || 1;
    const ways = o.map((a, i): [number, number] => {
      const b = o[(i + 1) % o.length]!;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [(turn * (b[1] - a[1])) / l, (-turn * (b[0] - a[0])) / l];
    });
    const lip = soil ? 0 : BANK.lip_m;
    /** Where the bank from a point of the rim meets the land: (x, y, z). */
    const foot = (p: readonly [number, number], w: readonly [number, number]): V3 => {
      const up = rise(...p);
      const k = doors.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 4.5) ? DOOR_FALL : 1;
      let d = 0;
      while (d < BANK.out_m && land(p[0] + w[0] * d, p[1] + w[1] * d) - up < -lip - k * d) d += 0.5;
      const [y, z] = [p[0] + w[0] * d, p[1] + w[1] * d];
      return [stern + up + Math.min(-lip, land(y, z) - up) - 0.3, y, z];
    };
    o.forEach((a, i) => {
      const b = o[(i + 1) % o.length]!;
      const [w0, w, w1] = [ways[(i + o.length - 1) % o.length]!, ways[i]!, ways[(i + 1) % o.length]!];
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / BANK.along_m));
      const between = (p: readonly [number, number], q: readonly [number, number]): [number, number] => {
        const l = Math.hypot(p[0] + q[0], p[1] + q[1]);
        return l > 0.2 ? [(p[0] + q[0]) / l, (p[1] + q[1]) / l] : [q[0], q[1]];
      };
      const rim = Array.from({ length: n + 1 }, (_, k): [number, number] => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
      const feet = rim.map((p, k) => foot(p, k === 0 ? between(w0, w) : k === n ? between(w, w1) : w));
      for (let k = 0; k < n; k++) {
        const [p, q] = [rim[k]!, rim[k + 1]!];
        // Nothing to make up where the floor is on the land already.
        if (fall(p) > -0.05 && fall(q) > -0.05) continue;
        const [a0, b0] = [stern + rise(...p), stern + rise(...q)];
        if (lip) quad([[a0, ...p], [b0, ...q], [b0 - lip, ...q], [a0 - lip, ...p]], CONCRETE, w);
        quad([[a0 - lip, ...p], [b0 - lip, ...q], feet[k + 1]!, feet[k]!], TONES.soil, w);
        if (hollow) quad([[a0, ...p], [b0, ...q], [stern + Math.min(rise(...q), land(...q)) - 0.3, ...q], [stern + Math.min(rise(...p), land(...p)) - 0.3, ...p]], CONCRETE, [-w[0], -w[1]]);
      }
    });
  }
  return out.indices.length ? out : null;
}

/** Bare concrete's reflectance and a wreck's scorched share of its own: authored for the picture (fudge register, "Built things on the ground"). */
const CONCRETE: V3 = [0.3, 0.29, 0.27];
const SCORCHED = 0.45;

/** The share of a lamp's light its own glass and housing scatter all round (authored for the picture, fudge register "Built things on the ground"). */
const STRAY = 0.004;
/** How bright a lamp's face is toward an eye along `d`, over its brightness down its beam. */
export const faceShare = (l: Pick<BuiltLamp, "beam_deg">, aim: V3, d: V3): number => Math.max(STRAY, beamShare({ aim, beam_deg: l.beam_deg }, d));

/** A design's corners with each floor at its own height, and the ways its faces look: a ramp's lean with it. */
export function lifted(m: Pick<BuiltModel, "positions" | "normals" | "floors">, levels: readonly number[]): { positions: Float32Array; normals: Float32Array } {
  const [positions, normals] = [m.positions.slice(), m.normals.slice()];
  const { plan, of } = m.floors!;
  for (let i = 0; i < of.length; i++) {
    const { up, slope } = liftOf(plan, levels, of[i]!, positions[3 * i + 1]!, positions[3 * i + 2]!);
    positions[3 * i] = positions[3 * i]! + up;
    if (!slope[0] && !slope[1]) continue;
    const n = norm([normals[3 * i]!, normals[3 * i + 1]! - slope[0] * normals[3 * i]!, normals[3 * i + 2]! - slope[1] * normals[3 * i]!]);
    normals.set(n, 3 * i);
  }
  return { positions, normals };
}

export interface BuiltOnGround {
  readonly group: Group;
  /** The things to draw and how each stands; `lit` lights their lamps at `lamp_rgb` radiance for a lamp `lamp_r_m` in radius.
   * `library` gives the wall panels over their paint (absent: plain). `soil` is the bare ground's own reflectance there, for what is heaped up from it; absent: a plain brown. */
  set(things: readonly { thing: BuiltThing; stand: BuiltStand }[], lamp: { lit: boolean; rgb: readonly number[]; r_m: (flux_lm: number) => number; /** The light of a lit room's brightest wall, day or night (lit-rooms.ts `ROOM_NITS`). */ room?: readonly number[] }, soil?: V3 | null, library?: Library | null): void;
  /** The same things, standing otherwise: for what moves, frame by frame. In the order they were set. */
  repose(stands: readonly BuiltStand[]): void;
  /** One of them stands elsewhere now: a vehicle being driven. */
  move(id: string, stand: BuiltStand): void;
  /** One of them is flying: its rotors and wings as they are at a moment, s. */
  fly(id: string, t_s: number): void;
  /** `t_s` is the lamps' clock, for those that flash; null: steady. */
  /** `wire`: which Wireframe look, in that style. */
  place(eye: readonly [number, number, number], look: "true" | "3d" | "wireframe", t_s?: number | null, wire?: WireAsk): void;
  dispose(): void;
}

/** Two faces that turn by more than this meet in an edge the Chart draws, degrees: a round tank keeps its rims, not its sides. */
const OUTLINE_DEG = 28;
/** The Chart's own look for what is built: paper inside, ink along every edge. The faces stand a hair back, so their edges are whole. */
export function chartMaterials(paint: LanderPaint): { paper: MeshBasicNodeMaterial; inkLine: LineBasicNodeMaterial } {
  const paper = new MeshBasicNodeMaterial({ side: DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  paper.colorNode = paint.paper;
  const inkLine = new LineBasicNodeMaterial();
  inkLine.colorNode = paint.ink;
  return { paper, inkLine };
}
/** A shape's edges in ink, shown or not; made the first time they are asked for. */
export function outline(p: { mesh: Mesh; line?: LineSegments }, ink: LineBasicNodeMaterial, on: boolean): void {
  if (on && !p.line) {
    p.line = new LineSegments(wireEdges(p.mesh.geometry, OUTLINE_DEG), ink);
    p.line.frustumCulled = false;
    p.mesh.add(p.line);
  }
  if (p.line) p.line.visible = on;
}

/** Soot's own reflectance, and the most of a pad's middle it covers: authored for the picture (fudge register, "Built things on the ground"). */
const SOOT_IS = 0.012;
const SOOT_MOST = 0.88;
/**
 * How much soot lies on a point of a pad, 0 to 1: thick where the drives come down, thrown outward in streaks that thin
 * to nothing before the rim, blotched as it was laid by many landings. By where the point is on the pad, so it lies on
 * plates, seams and paint alike.
 */
function sootOn(s: NonNullable<BuiltModel["soot"]>[number]): Node<"float"> {
  const q = positionGeometry.yz.sub(vec2(...s.at)).div(float(s.r_m)) as Node<"vec2">;
  const r = q.length();
  const way = q.div(max(r, float(1e-3)));
  const ray = mx_noise_float(vec3(way.x.mul(5), way.y.mul(5), r.mul(0.8)) as Node<"vec3">);
  const fine = mx_noise_float(vec3(way.x.mul(17), way.y.mul(17), r.mul(2.5).add(7)) as Node<"vec3">);
  const blot = mx_noise_float(vec3(q.x.mul(6), q.y.mul(6), float(3)) as Node<"vec3">);
  // The streaks start a little way out: in the middle every one of them runs together.
  const out = r.add(ray.mul(0.34).add(fine.mul(0.14)).mul(smoothstep(float(0.05), float(0.4), r))).add(blot.mul(0.05));
  const lies = float(1).sub(smoothstep(float(0.05), float(0.95), out));
  // Only its top: not the slab's sides, nor what stands on it.
  const near = float(1).sub(smoothstep(float(0.05), float(0.08), positionGeometry.x.sub(float(s.top_m)).abs()));
  return lies.mul(lies).mul(near).mul(SOOT_MOST) as Node<"float">;
}

const CLEAN = new Vector4(0, 0, 0, 0);
/** What a vehicle's meshes bring its material: the dirt, and from where its wheels stand how far up it gets, m, by how much there is. */
const dirtOn = (d: Dirt, wheels: NonNullable<BuiltModel["wheels"]>): [Vector4, Vector4] => {
  const foot = Math.min(...wheels.map((w) => w.at[2] - w.r_m));
  const r = Math.max(...wheels.map((w) => w.r_m));
  return [new Vector4(...d.rgb, d.share), new Vector4(foot, r * (2.2 + 2.4 * d.share), d.wet, 0)];
};

export function createBuilt(paint: LanderPaint): BuiltOnGround {
  const group = new Group();
  const uLamp = uniform(new Vector3(0, 0, 0));
  // Soil heaped on a room or banked under it was dug where it lies, so it has that ground's own colour.
  const uSoil = uniform(new Vector3(...TONES.soil));
  const authored = attribute("albedo", "vec3") as Node<"vec3">;
  const albedo = select(distance(authored, vec3(...TONES.soil)).lessThan(float(1e-4)), uSoil, authored) as Node<"vec3">;
  let dressedBy: Library | null = null;
  /** Wall panels over the paint, at their own size in metres: what tells the eye how big a wall is. */
  const walled = (c: Node<"vec3">) => {
    if (!dressedBy?.material(WALL)) return c;
    const at = attribute("uv", "vec2") as Node<"vec2">;
    return select(distance(at, vec2(SMOOTH_AT, SMOOTH_AT)).lessThan(float(1e-5)), c, materialColour(dressedBy, WALL, c, at)) as Node<"vec3">;
  };
  // A vehicle's dirt: its colour and how much, and in its own frame where its wheels stand, how high up it gets and whether it is
  // mud. Each mesh brings its own, so every vehicle shares these materials, and nothing else built pays for them.
  const uDirt = uniform(new Vector4()).onObjectUpdate(({ object }) => (object?.userData as { dirt?: [Vector4, Vector4] } | undefined)?.dirt?.[0] ?? CLEAN);
  const uOver = uniform(new Vector4()).onObjectUpdate(({ object }) => (object?.userData as { dirt?: [Vector4, Vector4] } | undefined)?.dirt?.[1] ?? CLEAN);
  /** How much of the paint is hidden: thick on the wheels and low down, ragged where it ends; dry dust lies thin on what faces up as well. */
  const dirty = () => {
    const p = positionGeometry;
    const low = float(1).sub(smoothstep(float(0), uOver.y, p.z.sub(uOver.x)));
    const patchy = mx_noise_float(p.mul(1.7) as Node<"vec3">).mul(0.45).add(mx_noise_float(p.mul(8.3) as Node<"vec3">).mul(0.25));
    const thick = smoothstep(float(-0.22), float(0.3), low.add(patchy).add(uDirt.w).sub(1.12));
    const film = max(normalGeometry.z, float(0)).mul(0.45).add(0.12).mul(uDirt.w).mul(float(1).sub(uOver.z.mul(0.7)));
    return max(thick.mul(0.82), film).mul(smoothstep(float(0), float(0.05), uDirt.w)) as Node<"float">;
  };
  const uShade = (s: number, driven = false) => {
    const m = new MeshBasicNodeMaterial({ side: DoubleSide });
    const c = walled(albedo).mul(s) as Node<"vec3">;
    m.colorNode = paint.lit(driven ? (mix(c, uDirt.xyz, dirty()) as Node<"vec3">) : c);
    return m;
  };
  /** A pad's own material: the walls' own, darkened where the drives that come down on it have burnt it. One for each design. */
  const sootMats = new Map<BuiltModel, MeshBasicNodeMaterial>();
  const sooted = (m: BuiltModel) => {
    const had = sootMats.get(m);
    if (had) return had;
    const mat = new MeshBasicNodeMaterial({ side: DoubleSide });
    mat.colorNode = paint.lit(m.soot!.reduce((c, s) => mix(c, vec3(SOOT_IS), sootOn(s)) as Node<"vec3">, walled(albedo)));
    sootMats.set(m, mat);
    return mat;
  };
  /** A formed part's material, lit as the ground is; `s` is a wreck's scorching. Made once for each. */
  const formedMats = new Map<string, MeshBasicNodeMaterial>();
  const formedMat = (material: string | null, s: number, driven = false) => {
    const key = `${material ?? ""}|${s}|${driven ? 1 : 0}`;
    const had = formedMats.get(key);
    if (had) return had;
    const m = new MeshBasicNodeMaterial({ side: DoubleSide });
    const look = material && dressedBy?.material(material) ? materialLook(dressedBy, material, authored, attribute("uv", "vec2")) : null;
    if (driven) {
      // Dirt is dull whatever it lies on, and what it lies on shows no shine through it.
      const d = dirty().toVar();
      const c = mix((look?.colour ?? authored).mul(s), uDirt.xyz, d) as Node<"vec3">;
      m.colorNode = look ? paint.lit(c, { ...look, rough: mix(look.rough, float(0.95), d) as Node<"float">, metal: look.metal.mul(float(1).sub(d)) as Node<"float"> }) : paint.lit(c);
    } else m.colorNode = look ? paint.lit(look.colour.mul(s), look) : paint.lit(authored.mul(s) as Node<"vec3">);
    formedMats.set(key, m);
    return m;
  };
  let whole = uShade(1);
  let burnt = uShade(SCORCHED);
  let driven = uShade(1, true);
  const footing = new MeshBasicNodeMaterial({ side: DoubleSide });
  footing.colorNode = paint.lit(albedo);
  // Clear panes: all that shows of them is what they send back, more the flatter the look along them. They cast no shadow.
  const pane = new MeshBasicNodeMaterial({ side: DoubleSide, transparent: true, depthWrite: false });
  if (paint.glass) pane.colorNode = paint.glass;
  let glazed: Mesh[] = [];
  const panesLit = roomPanes(paint);
  let movers: { id: string; mesh: Mesh; moves: Moving }[] = [];
  const lampMat = new MeshBasicNodeMaterial();
  lampMat.colorNode = paint.lamp(uLamp);
  // One more material for each colour and each beat a marker flashes at.
  const beats = new Map<string, { mat: MeshBasicNodeMaterial; on: { value: number }; l: BuiltLamp }>();
  const beatOf = (l: BuiltLamp) => {
    const id = `${l.flash_s ?? 0}|${l.lit ?? ""}|${l.colour_nm ?? ""}`;
    const had = beats.get(id);
    if (had) return had;
    const on = uniform(1);
    const mat = new MeshBasicNodeMaterial();
    mat.colorNode = paint.lamp(uLamp.mul(vec3(...hueOf(l))).mul(on) as Node<"vec3">);
    const b = { mat, on, l };
    beats.set(id, b);
    return b;
  };
  const ink = new MeshBasicNodeMaterial();
  ink.colorNode = paint.ink;
  const { paper, inkLine } = chartMaterials(paint);
  const wires = createWireShapes(paint.wire);
  const ball = new SphereGeometry(1, 24, 16);
  // One geometry per design, however many of it stand here.
  const footGeom = (f: { positions: number[]; normals: number[]; indices: number[] }) => {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(f.positions), 3));
    g.setAttribute("normal", new BufferAttribute(new Float32Array(f.normals), 3));
    g.setAttribute("albedo", new BufferAttribute(new Float32Array(Array.from({ length: f.positions.length / 3 }, () => CONCRETE).flat()), 3));
    g.setIndex(f.indices);
    return g;
  };
  const formedGeoms = (m: BuiltModel) =>
    (m.formed ?? []).map((f) => {
      const g = new BufferGeometry();
      for (const [name, v, n] of [["position", f.positions, 3], ["normal", f.normals, 3], ["albedo", f.colours, 3], ["uv", f.uvs, 2]] as const) g.setAttribute(name, new BufferAttribute(v, n));
      return g;
    });
  /** A design on several levels as it stands here: its corners lifted with their floors, and its legs. */
  const liftedOf = (m: BuiltModel, stand: BuiltStand) => {
    const { plan, posts } = m.floors!;
    const { positions, normals } = lifted(m, stand.levels!);
    const body = new BufferGeometry();
    body.setAttribute("position", new BufferAttribute(positions, 3));
    body.setAttribute("normal", new BufferAttribute(normals, 3));
    body.setAttribute("albedo", new BufferAttribute(m.colours, 3));
    body.setAttribute("uv", new BufferAttribute(m.uvs, 2));
    body.setIndex(new BufferAttribute(m.indices, 1));
    const f = legsDown(posts.map((p) => p.at), 0);
    // Four sides of four corners to a leg, the first two of each at its top.
    for (let i = 0; i < f.positions.length / 3; i++) {
      const p = posts[Math.floor(i / 16)]!;
      f.positions[3 * i] = m.bounds[0][0] + liftOf(plan, stand.levels!, p.on, ...p.at).up - (i % 4 < 2 ? 0 : stand.foundation_m);
    }
    return { body, foot: posts.length ? footGeom(f) : null, formed: formedGeoms(m) };
  };
  const geoms = new Map<BuiltModel, { body: BufferGeometry; foot: BufferGeometry | null; formed: BufferGeometry[] }>();
  const geomOf = (m: BuiltModel) => {
    const had = geoms.get(m);
    if (had) return had;
    const body = new BufferGeometry();
    body.setAttribute("position", new BufferAttribute(m.positions, 3));
    body.setAttribute("normal", new BufferAttribute(m.normals, 3));
    body.setAttribute("albedo", new BufferAttribute(m.colours, 3));
    body.setAttribute("uv", new BufferAttribute(m.uvs, 2));
    body.setIndex(new BufferAttribute(m.indices, 1));
    let foot: BufferGeometry | null = null;
    if (m.slab || m.legs) {
      const stern = m.bounds[0][0];
      const onLegs = new Set(m.skirts?.flatMap((k) => k.o));
      const f = m.slab ? foundation(m.slab, stern) : legsDown(m.legs!.at.filter((p) => !onLegs.has(p)), stern);
      foot = footGeom(f);
    }
    const g = { body, foot, formed: formedGeoms(m) };
    geoms.set(m, g);
    return g;
  };
  let banks: BufferGeometry[] = [];
  /** Each lamp's glass: where it is and looks in the site's frame, and its size when it faces the eye. */
  let bulbs: { mesh: Mesh; l: BuiltLamp; at: V3; aim: V3; r_m: number; of: number; id: string }[] = [];
  let parts: { mesh: Mesh; lit: MeshBasicNodeMaterial; line?: LineSegments }[] = [];
  let at: { root: Group; origin: V3; id: string }[] = [];
  let look = "";
  const put = (root: Group, geo: BufferGeometry, lit: MeshBasicNodeMaterial) => {
    const m = new Mesh(geo, lit);
    m.frustumCulled = false;
    root.add(m);
    parts.push({ mesh: m, lit });
    return m;
  };
  const turnTo = (root: Group, [x, y, z]: BuiltStand["axes"]) => root.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(new Vector3(...x), new Vector3(...y), new Vector3(...z)));
  return {
    group,
    repose(stands) {
      stands.forEach((s, i) => {
        const a = at[i];
        if (a) turnTo(a.root, s.axes), (a.origin = s.origin);
      });
      for (const b of bulbs) {
        const s = stands[b.of];
        if (s) (b.at = builtPoint(s, b.l.at)), (b.aim = builtWay(s, b.l.aim));
      }
    },
    set(things, lamp, soil, library) {
      if (library && library !== dressedBy) {
        dressedBy = library;
        whole.dispose();
        burnt.dispose();
        driven.dispose();
        for (const m of formedMats.values()) m.dispose();
        formedMats.clear();
        for (const m of sootMats.values()) m.dispose();
        sootMats.clear();
        [whole, burnt, driven] = [uShade(1), uShade(SCORCHED), uShade(1, true)];
      }
      uSoil.value.set(...(soil ?? TONES.soil));
      group.clear();
      for (const b of banks) (disposeWireEdges(b), b.dispose());
      banks = [];
      bulbs = [];
      parts = [];
      glazed = [];
      movers = [];
      at = [];
      look = "";
      uLamp.value.set(lamp.rgb[0] ?? 0, lamp.rgb[1] ?? 0, lamp.rgb[2] ?? 0);
      panesLit.light(lamp.room);
      for (const [n, { thing, stand }] of things.entries()) {
        const own = stand.levels ? liftedOf(thing.model, stand) : null;
        if (own) banks.push(own.body, ...own.formed, ...(own.foot ? [own.foot] : []));
        const g = own ?? geomOf(thing.model);
        const root = new Group();
        turnTo(root, stand.axes);
        const dirt = thing.dirt && thing.model.wheels && !thing.wrecked ? dirtOn(thing.dirt, thing.model.wheels) : null;
        const meshes = [
          ...(thing.model.indices.length ? [put(root, g.body, dirt ? driven : thing.wrecked ? burnt : thing.model.soot ? sooted(thing.model) : whole)] : []),
          ...g.formed.map((f, i) => {
            const own = thing.model.formed![i]!;
            const m = put(root, f, formedMat(own.material, thing.wrecked ? SCORCHED : 1, !!dirt));
            if (own.moves) movers.push({ id: thing.id, mesh: m, moves: own.moves });
            return m;
          }),
        ];
        if (dirt) for (const m of meshes) m.userData["dirt"] = dirt;
        const clear = thing.model.glass;
        if (clear && paint.glass && !thing.wrecked) {
          const panes = new BufferGeometry();
          panes.setAttribute("position", new BufferAttribute(clear.positions, 3));
          panes.setAttribute("normal", new BufferAttribute(clear.normals, 3));
          banks.push(panes);
          const m = new Mesh(panes, pane);
          m.frustumCulled = false;
          m.userData["glows"] = true;
          root.add(m);
          glazed.push(m);
        }
        const lit = thing.wrecked ? null : thing.model.rooms;
        if (lit) {
          const up = own && lit.of ? lifted({ ...lit, floors: { ...thing.model.floors!, of: lit.of } }, stand.levels!) : lit;
          const m = panesLit.mesh(lit, up.positions, up.normals);
          banks.push(m.geometry);
          root.add(m);
          glazed.push(m);
        }
        if (stand.bank) {
          const made = new BufferGeometry();
          made.setAttribute("position", new BufferAttribute(new Float32Array(stand.bank.positions), 3));
          made.setAttribute("normal", new BufferAttribute(new Float32Array(stand.bank.normals), 3));
          made.setAttribute("albedo", new BufferAttribute(new Float32Array(stand.bank.colours), 3));
          made.setIndex(stand.bank.indices);
          banks.push(made);
          put(root, made, footing);
        }
        if (g.foot && stand.foundation_m > 0 && !(stand.bank && thing.model.slab)) {
          const f = put(root, g.foot, footing);
          const stern = thing.model.bounds[0][0];
          if (!own) ((f.scale.x = stand.foundation_m), (f.position.x = stern * (1 - stand.foundation_m)));
        }
        // Lamps shrink to nothing rather than hide, so the first lit frame builds nothing new (as the lander's do).
        if (!thing.wrecked)
          for (const l of thing.model.lamps) {
            const b = put(root, ball, l.flash_s || l.colour_nm ? beatOf(l).mat : lampMat);
            const at = lampPoint(thing, stand, l);
            const up = stand.levels ? at[2] - builtPoint(stand, l.at)[2] : 0;
            b.position.set(l.at[0] + up, l.at[1], l.at[2]);
            const r_m = lamp.lit ? lamp.r_m(l.flux_lm) : 0;
            b.scale.setScalar(r_m);
            bulbs.push({ mesh: b, l, at, aim: builtWay(stand, l.aim), r_m, of: n, id: thing.id });
          }
        group.add(root);
        at.push({ root, origin: stand.origin, id: thing.id });
      }
      const used = new Set(things.map((t) => t.thing.model));
      for (const [m, g] of geoms) if (!used.has(m)) ([g.body, g.foot, ...g.formed].forEach((b) => b && (disposeWireEdges(b), b.dispose())), geoms.delete(m));
      for (const [m, mat] of sootMats) if (!used.has(m)) (mat.dispose(), sootMats.delete(m));
    },
    move(id, stand) {
      for (const a of at) if (a.id === id) ((a.origin = stand.origin), turnTo(a.root, stand.axes));
      for (const b of bulbs) if (b.id === id) ((b.at = builtPoint(stand, b.l.at)), (b.aim = builtWay(stand, b.l.aim)));
    },
    fly(id, t_s) {
      for (const { mesh, moves } of movers.filter((m) => m.id === id)) {
        mesh.quaternion.setFromAxisAngle(new Vector3(...moves.about), movedBy(moves, t_s));
        const p = new Vector3(...moves.at);
        mesh.position.copy(p).sub(p.clone().applyQuaternion(mesh.quaternion));
      }
    },
    place(eye, l, t_s = null, wire = { look: "lines" }) {
      for (const b of beats.values()) b.on.value = flashAt(b.l.flash_s, t_s, b.l.lit);
      for (const { root, origin } of at) root.position.set(origin[0] - eye[0], origin[1] - eye[1], origin[2] - eye[2]);
      // A floodlight's face is bright only to an eye in its beam: from behind or beside, what shows is the light its glass
      // scatters. The ball shrinks to that share of its face, so the glare the picture spreads from it shrinks as well.
      for (const b of bulbs) {
        const d: V3 = [eye[0] - b.at[0], eye[1] - b.at[1], eye[2] - b.at[2]];
        b.mesh.scale.setScalar(b.r_m * Math.sqrt(faceShare(b.l, b.aim, norm(d))));
      }
      const now = l === "wireframe" ? `${l}|${wireAskKey(wire)}` : l;
      if (now !== look) {
        look = now;
        for (const g of glazed) g.visible = l === "true";
        for (const p of parts) {
          const round = p.mesh.geometry === ball;
          if (!round) outline(p, inkLine, l === "3d");
          if (l === "wireframe") wires.show(p.mesh, wire);
          else wires.leave(p.mesh, l === "true" ? p.lit : round ? ink : paper);
        }
      }
    },
    dispose() {
      for (const g of geoms.values()) for (const x of [g.body, g.foot, ...g.formed]) if (x) (disposeWireEdges(x), x.dispose());
      for (const m of [...formedMats.values(), ...sootMats.values(), whole, burnt, driven, footing, pane, lampMat, ink, paper, inkLine, ...[...beats.values()].map((b) => b.mat)]) m.dispose();
      panesLit.dispose();
      ball.dispose();
      wires.dispose();
    },
  };
}
