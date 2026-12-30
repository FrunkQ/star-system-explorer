// The flight computer's screens (TV15, TV20; ship flight design sections 8A and 8D): the pure steps between the
// kernel's replies (`plan_route` with an aim and dials, `places_for`, `flight_now`, `change_flight`) and what is drawn.
// Every figure is the kernel's; this file only lays it out: the path and strip pictures on each course row, the
// places of a world in the order the list shows them, the leg a chosen course is committed as, and a place as the
// state a GM's Move puts the ship in.
import type { Json } from "./json.ts";
import type { Course, CourseRow, FlightAim, RouteAsk } from "./route.ts";
import { constant } from "./sheet.ts";
import { spanWords } from "./span.ts";

const DAY_S = constant("day");
/** A drawing coordinate to a tenth of a pixel (SVG path data, never a figure shown to anyone). */
const px = (v: number): string => String(Math.round(v * 10) / 10);

/** One place of a world (sse-nav `places::Place`). */
export interface PlaceRow {
  kind: "low_orbit" | "sync_orbit" | "high_orbit" | "l_point" | "construct" | "site" | "ground" | "dive" | "point" | string;
  name: string;
  target: { body: string; r_m?: number; l_point?: string; id?: string };
  default_aim: FlightAim;
  figures?: { altitude_m?: number; radius_m?: number; period_s?: number; distance_m?: number; gravity_g?: number; dock_speed_m_s?: number; match_m_s?: number };
  verdict: { can: "yes" | "cost" | "no"; words: string; way_out?: string[] };
  notes?: string[];
}

/** `places_for`'s reply: the places of one world for one ship from where it is. */
export interface PlacesFound {
  body: string;
  name: string;
  from: string;
  depart_s?: number;
  places: PlaceRow[];
}

/** `flight_now`'s reply: where a construct is in its flights at a second, and what Cancel would do there. */
export interface FlightNowRead {
  stage: string;
  at?: string | null;
  words: string;
  arrive_s?: number;
  departs_s?: number;
  next_mark?: { kind: string; at_s: number; words?: string };
  r_m?: [number, number, number];
  v_m_s?: [number, number, number];
  /** Between the stars: its place on the star map (parsecs) and how it moves there (km/s). */
  at_pc?: [number, number, number];
  v_km_s?: [number, number, number];
  /** Faster than light: how many times the speed of light it covers the way at. */
  times_light?: number;
  cancel?: { does: string; risk: "safe" | "some" | "high" | "deadly" };
}

/** The order the list shows a world's places in: orbits, L-points, things there, the ground, the air, a point. */
const KIND_ORDER = ["low_orbit", "sync_orbit", "high_orbit", "construct", "dock", "site", "ground", "dive", "l_point", "point"];

/** A world's places in list order; out-of-reach ones stay, after the reachable ones of the same kind. */
export function placesInOrder(p: PlacesFound | null): PlaceRow[] {
  if (!p) return [];
  const rank = (r: PlaceRow) => {
    const k = KIND_ORDER.indexOf(r.kind);
    return k < 0 ? KIND_ORDER.length : k;
  };
  return p.places.map((r, i) => ({ r, i })).sort((a, b) => rank(a.r) - rank(b.r) || a.i - b.i).map((x) => x.r);
}

/** A place's verdict word for its chip. */
export function verdictWord(v: PlaceRow["verdict"]): string {
  return v.can === "yes" ? "Reachable" : v.can === "cost" ? "At a cost" : "Out of reach";
}

/** Where the hand-made places of a world stand (CP1), by their ids as the place list was handed them. */
export type SiteSpots = ReadonlyMap<string, { lat_deg: number; lon_deg: number }>;

/** The place a GM's Move puts the ship in, as a flight-log state; null when a place cannot be moved to directly. */
export function moveState(place: PlaceRow, at_s: number, sites?: SiteSpots): Json | null {
  const r = place.target.r_m;
  if ((place.kind === "low_orbit" || place.kind === "sync_orbit" || place.kind === "high_orbit") && typeof r === "number" && r > 0) return { kind: "orbit", around: place.target.body, elements: { a_m: r, e: 0, epoch_s: Math.round(at_s) } };
  if (place.kind === "dock" && place.target.id) {
    const [to, port] = place.target.id.split("#");
    return { kind: "mounted", to: to!, port: port ?? "" };
  }
  if (place.kind === "construct" && place.target.id) return { kind: "docked", to: place.target.id };
  const site = place.kind === "site" && place.target.id && place.verdict.can !== "no" ? sites?.get(place.target.id) : undefined;
  if (site) return { kind: "landed", body: place.target.body, lat_deg: site.lat_deg, lon_deg: site.lon_deg, place: place.target.id! };
  if (place.kind === "ground" && place.verdict.can !== "no") return { kind: "landed", body: place.target.body, lat_deg: 0, lon_deg: 0 };
  return null;
}

/**
 * The planned leg a chosen course is committed as (`commit_flight` legs, the shape `plan_voyage` legs are written in):
 * from now, waiting until the course leaves, arriving when it says. `left_t` is the reaction mass left on arrival;
 * `tanks` is what the kernel keeps on arrival (kept kind to tonnes, `tanksLeft`).
 */
export function legOfCourse(row: CourseRow, cand: Course | undefined, from: RouteAsk["from"], to: string, now_s: number, left_t: number, tanks: Record<string, number> = {}): Json {
  const from_s = Math.round(now_s);
  const leave = Math.max(from_s, Math.round(row.leaves_s));
  const to_s = leave + Math.max(1, Math.round(row.time_s));
  const leg = {
    from,
    to,
    means: "course",
    course: cand?.kind ?? (row.family === "hard_burn" || row.family === "crew_limit" ? "torch" : row.family === "spiral" ? "spiral" : "lambert"),
    wait_days: (leave - from_s) / DAY_S,
    home_days: (to_s - from_s) / DAY_S,
    ship_days: (to_s - from_s) / DAY_S,
    distance_pc: 0,
    jump_fuel_t: 0,
    propellant_t: cand?.propellant_t ?? 0,
    coast: false,
    fictional: false,
    gamble: false,
    jump_fuel_left_t: null,
    propellant_left_t: left_t,
    words: `${row.plain} (${row.real_name})`,
    ...(cand?.arrive_v_inf_m_s !== undefined ? { arrive_v_inf_m_s: cand.arrive_v_inf_m_s } : {}),
    // A slingshot is flown past its world at the planner's time (TV16): seconds after the course leaves.
    ...(cand?.kind === "flyby" && cand.via ? { via: { body: cand.via.body, at_s: cand.via.at_s } } : {}),
  };
  return { from_s, to_s, state: { kind: "course", course: { kind: "planned", course: leg } }, mark: "planned", tanks };
}

/** The strip picture of a course row, in a box `w` by `h`: spans along time, burns as tall as their push. */
export function stripGeometry(row: CourseRow, w: number, h: number, start_s: number): {
  spans: { kind: string; x: number; width: number; height: number }[];
  hazards: { x: number; text: string }[];
  fuel: string;
  endLabel: string;
  startLabel: string;
} {
  const spans = row.strip.spans;
  const end = Math.max(start_s + 1, ...spans.map((s) => s.to_s), Math.round(row.leaves_s + row.time_s));
  const x = (s: number) => ((s - start_s) / (end - start_s)) * w;
  const maxG = Math.max(1e-6, ...spans.map((s) => s.g ?? 0));
  const out = spans.map((s) => {
    // A burn is never thinner than 6 px however short, and a last one stays inside the box.
    const width = Math.max(s.kind === "burn" || s.kind === "air" ? 6 : 0, x(s.to_s) - x(s.from_s));
    const x0 = Math.max(0, Math.min(x(s.from_s), w - width));
    const height = s.kind === "burn" ? Math.max(4, ((s.g ?? maxG) / maxG) * (h - 4)) : s.kind === "air" ? h - 4 : 0;
    return { kind: s.kind, x: x0, width, height };
  });
  const fuel = row.strip.fuel_left.map(([t, f], i) => `${i ? "L" : "M"} ${px(x(t))} ${px(h - f * (h - 2))}`).join(" ");
  const wait = (row.leaves_s - start_s) / DAY_S;
  return {
    spans: out,
    hazards: row.strip.hazards.map((z) => ({ x: x(z.at_s), text: z.text })),
    fuel,
    startLabel: wait >= 1 ? `wait ${Math.round(wait)} d` : "go",
    endLabel: `day ${Math.round((end - start_s) / DAY_S)}`,
  };
}

/**
 * The path picture of a course row in a square of side `size`, seen from above the star: the course's own track
 * (the candidate's, in the star's frame), the two worlds' orbits as circles through where they are, the departure
 * world where it is at leaving, and the target where it is at leaving and at arrival.
 */
export function pathGeometry(track: readonly [number, number, number][] | undefined, ends: CourseRow["ends"], size: number): {
  path: string;
  orbits: number[];
  from: [number, number] | null;
  toLeave: [number, number] | null;
  toArrive: [number, number] | null;
} {
  const pts = track ?? [];
  const rs = [...pts.map((p) => Math.hypot(p[0], p[1])), ...(ends ? [ends.from_at_leave_m, ends.to_at_leave_m, ends.to_at_arrive_m].map((p) => Math.hypot(p[0], p[1])) : [])];
  const far = Math.max(1, ...rs);
  const k = (size / 2 - 6) / far;
  const c = size / 2;
  const at = (p: readonly number[]): [number, number] => [c + p[0]! * k, c - p[1]! * k];
  const path = pts.map((p, i) => `${i ? "L" : "M"} ${px(at(p)[0])} ${px(at(p)[1])}`).join(" ");
  const orbits = ends ? [Math.hypot(ends.from_at_leave_m[0], ends.from_at_leave_m[1]) * k, Math.hypot(ends.to_at_arrive_m[0], ends.to_at_arrive_m[1]) * k] : [];
  return { path, orbits, from: ends ? at(ends.from_at_leave_m) : null, toLeave: ends ? at(ends.to_at_leave_m) : null, toArrive: ends ? at(ends.to_at_arrive_m) : null };
}

/** The hardest push in words ("0.46 g, capture burn"; "5 g for 3 min"). */
export function hardestWords(h: CourseRow["hardest"]): string {
  const g = h.g >= 1 ? `${Math.round(h.g * 10) / 10} g` : `${Math.round(h.g * 100) / 100} g`;
  if (h.what) return `${g}, ${h.what}`;
  const m = h.for_s / 60;
  return `${g} for ${m < 90 ? `${Math.max(1, Math.round(m))} min` : spanWords(h.for_s)}`;
}

/** The risk word on a row's chip. */
export function riskWord(level: string): string {
  return level === "safe" ? "Safe" : level === "some" ? "Some risk" : level === "high" ? "High risk" : level === "deadly" ? "Deadly" : level;
}

/** Whether a seat may pick a course for this ship: the GM always; a player only where the GM has granted flight controls. */
export function mayFly(seat: { authority: string }, party: { flight_controls?: boolean } | null | undefined): boolean {
  return seat.authority === "gm" || !!party?.flight_controls;
}
