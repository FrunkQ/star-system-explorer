// Ships on the chart (TV5, ship flight design sections 7 and 9.1): the kernel's `ships_at` (every ship in a system
// at a date, each placed by one closed-form read of its flight log) and `flight_track` (a ship's track for drawing:
// ink behind the date, pencil ahead, "not recorded" joins, marks and ticks), typed for views, and the pure steps
// the chart needs. Nothing here works out where a ship is: positions are the kernel's (rendering rule 5); this file
// only splits a track at the date and picks which tracks to ask for.
import type { Json } from "./json.ts";

export type V3 = [number, number, number];

/** One of two craft on a line as it hangs, from the point they turn about, before the turn is put on. */
export interface HungNow {
  middle_m: V3;
  x: V3;
  y: V3;
  door_m: V3;
}
/** The figures of two craft on a line (AT2, sse-nav `pair` Figures). */
export interface PairFigures {
  line_m: number;
  /** Between their centres of mass. */
  apart_m: number;
  rpm: number;
  /** Each one's middle of weight from the line they turn about, what is felt in its room farthest out (there, with no rooms told), and its speed if it were let go. */
  on_m: number;
  held_m: number;
  on_m_s2: number;
  held_m_s2: number;
  on_m_s: number;
  held_m_s: number;
  pull_n: number;
  strength_n: number;
}
/** The line between a held craft and its carrier: how they hang and turn from the date shown on, and the figures then. */
export interface PairLine {
  centre_m: V3;
  axis: V3;
  motion: { after_s: number; on: HungNow; held: HungNow; line_m: number; turns: number; hz: number }[];
  figures: PairFigures;
  made: LineMade;
  /** What it was last told, and how long that has left to run. */
  to: { line_m: number; left_s: number };
}

/** A heading as it is told: a turn counts from a second of the campaign, and may take a time to come to its rate (AT3). */
export interface HeadingSaid {
  of: "orbit" | "star" | "sky";
  x: V3;
  y: V3;
  turn?: { hz: number; axis: V3; from_s: number; from_hz?: number; over_s?: number };
}
/** How two joined craft are built, for the sums of their turn (renderer pair.ts `lineEnd`), and what the line between them is made of. */
export type LineEnds = Record<"on" | "held", { mass_kg: number; mass_at_m: V3; door_m: V3; gyration_m: number; rooms_m?: V3[] }>;
export interface LineMade {
  name: string;
  strength_j_kg: number;
  kg_m: number;
}

/** One ship placed in the system, as `ships_at` gives it. */
export interface ShipNow {
  construct: string;
  name: string;
  /** "record" for the campaign's own ships, else the source a pack's logs were held under ("sol-today"). */
  source: string;
  /** The piece in force: orbit, course, landed, hop, aloft, docked, mounted, between_stars, adrift (off any system at a star-map place, FL2), track. */
  kind: string;
  r_m: V3;
  v_m_s?: V3;
  with?: string;
  /** Something of the campaign's own in orbit: where it is about the world it circles, and how it moves about it (UR8). A held one goes
   * round with its carrier, and `with` names that world, since its own "with" is the carrier. Under way (TV12) `with` is the
   * world whose pull it is still in, or "star". */
  near?: { r_m: V3; v_m_s: V3; with?: string };
  /** Held by another craft (AT1): which, and where on it, when that was measured (renderer space-stand.ts Berth); `come` while it is still on its way in (AT3). */
  held?: { on: string; port?: string | null; own_port?: string | null; berth: { at_m: V3; x: V3; y: V3; out: V3 } | null; line?: PairLine; come?: { motion: { after_s: number; at_m: V3; x: V3; y: V3; turns: number; hz: number }[]; axis: V3; left_s: number; about_m?: V3 } };
  /** Its engines burn at this moment (TV12): how hard, as a share of full, and the way they push it, in the star's frame. */
  burn?: { throttle: number; along: V3 };
  /** The way it is told to point (AT1; renderer space-stand.ts Heading). None: it hangs as its shape settles. */
  heading?: { of: "orbit" | "star" | "sky"; x: V3; y: V3; turn?: { hz: number; axis: V3; from_hz?: number; over_s?: number } };
  /** Broken up (DS1). */
  broken?: ShipBroken;
  /** Round a moon this system's flight figures do not hold: drawn at its planet. */
  stood_in?: boolean;
  /** Past its end of mission (a `stop` of type `end_of_mission` in its log): drifting, drawn greyed. */
  ended?: boolean;
  /** Why its end is only an estimate (no source dates it), when it is one. */
  ended_guess?: string;
  mark?: string | null;
  /** On a world's ground (the campaign's own ships): where, the place it stands at, and what wrecked it, if it lies there a wreck. */
  ground?: { lat_deg: number; lon_deg: number; place?: string; wrecked?: string; faces_deg?: number; buried?: number };
  /** Afloat in a world's air (BM4): over what, and at what level, the wind having carried it there by this date. */
  aloft?: { lat_deg: number; lon_deg: number; p_bar: number; z_m: number; implausible?: string; /** How hard the air presses on the hull of a craft that dived there, its makers' rating being 1. */ strain?: number; /** Held up on its engines with a line let down (HL1), not afloat. */ held?: import("./hang-line.ts").HeldThere };
  /** On its way over a world's ground from one spot to another (HP1): over what now, how high, and where it comes down. */
  hop?: { lat_deg: number; lon_deg: number; height_m: number; to_lat_deg: number; to_lon_deg: number; left_s: number; /** Down into the world's air, or up out of it (DV1). */ air?: import("./air-way.ts").AirWay };
  words: string;
  progress?: number;
}

/** A craft broken up (DS1), as `ships_at` has it at the date shown: the kernel's `breakup`, with where each piece has got to. */
export interface ShipBroken {
  /** How: `hull` it gave way, `self_destruct` charges; the list is open. */
  cause: string;
  at_s: number;
  after_s: number;
  /** Players have been told; until then it is on their screens as they last knew it. */
  told: boolean;
  energy_j: number;
  /** The build's x, y and z in the system's frame, as it stood that second. */
  axes: [V3, V3, V3];
  steps: { what: "joint" | "burst"; key: string; after_s: number; at_m: V3; energy_j: number }[];
  /** `at_m` where its middle was in the ship; `r_m` and `goes_m_s` where it is and how it moves from the ship's own place now; `turns` how far round `axis` (the build's frame). */
  pieces: { keys: string[]; kg: number; at_m: V3; axis: V3; hz: number; turns: number; r_m: V3; goes_m_s: V3 }[];
  cloud: { at_m: V3; debris_kg: number; vapour_kg: number; ice_kg: number; reacted?: { mix: string; kg: number; energy_j: number }; middle_m_s: number; fast_m_s: number; over_10cm: number; over_1cm: number };
}

/** A craft with no place in this system: between the stars, or lost sight of. */
export interface ShipElsewhere extends Pick<ShipNow, "construct" | "name" | "kind" | "words" | "progress" | "held" | "burn" | "heading"> {
  source?: string;
  /** What it is at, by address, when that is in another system of the campaign. */
  with?: string;
  /** Between the stars: where, on the star map's axes (parsecs), and how it moves there (km/s). */
  at_pc?: V3;
  v_km_s?: V3;
  /** Between the stars: where it stands off the craft `with` (itself, when it is by itself), metres and m/s by the clocks aboard, on the star map's axes. `burn` and `heading` are on those too. */
  near?: { with: string; r_m: V3; v_m_s: V3 };
}

/** The craft called `id`, wherever it is that a picture can stand beside it: by a world, or between the stars. */
export const besideable = (now: ShipsAt | null | undefined, id: string): boolean => !!now && (now.ships.some((s) => s.construct === id && s.near) || now.elsewhere.some((s) => s.construct === id && s.near));

/** How near a craft's hull is to coming apart (`craft_limits`, the game master's alone). */
export interface CraftLimits {
  push_m_s2: number;
  own_push_m_s2: number;
  /** The push from outside it is built for, and the one it breaks at; null: nothing to come apart. */
  rated_m_s2: number | null;
  breaks_m_s2: number | null;
  /** The joint nearest its limit first, under the push asked about (none asked: its own engines at full). */
  joints: { key: string; on: string; name: string; on_name: string; load_n: number; strength_n: number; share: number; breaks_m_s2: number | null }[];
}

/** Craft at one world (a pack's, round a planet or moon, on its ground or docked there), counted. */
export interface ShipsGathered {
  with: string;
  count: number;
  kinds: Record<string, number>;
  names: string[];
  r_m: V3 | null;
  stood_in?: boolean;
}

export interface ShipsAt {
  at_s: number;
  ships: ShipNow[];
  elsewhere: ShipElsewhere[];
  gathered: ShipsGathered[];
  held_elsewhere: number;
  notes: string[];
}

export interface TrackPoint {
  t_s: number;
  r_m: V3;
}
export interface TrackRun {
  from_s: number;
  to_s: number;
  pen: "ink" | "pencil";
  recorded: boolean;
  mark: string;
  points: TrackPoint[];
  words: string;
}
export interface TrackMark {
  at_s: number;
  kind: string;
  r_m?: V3;
  words: string;
  mark: string;
}
export interface Track {
  construct: string;
  name: string;
  from_s: number;
  to_s: number;
  runs: TrackRun[];
  marks: TrackMark[];
  ticks: TrackPoint[];
  tick_s: number;
  /** Stretches where it is under way and the log has only words for it: nothing is drawn there. */
  gaps?: [number, number][];
  notes: string[];
}

/** The reply of `ships_at`, read defensively (missing lists are empty). */
export function shipsFrom(r: Json): ShipsAt {
  const o = (r ?? {}) as Record<string, unknown>;
  const list = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
  const names = new Map(list<ShipNow>(o.ships).map((s) => [s.construct, s.name]));
  // The kernel's words name a carrier by its address; here it is called what it is called.
  // Its log may say so of a day whose berth is no longer kept, so the words are read, not what holds it now.
  const said = (s: ShipNow): ShipNow => ((s.words ?? "").includes("/ship:") ? { ...s, words: s.words.replace(/u:[^\s,;]*\/ship:[\w@-]+/g, (a) => names.get(a) || a) } : s);
  return {
    at_s: Number(o.at_s ?? 0),
    ships: list<ShipNow>(o.ships).filter((s) => Array.isArray(s.r_m) && s.r_m.length === 3 && s.r_m.every((x) => Number.isFinite(x))).map(said),
    elsewhere: list(o.elsewhere),
    gathered: list<ShipsGathered>(o.gathered),
    held_elsewhere: Number(o.held_elsewhere ?? 0),
    notes: list<string>(o.notes),
  };
}

/** One stretch of a track to draw: points in order, its pen at the date shown, and whether the log records it. */
export interface DrawnRun {
  pen: "ink" | "pencil";
  recorded: boolean;
  points: V3[];
  words: string;
}

/**
 * A track's runs split at `now_s`, so a track asked for once stays right as the clock moves: what lies behind the
 * date is ink (the clock has carried the ship there), what lies ahead is pencil (still the plan). The cut point is
 * placed between the samples either side of it, which is a drawing's join, not a position read; the ship's own
 * mark is always where `ships_at` puts it.
 */
export function splitAtNow(track: Track, now_s: number): DrawnRun[] {
  const out: DrawnRun[] = [];
  for (const run of track.runs) {
    const pts = run.points;
    if (pts.length < 2) continue;
    if (!run.recorded) {
      out.push({ pen: run.to_s <= now_s ? "ink" : "pencil", recorded: false, points: pts.map((p) => p.r_m), words: run.words });
      continue;
    }
    if (now_s <= run.from_s || now_s >= run.to_s) {
      out.push({ pen: now_s >= run.to_s ? "ink" : "pencil", recorded: true, points: pts.map((p) => p.r_m), words: run.words });
      continue;
    }
    const k = pts.findIndex((p) => p.t_s > now_s);
    const a = pts[k - 1]!;
    const b = pts[k]!;
    const f = (now_s - a.t_s) / (b.t_s - a.t_s);
    const cut: V3 = [a.r_m[0] + (b.r_m[0] - a.r_m[0]) * f, a.r_m[1] + (b.r_m[1] - a.r_m[1]) * f, a.r_m[2] + (b.r_m[2] - a.r_m[2]) * f];
    out.push({ pen: "ink", recorded: true, points: [...pts.slice(0, k).map((p) => p.r_m), cut], words: run.words });
    out.push({ pen: "pencil", recorded: true, points: [cut, ...pts.slice(k).map((p) => p.r_m)], words: run.words });
  }
  return out;
}

/** Whether a track asked for at some date still covers `now_s` (else ask again: the ship is on another voyage). */
export function trackCovers(track: Track | undefined, now_s: number): boolean {
  return !!track && now_s >= track.from_s && now_s <= Math.max(track.to_s, track.from_s);
}

/**
 * Which ships get a track drawn: every one of the campaign's own (they are few and each is someone's), and of a pack's
 * historic craft only the one followed, unless there are few enough travelling to draw them all without a tangle.
 */
export function tracksWanted(ships: readonly ShipNow[], followed: string | null, few = 12): string[] {
  const own = ships.filter((s) => s.source === "record").map((s) => s.construct);
  const held = ships.filter((s) => s.source !== "record" && (s.kind === "course" || s.kind === "orbit"));
  const pick = held.length <= few ? held.map((s) => s.construct) : held.filter((s) => s.construct === followed).map((s) => s.construct);
  return [...new Set([...own, ...pick, ...(followed && ships.some((s) => s.construct === followed) ? [followed] : [])])];
}

/** A pack's flight-log index rows (`logs/index.json`): which logs cover a date, give or take `margin_s`. */
export function logsAlive(rows: readonly { construct: string; path: string; from_s: number | null; to_s: number | null }[], at_s: number, margin_s: number): { construct: string; path: string }[] {
  return rows.filter((r) => (r.from_s ?? -Infinity) <= at_s + margin_s && (r.to_s ?? Infinity) >= at_s - margin_s);
}

/** A ship's mark direction on a chart from above: the angle of its velocity in the plane, degrees (none when still). */
export function headingDeg(v: V3 | undefined): number | null {
  if (!v) return null;
  const s = Math.hypot(v[0], v[1]);
  return s > 0 ? (Math.atan2(v[1], v[0]) * 180) / Math.PI : null;
}

/** A door another craft can go through, as `doors_of` answers it (sse-nav doors.rs). */
export interface DoorThere {
  /** The key of the part it is in, and that part. */
  key: string;
  part: string;
  stands: { open: boolean; moving?: { to_open: boolean; there_s: number } };
  /** It opens by itself for a craft that comes. */
  visitors: boolean;
  /** Its part turns by itself now, so nothing goes in. */
  turns: boolean;
  /** How long it takes to open or to shut, seconds. */
  takes_s: number;
  /** For a visitor: whether it goes in, stands part of the way out, or does not go through; null where either is not measured. */
  fit?: { goes: "in" | "part" | "no"; out_m: number; wants_m: [number, number]; holds: number } | null;
}
