// A craft that comes down belly first and stands on its feet (a design whose lander says `belly_down`): its build drawn in
// each of its two states, engines astern and feet folded for the air, engines and feet down for the ground, as the
// Shipyard's own states put them (ship-states.ts). Its frame is the build's: x to the nose, y across, z up, metres.
import { litRooms, type LitRooms } from "./lit-rooms.ts";
import { lightsSetting, partLamps, runningLights, type ShipLamp } from "./running-lights.ts";
import { Matrix4, Vector3 } from "three";
import { nozzleOf, type PartsPalette, type ShipState } from "../../ui-contract/src/index.ts";
import { bellHeat, bellOf } from "./drive-light.ts";
import { BELL_K } from "./landing-film.ts";
import { paintOf, TONES } from "./ground-built.ts";
import { buildPieces, partToBuild, placeBuild, type BuildRecipe, type PlacedPart } from "./ship-build.ts";
import { shipMesh, SURFACE_OF } from "./ship-mesh.ts";
import { shipPose } from "./ship-states.ts";

type V3 = [number, number, number];

export interface PosedShip {
  positions: Float32Array;
  normals: Float32Array;
  /** Linear albedo, and 1 where it is heat shield (its face glows in the air), for each vertex. */
  colours: Float32Array;
  hot: Float32Array;
  /** On an engine's bell, how hot its wall runs there as a share of the bell's mean; 0 everywhere else. */
  bells: Float32Array;
  /** Where each vertex is on its own flat face, metres: along the ship and across it (a texture keeps to the part as it moves). */
  coords: Float32Array;
  /** Where each vertex was on the ship before anything moved, metres: what its livery is painted by. */
  places: Float32Array;
  /** The faces by what covers them. */
  faces: Record<Cover, Uint32Array>;
  bounds: [V3, V3];
  /** Which vertices are which part's: from one, up to another. */
  moves: { key: string; from: number; to: number }[];
}

/** Painted plate, heat tiles, or bare frames, bells and doors, or glass. */
export type Cover = "plate" | "tiles" | "frames" | "glass";

/**
 * A craft's livery (a design's `look`): library materials for its plate and tiles, bands of colour, and its number.
 * Presentation only. Places are metres in the build's own frame.
 */
export interface Livery {
  plate?: string;
  tiles?: string;
  /** Its frames', legs' and bells' own colour. */
  frames?: string;
  /** How far up from the belly the air's soot has crept, metres. */
  soot_m?: number;
  /** Bands painted round it: between two places along (`x`) or up (`z`). */
  bands?: { x?: [number, number]; z?: [number, number]; colour: string; stripes?: boolean }[];
  /** Its number, stencilled on both sides (null: none): digits, where its middle is along and up, and how high. */
  number?: { digits: string; at: [number, number]; high_m: number; colour: string } | null;
  /** How long and hard its hull has worked, 0 (fresh from the yard) to 1 (battered): how far its panels differ, and how
   * worn their edges are. Absent: livery.ts `hullIs` says. */
  wear?: number;
  /** False: no hatches, vents or caps are made up for it (a real craft, known panel by panel). */
  fittings?: boolean;
}

/** The craft in both states, and where it stands, burns and is lit from. */
export interface BellyShip {
  entry: PosedShip;
  landed: PosedShip;
  /** How its moving parts stand part of the way down (0 in the air, 1 on the ground), carried from where they are when down. */
  onTheWay(k: number): ReadonlyMap<string, Matrix4>;
  /** The hull with its tiles: what meets the air. */
  hull: [V3, V3];
  /** Its feet's soles when they are down. */
  feet: V3[];
  /** Its legs in the order of its feet, where they all slide straight down and can go further both ways (each in and out from where it stands, metres). */
  legs?: { keys: string[]; in_m: number; out_m: number };
  /** What it does next once it stands (a ramp let down, its knees bent), its engines as they are: what its maker calls it,
   * how long it takes, its parts part of the way there, and how much further each leg reaches then (legs' own order, metres). */
  next?: { name: string; s: number; onTheWay(k: number): ReadonlyMap<string, Matrix4>; lean_m: number[] };
  /** How wide each foot's sole is, and how tall its legs stand, metres. */
  sole_m: { width: number; leg: number };
  /** Its nozzles when they are down: each mouth's middle and radius. */
  jets: { at: V3; r_m: number }[];
  /** Its light parts and its running lights, where they are with its feet down. */
  lamps: ShipLamp[];
  /** Its windows, lit from inside (lit-rooms.ts): none in what folds or turns on the way down. */
  rooms?: LitRooms;
  /** Just ahead of its nose, at the height of its deck, from the middle of its feet and its soles: along and up, metres. */
  bow: [number, number];
}

const HULL: V3 = [0.4, 0.4, 0.4];

/** How hot an engine's bell runs at each of a piece's points, as a share of its mean (`bellHeat`); null for a piece that is not the bell. */
function bellShares(q: PlacedPart, at: ArrayLike<number>): number[] | null {
  const { length_m: L, radius_m: R, solids, profile } = q.part.shape;
  const rings = nozzleOf(solids)?.stations.map((s) => [s.at, Math.max(...s.corners.map((c) => Math.hypot(...c))) * R] as const);
  const own = bellOf(profile);
  const [long, throat, exit] = rings ? [rings[rings.length - 1]![0], rings[rings.length - 1]![1], rings[0]![1]] : [own.long, own.throat * R, R];
  const lip = new Vector3(...partToBuild(q, [0, 0, 0]));
  const way = new Vector3(...partToBuild(q, [L, 0, 0])).sub(lip).divideScalar(L);
  const v = new Vector3();
  const out: number[] = [];
  for (let i = 0; i < at.length; i += 3) {
    v.fromArray(at as number[], i).sub(lip);
    const along = v.dot(way);
    if (along > long * L + 0.01) return null;
    out.push(bellHeat(BELL_K, v.addScaledVector(way, -along).length(), throat, exit) / BELL_K);
  }
  return out;
}

/** Things in order round their own middle, seen from above. */
function roundOf<T>(all: readonly T[], at: (t: T) => V3): T[] {
  const p = all.map((t) => ({ t, p: at(t) }));
  const mid = p.reduce((a, q) => a + q.p[0] / p.length, 0);
  return p.sort((a, b) => Math.atan2(a.p[1], a.p[0] - mid) - Math.atan2(b.p[1], b.p[0] - mid)).map((q) => q.t);
}

/** The build in both states; null when it has no part on the palette, no feet or no engine to stand it up. */
export function bellyShip(recipe: BuildRecipe, states: readonly ShipState[], palette: PartsPalette, segments = 12): BellyShip | null {
  const { placed } = placeBuild(recipe, palette);
  const pieces = buildPieces(placed).filter((p) => SURFACE_OF[p.system] && p.system !== "radiators");
  if (!pieces.length) return null;
  const by = new Map(placed.map((q) => [q.key, q]));
  const lo: V3 = [Infinity, Infinity, Infinity];
  const hi: V3 = [-Infinity, -Infinity, -Infinity];
  const drawn = (state: ShipState | null): { ship: PosedShip; moved: ReadonlyMap<string, Matrix4> } => {
    const { moved } = shipPose(placed, state, state, 1);
    const pos: number[] = [];
    const nor: number[] = [];
    const col: number[] = [];
    const hot: number[] = [];
    const bells: number[] = [];
    const faces: Record<Cover, number[]> = { plate: [], tiles: [], frames: [], glass: [] };
    const crd: number[] = [];
    const plc: number[] = [];
    const bounds: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    const moves: PosedShip["moves"] = [];
    const v = new Vector3();
    for (const p of pieces) {
      const from = pos.length / 3;
      const q = p.part ? by.get(p.part) : undefined;
      const m = q ? moved.get(q.key) : undefined;
      // A raised box on a painted hold is a door or a locker of the hull's own, painted and plated with it, not a bare frame.
      const door = p.tone === "trim" && q?.part.kind === "bay" && !!q.built.paint;
      const c = p.tone && !door ? TONES[p.tone] : (paintOf(q?.built.paint) ?? HULL);
      const shield = q?.part.kind === "shield";
      const body = q && ["tank", "bay", "habitat", "shell", "shield"].includes(q.part.kind) && !m;
      for (const b of Object.values(shipMesh({ pieces: [p] }, { segments, panel_m: 1 }).surfaces)) {
        const base = pos.length / 3;
        const bell = q?.part.kind === "engine" ? bellShares(q, b.positions) : null;
        const flat = !!p.prism || !!p.sides || p.shape !== "body";
        for (let i = 0; i < b.positions.length; i += 3) {
          v.fromArray(b.positions, i);
          const [nx, ny, nz] = [b.normals[i]!, b.normals[i + 1]!, b.normals[i + 2]!];
          const across = Math.hypot(ny, nz);
          // A round part's own coordinates run round it; a flat face's are measured on the face.
          if (!flat) crd.push(b.uvs[(i / 3) * 2]!, b.uvs[(i / 3) * 2 + 1]!);
          else if (across > 0.5) crd.push(v.x, (nz * v.y - ny * v.z) / across);
          else crd.push(v.y, nx < 0 ? -v.z : v.z);
          plc.push(v.x, v.y, v.z);
          if (m) v.applyMatrix4(m);
          pos.push(v.x, v.y, v.z);
          [v.x, v.y, v.z].forEach((x, k) => {
            (bounds[0][k] = Math.min(bounds[0][k]!, x)), (bounds[1][k] = Math.max(bounds[1][k]!, x));
            if (body && k !== 2) (lo[k] = Math.min(lo[k]!, x)), (hi[k] = Math.max(hi[k]!, x));
            // The fins stand above the hull: its height is its rooms' and tanks'.
            if (body && k === 2 && q.part.kind !== "shell") (lo[2] = Math.min(lo[2]!, x)), (hi[2] = Math.max(hi[2]!, x));
          });
          v.fromArray(b.normals, i);
          if (m) v.transformDirection(m);
          nor.push(v.x, v.y, v.z);
          col.push(...c);
          hot.push(shield ? 1 : 0);
          bells.push(bell?.[i / 3] ?? 0);
        }
        const cover: Cover = shield ? "tiles" : p.tone === "dark" ? "glass" : (p.tone && !door) || !q?.built.paint ? "frames" : "plate";
        for (const i of b.indices) faces[cover].push(base + i);
      }
      if (q) moves.push({ key: q.key, from, to: pos.length / 3 });
    }
    return { ship: { positions: new Float32Array(pos), normals: new Float32Array(nor), colours: new Float32Array(col), hot: new Float32Array(hot), bells: new Float32Array(bells), coords: new Float32Array(crd), places: new Float32Array(plc), faces: { plate: new Uint32Array(faces.plate), tiles: new Uint32Array(faces.tiles), frames: new Uint32Array(faces.frames), glass: new Uint32Array(faces.glass) }, bounds, moves }, moved };
  };
  // How it stands and how it meets the air, by name; a craft that has neither named stands in its first and flies in its next.
  const named = (id: string) => states.find((s) => s.id === id);
  const stands = named("landed") ?? states[0] ?? null;
  const flies = named("entry") ?? states[1] ?? stands;
  const down = drawn(stands);
  const up = drawn(flies);
  const carried = (key: string, at: V3): V3 => {
    const m = down.moved.get(key);
    return m ? (new Vector3(...at).applyMatrix4(m).toArray() as V3) : at;
  };
  // In order round the craft, as its footing wants them.
  const legs = roundOf(placed.filter((q) => q.part.kind === "legs"), (q) => carried(q.key, partToBuild(q, [q.part.shape.length_m / 2, 0, 0])));
  const slides = legs.map((q): [number, number] | null => {
    const m = q.part.motion;
    const at = m?.kind === "slide" ? m.poses[stands?.poses?.[q.key] ?? ""] : undefined;
    if (!m || at === undefined) return null;
    const [a, b] = [carried(q.key, partToBuild(q, [0, 0, 0])), carried(q.key, partToBuild(q, [m.axis[0], m.axis[1], m.axis[2]]))];
    const all = Object.values(m.poses);
    return a[2] - b[2] > 0.99 * Math.hypot(...m.axis) ? [at - Math.min(...all), Math.max(...all) - at] : null;
  });
  const reach = slides.length && slides.every((s) => s && s[0] > 0 && s[1] > 0) ? { keys: legs.map((q) => q.key), in_m: Math.min(...slides.map((s) => s![0])), out_m: Math.min(...slides.map((s) => s![1])) } : null;
  const sole_m = { width: 2 * Math.max(0, ...legs.map((q) => q.part.shape.radius_m)), leg: Math.max(0, ...legs.map((q) => q.part.shape.length_m)) };
  const feet = legs.map((q): V3 => {
    const c = carried(q.key, partToBuild(q, [q.part.shape.length_m / 2, 0, 0]));
    return [c[0], c[1], down.ship.bounds[0][2]];
  });
  const jets = placed.filter((q) => q.part.kind === "engine").map((q) => ({ at: carried(q.key, partToBuild(q, [0, 0, 0])), r_m: 0.8 * q.part.shape.radius_m }));
  if (feet.length < 3 || !jets.length) return null;
  const lamps = [...partLamps(placed), ...runningLights(placed, lightsSetting(recipe, placed))].map((l) => ({ ...l, at: carried(l.key, l.at) }));
  const mid = feet.reduce((a, f) => a + f[0] / feet.length, 0);
  const bow: [number, number] = [hi[0] - mid + 0.5, (lo[2] + hi[2]) / 2 - down.ship.bounds[0][2]];
  /** Each moving part between two states, carried from where it is with the craft standing. */
  const between = (a: ShipState | null, b: ShipState | null) => (k: number) => {
    const { moved } = shipPose(placed, a, b, k);
    const out = new Map<string, Matrix4>();
    for (const key of new Set([...moved.keys(), ...down.moved.keys()])) {
      const back = down.moved.get(key)?.clone().invert() ?? new Matrix4();
      out.set(key, (moved.get(key)?.clone() ?? new Matrix4()).multiply(back));
    }
    return out;
  };
  const onTheWay = between(flies, stands);
  const asNow = (to: ShipState) => placed.every((q) => q.part.kind !== "engine" || to.poses?.[q.key] === stands?.poses?.[q.key]);
  const then = (reach && stands?.to?.map((t) => ({ s: t.s, to: named(t.state) })).find(({ to }) => to && to !== flies && asNow(to))) || null;
  const pose = (q: PlacedPart, at: ShipState | null) => q.part.motion?.poses[at?.poses?.[q.key] ?? ""] ?? 0;
  const next = then && { name: then.to!.name ?? then.to!.id, s: then.s ?? 10, onTheWay: between(stands, then.to!), lean_m: legs.map((q) => pose(q, then.to!) - pose(q, stands)) };
  const rooms = litRooms(recipe, placed.filter((q) => !down.moved.has(q.key) && !up.moved.has(q.key)), [], { whole: placed });
  return { ...(rooms ? { rooms } : {}), onTheWay, entry: up.ship, landed: down.ship, hull: [lo, hi], feet, ...(reach ? { legs: reach } : {}), ...(next ? { next } : {}), sole_m, jets, lamps, bow };
}
