// Flat-sided parts (a part whose shape gives `solids`): an armoured hull, its tiles, an engine pod, a foot. Each body is a
// row of outlines along the part, drawn as one prism between each pair. The ground, the plans and the Shipyard draw the
// same pieces. Pure numbers.
import { nozzleOf, type PartShape } from "../../ui-contract/src/index.ts";
import type { Piece, SystemKind } from "./ship-design.ts";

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
  for (const b of solids ?? [])
    for (let i = 1; i < b.stations.length; i++) {
      const [f, g] = [b.stations[i - 1]!, b.stations[i]!];
      const own = (c: readonly [number, number][]) => c.map(([y, z]): [number, number] => [y * R, z * R]);
      // What draws only round bodies draws one as tall as it, round its middle.
      const all = [...f.corners, ...g.corners];
      const tall = (Math.max(...all.map((c) => c[1])) - Math.min(...all.map((c) => c[1]))) / 2;
      out.push({ system, shape: "body", x0: at.x0 + f.at * L, x1: at.x0 + g.at * L, r0: tall * R, r1: tall * R, y: at.y, z: at.z, sides: 4, prism: { foot: own(f.corners), head: own(g.corners) }, ...(b.tone ? { tone: b.tone } : {}), ...(b === nozzle ? { hollow: true } : {}), label, part: at.key, member: at.key });
    }
  return out;
}
