// The Local galaxy map (LG1, parity F1, F1a and F2: SSE3's starmap, done again): the campaign's systems and the
// galaxy's own stars round them in one space, seen in any view. Pure helpers only: the turn and depth stretch of the
// 3D views, the grids on the map's plane (square, hex and the Traveller sector hexes), the kernel's `local_stars`
// read, and how the galaxy's stars are laid round a system on the map. Every position and velocity is the kernel's.
import type { Json } from "./json.ts";
import type { MapPoint } from "./your-systems.ts";
import type { SiteHistory } from "./galaxy.ts";
import { sayNumber } from "./figures.ts";
import { systemShort } from "./voyage.ts";

// ── Turning the map ──

/** How the map is turned: `yaw_deg` about its up axis, `tilt_deg` 90 looking straight down, 0 edge-on. */
export interface MapTurn {
  yaw_deg: number;
  tilt_deg: number;
}

/** The shared "Seen from" choices as turns of the map (Free starts tilted and turns by dragging). */
export const MAP_TURNS: Readonly<Record<"above" | "tilted" | "edge" | "free", MapTurn>> = {
  above: { yaw_deg: 0, tilt_deg: 90 },
  tilted: { yaw_deg: -20, tilt_deg: 35 },
  edge: { yaw_deg: 0, tilt_deg: 0 },
  free: { yaw_deg: -30, tilt_deg: 30 },
};

/** A projected point: `x` across, `y` up the page (both in map units), `depth` away from the viewer (bigger is farther). */
export interface Projected {
  x: number;
  y: number;
  depth: number;
}

/**
 * A map point as a turned view shows it. `stretch` multiplies heights above and below the plane (the depth stretch
 * of SSE3's 3D map): a display aid only, never a distance. Seen from above (tilt 90) a height is invisible, and
 * edge-on (tilt 0) the plane is a line.
 */
export function projectPoint(p: MapPoint, turn: MapTurn, stretch = 1): Projected {
  const yaw = (turn.yaw_deg * Math.PI) / 180;
  const tilt = (Math.max(0, Math.min(90, turn.tilt_deg)) * Math.PI) / 180;
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const x = p.x * c - p.y * s;
  const y = p.x * s + p.y * c;
  const z = p.z * stretch;
  return { x, y: y * Math.sin(tilt) + z * Math.cos(tilt), depth: y * Math.cos(tilt) - z * Math.sin(tilt) };
}

/** A drag of `dx`, `dy` screen pixels turns the map: across turns it about its up axis, up and down tilts it. */
export function dragTurn(t: MapTurn, dx: number, dy: number, degPerPx = 0.4): MapTurn {
  const yaw = (((t.yaw_deg + dx * degPerPx + 180) % 360) + 360) % 360 - 180;
  return { yaw_deg: yaw, tilt_deg: Math.max(0, Math.min(90, t.tilt_deg + dy * degPerPx)) };
}

/** The frame that fits points into a square drawing `size` across with a margin: map units per drawing unit, and the centre. */
export function fitProjected(points: readonly Projected[], size: number, margin: number, minSpan: number): { unitsPerPx: number; cx: number; cy: number } {
  if (!points.length) return { unitsPerPx: minSpan / Math.max(1, size - 2 * margin), cx: 0, cy: 0 };
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const p of points) {
    x0 = Math.min(x0, p.x);
    x1 = Math.max(x1, p.x);
    y0 = Math.min(y0, p.y);
    y1 = Math.max(y1, p.y);
  }
  const span = Math.max(x1 - x0, y1 - y0, minSpan);
  return { unitsPerPx: span / Math.max(1, size - 2 * margin), cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
}

// ── Grids on the map's plane ──

/** A straight line on the map, in map units. */
export type MapSegment = [MapPoint, MapPoint];

/** The map's overlays, one choice (SSE3's list): squares, hexes, hexes with subsector borders, Traveller hexes with
 * their numbers, the compass (rings and bearings round the centre) with or without distances, and none. */
export const MAP_GRIDS = ["squares", "hex", "subsector", "traveller", "compass", "compass-scaled", "none"] as const;
export type MapGrid = (typeof MAP_GRIDS)[number];
export const MAP_GRID_WORDS: Readonly<Record<MapGrid, string>> = {
  squares: "Squares",
  hex: "Hex",
  subsector: "Subsector hex",
  traveller: "Traveller hex",
  compass: "Compass",
  "compass-scaled": "Compass with distances",
  none: "None",
};
/** How the overlay fades away from the middle (SSE3's falloff): by view (True and Vector fade like a HUD, the others
 * stay even), even, softly or fast. */
export const MAP_FADES = ["view", "even", "soft", "fast"] as const;
export type MapFade = (typeof MAP_FADES)[number];
export const MAP_FADE_WORDS: Readonly<Record<MapFade, string>> = { view: "as the view suits", even: "even", soft: "fades out", fast: "fades fast" };
/** Overlays that need a parsec in the map's unit (a hex is a parsec). */
export const PARSEC_GRIDS: readonly MapGrid[] = ["subsector", "traveller"];
/** Overlays drawn round the map's centre rather than laid along its axes. */
export const COMPASS_GRIDS: readonly MapGrid[] = ["compass", "compass-scaled"];

/** Square grid lines every `step` map units across the box [x0, y0, x1, y1] on the plane. */
export function squareGrid(box: readonly [number, number, number, number], step: number, max = 400): MapSegment[] {
  if (!(step > 0)) return [];
  const [x0, y0, x1, y1] = box;
  const out: MapSegment[] = [];
  for (let x = Math.ceil(x0 / step) * step; x <= x1 && out.length < max; x += step) out.push([{ x, y: y0, z: 0 }, { x, y: y1, z: 0 }]);
  for (let y = Math.ceil(y0 / step) * step; y <= y1 && out.length < max; y += step) out.push([{ x: x0, y, z: 0 }, { x: x1, y, z: 0 }]);
  return out;
}

/**
 * A hex's centre for column and row, `size` map units from flat side to flat side, flat-topped with odd columns half
 * a hex down (Traveller's layout: columns run across, rows down the page, so map y falls as the row rises).
 */
export function mapHexCentre(col: number, row: number, size: number): [number, number] {
  const r = size / Math.sqrt(3);
  const x = col * 1.5 * r;
  const y = -(row + (Math.abs(col) % 2 === 1 ? 0.5 : 0)) * size;
  return [x, y];
}

/** The column and row of the hex holding a map point (the inverse of `mapHexCentre`, nearest centre wins). */
export function hexAt(x: number, y: number, size: number): [number, number] {
  const r = size / Math.sqrt(3);
  const c0 = Math.round(x / (1.5 * r));
  let best: [number, number] = [c0, 0];
  let bestD = Infinity;
  for (const col of [c0 - 1, c0, c0 + 1]) {
    const off = Math.abs(col) % 2 === 1 ? 0.5 : 0;
    const row0 = Math.round(-y / size - off);
    for (const row of [row0 - 1, row0, row0 + 1]) {
      const [hx, hy] = mapHexCentre(col, row, size);
      const d = (hx - x) ** 2 + (hy - y) ** 2;
      if (d < bestD) [bestD, best] = [d, [col, row]];
    }
  }
  return best;
}

/** The outlines of every hex whose centre lies in the box: each hex's six edges (shared edges drawn twice, as SVG lets them overlap). */
/** Hex centres (column, row and place) covering the box, nearest the middle first, at most `max`. */
export function hexCentres(box: readonly [number, number, number, number], size: number, max = 1000): { col: number; row: number; x: number; y: number }[] {
  if (!(size > 0)) return [];
  const [x0, y0, x1, y1] = box;
  const r = size / Math.sqrt(3);
  const cols = [Math.floor(x0 / (1.5 * r)) - 1, Math.ceil(x1 / (1.5 * r)) + 1] as const;
  const rows = [Math.floor(-y1 / size) - 1, Math.ceil(-y0 / size) + 1] as const;
  if ((cols[1] - cols[0] + 1) * (rows[1] - rows[0] + 1) > 200_000) return [];
  // Too many to draw: keep the ones nearest the middle, so a cap trims the edges evenly, never one side.
  const mx = (x0 + x1) / 2;
  const my = (y0 + y1) / 2;
  const out: { col: number; row: number; x: number; y: number; d: number }[] = [];
  for (let col = cols[0]; col <= cols[1]; col++) {
    for (let row = rows[0]; row <= rows[1]; row++) {
      const [x, y] = mapHexCentre(col, row, size);
      if (x < x0 - r || x > x1 + r || y < y0 - size || y > y1 + size) continue;
      out.push({ col, row, x, y, d: Math.max(Math.abs(x - mx), Math.abs(y - my)) });
    }
  }
  out.sort((a, b) => a.d - b.d || a.x - b.x || a.y - b.y);
  return out.slice(0, Math.max(0, max)).map(({ col, row, x, y }) => ({ col, row, x, y }));
}

/** Hex outlines covering the box, `size` from flat side to flat side, at most `max` lines (nearest the middle). */
export function hexGrid(box: readonly [number, number, number, number], size: number, max = 3000): MapSegment[] {
  const r = size / Math.sqrt(3);
  const out: MapSegment[] = [];
  for (const { x: cx, y: cy } of hexCentres(box, size, Math.floor(max / 3))) {
    // Three edges per hex (top, upper right, lower right) tile the plane without drawing any edge twice.
    const v = (k: number): MapPoint => ({ x: cx + r * Math.cos((Math.PI / 3) * k), y: cy + r * Math.sin((Math.PI / 3) * k), z: 0 });
    out.push([v(1), v(2)], [v(0), v(1)], [v(5), v(0)]);
  }
  return out;
}

/** Traveller's sector and subsector: 32 columns by 40 rows, in 4 by 4 subsectors of 8 by 10 (the hex is a parsec). */
export const TRAVELLER_SECTOR = { cols: 32, rows: 40, sub_cols: 8, sub_rows: 10 } as const;

/** The Traveller hex code ("0101" to "3240") of a column and row counted from the map's own hex 0,0 as 0101. */
export function travellerHex(col: number, row: number): { hex: string; sector: [number, number]; subsector: string } {
  const S = TRAVELLER_SECTOR;
  const sx = Math.floor(col / S.cols);
  const sy = Math.floor(row / S.rows);
  const c = col - sx * S.cols;
  const r = row - sy * S.rows;
  const letter = "ABCDEFGHIJKLMNOP"[Math.floor(r / S.sub_rows) * 4 + Math.floor(c / S.sub_cols)]!;
  return { hex: `${String(c + 1).padStart(2, "0")}${String(r + 1).padStart(2, "0")}`, sector: [sx, sy], subsector: letter };
}

/** The subsector boundaries crossing the box, for a hex of `size`: the heavier lines of a Traveller map. */
export function subsectorLines(box: readonly [number, number, number, number], size: number, max = 200): MapSegment[] {
  if (!(size > 0)) return [];
  const S = TRAVELLER_SECTOR;
  const r = size / Math.sqrt(3);
  const [x0, y0, x1, y1] = box;
  const out: MapSegment[] = [];
  // Between columns c-1 and c: halfway between their centres.
  const cw = S.sub_cols * 1.5 * r;
  for (let k = Math.ceil((x0 + 0.75 * r) / cw); k * cw - 0.75 * r <= x1 && out.length < max; k++) {
    const x = k * cw - 0.75 * r;
    out.push([{ x, y: y0, z: 0 }, { x, y: y1, z: 0 }]);
  }
  const rh = S.sub_rows * size;
  for (let k = Math.ceil((-y1 + 0.5 * size) / rh); k * rh - 0.5 * size <= -y0 && out.length < max; k++) {
    const y = -(k * rh - 0.5 * size);
    out.push([{ x: x0, y, z: 0 }, { x: x1, y, z: 0 }]);
  }
  return out;
}

/** A round distance ladder (1, 2, 5 times a power of ten) for `count` rings out to about `reach`. */
export function niceRings(reach: number, count = 6): number[] {
  if (!(reach > 0) || !Number.isFinite(reach)) return [];
  const want = reach / count;
  const p = 10 ** Math.floor(Math.log10(want));
  const step = [1, 2, 5, 10].map((m) => m * p).find((v) => v >= want * 0.999) ?? 10 * p;
  const out: number[] = [];
  for (let v = step; v <= reach * 1.0001 && out.length < 40; v += step) out.push(v);
  return out;
}

/** The compass overlay round a centre: rings out to `reach` (round distances when `scaled`, else six even ones),
 * spokes every 15 degrees, and the bearings (0 up the map, clockwise, as the placing readout counts them). */
export function compassGrid(centre: MapPoint, reach: number, scaled: boolean): { rings: MapSegment[]; spokes: MapSegment[]; ringLabels: { at: MapPoint; value: number }[]; bearings: { at: MapPoint; deg: number }[] } {
  const radii = scaled ? niceRings(reach) : reach > 0 ? Array.from({ length: 6 }, (_, i) => (reach * (i + 1)) / 6) : [];
  const outer = radii.length ? radii[radii.length - 1]! : 0;
  const at = (rad: number, deg: number): MapPoint => {
    const a = (deg * Math.PI) / 180;
    return { x: centre.x + rad * Math.sin(a), y: centre.y + rad * Math.cos(a), z: 0 };
  };
  const rings: MapSegment[] = [];
  for (const rad of radii) for (let k = 0; k < 72; k++) rings.push([at(rad, k * 5), at(rad, (k + 1) * 5)]);
  const spokes: MapSegment[] = [];
  for (let k = 0; k < 24; k++) spokes.push([at(radii[0] ?? 0, k * 15), at(outer, k * 15)]);
  const ringLabels = scaled ? radii.map((value) => ({ at: at(value, 150), value })) : [];
  const bearings = outer ? [0, 45, 90, 135, 180, 225, 270, 315].map((deg) => ({ at: at(outer * 1.07, deg), deg })) : [];
  return { rings, spokes, ringLabels, bearings };
}

/** One parsec in the map's own unit (Traveller's hex), when the unit is known. */
export function parsecInUnit(unit: string | null): number | null {
  if (unit === "pc") return 1;
  if (unit === "ly") return 3.261563777;
  return null;
}

// ── The galaxy's stars round a system ──

export interface LocalStar {
  address: string;
  pinned: boolean;
  centre: boolean;
  /** The campaign system this star is the slot of, if any. */
  system: string | null;
  /** From the centre, pc: x toward the galaxy's centre, z its north pole. */
  xyz_pc: [number, number, number];
  distance_pc: number;
  /** Against the centre, km/s, same axes. */
  v_kms: [number, number, number];
  radial_kms: number;
  mass_msun: number;
  companions: number;
  phase: string;
  teff_k: number;
  luminosity_lsun: number;
}

export interface LocalStars {
  t_myr: number;
  radius_pc: number;
  centre: { system: string | null; star: string | null };
  total: number;
  stars: LocalStar[];
  systems: { system: string; star: string | null; xyz_pc: [number, number, number] | null; v_kms: [number, number, number] | null }[];
  /** The centre's own motion against the local standard of rest, km/s, same axes (zero when the kernel gave none). */
  centre_v_lsr_kms: [number, number, number];
}

const num = (v: unknown, d = 0): number => (typeof v === "number" && Number.isFinite(v) ? v : d);
const v3 = (v: unknown): [number, number, number] | null => (Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === "number" && Number.isFinite(x)) ? (v as [number, number, number]) : null);

/** The kernel's `local_stars` answer as the map reads it; null when it holds no star list. */
export function readLocalStars(j: Json): LocalStars | null {
  const o = j as Record<string, unknown> | null;
  if (!o || !Array.isArray(o.stars)) return null;
  const stars: LocalStar[] = [];
  for (const s of o.stars as Record<string, unknown>[]) {
    const xyz = v3(s.xyz_pc);
    if (!xyz || typeof s.address !== "string") continue;
    stars.push({
      address: s.address,
      pinned: s.pinned === true,
      centre: s.centre === true,
      system: typeof s.system === "string" ? s.system : null,
      xyz_pc: xyz,
      distance_pc: num(s.distance_pc),
      v_kms: v3(s.v_kms) ?? [0, 0, 0],
      radial_kms: num(s.radial_kms),
      mass_msun: num(s.mass_msun),
      companions: num(s.companions),
      phase: typeof s.phase === "string" ? s.phase : "",
      teff_k: num(s.teff_k),
      luminosity_lsun: num(s.luminosity_lsun),
    });
  }
  const c = (o.centre ?? {}) as Record<string, unknown>;
  const systems = Array.isArray(o.systems)
    ? (o.systems as Record<string, unknown>[]).filter((s) => typeof s.system === "string").map((s) => ({ system: s.system as string, star: typeof s.star === "string" ? s.star : null, xyz_pc: v3(s.xyz_pc), v_kms: v3(s.v_kms) }))
    : [];
  return { t_myr: num(o.t_myr), radius_pc: num(o.radius_pc), centre: { system: typeof c.system === "string" ? c.system : null, star: typeof c.star === "string" ? c.star : null }, total: num(o.total, stars.length), stars, systems, centre_v_lsr_kms: v3(c.v_lsr_kms) ?? [0, 0, 0] };
}

/**
 * Where a galaxy star goes on the campaign's map: laid round the centre system's own map place, in the map's unit,
 * the map's x toward the galaxy's centre and its z the galaxy's north. Null when the map's unit is not a length the
 * galaxy knows (a made-up unit), since then a parsec has no size on the map.
 */
export function starOnMap(s: Pick<LocalStar, "xyz_pc">, centre: MapPoint, unit: string | null): MapPoint | null {
  const k = parsecInUnit(unit ?? "pc");
  if (k === null) return null;
  return { x: centre.x + s.xyz_pc[0] * k, y: centre.y + s.xyz_pc[1] * k, z: centre.z + s.xyz_pc[2] * k };
}

/** A star's dot size on a map: the cube root of its light keeps a red dwarf visible beside an A star. */
export function starDot(lum_lsun: number, base = 1.4): number {
  return base + 1.6 * Math.cbrt(Math.max(1e-4, Math.min(1e4, lum_lsun)));
}

// ── Motion ──

/** One km/s in parsecs per million years (a parsec is 3.0857e13 km, a million years 3.15576e13 s). */
export const KMS_IN_PC_PER_MYR = 3.15576e13 / 3.0857e13;
/** The time spans the map's arrows can show, Myr (0: no arrows). */
export const MOTION_SPANS_MYR = [0, 0.01, 0.1, 1] as const;
export const MOTION_SPAN_WORDS: Readonly<Record<number, string>> = { 0: "no arrows", 0.01: "10,000 years", 0.1: "100,000 years", 1: "a million years" };
/** What the arrows move against: the centre system, or the local standard of rest (the average of the stars round it). */
export const MOTION_FRAMES = ["centre", "lsr"] as const;
export type MotionFrame = (typeof MOTION_FRAMES)[number];

/**
 * A star's arrow on the map: how far it goes in `span_myr` at its present velocity, in the map's unit and axes (x toward
 * the galaxy's centre, z its north), against the centre or, given the centre's own motion, against the local standard
 * of rest. A straight heading, not the curved path; null with no span or a made-up unit.
 */
export function motionOnMap(v_kms: readonly [number, number, number], span_myr: number, unit: string | null, centre_v_lsr_kms?: readonly [number, number, number]): MapPoint | null {
  const k = parsecInUnit(unit ?? "pc");
  if (k === null || !(span_myr > 0)) return null;
  const f = KMS_IN_PC_PER_MYR * span_myr * k;
  const c = centre_v_lsr_kms ?? [0, 0, 0];
  return { x: (v_kms[0] + c[0]) * f, y: (v_kms[1] + c[1]) * f, z: (v_kms[2] + c[2]) * f };
}

/** The reaches the map offers for the galaxy's stars (pc). */
export const LOCAL_REACHES_PC = [5, 10, 15, 25] as const;

/** Distance between two map points, in the map's units; `flat` leaves height out (SSE3's "ignore depth for distances"). */
export function mapDistance(a: MapPoint, b: MapPoint, flat = false): number {
  return Math.hypot(a.x - b.x, a.y - b.y, flat ? 0 : a.z - b.z);
}

/** LG2: an arrow's head as an SVG path, two strokes `size` long, 30 degrees back from the tip `q` of a line from `p`. */
export function arrowHead(p: { x: number; y: number }, q: { x: number; y: number }, size: number): string {
  const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
  const ux = (q.x - p.x) / len;
  const uy = (q.y - p.y) / len;
  return `M${q.x - size * (ux * 0.87 - uy * 0.5)} ${q.y - size * (uy * 0.87 + ux * 0.5)} L${q.x} ${q.y} L${q.x - size * (ux * 0.87 + uy * 0.5)} ${q.y - size * (uy * 0.87 - ux * 0.5)}`;
}

const AU_IN_PC = 206_264.806;
/** A time from now in words: "1.2 million years ago", "in 300,000 years". */
function whenWords(t_myr: number, now_myr: number): string {
  const d = t_myr - now_myr;
  const yr = Math.abs(d) * 1e6;
  const n = yr >= 1e6 ? `${sayNumber(yr / 1e6, 2)} million years` : `${sayNumber(yr, 2)} years`;
  return d < 0 ? `${n} ago` : `in ${n}`;
}

/**
 * LG2: a system's close passes in plain words, from `site_history`: the real ones of the campaign's lived time
 * (each a star of the galaxy's own field, by name), how many were drawn in the rest of the window, the closest of all
 * and what it strips, and any of the system's own worlds a pass would take.
 */
export function closePassWords(h: SiteHistory): { real: string; lines: string[]; closest: string | null; worlds: string[] } {
  const enc = h.hits.filter((x) => x.kind === "encounter" && x.passage);
  const span = h.real_passes;
  const realHits = enc.filter((x) => x.id.includes("/pass/"));
  const real = span
    ? realHits.length
      ? `${realHits.length} real pass${realHits.length === 1 ? "" : "es"} in this campaign's time`
      : "No star of the galaxy's own has passed close in this campaign's time"
    : "";
  const lines = realHits.map((x) => {
    const [b, v, m] = x.passage!;
    const who = x.id.split("/pass/")[1] ?? "";
    return `${systemShort(who)}: ${sayNumber(m, 2)} suns, ${sayNumber(b * AU_IN_PC, 2)} au away at ${sayNumber(v, 2)} km/s, ${whenWords(x.occurred_myr, h.now_myr)}`;
  });
  const drawn = enc.length - realHits.length;
  if (drawn) lines.push(`${drawn} more drawn from the galaxy's rate over the rest of the window, as the field's stars would pass`);
  const by = new Map((h.passes ?? []).map((p) => [p.id, p]));
  const near = enc.slice().sort((a, b) => a.passage![0] - b.passage![0])[0];
  let closest: string | null = null;
  if (near) {
    const [b, v, m] = near.passage!;
    const p = by.get(near.id);
    const edge = p && Number.isFinite(p.strips_beyond_au) ? `; it unbinds anything orbiting beyond ${sayNumber(p.strips_beyond_au, 2)} au` : "";
    closest = `Closest: a ${sayNumber(m, 2)} sun star ${sayNumber(b * AU_IN_PC, 2)} au away at ${sayNumber(v, 2)} km/s, ${whenWords(near.occurred_myr, h.now_myr)}${near.id.includes("/pass/") ? " (real)" : " (drawn)"}${edge}`;
  }
  const worlds = [...new Set((h.passes ?? []).flatMap((p) => p.worlds_beyond))];
  return { real, lines, closest, worlds };
}
