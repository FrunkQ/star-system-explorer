// The level line (one render engine design 14.7 and 17.3, track UF1b): eight levels across the top of the one frame,
// the same at every place. Each level shows the name of the thing on your chain at that level (the target); the level
// in view is marked (the camera). A press on another level goes there; a press on the level in view opens its list:
// what is in it, and the ways of looking at it (17.1: the old ways-of-looking rail folded into each level's list).
// Presentation only, like the place line it replaces: a level's place is a Place, and the shell's `go` travels to it.
// Until the levels share the one stage (UR4 to UR7), today's places stand behind them: Web and Filament are the cosmic
// web scale (Web its whole slice, WHOLE_WEB_ID), Local stars the galaxy scale on its Local galaxy screen, Ground the
// world scale on its Land screen.
import { LOCAL_GALAXY_SCREEN, type Place, type PlaceScale, type PlaceStep } from "./place.ts";
import { FILAMENT_WEB_ID, WHOLE_WEB_ID } from "./place-event.ts";
import type { RailGroup, RailLine } from "./screen.ts";

/** The eight levels, largest first (17.3). */
export const LEVELS = ["web", "filament", "nearby", "galaxy", "local", "system", "world", "ground"] as const;
export type Level = (typeof LEVELS)[number];

/** A level's word, as the line prints it over the name. */
export const LEVEL_WORDS: Record<Level, string> = {
  web: "Web",
  filament: "Filament",
  nearby: "Galaxies nearby",
  galaxy: "Galaxy",
  local: "Local stars",
  system: "System",
  world: "World",
  ground: "Ground",
};
/** The last level's word on a world with no ground to stand on (21.2): entering it starts at the cloud tops. */
export const DEPTHS_WORD = "Depths";

/** The scale of today's places that stands behind a level (null: no view of its own yet). */
export const LEVEL_SCALE: Record<Level, PlaceScale | null> = {
  web: "web",
  filament: "web",
  nearby: "cluster",
  galaxy: "galaxy",
  local: "galaxy",
  system: "system",
  world: "world",
  ground: "world",
};

/** The screen that makes a scale's place its lower level: the Local galaxy screen, and Land. */
export const GROUND_SCREEN = "surface";

/** The level a place is at. Null for no place (the Workshop). */
export function levelOfPlace(p: Place | null | undefined): Level | null {
  if (!p) return null;
  if (p.scale === "web") return p.id === WHOLE_WEB_ID ? "web" : "filament";
  if (p.scale === "cluster") return "nearby";
  if (p.scale === "galaxy") return p.screen === LOCAL_GALAXY_SCREEN ? "local" : "galaxy";
  if (p.scale === "world") return p.screen === GROUND_SCREEN ? "ground" : "world";
  return "system";
}

/** One cell of the line. */
export interface LevelCell {
  level: Level;
  word: string;
  /** The target's name at this level; null when nothing is chosen there ("none chosen"). */
  name: string | null;
  /** The level in view. */
  current: boolean;
  /** Below the level in view. */
  below: boolean;
  /** Where a press goes; null when it cannot go itself (see `quiet` and `opens`). */
  place: Place | null;
  /** Why the level cannot be pressed yet, in words. */
  quiet?: string;
  /** With no place: the level whose list a press opens instead, to choose something here first. */
  opens?: Level;
}

/**
 * The line for a place. `steps` are the place line's steps (placeSteps: the chain above, and the trail below that the GM
 * came from); `world` is the body selected at a system or world when it is a world one can go to (its address and name);
 * `viewing` is the system on the chart, for when there is no place (the Workshop); `depths` says the world in view has
 * no ground to stand on, so its last level reads Depths.
 */
export function levelLine(here: Place | null, steps: readonly PlaceStep[], names: { system: string; world?: { address: string; name: string } | null; viewing?: string; depths?: boolean }): LevelCell[] {
  const at = levelOfPlace(here);
  const iAt = at ? LEVELS.indexOf(at) : -1;
  const step = (scale: PlaceScale, local = false) => steps.find((s) => s.scale === scale && !!s.local === local);
  // The system in view: the place's, else the one on the chart (`viewing`: in the Workshop there is no place).
  const sys = here?.system ?? names.viewing ?? steps[0]?.place.system ?? "";
  const remembered = step("world");
  // The world selected here wins over the one the GM came from: pick Jupiter at the system, and World is Jupiter.
  const world = names.world ?? (remembered?.place.world ? { address: remembered.place.world, name: remembered.label } : null);
  return LEVELS.map((level, i): LevelCell => {
    // The last level is the Depths on a world with no ground (21.2), once the view there has found that out.
    const word = level === "ground" && names.depths ? DEPTHS_WORD : LEVEL_WORDS[level];
    const base = { level, word, current: level === at, below: iAt >= 0 && i > iAt };
    switch (level) {
      case "web":
        return { ...base, name: "All strands", place: { scale: "web", system: sys, id: WHOLE_WEB_ID } };
      case "filament": {
        // The web's one place names either level: the whole web is the Web level's, any other slice the Filament's.
        const s = step("web");
        const own = s && s.place.id !== WHOLE_WEB_ID ? s : null;
        return { ...base, name: own?.label ?? null, place: own?.place ?? { scale: "web", system: sys, id: FILAMENT_WEB_ID } };
      }
      case "nearby":
      case "galaxy": {
        const s = step(LEVEL_SCALE[level]!);
        return { ...base, name: s?.label ?? null, place: s?.place ?? { scale: LEVEL_SCALE[level]!, system: sys } };
      }
      case "local": {
        const s = step("galaxy", true);
        return { ...base, name: names.system ? `Round ${names.system}` : null, place: s?.place ?? { scale: "galaxy", system: sys, screen: LOCAL_GALAXY_SCREEN } };
      }
      case "system":
        return { ...base, name: names.system || null, place: { scale: "system", system: sys } };
      case "world":
        if (!world) return { ...base, name: null, place: null, opens: "system" };
        // From the ground, back up to the world's own globe (Land is a world screen too).
        return { ...base, name: world.name, place: { scale: "world", system: sys, world: world.address, ...(at === "ground" ? { screen: "body" } : {}) } };
      case "ground":
        if (!world) return { ...base, name: null, place: null, opens: "system" };
        return { ...base, name: at === "ground" ? `On ${world.name}` : null, place: { scale: "world", system: sys, world: world.address, screen: GROUND_SCREEN } };
    }
  });
}


/** The level a level stands next to when they share a scale: Galaxy and Local stars, World and Ground. */
const LOWER: Partial<Record<Level, Level>> = { galaxy: "local", world: "ground" };
const UPPER: Partial<Record<Level, Level>> = { local: "galaxy", ground: "world" };
/** Groups a lower level shares with the level above it (the table's tools are the same either way). */
const SHARED_GROUPS: readonly RailGroup[] = ["table"];

/**
 * A level's ways of looking: the rail entries of its scale (railOf), grouped as the rail groups them. Where two levels
 * share a scale, an entry that names the lower level (`level` on its rail entry) is listed there only, beside the
 * table's tools; every other entry is the upper level's.
 */
export function waysOf<G extends { group: RailGroup; words: string; lines: RailLine[] }>(level: Level, rail: readonly G[]): G[] {
  const keep = (l: RailLine): boolean => {
    if (UPPER[level]) return l.level === level || (!l.level && SHARED_GROUPS.includes(l.group));
    if (LOWER[level]) return !l.level;
    return !l.level || l.level === level;
  };
  return rail.map((g) => ({ ...g, lines: g.lines.filter(keep) })).filter((g) => g.lines.length);
}

/** The level above, or null at the top. */
export function levelAbove(l: Level): Level | null {
  const i = LEVELS.indexOf(l);
  return i > 0 ? LEVELS[i - 1]! : null;
}
