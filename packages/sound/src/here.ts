// What there is to hear where the picture stands (AS3, AS4, FS2). Whichever view is drawing says it; the sound control
// plays it. Nothing is made, fetched or asked for until someone listens. It is all plain figures, so a film script can
// keep them, a picture at a time, and have the same sound made afterwards (film-sound.ts).
import type { Falls, FlashAsk, SoundAir } from "../../ui-contract/src/index.ts";
import type { CraftSound, Growing } from "./flight-laws.ts";
import type { FlightNow } from "./flight-mix.ts";

/** What changes from moment to moment. */
export interface HeardNow {
  /** The clock the flashes come on, s; the same one the picture's lightning uses. */
  time_s: number;
  /** The open wind past someone standing here, m/s; 0 for a listener who rides along. */
  wind_m_s: number;
  /** False above the cloud the rain falls from. */
  under_cloud: boolean;
  /** How high over the ground the listener is, m. */
  up_m?: number;
  /** How closed the woods round the listener are, 0 to 1, and how tall. */
  woods?: Pick<Growing, "closure" | "canopy_m"> | null;
  /** The craft, and where it is heard from; null where there is none. */
  flight: FlightNow | null;
  /** How fast the picture's time runs against the watcher's: 1 is true, 0 stands still. */
  rate: number;
  /** How much of that is the flight's own clock easing into true time (a landing's: fast far out, true at the ground). 1 left out. */
  eases?: number;
}
export interface HeardPlace {
  key: string;
  air: SoundAir;
  falls: Falls | null;
  lightning: FlashAsk | null;
  /** What flies here, if anything does. */
  craft: CraftSound | null;
  /** The kinds of plants that grow here. */
  plants: Growing["kinds"] | null;
}
export interface HeardHere extends HeardPlace {
  now(): HeardNow;
}

/** No air at all: nothing outside is heard, and aboard only what comes through the frame. */
export const NO_AIR: SoundAir = { temperature_k: 0, pressure_bar: 0, density_kg_m3: 0, gases: {}, bands: [], voice: { tract_hz: 0, fold_share: 0, shout_pa: 0, shout_reach_m: 0 } };

/** Which sped-up time has no sound: the one rule for the app and films. A fast forward has none (Alex, 31 Dec 2026: "speed
 * up sections would not have sound"); a clock that only ever slows into true time is no fast forward, so a landing keeps
 * its sound all the way down (his pick the same day: "Only the fast forwards"). Time standing still has none either. */
const FORWARD = 1.1;
export const heardAt = (n: Pick<HeardNow, "rate" | "eases">): boolean => n.rate !== 0 && Math.abs(n.rate) / Math.max(1, n.eases ?? 1) <= FORWARD;

let place: HeardHere | null = null;
const listeners = new Set<(p: HeardHere | null) => void>();

/** Say what is heard here; null when the picture leaves. The place is copied plain: a page's own state is wrapped, and a
 * wrapped thing cannot be handed to another thread (a players' screen, 31 Dec 2026: no thunder, rain or creaks). */
export function hearHere(p: HeardHere | null): void {
  if (p) {
    const { now, ...rest } = p;
    p = { ...(JSON.parse(JSON.stringify(rest)) as typeof rest), now };
  }
  place = p;
  for (const f of listeners) f(p);
}
/** What is heard this moment, as plain figures: what a film script keeps for each picture. */
export function heardNow(): { place: HeardPlace; now: HeardNow } | null {
  if (!place) return null;
  const { now, ...rest } = place;
  return { place: rest, now: now() };
}
/** Be told now and at every change. Returns the way to stop. */
export function onHeard(f: (p: HeardHere | null) => void): () => void {
  listeners.add(f);
  f(place);
  return () => void listeners.delete(f);
}
