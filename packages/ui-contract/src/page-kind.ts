// A page made by hand (track PP, package PP2): the kinds table's row for `sse.page/1`. A sheet of fields for each
// block the app has, and a check that is the pages' own (`blockFaults`), so the editor can never save what the reader
// would leave out. The shared editor (making.ts, track MK) does the rest.
//
// Your pages are kept in the campaign's own pack, so what they may point at is what that pack holds, and that pack
// need not introduce itself: the two things every published pack owes (`need`) are not asked of a page here.
//
// Words are typed as a plain sentence. Two marks stand for the little emphasis a page has: **bold** and ~~quiet~~.
// They are read into the record's own parts when the field is written, so nothing typed is ever markup on the page.
import type { Json } from "./json.ts";
import { getAt, YOURS_PACK, yoursIn, type Choice, type Doc, type Fault, type FieldRow, type MadePart, type MakeKind } from "./making.ts";
import { BLOCK_KEYS, blockFaults, countWords, FIGURE_MARKS, pageHolds, PAGE_LIMITS, pagePlain, PAGE_SCHEMA, type PackHolds, type PageBlock } from "./pack-pages.ts";
import type { PackDoc } from "./physics.ts";

/** What a page's picks and check read: what your own pack holds, the screens by name, and your pages' ids. */
export interface PageKindHolds extends PackHolds {
  opens: readonly Choice[];
  pages: readonly string[];
}

const isObject = (x: unknown): x is Record<string, Json> => !!x && typeof x === "object" && !Array.isArray(x);
const say = (x: Json | undefined) => (typeof x === "string" ? x : "");
const short = (s: string, n = 60) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** A page's words as they are typed: bold between `**`, quiet between `~~`. */
export function wordsTyped(w: unknown): string {
  if (typeof w === "string") return w;
  if (!Array.isArray(w)) return "";
  return w.map((p) => (typeof p === "string" ? p : isObject(p) ? (typeof p.b === "string" ? `**${p.b}**` : typeof p.mut === "string" ? `~~${p.mut}~~` : "") : "")).join("");
}
/** What was typed as a page's words: a plain sentence when it has no marks. */
export function typedWords(s: string): Json {
  const out: Json[] = [];
  let last = 0;
  for (const m of s.matchAll(/\*\*([^*]+)\*\*|~~([^~]+)~~/g)) {
    if (m.index > last) out.push(s.slice(last, m.index));
    out.push(m[1] !== undefined ? { b: m[1] } : { mut: m[2]! });
    last = m.index + m[0].length;
  }
  if (!out.length) return s;
  if (last < s.length) out.push(s.slice(last));
  return out;
}

const WORDS = PAGE_LIMITS.words;
const words = (word = "Words", at = "words"): FieldRow => ({
  at,
  word,
  kind: "words",
  most: WORDS,
  long: true,
  read: (p) => wordsTyped(at ? getAt(p, at) : isObject(p) ? p.words : p),
  write: (p, v) => {
    const w = typedWords(say(v));
    if (at) return { ...(p as Doc), [at]: w };
    return isObject(p) ? { ...p, words: w } : w;
  },
});

// What a page may open, kept as one word for a pick: "desk:explore", "screen:ship-builder".
const opensRead = (o: Json | undefined): Json | undefined => (isObject(o) ? (typeof o.desk === "string" ? `desk:${o.desk}` : typeof o.screen === "string" ? `screen:${o.screen}` : undefined) : undefined);
const opensOf = (v: string): Json => (v.startsWith("desk:") ? { desk: v.slice(5) } : { screen: v.slice(7) });
const DESKS: readonly Choice[] = [
  { value: "desk:explore", word: "The Explore desk" },
  { value: "desk:build", word: "The Edit desk" },
];
const opensOptions = (_d: Doc, holds: unknown) => (holds as PageKindHolds).opens;
const held = (ids: Iterable<string>): Choice[] => [...ids].map((value) => ({ value, word: value }));

const step = {
  at: "steps",
  word: "step",
  most: PAGE_LIMITS.steps,
  blank: (): Json => "",
  sheet: [
    words("Step", ""),
    {
      at: "opens",
      word: "Show me opens",
      kind: "pick",
      optional: true,
      options: opensOptions,
      read: (s) => (isObject(s) ? opensRead(s.opens) : undefined),
      // A step with nothing to open is kept as the plain sentence it is.
      write: (s, v) => {
        const w = isObject(s) ? (s.words ?? "") : s;
        return typeof v === "string" && v ? { words: w, opens: opensOf(v) } : w;
      },
    },
  ] satisfies FieldRow[],
  summary: (s: Json) => short(pagePlain(isObject(s) ? s.words : s)),
};

const typedFigure = (g: Json, more: Record<string, Json>): Json => {
  const o = isObject(g) && g.count === undefined ? g : {};
  return { value: say(o.value), of: say(o.of), mark: say(o.mark) || "our guess", ...more };
};
const figure = {
  at: "figures",
  word: "figure",
  most: PAGE_LIMITS.figures,
  blank: (): Json => ({ value: "", of: "", mark: "our guess" }),
  sheet: [
    {
      at: "count",
      word: "Counted by the app",
      kind: "pick",
      optional: true,
      options: (_d, holds) => [...(holds as PageKindHolds).counts].map(([value, n]) => ({ value, word: `${n} ${countWords(value, n)}` })),
      // A counted figure is the count alone; cleared, it is a typed one again.
      write: (g, v) => (typeof v === "string" && v ? { count: v } : typedFigure(g, {})),
    },
    { at: "value", word: "Or a figure", kind: "words", most: 24, optional: true, write: (g, v) => typedFigure(g, { value: say(v) }) },
    { at: "of", word: "Of what", kind: "words", most: 60, optional: true, write: (g, v) => typedFigure(g, { of: say(v) }) },
    {
      at: "mark",
      word: "Where it comes from",
      kind: "choice",
      optional: true,
      choices: FIGURE_MARKS.map((value) => ({ value, word: value[0]!.toUpperCase() + value.slice(1) })),
      write: (g, v) => typedFigure(g, { mark: say(v) || "our guess" }),
    },
  ] satisfies FieldRow[],
  summary: (g: Json) => (isObject(g) && typeof g.count === "string" ? `Counted: ${g.count.replace(/_/g, " ")}` : isObject(g) ? short(`${say(g.value)} ${say(g.of)}`.trim()) : ""),
};

const moment = {
  at: "moments",
  word: "date",
  most: PAGE_LIMITS.moments,
  blank: (): Json => ({ date: "", words: "" }),
  sheet: [{ at: "date", word: "Date", kind: "date" }, words("What happened")] satisfies FieldRow[],
  summary: (m: Json) => short(`${say(getAt(m, "date"))} ${pagePlain(getAt(m, "words"))}`.trim()),
};

// A table's size is two counts; its cells are drawn by the screen and set one at a time (`columns.0`, `rows.2.1`).
const cells = (t: Json, cols: number, rows: number): Json => {
  const was = isObject(t) ? t : {};
  const c = Array.isArray(was.columns) ? was.columns : [];
  const r = Array.isArray(was.rows) ? was.rows : [];
  const row = (x: Json | undefined) => Array.from({ length: cols }, (_, i) => (Array.isArray(x) ? say(x[i]) : ""));
  return { ...was, columns: Array.from({ length: cols }, (_, i) => say(c[i])), rows: Array.from({ length: rows }, (_, i) => row(r[i])) };
};
const sizeOf = (t: Json): [number, number] => [Array.isArray(getAt(t, "columns")) ? (getAt(t, "columns") as Json[]).length : 0, Array.isArray(getAt(t, "rows")) ? (getAt(t, "rows") as Json[]).length : 0];
const whole = (v: Json | undefined, least: number, most: number) => Math.min(most, Math.max(least, Math.round(typeof v === "number" ? v : least)));

const pick = (at: string, word: string, options: (h: PageKindHolds) => readonly Choice[]): FieldRow => ({ at, word, kind: "pick", options: (_d, holds) => options(holds as PageKindHolds) });
const plain = (p: Json) => short(pagePlain(getAt(p, "words")));
const WORDS_OF: Record<PageBlock["block"], string> = {
  lead: "Opening words",
  heading: "Heading",
  words: "Words",
  steps: "Steps",
  figures: "Figures",
  table: "Table",
  open: "Button that opens something",
  link: "Link out of SSE4",
  walk: "Guided walk",
  scenario: "Mission plan",
  postcard: "Postcard",
  postcards: "Set of postcards",
  moments: "Dates",
};

const BLOCKS: Record<PageBlock["block"], Omit<MadePart, "kind" | "word">> = {
  lead: {
    blank: () => ({ block: "lead", words: "" }),
    sheet: [
      words(),
      {
        at: "picture",
        word: "Picture, one of your postcards",
        kind: "pick",
        optional: true,
        options: (_d, holds) => held((holds as PageKindHolds).postcards),
        read: (p) => say(getAt(p, "picture.postcard")) || undefined,
        write: (p, v) => {
          const { picture: _, ...rest } = p as Doc;
          return typeof v === "string" && v ? { ...rest, picture: { postcard: v } } : rest;
        },
      },
    ],
    summary: plain,
  },
  heading: { blank: () => ({ block: "heading", words: "" }), sheet: [{ at: "words", word: "Heading", kind: "words", most: 80, read: (p) => pagePlain(getAt(p, "words")) }], summary: plain },
  words: { blank: () => ({ block: "words", words: "" }), sheet: [words()], summary: plain },
  steps: {
    blank: () => ({ block: "steps", title: "How to use it", steps: [""] }),
    sheet: [{ at: "title", word: "Heading", kind: "words", most: 80, optional: true }],
    summary: (p) => `${say(getAt(p, "title")) || "Steps"}: ${Array.isArray(getAt(p, "steps")) ? (getAt(p, "steps") as Json[]).length : 0}`,
    items: step,
  },
  figures: { blank: () => ({ block: "figures", figures: [figure.blank()] }), sheet: [], summary: (p) => (Array.isArray(getAt(p, "figures")) ? (getAt(p, "figures") as Json[]).map(figure.summary).join(", ") : ""), items: figure },
  table: {
    blank: () => ({ block: "table", columns: ["", ""], rows: [["", ""]] }),
    sheet: [
      { at: "#columns", word: "Columns", kind: "figure", least: 1, most: PAGE_LIMITS.columns, read: (t) => sizeOf(t)[0], write: (t, v) => cells(t, whole(v, 1, PAGE_LIMITS.columns), Math.max(1, sizeOf(t)[1])) },
      { at: "#rows", word: "Rows", kind: "figure", least: 1, most: PAGE_LIMITS.rows, read: (t) => sizeOf(t)[1], write: (t, v) => cells(t, Math.max(1, sizeOf(t)[0]), whole(v, 1, PAGE_LIMITS.rows)) },
    ],
    summary: (p) => short((Array.isArray(getAt(p, "columns")) ? (getAt(p, "columns") as Json[]) : []).map(say).filter(Boolean).join(", ")),
  },
  open: {
    blank: () => ({ block: "open", words: "", opens: { desk: "explore" } }),
    sheet: [
      { at: "words", word: "On the button", kind: "words", most: 80, read: (p) => pagePlain(getAt(p, "words")) },
      { at: "opens", word: "Opens", kind: "pick", options: opensOptions, read: (p) => opensRead(getAt(p, "opens")), write: (p, v) => ({ ...(p as Doc), opens: typeof v === "string" && v ? opensOf(v) : {} }) },
    ],
    summary: plain,
  },
  link: {
    blank: () => ({ block: "link", href: "https://", words: "" }),
    sheet: [
      { at: "words", word: "Words", kind: "words", most: 120, read: (p) => pagePlain(getAt(p, "words")) },
      { at: "href", word: "Address, starting https://", kind: "words", most: 300 },
    ],
    summary: plain,
  },
  walk: { blank: () => ({ block: "walk", walk: "" }), sheet: [pick("walk", "Walk", (h) => [...h.walks].map(([value, w]) => ({ value, word: (w as { title?: string }).title ?? value })))], summary: (p) => say(getAt(p, "walk")) },
  scenario: { blank: () => ({ block: "scenario", id: "" }), sheet: [pick("id", "Plan", (h) => held(h.scenarios))], summary: (p) => say(getAt(p, "id")) },
  postcard: { blank: () => ({ block: "postcard", id: "" }), sheet: [pick("id", "Postcard", (h) => held(h.postcards))], summary: (p) => say(getAt(p, "id")) },
  postcards: { blank: () => ({ block: "postcards", set: "" }), sheet: [pick("set", "Set", (h) => held(h.sets))], summary: (p) => say(getAt(p, "set")) },
  moments: { blank: () => ({ block: "moments", moments: [moment.blank()] }), sheet: [], summary: (p) => `${Array.isArray(getAt(p, "moments")) ? (getAt(p, "moments") as Json[]).length : 0} dates`, items: moment },
};

const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);
const ITEM = /^(?:step|figure|date) (\d+)\b/;

/** What is wrong with one page of yours. Broken is what the reader would leave out or refuse; nothing here is warned. */
export function pageDraftFaults(doc: Doc, holds: PageKindHolds): Fault[] {
  const f: Fault[] = [];
  const broken = (words: string, more: Partial<Fault> = {}) => f.push({ level: "broken", words, ...more });
  if (!say(doc.title).trim()) broken("It needs a title", { field: "title" });
  else if (say(doc.title).length > 80) broken("A title is at most 80 characters", { field: "title" });
  for (const k of Object.keys(doc)) if (!["schema", "id", "title", "blocks"].includes(k)) broken(`A page has no ${k}`);
  const blocks = Array.isArray(doc.blocks) ? doc.blocks : [];
  if (!blocks.length) broken("A page needs something on it: add a part");
  if (blocks.length > PAGE_LIMITS.blocks) broken(`At most ${PAGE_LIMITS.blocks} parts a page`);
  if (blocks.filter((b) => isObject(b) && b.block === "link").length > PAGE_LIMITS.links) broken(`At most ${PAGE_LIMITS.links} links a page`);
  blocks.forEach((b, i) => {
    for (const words of blockFaults(b, holds)) {
      const n = ITEM.exec(words);
      broken(cap(words.replace(/\bthe pack has no\b/, "you have no")), { at: n ? [i, Number(n[1]) - 1] : [i] });
    }
  });
  if (!holds.pages.includes(say(doc.id)) && holds.pages.length >= PAGE_LIMITS.pages) broken(`You have ${PAGE_LIMITS.pages} pages, the most there can be. Take one out first.`);
  const bytes = new TextEncoder().encode(JSON.stringify(doc)).length;
  if (bytes > PAGE_LIMITS.bytes) broken(`A page is at most ${PAGE_LIMITS.bytes / 1024} KB (this is ${Math.ceil(bytes / 1024)} KB)`);
  return f;
}

/** The kinds table's row for a page. `screens` are the app's screens a page may open, by name. */
export function pageKind(screens: readonly Choice[]): MakeKind {
  const opens: readonly Choice[] = [...DESKS, ...screens.map((s) => ({ value: `screen:${s.value}`, word: s.word }))];
  const names = new Set(screens.map((s) => s.value));
  return {
    id: "page",
    word: "page",
    key: "pages",
    name_at: "title",
    screen: "about-pack",
    blank: () => ({ schema: PAGE_SCHEMA, title: "", blocks: [{ block: "words", words: "" }] }),
    sheet: [{ at: "title", word: "Title", kind: "words", most: 80 }],
    parts: {
      at: "blocks",
      word: "Parts",
      most: PAGE_LIMITS.blocks,
      kind_at: "block",
      kinds: (Object.keys(BLOCK_KEYS) as PageBlock["block"][]).map((kind) => ({ kind, word: WORDS_OF[kind], ...BLOCKS[kind] })),
    },
    holds: (packs: readonly PackDoc[]): PageKindHolds => ({ ...pageHolds(packs.find((p) => p.id === YOURS_PACK), names), opens, pages: yoursIn(packs, "pages").map((p) => say(p.id)) }),
    check: (doc, holds) => pageDraftFaults(doc, holds as PageKindHolds),
  };
}
