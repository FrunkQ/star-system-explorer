// The Flight HUD (TV6, ship flight design section 9.1): the kernel's `flight_figures` typed for views, and the pure
// steps that say each figure in words. Every number is the kernel's, read at the clock's second from the same log the
// chart draws the ship from; nothing here works a figure out. The light delay (design 9.1, Alex 1 Dec: "a general
// piece of information we need at the construct selection level") rides on the same read.
import { sayNumber } from "./figures.ts";
import { constant } from "./sheet.ts";
import { KM_PER_AU } from "./scene.ts";
import { distanceWords } from "./measure.ts";

/** One input a figure was worked out from, for its "Why?". */
export interface FigureInput {
  name: string;
  value: number;
  unit: string;
}

/** One figure's "Why?": the block that made it, its equation as shown, what it was given, and a line of words. */
export interface FigureWhy {
  block?: string;
  shown?: string;
  inputs: FigureInput[];
  words: string;
}

/** The figure ids the kernel gives, in the order the HUD shows them. */
export const FLIGHT_FIGURE_ORDER = ["dv_tanks", "dv_needed", "next_burn", "speed_target", "range_target", "braking", "g_now", "g_peak"] as const;
export type FlightFigureId = (typeof FLIGHT_FIGURE_ORDER)[number];

export interface FlightFigure {
  id: FlightFigureId;
  label: string;
  /** SI: m/s, m, s; g for the push felt. */
  value: number;
  unit: "m/s" | "m" | "s" | "g";
  words: string;
  why: FigureWhy;
  /** dv_needed: the share of the tanks the plan ahead needs; short_m_s when it needs more than they hold. */
  of_tanks?: number;
  short_m_s?: number;
  /** next_burn */
  kind?: string;
  under_way?: boolean;
  length_s?: number;
  dv_m_s?: number;
  /** braking: the share of the range it takes, and whether braking alone can no longer stop short. */
  committed?: boolean;
  of_range?: number;
  /** g_peak: the crew's limit. */
  limit_g?: number;
}

/** The light delay to a construct's home or a chosen object: the straight range at this second over c. */
export interface LightDelay {
  to: string;
  name: string;
  home: boolean;
  range_m: number;
  delay_s: number;
  why: string;
}

/** `flight_figures`'s reply. */
export interface FlightFiguresRead {
  construct: string;
  at_s: number;
  words: string;
  figures: FlightFigure[];
  target?: { id: string; name: string };
  light?: LightDelay;
  voyage?: { from_s: number; to_s: number | null };
  /** Every burn of the voyage in order (RG2): `in_s` is under zero once it has begun, `share` how much of it is done. */
  burns?: FlightBurn[];
  /** Between the stars (RG2): there are no `figures`, and these stand for them. */
  star?: StarLeg;
  /** In orbit round a world (RG2): how high over its ground and how fast against it. */
  round?: { id: string; name: string; radius_m: number; height_m: number; speed_m_s: number };
  notes: string[];
}

export interface FlightBurn {
  name: string;
  kind: string;
  in_s: number;
  /** None where the size of the burn is not known. */
  length_s: number | null;
  dv_m_s: number | null;
  share: number;
}

/** A leg between the stars as its own crew reads it (kernel `sse_nav` star_course). Seconds are home's unless they say aboard. */
export interface StarLeg {
  from: { id: string; name: string } | null;
  to: { id: string; name: string } | null;
  means?: string;
  /** How long word takes from here to where it left, and to where it is going. */
  word_back_s?: number;
  word_ahead_s?: number;
  fuel?: { left_t: number; at_start_t: number; at_end_t: number };
  course?: {
    from_s: number;
    to_s: number;
    whole_m: number;
    /** Missing for a jump, which has no place between its ends. */
    gone_m?: number;
    speed_m_s?: number;
    of_light?: number;
    times_light?: number;
    aboard_s?: number;
    aboard_whole_s?: number;
    /** Seconds aboard in each second at home, now. */
    aboard_rate?: number;
    stretches: { kind: "push" | "coast" | "brake"; from_s: number; to_s: number; push_m_s2: number; /** The crew's own clock as it begins. */ aboard_s: number }[];
  };
}

/** All the ship's own display draws of a flight (RG2): the craft, its figures, its path, and the worlds it passes. */
export interface ShipOnDisplay {
  craft: string;
  read: FlightFiguresRead;
  track?: import("./ships.ts").Track;
  /** Each world this audience knows: where it is now and the ring it moves on, metres from the star. */
  worlds: { id: string; name: string; at: [number, number, number]; ring: [number, number, number][] }[];
  star: string;
}

/**
 * A flight's figures as the people aboard may read them: a place their charts don't hold keeps its name back, and is
 * "uncharted" until they know it.
 */
export function chartedOnly(f: FlightFiguresRead, known: (address: string) => boolean): FlightFiguresRead {
  const name = <T extends { id: string; name: string }>(x: T): T => (known(x.id) ? x : { ...x, name: "Uncharted" });
  const out: FlightFiguresRead = { ...f, notes: [] };
  if (f.target) out.target = name(f.target);
  if (f.round) out.round = name(f.round);
  if (f.star) out.star = { ...f.star, from: f.star.from && name(f.star.from), to: f.star.to && name(f.star.to) };
  if (f.light && !known(f.light.to)) delete out.light;
  // The kernel's own sentences name places too.
  const hidden = [f.target, f.round, f.star?.from, f.star?.to].some((x) => x && !known(x.id)) || (!!f.light && !known(f.light.to));
  if (hidden) out.words = "";
  return out;
}

const pad = (n: number) => String(Math.floor(n)).padStart(2, "0");

/** A span of time as a flight clock reads it: "22 min 09 s", "5 h 12 min", "100 days 4 h". */
export function clockWords(s: number): string {
  const t = Math.max(0, Math.round(s));
  const day = constant("day");
  const d = Math.floor(t / day);
  const h = Math.floor((t % day) / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = t % 60;
  if (d >= 2) return `${sayNumber(d, 0, { decimals: 0 })} days${d < 30 && h ? ` ${h} h` : ""}`;
  if (d >= 1) return `${d * 24 + h} h ${pad(m)} min`;
  if (h >= 1) return `${h} h ${pad(m)} min`;
  if (m >= 1) return `${m} min ${pad(sec)} s`;
  return `${sec} s`;
}

/** A speed in km/s, as the HUD reads it ("4.39 km/s"; below 10 m/s in m/s). */
export function speedWords(m_s: number): string {
  return Math.abs(m_s) < 10 ? `${sayNumber(m_s, 2, { decimals: 1 })} m/s` : `${sayNumber(m_s / 1000, 3, { decimals: 2 })} km/s`;
}

/** A length as the HUD reads it: metres close in, km, then millions of km and AU (the chart's own words). */
export function rangeWords(m: number): string {
  if (m < 10_000) return `${sayNumber(m, 0, { decimals: 0 })} m`;
  return distanceWords(m / 1000 / KM_PER_AU);
}

/** The value of one figure, in its own words. */
export function figureValue(f: FlightFigure): string {
  switch (f.unit) {
    case "m/s":
      return speedWords(f.value);
    case "m":
      return rangeWords(f.value);
    case "s":
      return f.under_way ? "now" : `in ${clockWords(f.value)}`;
    case "g":
      return `${sayNumber(f.value, 2, { decimals: 2 })} g`;
  }
}

/** A bar under a figure, 0 to 1, and whether it is past what the ship can do, where the figure has one. */
export function figureBar(f: FlightFigure): { share: number; over: boolean } | null {
  if (f.id === "dv_needed" && typeof f.short_m_s === "number" && f.short_m_s > 0) return { share: 1, over: true };
  if (f.id === "dv_needed" && typeof f.of_tanks === "number") return { share: Math.min(1, f.of_tanks), over: f.of_tanks > 1 };
  if (f.id === "braking" && typeof f.of_range === "number") return { share: Math.min(1, f.of_range), over: !!f.committed };
  if (f.id === "g_peak" && typeof f.limit_g === "number" && f.limit_g > 0) return { share: Math.min(1, f.value / f.limit_g), over: f.value > f.limit_g };
  return null;
}

/** The figures in the HUD's order. */
export function hudFigures(r: FlightFiguresRead | null): FlightFigure[] {
  if (!r) return [];
  const at = (id: string) => FLIGHT_FIGURE_ORDER.indexOf(id as FlightFigureId);
  return r.figures.filter((f) => at(f.id) >= 0).sort((a, b) => at(a.id) - at(b.id));
}

const inputWords = (i: FigureInput): string => {
  const v = i.unit === "m/s" ? speedWords(i.value) : i.unit === "m" ? rangeWords(i.value) : i.unit === "kg" ? `${sayNumber(i.value / 1000, 3)} t` : i.unit === "N" ? `${sayNumber(i.value / 1000, 3)} kN` : i.unit === "s" ? "" : `${sayNumber(i.value, 3)} ${i.unit}`;
  return v ? `${i.name} ${v}` : i.name;
};

/** One figure's "Why?" in a line: the equation, what it was given, and the block's name. */
export function whyWords(f: FlightFigure): string {
  const w = f.why;
  const given = w.inputs.filter((i) => i.unit !== "s").map(inputWords).join(", ");
  return [w.shown, given || null, w.words].filter(Boolean).join(" · ");
}

/** The light delay as the selection line reads it: "13 min 15 s". */
export function lightDelayWords(s: number): string {
  return s < 1 ? `${sayNumber(s * 1000, 2)} ms` : clockWords(s);
}

/** The light delay target kept per construct, on this device (design 9.1: "the choice is kept per construct"). */
export interface LightTargets {
  get(construct: string): string | undefined;
  set(construct: string, to: string | null): void;
}
