// True prepared ahead (Alex 23 Dec 2026: "can we anticipate it may be pressed and these can be worked out when nothing
// else is happening in a quiet side buffer"). Once a page has been quiet for a while (nobody pressing, the browser idle,
// the tab in front) a worker with a device of its own draws one small scene of each kind True has (warm-scenes.ts), its
// shaders built in the background; the browser keeps them, and the view that opens True finds them there. One piece at a
// time, the likeliest first, and never on a device that draws in software or cannot build in the background: there it
// would take the time it is meant to save. Once a page. Presentation only.
import type { ClipmapTier } from "../ground-clipmap.ts";
import type { WarmAnswer, WarmAsk, WarmPiece } from "./warm-worker.ts";

/** Quiet for this long before each piece, ms: longer than the gap between two presses of someone at work. */
export const QUIET_MS = 3000;
/** The likeliest first: True is pressed on the system or on the way to a world, and the ground comes after a landing. */
export const PIECES: readonly WarmPiece[] = ["system", "world", "globe", "ground"];

const TIERS: readonly ClipmapTier[] = ["ultra", "high", "basic"];

/** What the preparing needs of the page; a stand-in in tests. */
export interface WarmHost {
  /** Resolves once the page has been quiet for `ms`; false when the page is going away. */
  quiet(ms: number): Promise<boolean>;
  /** Whether this device has a graphics card worth preparing. */
  able(): boolean;
  /** The ground's size on this device. */
  tier(): Promise<ClipmapTier>;
  worker(): { ask(q: WarmAsk): Promise<WarmAnswer>; close(): void };
}

/** Prepare True's shaders, one piece each time the page is quiet. Resolves with what was prepared. */
export async function prepareTrue(host: WarmHost): Promise<WarmAnswer[]> {
  const done: WarmAnswer[] = [];
  if (!(await host.quiet(QUIET_MS)) || !host.able()) return done;
  const w = host.worker();
  try {
    for (const piece of PIECES) {
      if (!(await host.quiet(QUIET_MS))) break;
      // Only the ground's shaders are written for the device's tier; finding it may measure the device, once. The tier
      // under it is prepared too: a heavy view, or a moving one, is drawn a step down.
      const tiers = piece === "ground" ? TIERS.slice(TIERS.indexOf(await host.tier())).slice(0, 2) : (["basic"] as const);
      for (const [i, tier] of tiers.entries()) {
        if (i && !(await host.quiet(QUIET_MS))) return done;
        const a = await w.ask({ piece, tier });
        if (!a.ok) return done;
        done.push(a);
      }
    }
  } finally {
    w.close();
  }
  return done;
}
