// What is left of the old request workflow once physics changes became change sets (track BE, changes.ts): a request
// (Orac's, or a sample) is declined here or opened as the draft there; the bench's inputs and kernel words in plain
// text. Nothing here builds or adopts a pack, and nothing re-bases a check.
import type { Workspace } from "./view.ts";
import type { DeriveRef } from "./session.ts";
import type { SystemScene } from "./scene.ts";

/** Decline a request. Nothing changes in the physics. */
export function declineRequest(ws: Workspace, id: string): void {
  const r = ws.requests.find((x) => x.id === id);
  if (r && (r.status === "draft" || r.status === "opened")) ws.fileRequest({ ...r, status: "declined" });
}

/**
 * Real inputs to show a flow with: the bench's own, else those of a derived
 * fact of the selected subject, else of the first subject the flow serves.
 */
export function benchRef(scene: SystemScene, ws: Workspace, flow: string): { ref: DeriveRef; label: string } | null {
  if (ws.bench?.flow === flow && ws.bench.ref) return { ref: ws.bench.ref, label: ws.bench.label ?? "" };
  const subjects = [...scene.subjects].sort((a, b) => Number(b.address === ws.selection) - Number(a.address === ws.selection));
  for (const s of subjects) {
    const f = s.facts.find((x) => x.why?.flow === flow);
    if (f?.why) return { ref: { flow, inputs: f.why.inputs }, label: s.label };
  }
  return null;
}

/** Kernel validation text with its Rust debug forms turned into words ("Some((0.25, 0.67))" → "0.25 to 0.6667"). */
export function readable(message: string): string {
  const n = (x: string) => String(Number(Number(x).toPrecision(4)));
  return message.replace(/Some\(\((-?[\d.e+-]+), (-?[\d.e+-]+)\)\)/g, (_, a: string, b: string) => `${n(a)} to ${n(b)}`);
}
