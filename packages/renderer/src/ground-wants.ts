// What ground each drawn world wants (PQ0): the GPU drawing notes, for every lit world with cube face pictures, how
// large its disc is on screen, which tile level would meet those pixels and which way the viewer looks at it in the
// world's own frame. The finer-ground reader (views/body/src/finer-tiles.ts) reads the notes, so a world drawn large
// sharpens in whichever view draws it, chosen or not, with nothing pressed.
//
// One shared note for the page: there is one kernel worker, so what matters is which world is largest on any screen.
import type { Vec3 } from "./frames.ts";

export interface GroundWant {
  /** The world's id as drawn (its address). */
  id: string;
  /** Its disc's width on screen, pixels. */
  disc_px: number;
  /** The tile level whose samples meet the pixels (texture-ladder.ts `levelFor` of `faceSize`), 0 when level 0 does. */
  level: number;
  /** The deepest level its faces hold now; -1 while it has no face pictures (not read yet, or no ground). */
  have: number;
  /** Unit direction from its centre toward the viewer, in its own frame (pole on z), as the face pictures are laid. */
  toward: Vec3;
  /** When it was last drawn (performance.now()). */
  at: number;
}

const notes = new Map<string, GroundWant>();
/** A note older than this is a world no longer drawn. */
export const WANT_STALE_MS = 1500;

/** Called by the drawing for each lit world with faces, every frame (cheap: one map write). */
export function noteGroundWant(w: GroundWant): void {
  notes.set(w.id, w);
}

/** The worlds drawn lately, with faces, that want finer ground than level 0, largest on screen first (the reader knows which of their tiles it holds). */
export function groundWants(now = performance.now()): GroundWant[] {
  const out: GroundWant[] = [];
  for (const [id, w] of notes) {
    if (now - w.at > WANT_STALE_MS) notes.delete(id);
    else if (w.level > 0 && w.have >= 0) out.push(w);
  }
  return out.sort((a, b) => b.disc_px - a.disc_px || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** How large a world is drawn now (0 when it is not drawn), for ordering the first reads. */
export function drawnSize(id: string, now = performance.now()): number {
  const w = notes.get(id);
  return w && now - w.at <= WANT_STALE_MS ? w.disc_px : 0;
}
