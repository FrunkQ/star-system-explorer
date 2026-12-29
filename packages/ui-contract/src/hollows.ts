// The tools that work under the ground: dig a tunnel, a room or a shaft, widen a cave, join two. What each makes is a
// groundwork like any other (groundworks.ts), with `under`: the natural caves are never changed, the new hollow opens
// into every one it meets. Places here are metres east and north of the site.
import type { GroundShape, Groundwork, SpotSays } from "./groundworks.ts";
import { sayNumber } from "./figures.ts";

export type HollowTool = "tunnel" | "chamber" | "shaft" | "widen" | "join";
export const HOLLOW_TOOLS: readonly { id: HollowTool; label: string; says: string; line: boolean; /** What the thing it makes is called. */ kind: string }[] = [
  { id: "tunnel", label: "Tunnel", says: "Dig a passage from point to point: in at the ground, or on from a cave", line: true, kind: "tunnel" },
  { id: "chamber", label: "Room", says: "Hollow out a round room under a spot", line: false, kind: "chamber" },
  { id: "shaft", label: "Shaft", says: "Dig straight down from a spot: into the cave under it, if there is one", line: false, kind: "shaft" },
  { id: "widen", label: "Widen", says: "Make a stretch of a cave wider and higher", line: false, kind: "widened cave" },
  { id: "join", label: "Join", says: "Dig through from one cave to another", line: true, kind: "tunnel" },
];
export const isHollowTool = (t: string): t is HollowTool => HOLLOW_TOOLS.some((x) => x.id === t);

/** A passage as it runs under the site: its middle line on its floor, and how wide each side and how high it is from each point on. */
export interface CaveLine {
  id: string;
  points: readonly { x: number; y: number; floor_m: number; half_m: number; high_m: number }[];
}

/** A spot pressed for a tool: where, and how high the ground stands there. */
export interface PressedSpot {
  x: number;
  y: number;
  z: number;
}

/** A place on a passage's middle line. */
export interface OnCave {
  cave: CaveLine;
  /** The point of its line before it, and how far on to the next, 0 to 1. */
  at: number;
  along: number;
  x: number;
  y: number;
  floor_m: number;
  half_m: number;
  high_m: number;
  /** How far the spot asked about is from that line, m. */
  off_m: number;
}

const mix = (a: number, b: number, t: number) => a + t * (b - a);

/** The passage nearest a spot, by its walls; null where none is within `reach_m` of them. */
export function caveNear(caves: readonly CaveLine[], x: number, y: number, reach_m: number): OnCave | null {
  let best: OnCave | null = null;
  for (const cave of caves)
    cave.points.forEach((a, at) => {
      if (at > 0 && at === cave.points.length - 1) return;
      const b = cave.points[at + 1] ?? a;
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const l2 = dx * dx + dy * dy;
      const along = l2 > 0 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l2)) : 0;
      const [px, py] = [mix(a.x, b.x, along), mix(a.y, b.y, along)];
      const off_m = Math.hypot(x - px, y - py);
      if (off_m - a.half_m > reach_m || (best && off_m - a.half_m >= best.off_m - best.half_m)) return;
      best = { cave, at, along, x: px, y: py, floor_m: mix(a.floor_m, b.floor_m, along), half_m: a.half_m, high_m: a.high_m, off_m };
    });
  return best;
}

/** The stretch of a passage `long_m` long about a place on it. */
export function caveStretch(on: OnCave, long_m: number): { x: number; y: number; floor_m: number }[] {
  const walk = (way: 1 | -1) => {
    const out: { x: number; y: number; floor_m: number }[] = [];
    let from: { x: number; y: number; floor_m: number } = on;
    let left = long_m / 2;
    for (let i = way > 0 ? on.at + 1 : on.at; left > 0 && i >= 0 && i < on.cave.points.length; i += way) {
      const to = on.cave.points[i]!;
      const d = Math.hypot(to.x - from.x, to.y - from.y);
      if (d < 1e-6) continue;
      const t = Math.min(1, left / d);
      from = { x: mix(from.x, to.x, t), y: mix(from.y, to.y, t), floor_m: mix(from.floor_m, to.floor_m, t) };
      out.push(from);
      left -= d;
    }
    return out;
  };
  const here = { x: on.x, y: on.y, floor_m: on.floor_m };
  const [before, after] = [walk(-1).reverse(), walk(1)];
  return [...before, here, ...after];
}

/** How far outside a cave's walls, m, a press still means the cave: a tunnel or a shaft there goes on from its floor. */
const SNAP_M = 3;
/** How far a press may be from a cave to widen it or join it, m: it is seen only as a line on the ground. */
const FIND_M = 60;

export interface HollowSize {
  wide_m: number;
  high_m: number;
  /** How far under the ground the floor lies where no cave sets it; for "widen", how long a stretch. */
  deep_m: number;
}

/** The sizes a tool starts with. */
export const HOLLOW_START: Readonly<Record<HollowTool, HollowSize>> = {
  tunnel: { wide_m: 5, high_m: 4, deep_m: 20 },
  chamber: { wide_m: 30, high_m: 12, deep_m: 30 },
  shaft: { wide_m: 6, high_m: 4, deep_m: 30 },
  widen: { wide_m: 30, high_m: 15, deep_m: 60 },
  join: { wide_m: 5, high_m: 4, deep_m: 20 },
};

/** What a tool makes at the spots pressed, or why it makes nothing yet. */
export interface HollowMade {
  points: { x: number; y: number; floor_m: number }[];
  half_m: number;
  high_m: number;
  open: boolean;
  /** What to say of it: what it opens into. */
  says: string;
  /** The hollow already there that it takes in, whose rock is not dug again: that wide and high along its line. */
  was?: { half_m: number; high_m: number };
}

export function hollowMade(tool: HollowTool, spots: readonly PressedSpot[], caves: readonly CaveLine[], size: HollowSize): HollowMade | { why: string } {
  const none = (why: string) => ({ why });
  if (!spots.length || !(size.wide_m > 0) || !(size.high_m > 0)) return none("");
  const make = (points: HollowMade["points"], says: string, open = false): HollowMade => ({ points, half_m: size.wide_m / 2, high_m: size.high_m, open, says });
  const last = spots[spots.length - 1]!;
  if (tool === "widen") {
    const on = caveNear(caves, last.x, last.y, FIND_M);
    if (!on) return none("No cave runs near there. The lines on the ground show where they are.");
    if (size.wide_m <= 2 * on.half_m && size.high_m <= on.high_m) return none(`The cave is ${metres(2 * on.half_m)} m wide and ${metres(on.high_m)} m high there already.`);
    const line = caveStretch(on, size.deep_m);
    return { ...make(line, line.length < 2 ? "It opens the room out." : `It was ${metres(2 * on.half_m)} m wide and ${metres(on.high_m)} m high.`), was: { half_m: on.half_m, high_m: on.high_m } };
  }
  if (tool === "join") {
    const ends = [spots[0]!, last].map((p) => caveNear(caves, p.x, p.y, FIND_M));
    if (!ends[0]) return none("Start on a cave. The lines on the ground show where they are.");
    if (spots.length < 2) return none("");
    if (!ends[1]) return none("No cave runs near the second place.");
    const [a, b] = ends as [OnCave, OnCave];
    if (Math.hypot(a.x - b.x, a.y - b.y) < size.wide_m) return none("Those are the same place.");
    // Between the two ends it goes by any other place pressed, at a height on the way.
    const long = spots.slice(1).map((p, i) => Math.hypot(p.x - spots[i]!.x, p.y - spots[i]!.y));
    const whole = long.reduce((s, d) => s + d, 0);
    let run = 0;
    const by = spots.slice(1, -1).map((p, i) => ((run += long[i]!), { x: p.x, y: p.y, floor_m: mix(a.floor_m, b.floor_m, run / whole) }));
    return make([{ x: a.x, y: a.y, floor_m: a.floor_m }, ...by, { x: b.x, y: b.y, floor_m: b.floor_m }], "It opens into a cave at each end.");
  }
  const on = (p: PressedSpot) => caveNear(caves, p.x, p.y, SNAP_M);
  if (tool === "tunnel") {
    if (spots.length < 2) return none("");
    const met = spots.map(on);
    const points = spots.map((p, i) => (met[i] ? { x: met[i].x, y: met[i].y, floor_m: met[i].floor_m } : { x: p.x, y: p.y, floor_m: i === 0 ? p.z : p.z - size.deep_m }));
    if (points.some((p, i) => i > 0 && Math.hypot(p.x - points[i - 1]!.x, p.y - points[i - 1]!.y) < 0.5)) return none("Two of those are the same place.");
    const [first, end] = [met[0], met[met.length - 1]];
    return make(points, `It starts ${first ? "in a cave" : "at the ground"} and ends ${end ? "in a cave" : `${metres(size.deep_m)} m under the ground`}.`);
  }
  const cave = on(last);
  if (tool === "shaft") {
    const floor_m = cave ? cave.floor_m : last.z - size.deep_m;
    if (!(last.z > floor_m)) return none("The cave is open to the sky there already.");
    // Open all the way up: its height is its depth.
    return { ...make([{ x: last.x, y: last.y, floor_m }], cave ? "It comes down into the cave." : "", true), high_m: Math.min(1000, Math.max(1, last.z - floor_m)), ...(cave ? { was: { half_m: cave.half_m, high_m: cave.high_m } } : {}) };
  }
  return make([{ x: cave ? cave.x : last.x, y: cave ? cave.y : last.y, floor_m: cave ? cave.floor_m : last.z - size.deep_m }], cave ? "It opens into the cave." : "No cave meets it: join it to one, or sink a shaft to it.");
}

/** The groundwork a hollow is kept as. */
export function hollowShape(h: HollowMade, place: (x: number, y: number) => { lat: number; lon: number }): GroundShape {
  return {
    line: h.points.map((p): [number, number] => {
      const { lat, lon } = place(p.x, p.y);
      return [lat, lon];
    }),
    half_width_m: h.half_m,
    side_m: 0,
    change: { to_m: h.points.map((p) => p.floor_m) },
    only: "dig",
    under: { high_m: h.high_m, ...(h.open ? { open: true } : {}) },
  };
}

const metres = (m: number) => sayNumber(m, 0, { upTo: m >= 10 ? 0 : 1 });

/** What a press on the ground says where a dug hollow lies under it, `deep_m` down to its floor. Players told it is natural hear only that. */
export function hollowSays(w: Groundwork, work: number, deep_m: number): SpotSays {
  const wide = metres(2 * w.shape.half_width_m);
  const open = !!w.shape.under?.open;
  if (!w.artificial) return { title: w.name || (open ? "A shaft in the rock" : "A cave"), lines: [`Its floor is ${metres(deep_m)} m under the ground here.`], work };
  const kind = w.kind || (open ? "shaft" : w.shape.line.length > 1 ? "tunnel" : "chamber");
  const lines = [
    ...(w.name || w.made_by ? [`${[w.name, w.made_by ? `${w.name ? "made" : "Made"} by ${w.made_by}` : ""].filter(Boolean).join(", ")}.`] : []),
    ...(w.natural === undefined ? [] : [w.natural ? `Players are told it is a natural feature, ${w.natural}.` : "Players are told it is natural."]),
    `Its floor is ${metres(deep_m)} m under the ground here${open ? "" : `, and it is ${metres(w.shape.under?.high_m ?? 0)} m high`}.`,
  ];
  return { title: `Artificial: ${/^[aeiou]/i.test(kind) ? "an" : "a"} ${kind}, ${wide} m wide`, lines, work };
}
