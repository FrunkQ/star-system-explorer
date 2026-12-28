// One change set of Orac's own through the one door (`try_changes`, then the campaign's adopted sets): checked as a
// load would check it, accepted whole or not at all, taken back whole. A figure (kind setting) and a job of several
// parts (kind job) both go this way. A set that moves one of the physics' own checks is never adopted from here: it
// opens as the draft on the Physics screen, where the GM confirms each check or not.
import { adoptSet, campaignShell, setDraft, withdrawSet, type ChangeItem, type ChangeSet, type IntentResult, type ViewSession, type Workspace } from "../../ui-contract/src/index.ts";
import type { OracTarget } from "./orac.ts";

export interface TriedSet {
  set: ChangeSet;
  /** Each part in words, before and after (the kernel's). */
  lines: string[];
  warns: string[];
  /** Checks of the physics it moves, in the kernel's words. */
  moves: string[];
}

const adopted = (ws: Workspace) => ws.changes?.adopted ?? [];
const refusal = (r: IntentResult) => (r.status === "applied" ? null : r.status === "refused" ? r.reason : r.status === "error" ? r.message : "Waiting for approval.");

/** Try the items as one set over what the campaign has adopted: what is wrong with it, or the set ready to offer. */
export async function trySet(session: ViewSession, ws: Workspace, said: string, items: ChangeItem[]): Promise<{ problems: string[]; value?: TriedSet }> {
  if (!session.tryChanges) return { problems: ["this table cannot try physics changes"] };
  const set: ChangeSet = { format: "sse.changes/1", said, by: "orac", items };
  const r = await session.tryChanges({ adopted: adopted(ws) as never, draft: set as never, campaign: campaignShell(session) as never });
  if (!r.ok) return { problems: [r.message] };
  const mine = r.result.sets.at(-1);
  const problems = [...(mine?.problems ?? []), ...r.result.problems].map((p) => p.says);
  return problems.length ? { problems } : { problems: [], value: { set, lines: mine?.lines ?? [], warns: mine?.warns ?? [], moves: (mine?.checks ?? []).map((c) => c.says) } };
}

/** Warnings, Accept, where it went and Undo, the same for every kind that is one change set. */
export function setActions(session: ViewSession, ws: Workspace, done: string): Pick<OracTarget<TriedSet>, "warns" | "accept" | "done" | "undo"> {
  return {
    warns: (v) => [...v.warns, ...(v.moves.length ? [`It moves ${v.moves.length} of the physics' own ${v.moves.length === 1 ? "check" : "checks"}, so Accept opens it as the draft on the Physics screen for you to confirm: ${v.moves.join("; ")}`] : [])],
    async accept(v) {
      if (v.moves.length) {
        if (ws.changes?.draft?.items.length) return "There is a draft open on the Physics screen: adopt or discard it first.";
        setDraft(ws, v.set.items, v.set.said);
        return null;
      }
      return refusal(await adoptSet(session, ws, v.set));
    },
    done: (v) => (v.moves.length ? "Opened as the draft on the Physics screen: confirm its checks there to adopt it." : done),
    undo(v) {
      if (v.moves.length) return null;
      return async () => {
        const at = adopted(ws).map((s) => JSON.stringify(s)).lastIndexOf(JSON.stringify(v.set));
        return at < 0 ? "It is already taken back." : refusal(await withdrawSet(session, ws, at));
      };
    },
  };
}
