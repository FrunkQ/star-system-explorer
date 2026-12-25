// What a collision left on the Grand Zoom's galaxy: its tails and the dwarfs in them, where they still show today, as
// the galaxy's own level draws them at rest.
import { PRESENT_S, type GalaxyChart, type GalaxyMotion, type GalaxyTails, type ViewSession } from "../../../ui-contract/src/index.ts";
import { MOTION, TAILS, tailsShow } from "../../../renderer/src/index.ts";

export type Pulled = { motion: GalaxyMotion; tails: GalaxyTails } | null;

/** Null where nothing shows today, or the session reads no tails: the galaxy is then drawn without them. */
export async function readPulled(s: Pick<ViewSession, "galaxyTails" | "galaxyMotion">, chart: GalaxyChart): Promise<Pulled> {
  const [tails, motion] = await Promise.all([s.galaxyTails?.(chart, TAILS.over_msun), s.galaxyMotion?.(chart, MOTION.over_msun)]);
  return tails && motion && tailsShow(tails, Number(PRESENT_S)) ? { motion, tails } : null;
}
