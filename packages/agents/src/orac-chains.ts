// Orac's target for physics chains of the campaign's own (CT2, chain triggers design section 5): made from a flow or
// one block, started at one of the kernel's start points for every thing of a kind, optionally only where a condition
// over its facts holds. The check is the kernel's (`try_changes`, the same the Draft card runs); accepting opens it as
// the draft on the Physics screen, where the GM reads it, tries it and adopts it like any change they draft.
import { CHAIN_THINGS, campaignShell, chainId, chainItems, draftChain, type ChainAsk, type ViewSession, type Workspace } from "../../ui-contract/src/index.ts";
import type { FlowStartsRead } from "../../ui-contract/src/session.ts";
import type { Entry, OracTarget } from "./orac.ts";
import { CONDITIONS } from "./orac-rules.ts";

const str = (x: unknown): x is string => typeof x === "string" && !!x.trim();

export function chainTarget(session: ViewSession, ws: Workspace): OracTarget<ChainAsk> {
  return {
    kind: "chain",
    what: "A physics chain of the campaign's own: a copy of a flow, or one block run by itself, that starts by itself at a start point for every star or world of a kind and shows what it gives on their cards, under From your physics. It reads any fact and gives new quantities; it never writes over the kernel's own.",
    form: [
      '{"name": "<short name>", "from": "<flow id, or the block it runs>", "starts": "<start point id>", "to": "star" | "planet" | "moon" | "world" | "any", "reads": {"<input>": "<fact>"}, "when": <condition>}',
      "Start points are in the catalogue (need starts). reads is needed only for an input whose own kind is not a fact; a fact of what the thing circles is parent.<fact>. Leave when out for every thing of the kind. Numbers in a condition are SI.",
      CONDITIONS,
    ].join("\n"),
    async check(doc) {
      const d = doc as { name?: unknown; from?: unknown; starts?: unknown; to?: unknown; reads?: unknown; when?: unknown };
      const problems: string[] = [];
      if (!str(d.name)) problems.push("a chain needs a name");
      if (!str(d.from)) problems.push("from must be a flow or block id from the catalogue");
      if (d.starts !== undefined && !str(d.starts)) problems.push("starts must be a start point's id");
      if (d.to !== undefined && !CHAIN_THINGS.some(([t]) => t === d.to)) problems.push(`to is one of ${CHAIN_THINGS.map(([t]) => t).join(", ")}`);
      if (d.reads !== undefined && (typeof d.reads !== "object" || !d.reads || !Object.values(d.reads).every(str))) problems.push("reads names a fact for each input");
      if (problems.length) return { problems };
      const a: ChainAsk = { id: chainId(d.name as string), from: d.from as string, ...(d.starts ? { starts: d.starts as string } : {}), ...(d.to ? { to: d.to as string } : {}), ...(d.reads ? { reads: d.reads as Record<string, string> } : {}), ...(d.when ? { when: d.when } : {}) };
      if (session.flowDoc(a.id)) return { problems: [`there is already a chain ${a.id}`] };
      if (!session.tryChanges) return { problems: ["this table cannot try physics changes"] };
      const r = await session.tryChanges({ adopted: (ws.changes?.adopted ?? []) as never, draft: { format: "sse.changes/1", said: String(d.name), by: "orac", items: chainItems(a) } as never, campaign: campaignShell(session) as never });
      if (!r.ok) return { problems: [r.message] };
      const set = r.result.sets.at(-1);
      const bad = [...(set?.problems ?? []), ...r.result.problems].map((p) => p.says);
      return bad.length ? { problems: bad } : { problems: [], value: a };
    },
    summary: (a) => `${a.id} from ${a.from}, starting at ${a.starts ?? "page.built"} for ${CHAIN_THINGS.find(([t]) => t === (a.to ?? "any"))![1]}${a.when ? ", where its condition holds" : ""}. Accept opens it as the draft on the Physics screen.`,
    async accept(a) {
      draftChain(ws, a);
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
