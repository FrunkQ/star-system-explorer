// CT2 (handover/design/SSE4-chain-triggers-design.md section 5): the campaign's own physics chains. A chain is made
// from a shipped flow or one block and attached to a start point by the draft change set (changes.ts), like any other
// change to the physics. Whoever reaches a start point on screen calls `reachStart`; the kernel (`own_chains`) decides
// which chains start for which things and works them out. What they gave is kept beside the scene, for the card.
import { FACTS, factRow } from "../../contracts/src/generated/facts.ts";
import type { ChangeItem } from "../../contracts/src/generated/ChangeItem.ts";
import type { OwnRow } from "../../contracts/src/generated/OwnRow.ts";
import type { OwnThing } from "../../contracts/src/generated/OwnThing.ts";
import { draftOf, setDraft } from "./changes.ts";
import { sayFact, sayNumber } from "./figures.ts";
import { PAGE_BUILT } from "./flow-starts.ts";
import { publishedSaid, type FlowDoc } from "./physics.ts";
import type { AtomInfo, ViewSession } from "./session.ts";
import type { Workspace } from "./view.ts";

export type { OwnRow, OwnThing };

/** What the chains read: a system the kernel holds, or the things of a scene it does not. */
export type OwnFrom = { system: string; at_s?: bigint } | { things: OwnThing[] };

const at = (s: NonNullable<FlowDoc["starts"]>[number]): string => (typeof s === "string" ? s : s.at);

/** The campaign's own chains in force, in id order. */
export function ownChains(session: Pick<ViewSession, "flows" | "flowDoc">): FlowDoc[] {
  return session.flows().flatMap((f) => {
    const d = session.flowDoc(f)?.doc;
    return d?.attach ? [d] : [];
  });
}

/**
 * A start point was reached: run the campaign's own chains that start there, for `thing` or for everything in view.
 * With none attached there it asks nothing.
 */
export async function reachStart(session: ViewSession, ws: Workspace, start: string, thing?: string): Promise<void> {
  const from = ws.ownFrom?.();
  const before = ws.own?.[start] ?? [];
  const put = (rows: OwnRow[]) => (ws.own = { ...ws.own, [start]: rows });
  if (!from || !session.ownChains || !ownChains(session).some((d) => d.starts?.some((s) => at(s) === start))) {
    if (before.length) put([]);
    return;
  }
  const r = await session.ownChains({ start, ...from, ...(thing ? { thing } : {}) });
  if (r.ok) put(thing ? [...(ws.own?.[start] ?? []).filter((x) => x.thing !== thing), ...r.rows] : r.rows);
}

/** Everything the campaign's own chains last gave for one star or world. */
export const ownRowsOf = (ws: Workspace, thing: string): OwnRow[] => Object.values(ws.own ?? {}).flatMap((rows) => rows.filter((r) => r.thing === thing));

/** One value a chain gave, as the card says it. */
export interface OwnValue {
  flow: string;
  kind: string;
  label: string;
  text: string;
}
export function ownValues(rows: readonly OwnRow[], cls?: string): OwnValue[] {
  return rows.flatMap((r) =>
    Object.entries(r.values).flatMap(([kind, v]) => {
      if (!v) return [];
      const label = kind.split(".").pop()!.replace(/_/g, " ");
      return [{ flow: r.flow, kind, label: label[0]!.toUpperCase() + label.slice(1), text: publishedSaid(kind, v, cls) }];
    }),
  );
}

/** What a person picks for a chain of their own. */
export interface ChainAsk {
  /** The flow or block it is made from; left out for a chain that is there already. */
  from?: string;
  id: string;
  starts?: string;
  to?: string;
  /** Input name to the fact it reads. */
  reads?: Record<string, string>;
  when?: unknown;
  /** CT3: a quantity it gives to the fact it sets, in place of the kernel's value (`world.resolved` only). */
  sets?: Record<string, string>;
}

/** CT3b: other starts for a flow that ships, each a start point's id or `{at, when, gives}`. */
export interface StartsAsk {
  flow: string;
  starts: unknown[];
}

export const CHAIN_THINGS = [
  ["any", "every star and world"],
  ["star", "every star"],
  ["planet", "every planet"],
  ["moon", "every moon"],
  ["world", "every planet and moon"],
] as const;

/** The chain id for a name as typed: `local.how-hard-to-leave`. */
export const chainId = (name: string): string => `local.${name.replace(/^local\./, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "my-chain"}`;

/** The items that make (when `from` is given) and attach a chain. */
export function chainItems(a: ChainAsk): ChangeItem[] {
  const reads = Object.fromEntries(Object.entries(a.reads ?? {}).filter(([, f]) => f));
  return [
    ...(a.from ? [{ make: "chain", chain: { id: a.id, from: a.from } } as ChangeItem] : []),
    { attach: a.id, starts: a.starts ?? PAGE_BUILT, to: a.to ?? "any", ...(Object.keys(reads).length ? { reads } : {}), ...(a.when ? { when: a.when } : {}), ...(a.sets && Object.keys(a.sets).length ? { sets: a.sets } : {}) } as ChangeItem,
  ];
}

/** Put a chain in the draft, in place of what the draft already says of it. */
export function draftChain(ws: Workspace, a: ChainAsk): void {
  const d = draftOf(ws);
  const keep = d.items.filter((it) => !("attach" in it && it.attach === a.id) && !(a.from && "make" in it && it.chain?.id === a.id));
  setDraft(ws, [...keep, ...chainItems(a)], d.said || (a.from ? `Made ${chainWords(a.id)}` : `Changed what starts ${a.id}`));
}

export const startsItem = (a: StartsAsk): ChangeItem => ({ set: a.flow, starts: a.starts }) as ChangeItem;

/** Put other starts for a shipped flow in the draft, in place of what the draft already says of them. */
export function draftStarts(ws: Workspace, a: StartsAsk): void {
  const d = draftOf(ws);
  const keep = d.items.filter((it) => !("set" in it && it.set === a.flow && it.starts));
  setDraft(ws, [...keep, startsItem(a)], d.said || `Changed what starts ${a.flow}`);
}

/** One fact a chain set, as the card says it. */
export interface SetValue {
  flow: string;
  fact: string;
  label: string;
  /** "Set by your chain warm it, because mass above 1e24 kg; without it, 0.3." */
  says: string;
}
export function setValues(rows: readonly OwnRow[], cls?: string): SetValue[] {
  return rows.flatMap((r) =>
    Object.entries(r.sets ?? {}).flatMap(([fact, s]) => {
      if (!s) return [];
      const row = factRow(fact);
      const text = (v: number) => (row?.unit && row.unit !== "1" ? sayFact({ field: fact, value: v, unit: row.unit }, cls ?? "")?.text : undefined) ?? sayNumber(v);
      const name = row?.describes ?? fact;
      return [{ flow: r.flow, fact, label: `${name[0]!.toUpperCase()}${name.slice(1)}: ${text(s.value)}`, says: `Set by your chain ${chainWords(r.flow)}${s.because ? `, because ${s.because}` : ""}. ${s.was === undefined ? "Without it, not known." : `Without it, ${text(s.was)}.`}` }];
    }),
  );
}

/** A chain's name as a person says it. */
export const chainWords = (id: string): string => id.replace(/^local\./, "").replace(/-/g, " ");

/** The facts a number input may read, by name, with their words; `parent.` ones are of what the thing circles. */
export const numberFacts = (): { id: string; words: string }[] =>
  Object.entries(FACTS).flatMap(([id, f]) => (f.shape === "number" && !id.includes("*") && f.stability !== "internal" ? [{ id, words: f.describes }] : []));

/** A chain's inputs with the fact each reads by itself (`readsAs` from the kernel's `flow_starts`): null where a person must say. */
export function inputsToFeed(from: Pick<FlowDoc, "inputs" | "attach"> | Pick<AtomInfo, "inputs">, readsAs: Record<string, string | undefined> = {}): { name: string; reads: string | null }[] {
  const said = "attach" in from ? (from.attach?.reads ?? {}) : {};
  return from.inputs.map((i) => ({ name: i.name, reads: said[i.name] ?? readsAs[i.kind] ?? (i.kind in FACTS ? i.kind : null) }));
}
