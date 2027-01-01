// Travelogues (track TL, design SSE4-travelogues-design.md, accepted by Alex 13 Dec 2026): a postcard that travels. Not a
// special type: an ordinary card whose optional travel part (`Card.travel`, the Grand Zoom's `sse.approach/1`) says
// how to arrive. This file is the card's side of it: which rung of the ladder a card ends on, the choices its back
// offers in the "Arrive by" row (TL4), the words for them, and the plan a journey to a card starts from. Pure: no DOM,
// no kernel. Presentation only: never read by physics, never in the state hash.
import { RUNGS, RUNG_INFO, RUNG_WORDS, ZOOM_IN_FROM, isCardFrom, isRung, oneSmoothZoom, rungDrawn, rungRank, type Approach, type ApproachPace, type ApproachPath, type ApproachStops, type LadderRung } from "./approach.ts";
import { GLOBE_INSTRUMENT, type Card, type ViewRecord } from "./bookmark.ts";
import { siteLaunchOf } from "./place.ts";
import type { Pose } from "./pose.ts";
import type { Board, Line } from "./board.ts";
import type { Shown } from "./seat.ts";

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
export function isTravelogue(b: Pick<Card, "travel">): boolean {
  return !!b.travel && (b.travel.from !== undefined || !!b.travel.along || b.travel.ends === "landing" || b.travel.ends === "launch");
}

/** One choice of the "Arrive by" row (design section 5): Cut, Zoom in from a level, From another card, Along the route,
 * or down in the lander to a site (TL8). */
export type ArriveBy = { by: "cut" } | { by: "zoom"; from: LadderRung } | { by: "card"; card: string } | { by: "route" } | { by: "landing" } | { by: "launch" };

/** Whether a card can end with the landing flown: it is of a site chosen on the Land screen, not of an eye put over the ground. */
export const canLand = (b: Pick<Card, "site" | "instrument">): boolean => !!b.site && !b.site.arrive && SITE_INSTRUMENTS.includes(b.instrument);
/** Whether a card flies its landing when it arrives (TL8): its site, hour and craft are the card's own, the way down is the kernel's. */
export const fliesLanding = (b: Pick<Card, "travel" | "site" | "instrument">): boolean => b.travel?.ends === "landing" && canLand(b);
/** Whether a card has a rocket standing at its site, and whether it is watched leaving when the card arrives (LP6). */
export const canLaunch = (b: Pick<Card, "site" | "instrument">): boolean => canLand(b) && !!siteLaunchOf(b.site!.launch);
export const fliesLaunch = (b: Pick<Card, "travel" | "site" | "instrument">): boolean => b.travel?.ends === "launch" && canLaunch(b);
/** What is flown at a card's site when it arrives; null: nothing is. */
export const fliesAt = (b: Pick<Card, "travel" | "site" | "instrument">): "landing" | "launch" | null => (fliesLanding(b) ? "landing" : fliesLaunch(b) ? "launch" : null);

/** What a card arrives by now. */
export function arriveByOf(b: Pick<Card, "travel">): ArriveBy {
  const t = b.travel;
  if (!t) return { by: "cut" };
  if (isCardFrom(t.from)) return { by: "card", card: t.from.card };
  if (t.from && t.from !== "here" && isRung(t.from)) return { by: "zoom", from: t.from };
  if (t.along) return { by: "route" };
  if (t.ends === "landing" || t.ends === "launch") return { by: t.ends };
  return { by: "cut" };
}

/** The levels a card can be zoomed into from: every drawn rung above the one it ends on, highest first. */
export function zoomFroms(b: Pick<ViewRecord, "scale" | "site" | "instrument" | "world" | "selected" | "pose">): LadderRung[] {
  const end = rungRank(cardRung(b));
  return RUNGS.filter((r) => rungRank(r) < end && rungDrawn(r));
}

/** The words for a choice, as the row and the wall say it. `nameOfCard` names another card. */
export function arriveWords(a: ArriveBy, nameOfCard?: (id: string) => string | undefined): string {
  if (a.by === "cut") return "Cut: it simply opens";
  if (a.by === "zoom") return `Zoom in from ${a.from === "web" ? "the cosmic web" : a.from === "cluster" ? "the galaxies nearby" : a.from === "galaxy" ? "our galaxy" : a.from === "system" ? "the system" : a.from === "world" ? "the world" : RUNG_WORDS[a.from].toLowerCase()}`;
  if (a.by === "card") return `From the postcard ${nameOfCard?.(a.card) ?? a.card}`;
  return a.by === "landing" ? "Fly the landing" : a.by === "launch" ? "Watch the launch" : "Along the route";
}

/** The dials of a travel part (design section 5, from the Grand Zoom's 5.1): Stops, HUD, Words, Pace, and how the
 * zoom gets there and whether its destination is marked (GZM1). */
export interface TravelDials {
  stops: "each" | "none";
  hud: "at_stops" | "always" | "never";
  words: "captions" | "names" | "none";
  pace: "brisk" | "stately" | "slow";
  path: ApproachPath;
  mark: "on" | "off";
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
  path: [
    ["straight", "Straight"],
    ["cinematic", "Cinematic"],
  ],
  mark: [
    ["on", "Marked"],
    ["off", "Not marked"],
  ],
} as const satisfies Record<keyof TravelDials, readonly (readonly [string, string])[]>;
export const DIAL_WORDS: Record<keyof TravelDials, string> = { stops: "Stops", hud: "HUD", words: "Words", pace: "Pace", path: "Path", mark: "Destination" };
/** The dials only a zoom has: a ride follows its ship. */
export const ZOOM_DIALS: readonly (keyof TravelDials)[] = ["path", "mark"];
/** The Stops dial's choices as a ride says them (TL3): a route stops at events, not levels. */
export const RIDE_STOP_WORDS: Record<TravelDials["stops"], string> = { each: "At each event", none: "One smooth ride" };

/** Whether a way in marks its destination: as it says, else with the HUD (on unless the HUD is never up). */
export function markOf(a: Pick<Approach, "mark" | "hud">): boolean {
  return a.mark ?? a.hud !== "never";
}

/** The dials as a travel part shows them (its own choices, else what "Zoom in from" starts with). */
export function dialsOf(t: Approach | undefined): TravelDials {
  const base = { ...ZOOM_IN_FROM, ...(t ?? {}) };
  const stops = (s: ApproachStops | undefined): TravelDials["stops"] => (s === "none" ? "none" : "each");
  const pace = (p: ApproachPace | undefined): TravelDials["pace"] => (p === "brisk" || p === "slow" ? p : "stately");
  return { stops: stops(base.stops), hud: base.hud ?? "at_stops", words: base.words ?? "captions", pace: pace(base.pace), path: base.path ?? "straight", mark: markOf(base) ? "on" : "off" };
}

/** A card's travel part after a choice in the row: Cut takes it off (null); the others keep the dials as they were. */
export function travelFor(a: ArriveBy, was: Approach | undefined): Approach | null {
  if (a.by === "cut") return null;
  const d = dialsOf(was);
  const dials: Approach = { stops: d.stops, hud: d.hud, words: d.words, pace: d.pace, style: "true", ...(was?.path ? { path: was.path } : {}), ...(was?.mark !== undefined ? { mark: was.mark } : {}), ...(was?.next ? { next: was.next } : {}) };
  // A zoom then a ride is one journey (design section 3 rule 4): a new start keeps "then ride the route" as it was.
  const then: Approach = { ...(was?.along ? { along: true } : {}), ...(was?.ends === "landing" || was?.ends === "launch" ? { ends: was.ends } : {}) };
  if (a.by === "zoom") return { ...dials, from: a.from, ...then };
  if (a.by === "card") return { ...dials, from: { card: a.card }, ...then };
  if (a.by === "landing" || a.by === "launch") return { ...dials, ends: a.by };
  return { ...dials, along: true };
}

/** "Then ride the route" on a card that zooms in or starts at another card (TL3): the ride follows the zoom. On a
 * card that only rides, or arrives by a cut, there is nothing to follow, and the part is as it was. */
export function withAlong(t: Approach, on: boolean): Approach {
  const by = arriveByOf({ travel: t }).by;
  if (by !== "zoom" && by !== "card") return t;
  const { along: _a, ...rest } = t;
  return on ? { ...rest, along: true } : rest;
}

/** "Then fly the landing" (TL8) or "Then watch the launch" (LP6) on a card of a site that zooms in or starts at another card. */
export function withLanding(t: Approach, on: boolean, what: "landing" | "launch" = "landing"): Approach {
  const by = arriveByOf({ travel: t }).by;
  if (by !== "zoom" && by !== "card") return t;
  const { ends: _e, ...rest } = t;
  return on ? { ...rest, ends: what } : rest;
}

/** Whether a card rides its route when it arrives: it shows one and its travel part says "along". */
export const ridesRoute = (b: Pick<Card, "travel" | "route">): boolean => !!b.travel?.along && !!b.route;

/** A travel part with one dial changed. "One smooth zoom" turns HUD and words off with it, as the Grand Zoom's switch. */
export function withDial<K extends keyof TravelDials>(t: Approach, dial: K, value: TravelDials[K]): Approach {
  if (dial === "mark") return { ...t, mark: value === "on" };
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
export function travelLine(b: Pick<Card, "travel" | "scale" | "site" | "instrument" | "world" | "selected" | "pose">, nameOfCard?: (id: string) => string | undefined): string {
  const a = arriveByOf(b);
  const ride = (a.by !== "route" && b.travel?.along ? ", then along the route" : "") + (a.by !== "landing" && b.travel?.ends === "landing" ? ", then down in the lander" : a.by !== "launch" && b.travel?.ends === "launch" ? ", then up on the rocket" : "");
  if (a.by !== "zoom") return arriveWords(a, nameOfCard) + ride;
  const d = dialsOf(b.travel);
  const end = rungRank(cardRung(b));
  const levels = RUNGS.filter((r) => rungRank(r) >= rungRank(a.from) && rungRank(r) <= end && rungDrawn(r)).length;
  const held = RUNGS.filter((r) => rungRank(r) > rungRank(a.from) && rungRank(r) < end && !rungDrawn(r)).map((r) => RUNG_INFO[r].words);
  return `${arriveWords(a, nameOfCard)}: ${levels} levels, ${d.stops === "each" ? "stopping at each" : "one smooth zoom"}, ${d.pace}${d.path === "cinematic" ? ", cinematic" : ""}${held.length ? ` (${held.join(", ")} passed over)` : ""}${ride}`;
}

// --- dropped on a channel (TL5, design section 6) ------------------------------------------------------------------

/** The way of arriving a travelogue takes to the players' screens: a zoom in from a level (a ride or a start at
 * another card waits for TL2 and TL3, and those go as the card alone, a cut). */
export function travelOnScreens(b: Pick<Card, "travel">): Approach | null {
  return arriveByOf(b).by === "zoom" ? (b.travel ?? null) : null;
}

/** The levels a players' screen draws a journey through by itself: the web, the galaxies nearby, our galaxy. Below
 * that the screen fades onto the card (the chart room's System 3D, Globe and ground are not on players' screens yet). */
export const SCREEN_RUNGS: readonly LadderRung[] = ["web", "cluster", "galaxy"];

/** How a players' screen plays a sent travelogue: from which level and to which, or null when none of its levels is
 * drawn there above the place (a zoom in from the system, or from our galaxy itself: the screen fades onto the card
 * when Play is pressed). */
export function screenJourney(s: { travel?: Approach; scale?: string; selected?: string | null; instrument?: string; site?: unknown; world?: unknown; pose?: Pose | null }): { from: LadderRung; to: LadderRung } | null {
  const t = s.travel;
  if (!t || typeof t.from !== "string" || !isRung(t.from) || !SCREEN_RUNGS.includes(t.from)) return null;
  const end = cardRung(s as Pick<ViewRecord, "scale" | "site" | "instrument" | "world" | "selected" | "pose">);
  const to = SCREEN_RUNGS.filter((r) => rungRank(r) <= rungRank(end)).at(-1)!;
  // A journey goes down at least one level: from our galaxy itself there is nothing above the place to zoom through.
  return rungRank(t.from) < rungRank(to) ? { from: t.from, to } : null;
}

/** Which send a screen's ready report is about: the place and its way of arriving, not its words or freedom. */
export function travelKey(s: { scope: string; selected?: string | null; pose?: unknown; travel?: Approach }): string {
  const text = JSON.stringify([s.scope, s.selected ?? null, s.pose ?? null, s.travel ?? null]);
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
  return h.toString(36);
}

/** A screen's state for the travelogue it was sent: getting its levels ready, ready, or could not (it will fade). */
export type ScreenReady = "getting" | "ready" | "failed";
/** One light on the Switchboard: a screen and how ready it is for the travelogue on air ("waiting": no word yet). */
export interface ReadyLight {
  id: string;
  name: string;
  state: ScreenReady | "waiting";
}
/** The lights for the travelogue `key` (design 6.3): one per screen, from the last report each screen made about it. */
export function readyLights(screens: readonly { id: string; name: string }[], reports: Readonly<Record<string, { key: string; state: ScreenReady }>>, key: string): ReadyLight[] {
  return screens.map((s) => {
    const r = reports[s.id];
    return { id: s.id, name: s.name, state: r && r.key === key ? r.state : "waiting" };
  });
}
/** The Play line under the lights: how many screens are ready, in words. */
export function readyWords(lights: readonly ReadyLight[]): string {
  const ready = lights.filter((l) => l.state === "ready").length;
  if (!lights.length) return "No screens are joined: Play starts it when they are.";
  if (ready === lights.length) return lights.length === 1 ? "The screen is ready." : `All ${lights.length} screens are ready.`;
  return `${ready} of ${lights.length} screens ready: a screen not ready when you press Play starts on what it has and catches up.`;
}

/** Every travelogue on the board that waits for Play (a send with a way of arriving and no `play`). */
export function waitingTravel(b: Board): Shown[] {
  const lines = Object.values(b.lines).filter((l): l is Line => !!l && !l.held);
  return [...b.over, ...lines.map((l) => l.source)].filter((s) => "scope" in s && !!s.travel && s.play === undefined);
}
/** Play (design 6.3): every travelogue waiting on the board starts, on every screen of its channel together. `n` names
 * this Play, so a screen that hears the same send again does not start it twice. */
export function playTravel(b: Board, n: number): Board {
  const go = (s: Shown): Shown => ("scope" in s && s.travel && s.play === undefined ? { ...s, play: n } : s);
  const lines: Board["lines"] = {};
  for (const [k, l] of Object.entries(b.lines) as [keyof Board["lines"], Line | undefined][]) if (l) lines[k] = { ...l, source: go(l.source) };
  return { ...b, over: b.over.map(go), lines };
}
