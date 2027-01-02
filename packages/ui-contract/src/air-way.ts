// A craft's way down into a world's air, or up out of it (DV1), as the kernel flew it, and that way as a film: a dive
// takes an hour or more, so it is shown sped up, and how much by is said. Only the showing is here; the way is not touched.

import type { ShipNow } from "./ships.ts";

/** One way through the air: what `ships_at` gives of a dive in hand, and what a planned one is shown by. */
export interface AirWay {
  way: "down" | "up";
  /** Seconds along it at the date asked. */
  gone_s: number;
  /** Seconds, the share of the way over the world done, and metres above where the world's heights are measured from. */
  path: [number, number, number][];
  /** The station it docks with at the bottom. */
  to?: string;
  /** How hard the air presses on its hull at the bottom, its makers' rating being 1. */
  strain?: number;
}

/** What is gone to, to see a craft that is in a world's air: itself, or the thing afloat it is docked with. Undefined: it is not in any. */
export function inAir(ships: readonly ShipNow[] | undefined, construct: string): ShipNow | undefined {
  const s = ships?.find((x) => x.construct === construct);
  if (s?.kind === "docked") return ships!.find((x) => x.construct === s.with && x.aloft && x.with);
  return s && (s.aloft || s.hop?.air) && s.with ? s : undefined;
}

/** How high it is `t_s` along, m. */
export function heightOn(path: AirWay["path"], t_s: number): number {
  const i = path.findIndex((p) => p[0] > t_s);
  if (i === 0) return path[0]![2];
  if (i < 0) return path[path.length - 1]?.[2] ?? 0;
  const [a, b] = [path[i - 1]!, path[i]!];
  return a[2] + ((b[2] - a[2]) * (t_s - a[0])) / Math.max(1e-9, b[0] - a[0]);
}

/** Of the film, the part given to the clock rather than to height passed, so a slow last mile still moves. */
const BY_CLOCK = 0.35;
/** Seconds a film of it lasts. */
export const AIR_FILM_S = 36;

export interface AirFilm {
  /** Seconds along the way when the film is `u` (0 to 1) through. */
  at(u: number): number;
  /** How many times faster than it is flown, there. */
  rate(u: number): number;
}

/** The part of a way at or under `top_m` (where there is air to see) as a film: even in height passed, with some of it even in time. */
export function airFilm(path: AirWay["path"], top_m: number): AirFilm | null {
  // From where it crosses the top of what can be seen.
  const rows: [number, number][] = [];
  path.forEach(([t, , h], i) => {
    const was = path[i - 1];
    if (was && was[2] > top_m !== h > top_m) rows.push([was[0] + ((t - was[0]) * (top_m - was[2])) / (h - was[2]), top_m]);
    if (h <= top_m) rows.push([t, h]);
  });
  if (rows.length < 2) return null;
  const all_s = rows[rows.length - 1]![0] - rows[0]![0];
  const passed = rows.map((r, i) => (i ? Math.abs(r[1] - rows[i - 1]![1]) : 0));
  const all_m = passed.reduce((a, b) => a + b, 0);
  if (!(all_s > 0)) return null;
  const clock = all_m > 0 ? BY_CLOCK : 1;
  let u = 0;
  const ends = rows.map((r, i) => (u += i ? (clock * (r[0] - rows[i - 1]![0])) / all_s + (1 - clock) * (all_m > 0 ? passed[i]! / all_m : 0) : 0));
  const leg = (x: number) => Math.max(1, Math.min(rows.length - 1, ends.findIndex((e) => e >= x) < 0 ? rows.length - 1 : ends.findIndex((e) => e >= x)));
  return {
    at(x) {
      const i = leg(x);
      const k = Math.max(0, Math.min(1, (x - ends[i - 1]!) / Math.max(1e-12, ends[i]! - ends[i - 1]!)));
      return rows[i - 1]![0] + k * (rows[i]![0] - rows[i - 1]![0]);
    },
    rate(x) {
      const i = leg(x);
      return (rows[i]![0] - rows[i - 1]![0]) / Math.max(1e-12, ends[i]! - ends[i - 1]!) / AIR_FILM_S;
    },
  };
}
