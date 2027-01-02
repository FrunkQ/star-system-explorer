// The planet map (thread "Show climate zones and extremes", Alex 15 Dec 2026): one flat map of a world with overlays
// switched on and off together, "click between them simply and easy - or have them as overlays that can be combined",
// "to show info". The overlays are points of interest (the survey register's places, the climate's extremes among
// them), climate zones and ocean currents. Nothing here works anything out: the kernel's survey gives the zones (one
// code a cell of its wear grid, `survey.climate.zones`), the extremes, the currents (OC1) and the register; this file
// only looks a direction up and paints. Shared by the Body screen's map and the globe's climate-zone layer.

import { COVERS, direction, faceOf, naturalDirection, sampleColour, sampleNatural, type Globe } from "./globe.ts";
import type { Landmark } from "./landing.ts";

/** One climate area as the survey lists it: its id, plain label, the rule it met, and its share of the land. */
export interface ZoneArea {
  area: string;
  label: string;
  because: string;
  share: number;
}

/** One climate extreme (kernel climate_map.rs): the register lists the same place as `climate@<role>`. */
export interface ClimateExtreme {
  id: string;
  role: string;
  name: string;
  lat_deg: number;
  lon_deg: number;
  value: number;
  height_m: number;
  area: string;
  because: string;
}

/** A world's climate zones (`survey.climate.zones`): `n` cells a cube face, one code character a cell. */
export interface ZoneMap {
  n: number;
  /** `.` under the sea, `a` the first of `areas`, `b` the next ... in the kernel's cell order (face, row, column). */
  codes: string;
  areas: ZoneArea[];
  extremes: ClimateExtreme[];
}

/**
 * The map's places at another date: the ground's own keep their names, and the climate's extremes are that date's
 * (`zones`), not the ones the register was read with.
 */
export function placesThen(places: readonly Landmark[], zones: Pick<ZoneMap, "extremes"> | null | undefined): Landmark[] {
  const now = new Map(places.map((p) => [p.id, p]));
  const then = (zones?.extremes ?? []).map((x): Landmark => {
    const was = now.get(x.id);
    return { address: "", kind: "climate", extent_km: 0, original_name: x.name, remarkable: [x.name.toLowerCase()], ...was, id: x.id, lat_deg: x.lat_deg, lon_deg: x.lon_deg, cause: x.because, ...(x.height_m === undefined ? {} : { height_m: x.height_m }) };
  });
  return [...places.filter((p) => !p.id.startsWith("climate@")), ...then];
}

/** The overlays the planet map can lay on, in the order its switches show. */
export const MAP_OVERLAYS = [
  { id: "places", label: "Points of interest" },
  { id: "zones", label: "Climate zones" },
  { id: "currents", label: "Ocean currents" },
  { id: "storms", label: "Storms" },
  { id: "ores", label: "Likely mines" },
] as const;
export type MapOverlay = (typeof MAP_OVERLAYS)[number]["id"];

/**
 * Colours of the climate pack's areas on a map (presentation only), after the usual Köppen map colours: greens wet
 * and warm, ochres dry, blues and greys cold, white ice. An area a pack adds without a colour here gets a steady hue
 * from its id.
 */
export const ZONE_COLOURS: Readonly<Record<string, readonly [number, number, number]>> = {
  "ice-cap": [240, 245, 250],
  frost: [188, 206, 226],
  tundra: [150, 168, 162],
  continental: [108, 146, 196],
  temperate: [112, 178, 92],
  steppe: [214, 186, 104],
  desert: [238, 206, 134],
  rainless: [222, 164, 112],
  savanna: [188, 196, 72],
  rainforest: [28, 118, 62],
  frozen: [204, 218, 236],
  dry: [204, 162, 118],
  wet: [86, 140, 172],
  unknown: [150, 150, 150],
};

/** An area's map colour, sRGB 0..255. */
export function zoneColour(area: string): readonly [number, number, number] {
  const c = ZONE_COLOURS[area];
  if (c) return c;
  let h = 0;
  for (let i = 0; i < area.length; i++) h = (h * 31 + area.charCodeAt(i)) >>> 0;
  const a = ((h % 360) * Math.PI) / 180;
  return [150 + 70 * Math.cos(a), 150 + 70 * Math.cos(a - 2.1), 150 + 70 * Math.cos(a + 2.1)];
}

/** The cell of the zones' cube grid a unit direction falls in: the kernel's `Grid::cell_at`. */
export function zoneCell(z: Pick<ZoneMap, "n">, d: readonly number[]): number {
  const { face, u, v } = faceOf([d[0]!, d[1]!, d[2]!]);
  const i = Math.min(z.n - 1, Math.max(0, Math.floor(((u + 1) / 2) * z.n)));
  const j = Math.min(z.n - 1, Math.max(0, Math.floor(((v + 1) / 2) * z.n)));
  return face * z.n * z.n + j * z.n + i;
}

/**
 * The area under a direction, or null under the sea. With `natural`, the cell is looked up at a direction nudged by
 * the natural-outline noise (globe.ts `naturalDirection`), so zone edges read as contours, not the grid's squares; no
 * cell's own area moves.
 */
export function zoneAt(z: ZoneMap, d: readonly number[], natural = true): ZoneArea | null {
  const at = natural ? naturalDirection(d, Math.PI / 2 / Math.max(1, z.n)) : d;
  const ch = z.codes.charCodeAt(zoneCell(z, at));
  if (!(ch >= 97)) return null;
  return z.areas[ch - 97] ?? null;
}

/** How much a zone's colour covers the ground's own on the map and the globe (the ground's shading still shows). */
export const ZONE_TINT = 0.72;

/**
 * The one smoothing step for drawing a cell map (Alex 15 Dec, "smooth them... and use that everywhere... even on the
 * planets themselves"): the four cells round a face position `(u, v)` on an `n`-square face, with weights that blend
 * between their centres. The fractions go through a smoothstep, so a cell keeps its own value over its middle and the
 * change between neighbours runs over about one cell instead of a hard step. Presentation only: no value moves.
 */
export function cellBlend(n: number, u: number, v: number): { ks: [number, number, number, number]; ws: [number, number, number, number] } {
  const x = Math.min(n - 1, Math.max(0, ((u + 1) / 2) * n - 0.5));
  const y = Math.min(n - 1, Math.max(0, ((v + 1) / 2) * n - 0.5));
  const i0 = Math.max(0, Math.min(n - 2, Math.floor(x)));
  const j0 = Math.max(0, Math.min(n - 2, Math.floor(y)));
  const i1 = Math.min(n - 1, i0 + 1);
  const j1 = Math.min(n - 1, j0 + 1);
  const ease = (f: number) => {
    const t = Math.min(1, Math.max(0, f));
    return t * t * (3 - 2 * t);
  };
  const fx = ease(x - i0);
  const fy = ease(y - j0);
  return { ks: [j0 * n + i0, j0 * n + i1, j1 * n + i0, j1 * n + i1], ws: [(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy] };
}

/** A blended colour of the cells round a face position, over the cells `colourOf` gives a colour for; null when it gives none. */
export function blendColours(n: number, u: number, v: number, colourOf: (k: number) => readonly number[] | null): [number, number, number] | null {
  const { ks, ws } = cellBlend(n, u, v);
  let r = 0, g = 0, b = 0, w = 0;
  for (let q = 0; q < 4; q++) {
    const c = colourOf(ks[q]!);
    if (!c || ws[q]! <= 0) continue;
    r += c[0]! * ws[q]!;
    g += c[1]! * ws[q]!;
    b += c[2]! * ws[q]!;
    w += ws[q]!;
  }
  return w > 0 ? [r / w, g / w, b / w] : null;
}

/**
 * A colour with a climate zone laid over it, when the direction is on land with a zone. The zone's colour is blended
 * between the land cells round it (`cellBlend`), so zone edges run soft instead of in the grid's squares; the cell the
 * direction falls in still decides whether there is land to tint.
 */
export function withZone(rgb: readonly number[], z: ZoneMap | null, d: readonly number[]): [number, number, number] {
  // The nudged direction is most of the work, so it is found once for the cell and for the blend.
  const at = z ? naturalDirection(d, Math.PI / 2 / Math.max(1, z.n)) : null;
  const a = z && at ? zoneAt(z, at, false) : null;
  if (!z || !at || !a) return [rgb[0]!, rgb[1]!, rgb[2]!];
  const { face, u, v } = faceOf([at[0]!, at[1]!, at[2]!]);
  const base = face * z.n * z.n;
  const c =
    blendColours(z.n, u, v, (k) => {
      const ch = z.codes.charCodeAt(base + k);
      const area = ch >= 97 ? z.areas[ch - 97] : undefined;
      return area ? zoneColour(area.area) : null;
    }) ?? zoneColour(a.area);
  const f = ZONE_TINT;
  return [rgb[0]! + (c[0] - rgb[0]!) * f, rgb[1]! + (c[1] - rgb[1]!) * f, rgb[2]! + (c[2] - rgb[2]!) * f];
}

/**
 * A world's whole map, equirectangular, `w` by `h` RGBA: the six level-0 tiles with natural outlines and their
 * measured colours, and the climate zones laid on when given. Shared by the map on the ground and the planet map.
 */
export function worldMapPixels(globe: Globe, w: number, h: number, zones: ZoneMap | null = null): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h * 4);
  // Each sample's colour once, then blended between the samples round each pixel (`blendColours`) on the same side of
  // the shore, so ground, ice and snow run smooth into each other while coasts keep their natural outline from
  // `sampleNatural`.
  const colours = globe.map((t) => (t ? Array.from({ length: t.samples * t.samples }, (_, i) => sampleColour(t, i)) : null));
  for (let y = 0; y < h; y++) {
    const lat = ((90 - (180 * (y + 0.5)) / h) * Math.PI) / 180;
    for (let x = 0; x < w; x++) {
      const lon = ((-180 + (360 * (x + 0.5)) / w) * Math.PI) / 180;
      const d = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)] as const;
      const s = sampleNatural(globe, d);
      if (!s) continue;
      const { face, u, v } = faceOf(d);
      const own = colours[face];
      const wet = (k: number) => { const c = COVERS[s.tile.cover[k]!]; return c === "water" || c === "hydrocarbon"; };
      const side = wet(s.i);
      const ground = (own && globe[face] === s.tile && blendColours(s.tile.samples, u, v, (k) => (wet(k) === side ? own[k]! : null))) || sampleColour(s.tile, s.i);
      const col = withZone(ground, zones, d);
      const k = (y * w + x) * 4;
      out[k] = col[0];
      out[k + 1] = col[1];
      out[k + 2] = col[2];
      out[k + 3] = 255;
    }
  }
  return out;
}

/** The unit direction of a latitude and longitude, degrees. */
export function dirOfLatLon(lat_deg: number, lon_deg: number): [number, number, number] {
  const a = (lat_deg * Math.PI) / 180;
  const b = (lon_deg * Math.PI) / 180;
  return [Math.cos(a) * Math.cos(b), Math.cos(a) * Math.sin(b), Math.sin(a)];
}

/** The centre direction of a zones cell (the kernel's `Grid::new` order), for tests and checks. */
export function zoneCellCentre(n: number, cell: number): [number, number, number] {
  const face = Math.floor(cell / (n * n));
  const r = cell - face * n * n;
  const j = Math.floor(r / n);
  const i = r - j * n;
  return direction(face, -1 + (2 * (i + 0.5)) / n, -1 + (2 * (j + 0.5)) / n);
}
