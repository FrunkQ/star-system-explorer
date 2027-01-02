// Changing the physics by hand (track BE, block editing design sections 7 and 10). Everything a person drafts on the
// physics screen (a number changed, a factor added, a letter fed from a table, a flow edited) is items of one draft
// change set, `sse.changes/1`. Adopting it adds it to the campaign's ordered list of adopted sets, the record the
// campaign file keeps; the campaign pack is built from that list by the kernel (`try_changes`) and loaded, never
// saved a second time. Undo takes off the last set; Withdraw takes off any set (and the ones that use what it made,
// if the GM says so). Orac drafts the same sets. Nothing here re-bases a check: a check a set moves is shown, and
// adopted only when the GM says "that is what I mean" (a `departs` item, recorded on the pack's fudge list).
import type { ChangeItem } from "../../contracts/src/generated/ChangeItem.ts";
import type { ChangeSet } from "../../contracts/src/generated/ChangeSet.ts";
import type { BlockForm } from "../../contracts/src/generated/BlockForm.ts";
import type { Letter } from "../../contracts/src/generated/Letter.ts";
import type { NumberForm } from "../../contracts/src/generated/NumberForm.ts";
import type { TableForm } from "../../contracts/src/generated/TableForm.ts";
import type { ChangesTried, DeriveRef, IntentResult, ViewSession } from "./session.ts";
import type { ChangeRequest, PackDoc } from "./physics.ts";
import type { CheckMove } from "../../contracts/src/generated/CheckMove.ts";
import type { FlowEdit } from "../../contracts/src/generated/FlowEdit.ts";
import type { Workspace } from "./view.ts";
import type { Json } from "./json.ts";
import { campaignId } from "./campaign-id.ts";

export type { ChangeItem, ChangeSet, BlockForm, Letter, NumberForm, TableForm, CheckMove, FlowEdit };

/** The campaign's physics changes: the adopted sets in order (the record) and the one open draft. */
export interface PhysicsChanges {
  adopted: ChangeSet[];
  draft: ChangeSet | null;
}

/** The empty record. */
export const noChanges = (): PhysicsChanges => ({ adopted: [], draft: null });

/** The campaign's own pack id (`local.c-<campaign>`, design ruling of 7 Dec 2026). */
export const campaignPackId = (): string => `local.${campaignId().replace(/^(c-)?/, "c-")}`;

/**
 * The campaign's own pack before any set is built into it: what the kernel builds the sets into. The format and
 * kernel range follow the stack's own base pack.
 */
export function campaignShell(session: ViewSession): PackDoc {
  const base = session.stack().base;
  const top = base[base.length - 1];
  return {
    format: base[0]?.format ?? "sse.pack/2",
    id: campaignPackId(),
    version: "0.1.0",
    kind: ["physics"],
    kernel_range: top?.kernel_range ?? "^0.1",
    licence: "Apache-2.0",
  };
}

function changesOf(ws: Workspace): PhysicsChanges {
  if (!ws.changes) ws.changes = noChanges();
  return ws.changes;
}

/** The open draft, made empty if there is none. */
export function draftOf(ws: Workspace): ChangeSet {
  const c = changesOf(ws);
  if (!c.draft) c.draft = { format: "sse.changes/1", said: "", by: "gm", items: [] };
  return c.draft;
}

/** Put the draft's items (and its words, if given), replacing what was there. Empty items close the draft. */
export function setDraft(ws: Workspace, items: ChangeItem[], said?: string): void {
  const c = changesOf(ws);
  if (!items.length) {
    c.draft = null;
  } else {
    const d = draftOf(ws);
    c.draft = { ...d, items: [...items], said: said ?? d.said };
  }
  ws.notePhysics();
}

/** Take one item out of the draft. */
export function dropItem(ws: Workspace, index: number): void {
  const d = changesOf(ws).draft;
  if (!d) return;
  setDraft(ws, d.items.filter((_, i) => i !== index));
}

/** Throw the draft away. Nothing in force changes. */
export function discardDraft(ws: Workspace): void {
  changesOf(ws).draft = null;
  ws.notePhysics();
}

/** Inputs to preview with: the bench's own flow and values. */
export function previewInputs(ref: DeriveRef | null | undefined): Record<string, DeriveRef["inputs"]> | undefined {
  return ref ? { [ref.flow]: ref.inputs } : undefined;
}

/** Try the adopted sets and the draft: every set in words, the pack adopting would load, values before and after. */
export async function tryDraft(session: ViewSession, ws: Workspace, ref?: DeriveRef | null): Promise<{ ok: true; result: ChangesTried } | { ok: false; message: string }> {
  if (!session.tryChanges) return { ok: false, message: "this table cannot try physics changes" };
  const c = changesOf(ws);
  const inputs = previewInputs(ref);
  const ask = (draft: boolean) =>
    session.tryChanges!({
      adopted: c.adopted as never,
      ...(draft && c.draft?.items.length ? { draft: c.draft as never } : {}),
      campaign: campaignShell(session) as never,
      ...(inputs ? { inputs: inputs as never } : {}),
      ...(ref?.world ? { world: ref.world } : {}),
    });
  const all = await ask(true);
  // The kernel's values are before any set and after them all; the draft's effect is against the physics in force,
  // so with sets already adopted, "before" is what the adopted sets alone give.
  if (!all.ok || !c.adopted.length || !c.draft?.items.length || !inputs) return all;
  const now = await ask(false);
  if (!now.ok) return all;
  const values = all.result.values.map((f) => {
    const was = now.result.values.find((x) => x.flow === f.flow);
    return { ...f, values: f.values.map((v) => { const w = was?.values.find((x) => x.kind === v.kind); return w && w.after !== undefined ? { ...v, before: w.after } : v; }) };
  });
  return { ok: true, result: { ...all.result, values } };
}

/**
 * Build the campaign pack from `adopted` and load it, as one logged adoption. With no sets the campaign's physics
 * is the shipped physics again. Refused, in words, if any set no longer applies.
 */
export async function buildPhysics(session: ViewSession, adopted: readonly ChangeSet[]): Promise<IntentResult> {
  if (!adopted.length) return session.send({ kind: "adopt_physics", pack: null, requests: [] });
  if (!session.tryChanges) return { status: "refused", reason: "this table cannot build physics changes" };
  const r = await session.tryChanges({ adopted: adopted as never, campaign: campaignShell(session) as never });
  if (!r.ok) return { status: "refused", reason: r.message };
  const bad = r.result.sets.find((s) => !s.applies);
  if (bad) return { status: "refused", reason: `"${bad.said}" no longer applies: ${[...bad.problems.map((p) => p.says), ...bad.checks.map((c) => c.says)].join("; ")}` };
  const problems = r.result.problems ?? [];
  if (problems.length) return { status: "refused", reason: problems.map((p) => p.says).join("; ") };
  return session.send({ kind: "adopt_physics", pack: (r.result.pack ?? null) as Json | null, requests: [] });
}

/** Adopt the draft: it joins the adopted sets and the campaign pack is rebuilt, with one Undo. */
export async function adoptDraft(session: ViewSession, ws: Workspace, said?: string): Promise<IntentResult> {
  const c = changesOf(ws);
  const d = c.draft;
  if (!d?.items.length) return { status: "refused", reason: "the draft is empty" };
  const set: ChangeSet = { ...d, said: said?.trim() || d.said || setWords(d) };
  const res = await buildPhysics(session, [...c.adopted, set]);
  if (res.status === "applied") {
    c.adopted = [...c.adopted, set];
    c.draft = null;
    ws.notePhysics();
  }
  return res;
}

/** Adopt one ready set by itself (a figure Orac changed), leaving any open draft alone: it joins the adopted sets, with one Undo. */
export async function adoptSet(session: ViewSession, ws: Workspace, set: ChangeSet): Promise<IntentResult> {
  const c = changesOf(ws);
  const res = await buildPhysics(session, [...c.adopted, set]);
  if (res.status === "applied") {
    c.adopted = [...c.adopted, set];
    ws.notePhysics();
  }
  return res;
}

/** The ids each set makes (blocks, Numbers, Tables). */
function made(set: ChangeSet): string[] {
  return set.items.flatMap((it) => {
    if (!("make" in it)) return [];
    const id = it.form?.id ?? it.number?.id ?? it.table?.id ?? it.chain?.id ?? (it.doc as { id?: string } | undefined)?.id;
    return id ? [id] : [];
  });
}

/** Later sets that use something set `index` made (by id), so withdrawing it would leave them broken. */
export function dependantsOf(ws: Workspace, index: number): number[] {
  const c = changesOf(ws);
  const ids = made(c.adopted[index]!);
  if (!ids.length) return [];
  const out: number[] = [];
  const reached = new Set(ids);
  c.adopted.forEach((s, i) => {
    if (i <= index) return;
    const text = JSON.stringify(s.items);
    if ([...reached].some((id) => text.includes(`"${id}"`) || text.includes(`"${id}@`))) {
      out.push(i);
      for (const m of made(s)) reached.add(m);
    }
  });
  return out;
}

/** Take adopted set `index` off (and `alsoDependants`, the sets that use what it made). */
export async function withdrawSet(session: ViewSession, ws: Workspace, index: number, alsoDependants = true): Promise<IntentResult> {
  const c = changesOf(ws);
  const drop = new Set([index, ...(alsoDependants ? dependantsOf(ws, index) : [])]);
  const keep = c.adopted.filter((_, i) => !drop.has(i));
  const res = await buildPhysics(session, keep);
  if (res.status === "applied") {
    c.adopted = keep;
    ws.notePhysics();
  }
  return res;
}

/** Undo the last adopted set. */
export async function undoLastSet(session: ViewSession, ws: Workspace): Promise<IntentResult> {
  const c = changesOf(ws);
  if (!c.adopted.length) return { status: "refused", reason: "no physics change is adopted" };
  return withdrawSet(session, ws, c.adopted.length - 1, false);
}

/** Words for a set nobody named: its first item in words. */
export function setWords(set: ChangeSet): string {
  const first = set.items[0];
  if (!first) return "A change to the physics";
  if ("fill" in first) return `A new working for ${first.fill}`;
  if ("attach" in first) return `Changed what starts ${first.attach}`;
  if ("rows" in first) return `Changed the data sheet's ${first.rows}`;
  if ("make" in first && first.chain) return `Made chain ${first.chain.id}`;
  if ("make" in first) return `Made ${first.number?.name ?? first.form?.name ?? first.table?.id ?? "a block"}`;
  if ("flow" in first) return `Changed ${first.flow}`;
  if ("set" in first && first.value !== undefined) return set.items.length > 1 ? `Changed ${set.items.length} settings` : `Changed ${first.set}`;
  if ("set" in first) return `Changed what starts ${first.set}`;
  return "A change to the physics";
}

// ------------------------------------------------------------------ the three actions on a block

/** The box id a block's new working takes. */
export const workingId = (block: string): string => `local.${block.split(".").pop()!.replace(/_/g, "-")}`;

/** The draft's form for `block`'s new working, if it has one: the `make block` item a `fill` of the block points to. */
export function draftForm(ws: Workspace, block: string): BlockForm | null {
  const d = ws.changes?.draft;
  if (!d) return null;
  const fill = d.items.find((it): it is Extract<ChangeItem, { fill: string }> => "fill" in it && it.fill === block);
  const id = fill ? boxIdOf(fill.with) : null;
  const make = d.items.find((it): it is Extract<ChangeItem, { make: string }> => "make" in it && it.make === "block" && it.form?.id === id);
  return make?.form ?? null;
}

function boxIdOf(w: unknown): string | null {
  if (typeof w === "string") return w;
  if (w && typeof w === "object" && typeof (w as { box?: unknown }).box === "string") return (w as { box: string }).box;
  return null;
}

/**
 * Put `form` into the draft as `block`'s new working (one `make block` and one `fill`), keeping the draft's other
 * items; `extra` items (a Number or Table it reads) go before it, replacing items that make the same ids.
 */
export function draftWorking(ws: Workspace, block: string, form: BlockForm, extra: ChangeItem[] = []): void {
  const d = draftOf(ws);
  const replaced = new Set([form.id, ...extra.flatMap((x) => ("make" in x ? [x.number?.id ?? x.table?.id ?? x.form?.id].filter(Boolean) : []))] as string[]);
  const keep = d.items.filter((it) => {
    if ("fill" in it && it.fill === block) return false;
    if ("make" in it) {
      const id = it.form?.id ?? it.number?.id ?? it.table?.id;
      if (id && replaced.has(id)) return false;
    }
    return true;
  });
  const madeHere = keep.filter((it) => "make" in it);
  const rest = keep.filter((it) => !("make" in it));
  setDraft(ws, [...madeHere, ...extra, { make: "block", form } as ChangeItem, ...rest, { fill: block, with: { box: form.id } } as ChangeItem], d.said);
}

/** Take `block`'s new working (and the Numbers and Tables only it read) out of the draft. */
export function dropWorking(ws: Workspace, block: string): void {
  const d = ws.changes?.draft;
  if (!d) return;
  const form = draftForm(ws, block);
  const reads = new Set(Object.values(form?.letters ?? {}).flatMap((l) => (l.from.is === "made" ? [l.from.box] : [])));
  setDraft(
    ws,
    d.items.filter((it) => {
      if ("fill" in it && it.fill === block) return false;
      if ("make" in it) {
        const id = it.form?.id ?? it.number?.id ?? it.table?.id;
        if (id && (id === form?.id || reads.has(id))) return false;
      }
      return true;
    }),
  );
}

/**
 * The paper's worked example no longer gives the paper's answer once the formula or a letter's line changes: keep
 * each example's inputs, drop its outputs. The kernel fills in the rest from the form.
 */
export function keepExampleInputs(form: BlockForm): BlockForm {
  const outs = new Set(Object.keys(form.outputs));
  const ins = new Set(Object.entries(form.letters).filter(([, l]) => l.from.is === "input").map(([k]) => k));
  const examples = form.examples
    .map((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !outs.has(k) && ins.has(k))) as Record<string, number>)
    .filter((e) => Object.keys(e).length);
  return { ...form, examples: examples.length ? examples : form.examples };
}

/** The next free single letter for a new factor. */
export function freeLetter(form: BlockForm, prefer = "c"): string {
  const used = new Set([...Object.keys(form.letters), ...Object.keys(form.outputs)]);
  for (const l of [prefer, ..."cdhjkmnpquvwxyz".split("")]) if (!used.has(l)) return l;
  let i = 1;
  while (used.has(`c${i}`)) i++;
  return `c${i}`;
}

/** Multiply every output line of the formula by `letter`: `T = expr` becomes `T = letter * (expr)`. */
export function multiplyIn(formula: string, outputs: readonly string[], letter: string): string {
  return formula
    .split("\n")
    .map((line) => {
      const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$/.exec(line);
      if (!m || !outputs.includes(m[1]!)) return line;
      return `${m[1]} = ${letter} * (${m[2]!.trim()})`;
    })
    .join("\n");
}

/** Add `letter` to every output line of the formula: `T = expr` becomes `T = (expr) + letter`. */
export function addIn(formula: string, outputs: readonly string[], letter: string): string {
  return formula
    .split("\n")
    .map((line) => {
      const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$/.exec(line);
      if (!m || !outputs.includes(m[1]!)) return line;
      return `${m[1]} = (${m[2]!.trim()}) + ${letter}`;
    })
    .join("\n");
}

/**
 * Add a term (Alex's "+c"): a new letter added at each output, so it carries the output's own unit (the kernel's unit
 * check refuses one that does not). Its line is a Number made on its own, set to 0 so nothing changes until the GM
 * says what it is, or a constant on the data sheet. A Table can feed it afterwards (Feed from a table).
 */
export function addTerm(
  ws: Workspace,
  block: string,
  form: BlockForm,
  t: { letter: string; name: string; value: number; grade: string; source?: NumberForm["source"]; constant?: string },
): void {
  const out = Object.values(form.outputs)[0];
  const unit = out?.unit ?? "1";
  const kind = out?.kind ?? "model.number";
  const formula = addIn(form.formula, Object.keys(form.outputs), t.letter);
  if (t.constant) {
    draftWorking(ws, block, keepExampleInputs({ ...form, formula, letters: { ...form.letters, [t.letter]: { name: t.name, kind, unit, from: { is: "lookup", what: `constants/${t.constant}`, property: "" } } } }));
    return;
  }
  const id = `${form.id}-${t.letter.toLowerCase()}`;
  const number: NumberForm = { id, name: t.name, kind, unit, value: t.value, grade: t.grade, ...(t.source ? { source: t.source } : {}) };
  draftWorking(
    ws,
    block,
    keepExampleInputs({ ...form, formula, letters: { ...form.letters, [t.letter]: { name: t.name, kind, unit, from: { is: "made", box: id } } } }),
    [{ make: "number", number } as ChangeItem],
  );
}

/**
 * Add a factor (design 10, action 2): a new letter, multiplied in at each output, fed by a Number made on its own,
 * set to 1 so nothing changes until the GM says what it is.
 */
export function addFactor(ws: Workspace, block: string, form: BlockForm, f: { letter: string; name: string; unit: string; value: number; grade: string; source?: NumberForm["source"] }): void {
  const id = `${form.id}-${f.letter.toLowerCase()}`;
  const number: NumberForm = { id, name: f.name, kind: "model.number", unit: f.unit, value: f.value, grade: f.grade, ...(f.source ? { source: f.source } : {}) };
  const next: BlockForm = keepExampleInputs({
    ...form,
    formula: multiplyIn(form.formula, Object.keys(form.outputs), f.letter),
    letters: { ...form.letters, [f.letter]: { name: f.name, kind: "model.number", unit: f.unit, from: { is: "made", box: id } } },
  });
  draftWorking(ws, block, next, [{ make: "number", number } as ChangeItem]);
}

/**
 * Feed from a table (design 10, action 3): `letter`'s line is replaced by a Table read by `axis`, an input the
 * block already has. `rows` are [axis value, letter value] pairs in the units given.
 */
export function feedFromTable(
  ws: Workspace,
  block: string,
  form: BlockForm,
  t: { letter: string; axis: string; rows: [number, number][]; name: string; grade: string; source?: { text: string; url?: string; doi?: string; where?: string }; method?: "linear" | "step"; outside?: "hold" | "extend"; scale?: "linear" | "log" },
): void {
  const l = form.letters[t.letter]!;
  const ax = form.letters[t.axis]!;
  const id = `${form.id}-${t.letter.toLowerCase()}-table`;
  const mid = t.rows.length >= 2 ? Math.sqrt(Math.max(t.rows[0]![0], 1e-300) * t.rows[1]![0]) : t.rows[0]?.[0];
  const between = t.rows.length >= 2 ? (t.scale === "log" ? mid! : (t.rows[0]![0] + t.rows[1]![0]) / 2) : 0;
  const source = t.source && (t.source.url || t.source.doi) ? { text: t.source.text, ...(t.source.url ? { url: t.source.url } : {}), ...(t.source.doi ? { doi: t.source.doi } : {}), where: t.source.where || "as given" } : { text: t.source?.text || "No source given: assumed" };
  const table: TableForm = {
    id,
    table: {
      name: t.name,
      axes: [{ letter: t.axis, kind: ax.kind, unit: ax.unit, scale: t.scale ?? "linear" }],
      columns: [{ letter: t.letter, kind: l.kind, unit: l.unit, scale: "linear" }],
      rows: t.rows,
      method: t.method ?? "linear",
      outside: t.outside ?? "hold",
      grade: t.source && (t.source.url || t.source.doi) ? t.grade : "assumed",
      source,
      examples: [{ [t.axis]: between }],
    },
  };
  const next: BlockForm = keepExampleInputs({
    ...form,
    letters: { ...form.letters, [t.letter]: { ...l, from: { is: "made", box: id, output: t.letter, reads: { [t.axis]: t.axis } } } },
  });
  // A letter that a Number made here fed (an added factor or term) now reads the table: the Number goes.
  if (l.from.is === "made") {
    const old = l.from.box;
    const d = draftOf(ws);
    d.items = d.items.filter((it) => !("make" in it && it.number?.id === old));
  }
  draftWorking(ws, block, next, [{ make: "table", table } as ChangeItem]);
}

/** Change a number (design 10, action 1): a Model number letter of the form, or a Number the draft made. */
export function changeNumber(ws: Workspace, block: string, form: BlockForm, letter: string, value: number): void {
  const l = form.letters[letter];
  if (!l) return;
  if (l.from.is === "model") {
    draftWorking(ws, block, keepExampleInputs({ ...form, letters: { ...form.letters, [letter]: { ...l, from: { ...l.from, value } } } }));
    return;
  }
  if (l.from.is === "made") {
    const id = l.from.box;
    const d = draftOf(ws);
    const items = d.items.map((it) => ("make" in it && it.number?.id === id ? ({ ...it, number: { ...it.number, value } } as ChangeItem) : it));
    setDraft(ws, items, d.said);
  }
}

/** Parse rows pasted from a spreadsheet: two numbers a line, split by tabs, commas, semicolons or spaces. */
export function pastedRows(text: string): { rows: [number, number][]; bad: string[] } {
  const rows: [number, number][] = [];
  const bad: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const parts = line.split(/[\t,;]+|\s+/).filter(Boolean).map(Number);
    if (parts.length >= 2 && parts.every((x) => Number.isFinite(x))) rows.push([parts[0]!, parts[1]!]);
    else if (!/^[A-Za-z]/.test(line) || rows.length) bad.push(line);
  }
  rows.sort((a, b) => a[0] - b[0]);
  return { rows, bad };
}

// ------------------------------------------------------------------ settings on a flow, checks, Orac's requests

type FlowItem = Extract<ChangeItem, { flow: string }>;
type SetParam = Extract<FlowEdit, { do: "set_param" }>;

/** The draft's own value for a flow node's setting, if it changes it. */
export function draftParamValue(ws: Workspace, flow: string, node: string, param: string): number | undefined {
  const it = ws.changes?.draft?.items.find((x): x is FlowItem => "flow" in x && x.flow === flow);
  const e = it?.edits.find((x): x is SetParam => x.do === "set_param" && x.node === node && x.param === param);
  return e?.value;
}

/**
 * Change one setting of a flow's node in the draft (a `set_param` edit of the draft's item for that flow). Setting it
 * back to the value in force takes the edit out. Returns false if the flow in force has no such setting.
 */
export function draftParam(session: ViewSession, ws: Workspace, flow: string, node: string, param: string, value: number): boolean {
  const before = session.flowDoc(flow)?.doc.nodes.find((n) => n.id === node)?.params?.[param];
  if (before === undefined) return false;
  const d = draftOf(ws);
  const at = d.items.findIndex((x) => "flow" in x && x.flow === flow);
  const cur = at >= 0 ? (d.items[at] as FlowItem) : { flow, edits: [] as FlowEdit[] };
  const edits = cur.edits.filter((e) => !(e.do === "set_param" && e.node === node && e.param === param));
  if (value !== before) edits.push({ do: "set_param", node, param, value });
  const items = [...d.items];
  if (at >= 0) {
    if (edits.length) items[at] = { flow, edits };
    else items.splice(at, 1);
  } else if (edits.length) items.push({ flow, edits });
  setDraft(ws, items, d.said || `Change ${flow.replace(/^sse\.base\./, "").replace(/-/g, " ")}`);
  return true;
}

/** The blocks that put a tag on what a flow runs for, and take one off it. */
export const TAG_ADD = "tag.add";
export const TAG_REMOVE = "tag.remove";
/** What a tag block does, as the flow editor shows and drafts it. */
export interface TagBlock {
  node: string;
  tag: string;
  off: boolean;
  /** The value it goes by (`node.port` or `in.<input>`), and what that must be above, SI. */
  from: string;
  above: number;
}
type FlowNode = { id: string; atom: string; params?: Record<string, number>; config?: Record<string, Json> };
/** A flow's tag blocks. */
export function tagBlocks(doc: { nodes: readonly FlowNode[]; wires: readonly { from: string; to: string }[] }): TagBlock[] {
  return doc.nodes
    .filter((n) => n.atom === TAG_ADD || n.atom === TAG_REMOVE)
    .map((n) => ({ node: n.id, tag: String(n.config?.tag ?? ""), off: n.atom === TAG_REMOVE, from: doc.wires.find((w) => w.to === `${n.id}.value`)?.from ?? "", above: n.params?.above ?? 0 }));
}

/** Put `edits` to one flow in the draft, in place of the draft's edits to `node`. */
function draftNode(ws: Workspace, flow: string, node: string, edits: FlowEdit[]): void {
  const d = draftOf(ws);
  const of = (e: FlowEdit) => ("id" in e ? e.id : "node" in e ? e.node : "to" in e ? e.to.split(".")[0] : undefined);
  const at = d.items.findIndex((x) => "flow" in x && x.flow === flow);
  const kept = at >= 0 ? (d.items[at] as FlowItem).edits.filter((e) => of(e) !== node) : [];
  const items = [...d.items];
  const next = [...kept, ...edits];
  if (at >= 0) items.splice(at, 1, ...(next.length ? [{ flow, edits: next }] : []));
  else if (next.length) items.push({ flow, edits: next });
  setDraft(ws, items, d.said || `Change the tags of ${flow.replace(/^sse\.base\./, "").replace(/-/g, " ")}`);
}

/** Draft a tag block: a new one (no `node`), or the one that is there with another tag, value or limit. */
export function draftTagBlock(session: ViewSession, ws: Workspace, flow: string, b: Omit<TagBlock, "node"> & { node?: string }): string {
  const doc = session.flowDoc(flow)?.doc;
  const drafted = ws.changes?.draft?.items.flatMap((x) => ("flow" in x && x.flow === flow && "edits" in x ? x.edits.flatMap((e) => (e.do === "add_node" ? [e.id] : [])) : [])) ?? [];
  const taken = new Set([...(doc?.nodes.map((n) => n.id) ?? []), ...drafted]);
  const base = `tag-${b.tag.split(".").pop()!.replace(/[^A-Za-z0-9_-]+/g, "-")}`;
  let node = b.node ?? base;
  for (let n = 2; !b.node && taken.has(node); n++) node = `${base}-${n}`;
  const was = doc?.nodes.find((n) => n.id === node);
  // What a pack's author set beside the tag (the limit's unit) stays.
  const config = { ...(was?.config ?? {}), tag: b.tag };
  draftNode(ws, flow, node, [
    ...(was ? [{ do: "remove_node", id: node } as FlowEdit] : []),
    { do: "add_node", id: node, atom: b.off ? TAG_REMOVE : TAG_ADD, params: { above: b.above }, config },
    { do: "wire", from: b.from, to: `${node}.value` },
  ]);
  return node;
}

/** Draft taking a tag block out of a flow. */
export function dropTagBlock(ws: Workspace, flow: string, node: string): void {
  draftNode(ws, flow, node, [{ do: "remove_node", id: node }]);
}

/**
 * "That is what I mean" (design 6.3): a check the draft moves is confirmed as a departure, recorded with the set and
 * on the pack's fudge list. Never done without the person saying so.
 */
export function confirmDeparture(ws: Workspace, check: CheckMove, because?: string): void {
  if (!check.departs) return;
  const d = draftOf(ws);
  const item = { ...(check.departs as object), ...(because?.trim() ? { because: because.trim() } : {}) } as ChangeItem;
  const same = (x: ChangeItem) => "departs" in x && x.departs.flow === check.flow && x.departs.test === check.test && x.departs.kind === check.kind;
  setDraft(ws, [...d.items.filter((x) => !same(x)), item], d.said);
}

type Departure = Extract<ChangeItem, { departs: unknown }>;
const isDeparture = (x: ChangeItem): x is Departure => "departs" in x;

/** One check the draft moves, as the Draft card lists it. */
export interface CheckRow {
  key: string;
  check: CheckMove;
  /** The GM has said "That is what I mean". */
  on: boolean;
}

export const checkKey = (c: { flow: string; test: string; kind: string }): string => JSON.stringify([c.flow, c.test, c.kind]);

/**
 * The checks a draft moves, each in one place whether it is confirmed or not. The kernel leaves a confirmed check out of
 * its next answer, so a list drawn from the answer alone would close up under a press on the next box. The rows are what
 * the last answer moves, what the draft confirms, and what the set last tried confirmed (just unticked, not answered
 * yet), in an order that depends on nothing else.
 * `known` keeps each check as the kernel last described it, by `checkKey`; `fresh` says the answer is of this draft.
 */
export function checkRows(moved: readonly CheckMove[], items: readonly ChangeItem[], triedItems: readonly ChangeItem[], known: ReadonlyMap<string, CheckMove>, fresh: boolean): CheckRow[] {
  const rows = new Map<string, CheckRow>();
  const put = (it: Departure, on: boolean) => {
    const key = checkKey(it.departs);
    const said = known.get(key);
    const { because: _because, ...departs } = it;
    rows.set(key, { key, on, check: { ...it.departs, expected: it.was, now: it.now, tol: said?.tol ?? NaN, says: said?.says ?? "", departs } });
  };
  for (const it of triedItems) if (isDeparture(it)) put(it, false);
  for (const it of items) if (isDeparture(it)) put(it, true);
  for (const c of moved) {
    const key = checkKey(c);
    // In a fresh answer a confirmed check that still moves went somewhere else than was agreed: it is to confirm again.
    if (fresh || !rows.get(key)?.on) rows.set(key, { key, check: c, on: false });
  }
  return [...rows.values()].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

/**
 * The lines of "What you have changed", each with the item it speaks for where that is known. A confirmed check is not
 * among them: its own row says it and takes it back, and a line added here on each tick would push that row down.
 */
export function changeLines(lines: readonly string[], triedItems: readonly ChangeItem[]): { says: string; item?: ChangeItem }[] {
  const own = lines.filter((l) => !/^\S+: departs from .*'s check that /.test(l));
  const items = triedItems.filter((x) => !isDeparture(x));
  return own.map((says, i) => (own.length === items.length ? { says, item: items[i]! } : { says }));
}

/** A change request (Orac's, or a sample) as the items of a set: one flow item of setting changes. */
export function requestItems(r: Pick<ChangeRequest, "flow" | "edits">): ChangeItem[] {
  return r.edits.length ? [{ flow: r.flow, edits: r.edits.map((e) => ({ do: "set_param", node: e.node, param: e.param, value: e.after }) as FlowEdit) }] : [];
}

/** Open a request as the draft (replacing the draft), for the GM to try, confirm checks, and adopt. */
export function openRequest(ws: Workspace, r: ChangeRequest): void {
  setDraft(ws, requestItems(r), r.title);
  const c = changesOf(ws);
  if (c.draft) c.draft = { ...c.draft, by: r.author };
  ws.fileRequest({ ...r, status: "opened" });
}

/** A request tried against the adopted sets, as a draft: what is wrong with it, the checks it moves, values. */
export interface Preview {
  ok: boolean;
  /** What stops it applying, in words; a request with any is never offered for adoption. */
  problems: string[];
  /** Checks it moves: shown, never re-based; the GM confirms each with "That is what I mean". */
  checks: CheckMove[];
  /** Before and after values of each published kind for the inputs given (SI). */
  values: { kind: string; dim: string; before?: number; after?: number; reach: string }[];
}

/** Try a request as the draft over the adopted sets, without adopting it. */
export async function previewRequest(session: ViewSession, ws: Workspace, r: Pick<ChangeRequest, "flow" | "edits" | "title">, ref: DeriveRef | null): Promise<Preview> {
  if (!session.tryChanges) return { ok: false, problems: ["this table cannot try physics changes"], checks: [], values: [] };
  const inputs = previewInputs(ref);
  const res = await session.tryChanges({
    adopted: changesOf(ws).adopted as never,
    draft: { format: "sse.changes/1", said: r.title, by: "orac", items: requestItems(r) } as never,
    campaign: campaignShell(session) as never,
    ...(inputs ? { inputs: inputs as never } : {}),
  });
  if (!res.ok) return { ok: false, problems: [res.message], checks: [], values: [] };
  const set = res.result.sets[res.result.sets.length - 1];
  const problems = [...(set?.problems ?? []), ...res.result.problems].map((p) => p.says);
  const values = res.result.values.find((v) => v.flow === r.flow)?.values ?? [];
  return { ok: !problems.length, problems, checks: set?.checks ?? [], values };
}
