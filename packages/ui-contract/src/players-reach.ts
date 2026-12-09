// How each instrument reaches a player (track PV2, design handover/design/SSE4-what-players-see-design.md 4.3): every
// GM screen document says, in its `players` field, whether it draws live on the player's own machine, goes as a still
// photograph taken on the GM's machine as a role sees it, or is a GM tool that says why and offers the nearest screen
// that can go. A ladder, never a refusal: every screen can be sent now, and each becomes live later as its owner thread
// teaches a players' part to draw it (`tests/ui/players-reach.test.ts` counts the stills and tools; down, never up).
import type { ViewStyle } from "./view-controls.ts";
import { VIEW_STYLES } from "./view-controls.ts";
import type { ScreenDoc, ScreenItem } from "./screen.ts";
import type { Shown } from "./seat.ts";

export type PlayersReach =
  /**
   * Drawn live on the player's machine from what their role knows: a players' part that takes the sent box of the
   * role's layout (`part`, or one per view style in `by_style`), or a whole players' screen of its own (`screen`: Land,
   * In orbit), which wins over the role's layout as a sent screen always did.
   */
  | { seat: "live"; part?: string; by_style?: Partial<Record<ViewStyle, string>>; screen?: string }
  /**
   * Drawn on the GM's machine; the screen gets a photograph. `sees_as` says the instrument draws through the GM's See
   * as (it reads the lens's scene), so a photograph taken seen as a role is that role's view and goes to it. Without
   * it the instrument draws the GM's own knowledge whatever See as says, so its photograph is the GM's own view: it
   * goes to no player unless the GM lets it, warned on the Switchboard (`tests/ui/players-reach.test.ts` keeps the
   * list, down never up, and `handover/status/run-desk.md` names each for its owner to fix).
   */
  | { seat: "still"; sees_as?: boolean }
  /** A tool for making the world: never sent. `why` in words, and the GM screen (by id) that can go instead. */
  | { seat: "gm"; why: string; instead?: string };

export const REACH_SEATS = ["live", "still", "gm"] as const;

/** What a screen document says about its `players` field; empty when it is fine (or says nothing). */
export function checkReach(r: unknown): string[] {
  if (r === undefined) return [];
  if (!r || typeof r !== "object" || Array.isArray(r)) return ["players must be an object with a seat: live, still or gm"];
  const o = r as Record<string, unknown>;
  if (!(REACH_SEATS as readonly unknown[]).includes(o.seat)) return [`players.seat must be live, still or gm, not ${JSON.stringify(o.seat)}`];
  const errors: string[] = [];
  const id = (k: string) => o[k] === undefined || (typeof o[k] === "string" && /^[a-z0-9._-]+$/i.test(o[k] as string)) || errors.push(`players.${k} must be an id`);
  if (o.seat === "live") {
    id("part");
    id("screen");
    if (o.by_style !== undefined) {
      if (!o.by_style || typeof o.by_style !== "object" || Array.isArray(o.by_style)) errors.push("players.by_style must map view styles to parts");
      else for (const [k, v] of Object.entries(o.by_style)) if (!(VIEW_STYLES as readonly string[]).includes(k) || typeof v !== "string") errors.push(`players.by_style.${k} is not a view style and a part`);
    }
    if (o.part === undefined && o.screen === undefined && o.by_style === undefined) errors.push("a live screen names the players' part or screen that draws it");
  }
  if (o.seat === "still" && o.sees_as !== undefined && typeof o.sees_as !== "boolean") errors.push("players.sees_as must be true or false");
  if (o.seat === "gm") {
    if (typeof o.why !== "string" || !o.why.trim()) errors.push("a GM tool says why it is not sent (players.why)");
    id("instead");
  }
  return errors;
}

/** The players' part that draws a live instrument in this view style; null when it is drawn by a screen of its own or not live. */
export function livePart(r: PlayersReach | undefined, style: ViewStyle | undefined): string | null {
  if (!r || r.seat !== "live") return null;
  return (style ? r.by_style?.[style] : undefined) ?? r.part ?? null;
}

/**
 * The part a players' screen draws for what was sent when it is not live (a still sent without a photograph, a
 * photograph this role may not have, a GM tool): the nearest live thing at that scale, the globe for a world and the
 * chart for a system and above.
 */
export function nearestPart(s: Pick<Extract<Shown, { scope: string }>, "scale">): string {
  return s.scale === "world" ? "sse.view.body" : "sse.view.chart";
}

/** The players' part for a still photograph (player-stack `sse.view.still`). */
export const STILL_PART = "sse.view.still";

/**
 * What a send carries for players' screens to draw (on the GM's machine, at the wire): the instrument's own screen
 * (`screen`) or its part (`part`) for a live one; for the rest, nothing more, and the players' page draws a sent
 * photograph or the nearest live part. A send that already names its screen keeps it.
 */
export function withReach(s: Shown, reachOf: (instrument: string) => PlayersReach | undefined): Shown {
  if ("off" in s || !s.instrument) return s;
  const r = reachOf(s.instrument);
  if (!r || r.seat !== "live") return s;
  if (r.screen) return s.screen ? s : { ...s, screen: r.screen };
  const part = livePart(r, s.view?.style);
  return part ? { ...s, part } : s;
}

/**
 * The part the sent box draws (players' page): a photograph, else the instrument's live part, else the nearest live
 * one. Null when the send names nothing to draw (the role's layout stands as it is).
 */
export function sentPart(s: Shown | null | undefined): string | null {
  if (!s || "off" in s) return null;
  if (s.photo) return STILL_PART;
  if (s.part) return s.part;
  return s.instrument ? nearestPart(s) : null;
}

/**
 * Which box of a layout takes what is sent: the one marked `sent`, else the first box that fills its area with a
 * picture of the place (a chart, a stage, a globe), never one that holds its own place, a picture or a web page.
 */
export function sentBox(doc: Pick<ScreenDoc, "items">, fills: (view: string) => boolean): number {
  const marked = doc.items.findIndex((i) => i.sent === true);
  if (marked >= 0) return marked;
  return doc.items.findIndex((i) => !i.place && i.view !== "sse.view.picture" && i.view !== "sse.view.link" && fills(i.view));
}

/**
 * The layout with the sent box drawing `part` (PV1): the box keeps its area and the controls the layout gave it that
 * the new part also declares; its parameters are the part's own defaults. Unchanged when the box already draws it, or
 * the layout has no box that takes what is sent.
 */
export function withSentPart(doc: ScreenDoc, part: string, fills: (view: string) => boolean, declares: (view: string) => readonly string[]): ScreenDoc {
  const i = sentBox(doc, fills);
  const box = doc.items[i];
  if (!box || box.view === part) return doc;
  const ids = declares(part);
  const controls = box.controls && typeof box.controls === "object" ? Object.fromEntries(Object.entries(box.controls).filter(([k]) => ids.includes(k))) : box.controls;
  const next: ScreenItem = { view: part, area: box.area, ...(controls !== undefined ? { controls } : {}) };
  return { ...doc, items: doc.items.map((x, k) => (k === i ? next : x)) };
}

/**
 * How the live view goes to players, in one sentence for the Switchboard's Live card (design 4.3): live, as a
 * photograph (taken or not yet), or not at all for a GM tool, with what the screens get instead. Never a refusal.
 */
export function reachWords(r: PlayersReach | undefined, o: { what: string; photo?: { taken: string; audience?: string; gm_view?: boolean } | undefined; seenAs: string }): string {
  if (!r || r.seat === "live") return `${o.what} goes live: each screen draws it from what its role knows.`;
  if (r.seat === "gm") return `${o.what} is not sent: ${r.why} Screens get the nearest view they can draw.`;
  const blind = r.sees_as ? "" : ` ${o.what} does not draw through See as yet, so this is your own view whatever See as says.`;
  if (o.photo?.gm_view) return `${o.what} goes as a photograph of your own view, taken at ${o.photo.taken}, game master's secrets and all, because you let it.`;
  if (o.photo && (o.photo.audience === "gm" || !r.sees_as)) return `${o.what} goes as a photograph of your own view, taken at ${o.photo.taken}, so no player gets it: screens get the nearest view they can draw.${blind}`;
  if (o.photo) return `${o.what} goes as a photograph taken at ${o.photo.taken}, seen as ${o.seenAs}. It cannot be turned, so it is at Watch; a role that knows other things gets the nearest view it can draw.`;
  return `${o.what} goes as a photograph once one is taken: send it from there, or come back here from it. Until then screens get the nearest view they can draw.`;
}
