// Making and editing things by hand (track MK; project file sse4/designs/SSE4-making-and-editing-design.md, accepted by
// Alex 29 Dec 2026). One way for every thing made of parts: a page, a mission plan, a card set. A draft in pencil,
// changed part by part, then one Save in ink. Everything here is data in, data out: the screens and Orac change a draft
// only through these, by the drive door's commands.
//
// A new kind of thing is a row in the kinds table (`MakeKind`) and a sheet of fields, never a new editor.
//
// Part ids are the draft's own and sit beside the document, never in it: some records refuse an unknown key, and some
// use `id` for something else.
import type { Json } from "./json.ts";
import type { FigureKind } from "./figures.ts";
import type { PackDoc } from "./physics.ts";
import { PACK_FORMAT } from "./pack-check.ts";
import { aboutOf } from "./pack-label.ts";
import { builtOnFor } from "./push-goes.ts";
import { OWN_RULES, ownDeclarations, type OwnRule } from "./own-tag-rules.ts";

/** Where things are made by hand: the Edit desk (the commands refuse elsewhere; a screen asks `shows(MAKING_ON, desk)`). */
export const MAKING_ON: { desks: readonly ["build"] } = { desks: ["build"] };

export type Doc = { [k: string]: Json };
export interface Choice { value: string; word: string }

/** One field of a sheet. `at` is where it sits, dotted ("opens.screen"); "" is the item itself (a step that is a sentence). */
export type FieldRow = {
  at: string;
  word: string;
  /** May be left empty; empty takes the key away. */
  optional?: true;
  /** What the app fills in while it is empty, and where that comes from ("worked out", "our guess"). */
  decides?: (part: Json, doc: Doc) => { value: Json; mark: string } | null;
  /** Few people change it: drawn folded away under "More". */
  more?: true;
  /** For a field kept in more than one shape: how it is read, and what the whole part becomes when it is written.
   * `within` is the part an item sits in (a date counted from its step's first day). */
  read?: (part: Json, within?: Json) => Json | undefined;
  write?: (part: Json, value: Json | undefined, within?: Json) => Json;
} & (
  | { kind: "words"; most?: number; long?: true }
  /** Kept in `unit`; with no `figure` it is a plain count. */
  | { kind: "figure"; figure?: FigureKind; unit?: string; unit_word?: string; least?: number; most?: number }
  /** Kept as year-month-day. */
  | { kind: "date" }
  /** One of what exists: `options` reads it from the document and what the pack holds. */
  | { kind: "pick"; options: (doc: Doc, holds: unknown) => readonly Choice[] }
  | { kind: "choice"; choices: readonly Choice[] }
  | { kind: "tick" }
);

/** One kind of part. `sheet` is its fields; `items` is its one nested list, if it has one. */
export interface MadePart {
  kind: string;
  word: string;
  blank: () => Json;
  sheet: readonly FieldRow[];
  summary: (part: Json, doc: Doc) => string;
  items?: { at: string; word: string; most?: number; blank: () => Json; sheet: readonly FieldRow[]; summary: (item: Json) => string };
}

/** Broken would not load or draw, and stops Save; warned saves. Positions count from 0: [part] or [part, item]. */
export interface Fault { level: "broken" | "warned"; words: string; at?: readonly number[]; field?: string }

export interface MakeKind {
  id: string;
  /** What people call it ("page"). */
  word: string;
  /** Where a pack keeps it: `provides.other.<key>`, a list. */
  key: string;
  blank: () => Doc;
  /** Where its name is ("title"). Its id is always `id`. */
  name_at: string;
  sheet: readonly FieldRow[];
  parts: { at: string; word: string; most?: number; /** The part's key that says its kind; absent, all are the first kind. */ kind_at?: string; kinds: readonly MadePart[] };
  check: (doc: Doc, holds: unknown) => Fault[];
  /** Puts a document in order as a draft opens and after each change (`was` is it before): ids that parts name each
   * other by, one list where the record has two. It never adds or takes away a part. */
  settle?: (doc: Doc, was?: Doc) => Doc;
  /** The record a draft is saved as, where that is not the draft's document itself. */
  kept?: (doc: Doc) => Doc;
  /** What its picks and check read of the packs in the campaign. */
  holds?: (packs: readonly PackDoc[]) => unknown;
  /** The screen that shows it. */
  screen: string;
}

/** A thing being made or changed, in pencil. */
export interface Draft {
  kind: string;
  doc: Doc;
  /** The parts' ids in order, and each part's items' ids. */
  parts: { id: string; items: string[] }[];
  /** The next id to give. */
  next: number;
  /** The thing it was started from, `pack/id`. */
  from?: string;
  /** Changing one already saved. */
  saved?: true;
}

export type Changed = { ok: true; draft: Draft; part?: string } | { ok: false; why: string };
const no = (why: string): Changed => ({ ok: false, why });
const isDoc = (x: unknown): x is Doc => !!x && typeof x === "object" && !Array.isArray(x);
const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

export const draftKey = (d: Draft): string => `${d.kind}/${String(d.doc.id)}`;
export const draftName = (k: MakeKind, doc: Doc): string => String(getAt(doc, k.name_at) ?? "").trim() || `Untitled ${k.word}`;

/** What is at a dotted place, or undefined. */
export function getAt(x: Json | undefined, at: string): Json | undefined {
  if (!at) return x;
  let v: unknown = x;
  for (const k of at.split(".")) {
    if (!v || typeof v !== "object" || !Object.hasOwn(v, k)) return undefined;
    v = (v as Record<string, unknown>)[k];
  }
  return v as Json;
}

/** `x` with `value` at a dotted place; undefined takes it away, with any object left empty by that. Null when there is no such place. */
export function setAt(x: Json, at: string, value: Json | undefined): Json | null {
  if (!at) return value === undefined ? null : value;
  const [k, ...rest] = at.split(".") as [string, ...string[]];
  if (k === "__proto__") return null;
  if (Array.isArray(x)) {
    const i = Number(k);
    if (!/^\d+$/.test(k) || i > x.length || (value === undefined && !rest.length)) return null;
    const v = rest.length ? setAt(x[i] ?? {}, rest.join("."), value) : value!;
    return v === null ? null : [...x.slice(0, i), v, ...x.slice(i + 1)];
  }
  if (!isDoc(x)) return null;
  const { [k]: old, ...others } = x;
  if (!rest.length && value === undefined) return others;
  const v = rest.length ? setAt(old ?? {}, rest.join("."), value) : value!;
  if (v === null) return null;
  if (value === undefined && isDoc(v) && !Object.keys(v).length) return others;
  // In its old place, so a change to one word is one word in the file.
  return k in x ? { ...x, [k]: v } : { ...others, [k]: v };
}

const listAt = (x: Json | undefined, at: string): Json[] => {
  const v = getAt(x, at);
  return Array.isArray(v) ? v : [];
};
export const draftParts = (k: MakeKind, doc: Doc): Json[] => listAt(doc, k.parts.at);

export function partKind(k: MakeKind, part: Json): MadePart | undefined {
  const at = k.parts.kind_at;
  return at ? k.parts.kinds.find((x) => x.kind === getAt(part, at)) : k.parts.kinds[0];
}

/** A draft of a document: every part and item gets an id. */
export function pencilOf(k: MakeKind, doc: Doc, more: Pick<Draft, "from" | "saved"> = {}): Draft {
  let next = 1;
  const id = () => `p${next++}`;
  doc = k.settle ? k.settle(copy(doc)) : doc;
  const parts = draftParts(k, doc).map((p) => {
    const items = partKind(k, p)?.items;
    return { id: id(), items: items ? listAt(p, items.at).map(id) : [] };
  });
  return { kind: k.id, doc: copy(doc), parts, next, ...more };
}

/** The drafts a campaign file holds, those this app can read: a kind it has, a document, and an id for every part. */
export function draftsFrom(x: unknown, kinds: readonly MakeKind[]): Draft[] {
  return (Array.isArray(x) ? x : []).flatMap((v: unknown): Draft[] => {
    if (!isDoc(v) || !isDoc(v.doc) || typeof v.doc.id !== "string") return [];
    const k = kinds.find((y) => y.id === v.kind);
    return k ? [pencilOf(k, v.doc, { ...(typeof v.from === "string" ? { from: v.from } : {}), ...(v.saved === true ? { saved: true as const } : {}) })] : [];
  });
}

/** A name no other thing of this kind has: `page-1`, `page-2`. */
export function freeId(k: MakeKind, taken: Iterable<string>): string {
  const t = new Set(taken);
  for (let n = 1; ; n++) if (!t.has(`${k.id}-${n}`)) return `${k.id}-${n}`;
}

/** Where a part id is: `p3` a part, `p3/p7` an item in it. */
function find(d: Draft, id: string): { part: number; item?: number } | null {
  const [a, b, more] = id.split("/");
  const part = d.parts.findIndex((p) => p.id === a);
  if (part < 0 || more !== undefined) return null;
  if (b === undefined) return { part };
  const item = d.parts[part]!.items.indexOf(b);
  return item < 0 ? null : { part, item };
}

/** The part or item an id names, its sheet, and its place in the document. */
export function lookUp(k: MakeKind, d: Draft, id: string): { value: Json; sheet: readonly FieldRow[]; path: string; kind: MadePart; within?: Json } | null {
  const f = find(d, id);
  if (!f) return null;
  const part = draftParts(k, d.doc)[f.part];
  const kind = part === undefined ? undefined : partKind(k, part);
  if (part === undefined || !kind) return null;
  const path = `${k.parts.at}.${f.part}`;
  if (f.item === undefined) return { value: part, sheet: kind.sheet, path, kind };
  if (!kind.items) return null;
  const at = `${kind.items.at}.${f.item}`;
  const value = getAt(part, at);
  return value === undefined ? null : { value, sheet: kind.items.sheet, path: `${path}.${at}`, kind, within: part };
}

/** Why a value does not fit its field's type, or null. What it says is the kind's own check's business. */
function unfit(row: FieldRow, v: Json): string | null {
  switch (row.kind) {
    case "figure":
      if (typeof v !== "number" || !Number.isFinite(v)) return `${row.word} is a number`;
      return row.least !== undefined && v < row.least ? `${row.word} is at least ${row.least}` : row.most !== undefined && v > row.most ? `${row.word} is at most ${row.most}` : null;
    case "tick":
      return typeof v === "boolean" ? null : `${row.word} is yes or no`;
    case "choice":
      return row.choices.some((c) => c.value === v) ? null : `${row.word} is one of ${row.choices.map((c) => c.value).join(", ")}`;
    case "date":
      return typeof v === "string" && /^-?\d{4,}-\d\d-\d\d$/.test(v) ? null : `${row.word} is written year-month-day`;
    default:
      return typeof v === "string" ? null : `${row.word} is words`;
  }
}

/** Change one field of the thing (`part` null), a part or an item. `value` undefined clears it, or lets the app decide. */
export function setField(k: MakeKind, d: Draft, part: string | null, field: string, value: Json | undefined): Changed {
  const on = part === null ? { value: d.doc as Json, sheet: k.sheet, path: "" } : lookUp(k, d, part);
  if (!on) return no(`There is no part ${part}`);
  // A sheet's field, or a cell inside a part drawn its own way (a table's rows.2.1).
  const row = on.sheet.find((r) => r.at === field);
  if (row && value !== undefined) {
    const why = unfit(row, value);
    if (why) return no(why);
  }
  if (!row) {
    const [head, ...cell] = field.split(".");
    const nested = part === null ? k.parts.at : "kind" in on ? on.kind.items?.at : undefined;
    const names = part !== null && k.parts.kind_at === field;
    if (!cell.length || getAt(on.value, head!) === undefined || !Array.isArray(getAt(on.value, head!)) || head === nested || names) return no(`It has no field called ${field}`);
    if (value === undefined || typeof value === "object") return no(`${field} is words, a number or yes or no`);
  }
  const next = row?.write ? row.write(on.value, value, "within" in on ? on.within : undefined) : setAt(on.value, field, value === undefined && row && !row.optional && !row.decides ? (row.kind === "words" || row.kind === "pick" ? "" : undefined) : value);
  if (next === null) return no(`It has no field called ${field}`);
  const doc = on.path ? setAt(d.doc, on.path, next) : next;
  return isDoc(doc) ? { ok: true, draft: { ...d, doc } } : no(`It has no field called ${field}`);
}

/** The list a part id's neighbours are in, and how to put a changed one back. */
function listOf(k: MakeKind, d: Draft, inside: number | null): { at: string; items: Json[]; ids: string[]; put: (items: Json[], ids: string[]) => Draft } | null {
  const parts = draftParts(k, d.doc);
  if (inside === null)
    return {
      at: k.parts.at,
      items: parts,
      ids: d.parts.map((p) => p.id),
      put: (items, ids) => ({ ...d, doc: setAt(d.doc, k.parts.at, items) as Doc, parts: ids.map((id) => d.parts.find((p) => p.id === id) ?? { id, items: [] }) }),
    };
  const items = partKind(k, parts[inside]!)?.items;
  if (!items) return null;
  const at = `${k.parts.at}.${inside}.${items.at}`;
  return { at, items: listAt(d.doc, at), ids: d.parts[inside]!.items, put: (list, ids) => ({ ...d, doc: setAt(d.doc, at, list) as Doc, parts: d.parts.map((p, i) => (i === inside ? { ...p, items: ids } : p)) }) };
}

/** Add a part of a kind, or an item inside a part (`inside`), after another or at the end. */
export function addPart(k: MakeKind, d: Draft, o: { kind?: string; inside?: string; after?: string }): Changed {
  const host = o.inside === undefined ? null : find(d, o.inside);
  if (o.inside !== undefined && (!host || host.item !== undefined)) return no(`There is no part ${o.inside}`);
  const list = listOf(k, d, host ? host.part : null);
  if (!list) return no("That part holds no list");
  const nested = host ? partKind(k, draftParts(k, d.doc)[host.part]!)!.items! : null;
  const kind = nested ? null : o.kind === undefined ? k.parts.kinds[0] : k.parts.kinds.find((x) => x.kind === o.kind);
  if (!nested && !kind) return no(`A ${k.word} has no part called ${o.kind}`);
  const [most, word] = nested ? [nested.most, nested.word] : [k.parts.most, k.parts.word];
  if (most !== undefined && list.items.length >= most) return no(`At most ${most}: ${word}`);
  let i = list.ids.length;
  if (o.after !== undefined) {
    i = list.ids.indexOf(o.after.split("/").pop()!) + 1;
    if (!i) return no(`There is no part ${o.after}`);
  }
  let next = d.next;
  const id = `p${next++}`;
  const value = (nested ?? kind)!.blank();
  const out = list.put([...list.items.slice(0, i), value, ...list.items.slice(i)], [...list.ids.slice(0, i), id, ...list.ids.slice(i)]);
  // A new part may come with items in it already (a list starts with one empty line).
  if (kind?.items) {
    const ids = listAt(value, kind.items.at).map(() => `p${next++}`);
    out.parts = out.parts.map((p) => (p.id === id ? { id, items: ids } : p));
  }
  return { ok: true, draft: { ...out, next }, part: o.inside === undefined ? id : `${o.inside}/${id}` };
}

/** Move a part or an item among its neighbours. */
export function movePart(k: MakeKind, d: Draft, id: string, by: number): Changed {
  const f = find(d, id);
  const list = f && listOf(k, d, f.item === undefined ? null : f.part);
  if (!f || !list) return no(`There is no part ${id}`);
  const i = f.item ?? f.part;
  const to = i + by;
  if (!Number.isInteger(by) || by === 0 || to < 0 || to >= list.items.length) return no(by < 0 ? "It is first already" : "It is last already");
  const shift = <T>(xs: readonly T[]) => {
    const out = [...xs];
    out.splice(to, 0, ...out.splice(i, 1));
    return out;
  };
  return { ok: true, draft: list.put(shift(list.items), shift(list.ids)), part: id };
}

export function removePart(k: MakeKind, d: Draft, id: string): Changed {
  const f = find(d, id);
  const list = f && listOf(k, d, f.item === undefined ? null : f.part);
  if (!f || !list) return no(`There is no part ${id}`);
  const i = f.item ?? f.part;
  return { ok: true, draft: list.put(list.items.filter((_, n) => n !== i), list.ids.filter((_, n) => n !== i)) };
}

/** One row of the parts list, as the screen draws it. */
export interface MadeRow { id: string; kind: string; word: string; summary: string; faults: MadeFault[] }
export interface MadeFault { level: Fault["level"]; words: string; part?: string; field?: string }

/** Every fault of a draft, with the id of the part it is on. */
export function draftFaults(k: MakeKind, d: Draft, holds: unknown): MadeFault[] {
  return k.check(d.doc, holds).map(({ level, words, at, field }) => {
    const p = at?.length ? d.parts[at[0]!] : undefined;
    const item = p && at![1] !== undefined ? p.items[at![1]] : undefined;
    return { level, words, ...(p ? { part: item ? `${p.id}/${item}` : p.id } : {}), ...(field !== undefined ? { field } : {}) };
  });
}

export function partRows(k: MakeKind, d: Draft, faults: readonly MadeFault[]): MadeRow[] {
  return draftParts(k, d.doc).map((p, i) => {
    const kind = partKind(k, p);
    const id = d.parts[i]!.id;
    return { id, kind: kind?.kind ?? "", word: kind?.word ?? "Not known here", summary: kind?.summary(p, d.doc) ?? "", faults: faults.filter((f) => f.part === id || f.part?.startsWith(`${id}/`)) };
  });
}

export function itemRows(k: MakeKind, d: Draft, part: string, faults: readonly MadeFault[]): MadeRow[] {
  const on = lookUp(k, d, part);
  const items = on?.kind.items;
  const ids = d.parts.find((p) => p.id === part)?.items ?? [];
  if (!on || !items) return [];
  return listAt(on.value, items.at).map((x, i) => ({ id: `${part}/${ids[i]}`, kind: "", word: "", summary: items.summary(x), faults: faults.filter((f) => f.part === `${part}/${ids[i]}`) }));
}

// --- Saved things: the campaign's own pack ------------------------------------------------------------------------

/**
 * The pack a campaign keeps its hand-made things in, under the same keys any pack uses, so every reader finds them.
 * Not `local.c-<campaign>`: that is the campaign's physics, held apart from the packs readers look through.
 */
export const YOURS_PACK = "campaign.yours";
/** The undo stack's field for a saved thing: before and after hold `{at, doc}`, or null where it was not there. */
export const YOURS = "yours";
export interface Kept { at: number; doc: Doc }

const otherOf = (p: PackDoc | undefined): Record<string, unknown> => (p?.provides as { other?: Record<string, unknown> } | undefined)?.other ?? {};
export const yoursIn = (added: readonly PackDoc[], key: string): Doc[] => {
  const v = otherOf(added.find((p) => p.id === YOURS_PACK))[key];
  return Array.isArray(v) ? v.filter(isDoc) : [];
};
export function keptAt(added: readonly PackDoc[], key: string, id: string): Kept | null {
  const at = yoursIn(added, key).findIndex((x) => x.id === id);
  return at < 0 ? null : { at, doc: yoursIn(added, key)[at]! };
}

/**
 * The added packs with one thing put at a place in its list, or taken out (null). `from` is the pack it was started
 * from, credited in `about.built_on` as any copy is (PS6), so publishing keeps that pack's licence.
 */
export function withYours(added: readonly PackDoc[], key: string, id: string, kept: Kept | null, from?: PackDoc): PackDoc[] {
  const mine = added.find((p) => p.id === YOURS_PACK);
  const list = yoursIn(added, key).filter((x) => x.id !== id);
  if (kept) list.splice(kept.at, 0, copy(kept.doc));
  const { [key]: _, ...others } = otherOf(mine);
  const other: Record<string, unknown> = { ...others, ...(list.length ? { [key]: list } : {}) };
  // An automatic tag is a rule and its tag's declaration: the second is written from the first, so one Undo is both.
  if (key === OWN_RULES) {
    const says = ownDeclarations(list as unknown as OwnRule[]);
    if (says) other.tags = says;
    else delete other.tags;
  }
  const rest = added.filter((p) => p.id !== YOURS_PACK);
  if (!Object.keys(other).length) return rest;
  const [a = 0, b = 0, c = 0] = (mine?.version ?? "0.0.0").split(".").map(Number);
  const had = mine ? (aboutOf(mine).built_on ?? []) : [];
  const about = from && aboutOf(from);
  const built_on = from && from.id !== YOURS_PACK ? builtOnFor({ pack: from.id, version: from.version, ...(about?.maker ? { maker: about.maker.name } : {}), licence: from.licence, built_on: about?.built_on ?? [] }, had) : had;
  const pack = {
    format: PACK_FORMAT, id: YOURS_PACK, version: `${a}.${b}.${c + 1}`, kind: ["universe"], kernel_range: "^0.1", licence: mine?.licence ?? "CC-BY-4.0",
    about: { title: "Yours", summary: "Made by hand in this campaign.", ...(built_on.length ? { built_on } : {}) },
    provides: { other },
  } as unknown as PackDoc;
  // In its old place, so what it lies over does not change.
  return mine ? added.map((p) => (p.id === YOURS_PACK ? pack : p)) : [...rest, pack];
}

/** A thing in any pack of the campaign, by `pack/id`, or by its id alone (the topmost). */
export function findThing(packs: readonly PackDoc[], k: MakeKind, name: string): { pack: PackDoc; doc: Doc } | null {
  for (const pack of [...packs].reverse())
    for (const x of Array.isArray(otherOf(pack)[k.key]) ? (otherOf(pack)[k.key] as unknown[]) : [])
      if (isDoc(x) && (x.id === name || `${pack.id}/${String(x.id)}` === name)) return { pack, doc: x };
  return null;
}
