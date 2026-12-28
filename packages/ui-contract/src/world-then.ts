// A world under its star at another date, for a view that stands on it (GD1): the star's size and light in the sky, how
// far off it is, how much of its light arrives, and whether the seas are still there. Every number is read off the look
// ahead's own scene (fate.ts `sceneAt`: the star, the orbits, the dated events and the worlds' accounts the kernel gave),
// and nothing is kept: the same date asked twice gives the same world. What is left of the sea, the steam and the air
// is the kernel's (sse-time worlds.rs, GD2).
import { constant } from "./sheet.ts";
import { fmtAge } from "./fate.ts";
import { say, sayNumber } from "./figures.ts";
import type { LightLeft } from "./light.ts";
import type { DateUnder } from "./living.ts";
import type { SystemScene } from "./scene.ts";

/** What a look ahead says of one world at the date shown. */
export interface WorldFate {
  /** The light passed what a world with oceans can shed and its seas began to boil: the star's age then, Myr. */
  seas_lost_myr?: number;
  /** The last of the sea, of the steam it became and of the air went at these ages, Myr. */
  seas_dry_myr?: number;
  steam_lost_myr?: number;
  air_lost_myr?: number;
  /** What its accounts hold at the date: the shares of today's sea and air, and the steam's weight, Pa. */
  sea_left?: number;
  air_left?: number;
  steam_pa?: number;
  /** The star's light on it then over now, its mean temperature at the ground, and all the air on it, steam counted (TP11, kernel `world_date.rs`). */
  starlight?: number;
  t_surface_k?: number;
  pressure_bar?: number;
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
export interface WorldAtDate extends Required<Omit<UnderStar, "star_left">>, Pick<UnderStar, "star_left">, Pick<WorldFate, "seas_lost_myr" | "seas_dry_myr" | "steam_lost_myr" | "air_lost_myr" | "gone"> {
  age_myr: number;
  phase: string;
  /** The star's light on the world then over now. */
  starlight: number;
  /** Its mean temperature at the ground, K, and all the air that lies on it, steam counted, bar. */
  t_surface_k: number;
  pressure_bar: number;
  /** The share of today's sea still there, 0 to 1. */
  sea_left: number;
  /** The share of today's air still there, 0 to 1, steam not counted. */
  air_left: number;
  /** The weight of the steam overhead, Pa. */
  steam_pa: number;
}

/**
 * The world `body` (going round the star as, or with, `orbiter`) at the date `scene` shows, or null when it shows today,
 * when the star that ages is not the one that lights it (`star`), or when the look ahead says nothing of this world.
 */
export function worldAtDate(scene: Pick<SystemScene, "star_then" | "worlds_then" | "subjects">, body: string, orbiter: string, star: string | undefined, now: UnderStar): WorldAtDate | null {
  const s = scene.star_then;
  if (!s || (star && star !== s.address) || !now.orbit_m || !now.host_lsun) return null;
  const fate = { ...scene.worlds_then?.[orbiter], ...scene.worlds_then?.[body] };
  // Swallowed or let go, it has no light to give the figures of: the view says so itself.
  const { starlight = 0, t_surface_k = 0, pressure_bar = 0 } = fate;
  if (!(starlight > 0) && !fate.gone) return null;
  const a_au = scene.subjects.find((x) => x.address === orbiter)?.orbit?.a_au;
  const orbit_m = a_au ? a_au * constant("au") : now.orbit_m;
  return {
    age_myr: s.age_myr,
    phase: s.phase,
    star_k: s.teff_k,
    ...(s.light_left ? { star_left: s.light_left } : {}),
    sun_radius: Math.min(0.999, (s.radius_sun * constant("R_sun")) / orbit_m),
    host_lsun: s.luminosity_sun,
    orbit_m,
    starlight,
    t_surface_k,
    pressure_bar,
    // A world with no accounts (an older look ahead) has its seas until the kernel dates their loss.
    sea_left: fate.sea_left ?? (fate.seas_lost_myr !== undefined ? 0 : 1),
    air_left: fate.air_left ?? 1,
    steam_pa: fate.steam_pa ?? 0,
    ...(fate.seas_lost_myr !== undefined ? { seas_lost_myr: fate.seas_lost_myr } : {}),
    ...(fate.seas_dry_myr !== undefined ? { seas_dry_myr: fate.seas_dry_myr } : {}),
    ...(fate.steam_lost_myr !== undefined ? { steam_lost_myr: fate.steam_lost_myr } : {}),
    ...(fate.air_lost_myr !== undefined ? { air_lost_myr: fate.air_lost_myr } : {}),
    ...(fate.gone ? { gone: fate.gone } : {}),
  };
}

/** Light steps finer than this change nothing anybody could see grow, so the plants are not read again between them. */
const LIGHT_STEP = 1.02;

/** The world's sea, air and steam to the fineness anybody could see from space: a step of these is a new face. */
const seen = (share: number) => (share <= 0 ? 0 : Math.max(0.001, Math.round(share * 1000) / 1000));

/**
 * The sea to the fineness somebody on its shore could see: a thousandth of an ocean is metres of depth, which left a
 * beach in one jump; a millionth is a few millimetres, so a film of its going moves on with every picture.
 */
const seenAshore = (share: number) => (share <= 0 ? 0 : Math.max(1e-6, Math.round(share * 1e6) / 1e6));

/** And its steam, to two figures. */
const seenPa = (pa: number) => {
  if (!(pa > 0)) return 0;
  const step = 10 ** (Math.floor(Math.log10(pa)) - 1);
  return Math.round(pa / step) * step;
};
/** What the ground is laid by at a date, as text: the same text needs no new read. "" is today. */
export function growsKey(w: Pick<WorldAtDate, "starlight" | "sea_left" | "air_left" | "steam_pa"> | null): string {
  if (!w) return "";
  // With no sea nothing grows, whatever the light.
  if (w.sea_left <= 0) return "dry";
  const step = Math.round(Math.log(w.starlight) / Math.log(LIGHT_STEP));
  const [sea, air, steam] = [seenAshore(w.sea_left), seen(w.air_left), seenPa(w.steam_pa)];
  return step === 0 && sea === 1 && air === 1 && steam === 0 ? "" : `${step}/${sea}/${air}/${steam}`;
}

/** With no sea nothing grows, and only its warmth and air tell one light from another: steps this wide show from space. */
const BARE_LIGHT_STEP = 1.2;

/**
 * The date a world's whole face is drawn for from space (`worlds_then`), and that date as text: the same text needs no
 * new face. Null when the world is as it is today, or has gone.
 */
export function faceUnder(w: WorldFate | undefined): { key: string; under: DateUnder } | null {
  if (!w || w.gone || !(w.starlight! > 0)) return null;
  const [sea_left, air_left, steam_pa] = [seen(w.sea_left ?? 1), seen(w.air_left ?? 1), seenPa(w.steam_pa ?? 0)];
  const by = sea_left > 0 ? LIGHT_STEP : BARE_LIGHT_STEP;
  const step = Math.round(Math.log(w.starlight!) / Math.log(by));
  if (step === 0 && sea_left === 1 && air_left === 1 && steam_pa === 0) return null;
  return { key: `${step}/${sea_left}/${air_left}/${steam_pa}`, under: { starlight: by ** step, sea_left, air_left, steam_pa } };
}

/** The date a `growsKey` stands for, as `read_living_cover` takes it. */
export function growsUnder(key: string): DateUnder | null {
  if (!key) return null;
  if (key === "dry") return { starlight: 1, sea_left: 0, air_left: 1, steam_pa: 0 };
  const [step, sea_left, air_left, steam_pa] = key.split("/").map(Number);
  return { starlight: LIGHT_STEP ** step!, sea_left: sea_left!, air_left: air_left!, steam_pa: steam_pa! };
}

/** The date in plain sentences for whoever stands there: what has happened, and what is happening. */
export function dateWords(w: WorldAtDate, names: { world: string; star: string }, ground_k: number | null, burning = false): string[] {
  const times = sayNumber(w.starlight, 2);
  const out = [`${names.star} at ${fmtAge(w.age_myr)}: ${times} times today's light falls here${ground_k ? `, and the ground's mean is ${say(ground_k, "temperature").text}` : ""}.`];
  const share = (x: number) => (x < 0.01 ? "less than 1%" : x > 0.99 ? "over 99%" : `${Math.round(x * 100)}%`);
  if (burning) out.push("The heat has just killed everything that grew, and what is left of it burns.");
  if (w.seas_lost_myr !== undefined) {
    out.push(
      w.sea_left > 0
        ? `The light passed what a world with oceans can shed at ${fmtAge(w.seas_lost_myr)}, and the sea is boiling away: ${share(w.sea_left)} of it is left.`
        : `The last of the sea boiled away at ${fmtAge(w.seas_dry_myr ?? w.seas_lost_myr)}.`,
    );
  }
  if (w.steam_pa > 0) out.push(`The steam overhead weighs ${say(w.steam_pa, "pressure").text}; the star splits it and its hydrogen leaks to space.`);
  else if (w.steam_lost_myr !== undefined) out.push(`The last of the steam was lost to space at ${fmtAge(w.steam_lost_myr)}.`);
  if (w.air_lost_myr !== undefined) out.push(`The last of the air went at ${fmtAge(w.air_lost_myr)}.`);
  else if (w.air_left < 0.995) out.push(`${share(w.air_left)} of today's air is left.`);
  return out;
}
