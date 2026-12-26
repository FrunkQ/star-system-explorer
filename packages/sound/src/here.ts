// What there is to hear where the picture stands (AS3, AS4). The ground view says it; the sound control, if the user has
// sound on, plays it. Nothing is made, fetched or asked for until someone listens.
import type { Falls, FlashAsk, SoundAir } from "../../ui-contract/src/index.ts";
import type { HullSpec } from "./hull.ts";

/** What changes from moment to moment. */
export interface HeardNow {
  /** The clock the flashes come on, s; the same one the picture's lightning uses. */
  time_s: number;
  /** The air past the listener, or past the hull they are in, m/s. */
  speed_m_s: number;
  /** That air's density against the ground's. */
  thinner: number;
  /** False above the cloud the rain falls from. */
  under_cloud: boolean;
  /** The hull's load, a share of what it is built to bear; null where there is no hull round the listener. */
  load: number | null;
}
export interface HeardHere {
  key: string;
  air: SoundAir;
  falls: Falls | null;
  lightning: FlashAsk | null;
  hull: HullSpec | null;
  now(): HeardNow;
}

let place: HeardHere | null = null;
const listeners = new Set<(p: HeardHere | null) => void>();

/** Say what is heard here; null when the picture leaves. */
export function hearHere(p: HeardHere | null): void {
  place = p;
  for (const f of listeners) f(p);
}
/** Be told now and at every change. Returns the way to stop. */
export function onHeard(f: (p: HeardHere | null) => void): () => void {
  listeners.add(f);
  f(place);
  return () => void listeners.delete(f);
}
