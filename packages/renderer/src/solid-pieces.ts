// Flat-sided parts (a part whose shape gives `solids`): an armoured hull, its tiles, an engine pod, a foot. Each body is a
// row of outlines along the part, drawn as one prism between each pair. One that is `smooth` (a grown hull, a cast shell)
// is lit as one rounded skin, not as flat walls. The ground, the plans and the Shipyard draw the
// same pieces. Pure numbers.
import { nozzleOf, type PartShape, type PartSolid } from "../../ui-contract/src/index.ts";
import type { Piece, SystemKind } from "./ship-design.ts";
import type { PlacedPart } from "./ship-build.ts";

/**
 * A part's flat-sided shape as it stands in the build. Its corners are the build's own (y across, z up) wherever it is
 * clipped, except a leg's on a hull: one leg serves all round, so its own +y faces out at its clock, the way its hinge
 * is read (ship-states.ts).
 */
export function standingShape(q: PlacedPart): PartShape {
  const s = q.part.shape;
  if (!s.solids || q.part.kind !== "legs" || q.built.place !== "hull") return s;
  const c = (q.roll_deg * Math.PI) / 180;
  const [sin, cos] = [Math.sin(c), Math.cos(c)];
  const turn = ([y, z]: readonly [number, number]): [number, number] => [y * sin - z * cos, y * cos + z * sin];
  return { ...s, solids: s.solids.map((b) => ({ ...b, stations: b.stations.map((st) => ({ ...st, corners: st.corners.map(turn) })) })) };
}

/** Where the part's stern sits and its own line, and what to call its pieces. */
export interface SolidAt {
  key: string;
  shape: PartShape;
  x0: number;
  y: number;
  z: number;
  /** An engine: its nozzle is open. */
  engine?: boolean;
}

export function solidPieces(at: SolidAt, system: SystemKind, label: string): Piece[] {
  const { length_m: L, radius_m: R, solids } = at.shape;
  const nozzle = at.engine ? nozzleOf(solids) : null;
  const out: Piece[] = [];
  for (const b of solids ?? []) {
    const skin = b.smooth ? skinOf(b.stations, L, R) : b.round ? b.stations.map((s) => s.corners.map((c) => roundAt(c, b.round!))).map((w) => ({ from: w, to: w })) : null;
    for (let i = 1; i < b.stations.length; i++) {
      const [f, g] = [b.stations[i - 1]!, b.stations[i]!];
      const own = (c: readonly [number, number][]) => c.map(([y, z]): [number, number] => [y * R, z * R]);
      // What draws only round bodies draws one as tall as it, round its middle.
      const all = [...f.corners, ...g.corners];
      const tall = (Math.max(...all.map((c) => c[1])) - Math.min(...all.map((c) => c[1]))) / 2;
      out.push({ system, shape: "body", x0: at.x0 + f.at * L, x1: at.x0 + g.at * L, r0: tall * R, r1: tall * R, y: at.y, z: at.z, sides: 4, prism: { foot: own(f.corners), head: own(g.corners), ...(skin ? { skin: { foot: skin[i - 1]!, head: skin[i]!, lid0: i === 1, lid1: i === b.stations.length - 1 } } : {}) }, ...(b.tone ? { tone: b.tone } : {}), ...(b === nozzle ? { hollow: true } : {}), label, part: at.key, member: at.key });
    }
  }
  return out;
}

/** The way a round wall faces at a corner: out from its middle on the outside, in on the inside. */
function roundAt([y, z]: readonly [number, number], { at, r }: NonNullable<PartSolid["round"]>): [number, number, number] {
  const [a, b] = [y - at[0], z - at[1]];
  const l = Math.hypot(a, b) || 1;
  const way = l > r ? 1 / l : -1 / l;
  return [0, a * way, b * way];
}

/** An outline that turns by more than this at a corner has an edge there, not a round: a wing's two edges, a shell's rim. */
const EDGE = Math.cos((75 * Math.PI) / 180);

/** The way a rounded skin faces at each corner of each outline: across the run of the outlines either side of it. At an edge
 * the two walls that meet there face their own ways (`from`: the wall that starts at the corner, `to`: the one that ends there). */
function skinOf(stations: PartSolid["stations"], L: number, R: number): { from: [number, number, number][]; to: [number, number, number][] }[] {
  return stations.map((s, i) => {
    const [a, b] = [stations[Math.max(0, i - 1)]!, stations[Math.min(stations.length - 1, i + 1)]!];
    const n = s.corners.length;
    const facing = (k: number, p: readonly [number, number], q: readonly [number, number]): [number, number, number] => {
      const round = [0, (q[0] - p[0]) * R, (q[1] - p[1]) * R];
      const along = [(b.at - a.at) * L, (b.corners[k]![0] - a.corners[k]![0]) * R, (b.corners[k]![1] - a.corners[k]![1]) * R];
      const m = [round[1]! * along[2]! - round[2]! * along[1]!, round[2]! * along[0]!, -round[1]! * along[0]!];
      const l = Math.hypot(...m) || 1;
      return [m[0]! / l, m[1]! / l, m[2]! / l];
    };
    const at = s.corners.map((c, k) => {
      const [p, q] = [s.corners[(k + n - 1) % n]!, s.corners[(k + 1) % n]!];
      const [u, v] = [[c[0] - p[0], c[1] - p[1]], [q[0] - c[0], q[1] - c[1]]];
      const [lu, lv] = [Math.hypot(...u), Math.hypot(...v)];
      const edge = lu > 1e-9 && lv > 1e-9 && u[0]! * v[0]! + u[1]! * v[1]! < EDGE * lu * lv;
      return edge ? { from: facing(k, c, q), to: facing(k, p, c) } : { from: facing(k, p, q), to: facing(k, p, q) };
    });
    return { from: at.map((x) => x.from), to: at.map((x) => x.to) };
  });
}
