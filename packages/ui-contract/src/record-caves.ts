// The caves a world is known for (GU10d): what the kernel's `record_caves` found by searching the whole world once (its
// deepest cave, so far), and where in one a person may be put down.
import { say, sayNumber } from "./figures.ts";
import type { Json } from "./json.ts";
import type { Landmark } from "./landing.ts";

/** One hollow of a record cave: a line with a floor, a width and a height; of one point, a round room or a pit. */
export interface RecordPart {
  id: string;
  /** way-in, pit, great-pit, gallery, side-passage, hall, river-passage or great-hall. */
  kind: string;
  points: { x_m: number; y_m: number; floor_m: number }[];
  half_m: number;
  high_m: number;
  open: boolean;
}
/** Water going down a pit. */
export interface RecordFall {
  part: string;
  x_m: number;
  y_m: number;
  top_m: number;
  foot_m: number;
}
/** A record cave as the kernel gives it, its places measured from the site. */
export interface RecordCave {
  id: string;
  record: string;
  name: string;
  rock: string;
  lat_deg: number;
  lon_deg: number;
  ground_m: number;
  depth_m: number;
  length_m: number;
  deepest_pit_m: number;
  widest_hall_m: number;
  one_in: number;
  stream_m3_s: number;
  liquid: string | null;
  /** The rock layers its walls cut through (ground-beds.ts reads them), heights along the bedding from the way in. */
  beds: { seed: number; bed_m: number; contrast: number; hard_share: number; soluble_share: number; dip_deg: number; dip_dir_rad: number } | null;
  parts: RecordPart[];
  falls: RecordFall[];
  /** The light a visitor's lamp throws on the walls of the hollow it stands in, lux, and its colour, K. */
  lamp_lux: number;
  lamp_k: number;
  cause: string;
  label?: { id: string; address?: string; name: string; notable?: boolean };
}

/** The record caves in a `record_caves_found` reply. */
export function recordCaves(found: Json | null): RecordCave[] {
  const c = (found as { caves?: unknown } | null)?.caves;
  return Array.isArray(c) ? (c as RecordCave[]).filter((x) => Array.isArray(x.parts) && x.parts.length > 0) : [];
}

/** Whether any part of a cave comes within `reach_m` of the site. */
export const recordNear = (c: RecordCave, reach_m: number): boolean => c.parts.some((p) => p.points.some((q) => Math.hypot(q.x_m, q.y_m) < reach_m));

/** What a player standing on a world may be given of its caves: the rock of one under their feet, and no word of what it is or that it is the world's deepest. */
export const cavesForPlayers = (caves: readonly RecordCave[]): RecordCave[] => caves.filter((c) => recordNear(c, 5000)).map(({ label: _, ...c }) => ({ ...c, record: "", name: "", cause: "", one_in: 0 }));

/** A record cave among a world's landmarks, at its way in: on the one list of points of interest like any of them. */
export function landmarkOfCave(c: RecordCave): Landmark {
  const original = c.label?.name ?? c.name;
  return { id: c.label?.id ?? c.id, address: c.label?.address ?? "", kind: c.record, lat_deg: c.lat_deg, lon_deg: c.lon_deg, extent_km: c.depth_m / 1000, height_m: c.ground_m, cause: caveWords(c), original_name: original, name: original, remarkable: [c.name.toLowerCase()] };
}

/** What makes it worth the trip, and how rare it is. */
export function caveWords(c: RecordCave): string {
  const m = (v: number) => say(v, "length", undefined, { sig: 2 }).text;
  const many = c.one_in >= 2 ? ` One of about ${sayNumber(c.one_in, 2)} caves like it on this world, and by far the deepest.` : "";
  return `The deepest cave on this world: ${m(c.depth_m)} down, by pits of up to ${m(c.deepest_pit_m)}, with a hall ${m(c.widest_hall_m)} across at the bottom.${many}`;
}

/** A place in a cave to be put down at, and which way to look (radians from east). */
export interface CaveStop {
  id: string;
  name: string;
  x: number;
  y: number;
  floor_m: number;
  yaw: number;
  pitch: number;
}

/** How far back from a cave's own middle a person is put down, m. */
const ASIDE_M = 0.6;

/** The places in a cave worth being put down at, from the top down: the lip of its great pit, its halls, its river. */
export function caveStops(c: RecordCave): CaveStop[] {
  const out: CaveStop[] = [];
  const first = c.parts[0]?.points[0];
  c.parts.forEach((p, i) => {
    const at = p.points[0]!;
    if (p.kind === "way-in" && c.parts[1]) {
      const to = c.parts[1].points[1] ?? c.parts[1].points[0]!;
      out.push({ id: p.id, name: "Foot of the way in", x: at.x_m, y: at.y_m, floor_m: at.floor_m, yaw: Math.atan2(to.y_m - at.y_m, to.x_m - at.x_m), pitch: 0 });
    }
    if (p.kind === "great-pit") {
      // On the lip, where the gallery that feeds it ends.
      const g = c.parts.slice(0, i).reverse().find((q) => q.kind === "gallery");
      const e = g?.points[g.points.length - 1];
      if (e) {
        const l = Math.hypot(at.x_m - e.x_m, at.y_m - e.y_m) || 1;
        const back = 0.25 * p.half_m + 1.5;
        out.push({ id: `${p.id}.lip`, name: "Lip of the great pit", x: e.x_m - (back * (at.x_m - e.x_m)) / l, y: e.y_m - (back * (at.y_m - e.y_m)) / l, floor_m: e.floor_m, yaw: Math.atan2(at.y_m - e.y_m, at.x_m - e.x_m), pitch: -0.25 });
      }
      out.push({ id: p.id, name: "Foot of the great pit", x: at.x_m + 0.5 * p.half_m, y: at.y_m, floor_m: at.floor_m, yaw: Math.PI, pitch: 0.9 });
    }
    if (p.kind === "river-passage") {
      const [a, b] = [p.points[1] ?? at, p.points[2] ?? p.points[1] ?? at];
      out.push({ id: p.id, name: "River passage", x: a.x_m, y: a.y_m, floor_m: a.floor_m, yaw: Math.atan2(b.y_m - a.y_m, b.x_m - a.x_m), pitch: 0 });
    }
    if (p.kind === "great-hall") {
      const yaw = Math.atan2(at.y_m - (first?.y_m ?? 0), at.x_m - (first?.x_m ?? 0));
      out.push({ id: p.id, name: "Great hall", x: at.x_m - 0.6 * p.half_m * Math.cos(yaw), y: at.y_m - 0.6 * p.half_m * Math.sin(yaw), floor_m: at.floor_m, yaw, pitch: 0.15 });
    }
  });
  // A little back from the spot: the walls are drawn in rings about it, and an eye level with a ring's own corners drew
  // the faces between them flat.
  return out.map((s) => ({ ...s, x: s.x - ASIDE_M * Math.cos(s.yaw + 0.5), y: s.y - ASIDE_M * Math.sin(s.yaw + 0.5) }));
}
