// A craft as something that sounds (FS2): its engines, its size and its hull, from the figures it is flown with. Any
// craft that lands, climbs or flies comes through here, so a new design sounds right without anyone tuning it.
import { constant, type AscentPlan, type AscentSample } from "../../ui-contract/src/index.ts";
import { mouthFor_m, type CraftSound, type EngineGroup } from "./flight-laws.ts";
import { hullOf, landerHull } from "./lander-hull.ts";

/** Standard gravity, by which a specific impulse in seconds is quoted, m/s². */
const G0 = constant("g0");
interface Engines {
  thrust_n?: number | null;
  isp_s?: number | null;
  vacuum_thrust_n?: number | null;
  vacuum_isp_s?: number | null;
}
/** Engines alike, `each` of them pushing as quoted; `mouth_m` where the design says how wide one is. */
export function engineGroup(e: Engines, mouths: number, each: boolean, mouth_m?: number): EngineGroup | null {
  const [push, isp] = [e.thrust_n || e.vacuum_thrust_n || 0, e.isp_s || e.vacuum_isp_s || 0];
  if (!(push > 0) || !(isp > 0)) return null;
  const n = Math.max(1, Math.round(mouths));
  const thrust_n = push * (each ? n : 1);
  return { thrust_n, exhaust_m_s: isp * G0, mouth_m: mouth_m && mouth_m > 0 ? mouth_m : mouthFor_m(thrust_n, n), mouths: n };
}

type Lander = Parameters<typeof landerHull>[0];
/** What comes down on a landing: the lander as the kernel flew it, its own length, and its engines' mouths where they are known. */
export function landerSound(l: Lander, long_m: number, bells?: { engines: number; exit_width_m: number } | null): CraftSound {
  const hull = landerHull(l);
  const g = l["engine"] ? engineGroup(l["engine"] as Engines, bells?.engines ?? 1, false, bells?.exit_width_m) : null;
  return { key: l.name, mass_kg: l.mass_kg, across_m: 2 * hull.radius_m, long_m: Math.max(1, long_m), engines: g ? [g] : [], hull, cabin: l["crew"] !== 0 };
}

/** What climbs: each stage's engines are a group (in the order `stageBurns` gives). */
export function rocketSound(p: Pick<AscentPlan, "rocket" | "mass_kg">): CraftSound {
  const { name, stages, length_m, width_m } = p.rocket;
  const engines = stages.map((s): EngineGroup => {
    const all = s.engines.map((e) => ({ e, g: engineGroup(e, e.count, true, e.exit_width_m) })).filter((x): x is { e: (typeof x)["e"]; g: EngineGroup } => !!x.g);
    const thrust_n = all.reduce((a, x) => a + x.g.thrust_n, 0);
    const mouths = all.reduce((a, x) => a + x.g.mouths, 0);
    // Unlike engines on one stage are heard as one group: each counts by its push.
    const by = (f: (g: EngineGroup) => number) => (thrust_n > 0 ? all.reduce((a, x) => a + f(x.g) * x.g.thrust_n, 0) / thrust_n : 0);
    return { thrust_n, exhaust_m_s: by((g) => g.exhaust_m_s), mouth_m: Math.max(0.05, by((g) => g.mouth_m)), mouths: Math.max(1, mouths) };
  });
  // The film's camera aboard rides on the hull, not in a cabin.
  return { key: name, mass_kg: p.mass_kg, across_m: width_m, long_m: length_m, engines, hull: hullOf(name, p.mass_kg, width_m / 2), cabin: false };
}
/** What each stage's engines give at a moment of the climb, 0 to 1. Strap-ons burn beside the stage they stand by until
 * fewer engines are lit than both have. Between two of the climb's samples a push can be coming up with no engine counted
 * lit yet: it is the whole stage's. */
export function stageBurns(p: Pick<AscentPlan, "rocket">, s: Pick<AscentSample, "stage" | "thrust" | "engines">): number[] {
  const { stages } = p.rocket;
  const count = (i: number): number => stages[i]!.engines.reduce((a, e) => a + e.count, 0);
  let core = s.stage;
  while (stages[core]?.beside) core++;
  const lit = core < stages.length ? [core] : [];
  if (lit.length && s.engines > count(core)) for (let i = core - 1; i >= 0 && stages[i]!.beside; i--) lit.push(i);
  const all = lit.reduce((a, i) => a + count(i), 0);
  return stages.map((_, i) => (lit.includes(i) ? (s.thrust * Math.min(all, s.engines || all)) / Math.max(1, all) : 0));
}
/** What of a climb is felt as a knock through its frame: letting go of the pad, an engine out, a stage or a cover parting, engines lighting in flight. */
const KNOCKS = new Set(["release", "engine-out", "staging", "shed", "lit"]);
export const climbKnocks = (p: Pick<AscentPlan, "ascent">, t_s: number): number => p.ascent.events.reduce((n, e) => n + (e.t_s <= t_s && KNOCKS.has(e.kind) ? 1 : 0), 0);
