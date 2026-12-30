// What of the worlds' pictures a frame draws. Worlds' ground, clouds and air are read in the background for the whole
// system, sharper and sharper, and each read hands the view a new map of them all. A scene that read the map itself was
// built again for every one, and a picture at rest left its rest: on a quick card, paused and still beside a ship, it
// started afresh every two to four seconds for worlds behind the camera (PC, 29 Dec 2026). So the scene reads what is
// kept here, which is the same object until something the frame draws has changed.
import type { Vec3 } from "../../../renderer/src/index.ts";

/** The shape a world's record gives it: what the camera stands by. */
export interface Figure {
  flatten?: number;
  stretch?: readonly [number, number, number];
}
type Pictured = { readonly mean?: readonly number[] };
type Aired = { readonly flatten?: number; readonly stretch?: readonly [number, number, number] };

const sameList = (a?: readonly number[], b?: readonly number[]) => a === b || (!!a && !!b && a.length === b.length && a.every((x, i) => x === b[i]));

/** Every world's figure, `was` itself while none has changed. */
export function keepFigures(was: ReadonlyMap<string, Figure> | null, airs: ReadonlyMap<string, Aired>): ReadonlyMap<string, Figure> {
  const now = new Map<string, Figure>();
  for (const [id, a] of airs) if (a.flatten || a.stretch) now.set(id, { ...(a.flatten ? { flatten: a.flatten } : {}), ...(a.stretch ? { stretch: a.stretch } : {}) });
  if (!was || was.size !== now.size) return now;
  for (const [id, f] of now) {
    const o = was.get(id);
    if (!o || o.flatten !== f.flatten || !sameList(o.stretch, f.stretch)) return now;
  }
  return was;
}

export interface Worn<S, A> {
  surfaces: ReadonlyMap<string, S>;
  airs: ReadonlyMap<string, A>;
}

/** How a frame draws the worlds in its sight: `whole`, in their pictures; `shapes`, as a ball of one shade; `spots`, as a
 * spot of their mean colour (or lighting a craft with it). */
export interface InSight {
  whole?: readonly string[];
  shapes?: readonly string[];
  spots?: readonly string[];
}

/**
 * The worlds' pictures, `was` itself while it holds what `see` draws of them. A world not named there may then be a read
 * or two behind; it is up to date in the first frame that sees it.
 */
export function keepWorn<S extends Pictured, A extends Aired>(was: Worn<S, A> | null, surfaces: ReadonlyMap<string, S>, airs: ReadonlyMap<string, A>, see: InSight): Worn<S, A> {
  const same =
    was &&
    (see.whole ?? []).every((id) => was.surfaces.get(id) === surfaces.get(id) && was.airs.get(id) === airs.get(id)) &&
    (see.shapes ?? []).every((id) => was.airs.get(id)?.flatten === airs.get(id)?.flatten && sameList(was.airs.get(id)?.stretch, airs.get(id)?.stretch)) &&
    (see.spots ?? []).every((id) => sameList(was.surfaces.get(id)?.mean, surfaces.get(id)?.mean));
  return same ? was : { surfaces, airs };
}

/**
 * Whether a ball may be in the picture, erring to yes: `rel` from the eye, `forward` a unit vector. The cone is twice as
 * wide as the picture's corners (the line of sight may be off its middle), and the ball twice its size, for its air.
 */
export function mayBeSeen(rel: Vec3, radius: number, forward: Vec3, fovY: number, aspect: number): boolean {
  const d = Math.hypot(rel[0], rel[1], rel[2]);
  if (d <= 2 * radius) return true;
  const cone = Math.atan(2 * Math.tan(fovY / 2) * Math.hypot(1, aspect));
  const off = Math.acos(Math.max(-1, Math.min(1, (rel[0] * forward[0] + rel[1] * forward[1] + rel[2] * forward[2]) / d)));
  return off - Math.asin((2 * radius) / d) <= cone;
}
