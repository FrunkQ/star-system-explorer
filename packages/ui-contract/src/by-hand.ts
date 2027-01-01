// Add by hand, first cut (parity audit P5a, Alex 1 Dec 2026: "useful to hand craft systems for testing"): a system put
// at a point on the Your systems map, and a construct put under the pointer on the system chart. Close enough is the
// aim (Alex: "good for initial population... getting them close enough"); dragging and typing stay the exact tools.
// Pure helpers only: the kernel makes the system (adopt) and the construct (create, then one flight-log piece that
// parks it), and every figure it draws is the kernel's.
import { addressSlug } from "./address.ts";
import type { Json } from "./json.ts";
import type { MapPoint } from "./your-systems.ts";
import type { ConstructTemplate } from "./constructs.ts";
import type { ViewSession } from "./session.ts";
import type { Workspace } from "./view.ts";
import { editedAt, PRESENCE } from "./edit.ts";
import { secondsNotAfter, yearsToSeconds } from "./intent.ts";
import { groundworkIntent, nextGroundworkId, type GroundworkDraft } from "./groundworks.ts";
import { placeKey } from "./points-of-interest.ts";
import type { SceneSubject } from "./scene.ts";
import { constant } from "./sheet.ts";
import { sayNumber } from "./figures.ts";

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
export const POSITION_FIELD = "map.position";
export const POSITION_UNIT_FIELD = "map.unit";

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
  return { seed, system: `${root}/sys:@${addressSlug(seed)}`, ...(star ? { star_pins: { primary_mass: star.mass_msun }, inherit_pins: { age_gyr: star.age_gyr } } : {}) };
}

/** A star alone (for the GM to add every world by hand), as the V3 importer's door takes it: the one way an authored star enters the chronicle today. */
export function starAloneSave(name: string, star: { mass_kg: number; radius_m: number; teff_k: number; age_gyr: number }, at: MapPoint): string {
  const n = name.trim() || "New system";
  const id = addressSlug(`${n} ${Math.round(at.x * 100)} ${Math.round(at.y * 100)} ${Math.round(at.z * 100)}`);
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

/** A spot on a world's ground, and the place (`<body>/feature:@<key>`) it belongs to, once there is one. */
export interface GroundSpot {
  lat_deg: number;
  lon_deg: number;
  place?: string;
  /** Which way what stands there is turned, degrees clockwise from north: its design's north, or a wreck's nose. */
  faces_deg?: number;
  /** How much of a wreck there is in the ground, 0 to 1 of its height. */
  buried?: number;
}

/** A place in a world's air something floats at (BM4): its level by pressure and height (above the ground, or above the 1 bar
 * level where there is none), what it is over, and how far round the wind there carries it. All but where, the kernel's. */
export interface AloftSpot {
  p_bar: number;
  z_m: number;
  lat_deg: number;
  lon_deg: number;
  drift_deg_day: number;
  /** What holds it up, and what ships docked to it may weigh before it sinks. */
  envelope?: { docks_kg: number; fill?: string; radius_m?: number };
  /** Why it could not really float there: it is put there all the same, and says so. */
  implausible?: string;
}

/** Where a construct goes: round the star at a distance, or at a world (in orbit above it, afloat in its air at `aloft`, or
 * on its ground at `ground`). */
export type ConstructPlace =
  | { around: "star"; system: string; a_au: number; angle_deg: number }
  | { around: "world"; world: string; label: string; radius_m: number; height_km: number; angle_deg: number; ground?: GroundSpot; aloft?: AloftSpot };

/** The kinds that sit on a world's ground rather than in orbit (a pack's "site": a base, a claim, a dig; a ground vehicle). */
export const GROUND_KINDS: readonly string[] = ["site", "vehicle"];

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
 * The one flight-log piece that parks a new construct where it was put, from the date shown on: on the world's ground
 * where the place says a spot, else a circular orbit round the star or the world at the angle it was dropped. Any kind
 * may stand on the ground. Marked authored: the GM put it there. The kernel places it from this on every date after.
 * `wrecked` is what brought it down, in the GM's words: it lies there a wreck, and the piece's start is when.
 */
export function parkPiece(place: ConstructPlace, at_s: number, wrecked?: string): Json {
  const why = "put there by hand";
  if (place.around === "world" && place.ground) {
    const g = place.ground;
    return { from_s: at_s, mark: "authored", why, state: { kind: "landed", body: place.world, lat_deg: g.lat_deg, lon_deg: g.lon_deg, ...(g.place ? { place: g.place } : {}), ...(wrecked !== undefined ? { wrecked } : {}), ...(g.faces_deg !== undefined ? { faces_deg: g.faces_deg } : {}), ...(g.buried !== undefined ? { buried: g.buried } : {}) } };
  }
  if (place.around === "world" && place.aloft) return { from_s: at_s, mark: "authored", why, state: { kind: "aloft", body: place.world, epoch_s: at_s, ...place.aloft } };
  const around = place.around === "world" ? place.world : place.system;
  const a_m = place.around === "world" ? place.radius_m + place.height_km * 1000 : place.a_au * constant("au");
  // A millionth of a degree is a hand's width round a small moon and kilometres round a star, where two ships may stand metres apart.
  const fine = place.around === "world" ? 1e6 : 1e12;
  return { from_s: at_s, mark: "authored", why, state: { kind: "orbit", around, elements: { a_m, e: 0, mean_longitude_deg: Math.round(place.angle_deg * fine) / fine, epoch_s: at_s } } };
}

/** Where it went, in words: "round the star at 1.2 AU", "400 km above Mars", "on the ground of Europa". */
export function placeWords(place: ConstructPlace, star: string, au: (a: number) => string): string {
  if (place.around === "star") return `round ${star} at ${au(place.a_au)}`;
  if (place.ground) return `on the ground of ${place.label}`;
  if (place.aloft) return `afloat in the air of ${place.label} at ${sayNumber(place.aloft.p_bar, 2)} bar`;
  return `${place.height_km} km above ${place.label}`;
}

// ── Constructs on the ground (CP1, CP2) ──

/** A spot `east_m` and `north_m` from another on a world of this radius (small offsets, along the ground). */
export function spotBeside(at: GroundSpot, radius_m: number, east_m: number, north_m: number): GroundSpot {
  const lat = Math.max(-90, Math.min(90, at.lat_deg + ((north_m / radius_m) * 180) / Math.PI));
  const across = radius_m * Math.max(1e-6, Math.cos((at.lat_deg * Math.PI) / 180));
  const lon = at.lon_deg + ((east_m / across) * 180) / Math.PI;
  return { lat_deg: lat, lon_deg: ((((lon + 180) % 360) + 360) % 360) - 180 };
}

/** Where each of a set goes when all of it is in orbit: its own height, and so far ahead of `at` along the orbit. Null when any of it stands on the ground. */
export function orbitSet<P extends ConstructPlace>(things: readonly { height_km?: number; east_m: number }[], at: P): P[] | null {
  if (!things.length || things.some((t) => t.height_km === undefined)) return null;
  // Round a star the set's heights over a world say nothing: all of it keeps the distance asked for.
  if (at.around === "star") return things.map((t) => ({ ...at, angle_deg: at.angle_deg + (t.east_m / (at.a_au * constant("au"))) * (180 / Math.PI) }));
  const { ground: _ground, aloft: _aloft, ...world } = at;
  return things.map((t) => ({ ...(world as P), height_km: t.height_km!, angle_deg: at.angle_deg + (t.east_m / (at.radius_m + t.height_km! * 1000)) * (180 / Math.PI) }));
}

/** A number from 0 up to 1 kept by its key: the same key gives the same draw on every device (FNV-1a, mixed once more). */
export function keyedShare(key: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** The most one press scatters: each is a place, a thing and its log, written one after another. */
export const SCATTER_MOST = 40;

/**
 * CP2: `n` spots scattered evenly over the disc `spread_m` round `at`, drawn from the key alone, so the same ask puts
 * the same wrecks in the same hollows. One is simply put at the spot.
 */
export function scatterSpots(at: GroundSpot, radius_m: number, spread_m: number, n: number, key: string): GroundSpot[] {
  const count = Math.max(1, Math.min(SCATTER_MOST, Math.round(n)));
  if (count === 1) return [at];
  return Array.from({ length: count }, (_, i) => {
    const far = spread_m * Math.sqrt(keyedShare(`${key}/${i}/far`));
    const way = 2 * Math.PI * keyedShare(`${key}/${i}/way`);
    return spotBeside({ lat_deg: at.lat_deg, lon_deg: at.lon_deg }, radius_m, far * Math.sin(way), far * Math.cos(way));
  });
}

/** What a construct is made from: a pack's template, or a design the Shipyard or a pack holds. */
export type MadeFrom = { template: string } | { design: { id: string; kind: string; label: string; made?: Json } };

/** Something a world's packs would put there (kernel `dressing`): a port its class calls for, a base its codes list. */
export interface DressingCandidate {
  id: string;
  world: string;
  rule: string;
  /** The template it is made from, and its name. */
  template: string;
  label: string;
  /** surface, high-orbit, low-orbit... */
  where: string;
  explain: string;
  [k: string]: unknown;
}

/** Made from such a candidate, so it is not offered again; then built as `made` says (a `construct.design` value). */
export type AdoptedFrom = { adopt: string; made: Json };

/** The address segment something built to a design goes under. A design that says neither ship, station nor vehicle is a site. */
export function kindOfDesign(cls: string | undefined): string {
  return cls === "ship" || cls === "station" || cls === "vehicle" ? cls : "site";
}

/** Two things put on one orbit stand no nearer than this, m: room for the largest station made. */
const BERTH_M = 3000;

/** The angle to park at on a circle of `a_m`, the one asked for where nothing is near it, else the next free berth along. `there`: what already circles the world, from its middle, m. */
export function freeBerth(angle_deg: number, a_m: number, there: readonly (readonly [number, number, number])[]): number {
  const step = (BERTH_M / a_m) * (180 / Math.PI) * 1.001;
  for (let i = 0; i <= there.length; i++) {
    const deg = angle_deg + i * step;
    const [x, y] = [a_m * Math.cos((deg * Math.PI) / 180), a_m * Math.sin((deg * Math.PI) / 180)];
    if (there.every((r) => Math.hypot(r[0] - x, r[1] - y, r[2]) >= BERTH_M)) return deg;
  }
  return angle_deg;
}

/**
 * Whether players know of a thing from the moment the game master puts it somewhere, when nothing else is said. False:
 * only the game master knows of it, until its eye is pressed (Alex, 27 Dec 2026). True: it is as known as its place, as
 * it was before. The makers' "Players know of it" box starts here and says otherwise for one thing.
 */
export const PLACED_IS_KNOWN: boolean = false;

/**
 * Put constructs somewhere as one change (CP1): each is made, placed by one flight-log piece and named. On the ground a
 * construct always stands at a place. Where the spot names one it joins it, else a place is made in the same step,
 * named after the construct, and it outlives the construct. One entry on the undo stack takes the lot back.
 *
 * Without `players_know`, each is known to the game master alone from its first event, so no player's screen is ever sent
 * it in between. A place goes with the construct it was made for, and the rest of a set at one place with its first, so
 * one press on that one's eye shows them all.
 */
export async function putConstructs(
  session: ViewSession,
  ws: Pick<Workspace, "noteApplied" | "branch"> & Parameters<typeof editedAt>[0],
  ask: ({ from: MadeFrom; name: string; at: ConstructPlace[] } | { name: string; set: { from: MadeFrom | AdoptedFrom; name: string; at: ConstructPlace; wrecked?: string; gm_only?: boolean }[] }) & { since_present_s: number; wrecked?: string; taken?: ReadonlySet<string>; /** The set stands at one place: the first thing's marks it, the rest join it. */ one_place?: boolean; /** Left out: `PLACED_IS_KNOWN`. */ players_know?: boolean; /** Ground dug, filled or walled for it, in the order given: taken back by the same Undo. */ works?: Omit<GroundworkDraft, "id" | "at_s">[]; /** Known to whoever knows of this thing, whatever `players_know` says. */ known_with?: string; /** Part of the change just made, taken back with it. */ joined?: boolean },
): Promise<{ ok: true; made: string[]; places: string[] } | { ok: false; message: string; made: string[] }> {
  if (ws.branch) return { ok: false, message: "a what-if takes value edits only: keep it or throw it away first", made: [] };
  if (!session.createFrom) return { ok: false, message: "ships and stations are made on the game master's machine", made: [] };
  const made: string[] = [];
  const places: string[] = [];
  const taken = new Set(ask.taken ?? []);
  const worked: GroundworkDraft[] = [];
  let event_id = "";
  // Made at the date every edit is written at, so the Undo that withdraws them is never dated before they are there.
  const made_at_s = yearsToSeconds(editedAt(ws));
  const note = () => {
    const roots = [...made, ...places];
    if (roots.length || worked.length) ws.noteApplied({ address: roots[0] ?? worked[0]!.world, field: PRESENCE, before: { value: null, display: "not here" }, after: { value: [...roots, ...worked] as unknown as Json, display: made.length > 1 ? `${made.length} of ${ask.name}` : ask.name }, event_id, ...(ask.joined ? { joined: true as const } : {}) });
  };
  // What was put before a step failed stays, and one Undo still takes it back.
  const stop = (message: string) => (note(), { ok: false as const, message, made });
  // The ground worked for it is known to whoever knows of the first thing, so it is dug once that is there to be named.
  const work = async (made_for: string): Promise<string | null> => {
    const world = ask.works![0]!.world;
    const at_s = secondsNotAfter(made_at_s);
    const standing = await session.groundworksOn?.({ world, at_s });
    if (!standing?.ok) return standing?.message ?? "ground is worked on the game master's machine";
    const ids = standing.works.map((g) => ({ id: g.id }));
    for (const w of ask.works!) {
      const draft = { made_for, ...w, id: nextGroundworkId([...ids, ...worked]), at_s };
      const r = await session.send(groundworkIntent(`${world}/groundwork:${draft.id}`, draft, at_s));
      if (r.status !== "applied") return r.status === "refused" ? r.reason : r.status === "error" ? r.message : "the ground waits for the game master's screen";
      worked.push(draft);
      event_id = r.event_id;
    }
    return null;
  };
  // The same thing at each spot, numbered, or a set of different things, each with its own name.
  const things: { from: MadeFrom | AdoptedFrom; name: string; at: ConstructPlace; wrecked?: string; gm_only?: boolean }[] = "set" in ask ? ask.set : ask.at.map((at, i) => ({ from: ask.from, at, name: ask.at.length > 1 ? `${ask.name} ${i + 1}` : ask.name }));
  // A set keeps the distances it says: where its first finds the berth asked for in use, the whole of it moves along.
  let along: number | undefined;
  const secret = !(ask.players_know ?? PLACED_IS_KNOWN);
  for (const { from, at, name, wrecked = ask.wrecked, gm_only } of things) {
    let here = at;
    if (ask.one_place && places[0] && here.around === "world" && here.ground && !here.ground.place) here = { ...here, ground: { ...here.ground, place: places[0] } };
    if ("set" in ask && along !== undefined && here.around === "world" && !here.ground && !here.aloft) here = { ...here, angle_deg: here.angle_deg + along };
    else if (here.around === "world" && !here.ground && !here.aloft && session.shipsAt) {
      const world = here.world;
      const now = await session.shipsAt({ at_s: ask.since_present_s, system: world.split("/").slice(0, 2).join("/") });
      if (now.ok) {
        const berth = freeBerth(here.angle_deg, here.radius_m + here.height_km * 1000, now.ships.ships.flatMap((s) => (s.near && s.with === world ? [s.near.r_m] : [])));
        along = berth - here.angle_deg;
        here = { ...here, angle_deg: berth };
      }
    }
    // One marked as the game master's own is told by its own press; the rest of a set at one place, by the first's.
    const known = gm_only ? "gm_only" : ask.known_with ? ask.known_with : !secret ? undefined : ask.one_place && made[0] ? made[0] : "gm_only";
    const c = "adopt" in from ? ((await session.adoptDressing?.(from.adopt, name, made_at_s, known)) ?? { ok: false as const, message: "ports and bases are made on the game master's machine" }) : await session.createFrom({ ...from, under: constructUnder(here), name, ...(known ? { known } : {}), at_s: made_at_s });
    if (!c.ok) return stop(c.message);
    if ("adopt" in from) {
      const d = await session.send({ kind: "set_value", address: c.result.address, field: "construct.design", value: from.made, at_yr: editedAt(ws) });
      if (d.status !== "applied") return ((made.push(c.result.address), (event_id = c.result.event_id)), stop(d.status === "refused" ? d.reason : d.status === "error" ? d.message : "its build waits for the game master's screen"));
    }
    made.push(c.result.address);
    event_id = c.result.event_id;
    if (made.length === 1 && ask.works?.length) {
      const why = await work(made[0]!);
      if (why) return stop(why);
    }
    if (at.around === "world" && here.around === "world" && at.ground && !here.ground?.place) {
      const key = placeKey(name, taken);
      taken.add(key);
      const place = `${at.world}/feature:@${key}`;
      const kind = wrecked !== undefined ? "wreck" : "site";
      const p = await session.send({ kind: "write", op: "make_thing", ask: { address: place, level: "place", facts: { "feature.kind": kind, "place.lat": (at.ground.lat_deg * Math.PI) / 180, "place.lon": (at.ground.lon_deg * Math.PI) / 180 }, ...(known ? { known: c.result.address } : {}) } });
      if (p.status !== "applied") return stop(p.status === "refused" ? p.reason : p.status === "error" ? p.message : "the place waits for the game master's screen");
      places.push(place);
      // A made place has no date (it is there at every time the map is read), so its name is not dated either.
      const named = await session.send({ kind: "rename", address: place, layer: "common", text: name, at_yr: 0 });
      if (named.status !== "applied") return stop(named.status === "refused" ? named.reason : named.status === "error" ? named.message : "the place's name waits for the game master's screen");
      here = { ...at, ground: { ...at.ground, place } };
    }
    const logged = await session.logFlight({ construct: c.result.address, at_s: ask.since_present_s, piece: parkPiece(here, ask.since_present_s, wrecked) });
    if (!logged.ok) return stop(logged.message);
    // Its log carries its name, so the chart and its card say it rather than its address.
    await session.logFlight({ construct: c.result.address, at_s: ask.since_present_s, name });
  }
  note();
  return { ok: true, made, places };
}

/** A world's radius from the facts its card shows, metres; about a small moon's where none is known. */
export function worldRadiusM(x: Pick<SceneSubject, "facts">): number {
  const f = (k: string) => x.facts.find((q) => q.field === k)?.value;
  const km = f("radius_km");
  const re = f("radius_earth");
  return typeof km === "number" ? km * 1000 : typeof re === "number" ? re * constant("R_earth_mean") : 1e6;
}
