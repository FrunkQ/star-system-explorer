// Orac's target for physics chains of the campaign's own (CT2, chain triggers design section 5): made from a flow or
// one block, started at one of the kernel's start points for every thing of a kind, optionally only where a condition
// over its facts holds. The check is the kernel's (`try_changes`, the same the Draft card runs); accepting opens it as
// the draft on the Physics screen, where the GM reads it, tries it and adopts it like any change they draft.
import { CHAIN_THINGS, campaignShell, chainId, chainItems, draftChain, draftStarts, startsItem, type ChainAsk, type FlowStartsRead, type StartsAsk, type ViewSession, type Workspace } from "../../ui-contract/src/index.ts";
import type { Entry, OracTarget } from "./orac.ts";
import { CONDITIONS } from "./orac-rules.ts";

const str = (x: unknown): x is string => typeof x === "string" && !!x.trim();

export function chainTarget(session: ViewSession, ws: Workspace): OracTarget<ChainAsk> {
  return {
    kind: "chain",
    what: "A physics chain of the campaign's own: a copy of a flow, or one block run by itself, that starts by itself at a start point for every star or world of a kind and shows what it gives on their cards, under From your physics. It reads any fact and gives new quantities. One that starts at world.resolved may also set a fact in place of the kernel's value (sets), and everything worked out from that fact follows; taking the chain away gives the kernel's value back.",
    form: [
      '{"name": "<short name>", "from": "<flow id, or the block it runs>", "starts": "<start point id>", "to": "star" | "planet" | "moon" | "world" | "any", "reads": {"<input>": "<fact>"}, "when": <condition>, "sets": {"<what it gives>": "<fact>"}}',
      "Start points are in the catalogue (need starts). reads is needed only for an input whose own kind is not a fact; a fact of what the thing circles is parent.<fact>. Leave when out for every thing of the kind. Numbers in a condition are SI. A condition may read a class or a tag, one a GM put on by hand too, and states such as spin.host_locked (tidally locked).",
      "sets only from world.resolved, and only a number fact of the thing itself with the same dimension; one chain sets a fact of a thing, never two. Leave it out to show a value and change nothing.",
      CONDITIONS,
    ].join("\n"),
    async check(doc) {
      const d = doc as { name?: unknown; from?: unknown; starts?: unknown; to?: unknown; reads?: unknown; when?: unknown; sets?: unknown };
      const problems: string[] = [];
      if (!str(d.name)) problems.push("a chain needs a name");
      if (!str(d.from)) problems.push("from must be a flow or block id from the catalogue");
      if (d.starts !== undefined && !str(d.starts)) problems.push("starts must be a start point's id");
      if (d.to !== undefined && !CHAIN_THINGS.some(([t]) => t === d.to)) problems.push(`to is one of ${CHAIN_THINGS.map(([t]) => t).join(", ")}`);
      if (d.reads !== undefined && (typeof d.reads !== "object" || !d.reads || !Object.values(d.reads).every(str))) problems.push("reads names a fact for each input");
      if (d.sets !== undefined && (typeof d.sets !== "object" || !d.sets || !Object.values(d.sets).every(str))) problems.push("sets names a fact for each quantity it gives");
      if (problems.length) return { problems };
      const a: ChainAsk = { id: chainId(d.name as string), from: d.from as string, ...(d.starts ? { starts: d.starts as string } : {}), ...(d.to ? { to: d.to as string } : {}), ...(d.reads ? { reads: d.reads as Record<string, string> } : {}), ...(d.when ? { when: d.when } : {}), ...(d.sets ? { sets: d.sets as Record<string, string> } : {}) };
      if (session.flowDoc(a.id)) return { problems: [`there is already a chain ${a.id}`] };
      const bad = await tried(session, ws, String(d.name), chainItems(a));
      return bad.length ? { problems: bad } : { problems: [], value: a };
    },
    summary: (a) => `${a.id} from ${a.from}, starting at ${a.starts ?? "page.built"} for ${CHAIN_THINGS.find(([t]) => t === (a.to ?? "any"))![1]}${a.when ? ", where its condition holds" : ""}${a.sets ? `; sets ${Object.values(a.sets).join(", ")}` : ""}. Accept opens it as the draft on the Physics screen.`,
    async accept(a) {
      draftChain(ws, a);
      return null;
    },
  };
}

/** What the kernel says is wrong with a draft of these items over what the campaign has adopted. */
async function tried(session: ViewSession, ws: Workspace, said: string, items: ReturnType<typeof chainItems>): Promise<string[]> {
  if (!session.tryChanges) return ["this table cannot try physics changes"];
  const r = await session.tryChanges({ adopted: (ws.changes?.adopted ?? []) as never, draft: { format: "sse.changes/1", said, by: "orac", items } as never, campaign: campaignShell(session) as never });
  return r.ok ? [...(r.result.sets.at(-1)?.problems ?? []), ...r.result.problems].map((p) => p.says) : [r.message];
}

/** CT3b: what starts a flow that ships, changed. */
export function startsTarget(session: ViewSession, ws: Workspace): OracTarget<StartsAsk> {
  return {
    kind: "starts",
    what: "What starts a physics flow that ships: the same start point with another condition, or the point where a world's facts are worked out (world.resolved). Undo gives the shipped starts back.",
    form: [
      '{"flow": "<flow id>", "starts": [{"at": "<start point id>", "when": <condition>, "gives": ["<kind>"]}]}',
      "The list takes the place of all the flow's starts, so repeat the ones to keep (need starts for what they are now). Leave when out for always, gives out for everything it publishes. A flow may go only where it ships starting, or to world.resolved if a world's facts feed its inputs; there it is shown only.",
      CONDITIONS,
    ].join("\n"),
    async check(doc) {
      const d = doc as { flow?: unknown; starts?: unknown };
      if (!str(d.flow) || !session.flowDoc(d.flow)) return { problems: ["flow must be a flow id from the catalogue"] };
      if (!Array.isArray(d.starts)) return { problems: ["starts must be a list"] };
      const a: StartsAsk = { flow: d.flow, starts: d.starts };
      const bad = await tried(session, ws, `Change what starts ${a.flow}`, [startsItem(a)]);
      return bad.length ? { problems: bad } : { problems: [], value: a };
    },
    summary: (a) => `${a.flow} starts ${a.starts.length ? `at ${a.starts.map((s) => (typeof s === "string" ? s : `${(s as { at: string }).at}${(s as { when?: unknown }).when ? " where its condition holds" : ""}`)).join(", ")}` : "only when asked"}. Accept opens it as the draft on the Physics screen.`,
    async accept(a) {
      draftStarts(ws, a);
      return null;
    },
  };
}

/** The start points and what starts each flow now, for the catalogue. */
export async function loadStarts(session: ViewSession): Promise<FlowStartsRead | null> {
  const r = await session.flowStarts?.({});
  return r?.ok ? r.result : null;
}
export function startEntries(read: FlowStartsRead | null): Entry[] {
  if (!read) return [];
  const own = read.points.filter((p) => p.own);
  const words = (at: string) => read.points.find((p) => p.id === at)?.words ?? at;
  return [
    {
      key: "starts",
      line: `the ${own.length} start points a chain may start at, and what starts each flow now`,
      full: [...own.map((p) => `${p.id}: ${p.words}, for ${p.runs_for}`), ...read.flows.map((f) => `flow ${f.flow}: ${f.starts.length ? f.starts.map((s) => `${words(s.at)}${s.when ? ` if ${s.when}` : ""}`).join("; ") : "runs only when asked"}`)].join("\n"),
    },
  ];
}
