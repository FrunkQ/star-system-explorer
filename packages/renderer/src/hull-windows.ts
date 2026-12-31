// Windows in the decks a crew lives on, where its parts draw none of their own, so that a ship with its lights on shows
// it is lived in (Alex, 31 Dec 2026: "we need a default feature of all ships have indoor lights"). Nothing is placed by
// hand: each deck has a row down both sides, in runs of a few, wherever the skin is open to space and flat enough to
// take a pane. What is behind them is rooms.ts; how many of those are lit is the running lights' one setting.
import { Box3, BufferAttribute, BufferGeometry, Matrix3, Matrix4, Vector3 } from "three";
import { keyedShare } from "../../ui-contract/src/index.ts";
import { nameCarrier, paneUVs, partShapes, ROOM_M, type ShapePiece } from "./builder-shapes.ts";
import { formOf } from "./part-form.ts";
import { indoorLights } from "./running-lights.ts";
import type { BuildRecipe, PlacedPart } from "./ship-build.ts";

// The picture's own numbers (fudge register, IL1-indoor-lights).
/** Floor to floor, and from one window to the next, m. */
const DECK_M = 2.8;
const EVERY_M = 1.6;
/** A pane, m, and the frame round it. */
const [WIDE_M, HIGH_M, FRAME_M] = [0.95, 0.6, 0.09];
/** The most decks, and places along a deck, one part is given: past that they stand further apart. */
const [DECKS, PLACES] = [10, 40];
/** The share of places in a row with no window: a store, a duct, a bulkhead. */
const BLANK = 0.2;
/** A part smaller than this across has no room for them. */
const LEAST_M = 1.4;
/** How far the skin may stand off a pane's own plane at its two sides, m. */
const BENT_M = 0.06;

/** A window: the part it is in, its middle on the skin, and the ways out, along and up, in the build's frame. */
export interface HullWindow {
  key: string;
  at: Vector3;
  out: Vector3;
  along: Vector3;
  up: Vector3;
}

/** Whether a build is given any: not one with no lights, nor a real craft, which is drawn with what it had and no more. */
export const windowed = (recipe: Pick<BuildRecipe, "running_lights" | "looks">): boolean => indoorLights(recipe) > 0 && recipe.looks?.livery?.fittings !== false;

/**
 * What is met looking straight in at a part from either side, at each of a grid of places. Every look is along the same
 * line, so each face of the ship is asked once which of them it covers, and none is searched for.
 */
function skyline(body: readonly { key: string; g: BufferGeometry }[], key: string, into: Matrix4, xs: readonly number[], zs: readonly number[], reach: number) {
  type Met = { y: number; n: Vector3 };
  const cells = 2 * zs.length * xs.length;
  /** The part's own skin furthest out, and how far out anything at all stands. */
  const skin: (Met | undefined)[] = new Array(cells);
  const over = new Float64Array(cells).fill(-Infinity);
  const [lo, hi, box, e, f] = [xs[0]!, xs[xs.length - 1]!, new Box3(), new Vector3(), new Vector3()];
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  for (const { key: of, g } of body) {
    g.computeBoundingBox();
    box.copy(g.boundingBox!).applyMatrix4(into);
    if (box.max.x < lo || box.min.x > hi || box.max.z < zs[0]! || box.min.z > zs[zs.length - 1]!) continue;
    const at = g.attributes["position"]!;
    const n = g.index?.count ?? at.count;
    for (let i = 0; i + 2 < n; i += 3) {
      [a, b, c].forEach((v, k) => v.fromBufferAttribute(at, g.index ? g.index.getX(i + k) : i + k).applyMatrix4(into));
      const [x0, x1, z0, z1] = [Math.min(a.x, b.x, c.x), Math.max(a.x, b.x, c.x), Math.min(a.z, b.z, c.z), Math.max(a.z, b.z, c.z)];
      if (x1 < lo || x0 > hi) continue;
      const area = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z);
      if (Math.abs(area) < 1e-9) continue;
      for (let r = 0; r < zs.length; r++) {
        const z = zs[r]!;
        if (z < z0 || z > z1) continue;
        for (let j = 0; j < xs.length; j++) {
          const x = xs[j]!;
          if (x < x0 || x > x1) continue;
          const v = ((x - a.x) * (c.z - a.z) - (c.x - a.x) * (z - a.z)) / area;
          const w = ((b.x - a.x) * (z - a.z) - (x - a.x) * (b.z - a.z)) / area;
          if (v < -1e-6 || w < -1e-6 || v + w > 1 + 1e-6) continue;
          const y = a.y + v * (b.y - a.y) + w * (c.y - a.y);
          for (const side of [1, -1]) {
            const [cell, far] = [(side > 0 ? 0 : cells / 2) + r * xs.length + j, side * y];
            if (far > reach) continue;
            if (far > over[cell]!) over[cell] = far;
            if (of !== key || far <= (skin[cell]?.y ?? -Infinity)) continue;
            const out = e.subVectors(b, a).cross(f.subVectors(c, a)).normalize().clone();
            skin[cell] = { y: far, n: side * out.y < 0 ? out.negate() : out };
          }
        }
      }
    }
  }
  return (side: 1 | -1, r: number, j: number) => {
    const cell = (side > 0 ? 0 : cells / 2) + r * xs.length + j;
    const s = skin[cell];
    return s ? { at: new Vector3(xs[j]!, side * s.y, zs[r]!), n: s.n, open: over[cell]! <= s.y + 1e-3 } : null;
  };
}

const made = new WeakMap<readonly PlacedPart[], HullWindow[]>();

/** Where the windows are. Worked out once for a placed build. */
export function hullWindows(placed: readonly PlacedPart[]): HullWindow[] {
  const had = made.get(placed);
  if (had) return had;
  const out: HullWindow[] = [];
  made.set(placed, out);
  const lived = placed.filter((q) => q.part.kind === "habitat" && !q.built.unlit && q.part.shape.look !== "room" && !formOf(q.part) && q.part.shape.radius_m >= LEAST_M);
  if (!lived.length) return out;
  const own = new Set<string>();
  const body = placed.flatMap((q) => {
    const pieces = partShapes(q, lived.includes(q) ? 40 : 12);
    if (pieces.some((p) => p.finish === "window")) own.add(q.key);
    return pieces.map(({ geometry: g }) => ({ key: q.key, g }));
  });
  const host = nameCarrier(placed);
  for (const q of lived) {
    // A plain can no wider than one deck has its two rows of ports already, and so has a cockpit its glass.
    const { length_m: L, radius_m: R, solids } = q.part.shape;
    const decks = Math.max(1, Math.min(DECKS, Math.floor((1.7 * R) / DECK_M)));
    if (own.has(q.key) && (solids || q.part.shape.look === "capsule" || decks < 2)) continue;
    const m = new Matrix3().set(...((q.m ?? [1, 0, 0, 0, 1, 0, 0, 0, 1]) as [number, number, number, number, number, number, number, number, number])).transpose();
    const c = q.c ?? [q.x0 + L / 2, q.y, q.z];
    const put = (x: number, y: number, z: number) => new Vector3(x, y, z).applyMatrix3(m).add(new Vector3(...c));
    const turned = (x: number, y: number, z: number) => new Vector3(x, y, z).applyMatrix3(m).normalize();
    const places = Math.min(PLACES, Math.floor((L - 0.6) / EVERY_M));
    if (places < 1) continue;
    const floors = Math.max(DECK_M, (1.7 * R) / decks);
    const rows = Array.from({ length: decks }, (_, d) => ({ d, z: (d - (decks - 1) / 2) * floors + (decks === 1 ? 0.25 * R : 0) }))
      // Its name has the side to itself, and so have the ports a plain can has.
      .filter(({ z }) => !(host === q && z < -0.05 * R && z > -0.6 * R) && !(own.has(q.key) && Math.abs(z - 0.25 * R) < 1));
    // Three looks at each place: its middle and its two sides.
    const xs = Array.from({ length: places }, (_, i) => ((i + 0.5) / places - 0.5) * (L - 0.6)).flatMap((x) => [x - WIDE_M / 2, x, x + WIDE_M / 2]);
    const seen = skyline(body, q.key, new Matrix4().makeBasis(turned(1, 0, 0), turned(0, 1, 0), turned(0, 0, 1)).setPosition(...(c as [number, number, number])).invert(), xs, rows.map((r) => r.z), 2 * R + 60);
    rows.forEach(({ d }, r) => {
      for (const side of [1, -1] as const)
        for (let i = 0; i < places; i++) {
          if (keyedShare(`window/${q.key}/${d}/${side}/${Math.floor(i / 2)}`) < BLANK) continue;
          const [before, mid, after] = [0, 1, 2].map((k) => seen(side, r, 3 * i + k));
          // Open to space here, the skin facing out, and its two sides near enough in one plane with its middle.
          if (!mid?.open || !before || !after || side * mid.n.y < 0.5) continue;
          if ([before, after].some((s) => Math.abs(s.at.clone().sub(mid.at).dot(mid.n)) >= BENT_M)) continue;
          const face = turned(mid.n.x, mid.n.y, mid.n.z);
          const along = turned(1, 0, 0);
          along.addScaledVector(face, -along.dot(face)).normalize();
          const up = new Vector3().crossVectors(face, along);
          if (up.dot(turned(0, 0, 1)) < 0) up.negate();
          out.push({ key: q.key, at: put(mid.at.x, mid.at.y, mid.at.z), out: face, along, up });
        }
    });
  }
  for (const b of body) b.g.dispose();
  return out;
}

/** A part's pieces with the lights on: a form's dark glass, which its maker gave it, looks into rooms as any window does. */
export const lookedInto = (pieces: readonly ShapePiece[]): ShapePiece[] => pieces.map((p) => (p.pane ? { geometry: paneUVs(p.geometry), finish: "window" } : p));

/** An outline with its corners cut, from the middle. */
const outline = (w: number, h: number): [number, number][] => {
  const [a, b, k] = [w / 2, h / 2, Math.min(w, h) * 0.24];
  return [[a - k, -b], [a, -b + k], [a, b - k], [a - k, b], [k - a, b], [-a, b - k], [-a, k - b], [k - a, -b]];
};

/** The windows as pieces of the parts they are in: panes that look into rooms, and the frames round them. */
export function windowPieces(windows: readonly HullWindow[]): Map<string, ShapePiece[]> {
  const by = new Map<string, HullWindow[]>();
  for (const w of windows) by.set(w.key, [...(by.get(w.key) ?? []), w]);
  const [inner, outer] = [outline(WIDE_M, HIGH_M), outline(WIDE_M + 2 * FRAME_M, HIGH_M + 2 * FRAME_M)];
  // A flat pane stands clear of the skin's own bulge.
  const [glass, lip] = [0.05, 0.08];
  return new Map([...by].map(([key, list]) => {
    const pane = { p: [] as number[], n: [] as number[], uv: [] as number[], t: [] as number[] };
    const frame = { p: [] as number[], n: [] as number[], uv: [] as number[] };
    list.forEach((w, room) => {
      const at = (x: number, y: number, off: number) => w.at.clone().addScaledVector(w.along, x).addScaledVector(w.up, y).addScaledVector(w.out, off);
      // Faces go round as seen from outside.
      const flip = new Vector3().crossVectors(w.along, w.up).dot(w.out) < 0;
      const face = (to: { p: number[]; n: number[]; uv: number[] }, three: [Vector3, number, number][], n: Vector3) => {
        for (const [v, a, b] of flip ? [three[0]!, three[2]!, three[1]!] : three) to.p.push(v.x, v.y, v.z), to.n.push(n.x, n.y, n.z), to.uv.push(a, b);
      };
      const n = inner.length;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const [[ax, ay], [bx, by]] = [inner[i]!, inner[j]!];
        const [[cx, cy], [dx, dy]] = [outer[i]!, outer[j]!];
        const uv = (x: number, y: number): [number, number] => [(room + 0.5) * ROOM_M + x, 0.5 * ROOM_M + y];
        face(pane, [[at(0, 0, glass), ...uv(0, 0)], [at(ax, ay, glass), ...uv(ax, ay)], [at(bx, by, glass), ...uv(bx, by)]], w.out);
        for (let k = 0; k < 3; k++) pane.t.push(w.along.x, w.along.y, w.along.z, 1);
        const quad = (a: [number, number, number], b: typeof a, c: typeof a, d: typeof a, m: Vector3) => {
          const [p, q, r, s] = [a, b, c, d].map((v): [Vector3, number, number] => [at(...v), v[0], v[1]]) as [[Vector3, number, number], [Vector3, number, number], [Vector3, number, number], [Vector3, number, number]];
          face(frame, [p, q, r], m), face(frame, [p, r, s], m);
        };
        quad([ax, ay, lip], [cx, cy, lip], [dx, dy, lip], [bx, by, lip], w.out);
        const away = w.along.clone().multiplyScalar(cy === dy ? 0 : dy - cy).addScaledVector(w.up, cx - dx).normalize();
        quad([cx, cy, lip], [cx, cy, -0.12], [dx, dy, -0.12], [dx, dy, lip], away);
      }
    });
    const geometry = (o: { p: number[]; n: number[]; uv: number[]; t?: number[] }) => {
      const g = new BufferGeometry();
      for (const [name, v, k] of [["position", o.p, 3], ["normal", o.n, 3], ["uv", o.uv, 2], ...(o.t ? ([["tangent", o.t, 4]] as const) : [])] as const) g.setAttribute(name, new BufferAttribute(new Float32Array(v), k));
      g.userData.metres = true;
      return g;
    };
    return [key, [{ geometry: geometry(pane), finish: "window" as const }, { geometry: geometry(frame), finish: "spine" as const }]];
  }));
}
