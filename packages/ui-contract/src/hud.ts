// The one HUD (one render engine design 19, Alex 19 Dec 2026: "one coherent, consistent user interface that keeps all
// the same tools in the same place across all levels"). One layer over the picture whatever the style underneath; one
// list of elements in one order, each saying the levels where it means something; one place, the HUD chip on the line
// under the picture (Off, Names, Names and lines, then the pick-list). A view no longer says per style whether it has a
// HUD: it says once whether it has one (`ViewControlsSpec.hud`) and which elements it draws (`hudDraws`).
// Presentation only: what is ticked is kept in the view choice (`hud`, `hudOff`, `hudOn`) and so on a postcard.
import type { Level } from "./levels.ts";
import { hudShows, readViewChoice, type HudElement, type ViewChoice, type ViewControlsSpec } from "./view-controls.ts";

/** One element of the one list, with the levels where it means something (19.3). */
export interface HudItem extends HudElement {
  levels: readonly Level[];
  /** Why a view that does not draw it yet does not, where that is one reason everywhere. */
  waits?: string;
}

/** Why the gates and the horizon wait anywhere but on the way down to the ground (ship flight design 9.3). */
export const WHY_FILM_HUD_LATER = "Drawn on the way down to the ground; here it comes with the views from aboard a ship";
/** Why an element of this level is listed quiet: the view still draws its HUD as one piece (UF2 to UF4 move each level). */
export const WHY_HUD_NOT_YET = "Not chosen one by one over this view yet";

const ALL: readonly Level[] = ["web", "filament", "nearby", "galaxy", "local", "system", "world", "ground"];
const GALAXY_DOWN: readonly Level[] = ["galaxy", "local", "system", "world", "ground"];
const CRAFT: readonly Level[] = ["local", "system", "world", "ground"];
const NEAR_CRAFT: readonly Level[] = ["system", "world", "ground"];
const WORLD_DOWN: readonly Level[] = ["world", "ground"];

/**
 * The one list, in its one order (19.3, with the web's lenses of 18 Dec at the top levels). The ids the views already
 * kept on the device stay: `names`, `orbits` (now every path of motion), `tracks`, `flight`, `trajectory`, `horizon`,
 * `why`, `structure`, `life`; the grid and scale rings are `scale`. The flight list's inset map is dropped: the level line and Back answer where the path is.
 */
export const HUD_ITEMS: readonly HudItem[] = [
  { id: "names", label: "Names", says: "The names of what is on view, beside each", levels: ALL },
  { id: "scale", label: "Grid and scale rings", says: "The grid, range rings and distances: the picture's scale laid over it", levels: ALL },
  { id: "orbits", label: "Paths of motion", says: "Each thing's path: orbit lines, the stars' drift, the Sun's orbit round the galaxy, our satellites' orbits and the streams of those torn apart", levels: ["nearby", "galaxy", "local", "system", "world"] },
  { id: "places", label: "Your places", says: "Points of interest, postcards taken and your systems, marked where they are", levels: ALL },
  { id: "unsurveyed", label: "Unsurveyed", says: "What nobody has surveyed yet, marked as unknown", levels: GALAXY_DOWN },
  // The small things, each left out by its own tick (R4, Alex 1 Jan 2027): there are far more of them than a map can hold.
  { id: "belts", label: "Belts and clouds", says: "Belts, discs of ice and the far cloud of comets", levels: ["system"] },
  { id: "asteroids", label: "Asteroids", says: "Each asteroid and other small body on record", levels: ["system"] },
  { id: "comets", label: "Comets", says: "The comets with names, and the brightest of those without round each star", levels: ["system"] },
  { id: "every-comet", label: "Every passing comet", says: "With Comets: all those near the star now, not only the brightest", startsOff: true, levels: ["system"] },
  { id: "structure", label: "Structures", says: "True: the light coloured by where its matter is (void, sheet, filament, knot), with each group and cluster marked by a haze its own size", levels: ["web", "filament"] },
  { id: "life", label: "Life", says: "True: brightness by the planets that could host life (stars kept safe from supernovae, after Dayal et al. 2015) rather than by light", startsOff: true, levels: ["web", "filament"] },
  { id: "tracks", label: "Tracks", says: "Each craft's track: flown solid, the plan ahead dashed, with ticks at even steps of time", levels: CRAFT },
  { id: "flight", label: "Flight", says: "The followed craft's flight figures: Δv, the next burn, speed and range to the target, braking distance, g", levels: CRAFT },
  { id: "why", label: "Why?", says: "Under each flight figure, the block that worked it out and what it was given", startsOff: true, levels: CRAFT },
  { id: "trajectory", label: "Trajectory", says: "Diamond gates along the plan ahead, about one every two seconds of watching", waits: WHY_FILM_HUD_LATER, levels: NEAR_CRAFT },
  { id: "horizon", label: "Horizon", says: "An artificial horizon: the level of the world below, or of the orbit plane", waits: WHY_FILM_HUD_LATER, levels: NEAR_CRAFT },
  { id: "landing", label: "Landing", says: "The site marker, the verdict, slope and hazard tint, the path down and the height above the ground", levels: ["world", "ground"] },
  // What the user needs to know down there (one render engine design 21.5, UF4), at the World and Ground or Depths levels.
  { id: "outside", label: "Outside", says: "The air outside: its pressure, temperature, what it is, the wind, and whether it is safe to go out", levels: WORLD_DOWN },
  { id: "hull", label: "Hull", says: "The followed craft's hull against the outside: pressure, heat and buffet as margins, or as the excess past each limit", levels: WORLD_DOWN },
  { id: "depth", label: "Depth", says: "How high above or how far below a named level: the ground, the cloud tops or the one bar level", levels: WORLD_DOWN },
  // The Aids (21.6, Alex 19 Dec 09:50, question 27): optional, off until ticked, drawn in the scene's own light.
  { id: "range-markers", label: "Range markers", says: "Markers of known size at known ranges in the scene, fading with the real visibility, to read haze and distance by", startsOff: true, levels: WORLD_DOWN },
  { id: "colour-card", label: "Colour card", says: "A card of known colours held in the picture and lit by the light there, with a lamp to compare", startsOff: true, levels: WORLD_DOWN },
  { id: "light-meter", label: "Light meter", says: "The camera's light reading shown in the picture", startsOff: true, levels: WORLD_DOWN },
  { id: "listen", label: "Listen", says: "What it sounds like there", startsOff: true, levels: WORLD_DOWN },
];

/** The elements whose ticks the quick choices set: the names, and the lines (the grid and the paths). */
export const HUD_NAME_IDS: readonly string[] = ["names"];
export const HUD_LINE_IDS: readonly string[] = ["scale", "orbits"];

/** What waits to be asked for over True: the lines, and Structures, which recolours the light itself. */
const NOT_OPENED_IN_TRUE: readonly string[] = [...HUD_LINE_IDS, "structure"];

/** The HUD chip's quick choices, before the pick-list (19.2.3). `on` stands in where the view draws no names or lines. */
export const HUD_PRESETS = ["off", "names", "lines", "on"] as const;
export type HudPreset = (typeof HUD_PRESETS)[number];
export const HUD_PRESET_WORDS: Record<HudPreset, string> = { off: "Off", names: "Names", lines: "Names and lines", on: "On" };

/** An element as offered on this view: quiet with its reason where the view does not draw it one by one yet. */
export function hudItemHere(item: HudItem, spec: ViewControlsSpec): HudItem {
  const can = item.can ?? (spec.hudDraws?.includes(item.id) ? true : (spec.hudWhy?.[item.id] ?? item.waits ?? WHY_HUD_NOT_YET));
  return { ...item, can };
}

/**
 * The pick-list for a view at a level: every element that means something at the level, in the one order, offered in
 * every style the view draws (never in one style and not another). With no level (a postcard's own controls, the
 * Workshop), the elements the view draws.
 */
export function hudList(spec: ViewControlsSpec, level: Level | null | undefined): HudItem[] {
  const items = level ? HUD_ITEMS.filter((e) => e.levels.includes(level)) : HUD_ITEMS.filter((e) => spec.hudDraws?.includes(e.id));
  return items.map((e) => hudItemHere(e, spec));
}

/**
 * Whether the viewer has chosen anything about the HUD. Until they do, every view opens with it on, so things are
 * labelled (Alex, 22 Dec 2026): over True as "Names", with no lines and the light as it is; a diagram keeps its lines,
 * which are part of how it reads.
 */
export const hudChosen = (c: ViewChoice): boolean => c.hud !== undefined || !!c.hudOff || !!c.hudOn;
const opensPlain = (c: ViewChoice): boolean => c.style === "true" && !hudChosen(c);

/** Whether one element is ticked in the choice (an element that starts off is ticked only once the viewer ticks it). */
export function hudTicked(e: HudElement, choice: ViewChoice): boolean {
  if (opensPlain(choice) && NOT_OPENED_IN_TRUE.includes(e.id)) return false;
  return e.startsOff ? (choice.hudOn ?? []).includes(e.id) : !(choice.hudOff ?? []).includes(e.id);
}

/** The choice with one element ticked or unticked; the ticks are kept while the HUD is off. */
export function withHudTick(from: ViewChoice, id: string, on: boolean, startsOff = false): ViewChoice {
  // The first tick writes down what was showing, so ticking one element moves no other.
  const choice: ViewChoice = opensPlain(from) ? { ...from, hud: true, hudOff: [...NOT_OPENED_IN_TRUE] } : from;
  const key = startsOff ? "hudOn" : "hudOff";
  const has = new Set(choice[key] ?? []);
  if (on !== startsOff) has.delete(id);
  else has.add(id);
  const list = [...has];
  const { [key]: _, ...rest } = choice;
  return list.length ? { ...rest, [key]: list.sort() } : rest;
}

/** Whether one element is drawn: the HUD is on, the view draws it, it is not waiting, and the viewer has it ticked. */
export function hudOn(spec: ViewControlsSpec, choice: ViewChoice, hud: boolean, id: string): boolean {
  const item = HUD_ITEMS.find((e) => e.id === id);
  return hud && !!item && item.can === undefined && !!spec.hudDraws?.includes(id) && hudTicked(item, choice);
}

/** The key a level's HUD choice is kept under, the same on every desk (as its lens is, `levelLensKey`). */
export const levelHudKey = (level: string): string => `hud.${level}`;
/** What is kept of a level's HUD: on or off and the ticks. */
export type DeviceHud = Pick<ViewChoice, "hud" | "hudOff" | "hudOn">;
export function deviceHud(c: ViewChoice): DeviceHud {
  return { ...(c.hud !== undefined ? { hud: c.hud } : {}), ...(c.hudOff ? { hudOff: c.hudOff } : {}), ...(c.hudOn ? { hudOn: c.hudOn } : {}) };
}
/** A recalled view choice with the level's own HUD laid over it: what was last chosen there, else as it opens. */
export function withLevelHud(c: ViewChoice, load: (key: string) => string | null, level: string | null): ViewChoice {
  if (!level) return c;
  const { hud: _h, hudOff: _off, hudOn: _on, ...rest } = c;
  const kept = load(levelHudKey(level));
  return kept ? { ...rest, ...deviceHud(readViewChoice(kept)) } : rest;
}

/** The quick choices this list offers: Off, Names (where it draws names), Names and lines, or Off and On where it draws
 * no names or lines. */
export function hudPresets(list: readonly HudItem[]): HudPreset[] {
  const drawn = (ids: readonly string[]) => list.some((e) => ids.includes(e.id) && e.can === true);
  if (!drawn(HUD_NAME_IDS) && !drawn(HUD_LINE_IDS)) return ["off", "on"];
  return drawn(HUD_NAME_IDS) ? ["off", "names", "lines"] : ["off", "lines"];
}

/** Which quick choice the choice is, or null where the viewer has ticked their own mix. */
export function hudPresetOf(choice: ViewChoice, shownHud: boolean, list: readonly HudItem[]): HudPreset | null {
  if (!shownHud) return "off";
  const offered = hudPresets(list);
  if (offered.includes("on")) return "on";
  const drawn = list.filter((e) => e.can === true);
  const names = drawn.filter((e) => HUD_NAME_IDS.includes(e.id));
  const lines = drawn.filter((e) => HUD_LINE_IDS.includes(e.id));
  const allTicked = (xs: HudItem[]) => xs.every((e) => hudTicked(e, choice));
  const noneTicked = (xs: HudItem[]) => xs.every((e) => !hudTicked(e, choice));
  if (allTicked(names) && allTicked(lines)) return "lines";
  if (names.length && allTicked(names) && noneTicked(lines)) return "names";
  // On, with nothing ticked that this view draws: nothing shows, so it reads Off.
  if (noneTicked(drawn)) return "off";
  return null;
}

/** The choice after a quick choice: Names unticks the lines, Names and lines ticks both; other elements keep their ticks. */
export function withHudPreset(choice: ViewChoice, preset: HudPreset, list: readonly HudItem[]): ViewChoice {
  if (preset === "off") return { ...choice, hud: false };
  let c: ViewChoice = { ...choice, hud: true };
  if (preset === "on") return c;
  for (const e of list) {
    if (HUD_NAME_IDS.includes(e.id)) c = withHudTick(c, e.id, true, e.startsOff);
    if (HUD_LINE_IDS.includes(e.id)) c = withHudTick(c, e.id, preset === "lines", e.startsOff);
  }
  return c;
}

/** The HUD chip's value: the quick choice, or how many elements show where the viewer has ticked their own mix. */
export function hudChipWord(choice: ViewChoice, shownHud: boolean, list: readonly HudItem[]): string {
  const p = hudPresetOf(choice, shownHud, list);
  if (p) return HUD_PRESET_WORDS[p];
  const n = list.filter((e) => e.can === true && hudTicked(e, choice)).length;
  return `${n} shown`;
}

/** Which element a diagram's overlay layer belongs to (the layers HUD off hides, `HUD_OVERLAY_LAYERS`). */
export const HUD_LAYER_ELEMENT: Readonly<Record<string, string>> = { grid: "scale", distances: "scale", range: "scale", labels: "names", orbits: "orbits", unsurveyed: "unsurveyed" };

/**
 * Whether a diagram's overlay layer is drawn: HUD off hides every overlay layer; HUD on draws it unless the view draws
 * its element one by one and the viewer has unticked it (19.2.4: the chart draws some of the HUD as part of its page,
 * and the same ticks turn it off).
 */
export function hudLayerOn(spec: ViewControlsSpec, choice: ViewChoice, hud: boolean, layer: string): boolean {
  if (!hudShows(hud, layer)) return false;
  const id = HUD_LAYER_ELEMENT[layer];
  if (!hud || !id || !spec.hudDraws?.includes(id)) return true;
  return hudOn(spec, choice, hud, id);
}

/** Whether a view has anything for the HUD box or chip: a HUD to switch, elements of its own, the field or the sky. */
export function hudBoxOffered(spec: ViewControlsSpec, o: { huds: { unavailable?: string }[]; fields: { value: string; unavailable?: string }[]; skies: { unavailable?: string }[] }): boolean {
  return o.huds.some((x) => !x.unavailable) || !!spec.hudDraws?.length || o.fields.some((x) => x.value === "on" && !x.unavailable) || o.skies.some((x) => !x.unavailable);
}
