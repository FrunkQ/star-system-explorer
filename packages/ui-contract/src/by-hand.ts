// Add by hand, first cut (parity audit P5a, Alex 1 Dec 2026: "useful to hand craft systems for testing"): a system put
// at a point on the Your systems map, and a construct put under the pointer on the system chart. Close enough is the
// aim (Alex: "good for initial population... getting them close enough"); dragging and typing stay the exact tools.
// Pure helpers only: the kernel makes the system (adopt) and the construct (create, then one flight-log piece that
// parks it), and every figure it draws is the kernel's.
import type { Json } from "./json.ts";
import type { MapPoint } from "./your-systems.ts";
import type { ConstructTemplate } from "./constructs.ts";
import { constant } from "./sheet.ts";

// ── Systems on the map ──

/** The map's frame as `layoutSystems` gives it: where a map unit lands in drawing units. */
export interface MapLayoutFrame {
  unitsPerPx: number;
  centre: [number, number];
}

/** The point on the map under a drawing point (the inverse of the layout; y up on the map, down on the page). */
export function mapPointAt(f: MapLayoutFrame, size: number, px: number, py: number, z = 0): MapPoint {
  return { x: f.centre[0] + (px - size / 2) * f.unitsPerPx, y: f.centre[1] - (py - size / 2) * f.unitsPerPx, z };
}

/** The drawing point of a map point, lifted by its height as the layout draws it. */
export function drawAt(f: MapLayoutFrame, size: number, p: MapPoint): { px: number; py: number; pz: number } {
  const k = 1 / f.unitsPerPx;
  return { px: size / 2 + (p.x - f.centre[0]) * k, py: size / 2 - (p.y - f.centre[1]) * k, pz: p.z * k };
}

/**
 * "Add near here": a point at a bearing and distance from another, and a height above or below the map. Bearing 0 is
 * up the map (+y), 90 is across to the right (+x), as a chart reads; the distance is along the map, in its units.
 */
export function pointNear(from: MapPoint, bearing_deg: number, distance: number, height = 0): MapPoint {
  const b = (bearing_deg * Math.PI) / 180;
  return { x: from.x + distance * Math.sin(b), y: from.y + distance * Math.cos(b), z: from.z + height };
}

/** Bearing (0 to 360, 0 up the map) and distance along the map from one point to another. */
export function bearingTo(from: MapPoint, to: MapPoint): { bearing_deg: number; distance: number } {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const b = (Math.atan2(dx, dy) * 180) / Math.PI;
  return { bearing_deg: (b + 360) % 360, distance: Math.hypot(dx, dy) };
}

/** The placed system nearest a point (along the map), for the readout "3.2 pc from Kestrel, bearing 40°". */
export function nearestPlaced<T extends { position: MapPoint | null }>(list: readonly T[], p: MapPoint): { system: T; bearing_deg: number; distance: number } | null {
  let best: { system: T; bearing_deg: number; distance: number } | null = null;
  for (const s of list) {
    if (!s.position) continue;
    const b = bearingTo(s.position, p);
    if (!best || b.distance < best.distance) best = { system: s, ...b };
  }
  return best;
}

/** The fact a placed system keeps: where it sits on the map, and the unit, as a V3 starmap's position is kept. */
export const POSITION_FIELD = "system.position_map_units";
export const POSITION_UNIT_FIELD = "system.position_unit";

/** A hand-placed system's position edits (one change, one Undo). The unit is the map's, or parsecs on an empty map. */
export function positionEdits(p: MapPoint, unit: string | null, before: MapPoint | null): { field: string; value: Json; before: Json }[] {
  const r = (v: number) => Math.round(v * 1000) / 1000;
  const value = { x: r(p.x), y: r(p.y), z: r(p.z) };
  const was = before ? { x: before.x, y: before.y, z: before.z } : null;
  return [
    { field: POSITION_FIELD, value, before: was },
    { field: POSITION_UNIT_FIELD, value: unit ?? "pc", before: null },
  ];
}

/** A star to start a placed system from: a birth mass and an age the kernel's star life puts in its steady years. */
export interface StarStart {
  label: string;
  mass_msun: number;
  age_gyr: number;
}

/** What `adopt` is asked for a system placed by hand: grown round the chosen star (its worlds arrive), with a seed of its own. */
export function placedFormation(root: string, name: string, star: StarStart | null, at: MapPoint): { seed: string; system: string; star_pins?: { primary_mass: number }; inherit_pins?: { age_gyr: number } } {
  const seed = `${name.trim() || "placed"} ${[at.x, at.y, at.z].map((v) => Math.round(v * 100) / 100).join(" ")}`;
  return { seed, system: `${root}/sys:@${seedSlug(seed)}`, ...(star ? { star_pins: { primary_mass: star.mass_msun }, inherit_pins: { age_gyr: star.age_gyr } } : {}) };
}

/** A seed as an address key, as Make a system writes one. */
export function seedSlug(t: string): string {
  return (
    t
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._:-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "seed"
  );
}

/** A star alone (for the GM to add every world by hand), as the V3 importer's door takes it: the one way an authored star enters the chronicle today. */
export function starAloneSave(name: string, star: { mass_kg: number; radius_m: number; teff_k: number; age_gyr: number }, at: MapPoint): string {
  const n = name.trim() || "New system";
  const id = seedSlug(`${n} ${Math.round(at.x * 100)} ${Math.round(at.y * 100)} ${Math.round(at.z * 100)}`);
  return JSON.stringify({
    id: `sys-${id}`,
    name: n,
    seed: id,
    epochT0: 0,
    age_Gyr: star.age_gyr,
    nodes: [{ id: "star", name: `${n} A`, parentId: null, kind: "body", roleHint: "star", massKg: star.mass_kg, radiusKm: star.radius_m / 1000, temperatureK: star.teff_k }],
  });
}

// ── Constructs on the chart ──

/** Where a construct goes: round the star at a distance, or at a world (in orbit above it, or on its ground). */
export type ConstructPlace = { around: "star"; system: string; a_au: number; angle_deg: number } | { around: "world"; world: string; label: string; radius_m: number; height_km: number; angle_deg: number };

/** The kinds that sit on a world's ground rather than in orbit (a pack's "site": a base, a claim, a dig). */
export const GROUND_KINDS: readonly string[] = ["site"];

/** The templates offered for a place: all of them; a ground kind only at a world, as it needs ground to sit on. */
export function templatesFor(templates: readonly ConstructTemplate[], place: ConstructPlace): { offered: ConstructTemplate[]; needWorld: ConstructTemplate[] } {
  const ground = (t: ConstructTemplate) => GROUND_KINDS.includes(t.kind);
  return place.around === "world" ? { offered: [...templates], needWorld: [] } : { offered: templates.filter((t) => !ground(t)), needWorld: templates.filter(ground) };
}

/** A first height for an orbit round a world: half its radius up, clear of a giant's air and a small moon's hills. */
export function firstHeightKm(radius_m: number): number {
  const h = radius_m / 2000;
  return h >= 100 ? Math.round(h / 10) * 10 : Math.max(1, Math.round(h));
}

/** The address the construct is made under: the world it is at, or the system round its star. */
export function constructUnder(place: ConstructPlace): string {
  return place.around === "world" ? place.world : place.system;
}

/**
 * The one flight-log piece that parks a new construct where it was put, from the date shown on: a circular orbit
 * round the star or the world at the angle it was dropped, or (for a ground kind) on the world's ground. Marked
 * authored: the GM put it there. The kernel places it from this on every date after.
 */
export function parkPiece(place: ConstructPlace, kind: string, at_s: number): Json {
  const why = "put there by hand";
  if (place.around === "world" && GROUND_KINDS.includes(kind)) return { from_s: at_s, mark: "authored", why, state: { kind: "landed", body: place.world, lat_deg: 0, lon_deg: 0 } };
  const around = place.around === "world" ? place.world : place.system;
  const a_m = place.around === "world" ? place.radius_m + place.height_km * 1000 : place.a_au * constant("au");
  return { from_s: at_s, mark: "authored", why, state: { kind: "orbit", around, elements: { a_m, e: 0, mean_longitude_deg: Math.round(place.angle_deg * 100) / 100, epoch_s: at_s } } };
}

/** Where it went, in words: "round the star at 1.2 AU", "400 km above Mars", "on the ground of Europa". */
export function placeWords(place: ConstructPlace, kind: string, star: string, au: (a: number) => string): string {
  if (place.around === "star") return `round ${star} at ${au(place.a_au)}`;
  if (GROUND_KINDS.includes(kind)) return `on the ground of ${place.label}`;
  return `${place.height_km} km above ${place.label}`;
}
