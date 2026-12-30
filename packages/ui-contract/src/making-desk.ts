// The making desk (track MK): the drafts of this campaign and everything that can be done to one. The drive door's
// commands (`make_new`, `draft_set`, `draft_save`...) call these and nothing else does, so a press, Orac and a test all
// change a draft the same way. Drafts are kept with the campaign and never leave the device (push-goes.ts sends only
// what it names).
import type { Json } from "./json.ts";
import type { PackDoc } from "./physics.ts";
import type { Ran } from "./screen-commands.ts";
import type { AppliedEdit, Workspace } from "./view.ts";
import type { IntentResult, ViewSession } from "./session.ts";
import { stackPacks } from "./packs-edit.ts";
import { placeOf } from "./push.ts";
import { addPart, draftFaults, draftKey, draftName, pencilOf, findThing, freeId, keptAt, movePart, removePart, setField, withYours, YOURS, YOURS_PACK, yoursIn, type Changed, type Draft, type Kept, type MakeKind, type MadeFault } from "./making.ts";

const addressOf = (key: string, id: string) => `${YOURS_PACK}/${key}/${id}`;
const whyNot = (r: IntentResult): Ran => (r.status === "applied" ? undefined : r.status === "refused" ? r.reason : r.status === "error" ? r.message : "It is waiting for approval");
/** The most steps back a draft keeps. */
const STEPS = 100;

/** Put a saved thing at its place, or take it out. One change of the pack stack. */
async function put(session: ViewSession, ws: Workspace, key: string, id: string, kept: Kept | null, from?: PackDoc): Promise<IntentResult> {
  return stackPacks(session, ws, withYours(session.stack().added as PackDoc[], key, id, kept, from));
}

/** Undo or redo of a saved thing (edit.ts): back to how it was, at its old place in the list. */
export function yoursBack(session: ViewSession, ws: Workspace, e: AppliedEdit): Promise<IntentResult> {
  const [, key, ...id] = e.address.split("/");
  return put(session, ws, key!, id.join("/"), e.before.value as unknown as Kept | null);
}

export class MakingDesk {
  #back = new Map<string, { draft: Draft; by: string }[]>();
  #session: () => ViewSession | null;
  #ws: Workspace;
  readonly kinds: readonly MakeKind[];

  constructor(session: () => ViewSession | null, ws: Workspace, kinds: readonly MakeKind[]) {
    this.#session = session;
    this.#ws = ws;
    this.kinds = kinds;
  }

  kind(id: string): MakeKind | undefined {
    return this.kinds.find((k) => k.id === id);
  }
  get drafts(): readonly Draft[] {
    return this.#ws.drafts ?? [];
  }
  /** The draft in front. */
  get front(): Draft | undefined {
    return this.drafts.find((d) => draftKey(d) === this.#ws.making?.draft);
  }
  /** The part open in it. */
  get part(): string | null {
    return this.#ws.making?.part ?? null;
  }
  holds(k: MakeKind): unknown {
    return k.holds?.((this.#session()?.stack().base ?? []) as PackDoc[]);
  }
  faults(d: Draft): MadeFault[] {
    const k = this.kind(d.kind);
    return k ? draftFaults(k, d, this.holds(k)) : [];
  }
  canUndo(d: Draft): boolean {
    return !!this.#back.get(draftKey(d))?.length;
  }

  #put(d: Draft, was?: string, part: string | null = this.part) {
    const key = draftKey(d);
    const at = this.drafts.findIndex((x) => draftKey(x) === (was ?? key));
    this.#ws.drafts = at < 0 ? [...this.drafts, d] : this.drafts.map((x, i) => (i === at ? d : x));
    this.#ws.making = { draft: key, part };
  }
  #ask(kind: string): { k: MakeKind; s: ViewSession } | string {
    const k = this.kind(kind);
    if (!k) return this.kinds.length ? `You can make: ${this.kinds.map((x) => x.id).join(", ")}` : "There is nothing to make by hand here yet";
    return this.#ready() ?? { k, s: this.#session()! };
  }
  #ready(): string | null {
    return this.#session() ? null : "Open a campaign first";
  }
  #free(k: MakeKind, s: ViewSession): string {
    return freeId(k, [...yoursIn(s.stack().added as PackDoc[], k.key), ...this.drafts.filter((d) => d.kind === k.id).map((d) => d.doc)].map((x) => String(x.id)));
  }

  /** A new one from its blank. */
  make(kind: string): Ran {
    const a = this.#ask(kind);
    if (typeof a === "string") return a;
    this.#put(pencilOf(a.k, { ...a.k.blank(), id: this.#free(a.k, a.s) }), undefined, null);
  }
  /** Your own copy of anything the campaign holds. */
  startFrom(kind: string, thing: string): Ran {
    const a = this.#ask(kind);
    if (typeof a === "string") return a;
    const hit = findThing(a.s.stack().base as PackDoc[], a.k, thing);
    if (!hit) return `This campaign has no ${a.k.word} called ${thing}`;
    this.#put(pencilOf(a.k, { ...hit.doc, id: this.#free(a.k, a.s) }, { from: `${hit.pack.id}/${String(hit.doc.id)}` }), undefined, null);
  }
  /** Change one of yours, or go back to a draft of it. */
  edit(kind: string, id: string): Ran {
    const a = this.#ask(kind);
    if (typeof a === "string") return a;
    const have = this.drafts.find((d) => draftKey(d) === `${kind}/${id}`);
    if (have) {
      this.#ws.making = { draft: draftKey(have), part: null };
      return;
    }
    const kept = keptAt(a.s.stack().added as PackDoc[], a.k.key, id);
    if (!kept) return `${id} is not yours to change; start from it instead`;
    this.#put(pencilOf(a.k, kept.doc, { saved: true }), undefined, null);
  }
  /** Open one part of the draft in front, or none. */
  open(part: string | null): Ran {
    const d = this.front;
    if (!d) return "Open a draft first";
    if (part !== null && !d.parts.some((p) => p.id === part)) return `There is no part ${part}`;
    this.#ws.making = { draft: draftKey(d), part };
  }

  #change(by: string, f: (k: MakeKind, d: Draft) => Changed, opens?: (part: string) => string | null): Ran {
    const d = this.front;
    const k = d && this.kind(d.kind);
    if (!d || !k) return "Open a draft first";
    const r = f(k, d);
    if (!r.ok) return r.why;
    const key = draftKey(d);
    const back = this.#back.get(key) ?? [];
    // Typing in one field is one step back, not one a letter.
    if (!by || back.at(-1)?.by !== by) back.push({ draft: d, by });
    this.#back.set(key, back.slice(-STEPS));
    const draft = k.settle ? { ...r.draft, doc: k.settle(r.draft.doc, d.doc) } : r.draft;
    this.#put(draft, key, r.part !== undefined && opens ? opens(r.part) : this.part && r.draft.parts.some((p) => p.id === this.part) ? this.part : null);
  }
  set(part: string | null, field: string, value: Json | undefined): Ran {
    return this.#change(`${part ?? ""}#${field}`, (k, d) => setField(k, d, part, field, value));
  }
  /** A new part opens, ready to type in. */
  add(o: { kind?: string; inside?: string; after?: string }): Ran {
    return this.#change("", (k, d) => addPart(k, d, o), (part) => part.split("/")[0]!);
  }
  move(part: string, by: number): Ran {
    return this.#change("", (k, d) => movePart(k, d, part, by));
  }
  remove(part: string): Ran {
    return this.#change("", (k, d) => removePart(k, d, part));
  }
  /** Take back the last change to the draft. */
  undo(): Ran {
    const d = this.front;
    const back = d && this.#back.get(draftKey(d));
    const was = back?.pop();
    if (!d || !was) return "Nothing to undo in this draft";
    this.#put(was.draft, draftKey(d), was.draft.parts.some((p) => p.id === this.part) ? this.part : null);
  }
  /** Throw the draft away. What was saved stays. */
  drop(): Ran {
    const d = this.front;
    if (!d) return "Open a draft first";
    this.#gone(draftKey(d));
  }
  #gone(key: string) {
    this.#back.delete(key);
    this.#ws.drafts = this.drafts.filter((x) => draftKey(x) !== key);
    if (this.#ws.making?.draft === key) this.#ws.making = null;
  }

  /** In ink: one change, one Undo. Only what would not load or draw stops it. */
  async save(): Promise<Ran> {
    const d = this.front;
    const a = d ? this.#ask(d.kind) : "Open a draft first";
    if (!d || typeof a === "string") return a as string;
    if (this.#ws.branch) return "Keep the what-if or throw it away first";
    const broken = this.faults(d).filter((f) => f.level === "broken");
    if (broken.length) return `Put this right first: ${broken[0]!.words}`;
    const { k, s } = a;
    const added = s.stack().added as PackDoc[];
    // An undone removal can have brought back a thing with a new draft's id.
    const id = !d.saved && keptAt(added, k.key, String(d.doc.id)) ? this.#free(k, s) : String(d.doc.id);
    const doc = JSON.parse(JSON.stringify({ ...(k.kept ? k.kept(d.doc) : d.doc), id })) as Draft["doc"];
    const before = keptAt(added, k.key, id);
    const after: Kept = { at: before?.at ?? yoursIn(added, k.key).length, doc };
    // The app's own packs, and yours, need no credit (as push.ts `copiedFrom`).
    const from = d.from ? added.find((p) => placeOf(p.id) !== "mine" && d.from!.startsWith(`${p.id}/`)) : undefined;
    const r = await put(s, this.#ws, k.key, id, after, from);
    if (r.status !== "applied") return whyNot(r);
    this.#note(k, id, before, after, r.event_id, draftName(k, doc));
    // Typed in while it was saving: the draft stays, as a change to what was saved.
    const now = this.drafts.find((x) => draftKey(x) === draftKey(d));
    if (now && now !== d && JSON.stringify(now.doc) !== JSON.stringify(d.doc)) this.#put({ ...now, doc: { ...now.doc, id }, saved: true }, draftKey(d));
    else this.#gone(draftKey(d));
  }
  #note(k: MakeKind, id: string, before: Kept | null, after: Kept | null, event_id: string, name: string) {
    const said = (x: Kept | null) => ({ value: x as unknown as Json, display: x ? name : `no ${name}` });
    this.#ws.noteApplied({ address: addressOf(k.key, id), field: YOURS, before: said(before), after: said(after), event_id });
  }
  /** Take one of yours out of the campaign; Undo brings it back. */
  async removeYours(kind: string, id: string): Promise<Ran> {
    return this.#yours(kind, id, () => null);
  }
  /** Move one of yours among its kind. */
  async moveYours(kind: string, id: string, by: number): Promise<Ran> {
    return this.#yours(kind, id, (kept, n) => {
      const at = kept.at + by;
      return !Number.isInteger(by) || by === 0 || at < 0 || at >= n ? (by < 0 ? "It is first already" : "It is last already") : { ...kept, at };
    });
  }
  async #yours(kind: string, id: string, to: (kept: Kept, n: number) => Kept | null | string): Promise<Ran> {
    const a = this.#ask(kind);
    if (typeof a === "string") return a;
    if (this.#ws.branch) return "Keep the what-if or throw it away first";
    const added = a.s.stack().added as PackDoc[];
    const before = keptAt(added, a.k.key, id);
    if (!before) return `You have no ${a.k.word} called ${id}`;
    const after = to(before, yoursIn(added, a.k.key).length);
    if (typeof after === "string") return after;
    const r = await put(a.s, this.#ws, a.k.key, id, after);
    if (r.status !== "applied") return whyNot(r);
    this.#note(a.k, id, before, after, r.event_id, draftName(a.k, before.doc));
    if (!after) this.#gone(`${kind}/${id}`);
  }
}
