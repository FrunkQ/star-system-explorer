// The kernel's near ground as people have dug and filled it, for the looks that draw it as a plain mesh (the diagram,
// and every look with no baked ground). Its cells are tens of metres across, so a pit would fall between them: each
// cell a work reaches is left out of the near mesh and drawn as a finer grid of its own, which meets its neighbours
// along the shared edges (a work fades to nothing before the edge of the cells it reaches).
import { GroundWorks, type DrawnWork } from "./ground-works.ts";
import { curveDrop, groundColours, localToDir, siteFrame, wetCover, type GroundPoint, type groundMesh } from "./surface-patch.ts";

type Mesh = ReturnType<typeof groundMesh>;
export interface NearGrid {
  n: number;
  half_m: number;
  step_m: number;
}
/** As many points as the finer grids may have between them, so a road across the map draws as fast as a pit. */
const MOST_POINTS = 24000;
/** Steps across a work's narrower side, so its floor and slopes keep their shape. */
const ACROSS = 3;

/** The near mesh's cells (j * n + i) any work reaches. `local` puts a direction in the site's frame, m. */
export function workedCells(all: readonly DrawnWork[], g: NearGrid, local: (d: [number, number, number]) => [number, number]): number[] {
  // A rut is far thinner than these grids go.
  const works = all.filter((w) => w.ruts_m === undefined);
  const cells = new Set<number>();
  const cell = (v: number) => Math.min(g.n - 2, Math.max(0, Math.floor((v + g.half_m) / g.step_m)));
  for (const w of works) {
    const reach = w.half_width_m + w.side_m + g.step_m * Math.SQRT1_2;
    const line = w.line.map(([la, lo]) => local(siteFrame(la, lo).up));
    for (let s = 0; s < Math.max(1, line.length - 1); s++) {
      const a = line[s]!;
      const b = line[s + 1] ?? a;
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const l2 = dx * dx + dy * dy;
      if (Math.max(a[0], b[0]) < -g.half_m - reach || Math.min(a[0], b[0]) > g.half_m + reach || Math.max(a[1], b[1]) < -g.half_m - reach || Math.min(a[1], b[1]) > g.half_m + reach) continue;
      for (let j = cell(Math.min(a[1], b[1]) - reach); j <= cell(Math.max(a[1], b[1]) + reach); j++)
        for (let i = cell(Math.min(a[0], b[0]) - reach); i <= cell(Math.max(a[0], b[0]) + reach); i++) {
          const x = -g.half_m + (i + 0.5) * g.step_m - a[0];
          const y = -g.half_m + (j + 0.5) * g.step_m - a[1];
          const t = l2 > 0 ? Math.min(1, Math.max(0, (x * dx + y * dy) / l2)) : 0;
          if (Math.hypot(x - t * dx, y - t * dy) <= reach) cells.add(j * g.n + i);
        }
    }
  }
  return [...cells].sort((a, b) => a - b);
}

/** Those cells as finer grids with the works laid over `at`; ground under a liquid keeps the liquid's level. */
export function workedMesh(key: string, works: readonly DrawnWork[], cells: readonly number[], g: NearGrid, site: { lat: number; lon: number }, radius_m: number, at: (x: number, y: number) => GroundPoint, layer = 0): Mesh {
  works = works.filter((w) => w.ruts_m === undefined);
  const laid = new GroundWorks(works, radius_m);
  const f = siteFrame(site.lat, site.lon);
  const fine = Math.min(...works.map((w) => Math.max(0.5, Math.min(w.half_width_m || w.side_m, w.side_m || w.half_width_m) / ACROSS)));
  const k = Math.max(1, Math.min(Math.ceil(g.step_m / fine), Math.floor(Math.sqrt(MOST_POINTS / Math.max(1, cells.length))) - 1));
  const m = k + 1;
  const N = cells.length * m * m;
  const out = { key, positions: new Float32Array(N * 3), albedo: new Float32Array(N * 3), chart: new Float32Array(N * 3), kernel_z: new Float32Array(N), wet: new Float32Array(N), depth: new Float32Array(N), floor: new Float32Array(N), indices: new Uint32Array(cells.length * k * k * 6), layer };
  let q = 0;
  let t = 0;
  for (const c of cells) {
    const from = q;
    const [x0, y0] = [-g.half_m + (c % g.n) * g.step_m, -g.half_m + Math.floor(c / g.n) * g.step_m];
    for (let j = 0; j < m; j++)
      for (let i = 0; i < m; i++, q++) {
        const x = x0 + (i * g.step_m) / k;
        const y = y0 + (j * g.step_m) / k;
        const p = at(x, y);
        const w = wetCover(p.cover, p.depth);
        const z = w ? p.z : laid.over(localToDir(f, x, y, radius_m), p.z);
        out.positions.set([x, y, z - curveDrop(Math.hypot(x, y), radius_m)], q * 3);
        // The contours follow the ground as it now lies.
        out.kernel_z[q] = z;
        out.wet[q] = w ? 1 : 0;
        out.depth[q] = w ? p.depth : 0;
        out.floor[q] = p.albedo;
        const look = groundColours(p);
        out.albedo.set(look.albedo, q * 3);
        out.chart.set(look.chart, q * 3);
      }
    for (let j = 0; j < k; j++)
      for (let i = 0; i < k; i++, t += 6) {
        const a = from + j * m + i;
        out.indices.set([a, a + 1, a + m, a + 1, a + m + 1, a + m], t);
      }
  }
  return out;
}
