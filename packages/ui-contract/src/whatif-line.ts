// The session as a view reads it while a what-if is open (ED17): every read of a world or its system answers for the
// what-if, so the World screen's globe, map, weather, heat and life show what is being tried, as the chart does. Writes
// and everything else go to the session as they are. What is kept is filed by the kernel's own key of what a world is
// drawn from, read on the same line, so a what-if's picture never stands in for the campaign's.
import type { ViewSession } from "./session.ts";

type Fn = (...a: unknown[]) => unknown;
/** Reads that take the what-if as an argument of its own, and which argument it is. */
const PLACED: Readonly<Record<string, number>> = { pictureKey: 2, surfaceTiles: 2, coarseGround: 3, surfaceTilesAt: 3, surfaceLandmarks: 3, surveyHeat: 2, resolvedSystem: 2, bodyResult: 3 };
/** Reads that take it in what they ask, and where that is. */
const ASKED: Readonly<Record<string, number>> = { surveyClimate: 2, surfaceFrames: 0, weather: 0, livingCover: 0, groundCharacter: 0, readField: 0, ringStructure: 0, lifeView: 0, readWorldStack: 0, surveyCaves: 0, recordCaves: 0, planDescent: 0, planAscent: 0, planHop: 0, fuelLoads: 0 };

const lines = new WeakMap<ViewSession, Map<string, ViewSession>>();
const campaigns = new WeakMap<ViewSession, ViewSession>();

/** The campaign's own session behind `session`: what anything that leaves this machine is read from, what-if or not. */
export const campaignOf = (session: ViewSession): ViewSession => campaigns.get(session) ?? session;

/** `session` with its world reads on the what-if `branch`; the session itself with none open. */
export function onWhatIf(session: ViewSession, branch: string | undefined): ViewSession {
  if (!branch) return session;
  let mine = lines.get(session);
  if (!mine) lines.set(session, (mine = new Map()));
  const had = mine.get(branch);
  if (had) return had;
  const made = new Map<PropertyKey, Fn>();
  const line: ViewSession = new Proxy(session, {
    get(t, p) {
      const v = Reflect.get(t, p, t) as unknown;
      if (typeof v !== "function") return v;
      const kept = made.get(p);
      if (kept) return kept;
      const run = (v as Fn).bind(t);
      const fn = through(String(p), run, branch, () => line);
      made.set(p, fn);
      return fn;
    },
  });
  // One what-if is open at a time.
  mine.clear();
  mine.set(branch, line);
  campaigns.set(line, session);
  return line;
}

function through(name: string, run: Fn, branch: string, line: () => ViewSession): Fn {
  // Work run in the urgent lane is handed the session again.
  if (name === "urgently") return (work) => run(() => (work as Fn)(line()));
  const at = PLACED[name];
  if (at !== undefined)
    return (...a) => {
      while (a.length <= at) a.push(undefined);
      a[at] ??= branch;
      return run(...a);
    };
  const ask = ASKED[name];
  if (ask !== undefined)
    return (...a) => {
      const o = a[ask] as Record<string, unknown> | undefined;
      // A sample world is no part of the campaign. (The climate's world is named beside its ask.)
      if (name !== "surveyClimate" && o?.system === undefined && o?.body === undefined) return run(...a);
      while (a.length <= ask) a.push(undefined);
      a[ask] = { branch, ...o };
      return run(...a);
    };
  return run;
}
