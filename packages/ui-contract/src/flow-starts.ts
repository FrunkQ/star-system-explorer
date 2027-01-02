// CT1 (handover/design/SSE4-chain-triggers-design.md section 4): what starts a physics flow, when it last ran for the
// world on the bench, and "Run now for this world". The start points and what ran come from the kernel (`flow_starts`);
// the only thing measured here is how long a run took, because the kernel keeps no clock.
import { benchRef } from "./physics-edit.ts";
import type { SystemScene } from "./scene.ts";
import type { Derived, FlowStartsRead, ViewSession } from "./session.ts";
import type { Workspace } from "./view.ts";

/** The start point a screen's own run of a flow is made for (kernel `sse_physics::starts`). */
export const PAGE_BUILT = "page.built";
export const PICTURE_DRAWN = "picture.drawn";
/** A craft wearing a face is drawn (SF1, craft-mood.ts): its readings go in, how it feels comes out. */
export const CRAFT_DRAWN = "craft.drawn";
/** A landing is cut into a film (TV23, shot-rules.ts): a moment's readings go in, what each camera has to show comes out. */
export const CRAFT_FILMED = "craft.filmed";
/** The kernel's own points where the screen, once the kernel has answered, runs the campaign's own chains (CT2). */
export const SYSTEM_FORMED = "system.formed";
export const WORLD_RESOLVED = "world.resolved";
export const LIGHT_ASKED = "light.asked";
/** The kernel's name for a run somebody asked for. */
export const ASKED = "asked";

/** One run of the flow on the bench, made by "Run now for this world". Changes nothing. */
export interface FlowRunNow {
  flow: string;
  /** The world it ran for, as the bench names it. */
  label: string;
  thing: string;
  /** How long the kernel took to answer, milliseconds. */
  ms: number;
  values: Record<string, Derived>;
}

/** One start of a flow as the header shows it. */
export interface StartTag {
  id: string;
  words: string;
  runs_for: string;
  /** Its conditions in words, each with the kinds it holds for (empty: everything the flow publishes). */
  when: { words: string; gives: string[] }[];
}

/** Where a flow starts, as tags: one for each start point, with its conditions; or the one that says it runs only when asked. */
export function startsWhen(read: FlowStartsRead, flow: string): StartTag[] {
  const f = read.flows.find((x) => x.flow === flow);
  const starts: FlowStartsRead["flows"][number]["starts"] = f?.starts.length ? f.starts : [{ at: ASKED }];
  const tags = new Map<string, StartTag>();
  for (const s of starts) {
    const p = read.points.find((x) => x.id === s.at);
    if (!p) continue;
    const tag = tags.get(s.at) ?? { id: s.at, words: p.words, runs_for: p.runs_for, when: [] };
    if (s.when) tag.when.push({ words: s.when, gives: s.gives ?? [] });
    tags.set(s.at, tag);
  }
  return [...tags.values()];
}

/** The latest noted run of a flow for the thing asked of: its date and the start point's words. Null when none is noted. */
export function lastRan(read: FlowStartsRead, flow: string): { at_s: bigint; id: string; words: string } | null {
  const runs = (read.flows.find((x) => x.flow === flow)?.ran ?? []).flatMap((r) => (r.at_s === undefined ? [] : [{ at_s: BigInt(r.at_s), id: r.start }]));
  const last = runs.reduce<(typeof runs)[number] | null>((a, r) => (!a || r.at_s > a.at_s ? r : a), null);
  return last && { ...last, words: read.points.find((p) => p.id === last.id)?.words ?? last.id };
}

/**
 * Run a flow fresh for the world on the bench and time it. Nothing is kept or changed: the kernel works the flow out
 * again on the same inputs. Why not, in words, when no world is on the bench or the kernel refuses.
 */
export async function runFlowNow(session: ViewSession, ws: Workspace, scene: SystemScene, flow: string, clock: () => number = () => performance.now()): Promise<FlowRunNow | string> {
  const doc = session.flowDoc(flow)?.doc;
  if (!doc) return `The physics in force has no flow ${flow}`;
  const b = benchRef(scene, ws, flow, doc);
  if (!b) return "Pick a world this flow serves, then run it";
  const thing = b.thing ?? "";
  const t0 = clock();
  const r = await session.derive({ ...b.ref, ...(thing ? { thing } : {}) });
  const ms = clock() - t0;
  return r.ok ? { flow, label: b.label, thing, ms, values: r.values } : r.message;
}
