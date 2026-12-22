/**
 * The one frame on a player's screen (track UF5, one render engine design 14.3): the same frame as the GM's with fewer
 * places filled, as the dial and what the GM sent decide. The sums only: which part of a screen document is the picture,
 * which level the picture is at, and what the read-only level line says. Nothing here asks the kernel for anything, and
 * a name shows only where the seat's own scene or the send carries it: the line never tells a table what it has not met.
 */
import { LEVELS, LEVEL_WORDS, type Level } from "./levels.ts";
import { reaches, type Freedom } from "./freedom.ts";
import { landingShowOf } from "./landing.ts";
import type { Shown } from "./seat.ts";
import type { ViewChoice, ViewControlsSpec } from "./view-controls.ts";

/** What a player's part hands the frame, where the GM's view hands `FrameFill`: no time, no depths, no writing. */
export interface SeatFill {
  /** One line: what this picture is and how it was made. */
  words: string;
  refining?: boolean;
  /** Metres one CSS pixel spans at the target's distance; null where the picture has no one scale. */
  m_per_px?: number | null;
  /** The tool rail's Home: ring home and level the view. Absent: Home is quiet here. */
  home?: () => void;
  /** The view controls the part can honour on this screen; absent, no chips. */
  controls?: ViewControlsSpec;
  /** The view the part shows before the player chooses their own: what the GM sent. */
  view?: ViewChoice;
}

/**
 * The part of a screen that is the picture, by its place in the list, or null where the screen keeps its own
 * arrangement inside the frame. A grid or a stack with exactly one part that fills a box is a picture with cards beside
 * it: the picture fills the frame and the rest are the info panel's sections, in area order. A page (a report), tiles
 * that wrap (flow), a screen of cards only and a screen of several pictures are arrangements the GM made on purpose.
 */
export function pictureOf(layout: string, boxes: readonly boolean[]): number | null {
  if (layout !== "grid" && layout !== "stack") return null;
  const fills = boxes.flatMap((b, i) => (b ? [i] : []));
  return fills.length === 1 ? fills[0]! : null;
}

/** The Local stars screen's document id: it stands at the galaxy's scale but is a level of its own. */
const LOCAL_STARS = "sse.workspace.gm.your-systems";

/** The scales a send may name (bookmark.ts `ViewRecord.scale`), as levels. */
const SENT_LEVEL: Readonly<Record<string, Level>> = { web: "filament", cluster: "nearby", galaxy: "galaxy", system: "system", world: "world" };

/** The level a player's screen is at, from what was sent; the system until something is. */
export function seatLevel(shown: Shown | null | undefined): Level {
  if (!shown || !("scope" in shown)) return "system";
  if (landingShowOf(shown.landing) || shown.site) return "ground";
  if (shown.instrument === LOCAL_STARS) return "local";
  // A world sent to the table is seen on the world's own screen; its system's chart is still the system.
  return SENT_LEVEL[shown.scale ?? "system"] ?? "system";
}

export interface SeatLevelCell {
  level: Level;
  word: string;
  /** The name the seat knows it by, or null. */
  name: string | null;
  current: boolean;
}

/** The eight levels as a player's screen prints them: read only, named only where the table knows the name. */
export function seatLevelLine(at: Level, names: Partial<Record<Level, string | null | undefined>>): SeatLevelCell[] {
  return LEVELS.map((level) => ({ level, word: LEVEL_WORDS[level], name: names[level] || null, current: level === at }));
}

/** Which of the frame's places a dial stop fills: Watch has none to press, Look has the rail, Adjust the chips too. */
export function seatPlaces(at: Freedom): { rail: boolean; chips: boolean } {
  return { rail: reaches("look", at), chips: reaches("adjust", at) };
}
