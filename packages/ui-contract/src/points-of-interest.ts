// Points of interest on a world (NAV1, on-planet navigation by map; Alex 7 Dec 2026).
//
// Nothing here generates a feature. Every point is one the kernel already found and labelled: the survey register's
// world-scale features (oceans, ranges, big craters; `survey_surface`), a region scan's labelled stamps, rivers and
// register features (`read_ground_character` with a site at or above the stamped size, GU3d), and the cave openings
// the cave survey cuts. This file only turns those answers into one list, keeps the ones found round each place
// visited for the page's life, and says how each is named. It is shared by the Land screen's map and the photoreal
// ladder's point-of-interest shots (scripts/trailer/ladder.mjs), so both pick the same points the same way.
//
// Names: the kernel's name is shown as it gives it (an IAU name, a typed rename, or the campaign's naming rules on a
// made-up world). On a world with measured heights (the body fact `surface.heights`, L7) a feature the kernel made up
// below the data is shown by what it is ("crater, 1.2 km") and never by a made-up name, so a real place never gets an
// invented one. Typing a name over it (the kernel's one `rename` op) is the way to name it.
//
// Places (NAV5): a GM marks a place by hand (a city, a site, a landing spot) as one thing of the collapse engine's
// authored `place` level, at `<body>/feature:@<slug>` (kernel `make_thing`, packs/base-surface/levels.json), named with
// the same one `rename`. The world's system read (`resolved_system`) carries them like every other thing's facts, so
// they come back with the campaign file and nothing here keeps them.
//
// Kept features (R3, one collapse engine): what a scan finds, and any feature someone visits, names or edits, is a thing
// on record in the same way, at `<body>/feature:<kind>@<key>` (kernel `keep_scan`, `keep_thing`). They come back by the
// same read, and a kept point stands in place of the drawn one with its id.

import type { Landmark } from "./landing.ts";
import { say } from "./figures.ts";
import type { Json } from "./json.ts";

/** One point of interest as the map draws it. */
export interface PointOfInterest {
  /** The kernel's label id (`<kind>@<key>`, `iau@<n>`, a register id, or `cave@<passage>`). */
  id: string;
  /** The feature's address on the body (`<body>/feature:<id>`), when the kernel gives one. */
  address?: string;
  kind: string;
  /** The name to show, or null when the point is shown by its kind alone (see the names rule above). */
  name: string | null;
  lat_deg: number;
  lon_deg: number;
  /** Across, m. */
  size_m: number;
  /** Prominent enough to mark unasked (the kernel's labels table). */
  notable: boolean;
  /** Which read found it. */
  from: "register" | "landform" | "river" | "cave" | "place";
  /** It is on the world's record: found by a scan, visited, named or edited, and never redrawn. */
  kept?: boolean;
}

/** What a hand-made place may be (its `feature.kind`); the first is the default. Free text is accepted too. */
export const PLACE_KINDS = ["site", "city", "settlement", "base", "landing", "ruin", "wreck", "anomaly"] as const;

type FactsByAddress = Readonly<Record<string, Readonly<Record<string, Json>>>>;

/** A world's hand-made places, from its system read's facts (`resolved_system` facts by address). */
export function poisFromPlaces(facts: FactsByAddress, body: string): PointOfInterest[] {
  return poisFromRecord(facts, body).filter((p) => p.from === "place");
}

/** Everything on record on a world's ground: hand-made places, and the generated features kept (see the header). */
export function poisFromRecord(facts: FactsByAddress, body: string): PointOfInterest[] {
  const prefix = `${body}/feature:`;
  const out: PointOfInterest[] = [];
  for (const [address, f] of Object.entries(facts)) {
    if (!address.startsWith(prefix) || address.indexOf("/", prefix.length) >= 0 || f["thing.level"] === undefined) continue;
    const id = address.slice(prefix.length);
    // Made by hand has an authored key and the one hand-made level; a generated feature's key says its kind.
    const place = id.startsWith("@");
    if (place !== (f["thing.level"] === "place")) continue;
    const lat = f["place.lat"];
    const lon = f["place.lon"];
    if (typeof lat !== "number" || typeof lon !== "number") continue;
    const size = f["place.size"];
    // A typed name (the one `rename`) goes over the one the world gave it.
    const name = f["name.common"] || f["feature.name"];
    const kind = f["feature.kind"];
    out.push({
      id,
      address,
      kind: typeof kind === "string" && kind ? kind : place ? PLACE_KINDS[0] : id.slice(0, id.indexOf("@")),
      name: typeof name === "string" && name ? name : null,
      // Kept in radians (fact table, FR1); the map counts degrees.
      lat_deg: (lat * 180) / Math.PI,
      lon_deg: (lon * 180) / Math.PI,
      size_m: typeof size === "number" && size > 0 ? size : 0,
      notable: true,
      from: place ? "place" : f["thing.level"] === "cave" ? "cave" : "landform",
      kept: true,
    });
  }
  return out;
}

/** The authored key for a new place from its name (kernel rules: lower-case letters, digits and `-`, at most 48),
 * made unique among the keys `taken` on the world by a number after it. */
export function placeKey(name: string, taken: ReadonlySet<string>): string {
  const base = name.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 44).replace(/-+$/, "") || "place";
  let key = base;
  for (let n = 2; taken.has(key); n++) key = `${base}-${n}`;
  return key;
}

/** The region scan the map runs round a place: wide enough for a hop's neighbourhood, coarse enough to be quick (a scan
 * costs about the region's cells; 60 km at 400 m is under a second natively on Mars). The ladder shoots with it too. */
export const POI_SCAN = { radius_m: 60000, min_size_m: 400 } as const;

/** Is this name one the kernel made up for a world whose ground is measured (so it must not be shown)? */
function madeUp(id: string, measured: boolean): boolean {
  // The climate's extremes are named for what they are (Hottest place), never made up.
  return measured && !id.startsWith("iau@") && !id.startsWith("climate@");
}

/** The survey register's landmarks (world scale) as points. */
export function poisFromLandmarks(list: readonly Landmark[], measured = false): PointOfInterest[] {
  return list.map((l) => {
    const typed = l.name !== undefined && l.name !== l.original_name;
    return {
      id: l.id,
      address: l.address,
      kind: l.kind,
      name: typed || l.authored || !madeUp(l.id, measured) ? (l.name ?? l.original_name) : null,
      lat_deg: l.lat_deg,
      lon_deg: l.lon_deg,
      size_m: l.extent_km * 1000,
      notable: l.remarkable.length > 0 || l.kind !== "crater",
      from: "register",
    };
  });
}

type Label = { id: string; address?: string; kind: string; name: string; notable: boolean };
/** The parts of a ground read with a site that carry labels (kernel ground.rs). */
export interface LabelledGroundRead {
  landforms?: { stamped?: { lat_deg: number; lon_deg: number; size_m: number; label?: Label }[]; landforms?: { lat_deg: number; lon_deg: number; size_m: number; label?: Label }[] };
  rivers?: { vertices?: { lat_deg: number; lon_deg: number; channel_width_m?: number; width_m?: number }[]; label?: Label }[];
  features?: { id: string; address?: string; kind: string; name: string; lat_deg: number; lon_deg: number; extent_km: number; notable?: boolean }[];
}

/** Every labelled feature in a ground read's site window (a region scan, or the few km Land reads round the eye). */
export function poisFromGroundRead(g: LabelledGroundRead, measured = false): PointOfInterest[] {
  const out: PointOfInterest[] = [];
  const named = (l: Label) => (madeUp(l.id, measured) ? null : l.name);
  for (const x of [...(g.landforms?.stamped ?? []), ...(g.landforms?.landforms ?? [])]) {
    const l = x.label;
    if (l) out.push({ id: l.id, ...(l.address ? { address: l.address } : {}), kind: l.kind, name: named(l), lat_deg: x.lat_deg, lon_deg: x.lon_deg, size_m: x.size_m, notable: l.notable, from: "landform" });
  }
  for (const r of g.rivers ?? []) {
    const l = r.label;
    const vs = r.vertices ?? [];
    // The middle of its run in the window: the place a press takes you to stand beside it.
    const at = vs[Math.floor(vs.length / 2)];
    if (!l || !at) continue;
    const width = Math.max(0, ...vs.map((v) => v.channel_width_m ?? v.width_m ?? 0));
    out.push({ id: l.id, ...(l.address ? { address: l.address } : {}), kind: l.kind, name: named(l), lat_deg: at.lat_deg, lon_deg: at.lon_deg, size_m: width || 50, notable: l.notable, from: "river" });
  }
  for (const f of g.features ?? []) {
    out.push({ id: f.id, ...(f.address ? { address: f.address } : {}), kind: f.kind, name: madeUp(f.id, measured) ? null : f.name, lat_deg: f.lat_deg, lon_deg: f.lon_deg, size_m: f.extent_km * 1000, notable: f.notable ?? true, from: "register" });
  }
  return out;
}

/** Cave openings (the cave survey's fallen roofs) as points: one a passage, by the passage's own id on its `body`. */
export function poisFromCaves(body: string, openings: readonly { passage: string; kind: string; lat_deg: number; lon_deg: number; width_m: number }[]): PointOfInterest[] {
  const seen = new Set<string>();
  const out: PointOfInterest[] = [];
  for (const o of openings) {
    const id = o.passage;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ id, address: `${body}/feature:${id}`, kind: o.kind, name: null, lat_deg: o.lat_deg, lon_deg: o.lon_deg, size_m: o.width_m, notable: true, from: "cave" });
  }
  return out;
}

/** Hand-made places first, then notable, then the biggest, then by id (the same order on every screen). */
export function poiOrder(list: readonly PointOfInterest[]): PointOfInterest[] {
  return [...list].sort((a, b) => Number(b.from === "place") - Number(a.from === "place") || Number(b.notable) - Number(a.notable) || b.size_m - a.size_m || a.id.localeCompare(b.id));
}

/** Up to `per` points, notable first, one of each kind, the biggest of each (the ladder's shot list). */
export function pickPois(list: readonly PointOfInterest[], per: number): PointOfInterest[] {
  const best = new Map<string, PointOfInterest>();
  for (const p of poiOrder(list)) if (!best.has(p.kind)) best.set(p.kind, p);
  return [...best.values()].slice(0, per);
}

/** What the map writes beside a point: its name, or its kind and size when it has no name to show. */
export function poiWords(p: PointOfInterest): string {
  const kind = `${p.kind.charAt(0).toUpperCase()}${p.kind.slice(1).replace(/-/g, " ")}`;
  return p.name ?? (p.size_m > 0 ? `${kind}, ${say(p.size_m, "length").text}` : kind);
}

/** Great-circle distance between two places on a world of radius `r_m`, m. */
export function surfaceDistance(lat1: number, lon1: number, lat2: number, lon2: number, r_m: number): number {
  const d = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * d) / 2) ** 2 + Math.cos(lat1 * d) * Math.cos(lat2 * d) * Math.sin(((lon2 - lon1) * d) / 2) ** 2;
  return 2 * r_m * Math.asin(Math.min(1, Math.sqrt(a)));
}

/**
 * A world's points as far as they have been read this page's life: the register once, and each region scanned. A
 * scan already covering a place is not run again. Kept in memory only: the kernel keeps its own reads (the survey and
 * the ground read are kept stages), and what a scan finds is saved by the collapse engine's keep (`keep_scan`).
 */
export class WorldPois {
  readonly scans: { lat_deg: number; lon_deg: number; radius_m: number }[] = [];
  #byId = new Map<string, PointOfInterest>();
  #record = new Map<string, PointOfInterest>();
  readonly radius_m: number;
  constructor(radius_m: number) {
    this.radius_m = radius_m;
  }
  add(list: readonly PointOfInterest[], scan?: { lat_deg: number; lon_deg: number; radius_m: number }): void {
    for (const p of list) if (!this.#byId.has(p.id)) this.#byId.set(p.id, p);
    if (scan) this.scans.push(scan);
  }
  /** What is on the world's record as its latest system read has it (`poisFromRecord`): replaces the record read before
   * (a rename or a new place shows at once), and stands over the drawn point of the same id. */
  setRecord(list: readonly PointOfInterest[]): void {
    this.#record = new Map(list.map((p) => [p.id, p]));
  }
  /** Is a place already inside a scan, at least `margin_m` from its edge? */
  covered(lat_deg: number, lon_deg: number, margin_m = 0): boolean {
    return this.scans.some((s) => surfaceDistance(s.lat_deg, s.lon_deg, lat_deg, lon_deg, this.radius_m) <= s.radius_m - margin_m);
  }
  get all(): PointOfInterest[] {
    return poiOrder([...new Map([...this.#byId, ...this.#record]).values()]);
  }
  /** Points within `within_m` of a place, nearest first. */
  near(lat_deg: number, lon_deg: number, within_m: number): (PointOfInterest & { distance_m: number })[] {
    return this.all
      .map((p) => ({ ...p, distance_m: surfaceDistance(lat_deg, lon_deg, p.lat_deg, p.lon_deg, this.radius_m) }))
      .filter((p) => p.distance_m <= within_m)
      .sort((a, b) => a.distance_m - b.distance_m);
  }
}

const books = new Map<string, WorldPois>();
/** The page's book of points for one world (`system|body`). */
export function worldPois(key: string, radius_m: number): WorldPois {
  let b = books.get(key);
  if (!b || b.radius_m !== radius_m) books.set(key, (b = new WorldPois(radius_m)));
  return b;
}
