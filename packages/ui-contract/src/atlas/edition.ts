// Atlas editions (track AT, atlas design sections 1, 11 and 12): a data document that says how the Atlas reads and
// looks. It chooses words, order, look, gaps, letterhead and where sources go. It never states a fact, never changes a
// figure's precision and never shows anything the audience's scene does not hold: the page builder (page.ts) is the
// only thing that turns a scene into blocks, and an edition only steers it.
import survey from "./editions/survey.edition.json" with { type: "json" };
import guide from "./editions/guide.edition.json" with { type: "json" };
import company from "./editions/company.edition.json" with { type: "json" };
import scientific from "./editions/scientific.edition.json" with { type: "json" };
import estate from "./editions/estate.edition.json" with { type: "json" };

export const EDITION_SCHEMA = "sse.edition/1";

/** The kinds of page the Atlas has (design section 4.3). */
export type PageKind = "sector" | "system" | "star" | "world" | "moon" | "station" | "other";
export const PAGE_KINDS: readonly PageKind[] = ["sector", "system", "star", "world", "moon", "station", "other"];

/** How a line the template has, and the audience has not learnt, is shown (design section 5). */
export type GapStyle = "plain" | "voice" | "bar" | "omit";
export const GAP_STYLES: readonly GapStyle[] = ["plain", "voice", "bar", "omit"];

export type PlateStyle = "chart" | "true" | "wireframe" | "none";
export type SourcesStyle = "endnotes" | "section" | "off";

/** A table of the subject's children (the worlds of a system, the moons of a world): one column per line. */
export interface TemplateTable {
  /** Column headings, as label keys. */
  columns: string[];
  /** One fact field per column. */
  lines: string[];
  /** Lists only children with these kinds of page (a world's moons, not its rings); absent, every child. */
  kinds?: PageKind[];
  /** Left out with fewer rows than this (one star needs no table of stars). */
  at_least?: number;
}

/** One section of a page: a key (its title is the voice's label for it) and what it holds. */
export interface TemplateSection {
  key: string;
  /** What the section is: facts rows (the default), prose, a plate, a table of children, or the story lines heard. */
  block?: "facts" | "prose" | "plate" | "table" | "story";
  /** Fact fields: rows for `facts`, the facts spoken for `prose`. */
  lines?: string[];
  table?: TemplateTable;
  /**
   * Which of its lines (or table columns) are printed only when this audience knows them, and otherwise left out with
   * no gap: what most things do not have, or a table is rarely told. Said by the template, so a missing line tells a
   * reader nothing about whether there is a value.
   */
  when_known?: string[];
}

export interface EditionVoice {
  /** New words for section titles, column headings and line labels (`line.<field>`), by key. */
  labels?: Record<string, string>;
  /** The words for a gap in `plain` and `voice` gap styles. */
  gap?: string;
  /** The words for a gap in a table cell. */
  gap_short?: string;
}

export interface EditionDoc {
  schema: typeof EDITION_SCHEMA;
  id: string;
  name: string;
  description: string;
  /** The edition this one starts from; everything not stated comes from it. */
  extends?: string;
  /** A look (player theme) id; its print tokens are used on paper. */
  look?: string;
  /** The vocabulary layer whose words and sentences the page reads with ("plain", "guide"); `voice.labels` go on top. */
  vocab?: string;
  plates?: PlateStyle;
  voice?: EditionVoice;
  gaps?: GapStyle;
  letterhead?: { use: "brand" | "masthead" | "none"; lines?: string[]; stamp?: string };
  sources?: SourcesStyle;
  margin?: { sets: string[]; max?: number; signature?: string };
  templates?: Partial<Record<PageKind, TemplateSection[]>>;
  /** Lines added to the end of sections it already has, by page kind and section key; always `when_known`. */
  adds?: Partial<Record<PageKind, Record<string, string[]>>>;
  /** The order of the sections it already has, by page kind: those named come first, in this order, then the rest. */
  order?: Partial<Record<PageKind, string[]>>;
  /** Section headings are numbered in order as printed, so a section that is not there leaves no hole. */
  numbered?: boolean;
  print?: { running_head?: string; footer?: string; save_ink_look?: string };
  /** A cover shown once each time the edition is opened (14A note 4): big words, a title line, a strap line, a publisher. Words only. */
  cover?: EditionCover;
  /** The edition is a device, not paper: its case's words and its hardware keys (14A note 4). Drawn by the look. */
  device?: EditionDevice;
  /** A verdict stamp read off real facts (design 6.5): the first rule met wins. */
  verdict?: import("./voice.ts").VoiceTable;
  /** A subtitle phrase read off real facts ("the damp one"). */
  subtitles?: import("./voice.ts").VoiceTable;
}

export interface EditionCover {
  big?: string;
  /** `{place}` is the book's place. */
  title?: string;
  strap?: string;
  publisher?: string;
}

export interface EditionDevice {
  /** The maker's line on the case. */
  label?: string;
  /** The status line on the case (battery and the like). */
  status?: string;
  /** Hardware keys under the screen: Home (the cover), Back, Next, Print. */
  keys?: boolean;
  /** How a page changes on the screen: a stepped wipe (cheap electronics), or a plain change. */
  change?: "wipe" | "plain";
  /** One-liners in strips at the top and bottom of the screen, from the edition's margin sets by the page's use. */
  banners?: "top" | "bottom" | "both";
}

/** An edition with its `extends` chain applied: every field the page builder reads is present. */
export interface Edition {
  id: string;
  name: string;
  description: string;
  /** The chain this edition was made from, itself first. */
  chain: string[];
  look: string;
  vocab: string;
  plates: PlateStyle;
  gaps: GapStyle;
  sources: SourcesStyle;
  voice: { labels: Record<string, string>; gap: string; gap_short: string };
  letterhead: { use: "brand" | "masthead" | "none"; lines: string[]; stamp?: string };
  margin: { sets: string[]; max: number; signature: string } | null;
  templates: Record<PageKind, TemplateSection[]>;
  numbered: boolean;
  print: { running_head?: string; footer?: string; save_ink_look?: string };
  cover: EditionCover | null;
  device: EditionDevice | null;
  verdict: import("./voice.ts").VoiceTable | null;
  subtitles: import("./voice.ts").VoiceTable | null;
}

/** The editions shipped with the base Atlas. */
export const SURVEY_EDITION = survey as unknown as EditionDoc;
export const GUIDE_EDITION = guide as unknown as EditionDoc;
export const COMPANY_EDITION = company as unknown as EditionDoc;
export const SCIENTIFIC_EDITION = scientific as unknown as EditionDoc;
export const ESTATE_EDITION = estate as unknown as EditionDoc;
export const SHIPPED_EDITIONS: readonly EditionDoc[] = [SURVEY_EDITION, GUIDE_EDITION, COMPANY_EDITION, SCIENTIFIC_EDITION, ESTATE_EDITION];
export const DEFAULT_EDITION = SURVEY_EDITION.id;

/** Why a document is not an edition by its shape alone, or null (loader check 1, before `extends` is followed). */
export function checkEditionShape(x: unknown): string | null {
  const d = x as EditionDoc;
  if (!d || typeof d !== "object") return "an edition is a JSON object";
  if (d.schema !== EDITION_SCHEMA) return `an edition's schema is "${EDITION_SCHEMA}"`;
  for (const k of ["id", "name", "description"] as const) if (typeof d[k] !== "string" || !d[k]) return `an edition needs a ${k}`;
  if (d.extends !== undefined && typeof d.extends !== "string") return "extends names one edition by its id";
  if (d.gaps !== undefined && !GAP_STYLES.includes(d.gaps)) return `gaps is one of ${GAP_STYLES.join(", ")}`;
  for (const [kind, secs] of Object.entries(d.templates ?? {})) {
    if (!PAGE_KINDS.includes(kind as PageKind)) return `there is no page kind "${kind}" (${PAGE_KINDS.join(", ")})`;
    if (!Array.isArray(secs)) return `the ${kind} template is a list of sections`;
    for (const s of secs) {
      if (!s || typeof s.key !== "string") return `a section of the ${kind} template has no key`;
      if (s.block === "table" && (!s.table || s.table.columns.length !== s.table.lines.length)) return `the ${s.key} table needs one column heading per line`;
    }
  }
  for (const [kind, adds] of Object.entries(d.adds ?? {})) {
    if (!PAGE_KINDS.includes(kind as PageKind)) return `there is no page kind "${kind}" (${PAGE_KINDS.join(", ")})`;
    for (const [key, lines] of Object.entries(adds ?? {})) if (!Array.isArray(lines)) return `what ${key} adds to the ${kind} page is a list of fields`;
  }
  return null;
}

/**
 * The edition `id` with its chain applied, from these documents (the shipped ones are always there). Throws with a
 * sentence when the id is unknown, a parent is missing, or the chain loops.
 */
export function resolveEdition(id: string, docs: readonly EditionDoc[] = []): Edition {
  const all = [...SHIPPED_EDITIONS, ...docs];
  const byId = (x: string) => {
    let hit: EditionDoc | undefined;
    for (const d of all) if (d.id === x) hit = d; // the last one given wins, so a pack may replace a shipped edition
    return hit;
  };
  const chain: EditionDoc[] = [];
  let at: string | undefined = id;
  while (at) {
    if (chain.some((c) => c.id === at)) throw new Error(`the edition ${id} extends itself through ${at}`);
    const d = byId(at);
    if (!d) throw new Error(chain.length ? `the edition ${chain[chain.length - 1]!.id} extends ${at}, which is not here` : `there is no edition ${at}`);
    const bad = checkEditionShape(d);
    if (bad) throw new Error(`${d.id}: ${bad}`);
    chain.push(d);
    at = d.extends ?? (d.id === SURVEY_EDITION.id ? undefined : SURVEY_EDITION.id);
  }
  const root = chain[chain.length - 1]!;
  const out: Edition = {
    id: chain[0]!.id,
    name: chain[0]!.name,
    description: chain[0]!.description,
    chain: chain.map((c) => c.id),
    look: root.look ?? "paper",
    vocab: root.vocab ?? "plain",
    plates: root.plates ?? "chart",
    gaps: root.gaps ?? "plain",
    sources: root.sources ?? "endnotes",
    voice: { labels: { ...(root.voice?.labels ?? {}) }, gap: root.voice?.gap ?? "not yet surveyed", gap_short: root.voice?.gap_short ?? "—" },
    letterhead: { use: root.letterhead?.use ?? "none", lines: [...(root.letterhead?.lines ?? [])], ...(root.letterhead?.stamp ? { stamp: root.letterhead.stamp } : {}) },
    margin: null,
    templates: Object.fromEntries(PAGE_KINDS.map((k) => [k, root.templates?.[k] ?? []])) as Record<PageKind, TemplateSection[]>,
    numbered: root.numbered ?? false,
    print: { ...(root.print ?? {}) },
    cover: root.cover ? { ...root.cover } : null,
    device: root.device ? { ...root.device } : null,
    verdict: root.verdict ?? null,
    subtitles: root.subtitles ?? null,
  };
  // From the root's child up to the edition itself, each layer overrides what it states.
  for (const d of chain.slice(0, -1).reverse()) {
    if (d.look) out.look = d.look;
    if (d.vocab) out.vocab = d.vocab;
    if (d.plates) out.plates = d.plates;
    if (d.gaps) out.gaps = d.gaps;
    if (d.sources) out.sources = d.sources;
    if (d.voice?.labels) out.voice.labels = { ...out.voice.labels, ...d.voice.labels };
    if (d.voice?.gap) out.voice.gap = d.voice.gap;
    if (d.voice?.gap_short) out.voice.gap_short = d.voice.gap_short;
    if (d.letterhead) out.letterhead = { use: d.letterhead.use, lines: [...(d.letterhead.lines ?? out.letterhead.lines)], ...(d.letterhead.stamp ?? out.letterhead.stamp ? { stamp: d.letterhead.stamp ?? out.letterhead.stamp } : {}) };
    for (const k of PAGE_KINDS) if (d.templates?.[k]) out.templates[k] = d.templates[k]!;
    for (const k of PAGE_KINDS) {
      const adds = d.adds?.[k];
      if (adds) out.templates[k] = out.templates[k].map((s) => (adds[s.key] ? { ...s, lines: [...(s.lines ?? []), ...adds[s.key]!], when_known: [...(s.when_known ?? []), ...adds[s.key]!] } : s));
    }
    for (const k of PAGE_KINDS) {
      const order = d.order?.[k];
      const at = (s: TemplateSection) => (order!.includes(s.key) ? order!.indexOf(s.key) : order!.length);
      if (order) out.templates[k] = [...out.templates[k]].sort((a, b) => at(a) - at(b));
    }
    if (d.numbered !== undefined) out.numbered = d.numbered;
    if (d.print) out.print = { ...out.print, ...d.print };
    if (d.cover) out.cover = { ...(out.cover ?? {}), ...d.cover };
    if (d.device) out.device = { ...(out.device ?? {}), ...d.device };
    if (d.verdict) out.verdict = d.verdict;
    if (d.subtitles) out.subtitles = d.subtitles;
  }
  for (const d of [...chain].reverse()) {
    if (d.margin) out.margin = { sets: [...d.margin.sets], max: d.margin.max ?? 2, signature: d.margin.signature ?? out.margin?.signature ?? "" };
  }
  return out;
}

/** The edition's word for a key, or the fallback. */
export function editionWord(ed: Edition, key: string, fallback: string): string {
  return ed.voice.labels[key] ?? fallback;
}
