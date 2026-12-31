// A pack's pages (track PP; Alex, 28 Dec 2026: "a standard way to create and have these screens in downloaded packs
// securely. Cool intros and instructions for each package. How to use it"). A pack carries data only: under
// `provides.other.pages`, a short list of pages (`sse.page/1`), each a list of blocks from the fixed set below. The app
// owns every block and draws it; a pack cannot bring a block, markup, a script or a picture from an address. The page
// with id `intro` is the pack's introduction: its `lead` says what the pack is and its first `steps` says how it is
// used. Today's `provides.other.introduction` is read as that page by `introAsPage`, so there is one mechanism.
//
// A fault never hides a pack: `checkPages` says every fault in plain words with where it is, and the drawer leaves out
// only the faulty block. Design: project file sse4/designs/SSE4-pack-pages-design.md.
import { GUIDE_SCHEMA, type GuideDoc } from "./guide.ts";
import type { PackIntroduction } from "./pack-intro.ts";
import { packHolds } from "./push-pictures.ts";
import { aboutOf } from "./pack-label.ts";
import { needRows, type StackParts } from "./pack-needs.ts";
import type { WordPart } from "./safe-text.ts";

export const PAGE_SCHEMA = "sse.page/1";
/** The id of the page that is the pack's introduction. */
export const INTRO_PAGE = "intro";

/** Words on a page: a plain sentence, or parts with a little emphasis. Never markup. */
export type PageWords = string | readonly WordPart[];
/** What a page may open: one of the app's own screens, or the Explore or Edit desk. Never a link, a dialog or a door. */
export type PageOpens = { screen: string } | { desk: "explore" | "build" };
/** Where a typed figure comes from. A counted figure needs none: the app counts it. */
export type PageFigureMark = "recorded" | "announced" | "our guess";
export type PageFigure = { count: string } | { value: string; of: string; mark: PageFigureMark };
export type PageStep = PageWords | { words: PageWords; opens?: PageOpens };

export type PageBlock =
  | { block: "lead"; words: PageWords; picture?: { postcard: string } }
  | { block: "heading"; words: PageWords }
  | { block: "words"; words: PageWords }
  | { block: "steps"; title?: string; steps: readonly PageStep[] }
  | { block: "figures"; figures: readonly PageFigure[] }
  | { block: "postcard"; id: string }
  | { block: "postcards"; set: string }
  | { block: "moments"; moments: readonly { date: string; words: PageWords }[] }
  | { block: "walk"; walk: string }
  | { block: "open"; words: PageWords; opens: PageOpens }
  | { block: "scenario"; id: string }
  | { block: "table"; columns: readonly string[]; rows: readonly (readonly string[])[] }
  | { block: "link"; href: string; words: PageWords };

export interface PackPage {
  schema: typeof PAGE_SCHEMA;
  id: string;
  title: string;
  blocks: readonly PageBlock[];
}

/** The most a pack's pages may hold. */
export const PAGE_LIMITS = { pages: 8, blocks: 40, words: 600, steps: 8, figures: 6, moments: 12, columns: 6, rows: 24, links: 6, bytes: 64 * 1024 } as const;
export const FIGURE_MARKS: readonly PageFigureMark[] = ["recorded", "announced", "our guess"];

/** Every block the app has, with the keys it may carry. A key that is not here is a fault, so nothing rides along. */
export const BLOCK_KEYS: Readonly<Record<PageBlock["block"], readonly string[]>> = {
  lead: ["words", "picture"],
  heading: ["words"],
  words: ["words"],
  steps: ["title", "steps"],
  figures: ["figures"],
  postcard: ["id"],
  postcards: ["set"],
  moments: ["moments"],
  walk: ["walk"],
  open: ["words", "opens"],
  scenario: ["id"],
  table: ["columns", "rows"],
  link: ["href", "words"],
};

/** What a page may point at in its own pack, and what the app can count there. Built by `pageHolds`. */
export interface PackHolds {
  /** Postcards people are told of, by id (a GM-only card is not one). */
  postcards: ReadonlySet<string>;
  /** Postcard sets, by id. */
  sets: ReadonlySet<string>;
  /** Guided walks the pack carries, by id. */
  walks: ReadonlyMap<string, GuideDoc>;
  /** Scenarios (`sse.scenario/1`), by id. */
  scenarios: ReadonlySet<string>;
  /** What the app can count in the pack, by name, each above zero ("designs": 17). */
  counts: ReadonlyMap<string, number>;
  /** The app's screens a page may open; absent, any plainly named screen passes (the store has no list). */
  screens?: ReadonlySet<string>;
}

/** One fault, with where it is. `page` and `block` count from 0; `need` marks the two things every pack owes. */
export interface PageFault {
  at: string;
  words: string;
  page?: number;
  block?: number;
  need?: true;
}

type Loose = Record<string, unknown>;
const isObject = (x: unknown): x is Loose => !!x && typeof x === "object" && !Array.isArray(x);

/** A page's words as plain text, for a card, a label or a length. */
export function pagePlain(w: unknown): string {
  if (typeof w === "string") return w;
  if (!Array.isArray(w)) return "";
  return w.map((p) => (typeof p === "string" ? p : isObject(p) ? String(p.b ?? p.mut ?? "") : "")).join("");
}

function isWords(w: unknown): boolean {
  if (typeof w === "string") return !!w.trim();
  return Array.isArray(w) && w.length > 0 && w.every((p) => typeof p === "string" || (isObject(p) && Object.keys(p).length === 1 && (typeof p.b === "string" || typeof p.mut === "string"))) && !!pagePlain(w).trim();
}

/** The host of a plain https address with no name or password in it, or null. */
export function httpsHost(href: unknown): string | null {
  if (typeof href !== "string") return null;
  try {
    const u = new URL(href.trim());
    return u.protocol === "https:" && !u.username && !u.password ? u.host : null;
  } catch {
    return null;
  }
}

function opensFault(o: unknown, holds: PackHolds): string | null {
  if (!isObject(o)) return "opens is one of the app's own actions";
  const k = Object.keys(o);
  if (k.length !== 1 || (k[0] !== "screen" && k[0] !== "desk")) return `a page can open a screen or a desk, nothing else (it asked for ${k.join(", ") || "nothing"})`;
  if (k[0] === "desk") return o.desk === "explore" || o.desk === "build" ? null : "a page opens the Explore or Edit desk only";
  if (typeof o.screen !== "string" || !/^[a-z][a-z0-9-]*$/.test(o.screen)) return "a screen is named in lower case words joined by hyphens";
  return holds.screens && !holds.screens.has(o.screen) ? `there is no screen called ${o.screen}` : null;
}

const DATE = /^-?\d{4,}-\d\d-\d\d$/;
function isDate(d: unknown): boolean {
  if (typeof d !== "string" || !DATE.test(d)) return false;
  const [m, day] = d.split("-").slice(-2).map(Number) as [number, number];
  return m >= 1 && m <= 12 && day >= 1 && day <= 31;
}

/** What is wrong with one block, in words; empty when it is well formed and points only at what the pack holds. */
export function blockFaults(b: unknown, holds: PackHolds): string[] {
  if (!isObject(b) || typeof b.block !== "string") return ["not a block"];
  const kind = b.block as PageBlock["block"];
  if (!Object.hasOwn(BLOCK_KEYS, kind)) return [`the app has no block called ${b.block}; a pack cannot bring its own`];
  const f: string[] = [];
  for (const k of Object.keys(b)) if (k !== "block" && !BLOCK_KEYS[kind].includes(k)) f.push(`${kind} has no ${k}`);
  const long = (w: unknown) => {
    if (pagePlain(w).length > PAGE_LIMITS.words) f.push(`at most ${PAGE_LIMITS.words} characters a paragraph`);
  };
  const needWords = (w: unknown, what = "needs words") => (isWords(w) ? long(w) : void f.push(what));

  switch (kind) {
    case "lead":
    case "heading":
    case "words":
      needWords(b.words);
      if (kind === "lead" && b.picture !== undefined) {
        if (!isObject(b.picture) || Object.keys(b.picture).join() !== "postcard" || typeof b.picture.postcard !== "string") f.push("a picture is one of the pack's postcards; a page never loads one from an address");
        else if (!holds.postcards.has(b.picture.postcard)) f.push(`the pack has no postcard ${b.picture.postcard}`);
      }
      break;
    case "steps":
      if (b.title !== undefined && (typeof b.title !== "string" || !b.title.trim())) f.push("title is words");
      if (!Array.isArray(b.steps) || !b.steps.length) f.push("needs at least one step");
      else {
        if (b.steps.length > PAGE_LIMITS.steps) f.push(`at most ${PAGE_LIMITS.steps} steps; a walk shows the rest`);
        b.steps.forEach((s, i) => {
          const plain = typeof s === "string" || Array.isArray(s);
          if (!plain && isObject(s)) for (const k of Object.keys(s)) if (k !== "words" && k !== "opens") f.push(`step ${i + 1} has no ${k}`);
          needWords(plain ? s : isObject(s) ? s.words : undefined, `step ${i + 1} needs words`);
          if (!plain && isObject(s) && s.opens !== undefined) {
            const o = opensFault(s.opens, holds);
            if (o) f.push(`step ${i + 1}: ${o}`);
          }
        });
      }
      break;
    case "figures":
      if (!Array.isArray(b.figures) || !b.figures.length) f.push("needs at least one figure");
      else {
        if (b.figures.length > PAGE_LIMITS.figures) f.push(`at most ${PAGE_LIMITS.figures} figures`);
        b.figures.forEach((g, i) => {
          if (isObject(g) && g.count !== undefined) {
            if (Object.keys(g).length !== 1 || typeof g.count !== "string" || !holds.counts.has(g.count)) f.push(`figure ${i + 1}: the app cannot count ${String(g.count)} in this pack`);
          } else if (!isObject(g) || typeof g.value !== "string" || !g.value.trim() || typeof g.of !== "string" || !g.of.trim()) f.push(`figure ${i + 1} is a count, or a value and what it is of`);
          else if (!FIGURE_MARKS.includes(g.mark as PageFigureMark)) f.push(`figure ${i + 1}: a typed figure says where it comes from (mark: ${FIGURE_MARKS.join(", ")})`);
          else if (g.value.length > 24 || g.of.length > 60) f.push(`figure ${i + 1}: a figure is short (24 characters, and 60 for what it is of)`);
        });
      }
      break;
    case "postcard":
      if (typeof b.id !== "string" || !holds.postcards.has(b.id)) f.push(`the pack has no postcard ${String(b.id)}`);
      break;
    case "postcards":
      if (typeof b.set !== "string" || !holds.sets.has(b.set)) f.push(`the pack has no postcard set ${String(b.set)}`);
      break;
    case "moments":
      if (!Array.isArray(b.moments) || !b.moments.length) f.push("needs at least one date");
      else {
        if (b.moments.length > PAGE_LIMITS.moments) f.push(`at most ${PAGE_LIMITS.moments} dates`);
        b.moments.forEach((m, i) => {
          if (!isObject(m) || !isDate(m.date)) f.push(`date ${i + 1} is written year-month-day`);
          needWords(isObject(m) ? m.words : undefined, `date ${i + 1} needs words`);
        });
      }
      break;
    case "walk":
      if (typeof b.walk !== "string") f.push("walk is a walk's id; the walk itself is held beside the pages");
      else if (!holds.walks.has(b.walk)) f.push(`the pack has no walk ${b.walk}`);
      break;
    case "open": {
      needWords(b.words);
      const o = opensFault(b.opens, holds);
      if (o) f.push(o);
      break;
    }
    case "scenario":
      if (typeof b.id !== "string" || !holds.scenarios.has(b.id)) f.push(`the pack has no scenario ${String(b.id)}`);
      break;
    case "table":
      if (!Array.isArray(b.columns) || !b.columns.length || b.columns.length > PAGE_LIMITS.columns || b.columns.some((c) => typeof c !== "string" || !c.trim())) f.push(`a table has 1 to ${PAGE_LIMITS.columns} named columns`);
      else if (!Array.isArray(b.rows) || !b.rows.length || b.rows.length > PAGE_LIMITS.rows) f.push(`a table has 1 to ${PAGE_LIMITS.rows} rows`);
      else if (b.rows.some((r) => !Array.isArray(r) || r.length !== (b.columns as unknown[]).length || r.some((c) => typeof c !== "string" || c.length > PAGE_LIMITS.words))) f.push("every row has a word for every column");
      break;
    case "link":
      needWords(b.words);
      if (!httpsHost(b.href)) f.push("a link is a plain https address");
      break;
  }
  return f;
}

/** The whole check: every fault with where it is. Empty when the pages are well formed and the pack introduces itself. */
export function checkPages(pages: unknown, holds: PackHolds): PageFault[] {
  if (!Array.isArray(pages)) return [{ at: "pages", words: "pages is a list" }];
  const out: PageFault[] = [];
  if (pages.length > PAGE_LIMITS.pages) out.push({ at: "pages", words: `at most ${PAGE_LIMITS.pages} pages` });
  const bytes = new TextEncoder().encode(JSON.stringify(pages)).length;
  if (bytes > PAGE_LIMITS.bytes) out.push({ at: "pages", words: `all pages together are at most ${PAGE_LIMITS.bytes / 1024} KB (these are ${Math.ceil(bytes / 1024)} KB)` });
  const ids = new Set<string>();
  pages.forEach((p, pi) => {
    const at = `Page ${pi + 1}`;
    const fault = (words: string) => out.push({ at, words, page: pi });
    if (!isObject(p)) return void fault("a page is an object");
    for (const k of Object.keys(p)) if (!["schema", "id", "title", "blocks"].includes(k)) fault(`a page has no ${k}`);
    if (p.schema !== PAGE_SCHEMA) fault(`schema is ${PAGE_SCHEMA}`);
    if (typeof p.id !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(p.id)) fault("id is lower case words joined by hyphens");
    else if (ids.has(p.id)) fault(`id ${p.id} is used twice`);
    else ids.add(p.id);
    if (typeof p.title !== "string" || !p.title.trim()) fault("a page needs a title");
    else if (p.title.length > 80) fault("a title is at most 80 characters");
    if (!Array.isArray(p.blocks)) return void fault("blocks is a list");
    if (p.blocks.length > PAGE_LIMITS.blocks) fault(`at most ${PAGE_LIMITS.blocks} blocks a page`);
    if (p.blocks.filter((b) => isObject(b) && b.block === "link").length > PAGE_LIMITS.links) fault(`at most ${PAGE_LIMITS.links} links a page`);
    p.blocks.forEach((b, bi) => {
      const kind = isObject(b) && typeof b.block === "string" ? ` (${b.block})` : "";
      for (const words of blockFaults(b, holds)) out.push({ at: `${at}, block ${bi + 1}${kind}`, words, page: pi, block: bi });
    });
  });
  const intro = pages.find((p) => isObject(p) && p.id === INTRO_PAGE) as Loose | undefined;
  const has = (kind: string) => Array.isArray(intro?.blocks) && intro.blocks.some((b) => isObject(b) && b.block === kind && !blockFaults(b, holds).length);
  if (!intro) out.push({ at: "The pack", words: `it does not introduce itself: one page has the id ${INTRO_PAGE}`, need: true });
  else {
    if (!has("lead")) out.push({ at: "The pack", words: "its introduction does not say what it is (a lead block)", need: true });
    if (!has("steps")) out.push({ at: "The pack", words: "its introduction does not say how it is used (a steps block)", need: true });
  }
  return out;
}

/** Today's `introduction` read as the `intro` page: what is the lead, how is the steps, opens is an Open button when a
 * page may open it, the walk is pointed at by its id. Nothing is lost that a page can hold. */
export function introAsPage(i: PackIntroduction, title: string): PackPage {
  const blocks: PageBlock[] = [{ block: "lead", words: i.what }];
  if (i.how?.length) blocks.push({ block: "steps", title: "How to use it", steps: i.how });
  const o = i.opens as Loose | undefined;
  if (o && (typeof o.screen === "string" || o.desk === "explore" || o.desk === "build")) blocks.push({ block: "open", words: "Open it", opens: (typeof o.screen === "string" ? { screen: o.screen } : { desk: o.desk }) as PageOpens });
  if (i.walk?.id) blocks.push({ block: "walk", walk: i.walk.id });
  return { schema: PAGE_SCHEMA, id: INTRO_PAGE, title: i.headline ?? title, blocks };
}

interface PackDoc {
  id?: unknown;
  provides?: { other?: Loose };
}

/** What a pack holds that its pages may point at or count. */
export function pageHolds(pack: unknown, screens?: ReadonlySet<string>): PackHolds {
  const other = (isObject(pack) ? (pack as PackDoc).provides?.other : undefined) ?? {};
  const postcards = new Set<string>();
  const sets = new Set<string>();
  for (const s of Array.isArray(other.postcard_sets) ? other.postcard_sets : []) {
    if (!isObject(s)) continue;
    if (typeof s.id === "string") sets.add(s.id);
    for (const c of Array.isArray(s.cards) ? s.cards : []) {
      const mark = isObject(c) && isObject(c.bookmark) ? c.bookmark : null;
      if (mark && mark.gm_only !== true && typeof mark.id === "string") postcards.add(mark.id);
    }
  }
  const walks = new Map<string, GuideDoc>();
  const walk = (w: unknown) => {
    if (isObject(w) && w.schema === GUIDE_SCHEMA && typeof w.id === "string") walks.set(w.id, w as unknown as GuideDoc);
  };
  for (const w of Array.isArray(other.walks) ? other.walks : []) walk(w);
  if (isObject(other.introduction)) walk(other.introduction.walk);
  const scenarios = new Set<string>();
  for (const s of Array.isArray(other.scenarios) ? other.scenarios : []) if (isObject(s) && typeof s.id === "string") scenarios.add(s.id);
  // Counted as the store counts a pack (push-pictures.ts `packHolds`: its things, plumbing left out), so a page and
  // the pack's card on the store never disagree; and the two things only a page points at.
  const counts = new Map<string, number>(Object.entries(packHolds(pack)).filter(([, n]) => n > 0));
  if (postcards.size) counts.set("postcards", postcards.size);
  if (scenarios.size) counts.set("scenarios", scenarios.size);
  return { postcards, sets, walks, scenarios, counts, ...(screens ? { screens } : {}) };
}

/** A pack's pages as the app shows them: its `introduction` read as the intro page (unless its pages have their own), then its own `pages`. Faulty blocks are left
 * out and reported; a page left with no block is left out too. */
export function packPages(pack: unknown, screens?: ReadonlySet<string>): { pages: PackPage[]; faults: PageFault[]; holds: PackHolds } {
  const holds = pageHolds(pack, screens);
  const other = (isObject(pack) ? (pack as PackDoc).provides?.other : undefined) ?? {};
  const about = isObject(other.about) ? other.about : {};
  const label = typeof about.label === "string" ? about.label : typeof about.title === "string" ? about.title : isObject(pack) && typeof pack.id === "string" ? pack.id : "This pack";
  let raw: unknown = other.pages;
  // An introduction is the intro page unless the pack's own pages have one, so a pack adds further pages without
  // writing its introduction twice (the front page card still reads `introduction`).
  const ownIntro = Array.isArray(raw) && raw.some((p) => isObject(p) && p.id === INTRO_PAGE);
  if (!ownIntro && (raw === undefined || Array.isArray(raw)) && isObject(other.introduction) && typeof other.introduction.what === "string") raw = [introAsPage(other.introduction as unknown as PackIntroduction, label), ...((raw as unknown[] | undefined) ?? [])];
  if (raw === undefined) return { pages: [], faults: [{ at: "The pack", words: `it does not introduce itself: one page has the id ${INTRO_PAGE}`, need: true }], holds };
  const faults = checkPages(raw, holds);
  const pages: PackPage[] = [];
  const seen = new Set<string>();
  for (const p of Array.isArray(raw) ? raw.slice(0, PAGE_LIMITS.pages) : []) {
    if (!isObject(p) || typeof p.id !== "string" || seen.has(p.id) || !Array.isArray(p.blocks)) continue;
    const blocks = p.blocks.slice(0, PAGE_LIMITS.blocks).filter((b) => !blockFaults(b, holds).length) as PageBlock[];
    if (!blocks.length) continue;
    seen.add(p.id);
    pages.push({ schema: PAGE_SCHEMA, id: p.id, title: typeof p.title === "string" && p.title.trim() ? p.title.slice(0, 80) : label, blocks });
  }
  return { pages, faults, holds };
}

/** The app's own page for an added pack that wrote none, so choosing it is never a blank: what it says it is, and the
 * labels it puts on things in its own words. The app's, not the pack's: no limit of `PAGE_LIMITS` applies. */
export function plainPage(pack: Parameters<typeof aboutOf>[0]): PackPage | null {
  const about = aboutOf(pack);
  const other = (pack as { provides?: { other?: unknown } }).provides?.other;
  const tags = isObject(other) && isObject(other.tags) ? other.tags : {};
  const groups = new Map((Array.isArray(tags.groups) ? tags.groups : []).filter(isObject).map((g) => [g.id, g] as const));
  const text = (v: unknown) => (typeof v === "string" ? v : "");
  // A tag in no group names a kind of thing for the pack's own rules ("ship"), not something a reader looks for.
  const rows = (Array.isArray(tags.tags) ? tags.tags : [])
    .filter(isObject)
    .filter((t) => groups.has(t.group))
    .map((t) => [text(t.label) || text(t.id), text(groups.get(t.group)!.label), text(t.about)]);
  const blocks: PageBlock[] = [];
  if (about.summary) blocks.push({ block: "lead", words: about.summary });
  if (rows.length) {
    blocks.push({ block: "heading", words: rows.length === 1 ? "The label it adds" : `The ${rows.length} labels it adds` });
    blocks.push({ block: "words", words: "A world that carries one shows it on its card, and Find lists them all: type # and the label." });
    blocks.push({ block: "table", columns: ["Label", "Group", "What it says"], rows });
  }
  return blocks.length ? { schema: PAGE_SCHEMA, id: INTRO_PAGE, title: about.title ?? String((pack as { id?: unknown }).id), blocks } : null;
}

/** The words for something counted: "17 designs", "1 star system". */
export function countWords(thing: string, n: number): string {
  const words = thing === "scenarios" ? "mission plans" : thing.replace(/_/g, " ");
  return n === 1 ? words.replace(/ies$/, "y").replace(/s$/, "") : words;
}

/** The app's own foot of a pack's pages: what it needs, its credits, its notice, who made it and its licence. Never
 * the pack's to write on a page, and never left out. */
export interface PackFoot {
  title: string;
  version: string;
  licence: string | null;
  maker: string | null;
  needs: { id: string; range: string; met: boolean }[];
  credits: { text: string; licence?: string }[];
  notice: string | null;
}
export function packFoot(pack: unknown, stack: StackParts): PackFoot {
  const doc = pack as Parameters<typeof aboutOf>[0] & { licence?: unknown };
  const about = aboutOf(doc);
  return {
    title: about.title ?? doc.id,
    version: doc.version,
    licence: typeof doc.licence === "string" ? doc.licence : null,
    maker: about.maker?.name ?? null,
    needs: needRows(doc, stack).map((n) => ({ id: n.id, range: n.range, met: n.met })),
    credits: about.credits.map((c) => ({ text: c.text, ...(c.licence ? { licence: c.licence } : {}) })),
    notice: about.notice?.text ?? null,
  };
}
