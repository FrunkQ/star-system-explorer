// A star's whole span on the universe's line (Alex, 28 Dec 2026: "show its own death in that view... so its obvious how
// long it will live in the future + system settling down time"): how long its young system took to settle, and when each
// of its stars dies. Both are the kernel's: the settling time is the formation run's own (`upheaval.settled_myr`, when
// the worlds' orbits stop crossing), so a system that was imported or entered by hand has none, and says why; a death is
// where the star's life line hands over to what it leaves (the run's `life.t_end`, else `describe_star`). Nothing here
// is estimated, and a time the kernel does not give is left out. Reads only.
import { formationOf } from "./formation-record.ts";
import type { Describe } from "./star-chooser.ts";
import type { SystemScene } from "./scene.ts";

export interface StarSpan {
  system: string;
  /** Years after the star formed when the system had settled; null when the kernel has no formation run to read it from. */
  settled_yr: number | null;
  /** Why there is no settling time, in words. */
  settled_why?: string;
  /** Each star's death, years after it formed; null for one that never dies (a brown dwarf only cools) or is not known. */
  deaths: { label: string; at_yr: number | null }[];
}

/** What counts as a system's star: a living one, a brown dwarf, or what one left. */
export const STAR_KINDS_SHOWN: readonly string[] = ["star", "brown_dwarf", "remnant"];

type Reader = Parameters<typeof formationOf>[0] & { describeStar?: Describe };

export async function readStarSpan(session: Reader, scene: Pick<SystemScene, "system" | "subjects">): Promise<StarSpan> {
  const made = await formationOf(session, scene.system);
  const run = made.kind === "run" ? (made.run.run as unknown as { upheaval?: { settled_myr?: number | null }; history: { stars?: { address: string; life?: { t_end?: number } }[] } }) : null;
  const settled = run?.upheaval?.settled_myr;
  const deaths: StarSpan["deaths"] = [];
  for (const s of scene.subjects.filter((x) => STAR_KINDS_SHOWN.includes(x.kind))) {
    const kept = run?.history.stars?.find((x) => x.address === s.address)?.life?.t_end;
    if (kept !== undefined && kept > 0) {
      deaths.push({ label: s.label, at_yr: kept * 1e6 });
      continue;
    }
    const n = (field: string) => s.facts.find((f) => f.field === field)?.value;
    const mass = n("mass_sun");
    const feh = n("metallicity");
    // A remnant's mass is what was left, not what it was born with, so its life line cannot be read back from it.
    // Its phases are the same whatever age it is described at.
    const d = s.kind !== "remnant" && typeof mass === "number" && session.describeStar ? await session.describeStar(mass, 1e6, typeof feh === "number" ? feh : undefined) : null;
    deaths.push({ label: s.label, at_yr: d?.ok ? (d.star.remnant.from_yr ?? null) : null });
  }
  return {
    system: scene.system,
    settled_yr: typeof settled === "number" && settled > 0 ? settled * 1e6 : null,
    ...(typeof settled === "number" && settled > 0 ? {} : { settled_why: made.kind === "run" ? "Its formation run records no settling time." : made.why }),
    deaths,
  };
}
