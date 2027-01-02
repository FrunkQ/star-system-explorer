// What a rocket leaves from (LP2; Alex 27 Dec 2026: "maybe even add a launch padmso we can see a takeoff vodeo"): a
// raised mound with a flame trench through it, the mount the rocket stands on over a hole, the clamps that hold it, the
// tower and its arms, a crane, masts, a ramp, and a plain ring on legs for a place with little. Each is a part drawn by
// the name on its shape's roof, as works-pieces.ts draws industry; launch-pad.ts sets them out for a rocket. A part's z
// runs north, its y east. Shapes follow Launch Complex 39 as NASA describes it; the sizes of small things are for the
// picture (fudge register, LP2-pad). Pure numbers.
import type { RoomTone } from "../../ui-contract/src/index.ts";

type P2 = [number, number];

/** The parts this file draws, by their shape's `roof`. */
export const LAUNCH = ["launch-mound", "launch-mount", "launch-clamp", "launch-tower", "launch-clad", "launch-crane", "launch-arm", "launch-mast", "launch-ramp", "launch-ring", "launch-carriage", "launch-catcher"] as const;
export const isLaunch = (roof: string | undefined): boolean => (LAUNCH as readonly string[]).includes(roof ?? "");

/** How works-pieces.ts draws: heights from the part's foot, everything turned with the part. */
export interface Tools {
  can: (y: number, z: number, x0: number, x1: number, r0: number, r1?: number, tone?: RoomTone, sides?: number) => void;
  box: (y0: number, y1: number, z0: number, z1: number, x0: number, x1: number, tone?: RoomTone, slope?: P2) => void;
  pipe: (along: "y" | "z", a: number, b: number, off: number, up: number, ra: number, tone?: RoomTone, rb?: number) => void;
  /** A block whose top is another oblong than its foot: each [y0, y1, z0, z1]. */
  taper: (foot: Oblong, head: Oblong, x0: number, x1: number, tone?: RoomTone) => void;
}
export type Oblong = readonly [number, number, number, number];

/** The flame trench's half-width as a share of the mound's (17.7 m through a mound 99 m across). */
export const TRENCH = 0.179;
/** The mount: its hole's half-width as a share of its own, how far south of its middle the hole is (share of its half
 * span), where the tower stands north of it, and how much of its height is legs. */
export const MOUNT = { hole: 0.334, south: 0.32, tower: 0.55, legs: 0.47 } as const;

/** A catch tower's carriage: how much wider it is than the tower inside it. Its arms: half as thick, and as deep at the
 * hinge, as shares of their length. */
export const CARRIAGE = 1.16;
export const CATCHER = { half: 0.043, deep: 0.25 } as const;

/** A mast's own half-width at a share of its height, from its half-width at the foot. */
export const mastWidth = (w: number, share: number): number => w * Math.max(0.14, 1 - (0.86 * share) / (1 - ROD));
/** How much of a mast's height is its lightning rod. */
export const ROD = 0.16;

/** Half an arm's width over its rails, from half its length and its depth. */
export const armHalf = (h: number, T: number): number => Math.min(1.5, 0.16 * h) + armRail(T);
const armRail = (T: number): number => Math.max(0.07, 0.05 * T);

export function launchPieces(roof: string, w: number, h: number, T: number, { can, box, pipe, taper }: Tools): void {
  /** A handrail round an oblong floor at height x: two rails and posts, left open where nothing needs one. */
  const rail = (y0: number, y1: number, z0: number, z1: number, x: number, post = 3) => {
    const t = 0.035;
    for (const up of [0.55, 1.1]) {
      for (const y of [y0, y1]) box(y - t, y + t, z0, z1, x + up - t, x + up + t, "trim");
      for (const z of [z0, z1]) box(y0, y1, z - t, z + t, x + up - t, x + up + t, "trim");
    }
    const n = (l: number) => Math.min(24, Math.max(1, Math.round(l / post)));
    for (const y of [y0, y1]) for (let i = 0, m = n(z1 - z0); i <= m; i++) box(y - t, y + t, z0 + (i / m) * (z1 - z0) - t, z0 + (i / m) * (z1 - z0) + t, x, x + 1.1, "trim");
    for (const z of [z0, z1]) for (let i = 1, m = n(y1 - y0); i < m; i++) box(y0 + (i / m) * (y1 - y0) - t, y0 + (i / m) * (y1 - y0) + t, z - t, z + t, x, x + 1.1, "trim");
  };

  if (roof === "launch-mound") {
    // Two banks of concrete with the trench between, open north and south, and under the rocket a wedge that splits the
    // flame both ways: ground water or bare rock stops anyone digging the trench, so the pad is raised round it.
    const t = TRENCH * w;
    for (const s of [-1, 1]) {
      const side = (a: number, b: number): P2 => (s > 0 ? [a, b] : [-b, -a]);
      taper([...side(t, w), -h, h], [...side(t, 0.87 * w), -0.94 * h, 0.94 * h], 0, T);
      // The brick that lines it, a coping along its edge, and the seams of the hardstand.
      box(...side(t - 0.35, t + 0.1), -0.97 * h, 0.97 * h, 0, T - 0.1, "trim");
      box(...side(t - 0.5, t + 0.9), -0.935 * h, 0.935 * h, T - 0.15, T + 0.25, "trim");
      for (const k of [-0.62, -0.31, 0, 0.31, 0.62]) box(...side(t + 0.9, 0.86 * w), k * h - 0.12, k * h + 0.12, T - 0.1, T + 0.06, "dark");
      box(...side(0.52 * w - 0.12, 0.52 * w + 0.12), -0.93 * h, 0.93 * h, T - 0.1, T + 0.06, "dark");
      box(...side(0.855 * w, 0.87 * w), -0.94 * h, 0.94 * h, T - 0.05, T + 0.5);
    }
    box(-t - 0.2, t + 0.2, -h, h, 0, 0.12, "dark");
    taper([-0.92 * t, 0.92 * t, -0.2 * h, 0.2 * h], [-0.92 * t, 0.92 * t, -0.012 * h, 0.012 * h], 0.1, 0.86 * T, "trim");
    return;
  }

  if (roof === "launch-mount") {
    // A deep steel box on legs, with a square hole the flame goes down.
    const [lo, hole, zc] = [MOUNT.legs * T, MOUNT.hole * w, -MOUNT.south * h];
    // Fittings are a big mount's own size, and smaller only where the box is not deep enough for a door.
    const u = Math.min(1, (T - lo) / 4);
    const deck = (x0: number, x1: number, out: number, tone?: RoomTone) => {
      for (const s of [-1, 1]) box(...((s > 0 ? [hole, w + out] : [-w - out, -hole]) as P2), -h - out, h + out, x0, x1, tone);
      box(-hole, hole, zc + hole, h + out, x0, x1, tone);
      box(-hole, hole, -h - out, zc - hole, x0, x1, tone);
    };
    // The box between its two edge plates, so no two tops lie in one plane.
    deck(lo + 0.5 * u, T - 0.45 * u, 0);
    deck(lo, lo + 0.5 * u, 0.25 * u, "trim");
    deck(T - 0.45 * u, T, 0.25 * u, "trim");
    // Doors and plating joints on its sides.
    for (const s of [-1, 1]) {
      for (let k = -5; k <= 5; k++) box(...((s > 0 ? [w, w + 0.06] : [-w - 0.06, -w]) as P2), (k / 5.5) * h - 0.08, (k / 5.5) * h + 0.08, lo + 0.5 * u, T - 0.45 * u, "trim");
      if (u === 1) for (const k of [-0.55, 0.12, 0.62]) box(...((s > 0 ? [w - 0.05, w + 0.09] : [-w - 0.09, -w + 0.05]) as P2), k * h - 0.6, k * h + 0.6, lo + 0.7, lo + 2.8, "dark");
      for (let k = -3; k <= 3; k++) box((k / 3.5) * w - 0.08, (k / 3.5) * w + 0.08, ...((s > 0 ? [h, h + 0.06] : [-h - 0.06, -h]) as P2), lo + 0.5 * u, T - 0.45 * u, "trim");
    }
    // The hole's lining, burnt black.
    for (const s of [-1, 1]) {
      box(...((s > 0 ? [hole - 0.12, hole] : [-hole, -hole + 0.12]) as P2), zc - hole, zc + hole, lo - 0.3, T + 0.3, "dark");
      box(-hole, hole, ...((s > 0 ? [zc + hole - 0.12, zc + hole] : [zc - hole, zc - hole + 0.12]) as P2), lo - 0.3, T + 0.3, "dark");
    }
    for (const y of [-0.86, 0.86]) for (const z of [-0.82, 0, 0.82]) {
      taper([y * w - 1.7 * u, y * w + 1.7 * u, z * h - 1.7 * u, z * h + 1.7 * u], [y * w - 1.1 * u, y * w + 1.1 * u, z * h - 1.1 * u, z * h + 1.1 * u], 0, lo);
      box(y * w - 1.9 * u, y * w + 1.9 * u, z * h - 1.9 * u, z * h + 1.9 * u, 0, 0.5 * u, "trim");
    }
    rail(-w, w, -h, h, T);
    // Pipes that flood the deck as the engines light.
    for (const s of [-1, 1]) {
      pipe("z", zc - 1.6 * hole, zc + 1.6 * hole, s * 1.35 * hole, T + 0.35 * u, 0.3 * u, "light");
      for (const k of [-0.7, 0.7]) can(s * 1.18 * hole, zc + k * hole, T, T + 1.5 * u, 0.28 * u, 0.42 * u, "light", 8);
    }
    return;
  }

  if (roof === "launch-clamp") {
    // It leans in from the north (its other three stand turned) and lets go all at once.
    taper([-0.8 * w, 0.8 * w, -0.2 * h, h], [-0.5 * w, 0.5 * w, -h, -0.55 * h], 0, 0.86 * T);
    box(-0.62 * w, 0.62 * w, -h, -0.45 * h, 0.86 * T, T, "trim");
    for (const y of [-0.85, 0.85]) box(y * w - 0.12, y * w + 0.12, -0.1 * h, 0.9 * h, 0, 0.5 * T, "trim");
    return;
  }

  if (roof === "launch-tower" || roof === "launch-clad") {
    const clad = roof === "launch-clad";
    const post = Math.max(0.12, 0.055 * w);
    const n = Math.min(22, Math.max(3, Math.round(T / Math.max(3.6, 1.05 * w))));
    const each = T / n;
    for (const y of [-1, 1]) for (const z of [-1, 1]) box(y * (w - post) - post, y * (w - post) + post, z * (h - post) - post, z * (h - post) + post, 0, T + 0.05);
    const thin = 0.5 * post;
    for (let k = 0; k < n; k++) {
      const [x0, x1] = [k * each, (k + 1) * each];
      // A floor with a beam round it, and one long brace each way on every open side.
      box(-w + 0.03, w - 0.03, -h + 0.03, h - 0.03, x1 - 0.18, x1, "trim");
      for (const s of [-1, 1]) {
        box(...((s > 0 ? [w - 2 * thin, w] : [-w, -w + 2 * thin]) as P2), -h, h, x1 - 0.5, x1 + 0.02);
        box(-w, w, ...((s > 0 ? [h - 2 * thin, h] : [-h, -h + 2 * thin]) as P2), x1 - 0.5, x1 + 0.02);
        const run = 2 * (h - post);
        const wide = 2 * (w - post);
        const up = k % 2 ? 1 : -1;
        if (!clad) box(s * (w - thin) - thin, s * (w - thin) + thin, -up * (h - post) - thin, -up * (h - post) + thin, x0, x1 - 0.2, undefined, [0, up * run]);
        if (s > 0 || !clad) box(-up * s * (w - post) - thin, -up * s * (w - post) + thin, s * (h - thin) - thin, s * (h - thin) + thin, x0, x1 - 0.2, undefined, [up * s * wide, 0]);
      }
      if (clad) {
        // Walls on the sides the weather and the flame come from, a seam at each floor, and lit windows on the stair.
        for (const s of [-1, 1]) box(...((s > 0 ? [w - 0.05, w + 0.08] : [-w - 0.08, -w + 0.05]) as P2), -h - 0.03, 0.35 * h, x0 + 0.15, x1 - 0.1);
        box(-w - 0.03, -0.2 * w, -h - 0.08, -h + 0.05, x0 + 0.15, x1 - 0.1);
        box(0.55 * w, w - 0.03, -h - 0.1, -h + 0.05, x0 + 0.3 * each, x0 + 0.65 * each, "dark");
      }
      for (const up of [0.55, 1.1]) if (x1 + up < T + 1.2) for (const s of [-1, 1]) (box(s * w - 0.04, s * w + 0.04, -h - 0.06, h + 0.06, x1 + up - 0.04, x1 + up + 0.04, "trim"), box(-w - 0.06, w + 0.06, s * h - 0.04, s * h + 0.04, x1 + up - 0.04, x1 + up + 0.04, "trim"));
      // A flight of stairs, the other way about on each floor.
      const [from, goes] = k % 2 ? [0.7 * h, -1.2 * h] : [-0.5 * h, 1.2 * h];
      box(0.55 * w, 0.8 * w, from - 0.35, from, x0, x1 - 0.18, "trim", [0, goes]);
    }
    // The lifts up its middle, and the pipes that feed the arms.
    box(-0.42 * w, 0.12 * w, -0.3 * h, 0.35 * h, 0, T + 0.04 * T, "light");
    for (const [i, y] of [-0.86, -0.7, -0.54].entries()) can(y * w, 0.8 * h, 0, T * (0.94 - 0.12 * i), 0.045 * w, 0.045 * w, i === 1 ? "light" : "trim", 8);
    return;
  }

  if (roof === "launch-crane") {
    // A hammerhead: a turning post with a long arm over the rocket and a short one carrying its counterweight.
    const [arm, back, deep] = [2 * h, 0.75 * h, Math.max(0.6, 0.16 * T)];
    const y = 0.32 * w;
    can(0, 0, 0, 0.62 * T, 0.5 * w, 0.4 * w, undefined, 8);
    for (const s of [-1, 1]) {
      box(s * y - 0.15, s * y + 0.15, -arm, back, 0.62 * T, 0.62 * T + 0.4);
      box(s * y - 0.1, s * y + 0.1, -0.92 * arm, back, 0.62 * T + deep, 0.62 * T + deep + 0.25);
      const n = 9;
      for (let k = 0; k < n; k++) {
        const [a, b] = [-0.92 * arm + (k / n) * (0.92 * arm + back), -0.92 * arm + ((k + 1) / n) * (0.92 * arm + back)];
        box(s * y - 0.08, s * y + 0.08, (k % 2 ? b : a) - 0.08, (k % 2 ? b : a) + 0.08, 0.62 * T + 0.3, 0.62 * T + deep, undefined, [0, k % 2 ? a - b : b - a]);
      }
    }
    box(-0.8 * w, 0.8 * w, 0.55 * back, back + 0.05, 0.62 * T - 0.4, 0.62 * T + deep + 0.05, "dark");
    box(-0.6 * w, 0.6 * w, -0.4 * w, 0.4 * w, 0.62 * T + deep, T);
    can(0, -0.7 * arm, 0.5 * T, 0.62 * T, 0.12, 0.12, "dark", 6);
    return;
  }

  if (roof === "launch-arm") {
    // A walkway in a frame from the tower's face (north) to the rocket's skin, with a cuff at its tip and its hoses hung under.
    const c = armRail(T);
    const half = armHalf(h, T) - c;
    box(-half, half, -0.94 * h, h - 0.02, 0.02, 0.12, "trim");
    for (const y of [-half, half]) {
      for (const x of [0.06, T - c]) box(y - c, y + c, -0.94 * h, h, x, x + 2 * c);
      const n = Math.max(3, Math.round((1.9 * h) / Math.max(1.6, T)));
      for (let k = 0; k <= n; k++) {
        const z = h - (k / n) * 1.94 * h;
        box(y - 0.7 * c, y + 0.7 * c, z - 0.7 * c, z + 0.7 * c, 0, T);
        if (k < n) box(y - 0.5 * c, y + 0.5 * c, z - 0.5 * c, z + 0.5 * c, 0.1, T - 0.1, undefined, [0, -(1.94 * h) / n]);
      }
    }
    // The pin it swings on, held to the tower's face top and bottom.
    can(half + c, h - 0.15, -0.25, T + 0.25, 0.16, 0.16, "dark", 8);
    for (const x of [-0.3, T + 0.1]) can(half + c, h - 0.15, x, x + 0.2, 0.3, 0.3, undefined, 8);
    box(-1.25 * half, 1.25 * half, -h, -0.9 * h, -0.12 * T, 1.12 * T, "light");
    for (const y of [-0.55, 0, 0.55]) pipe("z", -0.9 * h, h, y * half, -0.16, 0.13, y ? "dark" : "light");
    return;
  }

  if (roof === "launch-mast") {
    // Three legs that lean together, tied all the way up, and a white rod to take the lightning.
    const rod = ROD * T;
    const top = T - rod;
    const n = Math.min(16, Math.max(4, Math.round(top / Math.max(3, 1.6 * w))));
    const leg = (i: number, x: number): P2 => {
      const r = mastWidth(w, x / T) - 0.05;
      const a = (2 * Math.PI * i) / 3 + Math.PI / 2;
      return [r * Math.cos(a), r * Math.sin(a)];
    };
    const beam = (p: P2, q: P2, x0: number, x1: number, t: number) => box(p[0] - t, p[0] + t, p[1] - t, p[1] + t, x0, x1, undefined, [q[0] - p[0], q[1] - p[1]]);
    const t = Math.max(0.05, 0.05 * w);
    for (let i = 0; i < 3; i++) {
      beam(leg(i, 0), leg(i, top), 0, top, 1.3 * t);
      for (let k = 0; k < n; k++) beam(leg(i + (k % 2), (k / n) * top), leg(i + 1 - (k % 2), ((k + 1) / n) * top), (k / n) * top, ((k + 1) / n) * top, 0.6 * t);
    }
    can(0, 0, 0, 0.4, 1.15 * w, 1.15 * w, "trim", 8);
    can(0, 0, top, T, Math.min(0.25, 0.12 * w), 0.04, "light", 8);
    return;
  }

  if (roof === "launch-ramp") {
    // Two tracks up to the mound, one each side of the trench, its high end north.
    for (const s of [-1, 1]) {
      const side = (a: number, b: number): P2 => (s > 0 ? [a, b] : [-b, -a]);
      taper([...side(0.32 * w, w), -h, h], [...side(0.34 * w, 0.94 * w), h - 0.05, h], 0, T, "soil");
    }
    taper([-0.32 * w, 0.32 * w, -h, 0.55 * h], [-0.32 * w, 0.32 * w, 0.55 * h - 0.05, 0.55 * h], 0, 0.775 * T);
    return;
  }

  if (roof === "launch-carriage") {
    // A frame round the tower, open at the back: two deep posts at the front corners that carry the arms' hinges, beams
    // between them, and rollers on the tower's own posts.
    const inside = w / CARRIAGE;
    const t = w - inside;
    for (const s of [-1, 1]) {
      const side = (a: number, b: number): P2 => (s > 0 ? [a, b] : [-b, -a]);
      box(...side(inside + 0.15 * t, w), -h, -h + 1.6 * t, 0, T);
      box(...side(inside + 0.25 * t, w - 0.1 * t), 0.72 * h, 0.72 * h + t, 0.08 * T, 0.92 * T);
      for (const x of [0.06, 0.48, 0.88]) {
        box(...side(inside + 0.25 * t, w - 0.1 * t), -h, 0.8 * h, x * T, (x + 0.06) * T);
        // A roller each side of the tower's post.
        box(...side(inside - 0.02 * t, inside + 0.3 * t), -0.86 * h, -0.8 * h, x * T - 0.04, (x + 0.08) * T, "dark");
      }
      for (const [a, b] of [[0.12, 0.48], [0.54, 0.88]] as const) box(...side(inside + 0.4 * t, inside + 0.7 * t), -0.8 * h, -0.8 * h + 0.4 * t, a * T, b * T, undefined, [0, 1.45 * h]);
      // The hinge pin, and the ram that swings the arm.
      can(s * w, -h, -0.02 * T, 1.02 * T, 0.32 * t, 0.32 * t, "trim", 10);
    }
    for (const x of [0.02, 0.47, 0.9]) box(-w, w, -h, -h + 0.7 * t, x * T, (x + 0.08) * T);
    for (const s of [-1, 1]) box(s * 0.8 * w - 0.2 * t, s * 0.8 * w + 0.2 * t, -h + 0.15 * t, -h + 0.5 * t, 0.1 * T, 0.9 * T, undefined, [-s * 1.6 * w, 0]);
    // The sheaves its cables run over.
    for (const s of [-1, 1]) box(s * 0.35 * w - 0.4 * t, s * 0.35 * w + 0.4 * t, -h, -h + 0.9 * t, 0.98 * T, 1.06 * T, "dark");
    return;
  }

  if (roof === "launch-catcher") {
    // A box truss from its hinge (north) to its tip, its top level and its underside rising to half its depth, with the
    // rail that takes the weight along its top on both edges, cushioned, over the outer part where a stage hangs.
    const c = Math.max(0.09, 0.14 * w);
    const n = 9;
    const low = (z: number) => 0.5 * T * ((h - z) / (2 * h));
    const top = 0.93 * T;
    for (const s of [-1, 1]) {
      const y = s * (w - c);
      box(y - c, y + c, -h, h, top - 2 * c, top);
      for (let k = 0; k < n; k++) {
        const [a, b] = [h - (k / n) * 2 * h, h - ((k + 1) / n) * 2 * h];
        // The underside chord goes up in short level steps of a taper, an upright, and a brace.
        taper([y - c, y + c, b, a], [y - c, y + c, b, a], (low(a) + low(b)) / 2, (low(a) + low(b)) / 2 + 2 * c);
        box(y - 0.7 * c, y + 0.7 * c, a - (k ? 0.7 * c : 1.4 * c), a + (k ? 0.7 * c : 0), low(a), top);
        const down = k % 2 === 0;
        const from = down ? a : b;
        box(y - 0.6 * c, y + 0.6 * c, from - 0.6 * c, from + 0.6 * c, (low(a) + low(b)) / 2, top - c, undefined, [0, down ? b - a : a - b]);
      }
      box(y - c, y + c, -h, -h + 1.4 * c, low(-h), top);
      box(s > 0 ? w - 2.2 * c : -w, s > 0 ? w : -w + 2.2 * c, -h, 0.45 * h, top, T, "light");
      for (let k = 0; k < 8; k++) box(y - 0.5 * c, y + 0.5 * c, -0.95 * h + (k / 8) * 1.4 * h, -0.95 * h + (k / 8) * 1.4 * h + 0.7 * c, top - 3.2 * c, top - 0.04, "dark");
    }
    for (let k = 0; k <= n; k++) {
      const z = Math.min(h - 0.6 * c, Math.max(-h + 0.6 * c, h - (k / n) * 2 * h));
      for (const x of [low(z), top - 1.2 * c]) box(-w, w, z - 0.6 * c, z + 0.6 * c, x, x + 1.2 * c);
    }
    box(-0.55 * w, 0.55 * w, -0.98 * h, 0.98 * h, top - 1.3 * c, top - c, "trim");
    return;
  }

  // The plain ring: a steel hoop on splayed legs over a cone that throws the flame out all round.
  const sides = 20;
  const [ri, ro, lip] = [0.62 * w, w, Math.min(0.9, 0.22 * T)];
  for (let i = 0; i < sides; i++) {
    const a = (2 * Math.PI * (i + 0.5)) / sides;
    const [cy, cz, half] = [((ri + ro) / 2) * Math.cos(a), ((ri + ro) / 2) * Math.sin(a), (ro - ri) / 2 + 0.05];
    const proud = i % 5 ? 0 : -0.03;
    can(cy, cz, T - lip - proud, T + proud, half, half, proud ? "trim" : undefined, 8);
  }
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI * i) / 3;
    const [y, z, l] = [ro * Math.cos(a), ro * Math.sin(a), 0.12 * w];
    box(1.25 * y - l, 1.25 * y + l, 1.25 * z - l, 1.25 * z + l, 0, T - lip, undefined, [-0.42 * y, -0.42 * z]);
    can(1.25 * y, 1.25 * z, 0, 0.35, 0.26 * w, 0.2 * w, "trim", 8);
  }
  can(0, 0, 0.02, 0.62 * T, 0.95 * w, 0.05 * w, "dark", 24);
}
