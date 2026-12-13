// How much of a screen is the player's (track PV1, design handover/design/SSE4-what-players-see-design.md 4.2): one
// dial per screen with four stops, Watch, Look, Adjust and Roam. It replaced Theirs and Read only on the Switchboard
// (Read only is Watch). Each declared control carries a rung (look, adjust or roam; adjust when it says nothing): a
// control is drawn when its rung is at or under the dial and the layout has not switched it off. The dial is
// presentation on the player's own machine; what keeps a secret is the kernel door and the sealed seat.
import type { PartControl } from "./part-controls.ts";

/** The four stops, least to most. */
export const FREEDOMS = ["watch", "look", "adjust", "roam"] as const;
export type Freedom = (typeof FREEDOMS)[number];
/** The stop a control needs to be drawn. Watch draws none, so no control asks for it. */
export type Rung = Exclude<Freedom, "watch">;
export const CONTROL_RUNGS: readonly Rung[] = ["look", "adjust", "roam"];

/** A new player role starts at Adjust (design question 6): closest to what Theirs gave. */
export const DEFAULT_FREEDOM: Freedom = "adjust";

export const FREEDOM_WORDS: Record<Freedom, string> = { watch: "Watch", look: "Look", adjust: "Adjust", roam: "Roam" };

/** What each stop gives the player, in words: the Switchboard's hover and the parts catalogue. */
export const FREEDOM_GIVES: Record<Freedom, string> = {
  watch: "Nothing to press: it is a picture. For a wall, a stream or a dramatic moment.",
  look: "Turn, tilt and zoom, and press a thing to read its card. For a guest, a phone or a living handout.",
  adjust: "Also the part's own presses: sort, step a page, use a web page. For a player at their console.",
  roam: "Also leave: step to other places they know and open their other screens. For a trusted player or solo play.",
};

export function isFreedom(x: unknown): x is Freedom {
  return (FREEDOMS as readonly unknown[]).includes(x);
}

/** A control's rung: adjust when it says nothing. */
export function rungOf(c: Pick<PartControl, "rung">): Rung {
  return c.rung ?? "adjust";
}

/** Is a rung at or under the dial? */
export function reaches(rung: Rung, at: Freedom): boolean {
  return FREEDOMS.indexOf(rung) <= FREEDOMS.indexOf(at);
}

/**
 * Which of a part's controls are drawn at a stop: those the layout left on whose rung the dial reaches. A control the
 * part did not declare is left as the layout said (the part never draws one it did not declare).
 */
export function controlsAt(declared: readonly PartControl[] | undefined, on: Readonly<Record<string, boolean>>, at: Freedom): Record<string, boolean> {
  const out: Record<string, boolean> = { ...on };
  for (const c of declared ?? []) out[c.id] = on[c.id] !== false && reaches(rungOf(c), at);
  return out;
}

/** The controls a stop adds over the one below it, in words, for the dial's hover ("Sort by a column"). */
export function addedAt(declared: readonly PartControl[] | undefined, at: Freedom): string[] {
  if (at === "watch") return [];
  return (declared ?? []).filter((c) => rungOf(c) === at).map((c) => c.words);
}
