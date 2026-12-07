// Credits kept with the campaign (launch review 3.6; Alex, 7 Dec 2026: credits are part of the campaign file). Whose
// work is in the campaign, with its lineage, kept even when the things it was pasted into are deleted: content pasted
// or imported from elsewhere (V3 contentCredits), and a system's own authorship (V3 per-system credits). Saved in the
// campaign's workspace (`workspace.credits`); a picture's own credit and licence sit on the asset (assets.ts).
export interface Credit {
  /** A random id (never a slug of a name). */
  id: string;
  /** content: work pasted or imported into the campaign; system: who made a system. */
  kind: "content" | "system";
  title?: string;
  creator?: string;
  url?: string;
  site?: string;
  licence?: string;
  /** How to reach the maker (a system's author). */
  contact?: string;
  version?: string;
  /** When the work was made (as its maker says, free text). */
  created?: string;
  /** When it entered the campaign, ISO 8601. */
  added?: string;
  /** The addresses it covers (bodies, systems); may name things since deleted. */
  subjects?: string[];
  /** Where it came from before that, nearest first. */
  chain?: { url?: string; title?: string; creator?: string }[];
}

const isStr = (x: unknown) => typeof x === "string";

/** The credits a save holds, each checked; anything unreadable is kept out and counted, never dropped silently. */
export function creditsFrom(x: unknown): { credits: Credit[]; unreadable: number } {
  if (!Array.isArray(x)) return { credits: [], unreadable: 0 };
  const credits = x.filter((c): c is Credit => !!c && typeof c === "object" && isStr((c as Credit).id) && ((c as Credit).kind === "content" || (c as Credit).kind === "system"));
  return { credits, unreadable: x.length - credits.length };
}

/** A new credit's id. */
export const creditId = (): string => `credit-${crypto.randomUUID()}`;
