// What ground each drawn world wants (PQ0): the GPU drawing notes, for every lit world with cube face pictures, how
// large its disc is on screen, which tile level would meet those pixels and which way the viewer looks at it in the
// world's own frame. The finer-ground reader (views/body/src/finer-tiles.ts) reads the notes, so a world drawn large
// sharpens in whichever view draws it, chosen or not, with nothing pressed.
//
// One shared note for the page: there is one kernel worker, so what matters is which world is largest on any screen.
import { WantList, type Want } from "../../ui-contract/src/index.ts";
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

// On the one want list (ui-contract want-list.ts): the wider the disc, the more it matters.
const list = new WantList<GroundWant & Want>();

/** Called by the drawing for each lit world with faces, every frame (cheap: one map write). */
export function noteGroundWant(w: GroundWant): void {
  list.note({ ...w, priority: w.disc_px });
}

/** The worlds drawn lately, with faces, that want finer ground than level 0, largest on screen first (the reader knows which of their tiles it holds). */
export function groundWants(now = performance.now()): GroundWant[] {
  return list.wanted(now).filter((w) => w.level > 0 && w.have >= 0);
}

/** How large a world is drawn now (0 when it is not drawn), for ordering the first reads. */
export function drawnSize(id: string, now = performance.now()): number {
  return list.get(id, now)?.disc_px ?? 0;
}
