// A rocket on its pad and leaving it (LP3), made ready to draw: the pad, its arms and clamps, and each piece of the
// rocket as a thing of its own (ground-built.ts), and how each stands at a second of the climb. Pure.
import type { AscentPlan, PartsPalette, StageHome } from "../../ui-contract/src/index.ts";
import { builtModel, type BuiltStand, type BuiltThing } from "./ground-built.ts";
import { launchPad, noPad, type LaunchLook, type LaunchPad } from "./launch-pad.ts";
import type { Library } from "./materials/library.ts";
import { padCloud, type PadFire, type Puff } from "./launch-fire.ts";
import { ridden, type Ridden } from "./float-ride.ts";
import type { StagedRocket } from "./rocket-stages.ts";
import type { BuildRecipe } from "./ship-build.ts";
import type { Surface } from "./ship-mesh.ts";
import { armsShut, armsShutBy, armsWait, bodiesWithHome, hangsAt } from "./stage-home.ts";
import { ARM_BACK_DEG, padMoves } from "./takeoff-film.ts";

type V3 = [number, number, number];
type Albedo = Partial<Record<Surface, readonly number[]>>;

export interface LaunchScene {
  pad: LaunchPad;
  rocket: StagedRocket;
  /** Everything that stands or flies, in one fixed order. */
  things: BuiltThing[];
  /** The ground under the pad's foot and the rocket's nozzles as it stands, site frame, metres. */
  ground_z: number;
  foot_z: number;
  /** Where the nozzles of a stage that flies home hang once the arms have it. */
  end_z: number;
  /** How far the slab goes down to the lowest ground under it. */
  foundation_m: number;
  /** It stands in a liquid: `ground_z` is that liquid's surface. */
  afloat: boolean;
}

/** Where a rocket is held on a pad: at its widest foot. */
export const padRocket = (r: StagedRocket) => ({ length_m: r.flown.length_m, width_m: r.foot_m, widths_m: r.widths_m });

/** The pad a rocket stands on; a catch tower's arms wait where they will take the stage that flies home. */
export function padFor(rocket: StagedRocket, look: LaunchLook, held_m?: number): LaunchPad {
  if (look === "afloat") return noPad(padRocket(rocket));
  const wait = armsWait(rocket, held_m);
  return launchPad({ look, rocket: padRocket(rocket), ...(wait !== undefined ? { catch: { at_m: wait } } : {}) });
}

export function launchScene(rocket: StagedRocket, build: BuildRecipe, look: LaunchLook, palette: PartsPalette, albedo: Albedo, ground: { hi: number; lo: number }, forms?: Library, held_m?: number): LaunchScene | null {
  const pad = padFor(rocket, look, held_m);
  const moving = [...(pad.moves.catch?.arms ?? []).map((a) => a.key), ...pad.moves.arms.map((a) => a.key), ...pad.moves.clamps.map((c) => c.key)];
  // What is clipped to an arm or a clamp goes with it.
  const goesWith = (key: string): string | null => {
    for (let k: string | undefined = key; k !== undefined; k = pad.build.parts.find((p) => p.key === k)?.on) if (moving.includes(k)) return k;
    return null;
  };
  const sets = new Map<string | null, Set<string>>([[null, new Set()], ...moving.map((k): [string, Set<string>] => [k, new Set()])]);
  for (const p of pad.build.parts) sets.get(goesWith(p.key!))!.add(p.key!);
  const things: BuiltThing[] = [];
  const thing = (id: string, name: string, model: BuiltThing["model"] | null) => model && things.push({ id, name, at_m: [0, 0], model, wrecked: false });
  if (look !== "afloat") thing("pad", "launch pad", builtModel(pad.build, palette, albedo, 28, { only: sets.get(null)! }));
  for (const k of moving) thing(`pad/${k}`, k, builtModel(pad.build, palette, albedo, 12, { only: sets.get(k)! }));
  // A pad that waits for a craft coming down has nothing standing on it.
  if (held_m === undefined) for (const b of rocket.bodies) thing(`rocket/${b.key}`, b.name, builtModel(build, palette, albedo, 40, { only: new Set(b.parts), ...(forms ? { forms } : {}) }));
  if (look === "afloat" ? !things.length : things[0]?.id !== "pad") return null;
  return { pad, rocket, things, ground_z: ground.hi, foot_z: ground.hi + pad.stand_m, end_z: ground.hi + hangsAt(rocket, pad, held_m), foundation_m: ground.hi - ground.lo + 0.3, afloat: look === "afloat" };
}

const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** Standing's axes (up, east, north) turned the shortest way until the first points along `nose`. */
export function turnedTo(nose: V3): BuiltStand["axes"] {
  const v = cross([0, 0, 1], nose);
  const c = nose[2];
  const k = 1 / Math.max(1e-6, 1 + c);
  const turn = (a: V3): V3 => {
    const d = v[0] * a[0] + v[1] * a[1] + v[2] * a[2];
    const x = cross(v, a);
    return [a[0] * c + x[0] + v[0] * d * k, a[1] * c + x[1] + v[1] * d * k, a[2] * c + x[2] + v[2] * d * k];
  };
  const x = turn([0, 0, 1]);
  const y = turn([1, 0, 0]);
  return [x, y, cross(x, y)];
}

/** How everything stands at a second of the climb, in the scene's order. */
export function launchStands(s: LaunchScene, p: AscentPlan, t_s: number, home: StageHome | null = null, ride: Ridden | null = null): BuiltStand[] {
  const poses = new Map(bodiesWithHome(p, s.rocket, home, s.foot_z, s.end_z, t_s).map((b) => [`rocket/${b.key}`, b]));
  const pad = padStands(s, padMoves(s.pad.moves.arms.length, p, t_s), armsShut(home, t_s));
  return s.things.map((t, i): BuiltStand => {
    const pose = poses.get(t.id);
    if (!pose) return pad[i]!;
    const stand = { origin: pose.at, axes: turnedTo(pose.nose), foundation_m: 0 };
    return ride ? ridden(stand, ride, s.ground_z) : stand;
  });
}
/** How an empty pad stands for a craft its arms take at `held_s`: everything else is swung out of its way. */
export const catchStands = (s: LaunchScene, held_s: number, t_s: number): BuiltStand[] => padStands(s, { arms: s.pad.moves.arms.map(() => ARM_BACK_DEG), clamps: 1 }, armsShutBy(held_s, t_s));

/** The pad and what moves on it: its arms and clamps so far back, the catching arms so far shut. */
function padStands(s: LaunchScene, moves: ReturnType<typeof padMoves>, shut: number): BuiltStand[] {
  const up: BuiltStand["axes"] = [[0, 0, 1], [1, 0, 0], [0, 1, 0]];
  return s.things.map((t): BuiltStand => {
    const stand = { origin: [0, 0, s.ground_z] as V3, axes: up, foundation_m: t.id === "pad" ? s.foundation_m : 0 };
    const i = s.pad.moves.arms.findIndex((a) => t.id === `pad/${a.key}`);
    if (i >= 0) {
      // About the upright line it hangs on, away from the rocket: the way that clears it.
      const [y, z] = s.pad.moves.arms[i]!.hinge;
      const a = (-Math.sign(y || 1) * moves.arms[i]! * Math.PI) / 180;
      const [c, d] = [Math.cos(a), Math.sin(a)];
      return { ...stand, origin: [y - (c * y + d * z), z - (-d * y + c * z), s.ground_z], axes: [[0, 0, 1], [c, -d, 0], [d, c, 0]] };
    }
    const caught = s.pad.moves.catch;
    const j = caught?.arms.findIndex((a) => t.id === `pad/${a.key}`) ?? -1;
    if (caught && j >= 0) {
      const { hinge: [y, z], now_deg } = caught.arms[j]!;
      const by = (caught.open_deg + (caught.holding_deg - caught.open_deg) * shut - now_deg) * (Math.PI / 180);
      // In toward each other: each the other way round.
      const [c, d] = [Math.cos(by), -Math.sign(y) * Math.sin(by)];
      return { ...stand, origin: [y - (c * y - d * z), z - (d * y + c * z), s.ground_z], axes: [[0, 0, 1], [c, d, 0], [-d, c, 0]] };
    }
    const k = s.pad.moves.clamps.find((q) => t.id === `pad/${q.key}`);
    if (k && moves.clamps > 0) {
      // Fallen back about its foot, out from the rocket.
      const a = (28 * moves.clamps * Math.PI) / 180;
      const h = (k.clock_deg * Math.PI) / 180;
      const [oy, oz] = [Math.sin(h), Math.cos(h)];
      const [lo, hi] = t.model.bounds;
      const foot: V3 = [lo[0], (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
      const lean = (v: V3): V3 => {
        // Site frame: up and out turn into each other, the way across them stays.
        const o = v[0] * oy + v[1] * oz;
        const [o2, u2] = [o * Math.cos(a) + v[2] * Math.sin(a), v[2] * Math.cos(a) - o * Math.sin(a)];
        return [v[0] + (o2 - o) * oy, v[1] + (o2 - o) * oz, u2];
      };
      const axes: BuiltStand["axes"] = [lean([0, 0, 1]), lean([1, 0, 0]), lean([0, 1, 0])];
      const at: V3 = [foot[1], foot[2], s.ground_z + foot[0]];
      return { ...stand, axes, origin: [0, 1, 2].map((j) => at[j]! - axes[0][j]! * foot[0] - axes[1][j]! * foot[1] - axes[2][j]! * foot[2]) as V3 };
    }
    return stand;
  });
}

/** The pad's cloud for a climb from it. */
export function launchCloud(s: LaunchScene, p: AscentPlan, wind: readonly [number, number], key: string): (t_s: number) => Puff[] {
  return padCloud(p, launchFire(s, wind), key);
}
export const launchFire = (s: LaunchScene, wind: readonly [number, number]): PadFire => ({ ground_z: s.ground_z, foot_z: s.foot_z, mouth_m: 0.5 * s.pad.radius_m, foot_m: s.rocket.foot_m, ways: s.pad.flame, length_m: s.rocket.flown.length_m, wind, ...(s.afloat ? { liquid: true } : {}) });
