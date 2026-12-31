// Two craft on one line (AT2). The sums are the kernel's (crates/sse-nav/src/pair.rs): it hands the picture how the two
// hang about the point they turn about, and how far round they are, from now until nothing changes. This puts a moment
// of that where it is, between two rows, and measures a build for the sums: where its weight is and where its door is.
import type { ShipTotals } from "../../ui-contract/src/index.ts";
import { buildPieces } from "./ship-build.ts";
import { shipMesh } from "./ship-mesh.ts";
import type { SpaceModel } from "./space-built.ts";
import { dot, squared, turnedAbout, unit, type Triad, type V3 } from "./space-stand.ts";
import { Vector3 } from "three";

/** One of the two as it hangs, from the point they turn about, before the turn is put on. */
export interface Hung {
  middle_m: V3;
  x: V3;
  y: V3;
  door_m: V3;
}
/** `held.line` as `ships_at` gives it, in the carrier's frame as it stands when it does not turn. */
export interface HeldLine {
  /** What they turn about, from the carrier's middle as it stands docked, and the way of the turn. */
  centre_m: V3;
  axis: V3;
  motion: readonly { after_s: number; on: Hung; held: Hung; line_m: number; turns: number; hz: number }[];
}
/** Both at a moment, in the carrier's own heading's frame, places from where its log has it. */
export interface PairNow {
  centre_m: V3;
  on: { at_m: V3; axes: Triad };
  held: { at_m: V3; axes: Triad };
  /** The line's two ends, the carrier's first. */
  ends: [V3, V3];
  hz: number;
}

const mix = (a: Readonly<V3>, b: Readonly<V3>, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const plus = (a: Readonly<V3>, b: Readonly<V3>): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** `after_s` on from when the line was read. `turns`, when given, is drawn in place of how far round they really are: a clock too fast to follow. */
export function pairNow(l: HeldLine, after_s: number, turns?: number): PairNow | null {
  const rows = l.motion;
  const last = rows[rows.length - 1];
  if (!last) return null;
  let i = 0;
  while (i + 2 < rows.length && rows[i + 1]!.after_s <= after_s) i++;
  const a = rows[i]!;
  const b = rows[i + 1] ?? a;
  const h = b.after_s - a.after_s;
  const k = h > 0 ? Math.min(1, Math.max(0, (after_s - a.after_s) / h)) : 0;
  // How far round: a curve through both rows at both their rates; past the last (or before the first) at that one's rate.
  const past = after_s > last.after_s ? last : after_s < rows[0]!.after_s ? rows[0]! : null;
  const round = past
    ? past.turns + past.hz * (after_s - past.after_s)
    : a.turns + (b.turns - a.turns) * k * k * (3 - 2 * k) + h * k * (1 - k) * (a.hz * (1 - k) - b.hz * k);
  const at = turns ?? round;
  const axis = unit(l.axis);
  const turn = (p: Readonly<V3>): V3 => turnedAbout(axis, at, p);
  const put = (p: Hung, q: Hung): { at_m: V3; axes: Triad; door: V3 } => {
    const own = squared(mix(p.x, q.x, k), mix(p.y, q.y, k)) ?? [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    return { at_m: plus(l.centre_m, turn(mix(p.middle_m, q.middle_m, k))), axes: own.map(turn) as Triad, door: plus(l.centre_m, turn(mix(p.door_m, q.door_m, k))) };
  };
  const [on, held] = [put(a.on, b.on), put(a.held, b.held)];
  return { centre_m: l.centre_m, on, held, ends: [on.door, held.door], hz: a.hz + (b.hz - a.hz) * k };
}

/** A build as the pair's sums take it (kernel `line_construct` `ends`). */
export interface LineEnd {
  mass_kg: number;
  mass_at_m: V3;
  door_m: V3;
  gyration_m: number;
  /** The middles of its crew rooms, where what is felt is told. */
  rooms_m?: V3[];
}

/**
 * Where a build's weight is, from its middle, and how it is spread: each part's own mass at its middle, what its tanks
 * hold shared among them by their size. `door` is where the line is made fast, in the build's frame, and `out` the way
 * it leaves; the spread is taken about any line square to it, the mean of the two ways round.
 */
export function lineEnd(m: Pick<SpaceModel, "placed" | "centre_m" | "radius_m" | "pose">, totals: ShipTotals, door: Readonly<V3>, out: Readonly<V3>): LineEnd {
  const fuel = Object.entries(totals.held_kg ?? {});
  const room = (q: (typeof m.placed)[number]) => (q.part.kind === "tank" || q.part.kind === "store" ? (q.part.figures?.volume_m3?.v ?? 0) : 0);
  const rooms = m.placed.reduce((n, q) => n + room(q), 0);
  const all = fuel.reduce((n, [, kg]) => n + kg, 0);
  const bits: { kg: number; at: V3; long: V3 }[] = [];
  const rooms_m: V3[] = [];
  const v = new Vector3();
  for (const q of m.placed) {
    const f = totals.mass_from[q.key];
    const kg = (f && "kg" in f && !("counted" in f && !f.counted) ? f.kg : 0) + (rooms > 0 ? (all * room(q)) / rooms : 0);
    const lived = q.part.kind === "habitat";
    if (!(kg > 0) && !lived) continue;
    const pieces = buildPieces([q]);
    if (!pieces.length) continue;
    const [lo, hi] = shipMesh({ pieces }, { segments: 8, panel_m: 1 }).bounds;
    v.set((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2);
    const to = m.pose?.moved.get(q.key);
    if (to) v.applyMatrix4(to);
    if (lived) rooms_m.push(v.toArray() as V3);
    if (kg > 0) bits.push({ kg, at: v.toArray() as V3, long: [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]] });
  }
  const c = m.centre_m;
  const from = (p: Readonly<V3>): V3 => [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
  const kg = bits.reduce((n, b) => n + b.kg, 0);
  if (!(kg > 0)) return { mass_kg: 0, mass_at_m: [0, 0, 0], door_m: from(door), gyration_m: m.radius_m / Math.sqrt(5) };
  const at = [0, 1, 2].map((i) => bits.reduce((n, b) => n + b.kg * b.at[i]!, 0) / kg) as V3;
  const d = unit(out);
  // Along the line in full, across it by half, each part a solid box about its own middle.
  const spread = (p: Readonly<V3>) => {
    const s = dot(p, d) ** 2;
    return s + (dot(p, p) - s) / 2;
  };
  const own = (l: Readonly<V3>) => l.reduce((n, x, i) => n + ((x * x) / 12) * (d[i]! ** 2 + (1 - d[i]! ** 2) / 2), 0);
  const k2 = bits.reduce((n, b) => n + b.kg * (spread([b.at[0] - at[0], b.at[1] - at[1], b.at[2] - at[2]]) + own(b.long)), 0) / kg;
  return { mass_kg: kg, mass_at_m: from(at), door_m: from(door), gyration_m: Math.sqrt(k2), ...(rooms_m.length ? { rooms_m: rooms_m.map(from) } : {}) };
}
