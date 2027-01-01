// The ground's sounds made off the page's own thread (AS4): a long roll of thunder is a hundred thousand stretches, and
// a hull's creak runs through a hundred filters.
import type { Falls, Flash, SoundAir } from "../../ui-contract/src/index.ts";
import { hullSound, type HullKind, type HullSpec } from "./hull.ts";
import { rainLoop } from "./rain-sound.ts";
import { thunder } from "./thunder.ts";

export type GroundWork =
  | { op: "thunder"; flash: Flash; cloud_m: number; air: SoundAir; rate: number; ear_m?: number }
  | { op: "rain"; falls: Falls; air: SoundAir; rate: number; on_hull: boolean }
  | { op: "hull"; hull: HullSpec; kind: HullKind; strength: number; key: string; rate: number };
export interface GroundMade {
  samples: Float32Array | null;
  delay_s: number;
  pan: number;
  /** How near the nearest of it is, m (thunder). */
  near_m: number;
}
export type GroundAnswer = GroundMade & { id: number };

export function makeGround(q: GroundWork): GroundMade {
  if (q.op === "rain") return { samples: rainLoop(q.falls, q.air, q.rate, 4, q.on_hull), delay_s: 0, pan: 0, near_m: 0 };
  if (q.op === "hull") {
    const h = hullSound(q.hull, q.kind, q.strength, q.key, q.rate);
    return { samples: h.samples, delay_s: 0, pan: h.pan, near_m: 0 };
  }
  const t = thunder(q.flash, q.cloud_m, q.air, q.rate, q.ear_m);
  // North up, east right: which way it lies.
  const far = Math.hypot(q.flash.x, q.flash.y) || 1;
  return { samples: t?.samples ?? null, delay_s: t?.delay_s ?? 0, pan: q.flash.x / far, near_m: t?.nearest_m ?? 0 };
}

const here = globalThis as unknown as { document?: unknown; postMessage?(m: unknown, t: Transferable[]): void; onmessage?: ((ev: MessageEvent<GroundWork & { id: number }>) => void) | null };
if (typeof WorkerGlobalScope !== "undefined" && !here.document) {
  here.onmessage = (ev) => {
    const made = makeGround(ev.data);
    here.postMessage!({ ...made, id: ev.data.id }, made.samples ? [made.samples.buffer as ArrayBuffer] : []);
  };
}
declare const WorkerGlobalScope: unknown;
