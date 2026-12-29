// What is left of the old request workflow once physics changes became change sets (track BE, changes.ts): a request
// (Orac's, or a sample) is declined here or opened as the draft there; the bench's inputs and kernel words in plain
// text. Nothing here builds or adopts a pack, and nothing re-bases a check.
import type { Workspace } from "./view.ts";
import type { DeriveRef } from "./session.ts";
import type { SystemScene } from "./scene.ts";
import type { FlowDoc } from "./physics.ts";

/** Decline a request. Nothing changes in the physics. */
export function declineRequest(ws: Workspace, id: string): void {
  const r = ws.requests.find((x) => x.id === id);
  if (r && (r.status === "draft" || r.status === "opened")) ws.fileRequest({ ...r, status: "declined" });
}

/**
 * Real inputs to show a flow with: the bench's own, else those of a derived
 * fact of the selected subject, else of the first subject the flow serves.
 * A flow that reads a climate (RB7) is shown for a world instead: the selected
 * planet or moon, else the first planet; the kernel fills in its conditions.
 * A sample system is a picture the kernel holds no worlds for, so there Earth
 * stands in, and says so.
 */
export function benchRef(scene: SystemScene, ws: Workspace, flow: string, doc?: FlowDoc): { ref: DeriveRef; label: string; thing?: string } | null {
  if (ws.bench?.flow === flow && ws.bench.ref) return { ref: ws.bench.ref, label: ws.bench.label ?? "", ...(ws.bench.thing ? { thing: ws.bench.thing } : {}) };
  const subjects = [...scene.subjects].sort((a, b) => Number(b.address === ws.selection) - Number(a.address === ws.selection));
  for (const s of subjects) {
    const f = s.facts.find((x) => x.why?.flow === flow);
    // Read at the campaign's now, as a draft is tried there.
    if (f?.why) return { ref: { flow, inputs: f.why.inputs, ...(f.why.world ? { world: f.why.world } : {}) }, label: s.label, thing: s.address };
  }
  // A chain of the campaign's own (CT2): what the kernel read for the selected thing, else for the first it ran for.
  if (doc?.attach) {
    const rows = Object.values(ws.own ?? {}).flat().filter((r) => r.flow === flow);
    const r = rows.find((x) => x.thing === ws.selection) ?? rows.find((x) => !x.held);
    const s = r && scene.subjects.find((x) => x.address === r.thing);
    if (r && s) return { ref: { flow, inputs: Object.fromEntries(Object.entries(r.inputs).map(([k, v]) => [k, { value: v! }])) }, label: s.label, thing: s.address };
  }
  if (doc?.inputs.length && doc.inputs.every(givenByWorld)) {
    if (scene.fixture) return { ref: { flow, inputs: {}, world: { fixture: "Earth" } }, label: "Earth, as an example" };
    const w = subjects.find((s) => s.address === ws.selection && s.orbit && s.kind !== "star") ?? scene.subjects.find((s) => s.kind === "planet");
    if (w) return { ref: { flow, inputs: {}, world: { system: scene.system, body: w.address } }, label: w.label, thing: w.address };
  }
  // CT1: any other flow, for the star or world selected in a real system: the kernel reads its inputs from what it knows.
  const s = !scene.fixture && doc && !doc.inputs.some(givenByWorld) && scene.subjects.find((x) => x.address === ws.selection && (x.kind === "star" || x.orbit));
  if (s) return { ref: { flow, inputs: {}, world: { system: scene.system, body: s.address } }, label: s.label, thing: s.address };
  return null;
}

/** An input the kernel fills from a world (`climate.conditions`, `climate.key`), not a number anyone types. */
export const givenByWorld = (i: { kind: string }): boolean => i.kind === "climate.conditions" || i.kind === "climate.key";

/** Kernel validation text with its Rust debug forms turned into words ("Some((0.25, 0.67))" → "0.25 to 0.6667"). */
export function readable(message: string): string {
  const n = (x: string) => String(Number(Number(x).toPrecision(4)));
  if (/is not a surface body of/.test(message)) return "this world has no ground whose climate can be read";
  return message.replace(/Some\(\((-?[\d.e+-]+), (-?[\d.e+-]+)\)\)/g, (_, a: string, b: string) => `${n(a)} to ${n(b)}`);
}
