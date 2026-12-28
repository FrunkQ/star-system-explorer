// The ruts a drive leaves (GV2b): where its wheels ran on loose ground that nothing wears, a groundwork of two ruts, as
// deep as the kernel's flow says they sink (drive.ts `DriveLimits.sinkage`), one each side of the way it went. Kept, they
// are ground like any other that was dug: every screen draws them and every landing meets them.
import type { GroundShape } from "../../ui-contract/src/index.ts";
import type { DriveFigures } from "./drive.ts";

/** A point of the way it went, site metres, and how deep its wheels sank on the run up to it, m (0: they left nothing). */
export interface TrackPoint {
  x: number;
  y: number;
  rut_m: number;
}

/** A bend is kept to within this, m: well under a tread's width. */
const TRUE_M = 0.05;
/** Most points in one work's line, so that ground being laid asks little of each. */
const WORK_POINTS = 48;
/** A rut's side runs out this many metres for each it is deep, as a dug pit's does (ui-contract groundworks.ts `toolShape`). */
const SIDE = 1.8;
/** Ruts whose depths differ by less than this share are one rut. */
const SAME_RUT = 0.05;

/** One line of ruts, or null where the vehicle has no two lines of wheels to leave. */
export function rutsShape(line: [number, number][], f: Pick<DriveFigures, "track_width" | "tread_width">, rut_m: number): GroundShape | null {
  if (line.length < 2 || !(rut_m > 0) || !(f.track_width >= f.tread_width)) return null;
  return { line, half_width_m: f.tread_width / 2, side_m: SIDE * rut_m, change: { by_m: -rut_m }, ruts_m: f.track_width };
}

/** A line's points that matter: every one let go lies within `TRUE_M` of the straight run left in its place. */
export function straightened<P extends { x: number; y: number }>(way: readonly P[]): P[] {
  const keep = new Set([0, way.length - 1]);
  const open: [number, number][] = [[0, way.length - 1]];
  while (open.length) {
    const [a, b] = open.pop()!;
    const [p, q] = [way[a]!, way[b]!];
    const [dx, dy] = [q.x - p.x, q.y - p.y];
    const l2 = dx * dx + dy * dy;
    let [most, at] = [TRUE_M, -1];
    for (let i = a + 1; i < b; i++) {
      const [vx, vy] = [way[i]!.x - p.x, way[i]!.y - p.y];
      const t = l2 > 0 ? Math.max(0, Math.min(1, (vx * dx + vy * dy) / l2)) : 0;
      const off = Math.hypot(vx - t * dx, vy - t * dy);
      if (off > most) [most, at] = [off, i];
    }
    if (at > 0) (keep.add(at), open.push([a, at], [at, b]));
  }
  return way.filter((_, i) => keep.has(i));
}

/** The groundworks a whole drive leaves, in the order driven. */
export function trackShapes(way: readonly TrackPoint[], f: Pick<DriveFigures, "track_width" | "tread_width">, spotOf: (x: number, y: number) => [number, number]): GroundShape[] {
  const out: GroundShape[] = [];
  let run: TrackPoint[] = [];
  const lay = () => {
    const pts = run.length > 1 ? straightened(run) : [];
    const rut = run.at(-1)?.rut_m ?? 0;
    for (let i = 0; i < pts.length - 1; i += WORK_POINTS - 1) {
      const s = rutsShape(pts.slice(i, i + WORK_POINTS).map((p) => spotOf(p.x, p.y)), f, rut);
      if (s) out.push(s);
    }
  };
  way.forEach((p, i) => {
    const was = run.length > 1 ? run.at(-1)!.rut_m : p.rut_m;
    if (i && p.rut_m > 0 && Math.abs(p.rut_m - was) <= SAME_RUT * was) return void run.push(p);
    lay();
    run = i && p.rut_m > 0 ? [way[i - 1]!, p] : [p];
  });
  lay();
  return out;
}
