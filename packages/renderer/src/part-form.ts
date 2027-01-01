// A part's own shape as data: `sse.form/1` (the Yard design 10.2, first cut), held in a part's `form`. Up to eight bodies,
// each of one family (a hull of stations, a panel, a lattice of rods, a ring, a dish), and up to eight details, which are
// rules on a body's skin (painted bands, ribs, windows, lettering, patches). Any body may be mirrored and arrayed. A few dozen
// numbers in, triangles out at the detail the view asks for; the surfaces are the material library's, named by id.
//
// Metres, in the part's own frame as its `points` are: x from its stern end (0) to its nose end, y across, z up. Clocks
// are degrees from +z towards +y. A form says the size it was drawn at (`size`), and is stretched with its part.
// Looks only: nothing that works out a figure reads a form.
import { BufferAttribute, BufferGeometry, Matrix4, Quaternion, ShapeUtils, Vector2, Vector3 } from "three";
import { glyph, GLYPH_WIDE } from "./block-letters.ts";

export const FORM_FORMAT = "sse.form/1";
export const FORM_LIMITS = { bodies: 8, details: 8, stations: 24, outline: 24, rods: 32, arrays: 2, copies: 64, copies_in_all: 256, patches: 24 } as const;

type V3 = [number, number, number];

/** What a surface is made of: a library material, and a colour (#rrggbb) in place of the material's own. */
export interface Cover {
  material?: string;
  colour?: string;
  /** It is a window's glass. */
  pane?: boolean;
}

/** One cut across a hull. */
export interface Station {
  x: number;
  /** Half its size: one number, or across and up. */
  r: number | [number, number];
  /** How squared off, 0 (round) to 1 (a box); two numbers: its upper half and its lower. */
  square?: number | [number, number];
  /** Its middle, off the body's line. */
  off?: [number, number];
  /** An edge runs round it here (true), or the skin runs on smoothly (false). Not said: an edge where the outline turns by more than 25 degrees. */
  hard?: boolean;
}

export interface Repeat {
  n: number;
  /** Turned this much each time about `about` (default the body's own x at the part's axis)... */
  step_deg?: number;
  about?: V3;
  /** ...through this point (default the origin)... */
  through?: V3;
  /** ...and moved this much. */
  step?: V3;
}

export interface FormBody extends Cover {
  family: "hull" | "panel" | "lattice" | "ring" | "dish";
  /** Where its own origin sits, which way its x points and how far it is turned about it. */
  at?: V3;
  aim?: V3;
  roll_deg?: number;
  /** Drawn again on the other side of the plane across this axis. */
  mirror?: "y" | "z";
  array?: Repeat[];

  /** Hull: its stations, stern to nose. */
  stations?: Station[];
  /** Hull: this many flat sides, corners at the stations' size (0: round). */
  sides?: number;
  /** Hull: its own section in place of a round one, corners as shares of the stations' size, going round by the clock. */
  outline?: [number, number][];
  /** Hull: the skin curves through its stations (true) or runs straight between them. */
  curved?: boolean;
  /** Hull, ring: only this much of the way round, degrees. */
  clock?: [number, number];
  /** Hull: what closes its stern and its nose: a material, or "open". Not said: its own material. */
  ends?: [string | null, string | null];

  /** Panel: `outline` in metres in its x and y, this thick; `back` covers its other face. */
  thick_m?: number;
  back?: Cover;

  /** Lattice: rods from point to point, `rod_m` half thick unless a rod says its own. */
  rods?: [V3, V3, number?][];
  /** Lattice: a truss from one point to another, `r` out to its spars, with this many of them and a bay every `bay_m`. */
  truss?: { from: V3; to: V3; r: number; sides?: number; bay_m: number };
  rod_m?: number;

  /** Ring, dish: how far out; ring: half its tube along and out; dish: how deep. */
  r?: number;
  tube?: [number, number];
  depth?: number;
}

export type FormDetail = Cover & { on: number; n?: number; step_deg?: number; step_m?: number } & (
    | { kind: "band"; from: number; to: number; clock?: [number, number] }
    | { kind: "rib"; from: number; to: number; high_m: number; wide_m: number; /** Along the hull, spaced round it, in place of rings spaced along it. */ along?: boolean; clock?: [number, number] }
    | { kind: "window"; at: [number, number]; wide_m: number; high_m: number; round?: boolean; frame_m?: number }
    | { kind: "letters"; at: [number, number]; text: string; high_m: number; /** Which way it reads: 0 to the nose, 90 round by the clock. */ run_deg?: number; /** One letter under another. */ stacked?: boolean }
    | { kind: "patches"; at: [number, number]; run_deg?: number; list: { box: [number, number, number, number]; colour: string }[] }
  );

export interface PartForm {
  format: typeof FORM_FORMAT;
  size: { length_m: number; radius_m: number };
  /** A wing: x forward, y out from what it is on, and z the ship's own up on whichever side it stands. Not said: turned to its place round the hull, z out. */
  flat?: boolean;
  bodies: FormBody[];
  details?: FormDetail[];
  why?: string;
}

/** A piece of a form: its geometry in the part's frame, `uv` in metres on its surface. */
export interface FormPiece extends Cover {
  geometry: BufferGeometry;
}

// --- The check ---------------------------------------------------------------------------------------------------------

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 1e7;
const nums = (v: unknown, n: number) => Array.isArray(v) && v.length === n && v.every(num);
const hex = (v: unknown) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
const id = (v: unknown) => typeof v === "string" && /^[a-z0-9][a-z0-9.-]{0,63}$/.test(v);
const COVER = ["material", "colour"];
const PLACED = ["family", "at", "aim", "roll_deg", "mirror", "array", ...COVER];
const BODY: Record<FormBody["family"], string[]> = {
  hull: ["stations", "sides", "outline", "curved", "clock", "ends"],
  panel: ["outline", "thick_m", "back"],
  lattice: ["rods", "truss", "rod_m"],
  ring: ["r", "tube", "clock"],
  dish: ["r", "depth", "back"],
};
const DETAIL: Record<FormDetail["kind"], string[]> = {
  band: ["from", "to", "clock"],
  rib: ["from", "to", "high_m", "wide_m", "along", "clock"],
  window: ["at", "wide_m", "high_m", "round", "frame_m"],
  letters: ["at", "text", "high_m", "run_deg", "stacked"],
  patches: ["at", "run_deg", "list"],
};
const ON = ["kind", "on", "n", "step_deg", "step_m", ...COVER];

/** The format check (shared cases: tests/formats/sse.form-1.json): the reasons a form is refused, or none. */
export function checkForm(f: unknown): string[] {
  if (!f || typeof f !== "object" || Array.isArray(f)) return ["a form must be an object"];
  const t = f as Record<string, unknown>;
  const why: string[] = [];
  const known = (o: Record<string, unknown>, names: readonly string[], at: string) => {
    for (const k of Object.keys(o)) if (!names.includes(k)) why.push(`${at}unknown field "${k}"`);
  };
  const need = (ok: boolean, say: string) => void (ok || why.push(say));
  const cover = (o: Record<string, unknown>, at: string) => {
    need(o.material === undefined || id(o.material), `${at}material must be a library material's id`);
    need(o.colour === undefined || hex(o.colour), `${at}colour must be #rrggbb`);
  };
  known(t, ["format", "size", "flat", "bodies", "details", "why"], "");
  need(t.flat === undefined || typeof t.flat === "boolean", "flat must be true or false");
  need(t.format === FORM_FORMAT, `format must be "${FORM_FORMAT}"`);
  const size = t.size as { length_m?: unknown; radius_m?: unknown } | undefined;
  need(!!size && num(size.length_m) && size.length_m > 0 && num(size.radius_m) && size.radius_m > 0, "size must give length_m and radius_m, above 0");
  if (!Array.isArray(t.bodies) || !t.bodies.length || t.bodies.length > FORM_LIMITS.bodies) return [...why, `bodies must be a list of 1 to ${FORM_LIMITS.bodies}`];
  t.bodies.forEach((b: Record<string, unknown>, i) => {
    const at = `body ${i + 1}: `;
    const own = b && BODY[b.family as FormBody["family"]];
    if (!own) return void why.push(`${at}family must be one of ${Object.keys(BODY).join(", ")}`);
    known(b, [...PLACED, ...own], at);
    cover(b, at);
    need(b.at === undefined || nums(b.at, 3), `${at}at must be three numbers`);
    need(b.aim === undefined || (nums(b.aim, 3) && (b.aim as V3).some((v) => v !== 0)), `${at}aim must be three numbers, not all 0`);
    need(b.roll_deg === undefined || num(b.roll_deg), `${at}roll_deg must be a number`);
    need(b.mirror === undefined || b.mirror === "y" || b.mirror === "z", `${at}mirror must be "y" or "z"`);
    need(b.clock === undefined || (nums(b.clock, 2) && (b.clock as number[])[1]! > (b.clock as number[])[0]!), `${at}clock must be two angles, the smaller first`);
    if (b.array !== undefined) {
      const a = b.array as Repeat[];
      if (Array.isArray(a)) need(a.reduce((n, r) => n * (r?.n ?? 1), b.mirror ? 2 : 1) <= FORM_LIMITS.copies_in_all, `${at}array: at most ${FORM_LIMITS.copies_in_all} copies in all`);
      if (!Array.isArray(a) || a.length > FORM_LIMITS.arrays) why.push(`${at}array must be a list of at most ${FORM_LIMITS.arrays}`);
      else
        for (const r of a) {
          known(r as unknown as Record<string, unknown>, ["n", "step_deg", "about", "through", "step"], `${at}array: `);
          need(Number.isInteger(r.n) && r.n >= 1 && r.n <= FORM_LIMITS.copies, `${at}array: n must be a whole number from 1 to ${FORM_LIMITS.copies}`);
          for (const k of ["about", "through", "step"] as const) need(r[k] === undefined || nums(r[k], 3), `${at}array: ${k} must be three numbers`);
          need(r.step_deg === undefined || num(r.step_deg), `${at}array: step_deg must be a number`);
        }
    }
    if (b.family === "hull") {
      const s = b.stations as Station[];
      if (!Array.isArray(s) || s.length < 2 || s.length > FORM_LIMITS.stations) why.push(`${at}stations must be a list of 2 to ${FORM_LIMITS.stations}`);
      else
        s.forEach((q, j) => {
          known(q as unknown as Record<string, unknown>, ["x", "r", "square", "off", "hard"], `${at}station ${j + 1}: `);
          need(num(q.x) && (!j || q.x >= s[j - 1]!.x), `${at}station ${j + 1}: x must be a number, not less than the one before`);
          need((num(q.r) && q.r >= 0) || (nums(q.r, 2) && (q.r as number[]).every((v) => v >= 0)), `${at}station ${j + 1}: r must be one or two sizes, not below 0`);
          const sq = Array.isArray(q.square) ? q.square : [q.square ?? 0];
          need(sq.length <= 2 && sq.every((v) => num(v) && v >= 0 && v <= 1), `${at}station ${j + 1}: square must be from 0 to 1`);
          need(q.off === undefined || nums(q.off, 2), `${at}station ${j + 1}: off must be two numbers`);
        });
      need(b.sides === undefined || (Number.isInteger(b.sides) && ((b.sides as number) === 0 || ((b.sides as number) >= 3 && (b.sides as number) <= 64))), `${at}sides must be 0, or from 3 to 64`);
      need(b.ends === undefined || (Array.isArray(b.ends) && b.ends.length === 2 && b.ends.every((e) => e === null || id(e))), `${at}ends must be two materials, "open" or null`);
    }
    if (b.family === "panel" || (b.family === "hull" && b.outline !== undefined))
      need(Array.isArray(b.outline) && b.outline.length >= 3 && b.outline.length <= FORM_LIMITS.outline && b.outline.every((p) => nums(p, 2)), `${at}outline must be 3 to ${FORM_LIMITS.outline} points`);
    if (b.family === "panel") need(num(b.thick_m) && b.thick_m > 0, `${at}thick_m must be above 0`);
    if (b.back !== undefined) cover(b.back as Record<string, unknown>, `${at}back: `);
    if (b.family === "lattice") {
      need(b.rods !== undefined || b.truss !== undefined, `${at}a lattice needs rods or a truss`);
      need(num(b.rod_m) && b.rod_m > 0, `${at}rod_m must be above 0`);
      need(b.rods === undefined || (Array.isArray(b.rods) && b.rods.length <= FORM_LIMITS.rods && b.rods.every((r) => Array.isArray(r) && nums(r[0], 3) && nums(r[1], 3) && (r[2] === undefined || (num(r[2]) && r[2] > 0)))), `${at}rods must be at most ${FORM_LIMITS.rods} pairs of points`);
      const u = b.truss as FormBody["truss"];
      need(!u || (nums(u.from, 3) && nums(u.to, 3) && num(u.r) && num(u.bay_m) && u.bay_m > 0), `${at}truss must give from, to, r and bay_m`);
    }
    if (b.family === "ring" || b.family === "dish") need(num(b.r) && b.r > 0, `${at}r must be above 0`);
    if (b.family === "ring") need(nums(b.tube, 2), `${at}tube must be two sizes`);
    if (b.family === "dish") need(num(b.depth), `${at}depth must be a number`);
  });
  const bodies = t.bodies as FormBody[];
  if (t.details !== undefined) {
    if (!Array.isArray(t.details) || t.details.length > FORM_LIMITS.details) why.push(`details must be a list of at most ${FORM_LIMITS.details}`);
    else
      t.details.forEach((d: Record<string, unknown>, i) => {
        const at = `detail ${i + 1}: `;
        const own = d && DETAIL[d.kind as FormDetail["kind"]];
        if (!own) return void why.push(`${at}kind must be one of ${Object.keys(DETAIL).join(", ")}`);
        known(d, [...ON, ...own], at);
        cover(d, at);
        need(Number.isInteger(d.on) && bodies[d.on as number]?.family === "hull", `${at}on must be the place of a hull in bodies, from 0`);
        need(d.n === undefined || (Number.isInteger(d.n) && (d.n as number) >= 1 && (d.n as number) <= 400), `${at}n must be from 1 to 400`);
        for (const k of ["step_deg", "step_m", "run_deg", "frame_m"]) need(d[k] === undefined || num(d[k]), `${at}${k} must be a number`);
        if (own.includes("from")) need(num(d.from) && num(d.to) && d.to > d.from, `${at}from must be less than to`);
        for (const k of ["high_m", "wide_m"]) if (own.includes(k)) need(num(d[k]) && (d[k] as number) > 0, `${at}${k} must be above 0`);
        if (own.includes("at")) need(nums(d.at, 2), `${at}at must be a place along and a clock`);
        need(d.clock === undefined || nums(d.clock, 2), `${at}clock must be two angles`);
        if (d.kind === "letters") need(typeof d.text === "string" && d.text.length > 0 && d.text.length <= 40, `${at}text must be 1 to 40 letters`);
        if (d.kind === "patches") need(Array.isArray(d.list) && d.list.length <= FORM_LIMITS.patches && d.list.every((p) => nums(p?.box, 4) && hex(p?.colour)), `${at}list must be at most ${FORM_LIMITS.patches} boxes, each with a colour`);
      });
  }
  return why;
}

const checked = new WeakMap<object, PartForm | null>();
/** A part's form, when it has one that reads; null: the part is drawn as its kind is. */
export function formOf(part: { form?: unknown }): PartForm | null {
  const f = part.form;
  if (!f || typeof f !== "object" || (f as { format?: unknown }).format !== FORM_FORMAT) return null;
  if (!checked.has(f)) checked.set(f, checkForm(f).length ? null : (f as PartForm));
  return checked.get(f)!;
}

// --- The mesher --------------------------------------------------------------------------------------------------------

const RAD = Math.PI / 180;
/** An outline turning by more than this has an edge there. */
const EDGE = Math.cos(25 * RAD);
/** How far lettering and patches stand off the skin, as a share of the hull's radius. */
const OFF_SKIN = 0.003;

/** Triangles being gathered for one cover. */
class Soup {
  p: number[] = [];
  n: number[] = [];
  t: number[] = [];
  put(p: Vector3, n: Vector3, u: number, v: number): void {
    this.p.push(p.x, p.y, p.z);
    this.n.push(n.x, n.y, n.z);
    this.t.push(u, v);
  }
  /** A four-sided face, its corners in turn, facing the way its normals do. */
  quad(c: readonly [Vector3, Vector3, number, number][]): void {
    const face = c[1]![0].clone().sub(c[0]![0]).cross(c[2]![0].clone().sub(c[0]![0]));
    if (face.lengthSq() < 1e-18) face.copy(c[2]![0]).sub(c[0]![0]).cross(c[3]![0].clone().sub(c[0]![0]));
    const out = c[0]![1].clone().add(c[2]![1]);
    for (const i of face.dot(out) >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) this.put(...c[i]!);
  }
  tri(a: Vector3, b: Vector3, c: Vector3, n: Vector3, uv: (p: Vector3) => [number, number]): void {
    const turned = b.clone().sub(a).cross(c.clone().sub(a)).dot(n) < 0;
    for (const p of turned ? [a, c, b] : [a, b, c]) this.put(p, n, ...uv(p));
  }
  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute("normal", new BufferAttribute(new Float32Array(this.n), 3));
    g.setAttribute("uv", new BufferAttribute(new Float32Array(this.t), 2));
    g.userData.metres = true;
    return g;
  }
}

class Soups {
  readonly by = new Map<string, { cover: Cover; soup: Soup }>();
  of(c: Cover): Soup {
    const cover: Cover = { ...(c.material ? { material: c.material } : {}), ...(c.colour ? { colour: c.colour } : {}), ...(c.pane ? { pane: true } : {}) };
    const k = `${cover.material ?? ""}|${cover.colour ?? ""}${c.pane ? "|pane" : ""}`;
    let had = this.by.get(k);
    if (!had) this.by.set(k, (had = { cover, soup: new Soup() }));
    return had.soup;
  }
}

/** A cut across a hull, worked out. */
interface Cut {
  x: number;
  ry: number;
  rz: number;
  up: number;
  down: number;
  oy: number;
  oz: number;
  hard: boolean | undefined;
}
const cutOf = (s: Station): Cut => {
  const [ry, rz] = Array.isArray(s.r) ? s.r : [s.r, s.r];
  const [up, down] = Array.isArray(s.square) ? s.square : [s.square ?? 0, s.square ?? 0];
  return { x: s.x, ry, rz, up, down, oy: s.off?.[0] ?? 0, oz: s.off?.[1] ?? 0, hard: s.hard };
};
const FIELDS = ["x", "ry", "rz", "up", "down", "oy", "oz"] as const;
const between = (a: Cut, b: Cut, t: number): Cut => {
  const c = { ...a, hard: false };
  for (const k of FIELDS) c[k] = a[k] + (b[k] - a[k]) * t;
  return c;
};

/** A curve through the cuts that never overshoots them (Fritsch and Carlson 1980), broken at each hard one. */
function curve(cuts: Cut[]): Cut[] {
  const out: Cut[] = [cuts[0]!];
  const slope = (k: (typeof FIELDS)[number], i: number) => (cuts[i + 1]![k] - cuts[i]![k]) / Math.max(1e-9, cuts[i + 1]!.x - cuts[i]!.x);
  const at = (k: (typeof FIELDS)[number], i: number, side: number): number => {
    const [a, b] = [i > 0 ? slope(k, i - 1) : null, i < cuts.length - 1 ? slope(k, i) : null];
    if (a === null || b === null || cuts[i]!.hard) return (side < 0 ? a : b) ?? a ?? b ?? 0;
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  for (let i = 0; i + 1 < cuts.length; i++) {
    const [a, b] = [cuts[i]!, cuts[i + 1]!];
    const h = b.x - a.x;
    const steps = h > 1e-6 ? 5 : 1;
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const c: Cut = { ...a, hard: false, x: a.x + h * t };
      for (const k of FIELDS) {
        if (k === "x") continue;
        const [m0, m1] = [at(k, i, 1) * h, at(k, i + 1, -1) * h];
        c[k] = (2 * t ** 3 - 3 * t ** 2 + 1) * a[k] + (t ** 3 - 2 * t ** 2 + t) * m0 + (3 * t ** 2 - 2 * t ** 3) * b[k] + (t ** 3 - t ** 2) * m1;
      }
      out.push(c);
    }
    out.push(b);
  }
  return out;
}

/** A hull's skin: a place on it from how far along and round, with its normal. */
class Skin {
  readonly cuts: Cut[];
  readonly corners: number[] | null;
  readonly wide: number;
  readonly b: FormBody;
  constructor(b: FormBody) {
    this.b = b;
    const raw = b.stations!.map(cutOf);
    this.cuts = b.curved ? curve(raw) : raw;
    this.wide = Math.max(...this.cuts.map((c) => Math.max(c.ry, c.rz)));
    const o = b.outline;
    this.corners = o ? o.map(([y, z]) => ((Math.atan2(y, z) / RAD) + 360) % 360) : b.sides ? Array.from({ length: b.sides }, (_, i) => (i * 360) / b.sides!) : null;
  }
  /** The section at a clock, as shares of the cut's size. */
  private section(c: Cut, deg: number): [number, number] {
    const [s, k] = [Math.sin(deg * RAD), Math.cos(deg * RAD)];
    if (this.corners) {
      const o = this.b.outline;
      const n = this.corners.length;
      const at = (i: number): [number, number] => (o ? o[i]! : [Math.sin(this.corners![i]! * RAD), Math.cos(this.corners![i]! * RAD)]);
      const d = ((deg % 360) + 360) % 360;
      for (let i = 0; i < n; i++) {
        const [c0, c1] = [this.corners[i]!, this.corners[(i + 1) % n]!];
        const wide = (((c1 - c0) % 360) + 360) % 360 || 360;
        const into = (((d - c0) % 360) + 360) % 360;
        if (into <= wide + 1e-9) {
          const [[y0, z0], [y1, z1]] = [at(i), at((i + 1) % n)];
          // Where the way out at this clock meets the side.
          const den = s * (z1 - z0) - k * (y1 - y0);
          const t = Math.abs(den) < 1e-12 ? 0 : (k * y0 - s * z0) / den;
          return [y0 + (y1 - y0) * t, z0 + (z1 - z0) * t];
        }
      }
    }
    const sq = k >= 0 ? c.up : c.down;
    if (sq <= 0) return [s, k];
    const e = 2 / Math.max(0.02, 1 - sq);
    const rho = (Math.abs(s) ** e + Math.abs(k) ** e) ** (-1 / e);
    return [s * rho, k * rho];
  }
  point(c: Cut, deg: number): Vector3 {
    const [y, z] = this.section(c, deg);
    return new Vector3(c.x, c.oy + c.ry * y, c.oz + c.rz * z);
  }
  at(x: number): Cut {
    const cs = this.cuts;
    if (x <= cs[0]!.x) return cs[0]!;
    for (let i = 1; i < cs.length; i++) if (x <= cs[i]!.x) return cs[i]!.x > cs[i - 1]!.x ? between(cs[i - 1]!, cs[i]!, (x - cs[i - 1]!.x) / (cs[i]!.x - cs[i - 1]!.x)) : cs[i]!;
    return cs.at(-1)!;
  }
  /** Out of the skin at a place, for what stands on it. */
  frame(x: number, deg: number): { p: Vector3; n: Vector3; round: Vector3; along: Vector3; r: number } {
    const [x0, x1] = [this.cuts[0]!.x, this.cuts.at(-1)!.x];
    const e = (x1 - x0) * 1e-3;
    const [a, b] = [this.at(Math.max(x0, x - e)), this.at(Math.min(x1, x + e))];
    const p = this.point(this.at(x), deg);
    const along = this.point(b, deg).sub(this.point(a, deg)).normalize();
    const around = this.point(this.at(x), deg + 0.5).sub(this.point(this.at(x), deg - 0.5));
    const r = around.length() / RAD;
    around.normalize();
    // Clocks go from +z to +y: round then along points in, so along then round is taken the other way.
    const n = around.clone().cross(along).normalize();
    const c = this.at(x);
    if (n.dot(new Vector3(0, p.y - c.oy, p.z - c.oz)) < 0) n.negate();
    return { p, n, round: around, along, r };
  }
}

type Zone = { from: number; to: number; clock: [number, number] | null; cover: Cover };

function hull(b: FormBody, details: readonly FormDetail[], seg: number, out: Soups): void {
  const skin = new Skin(b);
  const zones: Zone[] = [];
  for (const d of details)
    if (d.kind === "band")
      for (let i = 0; i < (d.n ?? 1); i++) {
        const [dx, dc] = [i * (d.step_m ?? 0), i * (d.step_deg ?? 0)];
        zones.push({ from: d.from + dx, to: d.to + dx, clock: d.clock ? [d.clock[0] + dc, d.clock[1] + dc] : null, cover: { ...(d.material ?? b.material ? { material: d.material ?? b.material! } : {}), ...(d.colour ? { colour: d.colour } : {}) } });
      }
  // The cuts, with one more at each edge of a band.
  let cuts = [...skin.cuts];
  for (const x of zones.flatMap((z) => [z.from, z.to])) {
    const i = cuts.findIndex((c, j) => j > 0 && x > cuts[j - 1]!.x + 1e-6 && x < c.x - 1e-6);
    if (i > 0) cuts = [...cuts.slice(0, i), between(cuts[i - 1]!, cuts[i]!, (x - cuts[i - 1]!.x) / (cuts[i]!.x - cuts[i - 1]!.x)), ...cuts.slice(i)];
  }
  // The clocks: even, or its corners, with one more at each edge of a band.
  const [c0, c1] = b.clock ?? [0, 360];
  const clocks = new Set<number>([c0, c1]);
  const n = Math.max(1, Math.round((seg * (c1 - c0)) / 360));
  if (skin.corners) for (const c of skin.corners) for (const w of [-360, 0, 360]) if (c + w > c0 + 1e-6 && c + w < c1 - 1e-6) clocks.add(c + w);
  if (!skin.corners) for (let i = 1; i < n; i++) clocks.add(c0 + ((c1 - c0) * i) / n);
  for (const z of zones)
    for (const c of z.clock ?? [])
      for (const w of [-720, -360, 0, 360]) {
        const at = c + w;
        if (at <= c0 || at >= c1 || [...clocks].some((k) => Math.abs(k - at) < 1e-3)) continue;
        clocks.add(at);
      }
  if (skin.corners && details.some((d) => d.kind !== "band")) for (const c of twisted(skin, cuts, [...clocks].sort((a, b) => a - b))) clocks.add(c);
  const cs = [...clocks].sort((a, b) => a - b);
  const P = cuts.map((c) => cs.map((k) => skin.point(c, k)));
  const rows = cuts.length;
  // How the skin runs from cut to cut, and whether it breaks at one.
  const run = (i: number, j: number) => P[i + 1]![j]!.clone().sub(P[i]![j]!);
  const along: number[] = [0];
  for (let i = 0; i + 1 < rows; i++) {
    let w = 0;
    for (let j = 0; j < cs.length; j++) w = Math.max(w, run(i, j).length());
    along.push(along[i]! + w);
  }
  const broken = (i: number, j: number): boolean => {
    const h = cuts[i]!.hard;
    if (h !== undefined && !(h === false && !skin.cuts.includes(cuts[i]!) && !b.curved)) return h;
    const [p, q] = [run(i - 1, j), run(i, j)];
    if (p.lengthSq() < 1e-12 || q.lengthSq() < 1e-12) return true;
    return p.normalize().dot(q.normalize()) < EDGE;
  };
  const tangent = (i: number, j: number, side: -1 | 1): Vector3 => {
    const own = run(side < 0 ? i - 1 : i, j).normalize();
    const over = side < 0 ? i : i - 1;
    if (over < 0 || over >= rows - 1 || broken(i, j)) return own;
    return own.add(run(over, j).normalize()).normalize();
  };
  const flat = skin.corners !== null;
  const around = (i: number, j: number, k: number): Vector3 => {
    // On a flat side it runs along the side; on a round one it is the curve's own.
    if (flat) {
      const w = P[i]![k]!.clone().sub(P[i]![j]!);
      return w;
    }
    return skin.point(cuts[i]!, cs[j]! + 0.4).sub(skin.point(cuts[i]!, cs[j]! - 0.4));
  };
  const face = (i: number, j: number, side: -1 | 1, k: number): Vector3 => {
    // At a point the ring has no width: take the way round from the other end of this stretch.
    let w = around(i, j, k);
    if (w.lengthSq() < 1e-14) w = around(i + (side < 0 ? -1 : 1), j, k);
    const m = w.cross(tangent(i, j, side)).normalize();
    const mid = Math.sin(cs[j]! * RAD) * m.y + Math.cos(cs[j]! * RAD) * m.z;
    const steep = Math.abs(mid) < 1e-6 ? m.x * (side < 0 ? 1 : -1) * 0 : mid;
    return steep < 0 ? m.negate() : m;
  };
  const cover = (i: number, j: number): Cover => {
    const [x, c] = [(cuts[i]!.x + cuts[i + 1]!.x) / 2, (cs[j]! + cs[j + 1]!) / 2];
    for (let z = zones.length - 1; z >= 0; z--) {
      const q = zones[z]!;
      if (x < q.from || x > q.to) continue;
      if (!q.clock) return q.cover;
      const wide = q.clock[1] - q.clock[0];
      if ((((c - q.clock[0]) % 360) + 360) % 360 < wide) return q.cover;
    }
    return b;
  };
  const v = (k: number) => k * RAD * skin.wide;
  for (let i = 0; i + 1 < rows; i++)
    for (let j = 0; j + 1 < cs.length; j++) {
      const [a, d] = [P[i]![j]!, P[i + 1]![j]!];
      if (a.distanceToSquared(P[i]![j + 1]!) < 1e-14 && d.distanceToSquared(P[i + 1]![j + 1]!) < 1e-14) continue;
      const k = j + 1;
      const back = (r: number, side: -1 | 1) => {
        if (!flat) return face(r, k, side, j);
        return face(r, j, side, k);
      };
      out.of(cover(i, j)).quad([
        [a, face(i, j, 1, k), along[i]!, v(cs[j]!)],
        [P[i]![k]!, back(i, 1), along[i]!, v(cs[k]!)],
        [P[i + 1]![k]!, back(i + 1, -1), along[i + 1]!, v(cs[k]!)],
        [d, face(i + 1, j, -1, k), along[i + 1]!, v(cs[j]!)],
      ]);
    }
  for (const [e, i, way] of [[0, 0, -1], [1, rows - 1, 1]] as const) {
    const with_ = b.ends?.[e] ?? null;
    const c = cuts[i]!;
    if (with_ === "open" || Math.max(c.ry, c.rz) < 1e-6) continue;
    const mid = new Vector3(c.x, c.oy, c.oz);
    const soup = out.of(with_ ? { material: with_ } : b);
    for (let j = 0; j + 1 < cs.length; j++) soup.tri(mid, P[i]![j]!, P[i]![j + 1]!, new Vector3(way, 0, 0), (p) => [p.y, p.z]);
  }
  for (const d of details) onSkin(skin, d, seg, b, out, details);
}

/**
 * A flat side between two cuts of other proportions is a little twisted, and drawn as two triangles it bulges out or in by a
 * quarter of the twist: over a window, or away from it. More clocks across such a side, so what stands on it stays on it.
 */
function twisted(skin: Skin, cuts: readonly Cut[], cs: readonly number[]): number[] {
  const out: number[] = [];
  for (let j = 0; j + 1 < cs.length; j++) {
    let bulge = 0;
    for (let i = 0; i + 1 < cuts.length; i++) {
      const [a, b, c, d] = [skin.point(cuts[i]!, cs[j]!), skin.point(cuts[i]!, cs[j + 1]!), skin.point(cuts[i + 1]!, cs[j + 1]!), skin.point(cuts[i + 1]!, cs[j]!)];
      const n = c.clone().sub(a).cross(d.clone().sub(b));
      if (n.lengthSq() > 1e-18) bulge = Math.max(bulge, Math.abs(a.add(c).sub(b).sub(d).dot(n.normalize())) / 4);
    }
    const parts = Math.min(8, Math.ceil(bulge / (OFF_SKIN * skin.wide)));
    for (let k = 1; k < parts; k++) out.push(cs[j]! + ((cs[j + 1]! - cs[j]!) * k) / parts);
  }
  return out;
}

/** The ways a repeated detail goes. */
const steps = (d: FormDetail) => Array.from({ length: d.n ?? 1 }, (_, i) => [i * (d.step_m ?? 0), i * (d.step_deg ?? 0)] as const);

/** How high the tallest hoop stands between two places along a hull: lettering is painted over it, not cut by it. */
function hoopsBetween(all: readonly FormDetail[], a: number, b: number): number {
  let high = 0;
  for (const d of all)
    if (d.kind === "rib" && !d.along) {
      const n = d.n ?? 1;
      const step = d.step_m ?? (n > 1 ? (d.to - d.from) / (n - 1) : 0);
      for (let i = 0; i < n; i++) if (d.from + i * step + d.wide_m / 2 > a && d.from + i * step - d.wide_m / 2 < b) high = Math.max(high, d.high_m);
    }
  return high;
}

/** The stretches of a hoop, from clock `k0` to `k1`, that no window takes: a hoop stops at a window's frame. */
function besideWindows(skin: Skin, all: readonly FormDetail[], x: number, half: number, k0: number, k1: number): [number, number][] {
  const taken: [number, number][] = [];
  for (const d of all)
    if (d.kind === "window")
      for (const [dx, dc] of steps(d)) {
        const frame = d.frame_m ?? 0;
        const [at, c] = [d.at[0] + dx, d.at[1] + dc];
        if (Math.abs(at - x) > d.wide_m / 2 + frame + half) continue;
        const r = skin.frame(at, c).r;
        const wide = r > 1e-6 ? (d.high_m / 2 + frame) / r / RAD : 180;
        for (const turn of [-360, 0, 360]) if (c + turn + wide > k0 && c + turn - wide < k1) taken.push([c + turn - wide, c + turn + wide]);
      }
  taken.sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  let from = k0;
  for (const [a, z] of taken) {
    if (a > from) out.push([from, a]);
    from = Math.max(from, z);
  }
  if (from < k1) out.push([from, k1]);
  return out;
}

function onSkin(skin: Skin, d: FormDetail, seg: number, b: FormBody, out: Soups, all: readonly FormDetail[]): void {
  const own: Cover = d.material || d.colour ? d : b;
  if (d.kind === "rib") {
    const soup = out.of(own);
    const [k0, k1] = d.clock ?? b.clock ?? [0, 360];
    if (d.along) {
      // Stringers: a low bar along the hull, as many as are said, evenly round.
      const n = d.n ?? 1;
      const every = d.step_deg ?? 360 / n;
      const xs = [d.from, ...skin.cuts.map((c) => c.x).filter((x) => x > d.from + 1e-6 && x < d.to - 1e-6), d.to];
      for (let i = 0; i < n; i++) {
        const c = k0 + i * every;
        for (let j = 0; j + 1 < xs.length; j++) bar(soup, skin.frame(xs[j]!, c), skin.frame(xs[j + 1]!, c), d.wide_m, d.high_m, "round");
      }
      return;
    }
    const n = d.n ?? 1;
    const step = d.step_m ?? (n > 1 ? (d.to - d.from) / (n - 1) : 0);
    for (let i = 0; i < n; i++) {
      const x = d.from + i * step;
      for (const [a, z] of besideWindows(skin, all, x, d.wide_m / 2, k0, k1)) {
        // Round a many-sided hull it bends at the corners, and only there: between them it would cut through the skin.
        const m = Math.max(z - a > 60 ? 3 : 1, Math.round((seg * (z - a)) / 360));
        const bends = skin.corners ? [a, ...skin.corners.flatMap((c) => [-720, -360, 0, 360, 720].map((w) => c + w)).filter((c) => c > a + 1e-6 && c < z - 1e-6).sort((p, q) => p - q), z] : Array.from({ length: m + 1 }, (_, j) => a + ((z - a) * j) / m);
        const at = bends.map((c) => skin.frame(x, c));
        for (let j = 0; j + 1 < at.length; j++) bar(soup, at[j]!, at[j + 1]!, d.wide_m, d.high_m, "along");
      }
    }
    return;
  }
  if (d.kind === "band") return;
  for (const [dx, dc] of steps(d)) {
    const [x, c] = [d.at[0] + dx, d.at[1] + dc];
    const f = skin.frame(x, c);
    const thin = Math.max(0.004, OFF_SKIN * skin.wide);
    // How far along the hull its lettering or its patches reach, for the hoops they are painted over.
    let reach = 0;
    if (d.kind === "letters" || d.kind === "patches") {
      const turn = (d.run_deg ?? 0) * RAD;
      const long = d.kind === "letters" ? d.text.length * d.high_m : 0;
      const [wide, high] =
        d.kind === "letters" ? (d.stacked ? [d.high_m, long] : [long, d.high_m]) : [0, 1].map((k) => 2 * Math.max(0, ...d.list.map(({ box: q }) => Math.max(Math.abs(q[k]!), Math.abs(q[k]! + q[k + 2]!)))));
      reach = (Math.abs(Math.cos(turn)) * wide! + Math.abs(Math.sin(turn)) * high!) / 2;
    }
    const lift = thin + (reach ? hoopsBetween(all, x - reach, x + reach) : 0);
    // A place on the skin, a metre count along and round from the middle, a little off it.
    const lay = (a: number, r: number, off = lift): [Vector3, Vector3] => {
      const g = skin.frame(x + a * f.along.x, c + (f.r > 1e-6 ? r / f.r / RAD : 0));
      return [g.p.addScaledVector(g.n, off), g.n];
    };
    if (d.kind === "window") {
      // A round window, or a square one with its corners rounded, as a window under pressure has.
      const edge = Array.from({ length: 16 }, (_, i): [number, number] => {
        const [p, q] = [Math.cos(((i + 0.5) * Math.PI) / 8), Math.sin(((i + 0.5) * Math.PI) / 8)];
        const out_ = d.round ? 1 : (Math.abs(p) ** 6 + Math.abs(q) ** 6) ** (-1 / 6);
        return [(p * out_ * d.wide_m) / 2, (q * out_ * d.high_m) / 2];
      });
      const frame = d.frame_m ?? 0;
      const pane = out.of({ material: d.material ?? "glass-dark", ...(d.colour ? { colour: d.colour } : {}), ...(d.material ? {} : { pane: true }) });
      // Flat glass over a round skin: far enough off for the skin's bulge not to come through between its middle and its edge.
      const up = lift + Math.max(d.wide_m, d.high_m) ** 2 / (32 * Math.max(f.r, d.high_m / 2));
      const [m, mn] = lay(0, 0, up);
      for (let i = 0; i < edge.length; i++) {
        const [p, q] = [edge[i]!, edge[(i + 1) % edge.length]!];
        pane.tri(m, lay(...p, up)[0], lay(...q, up)[0], mn, (v) => [v.x, v.y + v.z]);
        if (!frame) continue;
        const grow = (e: readonly [number, number]): [number, number] => [e[0] * (1 + (2 * frame) / d.wide_m), e[1] * (1 + (2 * frame) / d.high_m)];
        const [pi, qi, po, qo] = [lay(...p, up + 2 * lift)[0], lay(...q, up + 2 * lift)[0], lay(...grow(p), 0)[0], lay(...grow(q), 0)[0]];
        const rim = out.of(b);
        const nn = qo.clone().sub(po).cross(pi.clone().sub(po)).normalize();
        if (nn.dot(mn) < 0) nn.negate();
        rim.quad([[po, nn, 0, 0], [qo, nn, 0.1, 0], [qi, nn, 0.1, 0.1], [pi, nn, 0, 0.1]]);
      }
      continue;
    }
    const w = (d.run_deg ?? 0) * RAD;
    /** A box in the lettering's own frame (x the way it reads, y up its letters), laid on the skin in short lengths. */
    const box = (soup: Soup, q: readonly [[number, number], [number, number], [number, number], [number, number]]) => {
      // Lettering lies on the patches under it, not in them.
      const on = (p: readonly [number, number]) => lay(p[0] * Math.cos(w) - p[1] * Math.sin(w), p[0] * Math.sin(w) + p[1] * Math.cos(w), d.kind === "letters" ? lift + thin : lift);
      const mix = (p: readonly number[], r: readonly number[], t: number): [number, number] => [p[0]! + (r[0]! - p[0]!) * t, p[1]! + (r[1]! - p[1]!) * t];
      const bend = (p: readonly number[], r: readonly number[]) => Math.abs((r[0]! - p[0]!) * Math.sin(w) + (r[1]! - p[1]!) * Math.cos(w));
      const parts = (a: number) => Math.max(1, Math.ceil(a / Math.max(0.02, f.r * 0.13)));
      const [nu, nv] = [parts(bend(q[0], q[1])), parts(bend(q[0], q[3]))];
      const at = (i: number, j: number) => on(mix(mix(q[0], q[1], i / nu), mix(q[3], q[2], i / nu), j / nv));
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) soup.quad(([[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]] as const).map(([a, e]): [Vector3, Vector3, number, number] => [...at(a, e), a / nu, e / nv]));
    };
    if (d.kind === "patches") {
      for (const { box: [px, py, pw, ph], colour } of d.list) box(out.of({ ...(d.material ?? b.material ? { material: d.material ?? b.material! } : {}), colour }), [[px, py], [px + pw, py], [px + pw, py + ph], [px, py + ph]]);
      continue;
    }
    const soup = out.of({ ...(d.material ?? b.material ? { material: d.material ?? b.material! } : {}), colour: d.colour ?? "#17181a" });
    const letters = [...d.text.toUpperCase()];
    const [h, adv] = [d.high_m, d.high_m * (d.stacked ? 1.25 : GLYPH_WIDE + 0.22)];
    const from = (-(letters.length - 1) * adv) / 2;
    letters.forEach((ch, i) => {
      const [ox, oy] = d.stacked ? [0, -(from + i * adv)] : [from + i * adv, 0];
      for (const q of glyph(ch)) box(soup, q.map(([px, py]) => [ox + (px - GLYPH_WIDE / 2) * h, oy + (py - 0.5) * h] as [number, number]) as unknown as Parameters<typeof box>[1]);
    });
  }
}

/** A low bar on a hull from one place to another: its top and its two sides. */
function bar(soup: Soup, a: ReturnType<Skin["frame"]>, b: ReturnType<Skin["frame"]>, wide: number, high: number, across: "round" | "along"): void {
  const at = (f: typeof a, s: number, up: number) => f.p.clone().addScaledVector(f[across], (s * wide) / 2).addScaledVector(f.n, up * high);
  const long = a.p.distanceTo(b.p);
  soup.quad([[at(a, -1, 1), a.n, 0, 0], [at(a, 1, 1), a.n, 0, wide], [at(b, 1, 1), b.n, long, wide], [at(b, -1, 1), b.n, long, 0]]);
  for (const s of [-1, 1]) {
    const [na, nb] = [a[across].clone().multiplyScalar(s), b[across].clone().multiplyScalar(s)];
    soup.quad([[at(a, s, 0), na, 0, 0], [at(a, s, 1), na, 0, high], [at(b, s, 1), nb, long, high], [at(b, s, 0), nb, long, 0]]);
  }
}

function rod(soup: Soup, a: Vector3, b: Vector3, r: number, sides: number): void {
  const way = b.clone().sub(a);
  const long = way.length();
  if (!(long > 1e-9)) return;
  const q = new Quaternion().setFromUnitVectors(new Vector3(1, 0, 0), way.normalize());
  const out = Array.from({ length: sides + 1 }, (_, i) => new Vector3(0, Math.cos((i * 2 * Math.PI) / sides), Math.sin((i * 2 * Math.PI) / sides)).applyQuaternion(q));
  for (let i = 0; i < sides; i++) {
    const [m, n] = [out[i]!, out[i + 1]!];
    const [v0, v1] = [(i * 2 * Math.PI * r) / sides, ((i + 1) * 2 * Math.PI * r) / sides];
    soup.quad([[a.clone().addScaledVector(m, r), m, 0, v0], [a.clone().addScaledVector(n, r), n, 0, v1], [b.clone().addScaledVector(n, r), n, long, v1], [b.clone().addScaledVector(m, r), m, long, v0]]);
    for (const [end, s] of [[a, -1], [b, 1]] as const) soup.tri(end, end.clone().addScaledVector(m, r), end.clone().addScaledVector(n, r), way.clone().multiplyScalar(s), (p) => [p.y, p.z]);
  }
}

function lattice(b: FormBody, seg: number, out: Soups): void {
  const soup = out.of(b);
  const sides = seg >= 20 ? 8 : 5;
  for (const [p, q, r] of b.rods ?? []) rod(soup, new Vector3(...p), new Vector3(...q), r ?? b.rod_m!, sides);
  const t = b.truss;
  if (!t) return;
  const [from, to] = [new Vector3(...t.from), new Vector3(...t.to)];
  const way = to.clone().sub(from);
  const long = way.length();
  const turn = new Quaternion().setFromUnitVectors(new Vector3(1, 0, 0), way.normalize());
  const n = Math.max(1, Math.min(80, Math.round(long / t.bay_m)));
  const m = t.sides ?? 4;
  const at = (i: number, k: number) => {
    const c = ((k + 0.5) * 2 * Math.PI) / m;
    return new Vector3((i * long) / n, t.r * Math.sin(c), t.r * Math.cos(c)).applyQuaternion(turn).add(from);
  };
  const thin = 0.65 * b.rod_m!;
  for (let k = 0; k < m; k++) {
    rod(soup, at(0, k), at(n, k), b.rod_m!, sides);
    for (let i = 0; i <= n; i++) {
      rod(soup, at(i, k), at(i, k + 1), thin, 4);
      if (i < n) rod(soup, at(i, (i + k) % 2 ? k + 1 : k), at(i + 1, (i + k) % 2 ? k : k + 1), thin, 4);
    }
  }
}

function panel(b: FormBody, out: Soups): void {
  const o = b.outline!;
  const h = b.thick_m! / 2;
  const flat = o.map(([x, y]) => new Vector2(x, y));
  const faces = ShapeUtils.triangulateShape(flat, []);
  for (const [z, cover] of [[h, b], [-h, b.back ?? b]] as const) {
    const soup = out.of(cover);
    for (const f of faces) {
      const [p, q, r] = f.map((i) => new Vector3(o[i!]![0], o[i!]![1], z)) as [Vector3, Vector3, Vector3];
      soup.tri(p, q, r, new Vector3(0, 0, Math.sign(z)), (v) => [v.x, v.y]);
    }
  }
  const soup = out.of(b);
  const ccw = ShapeUtils.area(flat) > 0 ? 1 : -1;
  o.forEach(([x0, y0], i) => {
    const [x1, y1] = o[(i + 1) % o.length]!;
    const n = new Vector3(y1 - y0, x0 - x1, 0).multiplyScalar(ccw).normalize();
    const w = Math.hypot(x1 - x0, y1 - y0);
    soup.quad([[new Vector3(x0, y0, -h), n, 0, 0], [new Vector3(x1, y1, -h), n, w, 0], [new Vector3(x1, y1, h), n, w, 2 * h], [new Vector3(x0, y0, h), n, 0, 2 * h]]);
  });
}

function ring(b: FormBody, seg: number, out: Soups): void {
  const soup = out.of(b);
  const [tx, tr] = b.tube!;
  const [c0, c1] = b.clock ?? [0, 360];
  const n = Math.max(3, Math.round((seg * (c1 - c0)) / 360));
  const m = 10;
  const at = (i: number, j: number): [Vector3, Vector3, number, number] => {
    const [c, a] = [(c0 + ((c1 - c0) * i) / n) * RAD, (j * 2 * Math.PI) / m];
    const [s, k] = [Math.sin(c), Math.cos(c)];
    const rho = b.r! + tr * Math.cos(a);
    const nn = new Vector3(Math.sin(a) / Math.max(tx, 1e-6), (Math.cos(a) / Math.max(tr, 1e-6)) * s, (Math.cos(a) / Math.max(tr, 1e-6)) * k).normalize();
    return [new Vector3(tx * Math.sin(a), rho * s, rho * k), nn, a * Math.max(tx, tr), c * b.r!];
  };
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) soup.quad([at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]);
}

function dish(b: FormBody, seg: number, out: Soups): void {
  // A bowl opening along its x, its bottom at its origin; both faces, a little apart.
  const [r, d] = [b.r!, b.depth!];
  const rings = 8;
  const gap = Math.max(0.004, 0.012 * r);
  for (const [face, cover] of [[1, b], [-1, b.back ?? b]] as const) {
    const soup = out.of(cover);
    const at = (i: number, j: number): [Vector3, Vector3, number, number] => {
      const [q, c] = [(i * r) / rings, (j * 2 * Math.PI) / seg];
      const n = new Vector3(1, (-2 * d * q * Math.sin(c)) / (r * r), (-2 * d * q * Math.cos(c)) / (r * r)).normalize().multiplyScalar(face);
      return [new Vector3((d * q * q) / (r * r) + (face > 0 ? 0 : -gap), q * Math.sin(c), q * Math.cos(c)), n, q, c * r];
    };
    for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) soup.quad([at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)]);
  }
}

/** Where each copy of a body goes. */
export function copiesOf(b: FormBody): Matrix4[] {
  const aim = new Vector3(...(b.aim ?? [1, 0, 0])).normalize();
  // Turned the short way from +x, but straight back is a half turn about up, so its own up stays up.
  const turn = aim.x < -0.999999 ? new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI) : new Quaternion().setFromUnitVectors(new Vector3(1, 0, 0), aim);
  const own = new Matrix4().compose(new Vector3(...(b.at ?? [0, 0, 0])), turn.multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -(b.roll_deg ?? 0) * RAD)), new Vector3(1, 1, 1));
  let all = [own];
  for (const a of b.array ?? []) {
    const c = new Vector3(...(a.through ?? [0, 0, 0]));
    // Clocks turn from +z to +y, the other way from a right-handed turn about +x.
    const axis = new Vector3(...(a.about ?? [1, 0, 0])).normalize();
    all = Array.from({ length: a.n }, (_, i) => {
      const m = new Matrix4().makeTranslation(...c.clone().addScaledVector(new Vector3(...(a.step ?? [0, 0, 0])), i).toArray()).multiply(new Matrix4().makeRotationAxis(axis, -i * (a.step_deg ?? 0) * RAD)).multiply(new Matrix4().makeTranslation(-c.x, -c.y, -c.z));
      return all.map((o) => m.clone().multiply(o));
    }).flat();
  }
  if (b.mirror) {
    const flip = new Matrix4().makeScale(1, b.mirror === "y" ? -1 : 1, b.mirror === "z" ? -1 : 1);
    all = [...all, ...all.map((o) => flip.clone().multiply(o))];
  }
  return all;
}

/**
 * The bell of an engine drawn from a form: its hull that is open astern and narrows from there. Its lip's middle, from the
 * part's own middle, and its rings from the lip in, each this far ahead of it and this wide, metres. Null: none that
 * stands singly along the part.
 */
export function bellIn(f: PartForm, size: { length_m: number; radius_m: number }): { lip: V3; rings: [ahead_m: number, r_m: number][] } | null {
  const [long, wide] = [size.length_m / f.size.length_m, size.radius_m / f.size.radius_m];
  for (const b of f.bodies) {
    const [s, r] = [b.stations ?? [], (b.stations ?? []).flatMap((x) => (typeof x.r === "number" ? [x.r] : []))];
    if (b.family !== "hull" || b.ends?.[0] !== "open" || b.aim || b.mirror || b.array || s.length < 2 || r.length < s.length || r.some((x, i) => i > 0 && x >= r[i - 1]!)) continue;
    const at = b.at ?? [0, 0, 0];
    return { lip: [(at[0] + s[0]!.x) * long - size.length_m / 2, at[1] * wide, at[2] * wide], rings: s.map((x, i) => [(x.x - s[0]!.x) * long, r[i]! * wide]) };
  }
  return null;
}

/** A form as triangles for a part this long and wide, `seg` sides to a round body; about the part's own middle. */
export function formPieces(f: PartForm, size: { length_m: number; radius_m: number }, seg: number): FormPiece[] {
  const fit = new Matrix4()
    .makeScale(size.length_m / f.size.length_m, size.radius_m / f.size.radius_m, size.radius_m / f.size.radius_m)
    .setPosition(-size.length_m / 2, 0, 0);
  const all = new Map<string, FormPiece[]>();
  f.bodies.forEach((b, i) => {
    const one = new Soups();
    const copies = copiesOf(b);
    // Small and many: fewer sides each. Small and few: still round.
    const own = b.family === "hull" ? Math.max(...b.stations!.map((s) => (Array.isArray(s.r) ? Math.max(...s.r) : s.r))) : (b.r ?? 1);
    const s = Math.max(8, Math.round(seg * Math.min(1, Math.max(copies.length <= 2 ? 0.5 : 0.25, Math.sqrt(own / f.size.radius_m)))));
    if (b.family === "hull") hull(b, (f.details ?? []).filter((d) => d.on === i), s, one);
    else if (b.family === "panel") panel(b, one);
    else if (b.family === "lattice") lattice(b, s, one);
    else if (b.family === "ring") ring(b, s, one);
    else dish(b, s, one);
    for (const [k, { cover, soup }] of one.by) {
      if (!soup.p.length) continue;
      const g = soup.geometry();
      for (const [j, m] of copies.entries()) {
        const c = j === copies.length - 1 ? g : g.clone();
        c.userData.metres = true;
        const by = fit.clone().multiply(m);
        c.applyMatrix4(by);
        // Metres stay metres on a form stretched to its part: along the body, and across it.
        const [along, across] = [new Vector3(), new Vector3()].map((v, a) => v.setFromMatrixColumn(by, a).length());
        if (Math.abs(along! - 1) > 1e-6 || Math.abs(across! - 1) > 1e-6) {
          const uv = c.attributes.uv!;
          for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * along!, uv.getY(i) * across!);
        }
        if (by.determinant() < 0) flip(c);
        all.set(k, [...(all.get(k) ?? []), { geometry: c, ...cover }]);
      }
    }
  });
  return [...all.values()].map((ps) => (ps.length === 1 ? ps[0]! : { ...ps[0]!, geometry: join(ps.map((p) => p.geometry)) }));
}

/** Mirrored triangles wound the right way again. */
function flip(g: BufferGeometry): void {
  for (const a of Object.values(g.attributes) as BufferAttribute[]) {
    const [n, v] = [a.itemSize, a.array];
    for (let i = 0; i < a.count; i += 3)
      for (let k = 0; k < n; k++) {
        const [p, q] = [(i + 1) * n + k, (i + 2) * n + k];
        [v[p], v[q]] = [v[q]!, v[p]!];
      }
  }
}

function join(gs: BufferGeometry[]): BufferGeometry {
  const g = new BufferGeometry();
  for (const [name, n] of [["position", 3], ["normal", 3], ["uv", 2]] as const) {
    const a = new Float32Array(gs.reduce((t, x) => t + x.attributes[name]!.array.length, 0));
    let at = 0;
    for (const x of gs) a.set(x.attributes[name]!.array, at), (at += x.attributes[name]!.array.length);
    g.setAttribute(name, new BufferAttribute(a, n));
  }
  for (const x of gs) x.dispose();
  g.userData.metres = true;
  return g;
}
