// What stands on a room's low walls where a style is no box with a roof (a style's `masses`): bubbles, shards, bulbs,
// caps, mounds, tents, columns, all one mechanism. A mass is a profile turned about an upright line, placed along the
// room's middle, over its floor, round its free edge, on a grid, or wound in a coil. Which stand where is drawn from the
// room's own key, so a room looks the same every time and no two rooms look alike. Also the wreck and the scrap heap,
// which are rooms with no walls at all. Pure numbers; authored for the picture (fudge register, BM1-room-styles).
import type { RockShape } from "./mined-rock.ts";
import type { Part, RoomMass, RoomTone } from "../../ui-contract/src/index.ts";
import type { Piece } from "./ship-design.ts";

type P2 = [number, number];

/** A room as its masses need it: its outline and where its middle, floor and free walls are, in the build's frame. */
export interface MassRoom {
  key: string;
  shape: Part["shape"];
  y: number;
  z: number;
  turn_deg: number;
  /** A small asteroid: whose lump it is. */
  rock?: RockShape;
  /** Its outline, anticlockwise. */
  o: readonly P2[];
  /** Whether the outline's edge `i` is free, `t` metres along it. */
  free: (i: number, t: number) => boolean;
  /** Where its door is, kept clear. */
  door: P2 | null;
  /** The height the masses stand up from, and whether they come through a heap of soil. */
  foot: number;
  own: Pick<Piece, "system" | "label" | "part" | "member">;
  toned: (t?: RoomTone) => object;
}

/** A keyed stream of shares in [0, 1). */
export function sharesOf(key: string): () => number {
  let a = 2166136261;
  for (let i = 0; i < key.length; i++) a = Math.imul(a ^ key.charCodeAt(i), 16777619) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** How far outside its wall a room's door is marked, m (room-pieces.ts `doorOf`): masses stop at the wall. */
const DOOR_OUT_M = 2;

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** A room's own across and along, turned as the room is. */
export function turnedBy(turn_deg: number): (y: number, z: number) => P2 {
  const q = ((Math.round(turn_deg / 90) % 4) + 4) % 4;
  return (y, z) => (q === 0 ? [y, z] : q === 1 ? [z, -y] : q === 2 ? [-y, -z] : [-z, y]);
}

/** How far inside a convex anticlockwise outline a point is (negative outside). */
function depthIn(p: P2, o: readonly P2[]): number {
  let least = Infinity;
  for (let i = 0; i < o.length; i++) {
    const a = o[i]!;
    const b = o[(i + 1) % o.length]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    least = Math.min(least, ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / l);
  }
  return least;
}

/** One mass: its profile turned about a line from (y, z) at `x0`, leaning by `lean` metres across for each metre up. */
function turned(r: MassRoom, m: RoomMass, y: number, z: number, x0: number, tall: number, wide: number, lean: P2, spin: number): Piece[] {
  const out: Piece[] = [];
  const at = (k: number): P2 => [y + lean[0] * k * tall, z + lean[1] * k * tall];
  const leans = Math.hypot(...lean) > 1e-6;
  const n = m.sides ?? 14;
  const ring = (k: number, w: number): P2[] => {
    const [cy, cz] = at(k);
    return Array.from({ length: n }, (_, i) => {
      const a = spin + (2 * Math.PI * i) / n;
      return [cy - r.y + w * Math.cos(a), cz - r.z + w * Math.sin(a)];
    });
  };
  for (let i = 0; i + 1 < m.profile.length; i++) {
    const [ka, wa, tone] = m.profile[i]!;
    const [kb, wb] = m.profile[i + 1]!;
    if (kb - ka < 1e-6) continue;
    // Its slope where it meets the bands either side, for light that runs over the joins.
    const slope = (j: number) => {
      const [p, q] = [m.profile[j], m.profile[j + 1]];
      return p && q && q[0] - p[0] > 1e-6 ? ((p[1] - q[1]) * wide) / ((q[0] - p[0]) * tall) : null;
    };
    const mine = slope(i)!;
    const between = (o: number | null) => (o === null || Math.abs(Math.atan(o) - Math.atan(mine)) > 1 ? mine : Math.tan((Math.atan(o) + Math.atan(mine)) / 2));
    const band = { slope0: between(slope(i - 1)), slope1: i + 2 === m.profile.length && wb < 0.05 ? 50 : between(slope(i + 1)), lid0: false, lid1: i + 2 === m.profile.length || (m.profile[i + 2]![0] - kb < 1e-6), round: wide < 0.7 ? 8 : wide < 1.6 ? 12 : 20 };
    const base = { ...r.own, shape: "body" as const, band, x0: x0 + ka * tall, x1: x0 + kb * tall, r0: wa * wide, r1: wb * wide, ...r.toned(tone ?? m.tone) };
    if (m.sides || leans) out.push({ ...base, y: r.y, z: r.z, sides: n, prism: { foot: ring(ka, Math.max(0.01, wa * wide)), head: ring(kb, Math.max(0.01, wb * wide)) } });
    else out.push({ ...base, y, z });
  }
  if (m.tip) {
    const [ty, tz] = at(m.profile.at(-1)![0]);
    const top = x0 + m.profile.at(-1)![0] * tall;
    const b = m.tip.r * wide;
    for (const [a, c, p, q] of [[-0.9, -0.3, 0.45, 0.95], [-0.3, 0.4, 0.95, 0.9], [0.4, 1, 0.9, 0]] as const)
      out.push({ ...r.own, shape: "body", x0: top + a * b, x1: top + c * b, r0: p * b, r1: q * b, y: ty, z: tz, sides: 6, ...r.toned(m.tip.tone) });
  }
  return out;
}

/** Whether a room is a passage: a cell wide. */
const isPassage = (s: Part["shape"]) => s.radius_m <= 0.6 * (s.cell_m ?? 2 * s.radius_m);

/** The masses of one room. */
export function roomMasses(r: MassRoom, masses: readonly RoomMass[]): Piece[] {
  const s = r.shape;
  const [w, h] = [s.radius_m, (s.span_m ?? 2 * s.radius_m) / 2];
  const half = Math.min(w, h);
  const put = turnedBy(r.turn_deg);
  const out: Piece[] = [];
  masses.forEach((m, layer) => {
    if (m.on && m.on !== (isPassage(s) ? "passages" : "halls")) return;
    if (m.roofs && !m.roofs.includes(s.roof ?? "")) return;
    if (m.unless && m.unless.includes(s.roof ?? "")) return;
    const rnd = sharesOf(`${r.key}/${layer}`);
    const unit = m.metres ? 1 : half;
    const place = (y: number, z: number, share: number, outward: P2, keep = false) => {
      let wide = mix(m.r[0], m.r[1], share) * unit;
      // Clear of the way in, whatever else it covers.
      const off = r.door ? Math.hypot(y - r.door[0], z - r.door[1]) : Infinity;
      if (off < wide + 2.4 && (!keep || off < DOOR_OUT_M + 0.6)) return;
      wide = Math.min(wide, off - DOOR_OUT_M);
      const d = Math.min(1, Math.max(0, depthIn([y, z], r.o)) / half);
      const tall = mix(m.tall[0], m.tall[1], rnd()) * wide * (m.dome ? mix(1 - m.dome, 1, d) : 1);
      const k = (m.lean ?? 0) * (0.5 + rnd());
      out.push(...turned(r, m, y, z, r.foot + mix(m.up?.[0] ?? 0, m.up?.[1] ?? 0, rnd()) * unit, tall, wide, [outward[0] * k, outward[1] * k], rnd() * Math.PI));
    };
    const outward = (y: number, z: number): P2 => {
      const [a, b] = [y - r.y, z - r.z];
      const l = Math.hypot(a, b);
      return l > 0.05 * half ? [a / l, b / l] : [Math.cos(6.283 * rnd()), Math.sin(6.283 * rnd())];
    };
    const each = m.each * unit;
    if (m.at === "spine" || m.at === "coil") {
      const run = Math.max(0, Math.max(w, h) - half * (m.at === "coil" ? 1 : 0.75));
      const n = Math.max(1, Math.round((2 * run) / each) + 1);
      for (let i = 0; i < n; i++) {
        const t = n === 1 ? 0 : -run + (2 * run * i) / (n - 1);
        const [dy, dz] = h >= w ? put(0, t) : put(t, 0);
        if (m.at === "spine") {
          const j = (m.jitter ?? 0) * half;
          const [y, z] = [r.y + dy + j * (rnd() - 0.5), r.z + dz + j * (rnd() - 0.5)];
          place(y, z, rnd(), outward(y, z), true);
          continue;
        }
        // A coil: from a wide mouth at the edge in and up to a point, each step a little smaller than the last.
        const steps = 26;
        const hand = rnd() < 0.5 ? 1 : -1;
        const from = 6.283 * rnd();
        for (let k = 0; k < steps; k++) {
          const f = k / (steps - 1);
          const wide = mix(m.r[1], m.r[0], f ** 0.8) * unit;
          const a = from + hand * f * (m.turns ?? 2) * 2 * Math.PI;
          const far = 0.62 * half * (1 - f) ** 0.9;
          out.push(...turned(r, m, r.y + dy + far * Math.cos(a), r.z + dz + far * Math.sin(a), r.foot + f * m.tall[1] * half - 0.35 * wide, m.tall[0] * wide, wide, [0, 0], 0));
        }
      }
    } else if (m.at === "scatter") {
      const n = Math.max(1, Math.round((4 * w * h) / (each * each)));
      for (let i = 0; i < n; i++) {
        const share = rnd();
        const [dy, dz] = put((2 * rnd() - 1) * w, (2 * rnd() - 1) * h);
        const p: P2 = [r.y + dy, r.z + dz];
        if (depthIn(p, r.o) < (m.within ?? 0.4) * mix(m.r[0], m.r[1], share) * unit) continue;
        place(p[0], p[1], share, outward(...p));
      }
    } else if (m.at === "grid") {
      // Rows set half a step on, as cells pack.
      const row = each * Math.sqrt(0.75);
      const [ny, nz] = [Math.ceil((2 * w) / row), Math.ceil((2 * h) / each)];
      for (let i = 0; i <= ny; i++)
        for (let k = 0; k <= nz; k++) {
          const [dy, dz] = put((i - ny / 2) * row, (k - nz / 2 + (i % 2 ? 0.5 : 0)) * each);
          const p: P2 = [r.y + dy, r.z + dz];
          if (depthIn(p, r.o) < (m.within ?? 0.4) * m.r[0] * unit) continue;
          const was = out.length;
          place(p[0], p[1], rnd(), [0, 0]);
          // Every cell faces the same way, or they would not close up.
          for (const q of out.slice(was)) if (q.prism) for (const o of [q.prism.foot, q.prism.head]) o.splice(0, o.length, ...faced(o, [p[0] - r.y, p[1] - r.z], put));
        }
    } else {
      for (let i = 0; i < r.o.length; i++) {
        const a = r.o[i]!;
        const b = r.o[(i + 1) % r.o.length]!;
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const n = Math.floor(l / each + rnd());
        for (let k = 0; k < n; k++) {
          const t = ((k + 0.2 + 0.6 * rnd()) * l) / n;
          if (!r.free(i, t)) continue;
          const share = rnd();
          const off = (m.within ?? 0) * mix(m.r[0], m.r[1], share) * unit;
          const u: P2 = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
          place(a[0] + ((b[0] - a[0]) * t) / l - u[0] * off, a[1] + ((b[1] - a[1]) * t) / l - u[1] * off, share, u);
        }
      }
    }
  });
  return out;
}

/** A ring's corners about its middle, turned to stand flat to the room's own rows. */
function faced(o: readonly P2[], c: P2, put: (y: number, z: number) => P2): P2[] {
  const wide = Math.hypot(o[0]![0] - c[0], o[0]![1] - c[1]);
  const got = o.map((_, i): P2 => {
    const a = (2 * Math.PI * i) / o.length;
    const [dy, dz] = put(wide * Math.cos(a), wide * Math.sin(a));
    return [c[0] + dy, c[1] + dz];
  });
  return got;
}

/** A ship that came down and was never moved, lying along the room's span with its skin half gone: somewhere to live in,
 * or to strip. */
export function hulkPieces(r: MassRoom): Piece[] {
  const s = r.shape;
  const put = turnedBy(r.turn_deg);
  const h = (s.span_m ?? 2 * s.radius_m) / 2;
  const R = 0.62 * s.radius_m;
  const out: Piece[] = [];
  const q = ((Math.round(r.turn_deg / 90) % 4) + 4) % 4;
  const axis = q % 2 === 0 ? ("z" as const) : ("y" as const);
  const sign = q === 0 || q === 1 ? 1 : -1;
  const middle = r.foot + 0.72 * R;
  // A length of hull from share `a` to `b` of its span, tail to nose.
  const tube = (a: number, b: number, ra: number, rb: number, tone?: RoomTone, off: P2 = [0, 0], up = 0) => {
    const [dy, dz] = put(off[0], 0);
    let [a0, a1, r0, r1] = [sign * a * h, sign * b * h, ra, rb];
    if (a0 > a1) [a0, a1, r0, r1] = [a1, a0, r1, r0];
    const x = middle + up;
    const big = Math.max(r0, r1);
    out.push({ ...r.own, shape: "body", x0: x - big, x1: x + big, r0, r1, axis, a0: a0 + (axis === "y" ? r.y : r.z), a1: a1 + (axis === "y" ? r.y : r.z), y: r.y + dy, z: r.z + dz, ...r.toned(tone) });
  };
  const box = (y0: number, y1: number, z0: number, z1: number, x0: number, x1: number, tone?: RoomTone, slope: P2 = [0, 0]) => {
    const quad = (d: P2): P2[] => {
      const o = ([[y0, z0], [y1, z0], [y1, z1], [y0, z1]] as const).map(([y, z]) => put(y + d[0], z + d[1]));
      const area = o.reduce((t, p, i) => t + p[0] * o[(i + 1) % 4]![1] - p[1] * o[(i + 1) % 4]![0], 0);
      return area > 0 ? o : o.reverse();
    };
    out.push({ ...r.own, shape: "body", x0, x1, r0: Math.abs(y1 - y0) / 2, r1: Math.abs(y1 - y0) / 2, y: r.y, z: r.z, sides: 4, prism: { foot: quad([0, 0]), head: quad(slope) }, ...r.toned(tone) });
  };
  // Engines, the after hull, the ribs where the skin is gone, the fore hull and what is left of the nose.
  for (const [y, up] of [[-0.45, 0.1], [0.45, 0.1], [0, 0.55]] as const) (tube(-0.98, -0.82, 0.4 * R, 0.2 * R, "trim", [y * R, 0], up * R), tube(-0.985, -0.98, 0.33 * R, 0.33 * R, "dark", [y * R, 0], up * R));
  tube(-0.82, -0.76, 0.82 * R, R, "trim");
  tube(-0.76, -0.2, R, R);
  tube(-0.5, -0.46, 1.03 * R, 1.03 * R, "trim");
  tube(-0.2, 0.22, 0.5 * R, 0.5 * R, "dark");
  for (let i = 0; i < 6; i++) tube(-0.18 + 0.075 * i, -0.172 + 0.075 * i, (1 - 0.03 * (i % 3)) * R, (1 - 0.03 * (i % 3)) * R, "trim");
  for (const [y, up] of [[-0.7, 0.7], [0.7, 0.7], [0, 0.98]] as const) tube(-0.2, 0.24, 0.05 * R, 0.05 * R, "trim", [y * R, 0], up * R);
  tube(0.22, 0.56, 0.97 * R, 0.94 * R);
  tube(0.56, 0.6, 0.97 * R, 0.95 * R, "light");
  tube(0.6, 0.8, 0.93 * R, 0.72 * R);
  tube(0.8, 0.84, 0.73 * R, 0.67 * R, "dark");
  tube(0.84, 0.97, 0.66 * R, 0.3 * R);
  // A wing still on, the other lying where it fell, and the tail fin.
  box(0.6 * R, 1.75 * R, -0.62 * h, -0.28 * h, middle - 0.35 * R, middle - 0.25 * R);
  box(-2.1 * R, -1.15 * R, -0.35 * h, 0.05 * h, r.foot, r.foot + 0.12 * R, undefined, [0.1 * R, 0]);
  box(-0.05 * R, 0.05 * R, -0.78 * h, -0.5 * h, middle + 0.95 * R, middle + 2 * R, undefined, [0, -0.08 * h]);
  // The hole they go in and out by, with a ramp and a lamp over it.
  box(0.86 * R, 1.06 * R, 0.3 * h, 0.44 * h, r.foot, r.foot + 0.95 * R, "dark");
  box(0.95 * R, 1.6 * R, 0.29 * h, 0.45 * h, r.foot, r.foot + 0.18 * R, "trim", [-0.4 * R, 0]);
  box(0.9 * R, 1.12 * R, 0.35 * h, 0.39 * h, r.foot + 1.0 * R, r.foot + 1.1 * R, "light");
  return out;
}

/** A yard of scrap: a heap, crates, tanks on their sides, plates and spars stuck in it, and a fence of old deck plate. */
export function scrapPieces(r: MassRoom): Piece[] {
  const s = r.shape;
  const put = turnedBy(r.turn_deg);
  const [w, h] = [s.radius_m, (s.span_m ?? 2 * s.radius_m) / 2];
  const half = Math.min(w, h);
  const rnd = sharesOf(`${r.key}/scrap`);
  const out: Piece[] = [];
  const TONES = [undefined, "trim", "dark", "soil", "light", undefined, "trim"] as const;
  const plate = (y: number, z: number, a: number, long: number, thick: number, x0: number, x1: number, tone: RoomTone | undefined, lean: P2) => {
    const [cy, cz] = put(y, z);
    const quad = (d: P2): P2[] => ([[-long, -thick], [long, -thick], [long, thick], [-long, thick]] as const).map(([u, v]) => [cy + d[0] + u * Math.cos(a) - v * Math.sin(a), cz + d[1] + u * Math.sin(a) + v * Math.cos(a)]);
    out.push({ ...r.own, shape: "body", x0, x1, r0: long, r1: long, y: r.y, z: r.z, sides: 4, prism: { foot: quad([0, 0]), head: quad(lean) }, ...r.toned(tone) });
  };
  // The heap: soil and rust, then what was thrown on it.
  out.push(...turned(r, { at: "spine", each: 1, r: [1, 1], tall: [1, 1], sides: 9, profile: [[0, 1, "soil"], [0.45, 0.72, "soil"], [0.8, 0.35, "soil"], [1, 0.08, "soil"]] }, r.y, r.z, r.foot, 0.42 * half, 0.66 * half, [0, 0], rnd()));
  const n = Math.round(9 + 3 * half);
  for (let i = 0; i < n; i++) {
    const [a, d] = [6.283 * rnd(), 0.62 * half * Math.sqrt(rnd())];
    const [y, z] = [d * Math.cos(a), d * Math.sin(a)];
    const floor = r.foot + 0.38 * half * Math.max(0, 1 - d / (0.66 * half));
    const tone = TONES[Math.floor(rnd() * TONES.length)];
    const what = rnd();
    const size = 0.35 + 0.8 * rnd();
    const lean: P2 = [1.4 * (rnd() - 0.5), 1.4 * (rnd() - 0.5)];
    if (what < 0.4) plate(y, z, 6.283 * rnd(), size, size * (0.5 + 0.4 * rnd()), floor - 0.3, floor + size, tone, [0.3 * lean[0], 0.3 * lean[1]]);
    else if (what < 0.7) plate(y, z, 6.283 * rnd(), 1.2 * size, 0.05, floor - 0.3, floor + 2.2 * size, tone, lean);
    else if (what < 0.85) plate(y, z, 0, 0.09, 0.09, floor - 0.3, floor + 3.5 * size, "trim", [1.8 * lean[0], 1.8 * lean[1]]);
    else {
      const [cy, cz] = put(y, z);
      out.push({ ...r.own, shape: "body", x0: floor - 0.2, x1: floor - 0.2 + 1.4 * size, r0: 0.7 * size, r1: 0.7 * size, axis: rnd() < 0.5 ? "y" : "z", a0: 0, a1: 0, y: r.y + cy, z: r.z + cz, ...r.toned(tone) });
      const p = out.at(-1)!;
      const at = p.axis === "y" ? p.y : p.z;
      [p.a0, p.a1] = [at - 1.3 * size, at + 1.3 * size];
    }
  }
  // The fence: plates of any height, a gap where the way in is.
  for (const [sy, sz, turn, run] of [[-1, 0, 1, h], [1, 0, 1, h], [0, 1, 0, w], [0, -1, 0, w]] as const) {
    const many = Math.round((2 * run) / 1.7);
    for (let k = 0; k < many; k++) {
      const t = -run + ((k + 0.5) * 2 * run) / many;
      if (sz === -1 && Math.abs(t) < 2.2) continue;
      if (rnd() < 0.12) continue;
      const [y, z] = turn ? [sy * w * 0.96, t] : [t, sz * h * 0.96];
      const [vy, vz] = put(turn ? 0 : 1, turn ? 1 : 0);
      plate(y, z, Math.atan2(vz, vy) + 0.12 * (rnd() - 0.5), run / many + 0.05, 0.05, r.foot, r.foot + 1.5 + 1.1 * rnd(), TONES[Math.floor(rnd() * TONES.length)], [0.25 * (rnd() - 0.5), 0.25 * (rnd() - 0.5)]);
    }
  }
  return out;
}
