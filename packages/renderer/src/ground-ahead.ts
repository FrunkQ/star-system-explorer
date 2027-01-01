// Ground made ahead of whoever moves over it (GV8; Alex, 31 Dec 2026: "The speed up in render may allow teh world to be
// created ahead of us"). The fine ground is drawn round a middle, which was the landing site for good, so nobody could go
// further than `WALK_HALF` from it. Now the middle goes with them: while one nears the edge of what is made, the ground round
// a middle further on is read, and when it is all there the middle moves. The site stays the origin of every place on the
// ground; only what is drawn finely goes along. Pure numbers, metres east and north of the site.

type P = readonly [number, number];

/** How far from the middle one may be before the next is asked for, and how far ahead of oneself it lies, m (fudge register, GV8-ahead). */
const ASK_M = 700;
const AHEAD_M = 1000;
/** Farthest from the site, m, and as a share of the world's radius: the frame is a flat plane laid on a round world, and farther out "up" is no longer up. */
const FAR_M = 60_000;
const FAR_SHARE = 0.02;

export const farthestFrom = (radius_m: number): number => Math.min(FAR_M, FAR_SHARE * radius_m);
/** Is a place on the ground made round a middle? */
export const madeRound = (mid: P, half_m: number, x: number, y: number): boolean => Math.max(Math.abs(x - mid[0]), Math.abs(y - mid[1])) <= half_m;

/** The next middle for one at `at` going `way` (any length; none: standing), or null while what is made will do. */
export function nextMiddle(mid: P, at: P, way: P, radius_m: number): [number, number] | null {
  if (Math.max(Math.abs(at[0] - mid[0]), Math.abs(at[1] - mid[1])) < ASK_M) return null;
  const v = Math.hypot(way[0], way[1]);
  const k = v > 0.1 ? AHEAD_M / v : 0;
  let to: [number, number] = [at[0] + way[0] * k, at[1] + way[1] * k];
  const far = farthestFrom(radius_m);
  const d = Math.hypot(to[0], to[1]);
  if (d > far) to = [(to[0] * far) / d, (to[1] * far) / d];
  // Whole tens, so that two screens of one drive ask for the same ground.
  to = [Math.round(to[0] / 10) * 10, Math.round(to[1] / 10) * 10];
  return Math.max(Math.abs(to[0] - mid[0]), Math.abs(to[1] - mid[1])) > ASK_M / 2 ? to : null;
}

/** Whether one going so must slow now to stop on the ground that is made: where it would be, `react_s` on and braking gently, is past its edge. */
export function mustSlow(mid: P, half_m: number, at: P, v: P, brake_m_s2: number, react_s = 1): boolean {
  const s = Math.hypot(v[0], v[1]);
  if (s < 0.5) return false;
  const go = s * react_s + (s * s) / (2 * brake_m_s2);
  return !madeRound(mid, half_m - 15, at[0] + (v[0] / s) * go, at[1] + (v[1] / s) * go);
}

/** Two lists of landforms or rivers as one, each kept once. */
export function together<T>(a: readonly T[], b: readonly T[]): T[] {
  const seen = new Set(a.map((x) => JSON.stringify(x)));
  return [...a, ...b.filter((x) => !seen.has(JSON.stringify(x)))];
}
