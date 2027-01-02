// The ship builder's model (CM14a, compound ships design 8A.4, 8B.1 and rulings 14A.2 to 14A.4, with Alex's two modes
// of 27 Nov 11:47): a ship is palette parts clipped at their connection points, kept as a recipe. This file lays a
// recipe out as the designer's pieces (so the plans and the 3D model draw it exactly as they draw any ship), sets a
// plan's budgets beside what is built, and turns a ship the old generator laid out into parts (so the catalogue opens
// in the builder until every ship is saved as parts).
//
// Nothing here is physics: placing is geometry. What the parts carry (masses, walls, trusses, tank loads, thrust and
// exhaust, the ship record) is the kernel's `ship_sums` of the recipe (SS1, crates/sse-nav/src/build.rs), worked out
// by the editable ship blocks; this file only lays it beside the drawing and words it.

import { builtShut, hangLeaves, layDoor, leafOf, takesDoor, type BuiltDoor, type DoorRoom } from "./doors.ts";
import { gateDoor, isRoom, roomPieces, type RoomAt } from "./room-pieces.ts";
import type { RockShape } from "./mined-rock.ts";
import { solidPieces, standingShape } from "./solid-pieces.ts";
import type { Looks } from "./materials/library.ts";
import { gapWords, massFromWords, shieldWords, stretchPart, type Part, type PartKind, type PartsPalette, type RoomStyle, type ShipSums, type ShipTotals } from "../../ui-contract/src/index.ts";
import { needsFrom, type DesignShip, type Needs, type Piece, type ShipLayout, type SystemKind } from "./ship-design.ts";

/** The builder's paint swatches (the mock-up's): a build's own colours, kept in its recipe like its name. */
export const PAINT_SWATCHES: readonly string[] = ["#C8402A", "#E0A030", "#2E7D5B", "#2B5FA8", "#5B3F8C", "#ECEFF4", "#3A3F47", "#151619"];

/** Where a part sits on the one it clips to: in front of it, behind it, on its hull, inside its bay, or standing out
 * from one of its side ports (its own axis turned to the port's facing: a station module off a node, a truss across). */
export type BuildPlace = "front" | "behind" | "hull" | "bay" | "port";

/** A part's own axes in the build's frame, column by column: along it (stern to nose), across it, and up. */
export type Axes = [number, number, number, number, number, number, number, number, number];
export const SQUARE: Axes = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** One part of a build: a palette part, resized, clipped to another (none for the root), turned and painted. */
/** How a stage comes home on its own engines to a tower's arms. How many of its engines burn is counted from its middle out. */
export interface ComesHome {
  /** What it keeps in its tanks on the way up, tonnes, and the share of its engines' full push it climbs on (missing: all). */
  keep_t: number;
  push?: number;
  /** How long it drifts before it burns back, and how long it takes from its letting go to the arms (missing: as long as burns least). */
  wait_s?: number;
  takes_s?: number;
  burn: number;
  /** The engines it lands on, in turn: each lot hands over once it falls no faster than `to_m_s`. */
  land: { count: number; to_m_s?: number }[];
  least_thrust: number;
  /** How it meets the air, tail first. */
  area_m2: number;
  cd: number;
  nose_radius_m: number;
  heat_limit_w_cm2: number;
  g_limit: number;
  touchdown_m_s: number;
  /** What the arms hold it by, over its nozzles, metres. */
  held_m: number;
}

export interface BuiltPart {
  key: string;
  part: string;
  length_m?: number;
  radius_m?: number;
  /** How wide its stern and nose are, as shares of its radius (0 a point, 1 full width), on a part that tapers. */
  ends?: [number, number];
  /** Off the axis: how far its stern end leans in towards the axis, metres (out when negative), its nose end staying
   * where it is: a booster's skirt or a fairing drawn in to the engines. A picture value: leaning a section over keeps
   * its room. */
  lean_m?: number;
  /** The same for its nose end: with both, a part off the axis lies closer in than where it was clipped; the nose alone
   * draws a spar in to a point ahead. */
  lean_nose_m?: number;
  on?: string;
  place?: BuildPlace;
  /** On the hull: the share along the carrier from its stern (0) to its nose (1), and the clock (0 up, 90 to +y). */
  along?: number;
  clock_deg?: number;
  /** On the hull: held this far off it, metres (a pod on struts, a drive out on pylons); missing rests on it. */
  out_m?: number;
  /** A plate standing out from a hull (a strut, a wing): its tip is carried this far towards the nose, metres (astern when
   * negative). A picture value: a slanted plate keeps its area. */
  tip_m?: number;
  /** The builder's turn about the joint (a recipe value, never a kernel fact). */
  turn_deg?: number;
  /** At a port: which of the carrier's port points (its id, `port1`...); missing is its first port not yet taken. */
  point?: string;
  /** Turned end for end: nose to nose in front, tail to tail behind, nose first into a port (a CSM docked to its
   * lander, a Soyuz on a station's aft port). */
  flip?: boolean;
  /** At a port: lying across it instead of standing out from it, centred on the port and resting on it (a truss on
   * its saddle over a lab). It runs along the carrier's across axis, or its up when the port faces across. */
  across?: boolean;
  /** In front or behind, off the axis: this far out at `clock_deg` (an engine in a cluster under its stage). */
  ring_m?: number;
  /** Its mass is already inside this placed part's own figure (a launcher's engines: a stage's dry mass counts them),
   * so the sum says so and does not count it twice. */
  mass_in?: string;
  /** On a rocket's way up it lets go by itself, with all that is clipped to it: so many seconds after the second stage
   * lights, or once the air no longer heats what it covers (an escape tower, a fairing, a ring between two stages). */
  lets_go?: { after_s?: number; name?: string };
  /** A stage that flies back to its pad once it is let go, and how (stage-home.ts). */
  comes_home?: ComesHome;
  /** It has nothing to stand on and comes down into a tower's arms: how far up it they take it (over its lowest point, m),
   *  and the design of the rocket it flies up on, which the pad is sized for. */
  caught?: { held_m: number; rocket: string };
  /** No running light is put on it, wherever the slider stands, and it has no lit windows: its makers have no use for light. A picture value. */
  unlit?: boolean;
  /** What a tank holds (a base-nav fuel id); missing is the ship's first fuel. */
  fuel?: string;
  /** A finish or a colour (#rrggbb). */
  paint?: string;
  /** A room: the way it is built (the palette's `room_styles`), and how deep soil is heaped over it, metres. */
  style?: string;
  cover_m?: number;
  /** A room: what its first wall carries, over what its part says (a store given a door of its own). */
  opening?: "door" | "gate" | "blind";
  /** A door craft can go through (doors.ts), on a part with room in it. It stands open unless `shut`, until a
   * state says otherwise. A garage's own gate is such a door too, and is shut unless this says false. */
  door?: BuiltDoor;
  shut?: boolean;
  /** Its door, or gate, opens by itself for a craft that comes to dock or park, unless this is false. */
  visitors?: boolean;
  /** A landing marking: the number painted in its ring, for a place with more than one pad. */
  number?: number;
  /** A drive whose figures its part does not give yet (a tech advance's): the push and exhaust speed stated by the
   * record it came from, with that record named. */
  drive?: { thrust_n: number; exhaust_km_s: number; src: string };
  /** In front: set back into what it is clipped to this far, metres (a lift down a pit). */
  sink_m?: number;
  /** A small asteroid (BM5): whose lump it is and what was cut from it. A picture value: its figures are its part's. */
  rock?: RockShape;
  /** Copies clipped together round a hull ("Clip on x2" to "x4"): they share this id and move and paint together. */
  sym?: string;
}

/** A build: everything needed to rebuild the same ship anywhere. Saved with the construct in place of the old style recipe. */
export interface BuildRecipe {
  format: "sse.build/1";
  name: string;
  parts: BuiltPart[];
  /** The ship's fuels, first is the one tanks hold unless a tank says otherwise. */
  fuels?: string[];
  crew?: number;
  cargo_t?: number;
  /** The catalogue ship it was opened from. */
  from?: string;
  /** Structure no part counts yet (tank walls, frame, wiring): carried over from the catalogue record a build was
   * opened from, until the parts' own masses are read, and said so. */
  structure_t?: number;
  /** Build to a plan: the record whose needs set the budgets (Alex: "fix the basic capabilities of a ship"). */
  plan?: DesignShip;
  /** Fit-out (Alex 29 Nov 02:17, on the designer): shielding round the crew rooms, aluminium-equivalent g/cm2, the
   * measure the route planner's dose sums read (NAV ship `shield`). */
  shield_g_cm2?: number;
  /** Fit-out: crew fittings by the palette's fitting id, each a count (seats, couches, berths). */
  fittings?: Record<string, number>;
  /** Materials and textures of the build's own (a texturized finish, YD9), kept with it like its name: presentation
   * only, never read by a sum. A part's `paint` may name one of these materials. */
  looks?: Looks;
  /** Its running lights, 0 (none) to 1 (as many as fit), put where its shape says (running-lights.ts). Absent: the
   * middle on a craft with engines. Presentation only, never read by a sum. */
  running_lights?: number;
  /** Ways laid on the ground round it (BM1): each through its points, metres east and north of the build's own middle. */
  ways?: BuiltWay[];
  /** Rock its mine has given for each square metre of its rooms, m: its pit is dug on by that much when rooms are added
   * (mine-growth.ts). Read by no sum. */
  mined_m?: number;
  /** What says which vehicles a base keeps, so more come as it grows (base-vehicles.ts). Read by no sum. */
  fleet?: Fleet;
  /** For a base that carries no `fleet` yet: what it is for and the look of what it drives, where its rooms do not say. */
  drives?: { purpose?: string; look?: string };
}

/** A base's vehicles, as rules kept with its build: the jobs it has them for, and what chose them. */
export interface Fleet {
  /** People for each square metre its rooms cover. */
  people_m2: number;
  seed: number;
  look: string;
  /** The words of its spot that its vehicles answer to. */
  words: string[];
  jobs: { id: string; each: number; from: number; most: number; by: string; at?: string[]; only_there?: boolean }[];
  /** People for each one after the first, on land and afloat, whatever the jobs ask for. A build kept before there was one has as many as its jobs ask. */
  after_first?: { land: number; afloat: number };
}

/** A way over the ground: trodden by feet, rutted by wheels, or made (graded and rolled, or laid). */
export interface BuiltWay {
  kind: "path" | "track" | "road";
  points: [number, number][];
  /** Half its width, m, where it is not its kind's own (ground-tracks.ts): a crawlerway's lane, a runway. */
  half_m?: number;
}

/** A part placed: its resized palette part, where its stern sits on the axis, and its centre line off the axis. */
export interface PlacedPart {
  key: string;
  part: Part;
  x0: number;
  y: number;
  z: number;
  /** Panels and dishes: which way they reach (degrees, clock), from where they meet the carrier. */
  roll_deg: number;
  built: BuiltPart;
  /** Its centre and its own axes in the build's frame. Missing (or square axes) is a part on a line parallel to x,
   * its centre at x0 plus half its length: every part was, before ports and flips. */
  c?: [number, number, number];
  m?: Axes;
  /** At a port: which of the carrier's ports it took. */
  point?: string;
  /** A room's style, found in the palette. */
  style?: RoomStyle;
  /** With a door: the part as its pack gives it, before the opening was cut. */
  whole?: Part;
  /** With a door, or a gate of its own: the room behind it. */
  behind?: DoorRoom;
}

/** A build with only one of its parts left, standing where it began: a capsule that comes home alone. No part named, or none so called: as it is. */
export function onlyPart(build: BuildRecipe | undefined, key: string | undefined): BuildRecipe | undefined {
  const it = key ? build?.parts.find((p) => p.key === key) : undefined;
  if (!build || !it) return build;
  const { on: _on, place: _place, along: _along, clock_deg: _clock, out_m: _out, ...alone } = it;
  void [_on, _place, _along, _clock, _out];
  return { ...build, parts: [alone] };
}

/** What holds a floating build up: such a build hangs with its x upwards. */
export const isEnvelope = (q: PlacedPart) => q.built.part === "envelope";

/** A connection point not yet used, where the builder offers a clip. */
export interface FreePoint {
  key: string;
  place: BuildPlace;
  /** Where it is, in the layout frame (after the stern is moved to 0). */
  at: [number, number, number];
  size_m: number;
  /** Hull points: the share along and clock a part dropped there takes. */
  along?: number;
  clock_deg?: number;
  /** A port point's id, for a part dropped there; `flip` for the nose-to-nose offer at a free front. */
  point?: string;
  flip?: boolean;
  /** Which way it faces in the layout frame (a unit vector): a front along the part's axis, a behind against it, a port
   * as the part gives it. Hull stations face out from the axis. */
  facing?: [number, number, number];
  /** What may pass across it, as the part gives it. */
  lines?: string[];
  label: string;
}

const SYSTEM_OF: Record<PartKind, SystemKind> = {
  stage: "tanks",
  engine: "drive",
  tank: "tanks",
  habitat: "crew",
  node: "spine",
  truss: "spine",
  power: "sensors",
  solar: "wings",
  radiator: "radiators",
  bay: "bay",
  deck: "cargo",
  pod: "cargo",
  sensor: "sensors",
  dish: "sensors",
  shield: "shield",
  legs: "legs",
  wing: "wings",
  weapon: "sensors",
  light: "sensors",
  shell: "spine",
  decoration: "spine",
  drive: "drive",
  store: "tanks",
};

const FLAT: readonly string[] = ["panel", "dish"];

/** A part as built: the palette's, stretched and widened to the recipe's size by its own law. */
export function partAsBuilt(b: BuiltPart, palette: PartsPalette): { part: Part; note?: string } | null {
  const p = palette.parts.find((x) => x.id === b.part);
  if (!p) return null;
  const slant = <T extends { part: Part }>(r: T): T =>
    b.tip_m && r.part.shape.hint === "panel" ? { ...r, part: { ...r.part, shape: { ...r.part.shape, sweep_m: (r.part.shape.sweep_m ?? 0) - b.tip_m } } } : r;
  if (b.length_m === undefined && b.radius_m === undefined && b.ends === undefined) return slant({ part: p });
  return slant(stretchPart(p, { ...(b.length_m !== undefined ? { length_m: b.length_m } : {}), ...(b.radius_m !== undefined ? { radius_m: b.radius_m } : {}), ...(b.ends ? { ends: b.ends } : {}) }));
}

/** How far a leaning part's stern and nose ends sit from its own line, in the build's (y, z): none on the axis, or on a
 * part that does not lie along the ship. */
export function leanOf(q: PlacedPart): { stern: [number, number]; nose: [number, number] } | null {
  const out = Math.hypot(q.y, q.z);
  const { lean_m: s = 0, lean_nose_m: n = 0 } = q.built;
  if ((!s && !n) || out < 1e-6 || !isSquare(q.m)) return null;
  const by = (m: number): [number, number] => [(-q.y / out) * m, (-q.z / out) * m];
  return { stern: by(s), nose: by(n) };
}
/** Whether a part is held at its middle by its own hinge (a swing joint), so both its ends stay free to clip to. */
const heldAtMiddle = (p: Part) => p.motion?.kind === "hinge" && !!p.motion.at && p.motion.at[0] > 0 && p.motion.at[0] < p.shape.length_m && p.points.some((x) => x.place === "front") && p.points.some((x) => x.place === "behind");

/** How far up from its stern a part on a hull is held: at its point `hang` when it has one (a leg that reaches down below
 * what carries it), or at its middle. */
const heldAt = (p: Part) => p.points.find((x) => x.id === "hang")?.at[0] ?? p.shape.length_m / 2;

const rad = (d: number) => (d * Math.PI) / 180;

// Axes as columns: m·v, m·n, and the few fixed turns a joint makes.
const mv = (m: Axes, v: readonly number[]): [number, number, number] => [m[0] * v[0]! + m[3] * v[1]! + m[6] * v[2]!, m[1] * v[0]! + m[4] * v[1]! + m[7] * v[2]!, m[2] * v[0]! + m[5] * v[1]! + m[8] * v[2]!];
const unit = (v: readonly number[]): [number, number, number] => {
  const n = Math.hypot(v[0]!, v[1]!, v[2]!) || 1;
  return [v[0]! / n, v[1]! / n, v[2]! / n];
};
const mm = (a: Axes, b: Axes): Axes => [...mv(a, b.slice(0, 3)), ...mv(a, b.slice(3, 6)), ...mv(a, b.slice(6, 9))] as Axes;
const cross = (a: readonly number[], b: readonly number[]): [number, number, number] => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
/** End for end about the part's own up: along and across reversed, up kept. */
const END_FOR_END: Axes = [-1, 0, 0, 0, -1, 0, 0, 0, 1];
/** A turn about the part's own axis (the builder's turn at a joint). */
const aboutAxis = (deg: number): Axes => {
  const a = rad(deg);
  const c = Math.round(Math.cos(a) * 1e12) / 1e12;
  const n = Math.round(Math.sin(a) * 1e12) / 1e12;
  return [1, 0, 0, 0, c, n, 0, -n, c];
};
/** Axes whose along points at `f` (a port's facing, in the carrier's own frame), up kept where it can be. */
function facingAxes(f: readonly number[]): Axes {
  const l = Math.hypot(f[0]!, f[1]!, f[2]!) || 1;
  const x = [f[0]! / l, f[1]! / l, f[2]! / l];
  if (Math.abs(x[0]!) > 0.9) return x[0]! > 0 ? SQUARE : END_FOR_END;
  // Up made square to a port that faces part way up (one of a hub's eight or twelve), or the part would be drawn sheared.
  const up = Math.hypot(x[0]!, x[1]!);
  const z = Math.abs(x[2]!) > 0.9 ? [-Math.sign(x[2]!), 0, 0] : [(-x[2]! * x[0]!) / up, (-x[2]! * x[1]!) / up, up];
  return [...x, ...cross(z, x), ...z] as Axes;
}
const isSquare = (m: Axes | undefined) => !m || m.every((v, i) => Math.abs(v - SQUARE[i]!) < 1e-12);
/** A placed part's centre and axes (filled in for parts laid out before ports and flips). */
export function frameOf(q: PlacedPart): { c: [number, number, number]; m: Axes } {
  return { c: q.c ?? [q.x0 + q.part.shape.length_m / 2, q.y, q.z], m: q.m ?? SQUARE };
}
/** A point in a part's own frame (x from its stern, as connection points give them) in the build's frame. */
export function partToBuild(q: PlacedPart, at: readonly number[]): [number, number, number] {
  const { c, m } = frameOf(q);
  const d = mv(m, [at[0]! - q.part.shape.length_m / 2, at[1]!, at[2]!]);
  return [c[0] + d[0], c[1] + d[1], c[2] + d[2]];
}
/** How far back along the build's x a turned part reaches from its centre: a body by its length or its radius as its
 * axes lie; a flat part (its centre is its root) by its length and its reach out along its clock. */
function backX(p: Part, m: Axes, roll_deg: number): number {
  const L = p.shape.length_m / 2;
  if (FLAT.includes(p.shape.hint)) {
    const span = p.shape.span_m ?? Math.max(4 * p.shape.radius_m, p.shape.length_m);
    const reach = mv(m, [0, Math.sin(rad(roll_deg)), Math.cos(rad(roll_deg))]);
    return Math.abs(m[0]) * L + Math.max(0, -reach[0] * span);
  }
  return Math.abs(m[0]) * L + (Math.abs(m[3]) + Math.abs(m[6])) * p.shape.radius_m;
}

/** Lay a recipe out: the root on the axis, each part where its place puts it on its carrier, the stern moved to 0. Parts
 * whose carrier is missing, or that come before it, are left out and named. A part on a turned carrier, at a port or
 * flipped is laid out by its frame (centre and axes); every other part keeps the line parallel to x it always had. */
export function placeBuild(r: BuildRecipe, palette: PartsPalette, tried = 0): { placed: PlacedPart[]; notes: string[] } {
  const notes: string[] = [];
  const placed: PlacedPart[] = [];
  const byKey = new Map<string, PlacedPart>();
  for (const b of r.parts) {
    const got = partAsBuilt(b, palette);
    if (!got) {
      notes.push(`${b.key}: the part ${b.part} is not on the palette (a pack that is not loaded?), so it is left out.`);
      continue;
    }
    if (got.note) notes.push(got.note);
    const p = got.part;
    const L = p.shape.length_m;
    const R = p.shape.radius_m;
    const flat = FLAT.includes(p.shape.hint);
    const carrier = b.on === undefined ? undefined : byKey.get(b.on);
    const place = b.place ?? "front";
    let at: PlacedPart;
    if (b.on !== undefined && !carrier) {
      notes.push(`${b.key} is clipped to ${b.on}, which is not in the build before it, so it is left out.`);
      continue;
    }
    const square = !carrier || isSquare(carrier.m);
    if (square && place !== "port" && !b.flip) {
      if (!carrier) at = { key: b.key, part: p, x0: 0, y: 0, z: 0, roll_deg: b.turn_deg ?? 0, built: b };
      else {
        const c = carrier.part.shape;
        // A ring of copies (an engine cluster) sits off the axis at its clock; one on the axis has none.
        const ry = b.ring_m ? b.ring_m * Math.sin(rad(b.clock_deg ?? 0)) : 0;
        const rz = b.ring_m ? b.ring_m * Math.cos(rad(b.clock_deg ?? 0)) : 0;
        if (place === "front") {
          // In front of a leaning part is where its nose end has gone, and behind it where its stern has.
          const [ly, lz] = leanOf(carrier)?.nose ?? [0, 0];
          at = { key: b.key, part: p, x0: carrier.x0 + c.length_m - (b.sink_m ?? 0), y: carrier.y + ly + ry, z: carrier.z + lz + rz, roll_deg: 0, built: b };
        }
        else if (place === "behind") {
          const [ly, lz] = leanOf(carrier)?.stern ?? [0, 0];
          at = { key: b.key, part: p, x0: carrier.x0 - L, y: carrier.y + ly + ry, z: carrier.z + lz + rz, roll_deg: 0, built: b };
        }
        else if (place === "bay") {
          at = { key: b.key, part: p, x0: carrier.x0 + (c.length_m - L) / 2, y: carrier.y, z: carrier.z, roll_deg: 0, built: b };
          if (L > c.length_m || R > c.radius_m) notes.push(`${b.key} is bigger than the bay it sits in (${p.name} in ${carrier.part.name}): the bay wants stretching.`);
        } else {
          const clock = b.clock_deg ?? 0;
          const along = Math.min(1, Math.max(0, b.along ?? 0.5));
          const surface = c.radius_m + (b.out_m ?? 0) + (flat ? 0 : R);
          const xc = carrier.x0 + along * c.length_m;
          // Clock 0 is up (+z) and 90 is towards +y.
          const y = carrier.y + surface * Math.sin(rad(clock));
          const z = carrier.z + surface * Math.cos(rad(clock));
          at = { key: b.key, part: p, x0: xc - heldAt(p), y, z, roll_deg: clock + (b.turn_deg ?? 0), built: b };
        }
      }
    } else {
      // By frame: the root (only when flipped), or a part on a turned carrier, at a port, or turned end for end.
      let c: [number, number, number] = [L / 2, 0, 0];
      let m: Axes = SQUARE;
      let roll = 0;
      let point: string | undefined;
      if (carrier) {
        const cf = frameOf(carrier);
        const Lc = carrier.part.shape.length_m;
        const cs = carrier.part.shape;
        const off = (v: readonly number[]) => {
          const d = mv(cf.m, v);
          return [cf.c[0] + d[0], cf.c[1] + d[1], cf.c[2] + d[2]] as [number, number, number];
        };
        m = cf.m;
        const ry = b.ring_m ? b.ring_m * Math.sin(rad(b.clock_deg ?? 0)) : 0;
        const rz = b.ring_m ? b.ring_m * Math.cos(rad(b.clock_deg ?? 0)) : 0;
        if (place === "front") c = off([Lc / 2 + L / 2 - (b.sink_m ?? 0), ry, rz]);
        else if (place === "behind") c = off([-Lc / 2 - L / 2, ry, rz]);
        else if (place === "bay") {
          c = cf.c;
          if (L > Lc || R > cs.radius_m) notes.push(`${b.key} is bigger than the bay it sits in (${p.name} in ${carrier.part.name}): the bay wants stretching.`);
        } else if (place === "hull") {
          const clock = b.clock_deg ?? 0;
          const along = Math.min(1, Math.max(0, b.along ?? 0.5));
          const surface = cs.radius_m + (b.out_m ?? 0) + (flat ? 0 : R);
          c = off([-Lc / 2 + along * Lc + L / 2 - heldAt(p), surface * Math.sin(rad(clock)), surface * Math.cos(rad(clock))]);
          roll = clock + (b.turn_deg ?? 0);
        } else {
          // Named ports first: a part with none takes the first port neither named nor already taken.
          const taken = new Set([...r.parts.filter((x) => x !== b && x.on === b.on && x.place === "port" && x.point).map((x) => x.point), ...placed.filter((x) => x.built.on === b.on && x.point).map((x) => x.point)]);
          const pt = carrier.part.points.find((x) => x.place === "port" && (b.point ? x.id === b.point : !taken.has(x.id)));
          if (!pt) {
            notes.push(`${b.key} wants ${b.point ? `the port ${b.point}` : "a free port"} on ${carrier.part.name}, which has none, so it is left out.`);
            continue;
          }
          point = pt.id;
          const base = partToBuild(carrier, pt.at);
          const out = mv(cf.m, pt.facing);
          if (b.across && !flat) {
            const lf = pt.facing;
            const fl = Math.hypot(lf[0], lf[1], lf[2]) || 1;
            const z = [lf[0] / fl, lf[1] / fl, lf[2] / fl];
            const x = Math.abs(z[1]!) > 0.9 ? [0, 0, 1] : [0, 1, 0];
            m = mm(cf.m, [...x, ...cross(z, x), ...z] as Axes);
            const up = R - (b.sink_m ?? 0);
            c = [base[0] + out[0] * up, base[1] + out[1] * up, base[2] + out[2] * up];
          } else if (flat) {
            // A wing or dish at a port reaches straight out along the port's facing from where it meets it.
            m = mm(mm(cf.m, facingAxes(pt.facing)), [0, -1, 0, 1, 0, 0, 0, 0, 1]);
            c = base;
            roll = 90;
          } else {
            m = mm(cf.m, facingAxes(pt.facing));
            c = [base[0] + (out[0] * L) / 2, base[1] + (out[1] * L) / 2, base[2] + (out[2] * L) / 2];
          }
        }
      }
      if (place !== "hull" && b.turn_deg) m = mm(m, aboutAxis(b.turn_deg));
      if (b.flip) m = mm(m, END_FOR_END);
      const sq = isSquare(m);
      at = { key: b.key, part: p, x0: sq ? c[0] - L / 2 : c[0] - backX(p, m, roll), y: c[1], z: c[2], roll_deg: roll, built: b, c, m, ...(point ? { point } : {}) };
    }
    const style = b.style && palette.room_styles?.find((s) => s.id === b.style);
    if (style) at.style = style;
    if (b.opening && isRoom(p.shape)) at.part = { ...p, shape: { ...p.shape, opening: b.opening } };
    placed.push(at);
    byKey.set(b.key, at);
    if (b.door && takesDoor(at.part)) {
      const { part, leaves, room } = layDoor(at, b.door, builtShut(b));
      at.whole = at.part;
      at.part = part;
      at.behind = room;
      placed.push(...leaves);
    } else if (isRoom(at.part.shape)) {
      const gate = gateDoor(roomAt(at));
      if (gate) {
        at.behind = gate.room;
        placed.push(...hangLeaves(at, [gate.leaf], builtShut(b)));
      }
    }
  }
  // The stern is at 0. The last `tried` parts of the recipe are only being tried, so they never move it: the build and
  // its connection points hold still under the hand.
  const held = new Set(r.parts.slice(0, r.parts.length - tried).map((b) => b.key));
  const min = Math.min(0, ...placed.filter((q) => held.has(q.key)).map((q) => q.x0));
  for (const q of placed) {
    q.x0 -= min;
    if (q.c) q.c = [q.c[0] - min, q.c[1], q.c[2]];
  }
  return { placed, notes };
}

/** The placed parts as the designer's pieces, so `shipMesh` draws a build as any ship.
 * A lathe's profile becomes one body per step; a panel reaches out from its root at its clock; a dish is a short body. */
/** Open trusswork (a part whose shape's look is "open": the N-1's open interstages, a hot-staging ring, a lattice
 * between any two stages at any size): a ring of thin struts round the part's outline, so the stages either side show
 * through it. The struts are as many as fit a strut every metre or so round, at least six and at most twenty-four, each
 * about a fortieth of the ring's radius thick. A drawing only: the part's figures are its own. */
export function openFrame(x0: number, x1: number, R: number, y: number, z: number, system: SystemKind, label: string, key: string): Piece[] {
  const n = Math.max(6, Math.min(24, Math.round((2 * Math.PI * R) / 1.2)));
  const t = Math.max(0.02, R / 40);
  const out: Piece[] = [];
  for (let k = 0; k < n; k++) {
    const a = (2 * Math.PI * k) / n;
    out.push({ system, shape: "body", x0, x1, r0: t, r1: t, y: y + (R - t) * Math.cos(a), z: z + (R - t) * Math.sin(a), label, part: key, member: key });
  }
  // A thin collar at each end, where the struts meet the stages.
  const c = Math.min(Math.max(t, 0.04 * (x1 - x0)), (x1 - x0) / 4);
  out.push({ system, shape: "body", x0, x1: x0 + c, r0: R, r1: R, y, z, label, part: key, member: key });
  out.push({ system, shape: "body", x0: x1 - c, x1, r0: R, r1: R, y, z, label, part: key, member: key });
  return out;
}

/** A body's profile, stern to nose: the part's own where it gives one (any hint but a panel), a dish's shallow bowl
 * opening forward, else a plain cylinder. */
function profileOf(s: Part["shape"]): [number, number][] {
  if (s.profile && s.profile.length > 1) return s.profile;
  if (s.hint === "dish") return DISH_BOWL;
  return [[0, 1], [1, 1]];
}
/** A dish drawn as a bowl: a narrow foot at the stern widening to the rim at the nose. */
const DISH_BOWL: [number, number][] = [[0, 0.12], [0.45, 0.55], [0.8, 0.88], [1, 1]];
/** Flat sides round a body: the shape's own count, four for a box, else round. */
function sidesOf(s: Part["shape"]): number | undefined {
  if (s.sides !== undefined && s.sides >= 3) return s.sides;
  return s.hint === "box" ? 4 : undefined;
}

/** Which of seven strokes each numeral takes: top, upper right, lower right, foot, lower left, upper left, middle. */
const STROKES = ["1111110", "0110000", "1101101", "1111001", "0110011", "1011011", "1011111", "1110000", "1111111", "1111011"];

/** Tiles as long as the hull they cover lap its ends by their own thickness, metres: ending in the hull's own plane, the
 * two flickered on the Dunlin's blunt nose (RTX 4070, 30 Dec 2026). */
const TILE_LIP = 0.02;
/** Scorch on a pad where drives come down, outermost first: how far it reaches (share of the pad), how ragged its edge
 * is, its colour, and whether it lies over the paint (burnt off) or under it (soot blown between). */
const SCORCH: readonly [reach: number, ragged: number, hue: string, over: boolean][] = [
  [0.78, 0.45, "#64625C", false],
  [0.56, 0.5, "#4B4945", false],
  [0.46, 0.6, "#2E2B28", true],
  [0.25, 0.5, "#1B1917", true],
];
/** A pad's paint and soot lie flat on it, metres up: a skin each, far enough apart to be told from one another. As plates
 * they stood 13 cm high, and from the ground a burn mark was a black star on the pad (RTX 4070, 30 Dec 2026). */
const PAINT_UP = 0.014;
const SKIN = 0.005;

/** A landing pad's marking on the face at `x`: a ring of short strips near its rim, a target in its middle (a small ring
 * with strips pointing in to it), the pad's number at two sides, each upright to a craft coming in from its own side, and
 * the scorch of past landings. Sizes authored for the picture. */
function padMarking(x: number, R: number, y: number, z: number, system: SystemKind, label: string, key: string, number?: number): Piece[] {
  const own = { system, label, part: key, member: key } as const;
  // A strip starts at its root and runs `span` along +y, turned by `roll_deg` (-90 runs it along +z).
  const strip = (cy: number, cz: number, span: number, wide: number, roll_deg: number): Piece => ({ ...own, shape: "panel", x0: x, x1: x, r0: 0, r1: 0, y: y + cy, z: z + cz, span, flat: wide, roll_deg, thick_m: PAINT_UP });
  const out: Piece[] = [];
  const ring = (r: number, wide: number, n: number) => {
    for (let k = 0; k < n; k++) {
      const a = (2 * Math.PI * k) / n;
      // Its root line runs round the ring at this clock and it reaches outward (roll = clock − 90, as a panel's does).
      out.push(strip((r - wide) * Math.sin(a), (r - wide) * Math.cos(a), wide, 2 * r * Math.tan(Math.PI / n), (a * 180) / Math.PI - 90));
    }
  };
  ring(R, 0.05 * R, 32);
  ring(0.34 * R, 0.06 * R, 20);
  for (const a of number === undefined ? [0, 90, 180, 270] : [90, 270]) out.push(strip(0.42 * R * Math.sin(rad(a)), 0.42 * R * Math.cos(rad(a)), 0.38 * R, 0.1 * R, a - 90));
  const digits = number === undefined ? [] : [...String(Math.max(0, Math.round(number)))].map(Number);
  const [half, tall, wide] = [0.1 * R, 0.17 * R, 0.07 * R];
  for (const side of [-1, 1]) {
    // The numeral on the far side is turned half round.
    const put = (cy: number, cz: number, span: number, up: boolean, thick = wide) => out.push(strip(-side * cy, side * (0.62 * R - cz), span, thick, (up ? -90 : 0) + (side > 0 ? 180 : 0)));
    digits.forEach((d, i) => {
      const c = (i - (digits.length - 1) / 2) * (2 * half + 2 * wide);
      const on = STROKES[d]!;
      // A one stands in the middle of its room, not at the side a seven-stroke numeral puts it.
      const s = d === 1 ? 0 : half;
      const up = (cy: number, from: number) => put(cy, from - wide / 2, tall + wide, true);
      const over = (cz: number) => put(c - half, cz, 2 * half, false);
      if (on[0] === "1") over(tall);
      if (on[1] === "1") up(c + s, 0);
      if (on[2] === "1") up(c + s, -tall);
      if (on[3] === "1") over(-tall);
      if (on[4] === "1") up(c - s, -tall);
      if (on[5] === "1") up(c - s, 0);
      if (on[6] === "1") over(0);
      // A line under six and nine, which are each other from the far side.
      if (d === 6 || d === 9) put(c - half, -tall - 1.35 * wide, 2 * half, false, 0.4 * wide);
    });
  }
  SCORCH.forEach(([reach, ragged, hue, over], j) => {
    const n = 48;
    const edge = Array.from({ length: n }, (_, k): [number, number] => {
      // Streaks: every other point thrown out or held in by its own amount, the same for this pad every time.
      const t = Math.sin(127.1 * (k + 1) + 311.7 * (j + 1) + 74.7 * (number ?? 0)) * 43758.5453;
      const r = reach * R * (1 - ragged * (k % 2 ? t - Math.floor(t) : 0.5 + 0.5 * (t - Math.floor(t))));
      const a = (-2 * Math.PI * k) / n;
      return [r * Math.sin(a), r * Math.cos(a)];
    });
    // From the middle round and back, so that its face is a fan whatever its edge does.
    const outline: [number, number][] = [[0, 0], ...edge, edge[0]!];
    const top = x + (over ? PAINT_UP : 0) + SKIN * (over ? j - 1 : j + 1);
    out.push({ ...own, shape: "body", x0: x, x1: top, r0: reach * R, r1: reach * R, y, z, sides: n, prism: { foot: outline, head: outline }, tone: "dark", hue, soot_m: R });
  });
  return out;
}

/** A row of panels on the ground: a plate tilted across its width, low edge to its own front, on posts. */
function panelTable(q: PlacedPart, system: SystemKind, label: string): Piece[] {
  const s = q.part.shape;
  const [w, h] = [s.radius_m, (s.span_m ?? 4 * s.radius_m) / 2];
  const a = rad(q.built.turn_deg ?? 0);
  const put = (y: number, z: number): [number, number] => [y * Math.cos(a) + z * Math.sin(a), -y * Math.sin(a) + z * Math.cos(a)];
  const own = { system, label, part: q.key, member: q.key, y: q.y, z: q.z } as const;
  // `z` is across the tilt here: low at the front (-z), high at the back.
  const strip = (z: number) => [put(-h, z - 0.06), put(h, z - 0.06), put(h, z + 0.06), put(-h, z + 0.06)];
  const [low, high] = [q.x0 + 0.35 * s.length_m, q.x0 + s.length_m];
  const out: Piece[] = [{ ...own, shape: "body", x0: low, x1: high, r0: w, r1: w, sides: 4, prism: { foot: strip(-w), head: strip(w) }, tone: "dark", hue: "#1B2A4A" }];
  for (const y of [-0.7, 0.7])
    for (const z of [-0.6, 0.6]) {
      const [py, pz] = put(y * h, z * w);
      out.push({ ...own, shape: "body", x0: q.x0, x1: low + ((z + 1) / 2) * (high - low), r0: 0.07, r1: 0.07, y: q.y + py, z: q.z + pz, sides: 5, tone: "trim" });
    }
  return out;
}

/** A placed room as its pieces are laid out; one standing on another part has no legs. */
export const roomAt = (q: PlacedPart): RoomAt => ({ key: q.key, shape: q.part.shape, x0: q.x0, y: q.y, z: q.z, turn_deg: q.built.turn_deg ?? 0, upper: q.built.on !== undefined && q.built.place === "front", ...(q.style ? { style: q.style } : {}), ...(q.built.cover_m ? { cover_m: q.built.cover_m } : {}), ...(q.built.rock ? { rock: q.built.rock } : {}) });

export function buildPieces(placed: readonly PlacedPart[]): Piece[] {
  const out: Piece[] = [];
  const rooms = placed.filter((q) => isRoom(q.part.shape)).map(roomAt);
  for (const q of placed) {
    const s = q.part.shape;
    const system = SYSTEM_OF[q.part.kind];
    const label = q.part.name;
    if (!isSquare(q.m)) {
      out.push(...turnedPieces(q, system, label));
      continue;
    }
    if (s.hint === "panel") {
      // A panel's span across, from the surface outward (the palette gives it, or twice its radius as a stand-in).
      const span = s.span_m ?? Math.max(4 * s.radius_m, s.length_m);
      // Its plane turned so it reaches straight out along its clock: Piece.roll_deg puts the span along
      // (cos roll, -sin roll) in (y, z), and outward at clock c is (sin c, cos c), so roll = c - 90.
      if (s.look === "flat") {
        // A wing lying flat across the body's axis, facing along it (four-wing arrays that face the Sun together:
        // ATV, Orion, Skylab's telescope mount, Mariner): its root line runs round the body at its clock.
        const t = Math.max(0.02, 0.01 * s.length_m);
        const xm = q.x0 + s.length_m / 2;
        out.push({ system, shape: "panel", x0: xm - t, x1: xm + t, r0: s.radius_m, r1: s.radius_m, y: q.y, z: q.z, span, roll_deg: q.roll_deg - 90, flat: s.length_m, label, part: q.key, member: q.key });
        continue;
      }
      out.push({ system, shape: "panel", x0: q.x0, x1: q.x0 + s.length_m, r0: s.radius_m, r1: s.radius_m, y: q.y, z: q.z, span, sweep: s.sweep_m ?? 0, roll_deg: q.roll_deg - 90, label, part: q.key, member: q.key });
      continue;
    }
    if (s.solids) {
      const own = solidPieces({ key: q.key, shape: standingShape(q), x0: q.x0, y: q.y, z: q.z, engine: q.part.kind === "engine" }, system, label);
      if (q.part.kind === "shield") for (const p of own) (p.x0 === q.x0 && (p.x0 -= TILE_LIP)), (Math.abs(p.x1 - q.x0 - s.length_m) < 1e-6 && (p.x1 += TILE_LIP));
      out.push(...own);
      continue;
    }
    if (isRoom(s)) {
      out.push(...roomPieces(roomAt(q), rooms, system, label));
      continue;
    }
    if (s.look === "table") {
      out.push(...panelTable(q, system, label));
      continue;
    }
    if (s.look === "marking") {
      out.push(...padMarking(q.x0, s.radius_m, q.y, q.z, system, label, q.key, q.built.number));
      continue;
    }
    if (s.look === "open") {
      out.push(...openFrame(q.x0, q.x0 + s.length_m, s.radius_m, q.y, q.z, system, label, q.key));
      continue;
    }
    if (s.hint === "dish" && q.built.place === "hull") {
      out.push(...outwardDish(q, system, label));
      continue;
    }
    const prof = profileOf(s);
    const sides = sidesOf(s);
    const lean = leanOf(q);
    for (let i = 1; i < prof.length; i++) {
      const [a, ra] = prof[i - 1]!;
      const [b, rb] = prof[i]!;
      if (b <= a) continue;
      if (lean) {
        // A leaning body in the plans: cut across into short steps, each moved over by its share.
        const N = 8;
        for (let k = 0; k < N; k++) {
          const [f0, f1] = [k / N, (k + 1) / N];
          const at = a + ((f0 + f1) / 2) * (b - a);
          out.push({ system, shape: "body", x0: q.x0 + (a + f0 * (b - a)) * s.length_m, x1: q.x0 + (a + f1 * (b - a)) * s.length_m, r0: (ra + f0 * (rb - ra)) * s.radius_m, r1: (ra + f1 * (rb - ra)) * s.radius_m, y: q.y + lean.stern[0] * (1 - at) + lean.nose[0] * at, z: q.z + lean.stern[1] * (1 - at) + lean.nose[1] * at, ...(sides ? { sides } : {}), label, part: q.key, member: q.key });
        }
        continue;
      }
      out.push({ system, shape: "body", x0: q.x0 + a * s.length_m, x1: q.x0 + b * s.length_m, r0: ra * s.radius_m, r1: rb * s.radius_m, y: q.y, z: q.z, ...(sides ? { sides } : {}), label, part: q.key, member: q.key });
    }
  }
  return out;
}

/** A dish on a hull or a boom: its bowl faces straight out along its clock on a short stalk, with the horn it looks at held
 * out before it. The plans, which draw along the build's axes alone, take the nearest of them (`axis`). */
function outwardDish(q: PlacedPart, system: SystemKind, label: string): Piece[] {
  const R = q.part.shape.radius_m;
  const [y, z] = [Math.sin(rad(q.roll_deg)), Math.cos(rad(q.roll_deg))];
  const mid = q.x0 + q.part.shape.length_m / 2;
  const deep = Math.max(0.6 * q.part.shape.length_m, 0.25 * R);
  const foot = 0.3 * deep;
  const focus = foot + (R * R) / (4 * deep);
  const axis = Math.abs(y) >= Math.abs(z) ? ("y" as const) : ("z" as const);
  const way = axis === "y" ? Math.sign(y) : Math.sign(z);
  const at = (a: number, x: number, side: number): [number, number, number] => [x, a * y + side * z, a * z - side * y];
  const rod = (p: readonly [number, number, number], t: readonly [number, number, number], r0: number, r1: number, more: Partial<Piece> = {}, bowl = false): Piece => {
    const l = Math.hypot(t[0] - p[0], t[1] - p[1], t[2] - p[2]);
    const dir = p.map((v, i) => (t[i]! - v) / l) as [number, number, number];
    const c = p.map((v, i) => (v + t[i]!) / 2);
    const big = Math.max(r0, r1);
    const own = axis === "y" ? q.y : q.z;
    const [from, to] = axis === "y" ? [own + p[1], own + t[1]] : [own + p[2], own + t[2]];
    const half = (Math.abs(dir[0]) * l) / 2 + big;
    return { system, shape: "body", x0: mid + c[0]! - half, x1: mid + c[0]! + half, r0: way > 0 ? r0 : r1, r1: way > 0 ? r1 : r0, y: q.y + c[1]!, z: q.z + c[2]!, axis, a0: Math.min(from, to), a1: Math.max(from, to) + 1e-6, aimed: { dir, from: -l / 2, to: l / 2, r0, r1, ...(bowl ? { bowl } : {}) }, label, part: q.key, member: q.key, ...more };
  };
  const thin = { tone: "trim" as const };
  return [
    rod(at(-foot, 0, 0), at(foot, 0, 0), 0.07 * R, 0.07 * R, thin),
    rod(at(foot, 0, 0), at(foot + deep, 0, 0), 0, R, {}, true),
    ...[0, 1, 2].map((i) => {
      const a = (2 * Math.PI * i) / 3;
      return rod(at(foot + 0.36 * deep, 0.6 * R * Math.cos(a), 0.6 * R * Math.sin(a)), at(focus, 0.03 * R * Math.cos(a), 0.03 * R * Math.sin(a)), 0.012 * R, 0.012 * R, thin);
    }),
    rod(at(focus - 0.06 * R, 0, 0), at(focus + 0.06 * R, 0, 0), 0.04 * R, 0.07 * R, thin),
  ];
}

/** The nearest of the build's axes to a direction: which (0 x, 1 y, 2 z) and which way. */
function nearestAxis(v: readonly number[]): { k: 0 | 1 | 2; sign: 1 | -1 } {
  const a = v.map(Math.abs);
  const k = (a[0]! >= a[1]! && a[0]! >= a[2]! ? 0 : a[1]! >= a[2]! ? 1 : 2) as 0 | 1 | 2;
  return { k, sign: v[k]! < 0 ? -1 : 1 };
}

/** A turned part's pieces (at a port, flipped, or on a turned carrier). Ports face along the build's axes, so a turned
 * body lies along x, y or z: along x it is an ordinary body; along y or z it is a body on that axis (`axis`), which the
 * plans draw at its length in the view that sees it side on and as its round end in the other. A panel keeps its
 * root line and its reach, whichever of them lies along x. */
function turnedPieces(q: PlacedPart, system: SystemKind, label: string): Piece[] {
  const s = q.part.shape;
  const { c, m } = frameOf(q);
  const along = [m[0], m[1], m[2]];
  const out: Piece[] = [];
  if (s.hint === "panel") {
    const span = s.span_m ?? Math.max(4 * s.radius_m, s.length_m);
    const a = rad(q.roll_deg);
    const reach = mv(m, [0, Math.sin(a), Math.cos(a)]);
    const L = s.length_m;
    const la = nearestAxis(along);
    const ra = nearestAxis(reach);
    const base = { system, shape: "panel" as const, r0: s.radius_m, r1: s.radius_m, sweep: 0, label, part: q.key, member: q.key };
    // roll puts the span along (cos roll, -sin roll) in (y, z).
    const rollOf = (d: readonly number[]) => (Math.atan2(-d[2]!, d[1]!) * 180) / Math.PI;
    if (s.look === "flat") {
      // Flat across the part's axis: its width runs round the part (across = axis x reach), its face along the axis.
      const across = [along[1]! * reach[2]! - along[2]! * reach[1]!, along[2]! * reach[0]! - along[0]! * reach[2]!, along[0]! * reach[1]! - along[1]! * reach[0]!];
      if (la.k === 0) {
        const t = Math.max(0.02, 0.01 * L);
        out.push({ ...base, x0: c[0] - t, x1: c[0] + t, y: c[1], z: c[2], span, roll_deg: rollOf(reach), flat: L });
      } else if (ra.k === 0) {
        const x1 = c[0] + ra.sign * span;
        out.push({ ...base, x0: Math.min(c[0], x1), x1: Math.max(c[0], x1), y: c[1] - (across[1]! * L) / 2, z: c[2] - (across[2]! * L) / 2, span: L, roll_deg: rollOf(across) });
      } else out.push({ ...base, x0: c[0] - L / 2, x1: c[0] + L / 2, y: c[1], z: c[2], span, roll_deg: rollOf(reach) });
      return out;
    }
    if (la.k === 0) out.push({ ...base, x0: c[0] - L / 2, x1: c[0] + L / 2, y: c[1], z: c[2], span, roll_deg: rollOf(reach) });
    else if (ra.k === 0) {
      const x1 = c[0] + ra.sign * span;
      out.push({ ...base, x0: Math.min(c[0], x1), x1: Math.max(c[0], x1), y: c[1] - (along[1]! * L) / 2, z: c[2] - (along[2]! * L) / 2, span: L, roll_deg: rollOf(along) });
    } else {
      // Face on to x: its root line along y or z, reaching along the other (the arrays of a module at a side port).
      const t = Math.max(0.05, 0.02 * L);
      const k = la.k as 1 | 2;
      out.push({ ...base, x0: c[0] - t, x1: c[0] + t, y: c[1], z: c[2], axis: k === 1 ? "y" : "z", a0: c[k] - L / 2, a1: c[k] + L / 2, span: ra.sign * span });
    }
    return out;
  }
  const prof = profileOf(s);
  const sides = sidesOf(s);
  const ax = nearestAxis(along);
  if (s.look === "open" && ax.k === 0) return openFrame(c[0] - s.length_m / 2, c[0] + s.length_m / 2, s.radius_m, c[1], c[2], system, label, q.key);
  const L = s.length_m;
  for (let i = 1; i < prof.length; i++) {
    const [f0, ra] = prof[i - 1]!;
    const [f1, rb] = prof[i]!;
    if (f1 <= f0) continue;
    // Each step's ends along the part's own axis, from its centre.
    const e0 = mv(m, [(f0 - 0.5) * L, 0, 0]);
    const e1 = mv(m, [(f1 - 0.5) * L, 0, 0]);
    const r0 = ra * s.radius_m;
    const r1 = rb * s.radius_m;
    if (ax.k === 0) {
      const [lo, hi, rlo, rhi] = c[0] + e0[0] <= c[0] + e1[0] ? [c[0] + e0[0], c[0] + e1[0], r0, r1] : [c[0] + e1[0], c[0] + e0[0], r1, r0];
      out.push({ system, shape: "body", x0: lo, x1: hi, r0: rlo, r1: rhi, y: c[1], z: c[2], ...(sides ? { sides } : {}), label, part: q.key, member: q.key });
    } else {
      const rm = Math.max(r0, r1);
      const k = ax.k;
      out.push({ system, shape: "body", x0: c[0] - rm, x1: c[0] + rm, r0, r1, y: c[1], z: c[2], axis: k === 1 ? "y" : "z", a0: c[k] + e0[k]!, a1: c[k] + e1[k]!, ...(sides ? { sides } : {}), label, part: q.key, member: q.key });
    }
  }
  return out;
}

/** What people live and work in, joined end to end or at a side port rather than laid on a hull. */
const ROOMS: readonly PartKind[] = ["habitat", "node"];
/** Connection points not yet taken: the free front and back of each part on the axis line it sits on, one point on its
 * hull, and bay mouths with nothing inside. With the `part` about to be clipped on, only the points it can use: side
 * ports and nose to nose for rooms and trusses. */
export function freePoints(r: BuildRecipe, placed: readonly PlacedPart[], o: { sym?: number; part?: Part } = {}): FreePoint[] {
  const out: FreePoint[] = [];
  // Copies round the hull (the mock-up's "Clip on x2 to x4"): fewer starting clocks, since each drop places them all.
  const sym = Math.max(1, Math.min(6, Math.round(o.sym ?? 1)));
  const clocks = sym === 1 ? [0, 90, 180, 270] : sym === 2 ? [0, 90] : sym === 3 ? [0, 60] : sym === 4 ? [0, 45] : [0, 30];
  const atPorts = !o.part || o.part.kind === "truss" || ROOMS.includes(o.part.kind);
  for (const q of placed) {
    // A door's leaf is no place to clip to.
    if (leafOf(q.key)) continue;
    const s = q.part.shape;
    const used = (place: BuildPlace) => r.parts.some((b) => b.on === q.key && (b.place ?? "front") === place);
    // Where a point of the part's own (x from its stern) sits in the build: the plain sum for a part along x, else by
    // its frame.
    const sq = isSquare(q.m);
    const w = (x: number, y: number, z: number): [number, number, number] => (sq ? [q.x0 + x, q.y + y, q.z + z] : partToBuild(q, [x, y, z]));
    const d = (v: readonly number[]): [number, number, number] => (sq ? [v[0]!, v[1]!, v[2]!] : unit(mv(q.m!, v)));
    for (const c of q.part.points) {
      // The end a part was joined by: its stern when it went in front or at a port, its nose when behind; the other way
      // flipped.
      // A part at a side port stands out from it by its stern, like a part in front.
      const pl = q.built.place;
      const joined = !q.built.on || heldAtMiddle(q.part) || (pl !== "front" && pl !== "behind" && pl !== "port") ? null : (pl === "front" || pl === "port") !== (q.built.flip === true) ? "behind" : "front";
      if (c.place === "front" && !used("front") && joined !== "front") {
        out.push({ key: q.key, place: "front", at: w(s.length_m, ...(leanOf(q)?.nose ?? [0, 0])), size_m: c.size_m, facing: d([1, 0, 0]), lines: [...c.lines], label: `In front of ${q.part.name}` });
        // Nose to nose (a CSM docked to its lander): offered at crew parts' free fronts.
        if (ROOMS.includes(q.part.kind) && (!o.part || ROOMS.includes(o.part.kind))) out.push({ key: q.key, place: "front", flip: true, at: w(s.length_m, 0, 0), size_m: c.size_m, label: `Nose to nose with ${q.part.name}` });
      }
      if (c.place === "behind" && !used("behind") && joined !== "behind") out.push({ key: q.key, place: "behind", at: w(0, ...(leanOf(q)?.stern ?? [0, 0])), size_m: c.size_m, facing: d([-1, 0, 0]), lines: [...c.lines], label: `Behind ${q.part.name}` });
      if (c.place === "bay" && !used("bay")) out.push({ key: q.key, place: "bay", at: w(s.length_m / 2, 0, 0), size_m: c.size_m, label: `Inside ${q.part.name}` });
      if (c.place === "port" && atPorts && !placed.some((p) => p.built.on === q.key && p.point === c.id))
        out.push({ key: q.key, place: "port", point: c.id, at: sq ? [q.x0 + c.at[0], q.y + c.at[1], q.z + c.at[2]] : partToBuild(q, c.at), size_m: c.size_m, facing: d(c.facing), lines: [...c.lines], label: `At ${q.part.name}'s ${c.id.replace(/(\d+)$/, " $1")}` });
    }
    // An engine's only point is its top; an engine at the root has its top free.
    if (q.part.kind === "engine" && !q.built.on && !used("front")) out.push({ key: q.key, place: "front", at: w(s.length_m, 0, 0), size_m: q.part.points[0]?.size_m ?? 2 * s.radius_m, label: `In front of ${q.part.name}` });
    if (s.hint === "lathe" || s.hint === "truss" || s.hint === "box") {
      // One point on the hull, halfway along at the first side with nothing on it: the part is then slid along and
      // round to where it goes (Alex, 25 Dec 2026: "less attachment points too if you can then slide it").
      const held = r.parts.filter((b) => b.on === q.key && b.place === "hull");
      const clock = clocks.find((c) => !held.some((b) => Math.abs((((b.clock_deg ?? 0) - c + 540) % 360) - 180) < 30)) ?? clocks[0]!;
      const roomy = o.part && ROOMS.includes(o.part.kind) && s.hint !== "box" && q.part.points.some((c) => c.place === "port");
      const by = leanOf(q);
      const [ly, lz] = by ? [by.stern[0] + by.nose[0], by.stern[1] + by.nose[1]] : [0, 0];
      if (!roomy) out.push({ key: q.key, place: "hull", at: w(0.5 * s.length_m, s.radius_m * Math.sin(rad(clock)) + ly / 2, s.radius_m * Math.cos(rad(clock)) + lz / 2), size_m: 0.8, along: 0.5, clock_deg: clock, label: `On ${q.part.name}'s hull, ${clockWords(clock)}` });
    }
  }
  // Points clip only where nothing sits already: a front on the axis taken by the stern of another part is not free.
  return out;
}

/** A build's free ports as construct facts, for keeping the build (and for a station's assembly on a date): each free
 * front, behind or side port is `port.<id>.place`, `.size` (m), `.lines`, and where it is, `.at` (metres in the build's
 * frame: x from the stern forward, y to starboard, z up) and `.facing` (a unit vector out of the port), and `.part` (the
 * placed part it is on). The id is the part's key and its point's id. Place is front or behind for a port on the ship's
 * own axis facing along it, otherwise hull, with `.station.along` (m) and `.clock` (rad) for pictures that read those.
 * Hull clip-on stations, bays and joints that pass only power (truss ends) are not docking ports and are not written. Nothing here is checked for reach or attitude:
 * a docking reads these with the ships' own attitudes. */
export function portFacts(r: BuildRecipe, placed: readonly PlacedPart[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const r4 = (x: number) => Math.round(x * 1e4) / 1e4 + 0;
  for (const f of freePoints(r, placed)) {
    if (f.flip || !f.facing || (f.place !== "front" && f.place !== "behind" && f.place !== "port")) continue;
    if (!(f.lines ?? []).some((l) => l !== "power")) continue;
    const id = `${f.key}-${f.point ?? f.place}`.toLowerCase().replace(/[^a-z0-9_-]/g, "_");
    const [fx, fy, fz] = f.facing;
    const onAxis = Math.abs(f.at[1]) < 1e-6 && Math.abs(f.at[2]) < 1e-6;
    const place = onAxis && fx > 0.999 ? "front" : onAxis && fx < -0.999 ? "behind" : "hull";
    const k = `port.${id}.`;
    out[k + "place"] = place;
    out[k + "size"] = r4(f.size_m);
    out[k + "lines"] = [...(f.lines ?? [])].sort();
    out[k + "at"] = f.at.map(r4);
    out[k + "facing"] = [fx, fy, fz].map(r4);
    out[k + "part"] = f.key;
    if (place === "hull") {
      out[k + "station.along"] = r4(f.at[0]);
      // Radians (the fact table's SI), from 0 to two pi.
      out[k + "station.clock"] = r4((Math.atan2(f.at[1], f.at[2]) + 2 * Math.PI) % (2 * Math.PI));
    }
  }
  return out;
}

function clockWords(c: number): string {
  const n = ((c % 360) + 360) % 360;
  return n < 45 || n >= 315 ? "on top" : n < 135 ? "to the right" : n < 225 ? "underneath" : "to the left";
}

/** What the parts carry, as the kernel summed them (ui-contract ShipTotals), with the drawing's size and the words. */
export interface BuildTotals extends ShipTotals {
  length_m: number;
  across_m: number;
  /** What the sum could not count, in words. */
  missing: string[];
  /** Where each part's mass came from, in words, by placed key (CM14c part 3). A part with no mass has no entry. */
  mass_said: Record<string, string>;
  /** Shielding mass in words. */
  shield_said: string;
}

/** The build's reach along and across the axis, from its drawn pieces. */
export function buildSize(placed: readonly PlacedPart[]): { length_m: number; across_m: number } {
  const bodies = buildPieces(placed);
  const length_m = Math.max(0, ...bodies.map((b) => b.x1));
  // A body lying across the axis (a part at a side port) reaches from the axis to its far end, plus its radius there.
  const reach = (b: (typeof bodies)[number]): number => {
    if (b.shape === "panel" && b.axis && b.a0 !== undefined && b.a1 !== undefined) {
      const other = Math.abs(b.axis === "y" ? b.z : b.y) + Math.abs(b.span ?? 0);
      return Math.max(Math.hypot(b.a0, other), Math.hypot(b.a1, other));
    }
    if (b.axis && b.a0 !== undefined && b.a1 !== undefined) {
      const other = b.axis === "y" ? b.z : b.y;
      // Its rim at each end: out along the axis it lies on, and its radius sideways off the ship's own axis.
      return Math.max(Math.hypot(b.a0, Math.abs(other) + b.r0), Math.hypot(b.a1, Math.abs(other) + b.r1));
    }
    return Math.hypot(b.y, b.z) + (b.shape === "panel" ? Math.abs(b.span ?? 0) : Math.max(b.r0, b.r1));
  };
  return { length_m, across_m: Math.max(0, ...bodies.map((b) => 2 * reach(b))) };
}

/** The kernel's totals for a placed build, in words beside the drawing. `year` is the "Parts from" year asked with. */
export function buildTotals(r: BuildRecipe, placed: readonly PlacedPart[], t: ShipTotals, year: number): BuildTotals {
  const nameOf = (k: string) => placed.find((q) => q.key === k)?.part.name ?? k;
  const mass_said: Record<string, string> = {};
  for (const [k, m] of Object.entries(t.mass_from)) {
    const w = massFromWords(m, nameOf, year);
    if (w) mass_said[k] = w;
  }
  // Parts left off the palette or clipped to nothing are already said by placing (placeBuild's notes).
  const missing = t.gaps.filter((g) => g.why !== "not_on_palette" && g.why !== "no_carrier").map(gapWords);
  return { ...t, ...buildSize(placed), missing, mass_said, shield_said: shieldWords(t, r.shield_g_cm2 ?? 0) };
}

/** The build laid out as a designer layout, so the plans, call-outs and 3D model draw it, with the kernel's sums of
 * it (`session.shipSums({ build: asked, year })`; `asked` is `r` unless an edit is still being summed). */
export function buildLayout(r: BuildRecipe, palette: PartsPalette, sums: ShipSums, year: number, asked: BuildRecipe = r): ShipLayout & { totals: BuildTotals; placed: PlacedPart[]; record: DesignShip } {
  const { placed, notes } = placeBuild(r, palette);
  // The words pair each figure with the recipe the kernel answered (`asked`), never a newer edit still being summed.
  const totals = buildTotals(asked, placed, sums.totals ?? emptyTotals(), year);
  const pieces = buildPieces(placed);
  return { name: r.name, style: "built", seed: 0, pieces, length_m: totals.length_m, across_m: totals.across_m, needs: needsFrom(sums.needs), notes: [...notes, ...totals.missing], totals, placed, record: sums.record as unknown as DesignShip };
}

/** The build's drawing alone, before (or without) its sums: a ghost tried at a point, a picture while the kernel answers. */
export function buildShape(r: BuildRecipe, palette: PartsPalette, tried = 0): { pieces: Piece[]; placed: PlacedPart[]; notes: string[]; length_m: number; across_m: number } {
  const { placed, notes } = placeBuild(r, palette, tried);
  return { pieces: buildPieces(placed), placed, notes, ...buildSize(placed) };
}

function emptyTotals(): ShipTotals {
  return { dry_t: 0, propellant_t: 0, tank_m3: {}, habitat_m3: 0, cargo_m3: 0, radiator_m2: 0, solar_m2: 0, electric_w: 0, thrust_n: 0, exhaust_km_s: 0, crew_area_m2: 0, shield_t: 0, unmassed: [], mass_from: {}, gaps: [] };
}

/** One budget bar: what the plan needs, what is built, and what is left (negative when the build overshoots: steer, never stop). */
export interface Budget {
  id: string;
  label: string;
  unit: string;
  need: number;
  built: number;
  left: number;
}

/** Build to a plan: the plan's needs (the kernel's `ship_sums` of the plan record, through `needsFrom`) beside what
 * is built. A comparison, no sums. */
export function budgets(n: Needs, t: ShipTotals): Budget[] {
  const out: Budget[] = [];
  const add = (id: string, label: string, unit: string, need: number, built: number) => out.push({ id, label, unit, need, built, left: need - built });
  // Tank room as one bar: the plan's needs are by what each holds (the sheet's names), the build's by fuel.
  const need = n.tanks.filter((k) => !k.stand_in).reduce((a, k) => a + k.volume_m3, 0);
  if (need > 0) add("tanks", `Tanks (${n.tanks.map((k) => k.name).join(", ")})`, "m3", need, Object.values(t.tank_m3).reduce((a, v) => a + v, 0));
  if (n.crew_m3 > 0) add("habitat", "Room for the crew", "m3", n.crew_m3, t.habitat_m3);
  if (n.cargo_m3 > 0) add("cargo", "Cargo room", "m3", n.cargo_m3, t.cargo_m3);
  if (n.radiator_m2 > 0) add("radiator", "Radiators", "m2", n.radiator_m2, t.radiator_m2);
  add("thrust", "Thrust", "N", n.drive.thrust_n, t.thrust_n);
  return out;
}

const GENERIC: Partial<Record<SystemKind, PartKind>> = { tanks: "tank", crew: "habitat", cargo: "pod", radiators: "radiator", wings: "solar", sensors: "dish", spine: "truss", bay: "bay" };

/** Open a ship the old generator laid out as parts (convert on open, coordinator 27 Nov 11:50): each body or panel
 * becomes the generic palette part of its kind at its own size, clipped in a line along the axis, with the rest on the
 * hull where they sat; the drive is the tech part for its fuel where one fits, or the generic chemical drive. What has
 * no part yet (shields, legs, chutes, scoops, plumes) is named. Saved, it never needs the generator again. */
export function fromLayout(l: ShipLayout, ship: DesignShip, palette: PartsPalette): { recipe: BuildRecipe; notes: string[] } {
  const notes: string[] = [];
  const parts: BuiltPart[] = [];
  const pick = (kind: PartKind) => palette.parts.find((p) => p.kind === kind && p.year === undefined && !p.advance && !p.shape.solids);
  const fuel = ship.fuels?.[0];
  const drivePart = palette.parts.find((p) => p.kind === "engine" && p.advance && fuel && driveFor(fuel) === p.advance) ?? palette.parts.find((p) => p.advance === "chemical-rocket");
  const axial = l.pieces.filter((p) => p.shape === "body" && Math.hypot(p.y, p.z) < 1e-6 && p.system !== "plume").sort((a, b) => a.x0 - b.x0);
  const skipped = new Set<string>();
  let n = 0;
  const keyOf = new Map<Piece, string>();
  let last: string | undefined;
  for (const p of axial) {
    const kind = p.system === "drive" ? "engine" : GENERIC[p.system];
    const part = kind === "engine" ? drivePart : kind ? pick(kind) : undefined;
    if (!part) {
      skipped.add(p.system);
      continue;
    }
    const key = `p${++n}`;
    const drive = kind === "engine" && !part.figures.thrust_n ? { drive: { thrust_n: l.needs.drive.thrust_n, exhaust_km_s: ship.exhaust_km_s, src: `catalogue ship ${ship.name}` } } : {};
    // A part that comes in fixed sizes keeps its own; a shape takes the size the old layout gave it.
    const size = part.scale.law === "fixed" ? {} : { length_m: Math.max(0.1, p.x1 - p.x0), radius_m: Math.max(0.05, Math.max(p.r0, p.r1)) };
    parts.push({ key, part: part.id, ...size, ...(last ? { on: last, place: "front" as const } : {}), ...drive });
    keyOf.set(p, key);
    last = key;
  }
  const carrierAt = (x: number) => axial.find((a) => keyOf.has(a) && a.x0 <= x && x <= a.x1) ?? axial.find((a) => keyOf.has(a));
  for (const p of l.pieces) {
    if (axial.includes(p) || p.system === "plume") continue;
    const kind = GENERIC[p.system];
    const part = kind ? pick(kind) : undefined;
    const mid = (p.x0 + p.x1) / 2;
    const c = carrierAt(mid);
    if (!part || !c) {
      skipped.add(p.system);
      continue;
    }
    const clock = p.shape === "panel" ? ((p.span ?? 1) >= 0 ? 90 : 270) : (Math.atan2(p.y, p.z) * 180) / Math.PI;
    const size = part.scale.law === "fixed" ? {} : { length_m: Math.max(0.1, p.x1 - p.x0), radius_m: Math.max(0.05, p.shape === "panel" ? part.shape.radius_m : Math.max(p.r0, p.r1)) };
    parts.push({ key: `p${++n}`, part: part.id, ...size, on: keyOf.get(c)!, place: "hull", along: (mid - c.x0) / Math.max(c.x1 - c.x0, 1e-6), clock_deg: Math.round(((clock % 360) + 360) % 360) });
  }
  if (skipped.size) notes.push(`No palette part yet for ${[...skipped].join(", ")}, so ${skipped.size > 1 ? "they are" : "it is"} left out of the build.`);
  return { recipe: { format: "sse.build/1", name: ship.name, parts, structure_t: Math.max(0, ship.dry_t - (ship.cargo_t ?? 0)), ...(ship.fuels ? { fuels: [...ship.fuels] } : {}), ...(ship.crew !== undefined ? { crew: ship.crew } : {}), ...(ship.cargo_t !== undefined ? { cargo_t: ship.cargo_t } : {}), plan: ship }, notes };
}

/** The tech advance whose drive burns a base-nav fuel, as the palette's tech parts are named. */
function driveFor(fuel: string): string | undefined {
  if (fuel === "hydrogen") return "nuclear-thermal";
  if (fuel.includes("fusion") || fuel === "deuterium" || fuel === "helium-3") return "fusion-torch";
  if (fuel === "xenon") return "ion-thruster";
  return undefined;
}
