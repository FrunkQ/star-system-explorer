// Travelogues (track TL, design SSE4-travelogues-design.md, accepted by Alex 13 Dec 2026): a postcard that travels. Not a
// special type: an ordinary card whose optional travel part (`Bookmark.travel`, the Grand Zoom's `sse.approach/1`) says
// how to arrive. This file is the card's side of it: which rung of the ladder a card ends on, the choices its back
// offers in the "Arrive by" row (TL4), the words for them, and the plan a journey to a card starts from. Pure: no DOM,
// no kernel. Presentation only: never read by physics, never in the state hash.
import { RUNGS, RUNG_INFO, RUNG_WORDS, ZOOM_IN_FROM, isCardFrom, isRung, oneSmoothZoom, rungDrawn, rungRank, type Approach, type ApproachPace, type ApproachStops, type LadderRung } from "./approach.ts";
import { GLOBE_INSTRUMENT, type Bookmark, type ViewRecord } from "./bookmark.ts";
import type { Pose } from "./pose.ts";

/** The word the product uses for a postcard that travels (Alex 13 Dec 2026, question 2). Everything is still a postcard. */
export const TRAVELOGUE_WORD = "Travelogue";

/** The screens whose picture stands on a world's ground: a card of one ends at the Site rung. */
export const SITE_INSTRUMENTS: readonly string[] = ["sse.workspace.gm.surface"];

/** The rung a card ends on: its place line scale, a world's site when it stands on the ground, the world on a globe. */
export function cardRung(r: Pick<ViewRecord, "scale" | "site" | "instrument" | "world" | "selected" | "pose">): LadderRung {
  if (r.site || (r.instrument && SITE_INSTRUMENTS.includes(r.instrument))) return "site";
  if (r.instrument === GLOBE_INSTRUMENT || r.scale === "world") return "world";
  if (r.scale && isRung(r.scale)) return r.scale;
  return "system";
}

/** Is this card a travelogue (it arrives by something other than a cut)? */
export function isTravelogue(b: Pick<Bookmark, "travel">): boolean {
  return !!b.travel && (b.travel.from !== undefined || !!b.travel.along);
}

/** One choice of the "Arrive by" row (design section 5): Cut, Zoom in from a level, From another card, Along the route. */
export type ArriveBy = { by: "cut" } | { by: "zoom"; from: LadderRung } | { by: "card"; card: string } | { by: "route" };

/** What a card arrives by now. */
export function arriveByOf(b: Pick<Bookmark, "travel">): ArriveBy {
  const t = b.travel;
  if (!t) return { by: "cut" };
  if (isCardFrom(t.from)) return { by: "card", card: t.from.card };
  if (t.from && t.from !== "here" && isRung(t.from)) return { by: "zoom", from: t.from };
  if (t.along) return { by: "route" };
  return { by: "cut" };
}

/** The levels a card can be zoomed into from: every drawn rung above the one it ends on, highest first. */
export function zoomFroms(b: Pick<ViewRecord, "scale" | "site" | "instrument" | "world" | "selected" | "pose">): LadderRung[] {
  const end = rungRank(cardRung(b));
  return RUNGS.filter((r) => rungRank(r) < end && rungDrawn(r));
}

/** The words for a choice, as the row and the wall say it. `cardName` names another card. */
export function arriveWords(a: ArriveBy, cardName?: (id: string) => string | undefined): string {
  if (a.by === "cut") return "Cut: it simply opens";
  if (a.by === "zoom") return `Zoom in from ${a.from === "web" ? "the cosmic web" : a.from === "cluster" ? "the galaxies nearby" : a.from === "galaxy" ? "our galaxy" : a.from === "system" ? "the system" : a.from === "world" ? "the world" : RUNG_WORDS[a.from].toLowerCase()}`;
  if (a.by === "card") return `From the postcard ${cardName?.(a.card) ?? a.card}`;
  return "Along the route";
}

/** The four dials of a travel part (design section 5, from the Grand Zoom's 5.1): Stops, HUD, Words, Pace. */
export interface TravelDials {
  stops: "each" | "none";
  hud: "at_stops" | "always" | "never";
  words: "captions" | "names" | "none";
  pace: "brisk" | "stately" | "slow";
}
export const DIAL_CHOICES = {
  stops: [
    ["each", "At each level"],
    ["none", "One smooth zoom"],
  ],
  hud: [
    ["at_stops", "At stops"],
    ["always", "Always"],
    ["never", "Never"],
  ],
  words: [
    ["captions", "Captions"],
    ["names", "Names"],
    ["none", "None"],
  ],
  pace: [
    ["brisk", "Brisk"],
    ["stately", "Stately"],
    ["slow", "Slow"],
  ],
} as const satisfies Record<keyof TravelDials, readonly (readonly [string, string])[]>;
export const DIAL_WORDS: Record<keyof TravelDials, string> = { stops: "Stops", hud: "HUD", words: "Words", pace: "Pace" };

/** The dials as a travel part shows them (its own choices, else what "Zoom in from" starts with). */
export function dialsOf(t: Approach | undefined): TravelDials {
  const base = { ...ZOOM_IN_FROM, ...(t ?? {}) };
  const stops = (s: ApproachStops | undefined): TravelDials["stops"] => (s === "none" ? "none" : "each");
  const pace = (p: ApproachPace | undefined): TravelDials["pace"] => (p === "brisk" || p === "slow" ? p : "stately");
  return { stops: stops(base.stops), hud: base.hud ?? "at_stops", words: base.words ?? "captions", pace: pace(base.pace) };
}

/** A card's travel part after a choice in the row: Cut takes it off (null); the others keep the dials as they were. */
export function travelFor(a: ArriveBy, was: Approach | undefined): Approach | null {
  if (a.by === "cut") return null;
  const d = dialsOf(was);
  const dials: Approach = { stops: d.stops, hud: d.hud, words: d.words, pace: d.pace, style: "true" };
  if (a.by === "zoom") return { ...dials, from: a.from };
  if (a.by === "card") return { ...dials, from: { card: a.card } };
  return { ...dials, along: true };
}

/** A travel part with one dial changed. "One smooth zoom" turns HUD and words off with it, as the Grand Zoom's switch. */
export function withDial<K extends keyof TravelDials>(t: Approach, dial: K, value: TravelDials[K]): Approach {
  const next: Approach = { ...t, [dial]: value };
  return dial === "stops" && value === "none" ? oneSmoothZoom(next) : next;
}

/** The ladder below the galaxy that a card's journey travels in the chart room behind the player: the rungs from the
 * system down to the card's own (design 5.2's System 3D, globe and ground, drawn by the room's own views). */
export const ROOM_RUNGS: readonly LadderRung[] = ["system", "world", "site"];
export const inRoom = (r: LadderRung) => ROOM_RUNGS.includes(r);

/** Where the journey to a card ends: its camera's picture width and line of sight, when it keeps one. */
export function cardEnd(pose: Pose | undefined): { width_m: number; eye_dir: Pose["eye_dir"]; up: Pose["up"] } | undefined {
  if (!pose) return undefined;
  return { width_m: 2 * pose.eye_m * Math.tan((pose.fov_deg * Math.PI) / 360), eye_dir: pose.eye_dir, up: pose.up };
}

/** One line for a card's back saying how it arrives, with the levels it passes ("Zoom in from the cosmic web: 6
 * levels, stopping at each, stately"). */
export function travelLine(b: Pick<Bookmark, "travel" | "scale" | "site" | "instrument" | "world" | "selected" | "pose">, cardName?: (id: string) => string | undefined): string {
  const a = arriveByOf(b);
  if (a.by !== "zoom") return arriveWords(a, cardName);
  const d = dialsOf(b.travel);
  const end = rungRank(cardRung(b));
  const levels = RUNGS.filter((r) => rungRank(r) >= rungRank(a.from) && rungRank(r) <= end && rungDrawn(r)).length;
  const held = RUNGS.filter((r) => rungRank(r) > rungRank(a.from) && rungRank(r) < end && !rungDrawn(r)).map((r) => RUNG_INFO[r].words);
  return `${arriveWords(a, cardName)}: ${levels} levels, ${d.stops === "each" ? "stopping at each" : "one smooth zoom"}, ${d.pace}${held.length ? ` (${held.join(", ")} passed over)` : ""}`;
}
