// A world in Wireframe (WF2, megastructures design 13): what the Body globe hands the shared Wireframe looks
// (wire-look.ts). Three sets of lines on the unit globe, from the same prepared surface the other styles draw:
//
//   grid      the cube-sphere's own facets, `G` a face (the globe's mesh made coarse), the shape every look draws;
//   coast     where liquid cover (water, magma, hydrocarbon seas) meets ground, by marching squares over the samples;
//   contours  heights at four even steps between the lowest and highest ground, the same way.
//
// Heights are not raised: the globe keeps its true round shape (true slopes are the default everywhere, design 3.0);
// relief shows as the contours, as on a map. Pure numbers, no GPU: positions are unit directions, two per segment.
import { cubeDirection } from "../../ui-contract/src/index.ts";
import type { Prepared } from "./surface.ts";

/** Facets across one cube face of the Wireframe globe. */
export const WIRE_GLOBE_GRID = 12;
/** Contour steps between the lowest and highest ground (four lines). */
export const WIRE_CONTOURS = 5;
/** Lines lie a hair above the faces so a Flat fill never hides them. */
const LIFT = 1.002;

export interface GlobeWire {
  /** The coarse globe: unit positions and triangles (faces for Flat and Flat lit). */
  positions: Float32Array;
  index: Uint32Array;
  /** Segments, two unit points each (x, y, z, x, y, z), lifted a hair over the faces. */
  grid: Float32Array;
  coast: Float32Array;
  contours: Float32Array;
}

const LIQUID = new Set([1, 2, 3]);

/** The Wireframe globe from a prepared surface; `G` facets a face. */
export function globeWire(p: Prepared, G = WIRE_GLOBE_GRID): GlobeWire {
  const per = (G + 1) * (G + 1);
  const positions = new Float32Array(6 * per * 3);
  const idx: number[] = [];
  const grid: number[] = [];
  const lifted = (f: number, u: number, v: number) => cubeDirection(f, u, v).map((x) => x * LIFT);
  for (let f = 0; f < 6; f++) {
    for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) positions.set(cubeDirection(f, -1 + (2 * i) / G, -1 + (2 * j) / G), (f * per + j * (G + 1) + i) * 3);
    for (let j = 0; j < G; j++)
      for (let i = 0; i < G; i++) {
        const a = f * per + j * (G + 1) + i;
        idx.push(a, a + 1, a + G + 2, a, a + G + 2, a + G + 1);
      }
    // The facets' edges, each row and column of the face, in short steps so they follow the curve.
    const STEP = 4;
    for (let k = 0; k <= G; k++) {
      const c = -1 + (2 * k) / G;
      for (let q = 0; q < G * STEP; q++) {
        const a = -1 + (2 * q) / (G * STEP);
        const b = -1 + (2 * (q + 1)) / (G * STEP);
        grid.push(...lifted(f, a, c), ...lifted(f, b, c), ...lifted(f, c, a), ...lifted(f, c, b));
      }
    }
  }
  const coast: number[] = [];
  const contours: number[] = [];
  const lo = p.lowest_m;
  const hi = p.highest_m;
  const levels = hi > lo ? Array.from({ length: WIRE_CONTOURS - 1 }, (_, k) => lo + ((k + 1) / WIRE_CONTOURS) * (hi - lo)) : [];
  p.faces.forEach((face, f) => {
    if (!face) return;
    const s = face.s;
    const at = (x: number, y: number) => lifted(f, -1 + (2 * x + 1) / s, -1 + (2 * y + 1) / s);
    const wet = (k: number) => (LIQUID.has(face.cover[k]!) ? -1 : 1);
    march(s, (k) => wet(k), 0, at, coast);
    // Contours over the ground only: under a sea the floor's heights are not what a map of the world shows.
    for (const l of levels) march(s, (k) => (LIQUID.has(face.cover[k]!) ? NaN : face.elev[k]! - l), 0, at, contours);
  });
  return { positions, index: new Uint32Array(idx), grid: new Float32Array(grid), coast: new Float32Array(coast), contours: new Float32Array(contours) };
}

/**
 * Marching squares over an s by s grid of samples (value(k), k = y * s + x): the segments where it crosses `level`,
 * each end placed by straight-line interpolation along its cell edge. A NaN corner leaves its cell out.
 */
export function march(s: number, value: (k: number) => number, level: number, at: (x: number, y: number) => number[], out: number[]): void {
  for (let y = 0; y + 1 < s; y++)
    for (let x = 0; x + 1 < s; x++) {
      const v = [value(y * s + x) - level, value(y * s + x + 1) - level, value((y + 1) * s + x + 1) - level, value((y + 1) * s + x) - level];
      if (v.some((c) => Number.isNaN(c))) continue;
      const corner: [number, number][] = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]];
      const cut: number[][] = [];
      for (let e = 0; e < 4; e++) {
        const a = v[e]!;
        const b = v[(e + 1) % 4]!;
        if (a > 0 === b > 0) continue;
        const t = a / (a - b);
        const [ax, ay] = corner[e]!;
        const [bx, by] = corner[(e + 1) % 4]!;
        cut.push(at(ax + (bx - ax) * t, ay + (by - ay) * t));
      }
      // Two cuts: one segment; four (a saddle): two, paired round the cell.
      for (let c = 0; c + 1 < cut.length; c += 2) out.push(...cut[c]!, ...cut[c + 1]!);
    }
}
