// What the icy bodies of a system give off, for True (track SB5): the kernel's `comet_light` asked of every body small
// enough to lose its gas, once to learn which have ice to wake, and of those again as they move on.
import type { CometLight } from "../../../renderer/src/index.ts";
import type { Body3D } from "./bodies.ts";

export interface CometReader {
  cometLight(ask: { system: string; body: string; at_s?: bigint }): Promise<{ ok: true; comet: unknown } | { ok: false; code: string; message: string }>;
}

/**
 * Nothing larger than this is asked about, metres in radius: water vapour leaves ice at under a kilometre a second, and
 * no body this size or larger of ice or rock lets that go. Only saves asking: the kernel's chain says what wakes.
 */
export const HOLDS_ITS_GAS_M = 1.2e6;
/** A comet is asked for again once it has gone this share of its distance from its star. */
export const ASK_AGAIN = 0.01;

/** One body's light as last read: null where it has no ice to ask about. */
export interface CometKept {
  light: CometLight | null;
  at_s: number;
  /** How long it stays good for, seconds. */
  good_s: number;
}

/** The bodies to ask about at `at_s` (clock seconds): not yet asked, or moved on since. */
export function cometsToAsk(bodies: readonly Body3D[], kept: ReadonlyMap<string, CometKept>, at_s: number): string[] {
  return bodies
    .filter((b) => b.parent !== null && !b.star && !b.open && !b.leaving && (b.radius_m ?? 0) > 0 && b.radius_m! < HOLDS_ITS_GAS_M)
    .filter((b) => {
      const k = kept.get(b.id);
      return !k || (k.light !== null && Math.abs(at_s - k.at_s) > k.good_s);
    })
    .map((b) => b.id);
}

/** One body asked. A refusal (no orbit by date, no mass on record) is an answer: nothing to draw. */
export async function readComet(k: CometReader, system: string, body: string, at: bigint, at_s: number): Promise<CometKept> {
  const r = await k.cometLight({ system, body, at_s: at });
  const c = r.ok ? (r.comet as CometLight) : null;
  if (!c?.activity?.volatiles?.length) return { light: null, at_s, good_s: Infinity };
  return { light: c, at_s, good_s: (ASK_AGAIN * Math.hypot(...c.r_m)) / Math.max(1, Math.hypot(...c.v_m_s)) };
}
