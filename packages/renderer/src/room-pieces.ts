// Prefabricated rooms (a part whose shape's look is "room"): square cells on legs, joined side by side into a base. A
// room is a whole number of cells each way, or has one end or both rounded; where it meets another room its edge runs
// straight through, and where it does not it is chamfered, with a window or a door in each cell of its wall. The ground
// (ground-built.ts) and the Shipyard (builder-shapes.ts) draw the same pieces. Pure numbers.
import type { Part, RoomStyle, RoomTone } from "../../ui-contract/src/index.ts";
import { hulkPieces, roomMasses, scrapPieces, sharesOf, type MassRoom } from "./room-masses.ts";
import type { DoorRoom, Leaf } from "./doors.ts";
import type { Piece, SystemKind } from "./ship-design.ts";
import type { RockShape } from "./mined-rock.ts";
import { isWorks, WORKS, worksPieces } from "./works-pieces.ts";

type P2 = [number, number];

/** What a room is laid out from: a placed part's own numbers (ship-build.ts `PlacedPart`). */
export interface RoomAt {
  key: string;
  shape: Part["shape"];
  /** Its underside's height, and its middle across. */
  x0: number;
  y: number;
  z: number;
  /** Quarter turns: 0 has its span along z. */
  turn_deg: number;
  /** It stands on another room's roof, so it has no legs. */
  upper: boolean;
  /** The way it is built (missing: the plain prefab), and the soil heaped over it, m. */
  style?: RoomStyle;
  cover_m?: number;
  /** A garage laid out solid, for the ground it covers. */
  filled?: boolean;
  /** A small asteroid: whose lump it is. */
  rock?: RockShape;
}

// The look of a prefab, metres: authored for the picture (fudge register, JD3-rooms).
/** How far a wall leans in at the roof and the floor, and over what height. */
const CHAMFER = 0.45;
const SILL = 0.28;
/** The gap under the floor that the legs stand in. */
const CLEAR = 0.7;
const POST_R = 0.09;
const POST_UP = 0.4;
const PLATE = { gap: 0.16, thick: 0.05 } as const;
const WINDOW = { half: 0.85, lo: 0.52, hi: 0.76, proud: 0.03 } as const;
const DOOR = { half: 0.75, lo: 0.06, hi: 0.72 } as const;
const GATE_HALF_CELLS = 0.92;
/** A garage: the wall behind it, the frame round its gate and its lamp, m. */
const GARAGE = { back_m: 0.9, frame_m: 0.22, lamp_m: 0.12 } as const;
const ARC = 10;
/** Steps round half a tank: a drum many metres across is looked at from its foot, where ten flats would show. */
const TANK_ARC = 24;
/** A rung's rise, m, and the most rungs drawn (a taller tank's stand further apart); the rail round its roof: how high, and how far apart its posts. */
const TANK_FITTINGS = { rung_m: 0.4, rungs: 60, rail_m: 1.1, post_m: 2.5 } as const;
/** A soil heap's run for each metre of its height (about 63 degrees: bagged or blocked, not tipped). */
const HEAP_RUN = 0.5;

/** A room's outline, anticlockwise in (y, z), from its half-width, its span and its rounded ends. */
export function roomOutline(s: Part["shape"], turn_deg = 0): P2[] {
  const w = s.radius_m;
  const h = (s.span_m ?? 2 * w) / 2;
  const ends = s.round_ends ?? 0;
  const steps = s.roof === "tank" ? TANK_ARC : ARC;
  const out: P2[] = [];
  const arc = (from: number, cz: number) => {
    for (let i = 0; i <= steps; i++) {
      const a = from + (i * Math.PI) / steps;
      out.push([w * Math.cos(a), cz + w * Math.sin(a)]);
    }
  };
  if (ends > 1) arc(Math.PI, -h + w);
  else out.push([-w, -h], [w, -h]);
  if (ends > 0) arc(0, h - w);
  else out.push([w, h], [-w, h]);
  // A full disc's two arcs meet: the doubled points go.
  const kept = out.filter((p, i) => {
    const q = out[(i + 1) % out.length]!;
    return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-6;
  });
  const q = ((Math.round(turn_deg / 90) % 4) + 4) % 4;
  return kept.map(([y, z]) => (q === 0 ? [y, z] : q === 1 ? [z, -y] : q === 2 ? [-y, -z] : [-z, y]));
}

/** A convex outline with each edge moved in by its own distance (out when negative). */
export function insetBy(o: readonly P2[], d: readonly number[]): P2[] {
  const n = o.length;
  const line = (i: number) => {
    const a = o[i]!;
    const b = o[(i + 1) % n]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const u: P2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    // Anticlockwise, so the inside is on the left.
    return { u, p: [a[0] - u[1] * d[i]!, a[1] + u[0] * d[i]!] as P2 };
  };
  return o.map((_, i) => {
    const a = line((i + n - 1) % n);
    const b = line(i);
    const det = a.u[0] * b.u[1] - a.u[1] * b.u[0];
    if (Math.abs(det) < 1e-9) return b.p;
    const t = ((b.p[0] - a.p[0]) * b.u[1] - (b.p[1] - a.p[1]) * b.u[0]) / det;
    return [a.p[0] + t * a.u[0], a.p[1] + t * a.u[1]];
  });
}

/** The part of a rectangle inside a convex anticlockwise outline. */
function clipped(rect: readonly P2[], o: readonly P2[]): P2[] {
  let got: P2[] = [...rect];
  for (let i = 0; i < o.length && got.length; i++) {
    const a = o[i]!;
    const b = o[(i + 1) % o.length]!;
    const side = (p: P2) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    const next: P2[] = [];
    got.forEach((p, k) => {
      const q = got[(k + 1) % got.length]!;
      const [sp, sq] = [side(p), side(q)];
      if (sp >= 0) next.push(p);
      if (sp * sq < 0) next.push([p[0] + ((q[0] - p[0]) * sp) / (sp - sq), p[1] + ((q[1] - p[1]) * sp) / (sp - sq)]);
    });
    got = next;
  }
  return got;
}

const areaOf = (o: readonly P2[]) => o.reduce((s, p, i) => s + p[0] * o[(i + 1) % o.length]![1] - p[1] * o[(i + 1) % o.length]![0], 0) / 2;

interface Laid {
  at: RoomAt;
  /** Its outline in the build's frame. */
  o: P2[];
}
const NEAR = 0.05;
/** The share of edge `a`-`b` a neighbour's edges cover from outside, as [from, to] along it. */
function meets(a: P2, b: P2, others: readonly Laid[], level: number): { from: number; to: number; whole: boolean }[] {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const u: P2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  const out: { from: number; to: number; whole: boolean }[] = [];
  for (const r of others) {
    if (Math.abs(r.at.x0 - level) > NEAR) continue;
    for (let i = 0; i < r.o.length; i++) {
      const p = r.o[i]!;
      const q = r.o[(i + 1) % r.o.length]!;
      const off = (c: P2) => Math.abs((c[0] - a[0]) * u[1] - (c[1] - a[1]) * u[0]);
      if (off(p) > NEAR || off(q) > NEAR) continue;
      const t = [p, q].map((c) => (c[0] - a[0]) * u[0] + (c[1] - a[1]) * u[1]);
      const [from, to] = [Math.max(0, Math.min(...t)), Math.min(l, Math.max(...t))];
      if (to - from < 0.5) continue;
      // Whole: all of the neighbour's edge lies on this one too.
      out.push({ from, to, whole: Math.min(...t) > -NEAR && Math.max(...t) < l + NEAR });
    }
  }
  return out;
}

export const laidOf = (at: RoomAt): Laid => ({ at, o: roomOutline(at.shape, at.turn_deg).map(([y, z]) => [at.y + y, at.z + z]) });

/** Walls as the first prefab has them (no style): a short sill, upright, and a lean at the roof. */
const PREFAB: Pick<RoomStyle, "legs" | "posts" | "plates" | "window"> = { legs: true, posts: true, plates: true, window: WINDOW };

/** How far in from its edge the most leaning ring of a style's walls stands, m. */
const leanMost = (s: RoomStyle | undefined) => (s ? Math.max(0, ...s.wall.map((w) => w[1])) : CHAMFER);

/** A room's walls, bottom up: each course's height, how far in it stands, m, and what it is made of. */
const ringsOf = (style: RoomStyle | undefined, lo: number, hi: number): [number, number, RoomTone?][] =>
  style ? style.wall.map(([k, d, tone]) => [lo + k * (hi - lo), d, tone]) : [[lo, SILL, "trim"], [lo + SILL, 0], [hi - CHAMFER, 0], [hi, CHAMFER]];
/** How much of its style's lean a room too small for it takes. */
const narrowOf = ({ shape: s, style }: RoomAt) => Math.min(1, (0.8 * Math.min(s.radius_m, (s.span_m ?? 2 * s.radius_m) / 2)) / Math.max(1e-6, leanMost(style)));

/** A room's free corners cut back, where the walls either side of the corner are free that far; `of` is the corner each
 * cut edge took off (null for a wall). */
function cutCorners(o: readonly P2[], corner: { cut_m: number; steps: number }, taken: (i: number, from: number, to: number) => boolean): { o: P2[]; of: (P2 | null)[] } {
  const n = o.length;
  const out: P2[] = [];
  const of: (P2 | null)[] = [];
  o.forEach((p, i) => {
    const [a, b] = [o[(i + n - 1) % n]!, o[(i + 1) % n]!];
    const [la, lb] = [Math.hypot(p[0] - a[0], p[1] - a[1]), Math.hypot(b[0] - p[0], b[1] - p[1])];
    const [ua, ub]: [P2, P2] = [[(p[0] - a[0]) / la, (p[1] - a[1]) / la], [(b[0] - p[0]) / lb, (b[1] - p[1]) / lb]];
    const c = Math.min(corner.cut_m, 0.32 * la, 0.32 * lb);
    if (Math.abs(ua[0] * ub[1] - ua[1] * ub[0]) < 0.9 || taken((i + n - 1) % n, la - c, la) || taken(i, 0, c)) {
      out.push(p);
      of.push(null);
      return;
    }
    // From one wall to the next along a curve that touches both.
    for (let k = 0; k <= corner.steps; k++) {
      const t = k / corner.steps;
      const q = (d: 0 | 1) => (1 - t) ** 2 * (p[d] - c * ua[d]) + 2 * t * (1 - t) * p[d] + t * t * (p[d] + c * ub[d]);
      out.push([q(0), q(1)]);
      of.push(k < corner.steps ? p : null);
    }
  });
  return { o: out, of };
}

/** One room's pieces, given every room of the build. */
export function roomPieces(at: RoomAt, all: readonly RoomAt[], system: SystemKind, label: string): Piece[] {
  const me = laidOf(at);
  const others = all.filter((r) => r.key !== at.key).map(laidOf);
  const { shape: s, style } = at;
  // A tank is one drum on the ground, in its base's own walls and paint.
  const tank = s.roof === "tank";
  const look = { ...(style ?? PREFAB), ...(tank ? { legs: false, posts: false, plates: false } : {}), ...(s.opening === "gate" ? { legs: false } : {}) };
  const cell = s.cell_m ?? 2 * s.radius_m;
  const [w, h] = [s.radius_m, (s.span_m ?? 2 * s.radius_m) / 2];
  const lo = at.x0 + (at.upper ? 0 : CLEAR);
  const hi = at.x0 + s.length_m;
  const tall = hi - lo;
  const cover = at.upper ? 0 : (at.cover_m ?? 0);
  const out: Piece[] = [];
  const own = { system, label, part: at.key, member: at.key };
  const toned = (tone?: RoomTone) => (tone ? { tone, ...(style?.tones?.[tone] ? { hue: style.tones[tone] } : {}) } : {});
  const prism = (x0: number, x1: number, foot: P2[], head: P2[], tone?: RoomTone, pane = false) => {
    const rel = (o: P2[]) => o.map(([y, z]) => [y - at.y, z - at.z] as P2);
    out.push({ ...own, shape: "body", x0, x1, r0: Math.min(w, h), r1: Math.min(w, h), y: at.y, z: at.z, sides: 4, prism: { foot: rel(foot), head: rel(head) }, ...toned(tone), ...(pane ? { pane } : {}) });
  };
  // What its masses, or a wreck or a heap in its place, need of it.
  const massRoom = (foot: number): MassRoom => ({ key: at.key, shape: s, y: at.y, z: at.z, turn_deg: at.turn_deg, o: me.o, free: (i, t) => !joins[i]!.some((j) => t > j.from - NEAR && t < j.to + NEAR), door: doorOf(at), foot, own, toned });
  if (s.roof === "hulk" || s.roof === "scrap") return (s.roof === "hulk" ? hulkPieces : scrapPieces)({ key: at.key, shape: s, y: at.y, z: at.z, turn_deg: at.turn_deg, o: me.o, free: () => true, door: null, foot: at.x0, own, toned });
  if (isWorks(s.roof)) return worksPieces({ ...(at.rock ? { rock: at.rock } : {}), key: at.key, shape: s, y: at.y, z: at.z, turn_deg: at.turn_deg, o: me.o, free: () => true, door: null, foot: at.x0, own, toned });
  let cutFrom: (P2 | null)[] = [];
  if (style?.corner) {
    const whole = me.o;
    const met = whole.map((a, i) => meets(a, whole[(i + 1) % whole.length]!, others, at.x0));
    ({ o: me.o, of: cutFrom } = cutCorners(whole, style.corner, (i, from, to) => met[i]!.some((j) => j.to > from - NEAR && j.from < to + NEAR)));
  }
  const n = me.o.length;
  const joins = me.o.map((a, i) => meets(a, me.o[(i + 1) % n]!, others, at.x0));
  // Whether an edge ends in square corners: beside a curve it can only run straight up, not reach out.
  const way = (i: number) => Math.atan2(me.o[(i + 1) % n]![1] - me.o[i % n]![1], me.o[(i + 1) % n]![0] - me.o[i % n]![0]);
  const square = (i: number) => [way(i) - way(i + n - 1), way(i + 1) - way(i)].every((t) => Math.abs(Math.sin(t)) > 0.9);
  // How far a passage must run on to reach a wider room's wall where it leans furthest.
  const reach = Math.max(CHAMFER, ...all.map((r) => leanMost(r.style))) * (style || all.some((r) => r.style) ? 1.05 : 1);
  /** Each edge's own inset where the walls stand `d` in: none where two rooms' ends match, into the other's wall where it is the wider. */
  const held = me.o.map((a, i) => {
    const l = Math.hypot(me.o[(i + 1) % n]![0] - a[0], me.o[(i + 1) % n]![1] - a[1]);
    const j = joins[i]!.find((x) => x.to - x.from > l - 2 * NEAR);
    // A straight side running into a curve leans with the curve, or the two would part: the next room reaches it.
    return !j || (style && !square(i)) ? null : j.whole || !square(i) ? 0 : -reach;
  });
  const narrow = narrowOf(at);
  /** How far a cut corner's edge moves in when the walls beside it do: past the corner's own curve it keeps just off the point they meet at. */
  const corners = me.o.map((a, i) => {
    const p = cutFrom[i];
    if (!p) return null;
    const t = way(i);
    return { turn: Math.abs(Math.cos(t)) + Math.abs(Math.sin(t)), off: (p[0] - a[0]) * Math.sin(t) - (p[1] - a[1]) * Math.cos(t) };
  });
  const inBy = (d: number, i: number) => (corners[i] ? Math.max(d, d * corners[i]!.turn - corners[i]!.off + 0.03) : d);
  const ring = (d: number): P2[] => insetBy(me.o, held.map((x, i) => x ?? inBy(d * narrow, i)));

  // Under soil only the heap shows, a steep one of bags or blocks, upright where the next room carries on.
  if (cover > 0) {
    const run = (tall + CLEAR + cover) * HEAP_RUN;
    const top = hi + cover;
    const heap = (d: number) => insetBy(me.o, held.map((x, i) => (x === null ? inBy(d, i) : Math.min(x, 0))));
    const mid = at.x0 + 0.62 * (top - at.x0);
    prism(at.x0, mid, heap(-run), heap(-0.45 * run), "soil");
    prism(mid, top, heap(-0.45 * run), heap(0.35 * Math.min(w, h)), "soil");
    out.push(...(style?.masses ? roomMasses(massRoom(top - 0.9), style.masses) : roofKit(at, top - 0.15, own, toned)));
    return out;
  }

  const rings = ringsOf(style, lo, hi);
  // A garage is walls round the ground it stands on: every course of them is cut away behind the gate, which is a door of
  // its own (`gateDoor`).
  const gate = !at.filled && garageOpens(at) ? gateOf(at, me.o) : null;
  const head = gate ? gate.head : 0;
  const course = (x0: number, x1: number, foot: P2[], top: P2[], tone?: RoomTone) => {
    if (!gate || x0 >= head) return void prism(x0, x1, foot, top, tone);
    if (x1 > head + 1e-6) {
      const at_head = foot.map((p, i): P2 => [p[0] + ((top[i]![0] - p[0]) * (head - x0)) / (x1 - x0), p[1] + ((top[i]![1] - p[1]) * (head - x0)) / (x1 - x0)]);
      course(x0, head, foot, at_head, tone);
      return void prism(head, x1, at_head, top, tone);
    }
    for (const side of gate.walls) {
      const [a, b] = [clipped(side, foot), clipped(side, top)];
      if (a.length > 2 && areaOf(a) > 0.01) prism(x0, x1, a, a.length === b.length ? b : a, tone);
    }
  };
  for (let i = 0; i + 1 < rings.length; i++) course(rings[i]![0], rings[i + 1]![0], ring(rings[i]![1]), ring(rings[i + 1]![1]), s.roof === "glass" && !rings[i]![2] && i > 0 ? "glass" : rings[i]![2]);
  let crown = rings.at(-1)![0];
  if (style?.gable && crown < hi - 0.05) {
    // To a ridge along the room, or in to a point over a round one.
    const eave = rings.at(-1)![1] * narrow;
    const across = Math.min(w, h) - eave - 0.08;
    const round = (s.round_ends ?? 0) > 0;
    const long = h >= w === (Math.round(at.turn_deg / 90) % 2 === 0) ? 1 : 0;
    const head = insetBy(me.o, me.o.map((_, i) => (held[i] !== null ? held[i]! : round || Math.abs([Math.cos(way(i)), Math.sin(way(i))][long]!) > 0.7 ? eave + across * (round ? 0.96 : 1) : eave)));
    prism(crown, hi, ring(rings.at(-1)![1]), head, s.roof === "glass" ? "glass" : undefined);
    crown = hi;
  }
  // With no legs its own wall comes down to the ground, a little spread: a dark plinth read as a slab it stood off the ground on.
  if (!look.legs && !at.upper) course(at.x0, lo, ring(rings[0]![1] - 0.25), ring(rings[0]![1]));
  if (gate) {
    for (const q of gate.frame) prism(at.x0, head + GARAGE.frame_m, q, q, "trim");
    prism(head, head + GARAGE.frame_m, gate.over, gate.over, "trim");
    prism(head - GARAGE.lamp_m, head, gate.lamp, gate.lamp, "light");
  }

  if (tank && !style?.masses) {
    // Hoops where its wall stands straight, a pipe down one side and a ladder down the other.
    const lean = (k: number) => {
      const i = Math.max(1, rings.findIndex((r) => r[0] >= lo + k * tall));
      const [p, q] = [rings[i - 1]!, rings[i]!];
      return (p[1] + ((q[1] - p[1]) * (lo + k * tall - p[0])) / Math.max(1e-6, q[0] - p[0])) * narrow;
    };
    const hoops = Math.max(2, Math.round(tall / 3));
    for (let i = 1; i < hoops; i++) {
      const d = lean(i / hoops);
      if (d < 0.35) prism(lo + (i / hoops) * tall - 0.1, lo + (i / hoops) * tall + 0.1, ring(d - 0.07), ring(d - 0.07), "trim");
    }
    for (const [a, r] of [[0.6, 0.16], [3.9, 0.07], [3.9 + 0.5 / w, 0.07]] as const) {
      const d = w - Math.min(...[0.2, 0.5, 0.8].map(lean)) + r;
      out.push({ ...own, shape: "body", x0: at.x0 + 0.05, x1: lo + 0.86 * tall, r0: r, r1: r, y: at.y + d * Math.cos(a), z: at.z + d * Math.sin(a), sides: 6, ...toned("trim") });
    }
    // The ladder's rungs, and a hatch at its foot: the two things on a tank that are a person's size.
    const stand = w - Math.min(...[0.2, 0.5, 0.8].map(lean)) + 0.07;
    const mid = 3.9 + 0.25 / w;
    /** A small box on the wall at `a` round, `half` each way along it, from `r0` out to `r1`. */
    const onWall = (a: number, half: number, r0: number, r1: number, x0: number, x1: number, tone?: RoomTone) => {
      const quad = ([[r0, -half], [r1, -half], [r1, half], [r0, half]] as const).map(([r, t]): P2 => [at.y + r * Math.cos(a) - t * Math.sin(a), at.z + r * Math.sin(a) + t * Math.cos(a)]);
      prism(x0, x1, quad, quad, tone);
    };
    const rungs = Math.min(TANK_FITTINGS.rungs, Math.floor((0.86 * tall) / TANK_FITTINGS.rung_m));
    for (let i = 1; i <= rungs; i++) onWall(mid, 0.25, stand - 0.02, stand + 0.02, lo + (i * 0.86 * tall) / (rungs + 1) - 0.02, lo + (i * 0.86 * tall) / (rungs + 1) + 0.02, "trim");
    const foot = w - lean(0.08);
    onWall(mid + 2.2 / w, 0.75, foot - 0.4, foot + 0.12, at.x0 + 0.05, at.x0 + 2.35, "trim");
    onWall(mid + 2.2 / w, 0.55, foot - 0.4, foot + 0.16, at.x0 + 0.15, at.x0 + 2.2, "dark");
  }

  // The roof's plates, one to a cell, cut to the outline.
  const top = rings.at(-1)![1];
  const turned = Math.round(at.turn_deg / 90) % 2 !== 0;
  const [half_y, half_z] = turned ? [h, w] : [w, h];
  const odd = style?.patches ? sharesOf(`${at.key}/patches`) : null;
  /** Now and then a plate from something else. */
  const patched = (share: number, put: () => void) => {
    if (!odd || odd() > share) return void put();
    const from = out.length;
    put();
    const hue = style!.patches![Math.floor(odd() * style!.patches!.length)]!;
    for (let i = from; i < out.length; i++) out[i] = { ...out[i]!, tone: "trim", hue };
  };
  if (look.plates && !style?.gable && s.roof !== "glass") {
    const inside = insetBy(me.o, held.map((x, i) => (x === null ? inBy(top * narrow + PLATE.gap, i) : Math.max(0, x) + PLATE.gap)));
    const ny = Math.max(1, Math.round((2 * half_y) / cell));
    const nz = Math.max(1, Math.round((2 * half_z) / cell));
    // The seams between them show the frame.
    prism(hi, hi + 0.01, inside, inside, "trim");
    for (let i = 0; i < ny; i++)
      for (let k = 0; k < nz; k++) {
        const y0 = at.y - half_y + (2 * half_y * i) / ny + PLATE.gap;
        const y1 = at.y - half_y + (2 * half_y * (i + 1)) / ny - PLATE.gap;
        const z0 = at.z - half_z + (2 * half_z * k) / nz + PLATE.gap;
        const z1 = at.z - half_z + (2 * half_z * (k + 1)) / nz - PLATE.gap;
        const plate = clipped([[y0, z0], [y1, z0], [y1, z1], [y0, z1]], inside);
        if (plate.length > 2 && areaOf(plate) > 0.4) patched(0.45, () => prism(hi, hi + PLATE.thick, plate, plate));
      }
  }

  // Each wall, a cell at a time: a post at each end of it, a window or the door in the middle where nothing joins.
  const post = ([y, z]: P2) => {
    if (!look.legs && !look.posts) return;
    if (out.some((p) => !p.prism && Math.hypot(p.y - y, p.z - z) < 0.3)) return;
    const stand = (x0: number, x1: number, r: number) => out.push({ ...own, shape: "body", x0, x1, r0: r, r1: r, y, z, sides: 6, ...toned("trim") });
    stand(at.x0, look.posts ? hi + POST_UP : lo + 0.1 * tall, POST_R);
    if (!at.upper) stand(at.x0, at.x0 + 0.08, POST_R * 2.6);
  };
  /** How far in the wall stands at a height, for a free edge. */
  const inAt = (x: number) => {
    if (!style) return 0;
    const i = rings.findIndex((r) => r[0] >= x);
    if (i <= 0) return (i < 0 ? top : rings[0]![1]) * narrow;
    const [p, q] = [rings[i - 1]!, rings[i]!];
    return (p[1] + ((q[1] - p[1]) * (x - p[0])) / Math.max(1e-6, q[0] - p[0])) * narrow;
  };
  // Legs stand under the floor, which may be drawn in from the edge.
  const stood = look.posts ? -POST_R : Math.max(0, inAt(lo)) + POST_R;
  const arcs: P2[] = [];
  for (let i = 0; i < n; i++) {
    const a = me.o[i]!;
    const b = me.o[(i + 1) % n]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const doorway = (s.opening === "door" || s.opening === "gate") && isDoorWall(at, a, b);
    if (l < 0.6 * cell && !doorway) {
      arcs.push(a, b);
      continue;
    }
    const u: P2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    const many = Math.max(1, Math.round(l / cell));
    const along = (t: number, off: number): P2 => [a[0] + u[0] * t + u[1] * off, a[1] + u[1] * t - u[0] * off];
    const open = (t: number) => !joins[i]!.some((j) => t > j.from - NEAR && t < j.to + NEAR);
    const pane = (t: number, half: number, x0: number, x1: number, tone: RoomTone, window = false) => {
      const at_h = (x: number) => {
        const d = inAt(x);
        const q = [along(t - half, WINDOW.proud - d), along(t - half, -0.1 - d), along(t + half, -0.1 - d), along(t + half, WINDOW.proud - d)].reverse() as P2[];
        return areaOf(q) > 0 ? q : q.reverse();
      };
      prism(x0, x1, at_h(x0), at_h(x1), tone, window);
    };
    // The door is in the wall its span starts from (the outline's first edge).
    if (doorway && !gate) {
      // A frame that stands out from the wall as far as its foot, so a way in is plain in any style.
      const half = s.opening === "gate" ? (GATE_HALF_CELLS * l) / 2 : DOOR.half;
      const head = lo + (s.opening === "gate" ? 0.8 : DOOR.hi) * tall;
      const out_m = Math.max(inAt(lo + DOOR.lo * tall), inAt(head));
      if (style && out_m > 0.05) {
        const q = [along(l / 2 - half - 0.2, 0.02), along(l / 2 - half - 0.2, -out_m - 0.1), along(l / 2 + half + 0.2, -out_m - 0.1), along(l / 2 + half + 0.2, 0.02)].reverse() as P2[];
        const ccw = areaOf(q) > 0 ? q : q.reverse();
        prism(lo, head + 0.2, ccw, ccw);
        const face = [along(l / 2 - half, 0.05), along(l / 2 - half, -0.05), along(l / 2 + half, -0.05), along(l / 2 + half, 0.05)].reverse() as P2[];
        const f = areaOf(face) > 0 ? face : face.reverse();
        prism(lo + DOOR.lo * tall, head, f, f, "dark");
      } else pane(l / 2, half, lo + DOOR.lo * tall, head, "dark");
    }
    for (let k = 0; k <= many; k++) {
      const t = (k * l) / many;
      if (open(t) && !(gate && doorway && k && k < many)) post(along(t, -stood));
      if (k === many) break;
      const mid = ((k + 0.5) * l) / many;
      // A plate over a hole: low, high or beside the window, its own size.
      if (odd && open(mid) && !doorway && odd() < 0.7) {
        const [half, low, up] = [0.35 + 0.8 * odd(), 0.08 + 0.4 * odd(), 0.2 + 0.25 * odd()];
        patched(1, () => pane(mid + 0.8 * (odd() - 0.5), half, lo + low * tall, lo + (low + up) * tall, "trim"));
      }
      if (!open(mid) || doorway || s.opening === "blind" || !look.window || s.roof === "glass") continue;
      const g = look.window;
      pane(mid, Math.min(g.half, 0.32 * cell), lo + g.lo * tall, lo + g.hi * tall, "glow" in g && g.glow ? "light" : "dark", true);
    }
  }
  // Round a curve, a post about every cell.
  let last: P2 | null = null;
  for (const p of arcs) if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.8 * cell) post((last = p));
  if (style?.masses) out.push(...roomMasses(massRoom(lo), style.masses));
  // A thing grown or stacked up has no flat roof to put a mast on: its masses say what each room is for.
  if (style?.masses && !look.plates) return out;
  out.push(...roofKit(at, style?.gable ? crown - 0.3 * (hi - rings.at(-1)![0]) : hi, own, toned, style?.gable ? Math.min(w, h) - 0.2 : top * narrow));
  return out;
}

/** Whether a wall is the one the room's door is in: the end its span starts from. */
function isDoorWall(at: RoomAt, a: P2, b: P2): boolean {
  const o = laidOf(at).o;
  const [p, q] = [o[0]!, o[1]!];
  const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
  const off = (c: P2) => Math.abs((c[0] - p[0]) * (q[1] - p[1]) - (c[1] - p[1]) * (q[0] - p[0])) / l;
  return off(a) < NEAR && off(b) < NEAR;
}

/** Whether a room is a garage whose gate can go up, with room inside: not one under soil, or grown and not built. */
export const garageOpens = (at: Pick<RoomAt, "shape" | "cover_m" | "style" | "upper">): boolean => at.shape.opening === "gate" && !at.upper && !((at.cover_m ?? 0) > 0) && !at.style?.masses;

const FAR = 100;
/** A garage in plan: how high its way in is, the ground its walls are kept to (each side of the gate, and behind), the frame round the gate, and the lamp over it. */
function gateOf(at: RoomAt, o: readonly P2[]) {
  const [lo, hi] = [at.x0 + CLEAR, at.x0 + at.shape.length_m];
  const rings = ringsOf(at.style, lo, hi);
  const head = Math.min(lo + 0.8 * (hi - lo), rings.at(-1)![0] - 0.1);
  const lean_m = narrowOf(at) * Math.max(0, ...rings.filter((r) => r[0] < head).map((r) => r[1]));
  // The wall its gate is in, less what its corners take.
  const i = o.findIndex((q, k) => isDoorWall(at, q, o[(k + 1) % o.length]!));
  if (i < 0) return null;
  const [a, b] = [o[i]!, o[(i + 1) % o.length]!];
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const u: P2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  // Along the gate's wall, and in from it.
  const p = (t: number, d: number): P2 => [a[0] + u[0] * t - u[1] * d, a[1] + u[1] * t + u[0] * d];
  const quad = (t0: number, t1: number, d0: number, d1: number): P2[] => [p(t0, d0), p(t1, d0), p(t1, d1), p(t0, d1)];
  const deep = Math.max(...o.map((q) => (q[1] - a[1]) * u[0] - (q[0] - a[0]) * u[1])) - GARAGE.back_m - lean_m;
  // Walls that lean in take from the gate what they need to stand beside it.
  const half = Math.min((GATE_HALF_CELLS * l) / 2, Math.max(0.3 * l, l / 2 - lean_m - GARAGE.frame_m));
  const [t0, t1, f] = [l / 2 - half, l / 2 + half, GARAGE.frame_m];
  return { head, half, deep, walls: [quad(-FAR, t0, -FAR, FAR), quad(t1, FAR, -FAR, FAR), quad(t0, t1, deep, FAR)], frame: [quad(t0 - f, t0, -0.06, f), quad(t1, t1 + f, -0.06, f)], over: quad(t0, t1, -0.06, f), lamp: quad(l / 2 - 1.2, l / 2 + 1.2, deep - 0.5, deep - 0.2) };
}

/** How many ribs cross a gate, how thick it is and how far its ribs stand out of it, m. */
const GATE = { ribs: 4, thick_m: 0.06, rib_m: 0.03 } as const;
/** A garage's gate as the general door (doors.ts): one leaf that swings up over the way in, and the room behind it, in the
 * build's directions from the room's foot. Null for a room with none. */
export function gateDoor(placed: RoomAt): { leaf: Leaf; room: DoorRoom } | null {
  if (!isRoom(placed.shape) || !garageOpens(placed)) return null;
  const at = { ...placed, x0: 0, y: 0, z: 0, turn_deg: 0 };
  // Laid out with its way out along -z, and turned as the room is (as `roomOutline` turns it).
  const q = ((Math.round(placed.turn_deg / 90) % 4) + 4) % 4;
  const turned = ([y, z]: Readonly<P2>): P2 => (q === 0 ? [y, z] : q === 1 ? [z, -y] : q === 2 ? [-y, -z] : [-z, y]);
  const me = laidOf(at).o;
  const g = gateOf(at, at.style?.corner ? cutCorners(me, at.style.corner, () => false).o : me);
  if (!g) return null;
  // Its wall is the one its span starts from, so the way out is -z.
  const face = (at.shape.span_m ?? 2 * at.shape.radius_m) / 2;
  const plate = (from: number, to: number, half: number, out0: number, out1: number): Leaf["bits"][number] => ({ from, to, corners: [[-half, -face - out1], [half, -face - out1], [half, -face - out0], [-half, -face - out0]].map((c) => turned(c as P2)) });
  const [foot, top, half] = [0.03, g.head - 0.01, g.half - 0.01];
  const ribs = Array.from({ length: GATE.ribs }, (_, i) => {
    const x = foot + ((i + 0.5) * (top - foot)) / GATE.ribs;
    return { ...plate(x - 0.05, x + 0.05, half - 0.1, GATE.thick_m / 2, GATE.thick_m / 2 + GATE.rib_m), tone: "trim" as const };
  });
  const out = GATE.thick_m / 2 + GATE.rib_m;
  const t = turned([0, -1]);
  return {
    leaf: { bits: [plate(foot, top, half, -GATE.thick_m / 2, GATE.thick_m / 2), ...ribs], hinge: { axis: [0, -t[1], t[0]], at: [top, ...turned([0, -face - out])], deg: -90 }, down: t },
    room: {
      door: { side: "underside", long_m: g.head, across_m: 2 * g.half, opens: "up", floor: "stern" },
      hall: [[-g.half, -face], [g.half, -face], [g.half, g.deep - face], [-g.half, g.deep - face]].map((c) => turned(c as P2)),
      from_m: 0,
      to_m: g.head,
      o: [0, ...t],
      u: [0, ...turned([1, 0])],
      v: [1, 0, 0],
      face_m: face,
      open: { u: [-g.half, g.half], v: [0, g.head] },
      floor_m: 0,
    },
  };
}

/** What a room may carry on its roof (a part's `shape.roof`): the thing that says what it is for, from far off. */
export const ROOFS = ["cupola", "vents", "stacks", "tanks", "fins", "skylights", "mast", "cross", "crane", "glass", "torus", "vats", "tank", "hulk", "scrap", ...WORKS] as const;

function roofKit(at: RoomAt, x: number, own: Pick<Piece, "system" | "label" | "part" | "member">, toned: (t?: RoomTone) => object, inset = 0): Piece[] {
  const { shape: s } = at;
  const out: Piece[] = [];
  const [w, h] = [s.radius_m, (s.span_m ?? 2 * s.radius_m) / 2];
  // The room's own across and along, turned as the room is (as `roomOutline` turns them).
  const q = ((Math.round(at.turn_deg / 90) % 4) + 4) % 4;
  const put = (y: number, z: number): P2 => (q === 0 ? [y, z] : q === 1 ? [z, -y] : q === 2 ? [-y, -z] : [-z, y]);
  const can = (y: number, z: number, x0: number, x1: number, r0: number, r1 = r0, tone?: RoomTone, sides = 12) => {
    const [dy, dz] = put(y, z);
    out.push({ ...own, shape: "body", x0: x + x0, x1: x + x1, r0, r1, y: at.y + dy, z: at.z + dz, sides, ...toned(tone) });
  };
  const box = (y: number, z: number, hy: number, hz: number, x0: number, x1: number, tone?: RoomTone, lean = 0) => {
    const quad = (k: number): P2[] => {
      const o = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([a, b]) => put(y + a * (hy - k), z + b * (hz - k)));
      return areaOf(o) > 0 ? o : o.reverse();
    };
    out.push({ ...own, shape: "body", x0: x + x0, x1: x + x1, r0: hy, r1: hy, y: at.y, z: at.z, sides: 4, prism: { foot: quad(0), head: quad(lean) }, ...toned(tone) });
  };
  const x0At = (share: number) => x + share * TANK_FITTINGS.rail_m;
  const r = Math.min(w, h);
  if (s.roof === "cupola") {
    const c = 0.42 * r;
    can(0, 0, -0.3, 0.55, c * 1.12, c, undefined, 8);
    can(0, 0, 0.55, 1.35, c * 0.96, c * 1.04, "dark", 8);
    can(0, 0, 1.35, 1.6, c * 1.16, c * 0.8, undefined, 8);
    can(0.3 * c, 0, 1.6, 4.4, 0.06, 0.03, "trim", 6);
    can(-0.4 * c, 0.2 * c, 1.6, 2.2, 0.25, 0.25, "trim", 8);
  } else if (s.roof === "vents") {
    for (const [y, z] of [[-0.45, -0.4], [0.45, -0.4], [-0.45, 0.4]] as const) (can(y * w, z * h, -0.3, 0.5, 0.42), can(y * w, z * h, 0.5, 0.75, 0.62, 0.5, "trim"));
    box(0.4 * w, 0.4 * h, 0.9, 0.7, -0.3, 0.8, "trim");
  } else if (s.roof === "stacks") {
    for (const y of [-0.4, 0.4]) (can(y * w, 0.35 * h, -0.4, 3.2, 0.48, 0.36), can(y * w, 0.35 * h, 3.2, 3.5, 0.46, 0.46, "dark"));
    box(0, -0.35 * h, 0.55 * w, 0.8, -0.3, 0.9, "trim");
  } else if (s.roof === "tanks") {
    for (const y of [-0.42, 0.42]) {
      can(y * w, 0, -0.4, 1.7, 1.15);
      can(y * w, 0, 1.7, 2.1, 1.15, 0.5);
      can(y * w, 0, 0.6, 0.75, 1.2, 1.2, "trim");
    }
    box(0, 0, 0.42 * w, 0.12, 0.3, 0.5, "trim");
  } else if (s.roof === "fins") {
    for (let i = -2; i <= 2; i++) box((i * w) / 3.4, 0, 0.07, 0.62 * h, -0.3, 1.7, "light");
    box(0, 0, 0.7 * w, 0.3, -0.3, 0.35, "trim");
  } else if (s.roof === "skylights") {
    for (const y of [-0.42, 0.42]) for (const z of [-0.42, 0, 0.42]) (box(y * w, z * h, 0.85, 0.75, -0.2, 0.28, "trim"), box(y * w, z * h, 0.7, 0.6, 0.28, 0.36, "dark"));
  } else if (s.roof === "mast") {
    can(0, 0, -0.4, 0.6, 0.7, 0.5, "trim", 6);
    can(0, 0, 0.6, 8.5, 0.16, 0.07, "trim", 6);
    for (const [k, d] of [[4.6, 0.5], [6.4, 0.35]] as const) can(0, 0.2, k, k + 0.12, d, d, "light", 10);
    // A bowl that looks up.
    can(-0.5 * w, 0.3 * h, -0.3, 0.7, 0.14, 0.14, "trim", 6);
    can(-0.5 * w, 0.3 * h, 0.7, 1.25, 0.2, 1.1, "light");
  } else if (s.roof === "cross") {
    box(0, 0, 0.34 * r, 0.1 * r, -0.2, 0.14, "light");
    box(0, 0, 0.1 * r, 0.34 * r, -0.2, 0.15, "light");
    can(0.55 * w, 0.5 * h, -0.3, 0.5, 0.35, 0.3, "trim");
  } else if (s.roof === "glass") {
    // Glazing bars over the flat of the roof.
    const [y1, z1] = [Math.max(0.1, w - inset), Math.max(0.1, h - inset)];
    const bars = Math.max(2, Math.round((2 * z1) / 1.8));
    for (let i = 0; i <= bars; i++) box(0, -z1 + (2 * z1 * i) / bars, y1, 0.06, -0.05, 0.08, "trim");
    for (const y of [-y1, 0, y1]) box(y, 0, 0.06, z1, -0.05, 0.1, "trim");
  } else if (s.roof === "torus") {
    // The ring the plasma runs in, banded by its magnets, round the column that drives it.
    const n = 16;
    for (let i = 0; i < n; i++) {
      const a = (2 * Math.PI * i) / n;
      can(0.6 * r * Math.sin(a), 0.6 * r * Math.cos(a), -0.3, i % 2 ? 1.7 : 2.0, 0.2 * r, 0.17 * r, i % 2 ? undefined : "trim", 8);
    }
    can(0, 0, -0.3, 2.7, 0.2 * r, 0.16 * r, "trim");
    can(0, 0, 2.7, 3.1, 0.13 * r, 0.05 * r, "light");
  } else if (s.roof === "vats") {
    // Three round digesters, a gas dome on the widest, and the pipe that joins them.
    for (const [z, r1, up] of [[-0.55, 0.62 * w, 1.5], [0.12, 0.5 * w, 1.1], [0.66, 0.4 * w, 1.9]] as const) {
      can(0, z * h, -0.4, up, r1);
      can(0, z * h, up - 0.35, up - 0.2, r1 + 0.05, r1 + 0.05, "trim");
      can(0, z * h, up, up + 0.45 * r1, r1, 0.55 * r1, z < -0.5 ? "glass" : undefined);
      can(0, z * h, up + 0.45 * r1, up + 0.6 * r1, 0.55 * r1, 0.1, z < -0.5 ? "glass" : undefined);
    }
    box(0.72 * w, 0, 0.12, 0.85 * h, 0.3, 0.55, "trim");
  } else if (s.roof === "tank") {
    // A domed head, a rail round it and the valves on top.
    const c = Math.max(0.2, w - inset);
    for (const [a, b, p, k] of [[0, 0.16, 1, 0.86], [0.16, 0.28, 0.86, 0.58], [0.28, 0.33, 0.58, 0.2]] as const) can(0, 0, a * c, b * c, p * c, k * c, undefined, 2 * TANK_ARC);
    const posts = Math.max(8, Math.min(48, Math.round((2 * Math.PI * c) / TANK_FITTINGS.post_m)));
    for (let i = 0; i < posts; i++) {
      const [a, b] = [(2 * Math.PI * i) / posts, (2 * Math.PI * (i + 1)) / posts];
      const R = 0.97 * c;
      can(R * Math.cos(a), R * Math.sin(a), 0, TANK_FITTINGS.rail_m, 0.03, 0.03, "trim", 4);
      // Its two rails, a length from post to post.
      for (const x of [0.5, 1]) {
        const quad = [[R - 0.03, a], [R + 0.03, a], [R + 0.03, b], [R - 0.03, b]].map(([r, t]) => put(r! * Math.cos(t!), r! * Math.sin(t!)));
        out.push({ ...own, shape: "body", x0: x0At(x) - 0.05, x1: x0At(x), r0: R, r1: R, y: at.y, z: at.z, sides: 4, prism: { foot: areaOf(quad) > 0 ? quad : quad.reverse(), head: quad }, ...toned("trim") });
      }
    }
    can(0, 0, 0.3 * c, 0.33 * c + 0.7, 0.28, 0.22, "trim", 8);
    can(0.3 * c, 0, 0.2 * c, 0.3 * c + 0.4, 0.14, 0.14, "trim", 6);
  } else if (s.roof === "crane") {
    // A gantry over the workshop's roof hatch.
    for (const y of [-0.55, 0.55]) for (const z of [-0.5, 0.5]) box(y * w, z * h, 0.1, 0.1, -0.3, 2.2, "trim");
    for (const z of [-0.5, 0.5]) box(0, z * h, 0.55 * w + 0.1, 0.1, 2.2, 2.45, "trim");
    box(0.15 * w, 0, 0.14, 0.5 * h, 2.45, 2.75);
    box(0, 0, 0.35 * w, 0.3 * h, -0.2, 0.12, "dark");
  }
  return out;
}

/** The ground a room with no legs covers, in the build's (y, z): what its foot is carried down round on a slope. */
export function roomSkirt(at: RoomAt, all: readonly RoomAt[]): { o: P2[]; soil: boolean; legs?: boolean; hollow?: boolean } | null {
  if (at.upper) return null;
  if (isWorks(at.shape.roof)) return { o: laidOf(at).o, soil: false, ...(at.shape.roof === "dome" ? { hollow: true } : {}) };
  const covered = (at.cover_m ?? 0) > 0;
  // One on legs has a platform only where the legs would be long ones.
  if (!covered && at.shape.roof !== "tank" && at.shape.opening !== "gate" && (at.style?.legs ?? true)) return { o: insetBy(laidOf(at).o, laidOf(at).o.map(() => -0.5)), soil: false, legs: true };
  const foot = roomPieces({ ...at, filled: true, shape: { ...at.shape, roof: undefined } } as RoomAt, all, "crew", "").filter((p) => p.prism && Math.abs(p.x0 - at.x0) < 1e-6)[0];
  return foot ? { o: foot.prism!.foot.map(([y, z]) => [y + at.y, z + at.z]), soil: covered } : null;
}

/** Where a room's door or gate stands, in the build's (y, z), a little outside it; null when it has none. */
export function doorOf(at: RoomAt): P2 | null {
  if (at.shape.opening !== "door" && at.shape.opening !== "gate") return null;
  const o = laidOf(at).o;
  const [a, b] = [o[0]!, o[1]!];
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(a[0] + b[0]) / 2 + (2 * (b[1] - a[1])) / l, (a[1] + b[1]) / 2 - (2 * (b[0] - a[0])) / l];
}

/** Whether a part is a prefabricated room. */
export const isRoom = (s: Part["shape"]): boolean => s.look === "room";
