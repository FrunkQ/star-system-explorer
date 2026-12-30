// MG1: megastructures as the kernel works them out (`built_forms`, crates/sse-nav/src/forms.rs), and how one is asked
// for, tried and put. What is kept is a construct whose design is `{form: {type, settings}}`; every figure here is the
// kernel's.
import { say, sayNumber } from "./figures.ts";
import { constant } from "./sheet.ts";

/** One part in metres, where it stands about its host. */
export type FormPart =
  | { shape: "cable"; id: string; lon_deg: number; from_m: number; to_m: number; balance_m: number; width_m: number; taper: number }
  | { shape: "band"; id: string; radius_m: number; width_m: number; wall_m: number; thick_m: number; turn_s: number; gravity_m_s2: number }
  | { shape: "panels"; id: string; radius_m: number; width_m: number; count: number; arc_deg: number; turn_s: number }
  | { shape: "sheet"; id: string; radius_m: number; along_m: number; side_m: number; round_deg: number; mirror: boolean }
  /** Round its host: plates fixed together, a swarm of collectors each on its own way round, or a floor to stand on. */
  | { shape: "shell"; id: string; radius_m: number; cover: number; made: "plates" | "swarm" | "ground"; turn_s: number }
  /** A ball that goes round its host. */
  | { shape: "ball"; id: string; radius_m: number; orbit_m: number; turn_s: number }
  /** A piece of a ball round its host; `along` is the way to its middle, in the host's axes. */
  | { shape: "cap"; id: string; radius_m: number; half_deg: number; along: [number, number, number] }
  /** Behind its host, which it pushes `along`. */
  | { shape: "engine"; id: string; along: [number, number, number]; at_m: number; radius_m: number; length_m: number; lit: boolean };

/** When it does what it is for; nothing set means always. The dates are universe seconds, in digits. */
export interface FormRuns {
  off?: boolean;
  from_s?: string;
  to_s?: string;
  /** A condition of what it stands by, as a chain's own start has. */
  when?: unknown;
}

/** A place on one that a ship can hold to, and what becomes of a ship let go there. */
export interface FormDock {
  id: string;
  name: string;
  /** From the middle of what it stands by. */
  at_m: number;
  along_m_s: number;
  felt_m_s2: number;
  low_m: number;
  /** Absent when it never comes back. */
  high_m?: number;
  /** On a hull that goes round: how far from its middle, away from its host, along its way and north. */
  off_m?: [number, number, number];
  /** Its door, wide and high. */
  door_m?: [number, number];
  then: "ground" | "falls" | "lower" | "stays" | "higher" | "leaves";
  /** Where it stands: at a longitude of the ground, going round its host by itself, or on a line through its host. */
  way: { on: "ground"; lon_deg: number } | { on: "round" } | { on: "axis"; from_deg: number; along: [number, number, number] };
  /** Once round, seconds; 0 where it does not go round. */
  turn_s: number;
}

/** What one does to the light on one world, and how warm the world is without it and with it. */
export interface FormReach {
  address: string;
  label: string;
  takes: number;
  adds: number;
  /** Heat it gives off there, as so much of the star's own light. */
  glows: number;
  without_k: number;
  with_k: number;
}

/** As kept: its kind and the figures set; the rest start from the kind's own. */
export interface FormAsk {
  type: string;
  settings?: Record<string, number>;
  runs?: FormRuns;
  /** How its hull looks (`sse.dress/1`, renderer hull-dress.ts). */
  dress?: unknown;
}

export interface BuiltForm {
  type: string;
  name: string;
  settings: Record<string, number>;
  parts: FormPart[];
  figures: Record<string, number>;
  /** What it must be made of: the first material that carries it, or none (sse_nav::station `Strength`). */
  strength?: { need_j_kg: number; needs: { mark: string; what: string } | null };
  problems?: string[];
  /** Shares of the star's light on its world that it takes and sends. */
  takes: number;
  adds: number;
  host: string;
  /** How big what it is built round is, for a picture whose viewer has not been told. */
  host_radius_m?: number;
  label: string;
  /** Absent on one only tried. */
  address?: string;
  worlds?: FormReach[];
  docks?: FormDock[];
  /** The chains of blocks that worked it out. */
  chains?: string[];
  /** Why it is not doing what it is for, when it is not. */
  stopped?: string;
}

/** How a star is seen from other systems, beside the star itself, when what stands round it (or what is said of it) makes them differ. */
export interface StarAfar {
  star: string;
  luminosity_w: number;
  temperature_k: number;
  own_luminosity_w: number;
  own_temperature_k: number;
}

/** The fact that says a star's look from afar outright, and what a cover for it is written on (kernel `afar.rs`). */
export const SEEN_FROM_AFAR = "star.seen_from_afar";
/** A look in words: how much light, against the Sun, and how hot. */
export function sayLook(l: { luminosity_w: number; temperature_k: number }): string {
  const suns = l.luminosity_w / constant("L_sun");
  const much = Math.abs(suns - 1) < 0.005 ? "as much light as the Sun" : `${sayNumber(suns, 3)} times the Sun's light`;
  // Under about 800 K nothing glows for the eye (the Draper point, 798 K).
  return `${much}, ${l.temperature_k < 798 ? "all of it heat the eye can't see," : "glowing"} at ${say(l.temperature_k, "temperature").text}`;
}

/** One that stands. */
export type FormHere = BuiltForm & {
  address: string;
  /** Its record: only what was set on it. */
  kept: FormAsk;
};

/** MG16: the ground people live on, on a structure that has any (kernel `built_ground`). */
export interface BuiltGround {
  /** All round a ring, a strip round the middle of a sphere, or all over a ball. */
  lie: "ring" | "strip" | "ball";
  /** From one edge to the other, and all the way round, metres. */
  wide_m: number;
  round_m: number;
  area_m2: number;
  /** How many times the map is laid end to end. */
  stretches: number;
  gravity_m_s2: number;
  /** From its middle outward, each a share of the way to the edge. */
  belts: { from: number; to: number; share: number; light_w_m2: number; height_m: number; t_k: number; air: number }[];
  /** By number, `belt * 7 + use`: what each cell of the map names. */
  zones: { use: "sea" | "city" | "industry" | "farm" | "wet" | "mid" | "dry"; share: number; t_k: number; label: string; frozen?: boolean; boiled?: boolean; trees?: number; green?: number; grows_kg_m2_s?: number }[];
  /** Shares of its ground by what is there, most first. */
  kinds: { label: string; share: number }[];
  /** How many its farms feed. */
  people: number;
  plants: { rgb: [number, number, number]; word: string } | null;
  /** Heavy industry on its far face, as a share of its ground. */
  outside: number;
  air_kg: number;
  sea_kg: number;
  /** What is wrong with living there, if anything. */
  says: string[];
  cells: { long: number; wide: number; stretch: number; belts: number };
}

/** What makes a world a chosen warmth, or why nothing can. */
export interface WarmedTo {
  world: string;
  now_k: number;
  want_k: number;
  form?: { type: string; settings: Record<string, number> };
  gives_k?: number;
  why?: string;
}

/** A kind as the ships pack lists it (`built_forms.types`), for the chooser. */
export interface FormKind {
  id: string;
  name: string;
  /** Goes round a "star" or a "world". */
  on: string;
  what: string;
  settings: { id: string; name: string; unit?: string; v: number; times?: string; min: number; max: number; log?: boolean; whole?: boolean; what: string }[];
}

/** Is it a sheet of film, that is weighed by its area? */
export const ofFilm = (parts: readonly FormPart[]): boolean => parts.some((p) => p.shape === "sheet" || p.shape === "cap");
