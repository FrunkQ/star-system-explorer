// CT3 (handover/design/SSE4-chain-triggers-design.md sections 6.5 and 6.6): a start condition as rows a person fills
// in. The condition itself is the kernel's one language (`sse_core::predicate`); this only reads and writes the flat
// kind (all of these, or any of these). A condition with groups inside groups is kept as it is and said in words.
import { FACTS, factRow, type FactRow } from "../../contracts/src/generated/facts.ts";
import { readFact, sayFact } from "./figures.ts";

export type ConditionOp = "above" | "below" | "min" | "max" | "is" | "not" | "known" | "unknown";

/** One row: a fact, class or tag, what is asked of it, and the value as typed. */
export interface ConditionRow {
  field: string;
  op: ConditionOp;
  value: string;
}
export interface ConditionForm {
  /** All of the rows, or any of them. */
  join: "all" | "any";
  rows: ConditionRow[];
}

/** The two labels a condition may read beside facts. */
export const CLASS_FIELD = "class";
export const TAG_FIELD = "tag";

const NUMBER_OPS = [["above", "is above"], ["below", "is below"], ["min", "is at least"], ["max", "is at most"], ["known", "is known"], ["unknown", "is not known"]] as const;
const FLAG_OPS = [["is", "is true"], ["not", "is not true"]] as const;
const WORD_OPS = [["is", "is"], ["not", "is not"], ["known", "is known"], ["unknown", "is not known"]] as const;
const LABEL_OPS = [["is", "is"], ["not", "is not"]] as const;

const bare = (field: string): string => field.replace(/^parent\./, "");
const shapeOf = (field: string): FactRow["shape"] | "label" | undefined => (field === CLASS_FIELD || field === TAG_FIELD ? "label" : factRow(bare(field))?.shape);

/** What can be asked of a fact, with its words. */
export function conditionOps(field: string): readonly (readonly [ConditionOp, string])[] {
  const s = shapeOf(field);
  return s === "label" ? LABEL_OPS : s === "number" ? NUMBER_OPS : s === "flag" ? FLAG_OPS : WORD_OPS;
}

/** Whether a row takes a value beside the question. */
export const takesValue = (r: Pick<ConditionRow, "field" | "op">): boolean => r.op !== "known" && r.op !== "unknown" && shapeOf(r.field) !== "flag";

export interface ConditionField {
  id: string;
  words: string;
}

/** One of a family in words: "share of o2 in the air". */
const familyWords = (id: string, f: FactRow): string => {
  const one = id.split(".").pop();
  return id.startsWith("atmosphere.composition.") ? `share of ${one} in the air` : `${one}: ${f.describes}`;
};

/** What `field` is, in words; undefined for one no condition may read. */
export function conditionWords(field: string): string | undefined {
  const own = conditionFields([bare(field)]).find((f) => f.id === bare(field))?.words;
  return own && field !== bare(field) ? `what it circles: ${own}` : own;
}

/**
 * What a condition may read, in the order people reach for it: the states a world is in or not, its class and tags,
 * then its numbers and the rest. `seen` are the facts the things in view have, for the families (one name for each gas).
 */
export function conditionFields(seen: readonly string[] = []): ConditionField[] {
  const rows = Object.entries(FACTS) as [string, FactRow][];
  const open = rows.filter(([, f]) => f.stability !== "internal" && f.stability !== "deprecated");
  const flags = open.filter(([, f]) => f.shape === "flag");
  const first = ["spin.star_locked", "spin.host_locked", "surface.present", "surface.has_sea", "field.present"];
  const at = (id: string) => (first.includes(id) ? first.indexOf(id) : first.length);
  const family = seen.flatMap((id): ConditionField[] => {
    const f = id in FACTS ? undefined : factRow(id);
    return f && f.shape === "number" && f.stability !== "internal" ? [{ id, words: familyWords(id, f) }] : [];
  });
  const say = ([id, f]: [string, FactRow]): ConditionField => ({ id, words: f.describes });
  return [
    ...flags.sort((a, b) => at(a[0]) - at(b[0])).map(say),
    { id: CLASS_FIELD, words: "what kind of world or star it is classed as" },
    { id: TAG_FIELD, words: "a tag it carries, one put on by hand too" },
    ...open.filter(([, f]) => f.shape === "number").map(say),
    ...[...new Map(family.map((f) => [f.id, f])).values()],
    ...open.filter(([, f]) => f.shape === "choice" || f.shape === "text").map(say),
  ];
}

/** Whether `field` is one a condition may read. */
export const isConditionField = (field: string): boolean => shapeOf(field) !== undefined;

/** The unit a bare number is taken in, for the end of the row ("kg"); empty for a plain number. */
export function conditionUnit(field: string): string {
  const u = factRow(bare(field))?.unit;
  return u && u !== "1" ? u : "";
}

type Json = Record<string, unknown>;

function numberIn(field: string, text: string): number | string {
  const t = text.trim();
  if (!t) return "say how much";
  const unit = factRow(bare(field))?.unit ?? "1";
  if (unit === "1") {
    const n = Number(t.replace(/%$/, "").replace(/,/g, ""));
    return Number.isFinite(n) && t !== "%" ? (t.endsWith("%") ? n / 100 : n) : `${t} is not a number`;
  }
  const n = Number(t.replace(/,/g, ""));
  if (Number.isFinite(n)) return n;
  const r = readFact({ field, value: 0, unit }, t);
  return r?.ok ? r.value : (r?.why ?? `${t} is not a number of ${unit}`);
}

/** One row as the kernel's condition, or why it is not one yet. */
function rowOut(r: ConditionRow): Json | string {
  const field = r.field.trim();
  if (!field) return "pick a fact";
  const shape = shapeOf(field);
  if (!shape) return `${field} is no fact a world has`;
  const not = (p: Json): Json => ({ if: "not", p });
  if (r.op === "known") return { if: "has", field };
  if (r.op === "unknown") return not({ if: "has", field });
  if (shape === "flag") return r.op === "not" ? not({ if: "is", field, value: true }) : { if: "is", field, value: true };
  const text = r.value.trim();
  if (shape === "number") {
    const n = numberIn(field, text);
    return typeof n === "string" ? `${field}: ${n}` : { if: "range", field, [r.op]: n };
  }
  if (!text) return `${field}: say what it should be`;
  const p: Json = shape === "label" ? { if: "tag", tag: field === CLASS_FIELD ? `class:${text.replace(/^class:/, "")}` : text } : { if: "is", field, value: text };
  return r.op === "not" ? not(p) : p;
}

/** The kernel's condition from the rows; no rows: none (it always starts). Or the first thing still to say. */
export function conditionOut(f: ConditionForm): { ok: true; when: Json | undefined } | { ok: false; why: string } {
  const of: Json[] = [];
  for (const r of f.rows) {
    const p = rowOut(r);
    if (typeof p === "string") return { ok: false, why: p };
    of.push(p);
  }
  return { ok: true, when: of.length === 0 ? undefined : of.length === 1 ? of[0] : { if: f.join, of } };
}

function valueWords(field: string, v: number): string {
  const unit = factRow(bare(field))?.unit;
  const said = unit && unit !== "1" ? sayFact({ field, value: v, unit, source: "catalogued" }, "") : null;
  // Only a reading that reads back to the same number is offered: editing one row must not move another.
  if (said) {
    const back = numberIn(field, said.text);
    if (back === v) return said.text;
  }
  return String(v);
}

function rowsIn(p: Json): ConditionRow[] | null {
  const field = String(p.field ?? "");
  switch (p.if) {
    case "has":
      return [{ field, op: "known", value: "" }];
    case "is":
      if (p.value === true) return [{ field, op: "is", value: "" }];
      if (p.value === false) return [{ field, op: "not", value: "" }];
      return typeof p.value === "string" ? [{ field, op: "is", value: p.value }] : null;
    case "tag": {
      const tag = String(p.tag);
      return [tag.startsWith("class:") ? { field: CLASS_FIELD, op: "is", value: tag.slice(6) } : { field: TAG_FIELD, op: "is", value: tag }];
    }
    case "range": {
      if (p.margin) return null;
      return (["above", "min", "below", "max"] as const).flatMap((op) => (typeof p[op] === "number" ? [{ field, op, value: valueWords(field, p[op]) }] : []));
    }
    case "not": {
      const inner = rowsIn(p.p as Json);
      const [r] = inner ?? [];
      if (inner?.length !== 1 || !r) return null;
      if (r.op === "known") return [{ ...r, op: "unknown" }];
      return r.op === "is" ? [{ ...r, op: "not" }] : null;
    }
    default:
      return null;
  }
}

/** The rows of a condition, or null where it has groups or questions the rows cannot hold. */
export function conditionIn(when: unknown): ConditionForm | null {
  if (when === undefined || when === null) return { join: "all", rows: [] };
  const p = when as Json;
  const group = p.if === "all" || p.if === "any" ? (p.if as "all" | "any") : null;
  const parts = group ? (p.of as Json[]).map(rowsIn) : [rowsIn(p)];
  if (parts.some((x) => !x || (group === "any" && x.length > 1))) return null;
  return { join: group ?? "all", rows: parts.flatMap((x) => x!) };
}

