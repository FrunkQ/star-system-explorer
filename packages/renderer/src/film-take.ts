// The takes of a landing's film (TV22): the same moments of the way down, each seen from one of a few good places. Take 0
// is the film as it was cut by hand; any other number deals another mix, the same one every time it is asked for, so a take
// worth keeping is a number, and a player's screen given that number shows the same film. Kinds of picture can be left out.
import type { FilmCamera, FilmCut, FilmShot } from "./landing-film.ts";

/** What can be left out of a film: the view out of the window, the ship's own screen, the camera on the ground. */
export const FILM_KINDS = ["window", "screen", "ground"] as const;
export type FilmKind = (typeof FILM_KINDS)[number];
export const FILM_KIND_WORDS: Record<FilmKind, string> = { window: "Window", screen: "Ship's screen", ground: "From the ground" };

/** One way a moment can be seen. */
export interface FilmLook {
  camera: FilmCamera;
  screen?: boolean;
  /** Which of its places that camera stands in (`FILM_ANGLES`); left out, its first. */
  angle?: number;
}
export const kindOf = (l: FilmLook): FilmKind | null => (l.camera === "window" ? (l.screen ? "screen" : "window") : l.camera === "ground" ? "ground" : null);
const same = (a: FilmLook | undefined, b: FilmLook) => !!a && a.camera === b.camera && !!a.screen === !!b.screen;
/** What stands in for a moment whose every picture is left out: these show the craft and need nothing else. */
const STAND_INS: readonly FilmLook[] = [{ camera: "outside" }, { camera: "chase" }, { camera: "outside", angle: 1 }];

/** An even number from 0 to 1 for a take and a place in it: the same for the same two (mulberry32). */
export function dealt(take: number, n: number): number {
  let a = (Math.imul(take, 0x9e3779b1) + Math.imul(n + 1, 0x85ebca6b)) >>> 0;
  a = (a + 0x6d2b79f5) >>> 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
/** A shot of another take is this much shorter or longer than it was cut by hand, at most. */
export const TAKE_LENGTHS = [0.85, 1.2] as const;

/**
 * The shots of a take, for the shots that fall in this flight (so no two that meet are the same picture twice). The marks
 * and the legs are the hand-cut film's: a take changes where a moment is seen from and how long it holds, never what happens.
 */
export function dealFilm(shots: readonly FilmShot[], take: number, without: readonly FilmKind[] = []): FilmShot[] {
  let last: FilmLook | undefined;
  return shots.map((s, n) => {
    const own: FilmLook = { camera: s.camera, ...(s.screen ? { screen: true } : {}), ...(s.angle ? { angle: s.angle } : {}) };
    const left = [own, ...(s.looks ?? [])].filter((l) => !without.includes(kindOf(l)!));
    // A moment cut by hand to run on from the one before it does so in every take.
    const fresh = s.runs_on ? left : left.filter((l) => !same(last, l));
    const from = fresh.length ? fresh : STAND_INS.filter((l) => !same(last, l));
    const look = s.runs_on && last && (left.length === 0 || same(last, own)) ? last : (from[take ? Math.floor(dealt(take, 2 * n) * from.length) : 0] ?? own);
    last = look;
    const { camera: _c, screen: _s, angle: _a, ...rest } = s;
    const [short, long] = TAKE_LENGTHS;
    return { ...rest, ...look, seconds: take ? s.seconds * (short + (long - short) * dealt(take, 2 * n + 1)) : s.seconds };
  });
}
/** A film's cuts with the shots of a take in them, each at the moments it was cut to. */
export function dealCuts(cuts: readonly FilmCut[], take: number, without: readonly FilmKind[] = []): FilmCut[] {
  const shots = dealFilm(cuts.map((c) => c.shot), take, without);
  return cuts.map((c, i) => ({ ...c, shot: shots[i]! }));
}
