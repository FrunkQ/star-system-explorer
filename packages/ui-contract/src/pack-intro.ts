// A pack introduces itself (Alex, 15 Dec 2026: "When the history pack is loaded it should offer itself on the First
// page - at the top; about what it is and how it is used", with an entry to a guided walk). One general mechanism for
// any pack: an optional `provides.other.introduction` (a neutral key of `crates/sse-pack/pack-contents.json`, never
// physics) says what the pack is, a few lines on how it is used, and carries a guided walk (`sse.guide/1`, the same
// documents the front page's own walks are) that shows it on the real app. The start sheet offers every added pack
// that has one, at the top. A pack that carries postcards (`provides.other.postcard_sets`) starts there (Alex, 15 Dec
// 2026: "make the spaceflight pack (or any pack with postcards) starts on that postcards level"): it is offered even
// without an introduction, and "Open it" goes to the postcards unless its introduction says otherwise. Packs stay optional: an introduction shows only once a pack has been added by hand.
// Writing one is Orac's (his handbook's passage "pack-introductions"); an editor for it can follow.
import { checkGuide, guideShown, type GuideDoc } from "./guide.ts";
import { packSystems } from "./sol.ts";
import type { StartOpens } from "./start.ts";

export interface PackIntroduction {
  /** The line it is offered under; absent, the pack's own label ("History of spaceflight"). */
  headline?: string;
  /** What the pack is, in one or two sentences. */
  what: string;
  /** How it is used: a few short lines, each one thing to do. */
  how?: string[];
  /** Where "Open it" goes (a start sheet action: a screen, a door). Absent: no Open it, the walk is the way in. */
  opens?: StartOpens;
  /** The guided walk that shows it on the real app. */
  walk?: GuideDoc;
  /** Features the introduction needs; it is held back until they are built (as start lines are). */
  needs?: string[];
}

/** An added pack's introduction as the start sheet shows it. */
export interface PackIntro {
  /** The pack's id and version, for keys and tests. */
  pack: string;
  version: string;
  /** The pack's label (`about.label`, else `about.title`, else its id). */
  label: string;
  headline: string;
  what: string;
  how: string[];
  opens: StartOpens | null;
  /** The walk, when it is well formed and can be played here. */
  walk: GuideDoc | null;
  /** How many postcards the pack carries, over all its sets (0: none). */
  postcards: number;
  /** The star systems it brings, each a press away. */
  systems: { id: string; title: string }[];
}

/** The postcards screen: where a pack with postcards starts. */
export const POSTCARDS_OPENS: StartOpens = { screen: "postcards" };

const LINES_MAX = 6;

/** What is wrong with an introduction, in words; empty when it is well formed. */
export function checkIntroduction(x: unknown): string[] {
  const out: string[] = [];
  const i = x as Partial<PackIntroduction> | null;
  if (!i || typeof i !== "object" || Array.isArray(i)) return ["an introduction is an object"];
  if (typeof i.what !== "string" || !i.what.trim()) out.push("an introduction says what the pack is (what)");
  if (i.headline !== undefined && (typeof i.headline !== "string" || !i.headline.trim())) out.push("headline is words");
  if (i.how !== undefined) {
    if (!Array.isArray(i.how) || i.how.some((l) => typeof l !== "string" || !l.trim())) out.push("how is a list of lines");
    else if (i.how.length > LINES_MAX) out.push(`how is at most ${LINES_MAX} lines: the walk shows the rest`);
  }
  if (i.needs !== undefined && !(Array.isArray(i.needs) && i.needs.every((n) => typeof n === "string"))) out.push("needs is a list of feature names");
  if (i.opens !== undefined && (typeof i.opens !== "object" || i.opens === null || "link" in i.opens)) out.push("opens is a start sheet action in the app, not a link");
  if (i.walk !== undefined) out.push(...checkGuide(i.walk).map((w) => `walk: ${w}`));
  return out;
}

/** The introductions of the added packs, top of the stack first: only well-formed ones whose needs are built, each
 * walk kept only when it can be played here and its id is not one the app's own walks use. */
export function packIntros(packs: readonly unknown[], built: ReadonlySet<string>, taken: ReadonlySet<string> = new Set()): PackIntro[] {
  const out: PackIntro[] = [];
  const seen = new Set<string>();
  for (const p of [...packs].reverse()) {
    const doc = p as { id?: unknown; version?: unknown; provides?: { other?: { introduction?: unknown; postcard_sets?: unknown; about?: { label?: unknown; title?: unknown; text?: unknown } } } } | null;
    if (typeof doc?.id !== "string" || seen.has(doc.id)) continue;
    const other = doc.provides?.other;
    const postcards = postcardCount(other?.postcard_sets);
    const about = other?.about;
    const intro = other?.introduction;
    let i: PackIntroduction;
    if (intro !== undefined && !checkIntroduction(intro).length) i = intro as PackIntroduction;
    // No introduction (or a broken one): a pack with postcards still offers them, in its own words.
    else if (postcards && typeof about?.text === "string" && about.text.trim()) i = { what: about.text };
    else continue;
    if (!(i.needs ?? []).every((n) => built.has(n))) continue;
    seen.add(doc.id);
    const label = typeof about?.label === "string" ? about.label : typeof about?.title === "string" ? about.title : doc.id;
    const walk = i.walk && !taken.has(i.walk.id) && guideShown(i.walk, built) ? i.walk : null;
    const opens = i.opens ?? (postcards ? POSTCARDS_OPENS : null);
    out.push({ pack: doc.id, version: typeof doc.version === "string" ? doc.version : "", label, headline: i.headline ?? label, what: i.what, how: i.how ?? [], opens, walk, postcards, systems: packSystems([doc as { id: string }]).map(({ id, title }) => ({ id, title })) });
  }
  return out;
}

/** The cards in a pack's postcard sets (`sse.postcards/1` documents), counted. */
/** How many postcards a pack tells people of: one hidden from the store is left out. */
function postcardCount(sets: unknown): number {
  if (!Array.isArray(sets)) return 0;
  const told = (c: unknown) => (c as { bookmark?: { gm_only?: unknown } } | null)?.bookmark?.gm_only !== true;
  return sets.reduce((n: number, x) => n + (x && typeof x === "object" && Array.isArray((x as { cards?: unknown }).cards) ? (x as { cards: unknown[] }).cards.filter(told).length : 0), 0);
}
