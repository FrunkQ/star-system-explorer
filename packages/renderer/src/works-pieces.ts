// Industry beside a base (BM2; Alex 26 Dec 2026: "gas lots of high pressure tanks, liquid - lots of tall tanks. solid -
// stirage and holes", "a load of processing facilities - related to those big tanks"). Each is a part the renderer
// draws by the name on its shape's roof, standing on the ground on its own feet: pressure spheres, silos, distillation
// columns, compressors, a vent stack, pipe racks, a well head, a crusher with its belt, and a furnace hall; and a space
// centre's assembly hall, hangar and control centre (LS1). Sizes are for the picture (fudge register, BM2-works); what a store holds is the kernel's figure. Pure numbers.
import type { RoomTone } from "../../ui-contract/src/index.ts";
import { isLaunch, LAUNCH, launchPieces, type Oblong } from "./launch-pieces.ts";
import { plainRock } from "./mined-rock.ts";
import { sharesOf, type MassRoom } from "./room-masses.ts";
import type { Piece } from "./ship-design.ts";

type P2 = [number, number];
type V3 = [number, number, number];

/** The parts this file draws, by their shape's `roof`. */
export const WORKS = ["ball", "silo", "columns", "compressors", "flare", "rack", "wellhead", "crusher", "furnace", "tower", "terrace", "dome", "rock", "hoop", "lift", "aerial-dish", "aerial-mast", "aerial-panels", "aerial-radome", "assembly", "hangar", "hall", "control", ...LAUNCH] as const;
export const isWorks = (roof: string | undefined): boolean => (WORKS as readonly string[]).includes(roof ?? "");

/** Metres from one floor of a tower to the next, at the least, and the most bands of windows drawn up one. */
const FLOOR_M = 4;
const BANDS = 26;
/** A dome's ribs: how many round it (as many as its foot has corners) and how many rings up it. */
const RIBS = { round: 20, up: 6 } as const;

/** A sphere's profile: [height, radius] shares of its radius from the bottom up. */
const BALL: P2[] = Array.from({ length: 13 }, (_, i) => {
  const a = -Math.PI / 2 + (Math.PI * i) / 12;
  return [Math.sin(a), Math.cos(a)];
});

/** How steeply a ball's wall leans in at one of its rings, so that light runs over the joins. */
const ballSlope = (i: number) => Math.max(-50, Math.min(50, Math.tan(-Math.PI / 2 + (Math.PI * i) / 12)));

/** Where a clear dome's ribs meet, from its foot up: node `i` round it on ring `k`, about its middle and above its foot. */
export function domeNode(s: { radius_m: number; length_m: number }, i: number, k: number): [number, number, number] {
  const [w, T] = [s.radius_m, s.length_m];
  // Part of a ball, so that the air under it pulls every rib alike.
  const R = (w * w + T * T) / (2 * T);
  const up = Math.asin(w / R) * (T > w ? -1 : 1) + (T > w ? Math.PI : 0);
  const a = up * (1 - k / RIBS.up);
  const round = (2 * Math.PI * (i + (k % 2) / 2)) / RIBS.round;
  return [T - R + R * Math.cos(a), R * Math.sin(a) * Math.cos(round), R * Math.sin(a) * Math.sin(round)];
}
/** Its panes, each the three nodes at its corners. */
export function domePanes(s: { radius_m: number; length_m: number }): [number, number, number][][] {
  const out: [number, number, number][][] = [];
  for (let k = 0; k < RIBS.up; k++)
    for (let i = 0; i < RIBS.round; i++) {
      out.push([domeNode(s, i, k), domeNode(s, i + 1, k), domeNode(s, k % 2 ? i + 1 : i, k + 1)]);
      if (k + 1 < RIBS.up) out.push([domeNode(s, i, k + 1), domeNode(s, k % 2 ? i : i + 1, k), domeNode(s, i + 1, k + 1)]);
    }
  return out;
}

/** A hoop's sections and legs. */
const HOOP = { round: 36, legs: 9 } as const;
/** How many lifts stand in a pit, and how far up each its cage is. */
const LIFT = { towers: 3, cages: [0.12, 0.62, 0.34] } as const;

/** A steerable dish, as shares of its radius: how far under its top its middle rides, how deep its bowl is and how many ribs hold it;
 * how far up it looks; and the least radius, m, that has a hut of its own (fudge register, BM7-aerials). */
const AERIAL = { over: 1, deep: 0.34, up_deg: 52, ribs: 12, hut_m: 2.5 } as const;

export function worksPieces(r: MassRoom): Piece[] {
  const s = r.shape;
  const [w, h] = [s.radius_m, (s.span_m ?? 2 * s.radius_m) / 2];
  const T = s.length_m;
  const out: Piece[] = [];
  const q = ((Math.round(r.turn_deg / 90) % 4) + 4) % 4;
  // Everything stands square to its neighbours but a catching arm, which swings: it has no round thing on its side to turn.
  const at = s.roof === "launch-catcher" ? (r.turn_deg * Math.PI) / 180 : null;
  const put = (y: number, z: number): P2 => (at !== null ? [y * Math.cos(at) + z * Math.sin(at), z * Math.cos(at) - y * Math.sin(at)] : q === 0 ? [y, z] : q === 1 ? [z, -y] : q === 2 ? [-y, -z] : [-z, y]);
  const lying = q % 2 === 0;
  /** An upright round thing, heights above the ground. */
  const can = (y: number, z: number, x0: number, x1: number, r0: number, r1 = r0, tone?: RoomTone, sides = 16, slopes?: P2) => {
    const [dy, dz] = put(y, z);
    // Ten sides or more stand for a round wall: lit as one curve, not as flats.
    const slope = (r0 - r1) / Math.max(x1 - x0, 1e-6);
    const faces = sides < 10 ? { sides } : { band: { slope0: slopes?.[0] ?? slope, slope1: slopes?.[1] ?? slope, lid0: true, lid1: true, round: 40 } };
    out.push({ ...r.own, shape: "body", x0: r.foot + x0, x1: r.foot + x1, r0, r1, y: r.y + dy, z: r.z + dz, ...faces, ...r.toned(tone) });
  };
  /** A box, its top moved by `slope`: a belt that climbs, or a leg that leans. */
  const box = (y0: number, y1: number, z0: number, z1: number, x0: number, x1: number, tone?: RoomTone, slope: P2 = [0, 0]) => {
    const quad = (d: P2): P2[] => {
      const o = ([[y0, z0], [y1, z0], [y1, z1], [y0, z1]] as const).map(([y, z]) => put(y + d[0], z + d[1]));
      const area = o.reduce((t, p, i) => t + p[0] * o[(i + 1) % 4]![1] - p[1] * o[(i + 1) % 4]![0], 0);
      return area > 0 ? o : o.reverse();
    };
    const half = Math.max(Math.abs(y1 - y0), Math.abs(z1 - z0)) / 2;
    out.push({ ...r.own, shape: "body", x0: r.foot + x0, x1: r.foot + x1, r0: half, r1: half, y: r.y, z: r.z, sides: 4, prism: { foot: quad([0, 0]), head: quad(slope) }, ...r.toned(tone) });
  };
  /** A block whose top is another oblong than its foot, each [y0, y1, z0, z1]. */
  const taper = (foot: Oblong, head: Oblong, x0: number, x1: number, tone?: RoomTone) => {
    box(foot[0], foot[1], foot[2], foot[3], x0, x1, tone);
    const last = out.at(-1)!;
    box(head[0], head[1], head[2], head[3], x0, x1, tone);
    last.prism!.head = out.pop()!.prism!.foot;
  };
  /** A round thing on its side: along the span (`"z"`) or across it (`"y"`), from `a` to `b`, its middle at (`off`, `up`). */
  const pipe = (along: "y" | "z", a: number, b: number, off: number, up: number, ra: number, tone?: RoomTone, rb = ra) => {
    const [p, t] = along === "z" ? [put(off, a), put(off, b)] : [put(a, off), put(b, off)];
    const axis: "y" | "z" = (along === "z") === lying ? "z" : "y";
    const k = axis === "y" ? 0 : 1;
    const [from, to, r0, r1] = p[k] <= t[k] ? [p[k], t[k], ra, rb] : [t[k], p[k], rb, ra];
    const big = Math.max(ra, rb);
    out.push({ ...r.own, shape: "body", x0: r.foot + up - big, x1: r.foot + up + big, r0, r1, axis, a0: from + (axis === "y" ? r.y : r.z), a1: to + (axis === "y" ? r.y : r.z), y: r.y + p[0], z: r.z + p[1], ...r.toned(tone) });
  };
  /** A pressure vessel lying on two saddles. */
  const vessel = (off: number, a: number, b: number, up: number, ra: number, tone?: RoomTone) => {
    pipe("z", a + 0.6 * ra, b - 0.6 * ra, off, up, ra, tone);
    pipe("z", a, a + 0.6 * ra, off, up, 0.35 * ra, tone, ra);
    pipe("z", b - 0.6 * ra, b, off, up, ra, tone, 0.35 * ra);
    for (const t of [0.25, 0.75]) box(off - 0.7 * ra, off + 0.7 * ra, a + t * (b - a) - 0.2, a + t * (b - a) + 0.2, 0, up, "trim");
  };
  /** A frame: posts at the corners and a beam at each floor. */
  const frame = (y0: number, y1: number, z0: number, z1: number, floors: readonly number[], thick = 0.14) => {
    const top = floors.at(-1)!;
    for (const y of [y0, y1]) for (const z of [z0, z1]) box(y - thick, y + thick, z - thick, z + thick, 0, top, "trim");
    for (const x of floors) box(y0 - thick, y1 + thick, z0 - thick, z1 + thick, x - 0.12, x, "trim");
  };

  /** A round thing about any line: from `a` to `b`, each [height, across, along], turned as finely as the part is. */
  const [ct, st] = [Math.cos((r.turn_deg * Math.PI) / 180), Math.sin((r.turn_deg * Math.PI) / 180)];
  const swing = ([x, y, z]: V3): V3 => [x, y * ct + z * st, -y * st + z * ct];
  const rod = (from: V3, to: V3, r0: number, r1 = r0, tone?: RoomTone, bowl = false) => {
    const [a, b] = [swing(from), swing(to)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1;
    const dir = [0, 1, 2].map((i) => (b[i]! - a[i]!) / l) as V3;
    const mid = [0, 1, 2].map((i) => (a[i]! + b[i]!) / 2) as V3;
    const big = Math.max(r0, r1);
    const up = (Math.abs(dir[0]) * l) / 2 + big * Math.sqrt(Math.max(0, 1 - dir[0] ** 2));
    const side = (Math.hypot(dir[1], dir[2]) * l) / 2 + big;
    out.push({ ...r.own, shape: "body", x0: r.foot + mid[0] - up, x1: r.foot + mid[0] + up, r0: side, r1: side, y: r.y + mid[1], z: r.z + mid[2], aimed: { dir, from: -l / 2, to: l / 2, r0, r1, ...(bowl ? { bowl } : {}) }, ...r.toned(tone) });
  };

  if (s.roof === "aerial-dish") {
    // A dish that turns to follow what it talks to: a pedestal, a head that turns on it, arms either side of the bowl's
    // back with a counterweight behind, and the small horn it looks at held out on legs. A real antenna's proportions.
    const [hub, lean] = [T - AERIAL.over * w, (AERIAL.up_deg * Math.PI) / 180];
    const face: V3 = [Math.sin(lean), 0, Math.cos(lean)];
    const over: V3 = [Math.cos(lean), 0, -Math.sin(lean)];
    /** So far out along where it looks, so far up its face, so far to the side. */
    const at = (a: number, u: number, side: number): V3 => [hub + a * face[0] + u * over[0], side, a * face[2] + u * over[2]];
    const post = Math.max(0.12, 0.2 * w);
    can(0, 0, 0, 0.12 * w, 0.42 * w, 0.42 * w, "trim", 8);
    can(0, 0, 0.12 * w, hub - 0.34 * w, 1.15 * post, 0.85 * post);
    can(0, 0, hub - 0.36 * w, hub - 0.26 * w, 1.25 * post, 1.25 * post, "trim");
    for (const y of [-1, 1]) {
      rod([hub - 0.3 * w, y * 0.16 * w, 0], [hub + 0.06 * w, y * 0.16 * w, 0], 0.05 * w, 0.05 * w, "trim");
      rod(at(0, 0, y * 0.16 * w), at(-0.42 * w, 0, y * 0.12 * w), 0.045 * w, 0.045 * w, "trim");
    }
    rod(at(-0.5 * w, 0, 0), at(-0.32 * w, 0, 0), 0.15 * w, 0.15 * w, "trim");
    rod(at(0, 0, -0.2 * w), at(0, 0, 0.2 * w), 0.05 * w, 0.05 * w, "trim");
    // The bowl, on a frame of ribs out from its hub.
    const [back, deep] = [0.16 * w, AERIAL.deep * w];
    rod(at(-0.06 * w, 0, 0), at(back, 0, 0), 0.24 * w, 0.2 * w, "trim");
    for (let i = 0; i < AERIAL.ribs; i++) {
      const a = (2 * Math.PI * i) / AERIAL.ribs;
      rod(at(0.02 * w, 0.2 * w * Math.cos(a), 0.2 * w * Math.sin(a)), at(back + 0.5 * deep, 0.8 * w * Math.cos(a), 0.8 * w * Math.sin(a)), 0.014 * w, 0.014 * w, "trim");
    }
    rod(at(back, 0, 0), at(back + deep, 0, 0), 0, w, "light", true);
    // Where the bowl brings it all together.
    const focus = back + w ** 2 / (4 * deep);
    for (let i = 0; i < 4; i++) {
      const a = (Math.PI * (i + 0.5)) / 2;
      const k = 0.62;
      rod(at(back + deep * k * k, k * w * Math.cos(a), k * w * Math.sin(a)), at(focus - 0.02 * w, 0.05 * w * Math.cos(a), 0.05 * w * Math.sin(a)), 0.012 * w, 0.012 * w, "trim");
    }
    rod(at(focus - 0.08 * w, 0, 0), at(focus + 0.08 * w, 0, 0), 0.05 * w, 0.085 * w, "trim");
    rod(at(back, 0, 0), at(back + 0.2 * w, 0, 0), 0.07 * w, 0.03 * w);
    // The hut its receiver is in, and a door to it; a small one's is in the building it is wired to.
    if (w < AERIAL.hut_m) return out;
    box(0.5 * w, 0.5 * w + 2.4, -1.6, 1.6, 0, 2.5);
    box(0.5 * w + 2.4, 0.5 * w + 2.46, -0.5, 0.5, 0, 2.05, "dark");
    box(0.5 * w - 0.1, 0.5 * w + 2.5, -1.7, 1.7, 2.5, 2.65, "trim");
    return out;
  }
  if (s.roof === "aerial-mast") {
    // A lattice mast: whips on its head, drums that talk to the next hill, and flat panels that talk to anyone about.
    const legs = [0, 1, 2].map((i) => [Math.cos((2 * Math.PI * i) / 3), Math.sin((2 * Math.PI * i) / 3)] as P2);
    const top = 0.8 * T;
    const wide = (x: number) => 0.62 * w * (1 - 0.72 * (x / top));
    const leg = (i: number, x: number): V3 => [x, wide(x) * legs[i % 3]![0], wide(x) * legs[i % 3]![1]];
    for (const [y, z] of legs) can(0.62 * w * y, 0.62 * w * z, 0, 0.3, 0.32, 0.32, "trim", 8);
    const bays = Math.max(4, Math.round(top / 2.4));
    for (let i = 0; i < 3; i++) {
      rod(leg(i, 0), leg(i, top), 0.07, 0.05, "trim");
      for (let k = 0; k < bays; k++) {
        const [lo, hi] = [(k * top) / bays, ((k + 1) * top) / bays];
        rod(k % 2 ? leg(i + 1, lo) : leg(i, lo), k % 2 ? leg(i, hi) : leg(i + 1, hi), 0.028, 0.028, "trim");
        rod(leg(i, hi), leg(i + 1, hi), 0.028, 0.028, "trim");
      }
    }
    can(0, 0, top - 0.1, top + 0.05, 0.75, 0.75, "trim", 12);
    for (const [y, z, tall] of [[0, 0, 1], [0.55, 0.1, 0.62], [-0.35, 0.45, 0.74], [-0.2, -0.55, 0.5]] as const) can(y, z, top, top + tall * (T - top), 0.045, 0.018, "light", 6);
    // Drums and panels, each looking its own way.
    for (const [share, turn, big] of [[0.86, 40, 0.75], [0.74, 200, 0.95], [0.6, 310, 0.6], [0.66, 110, 0.5]] as const) {
      const a = (turn * Math.PI) / 180;
      const [c, n, off] = [Math.cos(a), Math.sin(a), wide(share * top) * 0.7];
      rod([share * top, off * c, off * n], [share * top, (off + 0.35) * c, (off + 0.35) * n], 0.06, 0.06, "trim");
      rod([share * top, (off + 0.35) * c, (off + 0.35) * n], [share * top, (off + 0.35 + 0.8 * big) * c, (off + 0.35 + 0.8 * big) * n], big, big, "light");
    }
    for (let i = 0; i < 3; i++) {
      const a = (2 * Math.PI * (i + 0.5)) / 3;
      const off = wide(0.95 * top) + 0.45;
      for (const side of [-0.32, 0.32]) rod([0.88 * top, off * Math.cos(a) - side * Math.sin(a), off * Math.sin(a) + side * Math.cos(a)], [0.88 * top + 2.1, off * Math.cos(a) - side * Math.sin(a), off * Math.sin(a) + side * Math.cos(a)], 0.14, 0.14, "light");
    }
    box(0.75 * w, 0.75 * w + 1.1, -0.8, 0.8, 0, 1.7);
    box(0.75 * w - 0.05, 0.75 * w + 1.15, -0.85, 0.85, 1.7, 1.8, "trim");
    return out;
  }
  if (s.roof === "aerial-panels") {
    // A phased array: a flat face of many small aerials that looks about without turning, leant back on its frame.
    const back = 0.42 * T;
    const [y0, y1, foot] = [-0.6 * w, -0.6 * w + 0.5, 0.9];
    for (const z of [-0.8, -0.27, 0.27, 0.8]) {
      box(y1 - 0.1, y1 + 0.1, z * h - 0.1, z * h + 0.1, 0, foot + 0.4, "trim");
      box(0.8 * w - 0.1, 0.8 * w + 0.1, z * h - 0.1, z * h + 0.1, 0, 0.78 * T, "trim", [y1 + 0.74 * back - 0.8 * w, 0]);
      box(y1, 0.8 * w, z * h - 0.08, z * h + 0.08, 0, 0.16, "trim");
    }
    box(y0, y1, -h, h, foot, T, "trim", [back, 0]);
    const [cols, rows] = [6, 4];
    const [dz, dx] = [(2 * h) / cols, (T - foot) / rows];
    for (let i = 0; i < rows; i++) {
      const [lo, hi] = [foot + i * dx + 0.09, foot + (i + 1) * dx - 0.09];
      const lean = (x: number) => (back * (x - foot)) / (T - foot);
      for (let k = 0; k < cols; k++) box(y0 - 0.12 + lean(lo), y0 + 0.02 + lean(lo), -h + k * dz + 0.09, -h + (k + 1) * dz - 0.09, lo, hi, "light", [lean(hi) - lean(lo), 0]);
    }
    return out;
  }
  if (s.roof === "aerial-radome") {
    // A ball that keeps the weather, and prying eyes, off the dish inside: which way it looks is nobody's business.
    const base = Math.max(1.2, 0.35 * w);
    const [R, sit] = [w, 0.72];
    const mid = base + sit * R;
    can(0, 0, 0, base, 0.78 * R, 0.76 * R);
    can(0, 0, base - 0.25, base + 0.05, 0.84 * R, 0.84 * R, "trim");
    box(0.7 * R, 0.8 * R + 0.1, -0.55, 0.55, 0, Math.min(2.1, base - 0.3), "dark");
    const rings = 12;
    const from = Math.asin(-sit);
    const lat = (i: number) => from + ((Math.PI / 2 - from) * i) / rings;
    for (let i = 0; i < rings; i++) {
      const [a, b] = [lat(i), lat(i + 1)];
      const slope = (x: number) => Math.max(-50, Math.min(50, Math.tan(x)));
      can(0, 0, mid + R * Math.sin(a), mid + R * Math.sin(b), Math.max(0.02, R * Math.cos(a)), Math.max(0.02, R * Math.cos(b)), "light", 24, [slope(a), slope(b)]);
    }
    // The seams between its panels: triangles all the way up.
    const node = (i: number, k: number): V3 => {
      const [a, t] = [from + ((Math.PI / 2 - from) * k) / 5, (2 * Math.PI * (i + (k % 2) / 2)) / 10];
      return [mid + 1.004 * R * Math.sin(a), 1.004 * R * Math.cos(a) * Math.cos(t), 1.004 * R * Math.cos(a) * Math.sin(t)];
    };
    const seam = Math.max(0.025, 0.007 * R);
    for (let k = 0; k < 5; k++)
      for (let i = 0; i < 10; i++) {
        arc(node(i, k), node(k % 2 ? i + 1 : i, k + 1));
        if (k < 4) (arc(node(i, k), node(k % 2 ? i : i - 1, k + 1)), arc(node(i, k + 1), node(i + 1, k + 1)));
      }
    function arc(p: V3, q: V3): void {
      // Two lengths to a seam, bent at the middle to keep to the ball.
      const m = p.map((x, i) => (x + q[i]!) / 2 - (i ? 0 : mid)) as V3;
      const l = Math.hypot(...m) || 1;
      const bent: V3 = [mid + (1.004 * R * m[0]) / l, (1.004 * R * m[1]) / l, (1.004 * R * m[2]) / l];
      (rod(p, bent, seam, seam, "trim"), rod(bent, q, seam, seam, "trim"));
    }
    return out;
  }
  if (isLaunch(s.roof)) return launchPieces(s.roof!, w, h, T, { can, box, pipe, taper }), out;
  if (s.roof === "ball") {
    // High pressure asks for a ball: the same wall holds most, evenly. On legs, with a stair and its valves on top.
    const mid = T - w;
    for (let i = 0; i + 1 < BALL.length; i++) can(0, 0, mid + BALL[i]![0] * w, mid + BALL[i + 1]![0] * w, Math.max(0.02, BALL[i]![1] * w), Math.max(0.02, BALL[i + 1]![1] * w), undefined, 24, [ballSlope(i), ballSlope(i + 1)]);
    can(0, 0, mid - 0.05 * w, mid + 0.05 * w, 1.012 * w, 1.012 * w, "trim", 24);
    const legs = Math.max(6, Math.round(w * 1.3));
    for (let i = 0; i < legs; i++) {
      const a = (2 * Math.PI * (i + 0.5)) / legs;
      can(0.97 * w * Math.cos(a), 0.97 * w * Math.sin(a), 0, mid, 0.05 * w, 0.05 * w, "trim", 6);
    }
    can(0, 0, 0, 0.35, 0.3 * w, 0.3 * w, "trim", 8);
    can(0, 0, 0, mid - 0.95 * w, 0.06 * w, 0.06 * w, "trim", 6);
    can(0, 0, T - 0.02 * w, T + 0.9, 0.12 * w, 0.12 * w, "trim", 8);
    can(0.12 * w, 0, T - 0.02 * w, T + 1.8, 0.07, 0.07, "trim", 6);
    return out;
  }
  if (s.roof === "silo") {
    // Loose rock runs out of the bottom: a cone on legs under a drum, and a cap to fill it through.
    const hop = Math.min(0.3 * T, 1.2 * w);
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI * (i + 0.5)) / 3;
      can(0.93 * w * Math.cos(a), 0.93 * w * Math.sin(a), 0, hop + 0.4, 0.07 * w, 0.07 * w, "trim", 6);
    }
    can(0, 0, 0.25 * hop, hop, 0.18 * w, w, undefined, 20);
    can(0, 0, hop, 0.88 * T, w, w, undefined, 20);
    for (let k = 1; k < 5; k++) can(0, 0, hop + (k / 5) * (0.88 * T - hop) - 0.08, hop + (k / 5) * (0.88 * T - hop) + 0.08, 1.015 * w, 1.015 * w, "trim", 20);
    can(0, 0, 0.88 * T, 0.97 * T, w, 0.25 * w, undefined, 20);
    can(0, 0, 0.97 * T, T, 0.28 * w, 0.28 * w, "trim", 8);
    return out;
  }
  if (s.roof === "columns") {
    // Splitting a liquid into what it is made of: tall columns by how light the part drawn off is, drums and coolers.
    for (const [y, z, r1, tall] of [[-0.45, -0.6, 1.5, 1], [0.3, -0.62, 1.05, 0.78], [-0.4, -0.12, 0.8, 0.62], [0.35, -0.2, 1.25, 0.5]] as const) {
      const top = tall * T;
      can(y * w, z * h, 0, 1.6, r1 * 1.15, r1, "trim");
      can(y * w, z * h, 1.6, top - 0.8, r1);
      can(y * w, z * h, top - 0.8, top, r1, 0.3 * r1);
      const n = Math.max(2, Math.round(top / 5));
      for (let k = 1; k <= n; k++) can(y * w, z * h, (k / n) * (top - 1.5), (k / n) * (top - 1.5) + 0.18, r1 + 0.75, r1 + 0.75, "trim", 12);
      can(y * w + r1 + 0.25, z * h, 0.4, top - 0.4, 0.16, 0.16, "trim", 6);
      can(y * w, z * h, top - 0.2, top + 0.9, 0.2, 0.2, "trim", 6);
      can(y * w, z * h, top + 0.9, top + 1.15, 0.16, 0.16, "light", 6);
    }
    vessel(-0.55 * w, 0.25 * h, 0.92 * h, 2.2, 1.2);
    vessel(0, 0.25 * h, 0.92 * h, 2.2, 0.9);
    frame(0.35 * w, 0.92 * w, 0.2 * h, 0.92 * h, [3.4, 6.6]);
    for (const z of [0.36, 0.56, 0.76]) (can(0.635 * w, z * h, 6.6, 7.5, 1.35, 1.35, "trim", 14), can(0.635 * w, z * h, 7.5, 7.55, 1.2, 1.2, "dark", 14));
    for (const y of [-0.15, 0.05, 0.2]) pipe("z", -0.75 * h, 0.9 * h, y * w, 4.6, 0.2, y ? "trim" : undefined);
    return out;
  }
  if (s.roof === "compressors") {
    // Squeezing a gas heats it: sheds with the machines in, a row of bottles, and fans to cool what comes out.
    box(-0.92 * w, -0.1 * w, -0.92 * h, 0.3 * h, 0, 5.2);
    box(-0.92 * w, -0.1 * w, -0.92 * h, 0.3 * h, 5.2, 7, undefined, [0, 0]);
    out.at(-1)!.prism!.head = out.at(-1)!.prism!.foot.map(([a, b]) => { const [cy, cz] = put(-0.51 * w, -0.31 * h); return lying ? [cy + 0.15 * (a - cy), b] : [a, cz + 0.15 * (b - cz)]; });
    for (const z of [-0.75, -0.45, -0.15, 0.15]) (box(-0.1 * w, -0.1 * w + 0.12, z * h - 1.1, z * h + 1.1, 0.2, 3.6, "dark"), can(-0.51 * w, z * h, 6.6, 8.2, 0.55, 0.55, "trim", 10));
    for (const [k, y] of [0.12, 0.42, 0.72].entries()) vessel(y * w, -0.9 * h, 0.05 * h, 1.7, 1.25, k === 1 ? "light" : undefined);
    frame(-0.9 * w, 0.9 * w, 0.42 * h, 0.92 * h, [3.8]);
    for (const y of [-0.66, -0.22, 0.22, 0.66]) (can(y * w, 0.67 * h, 3.8, 4.9, 1.45, 1.6, "trim", 14), can(y * w, 0.67 * h, 4.9, 4.94, 1.4, 1.4, "dark", 14));
    pipe("y", -0.9 * w, 0.9 * w, 0.36 * h, 3.2, 0.3);
    pipe("y", -0.9 * w, 0.9 * w, 0.28 * h, 3.2, 0.18, "trim");
    return out;
  }
  if (s.roof === "flare") {
    // What cannot be kept is let go of high up and far off.
    can(0, 0, 0, 0.8, 0.9 * w, 0.9 * w, "trim", 8);
    can(0, 0, 0.8, T - 2.2, 0.55, 0.4, undefined, 10);
    for (const k of [0.3, 0.6, 0.85]) can(0, 0, k * T, k * T + 0.2, 1, 1, "trim", 10);
    for (let i = 0; i < 3; i++) {
      const a = (2 * Math.PI * i) / 3;
      const [y, z] = [0.9 * w * Math.cos(a), 0.9 * w * Math.sin(a)];
      box(y - 0.1, y + 0.1, z - 0.1, z + 0.1, 0, 0.62 * T, "trim", [-0.94 * y, -0.94 * z]);
    }
    can(0, 0, T - 2.2, T - 0.4, 0.5, 0.75, "dark", 10);
    can(0, 0, T - 0.4, T, 0.5, 0.2, "light", 10);
    return out;
  }
  if (s.roof === "rack") {
    for (const z of [-0.8, 0, 0.8]) {
      for (const y of [-0.8, 0.8]) box(y * w - 0.12, y * w + 0.12, z * h - 0.12, z * h + 0.12, 0, T, "trim");
      for (const x of [0.6 * T, T - 0.2]) box(-0.8 * w, 0.8 * w, z * h - 0.1, z * h + 0.1, x, x + 0.2, "trim");
    }
    for (const [y, x, k, tone] of [[-0.55, 0.6, 0.2, undefined], [-0.1, 0.6, 0.28, "light"], [0.45, 0.6, 0.18, "trim"], [-0.4, 1, 0.16, "trim"], [0.2, 1, 0.24, undefined]] as const) pipe("z", -h, h, y * w, x * T + 0.2 + k, k, tone);
    return out;
  }
  if (s.roof === "wellhead") {
    // A beam that nods over a bore: what is drawn up when nothing pushes it.
    box(-0.45 * w, 0.45 * w, -0.9 * h, 0.9 * h, 0, 0.4, "trim");
    can(0, 0.72 * h, 0.4, 2.4, 0.35, 0.35, "trim", 8);
    pipe("y", -0.35 * w, 0.35 * w, 0.72 * h, 1.7, 0.2, "trim");
    const top = 0.82 * T;
    for (const y of [-0.3, 0.3]) for (const z of [-0.22, 0.32]) box(y * w - 0.12, y * w + 0.12, z * h - 0.12, z * h + 0.12, 0.4, top, "trim", [-0.75 * y * w, (0.05 - z) * h]);
    pipe("z", -0.7 * h, 0.72 * h, 0, top + 0.1, 0.28);
    box(-0.28, 0.28, 0.66 * h, 0.8 * h, top - 1.4, top + 0.5);
    can(0, 0.73 * h, 2.4, top - 1.2, 0.05, 0.05, "trim", 6);
    for (const y of [-0.3, 0.3]) box(y * w - 0.15, y * w + 0.15, -0.72 * h - 0.7, -0.72 * h + 0.9, 1.1, 3.4, "dark");
    box(-0.09, 0.09, -0.72 * h, -0.62 * h, 2.4, top, "trim");
    box(-0.35 * w, 0.35 * w, -0.62 * h, -0.3 * h, 0.4, 1.9);
    return out;
  }
  if (s.roof === "crusher") {
    // Rock tipped in at the low end, broken in the tower, and carried up a belt to be stored.
    const up = 0.62 * T;
    box(-0.8 * w, 0.8 * w, -0.95 * h, -0.55 * h, 0, 3.4, "trim");
    box(-0.55 * w, 0.55 * w, -0.88 * h, -0.62 * h, 3.4, 3.45, "dark");
    box(-0.5 * w, 0.5 * w, -0.35 * h, 0.05 * h, 0, up);
    box(-0.55 * w, 0.55 * w, -0.38 * h, 0.08 * h, up, up + 0.4, "trim");
    for (const k of [0.3, 0.6]) for (const y of [-0.25, 0.25]) box(y * w - 0.7, y * w + 0.7, -0.35 * h - 0.06, -0.35 * h, k * up, k * up + 1.2, "dark");
    // What a person uses, at a person's size: doors at its foot, and landings up both sides with a rail and stairs between.
    const [a0, a1] = [-0.35 * h, 0.05 * h];
    for (const y of [-0.5 * w, 0.5 * w]) {
      const out = Math.sign(y);
      const side = (d0: number, d1: number, za: number, zb: number, x0: number, x1: number, tone: RoomTone, slope: P2 = [0, 0]) => box(Math.min(y + out * d0, y + out * d1), Math.max(y + out * d0, y + out * d1), za, zb, x0, x1, tone, slope);
      side(-0.05, 0.1, a0 + 0.9, a0 + 2.5, 0, 2.5, "trim");
      side(-0.05, 0.14, a0 + 1.1, a0 + 2.3, 0.1, 2.3, "dark");
      const floors = Math.max(1, Math.floor(up / 3.6));
      const each = up / (floors + 0.35);
      for (let k = 1; k <= floors; k++) {
        const x = k * each;
        side(0, 1.3, a0, a1, x - 0.12, x, "trim");
        for (const t of [0.55, 1.1]) side(1.22, 1.28, a0, a1, x + t - 0.05, x + t, "trim");
        const posts = Math.max(2, Math.round((a1 - a0) / 1.8));
        for (let i = 0; i <= posts; i++) side(1.22, 1.28, a0 + (i / posts) * (a1 - a0 - 0.06), a0 + (i / posts) * (a1 - a0 - 0.06) + 0.06, x, x + 1.1, "trim");
        // A flight up from the floor below, the other way about on each.
        const run = Math.min(a1 - a0 - 1.2, 0.9 * each);
        const from = k % 2 ? a1 - 0.6 : a0;
        side(0.35, 1.15, from, from + 0.35, x - each, x - 0.12, "trim", [0, k % 2 ? -run : run]);
        side(-0.05, 0.06, a0 + 0.3 * (a1 - a0), a0 + 0.3 * (a1 - a0) + 1.2, x + 0.9, x + 1.9, "dark");
      }
    }
    box(-0.14 * w, 0.14 * w, -0.62 * h, -0.62 * h + 2.2, 2.4, 0.9 * up, "trim", [0, 0.27 * h]);
    // The belt out: a long climb on trestles to the tower at the far end.
    const [z0, z1, t0, t1] = [0.02 * h, 0.8 * h, 0.3 * up, 0.92 * T];
    box(-1, 1, z0, z0 + 3.2, t0, t1, undefined, [0, z1 - z0]);
    for (const k of [0.35, 0.65, 0.9]) for (const y of [-1, 1]) box(y - 0.12, y + 0.12, z0 + k * (z1 - z0) + 1.2, z0 + k * (z1 - z0) + 1.5, 0, t0 + k * (t1 - t0), "trim");
    box(-0.3 * w, 0.3 * w, 0.76 * h, 0.96 * h, 0.8 * T, T);
    for (const y of [-0.28, 0.28]) for (const z of [0.78, 0.94]) box(y * w - 0.15, y * w + 0.15, z * h - 0.15, z * h + 0.15, 0, 0.8 * T, "trim");
    can(0, 0.86 * h, T, T + 0.4, 0.2, 0.2, "light", 6);
    return out;
  }
  if (s.roof === "tower" || s.roof === "terrace") {
    // Homes for many: a tower that steps in as it climbs, or floors set back one over the other with a garden on each.
    const tower = s.roof === "tower";
    const deck = Math.min(0.2 * T, 5);
    const rnd = sharesOf(`${r.key}/tower`);
    const steps = tower ? (rnd() < 0.5 ? [[1, 0.72], [0.62, 0.52]] : [[0.55, 0.78], [0.82, 0.62], [1, 0.42]]).sort((a, b) => a[0]! - b[0]!) : [[0.3, 0.95], [0.53, 0.78], [0.76, 0.6], [1, 0.42]];
    const [oy, oz] = tower ? [0.12 * (rnd() - 0.5) * w, 0.12 * (rnd() - 0.5) * h] : [0, 0];
    box(-w, w, -h, h, 0, deck);
    box(-1.004 * w, 1.004 * w, -1.004 * h, 1.004 * h, 0.35 * deck, 0.75 * deck, "dark");
    const each = Math.max(FLOOR_M, (T - deck) / BANDS);
    let from = deck;
    for (const [k, share] of steps as [number, number][]) {
      const top = deck + k * (T - deck);
      const [a, b] = [share * w, share * h];
      box(oy - a, oy + a, oz - b, oz + b, from, top);
      for (let x = from + 0.35 * each; x + 0.45 * each < top; x += each) box(oy - a - 0.05, oy + a + 0.05, oz - b - 0.05, oz + b + 0.05, x, x + 0.4 * each, "dark");
      if (!tower) box(oy - a, oy + a, oz - b, oz + b, top, top + 0.25, "glass");
      else box(oy - a - 0.15, oy + a + 0.15, oz - b - 0.15, oz + b + 0.15, top, top + 0.5, "trim");
      from = top;
    }
    if (tower) (can(oy, oz, T, T + 2.2, 0.2 * w, 0.2 * w, "trim", 8), can(oy, oz, T + 2.2, T + 2.2 + 0.12 * T, 0.18, 0.08, "trim", 6), can(oy, oz, T + 2.2 + 0.12 * T, T + 2.7 + 0.12 * T, 0.3, 0.3, "light", 6));
    return out;
  }
  if (s.roof === "assembly") {
    // Where rockets are stood up (LS1): one great box, two doors a side nearly to its roof, each wide at the foot for what
    // carries the rocket and narrow above for the rocket itself.
    box(-w, w, -h, h, 0, 0.985 * T);
    box(-w - 0.4, w + 0.4, -h - 0.4, h + 0.4, 0.985 * T, T, "trim");
    // Its cladding hangs on frames: a rib every bay up all four walls, and a belt where the doors' lower leaves end.
    const [foot, head] = [0.26 * T, 0.88 * T];
    const [wide, slim] = [0.36 * h, 0.175 * h];
    const ends = Math.max(4, Math.round((2 * w) / 13));
    const rib = Math.max(0.25, 0.006 * w);
    for (let i = 0; i <= ends; i++) for (const e of [-1, 1]) box(-w + (i / ends) * 2 * w - rib, -w + (i / ends) * 2 * w + rib, e * h - rib, e * h + rib, 0, 0.985 * T, "light");
    for (const e of [-1, 1]) {
      const face = (z0: number, z1: number, x0: number, x1: number, deep: number, tone?: RoomTone) => box(e > 0 ? w : -w - deep, e > 0 ? w + deep : -w, z0, z1, x0, x1, tone);
      for (const z of [-1, -0.94, -0.06, 0.06, 0.94, 1]) face(z * h - rib, z * h + rib, 0, 0.985 * T, 2 * rib, "light");
      for (const m of [-0.5 * h, 0.5 * h]) {
        face(m - wide - 2 * rib, m + wide + 2 * rib, 0, foot + 2 * rib, rib, "trim");
        face(m - slim - 2 * rib, m + slim + 2 * rib, foot, head + 2 * rib, rib, "trim");
        // The lower leaves slide aside, the upper ones lift: seven of them, one over the other.
        for (let k = 0; k < 4; k++) face(m - wide + (k * wide) / 2 + rib, m - wide + ((k + 1) * wide) / 2 - rib, 0.3, foot, 2 * rib, k % 2 ? "light" : undefined);
        for (let k = 0; k < 7; k++) face(m - slim, m + slim, foot + (k / 7) * (head - foot) + rib, foot + ((k + 1) / 7) * (head - foot), 2 * rib, k % 2 ? "light" : undefined);
        // A door for people, at a person's size.
        face(m + wide + Math.min(5, 0.07 * h), m + wide + Math.min(5, 0.07 * h) + 1.2, 0, 2.3, 2 * rib + 0.05, "dark");
      }
    }
    // On its roof: the cranes' housings and the vents that change its air.
    for (const y of [-0.5, 0.5]) box(y * w - 0.12 * w, y * w + 0.12 * w, -0.7 * h, 0.7 * h, T, 1.03 * T, "light");
    for (const y of [-0.12, 0.12]) for (const z of [-0.6, -0.2, 0.2, 0.6]) can(y * w, z * h, T, 1.018 * T, 0.03 * w, 0.03 * w, "trim", 10);
    return out;
  }
  if (s.roof === "hangar") {
    // A long shed with one door the width of its end, that opens in leaves (LS1).
    const eave = 0.8 * T;
    box(-w, w, -h, h, 0, eave);
    box(-w - 0.3, w + 0.3, -h - 0.3, h + 0.3, eave, T, "light");
    out.at(-1)!.prism!.head = out.at(-1)!.prism!.foot.map(([a, b]) => (lying ? [0.3 * a, b] : [a, 0.3 * b]));
    const n = Math.max(3, Math.round((2 * h) / 9));
    for (let i = 0; i <= n; i++) for (const e of [-1, 1]) box(e * w - 0.2, e * w + 0.2, -h + (i / n) * 2 * h - 0.2, -h + (i / n) * 2 * h + 0.2, 0, eave, "light");
    for (const e of [-1, 1]) for (let i = 0; i < n; i++) box(e > 0 ? w : -w - 0.08, e > 0 ? w + 0.08 : -w, -h + ((i + 0.2) / n) * 2 * h, -h + ((i + 0.8) / n) * 2 * h, 0.82 * eave, 0.93 * eave, "dark");
    box(-0.84 * w, 0.84 * w, -h - 0.25, -h, 0, 0.9 * eave, "trim");
    for (let k = 0; k < 6; k++) box((-0.8 + (k * 1.6) / 6) * w + 0.12, (-0.8 + ((k + 1) * 1.6) / 6) * w - 0.12, -h - 0.4 - (k % 2) * 0.25, -h - 0.25, 0.1, 0.87 * eave, k % 2 ? "light" : undefined);
    box(0.9 * w - 0.6, 0.9 * w + 0.6, -h - 0.12, -h, 0, 2.3, "dark");
    // A lean-to of offices down one side.
    box(w, 1.22 * w, -0.8 * h, 0.8 * h, 0, Math.min(7.5, 0.4 * T));
    for (const x of [1.4, 4.9]) if (x + 1.4 < Math.min(7.5, 0.4 * T)) box(1.22 * w, 1.22 * w + 0.06, -0.76 * h, 0.76 * h, x, x + 1.3, "dark");
    return out;
  }
  if (s.roof === "hall") {
    // A plain works under a flat roof (LS1): frames up its walls, a strip of windows, and a door for lorries at each end.
    box(-w, w, -h, h, 0, 0.97 * T);
    box(-w - 0.3, w + 0.3, -h - 0.3, h + 0.3, 0.97 * T, T, "trim");
    const [n, m] = [Math.max(3, Math.round((2 * h) / 10)), Math.max(2, Math.round((2 * w) / 10))];
    for (const e of [-1, 1]) {
      for (let i = 0; i <= n; i++) box(e * w - 0.25, e * w + 0.25, -h + (i / n) * 2 * h - 0.25, -h + (i / n) * 2 * h + 0.25, 0, 0.97 * T, "light");
      for (let i = 1; i < m; i++) box(-w + (i / m) * 2 * w - 0.25, -w + (i / m) * 2 * w + 0.25, e * h - 0.25, e * h + 0.25, 0, 0.97 * T, "light");
      box(e > 0 ? w : -w - 0.1, e > 0 ? w + 0.1 : -w, -0.97 * h, 0.97 * h, 0.72 * T, 0.8 * T, "dark");
      const gate = Math.min(0.55 * T, 9);
      box(-0.3 * w, 0.3 * w, e > 0 ? h : -h - 0.35, e > 0 ? h + 0.35 : -h, 0, gate, "trim");
      box(0.6 * w, 0.6 * w + 1.2, e > 0 ? h : -h - 0.12, e > 0 ? h + 0.12 : -h, 0, 2.3, "dark");
    }
    for (const z of [-0.6, 0, 0.6]) box(-0.25 * w, 0.25 * w, z * h - 0.1 * h, z * h + 0.1 * h, T, T + Math.min(3, 0.08 * T), "light");
    return out;
  }
  if (s.roof === "control") {
    // Where a launch is run from (LS1): offices below, and over them the firing rooms behind one tall wall of glass that looks
    // at the pads, sloped and finned against the sun and the blast.
    const [deck, brow] = [0.5 * T, 0.86 * T];
    box(-0.86 * w, 0.8 * w, -0.97 * h, 0.97 * h, 0, deck);
    const floors = Math.max(1, Math.round(deck / 4));
    for (let k = 0; k < floors; k++) box(-0.86 * w - 0.06, 0.8 * w + 0.06, -0.93 * h, 0.93 * h, ((k + 0.42) * deck) / floors, ((k + 0.76) * deck) / floors, "dark");
    box(-0.96 * w, 0.92 * w, -h, h, deck, deck + 0.8, "light");
    box(-0.96 * w, 0.62 * w, -h, h, deck + 0.8, brow);
    // The glass leans out as it climbs, one length to a firing room.
    const rooms = Math.max(2, Math.round((2 * h) / 28));
    for (let i = 0; i < rooms; i++) {
      const [a, b] = [-h + ((i + 0.05) / rooms) * 2 * h, -h + ((i + 0.95) / rooms) * 2 * h];
      box(0.55 * w, 0.76 * w, a, b, deck + 0.8, brow, "glass", [0.14 * w, 0]);
      const fins = Math.max(4, Math.round((b - a) / 3));
      for (let k = 0; k <= fins; k++) box(0.76 * w, 0.76 * w + 0.7, a + (k / fins) * (b - a) - 0.15, a + (k / fins) * (b - a) + 0.15, deck + 0.8, brow, "light", [0.14 * w, 0]);
      const wall = i ? [-h + (i / rooms - 0.05 / rooms) * 2 * h, -h + (i / rooms + 0.05 / rooms) * 2 * h] : [-h, -h + (0.05 / rooms) * 2 * h];
      box(0.5 * w, 0.92 * w, wall[0]!, wall[1]!, deck + 0.8, brow);
    }
    box(0.5 * w, 0.92 * w, h - (0.05 / rooms) * 2 * h, h, deck + 0.8, brow);
    box(-w, w, -1.01 * h, 1.01 * h, brow, brow + 0.05 * T, "light");
    box(-0.6 * w, 0.1 * w, -0.8 * h, 0.8 * h, brow + 0.05 * T, T);
    can(-0.3 * w, 0.6 * h, T, T + 0.35 * T, 0.18, 0.08, "trim", 6);
    can(-0.3 * w, -0.3 * h, T, T + 0.06 * T, 0.5, 0.5, "trim", 8);
    box(-0.86 * w - 0.12, -0.86 * w, -1.5, 1.5, 0, 2.6, "dark");
    return out;
  }
  if (s.roof === "rock") {
    out.push({ ...r.own, shape: "body", x0: r.foot, x1: r.foot + T, r0: w, r1: w, y: r.y, z: r.z, rock: r.rock ?? plainRock(T, w), ...r.toned("soil") });
    return out;
  }
  if (s.roof === "lift") {
    // Lifts down a pit: frames of open steel from its floor up past its rim, tied to each other above it, a cage in each.
    const [side, post] = [Math.max(1.4, 0.16 * w), Math.max(0.09, 0.012 * w)];
    const ring = w - side;
    const step = Math.max(2 * side, T / 14);
    const n = Math.max(3, Math.floor(T / step));
    const tall = T / n;
    const tops: P2[] = [];
    for (let i = 0; i < LIFT.towers; i++) {
      const a = (2 * Math.PI * i) / LIFT.towers;
      const [cy, cz] = [ring * Math.sin(a), ring * Math.cos(a)];
      tops.push([cy, cz]);
      const at: P2[] = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [cy + side * u!, cz + side * v!]);
      for (const [y, z] of at) box(y - post, y + post, z - post, z + post, 0, T, "trim");
      for (let k = 0; k < n; k++)
        at.forEach(([y, z], q) => {
          const [ty, tz] = at[(q + 1) % 4]!;
          // A brace corner to corner on each face, the other way about on each floor, and a rail at its head.
          const [from, to] = k % 2 ? [[ty, tz], [y, z]] : [[y, z], [ty, tz]];
          box(from![0]! - 0.6 * post, from![0]! + 0.6 * post, from![1]! - 0.6 * post, from![1]! + 0.6 * post, k * tall, (k + 1) * tall, "trim", [to![0]! - from![0]!, to![1]! - from![1]!]);
          box(Math.min(y, ty) - post, Math.max(y, ty) + post, Math.min(z, tz) - post, Math.max(z, tz) + post, (k + 1) * tall - 2 * post, (k + 1) * tall, "trim");
        });
      const car = T * LIFT.cages[i % LIFT.cages.length]!;
      box(cy - 0.8 * side, cy + 0.8 * side, cz - 0.8 * side, cz + 0.8 * side, car, car + 1.8 * side, "light");
      box(cy - 0.82 * side, cy + 0.82 * side, cz - 0.82 * side, cz + 0.82 * side, car + 0.7 * side, car + 1.2 * side, "glass");
      // The winding house on its head.
      box(cy - 1.15 * side, cy + 1.15 * side, cz - 1.15 * side, cz + 1.15 * side, T, T + 1.1 * side);
      box(cy - 1.2 * side, cy + 1.2 * side, cz - 1.2 * side, cz + 1.2 * side, T + 1.1 * side, T + 1.25 * side, "trim");
    }
    // A bridge from head to head.
    const head = T - tall;
    tops.forEach(([y0, z0], i) => {
      const [y1, z1] = tops[(i + 1) % tops.length]!;
      const l = Math.hypot(y1 - y0, z1 - z0);
      const [u, v] = [((y1 - y0) / l) * 0.45 * side, ((z1 - z0) / l) * 0.45 * side];
      const deck = (x0: number, x1: number, k: number) => {
        const quad: P2[] = [[y0 + k * v, z0 - k * u], [y1 + k * v, z1 - k * u], [y1 - k * v, z1 + k * u], [y0 - k * v, z0 + k * u]];
        out.push({ ...r.own, shape: "body", x0: r.foot + x0, x1: r.foot + x1, r0: l / 2, r1: l / 2, y: r.y, z: r.z, sides: 4, prism: { foot: quad, head: quad }, ...r.toned("trim") });
      };
      deck(head, head + 2 * post, 1);
      deck(head + side, head + side + 2 * post, 0.25);
    });
    return out;
  }
  if (s.roof === "hoop") {
    // A belt round a rock: a box beam all the way round, on legs down to the face.
    const deep = Math.max(0.6, 0.02 * w);
    const wedge = (a0: number, a1: number, r0: number, r1: number): P2[] => [[r0 * Math.cos(a0), r0 * Math.sin(a0)], [r1 * Math.cos(a0), r1 * Math.sin(a0)], [r1 * Math.cos(a1), r1 * Math.sin(a1)], [r0 * Math.cos(a1), r0 * Math.sin(a1)]];
    const slab = (foot: P2[], x0: number, x1: number, tone: RoomTone) => out.push({ ...r.own, shape: "body", x0: r.foot + x0, x1: r.foot + x1, r0: w, r1: w, y: r.y, z: r.z, sides: 4, prism: { foot, head: foot }, ...r.toned(tone) });
    for (let i = 0; i < HOOP.round; i++) slab(wedge((2 * Math.PI * i) / HOOP.round, (2 * Math.PI * (i + 1)) / HOOP.round, w - deep, w), 0, T, "light");
    for (let i = 0; i < HOOP.legs; i++) {
      const a = (2 * Math.PI * i) / HOOP.legs;
      const half = deep / w / 2;
      slab(wedge(a - half, a + half, 0.7 * w, w - deep), 0.3 * T, 0.7 * T, "trim");
    }
    return out;
  }
  if (s.roof === "dome") {
    // A clear roof over everything: these are its ribs, and its panes are drawn as glass (ground-built.ts, `domePanes`).
    const at = (i: number, k: number) => domeNode(s, i, k);
    const thick = Math.max(0.12, 0.0035 * w);
    const beam = (p: readonly number[], q: readonly number[], t = thick) => {
      const [a, b] = p[0]! <= q[0]! ? [p, q] : [q, p];
      if (b[0]! - a[0]! > 2 * t) return box(a[1]! - t, a[1]! + t, a[2]! - t, a[2]! + t, a[0]!, b[0]!, "light", [b[1]! - a[1]!, b[2]! - a[2]!]);
      // One that lies level: a plank from end to end.
      const l = Math.hypot(b[1]! - a[1]!, b[2]! - a[2]!) || 1;
      const [u, v] = [((b[1]! - a[1]!) / l) * t, ((b[2]! - a[2]!) / l) * t];
      const quad: P2[] = [[a[1]! + v, a[2]! - u], [b[1]! + v, b[2]! - u], [b[1]! - v, b[2]! + u], [a[1]! - v, a[2]! + u]];
      const x = r.foot + (a[0]! + b[0]!) / 2;
      out.push({ ...r.own, shape: "body", x0: x - t, x1: x + t, r0: t, r1: t, y: r.y, z: r.z, sides: 4, prism: { foot: quad, head: quad }, ...r.toned("light") });
    };
    for (let k = 0; k < RIBS.up; k++)
      for (let i = 0; i < RIBS.round; i++) {
        beam(at(i, k), at(i + 1, k));
        // Triangles all over: each node to the two above it.
        beam(at(i, k), at(k % 2 ? i + 1 : i, k + 1));
        beam(at(i, k), at(k % 2 ? i : i - 1, k + 1));
      }
    // The ring it stands in, each length mitred to the next, with an airlock on each side: a lock house through the wall.
    const wall = (p: readonly number[], q: readonly number[], in_m: number, out_m: number, x0: number, x1: number, tone?: RoomTone) => {
      const far = (n: readonly number[], d: number): P2 => {
        const l = Math.hypot(n[1]!, n[2]!);
        return [(n[1]! * (l + d)) / l, (n[2]! * (l + d)) / l];
      };
      const quad = [far(p, out_m), far(q, out_m), far(q, -in_m), far(p, -in_m)];
      const l = Math.hypot(q[1]! - p[1]!, q[2]! - p[2]!);
      out.push({ ...r.own, shape: "body", x0: r.foot + x0, x1: r.foot + x1, r0: l / 2, r1: l / 2, y: r.y, z: r.z, sides: 4, prism: { foot: quad, head: quad }, ...r.toned(tone) });
    };
    for (let i = 0; i < RIBS.round; i++) {
      const [p, q] = [at(i, 0), at(i + 1, 0)];
      wall(p, q, 3 * thick, 3 * thick, 0, 3);
      wall(p, q, 4 * thick, 4 * thick, 3, 3.5, "trim");
      if (i % 5) continue;
      const across = (share: number) => p.map((v, k) => v + (q[k]! - v) * share);
      const half = Math.min(0.4, 4 / Math.hypot(q[1] - p[1], q[2] - p[2]));
      const [a, b, c, d] = [0.5 - half, 0.5 + half, 0.5 - 0.7 * half, 0.5 + 0.7 * half].map(across) as [number[], number[], number[], number[]];
      wall(a, b, 5, 5, 0, 4.6);
      wall(a, b, 5.3, 5.3, 4.6, 5, "trim");
      wall(c, d, 5.08, 5.08, 0, 3.8, "dark");
    }
    can(0, 0, T - 0.6, T + 0.8, 0.03 * w, 0.02 * w, "trim", 10);
    return out;
  }
  // The furnace hall: a long shed with a glowing mouth, two stacks and the hood over the furnace.
  box(-0.9 * w, 0.9 * w, -0.9 * h, 0.9 * h, 0, 0.4 * T);
  box(-0.9 * w, 0.9 * w, -0.9 * h, 0.9 * h, 0.4 * T, 0.55 * T);
  out.at(-1)!.prism!.head = out.at(-1)!.prism!.foot.map(([a, b]) => (lying ? [0.35 * a, b] : [a, 0.35 * b]));
  box(-0.28 * w, 0.28 * w, -0.8 * h, 0.8 * h, 0.55 * T, 0.6 * T, "trim");
  box(-0.4 * w, 0.4 * w, -0.9 * h - 0.1, -0.9 * h, 0.02 * T, 0.26 * T, "light");
  for (const z of [-0.55, -0.15, 0.25, 0.65]) for (const y of [-0.9, 0.9]) box(y * w - 0.06, y * w + 0.06, z * h - 1.4, z * h + 1.4, 0.16 * T, 0.28 * T, "dark");
  for (const z of [0.2, 0.62]) (can(0.55 * w, z * h, 0.35 * T, T, 1.1, 0.75), can(0.55 * w, z * h, 0.94 * T, T + 0.05, 0.85, 0.85, "dark"), can(0.55 * w, z * h, 0.7 * T, 0.72 * T, 1.15, 1.15, "trim"));
  can(-0.45 * w, -0.45 * h, 0.4 * T, 0.75 * T, 2.4, 1.2, "trim");
  return out;
}
