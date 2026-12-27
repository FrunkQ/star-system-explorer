// A world under its star at another date, for a view that stands on it (GD1): the star's size and light in the sky, how
// far off it is, how much of its light arrives, and whether the seas are still there. Every number is read off the look
// ahead's own scene (fate.ts `sceneAt`: the star, the orbits and the dated events the kernel gave), and nothing is kept:
// the same date asked twice gives the same world. The sea and the air come in as shares left, so stored histories of
// either can be handed in later with nothing changed in the drawing.
import { constant } from "./sheet.ts";
import { fmtAge } from "./fate.ts";
import { say, sayNumber } from "./figures.ts";
import type { LightLeft } from "./light.ts";
import type { SystemScene } from "./scene.ts";

/** What a look ahead says of one world at the date shown. */
export interface WorldFate {
  /** The seas are gone: the star's age when the kernel dates their loss, Myr. */
  seas_lost_myr?: number;
  /** The world itself has gone from the system. */
  gone?: "swallowed" | "loosed";
}

/** The star as a world sees it now: what `worldAtDate` moves. */
export interface UnderStar {
  star_k: number;
  /** What the star's own air lets out of its glow, where that is not all of it. */
  star_left?: LightLeft;
  /** The star's angular size as its radius over its distance (the sine of the angle its disc's edge stands at). */
  sun_radius: number;
  host_lsun?: number;
  orbit_m?: number;
}

/** The same at a date, with what is left of the world's sea and air. */
export interface WorldAtDate extends Required<Omit<UnderStar, "star_left">>, Pick<UnderStar, "star_left"> {
  age_myr: number;
  phase: string;
  /** The star's light on the world then over now. */
  starlight: number;
  /** The share of today's sea still there, 0 to 1. Today only 1 or 0: the kernel dates the loss, not the fall. */
  sea_left: number;
  /** The share of today's air still there, 0 to 1. Always 1 until the kernel answers how air is lost. */
  air_left: number;
  seas_lost_myr?: number;
  gone?: WorldFate["gone"];
}

/**
 * The world `body` (going round the star as, or with, `orbiter`) at the date `scene` shows, or null when it shows today,
 * or when the star that ages is not the one that lights it (`star`).
 */
export function worldAtDate(scene: Pick<SystemScene, "star_then" | "worlds_then" | "subjects">, body: string, orbiter: string, star: string | undefined, now: UnderStar): WorldAtDate | null {
  const s = scene.star_then;
  if (!s || (star && star !== s.address) || !now.orbit_m || !now.host_lsun) return null;
  const fate = { ...scene.worlds_then?.[orbiter], ...scene.worlds_then?.[body] };
  const a_au = scene.subjects.find((x) => x.address === orbiter)?.orbit?.a_au;
  const orbit_m = a_au ? a_au * constant("au") : now.orbit_m;
  // Its light from its size and temperature (Stefan and Boltzmann), over the Sun's.
  const host_lsun = s.radius_sun ** 2 * (s.teff_k / constant("T_sun")) ** 4;
  return {
    age_myr: s.age_myr,
    phase: s.phase,
    star_k: s.teff_k,
    ...(s.light_left ? { star_left: s.light_left } : {}),
    sun_radius: Math.min(0.999, (s.radius_sun * constant("R_sun")) / orbit_m),
    host_lsun,
    orbit_m,
    starlight: (host_lsun / now.host_lsun) * (now.orbit_m / orbit_m) ** 2,
    sea_left: fate.seas_lost_myr !== undefined ? 0 : 1,
    air_left: 1,
    ...(fate.seas_lost_myr !== undefined ? { seas_lost_myr: fate.seas_lost_myr } : {}),
    ...(fate.gone ? { gone: fate.gone } : {}),
  };
}

/** Light steps finer than this change nothing anybody could see grow, so the plants are not read again between them. */
const LIGHT_STEP = 1.02;

/** What the kernel is asked what grows by, as text: the same text needs no new read. "" is today. */
export function growsKey(w: Pick<WorldAtDate, "starlight" | "sea_left"> | null): string {
  if (!w) return "";
  // With no sea nothing grows, whatever the light.
  if (w.sea_left <= 0) return "dry";
  const step = Math.round(Math.log(w.starlight) / Math.log(LIGHT_STEP));
  return step === 0 && w.sea_left === 1 ? "" : `${step}/${w.sea_left}`;
}

/** The light a `growsKey` stands for, as `read_living_cover` takes it. */
export function growsUnder(key: string): { starlight: number; sea_left: number } | null {
  if (!key) return null;
  if (key === "dry") return { starlight: 1, sea_left: 0 };
  const [step, sea] = key.split("/").map(Number);
  return { starlight: LIGHT_STEP ** step!, sea_left: sea! };
}

/** The date in plain sentences for whoever stands there: what has happened, and what is not worked out. */
export function dateWords(w: WorldAtDate, names: { world: string; star: string }, ground_k: number | null): string[] {
  const times = sayNumber(w.starlight, 2);
  const out = [`${names.star} at ${fmtAge(w.age_myr)}: ${times} times today's light falls here${ground_k ? `, and the ground's mean is ${say(ground_k, "temperature").text}` : ""}.`];
  if (w.seas_lost_myr !== undefined) out.push(`The seas went at ${fmtAge(w.seas_lost_myr)}, when the light passed what a world with oceans can shed; nothing has rained or grown since. How long they took to go is not worked out yet, so they are here before that date and gone after it.`);
  out.push("The air is drawn as it is today: how a world loses its air is not worked out yet.");
  return out;
}
