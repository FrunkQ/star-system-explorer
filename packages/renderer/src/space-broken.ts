// A ship broken up, as a picture (DS1): the parts of its build gone their ways in the pieces the kernel says (sse-nav
// `breakup`), each turning as it goes, and what its debris, ice and flash need. Where each piece is and how fast it
// goes are the kernel's; between two readings it is carried on straight.
import { Matrix4, Vector3 } from "three";
import type { ShipBroken } from "../../ui-contract/src/index.ts";
import { frameOf } from "./ship-build.ts";
import { MAX_DRAWN_RPM } from "./ship-states.ts";
import { dot, type V3 } from "./space-stand.ts";
import type { SpaceModel } from "./space-built.ts";

export interface BrokenDrawn {
  /** What this break is known by, so its debris is laid out once. */
  key: string;
  /** Seconds since it broke. */
  after_s: number;
  /** By piece: from the build as it was built to where that piece is now, in the build's frame. */
  pieces: readonly Matrix4[];
  /** What its debris comes from: the middle of each piece, and of each blast with its share of the energy, metres in the build's frame. */
  from: readonly V3[];
  /** What shines: charges, and tanks whose fuel met what burns it. Gas that only bursts out does not. */
  flashes: readonly { at: V3; energy_j: number; after_s: number }[];
  /** The tanks its liquids flew from, each with its share. */
  spills: readonly { at: V3; share: number }[];
  cloud: ShipBroken["cloud"];
  /** How far out its furthest piece and its ice have got, metres. */
  reach_m: number;
  /** One soft glow instead of a flash (reduced motion). */
  calm: boolean;
}

const models = new WeakMap<SpaceModel, Map<number, SpaceModel>>();

/** The same build in its pieces: what went to dust is gone, its lamps are out, and nothing holds or turns it now. */
export function brokenModel(m: SpaceModel, b: ShipBroken): SpaceModel {
  const by = models.get(m) ?? new Map<number, SpaceModel>();
  models.set(m, by);
  const had = by.get(b.at_s);
  if (had) return had;
  const piece = new Map(b.pieces.flatMap((p, i) => p.keys.map((k) => [k, i] as const)));
  const out: SpaceModel = {
    ...m,
    key: `${m.key}|broken ${b.at_s} ${b.pieces.map((p) => p.keys.length).join(" ")}`,
    placed: m.placed.filter((q) => piece.has(q.key)),
    lamps: [],
    // And dark inside: its rooms have no more power than its lamps.
    indoor: 0,
    // Its face was painted across pieces that now go their own ways.
    face: undefined,
    pose: { moved: m.pose?.moved ?? new Map(), gone: new Set(), leaving: new Set(), cables: [], spin: null, sections: [], turnsWith: piece },
  };
  by.set(b.at_s, out);
  return out;
}

/** `since_s`: how long since `b` was read. */
export function brokenDrawn(m: SpaceModel, b: ShipBroken, since_s: number, calm = false): BrokenDrawn {
  const after_s = Math.max(0, b.after_s + since_s);
  const dt = after_s - b.after_s;
  const inBuild = (p: Readonly<V3>): V3 => b.axes.map((a) => dot(a, p)) as V3;
  const build = (p: Readonly<V3>): V3 => [p[0] + m.centre_m[0], p[1] + m.centre_m[1], p[2] + m.centre_m[2]];
  let reach_m = m.radius_m + (b.cloud.ice_kg > 0 ? 2 * b.cloud.middle_m_s * after_s : 0);
  const pieces = b.pieces.map((p) => {
    const now = p.r_m.map((x, i) => x + p.goes_m_s[i]! * dt) as V3;
    reach_m = Math.max(reach_m, Math.hypot(...now) + m.radius_m);
    // No faster than an eye can follow, as every turning thing is drawn.
    const k = Math.min(1, MAX_DRAWN_RPM / 60 / (p.hz || 1));
    const turns = k < 1 ? p.hz * k * after_s : p.turns + p.hz * dt;
    const was = build(p.at_m);
    return new Matrix4()
      .makeTranslation(...build(inBuild(now)))
      .multiply(new Matrix4().makeRotationAxis(new Vector3(...p.axis), (turns % 1) * 2 * Math.PI))
      .multiply(new Matrix4().makeTranslation(-was[0], -was[1], -was[2]));
  });
  const burst = b.steps.filter((s) => s.what === "burst" && s.energy_j > 0);
  const all = burst.reduce((s, x) => s + x.energy_j, 0);
  return {
    key: `${b.at_s} ${b.energy_j}`,
    after_s,
    pieces,
    from: (b.pieces.length ? b.pieces.map((p) => p.at_m) : [b.cloud.at_m]).map(build),
    flashes: b.steps.filter((s) => s.energy_j > 0 && (s.what === "joint" || !!b.cloud.reacted)).map((s) => ({ at: build(s.at_m), energy_j: s.energy_j, after_s: s.after_s })),
    spills: burst.length ? burst.map((s) => ({ at: build(s.at_m), share: s.energy_j / all })) : [{ at: build(b.cloud.at_m), share: 1 }],
    cloud: b.cloud,
    reach_m,
    calm,
  };
}

/** Where the middle of each part is from the middle of the ship, metres in the build's frame: what the kernel breaks it up from. */
export function partMiddles(m: SpaceModel): Record<string, V3> {
  const at = new Vector3();
  return Object.fromEntries(
    m.placed.map((q) => {
      at.set(...frameOf(q).c);
      const moved = m.pose?.moved.get(q.key);
      if (moved) at.applyMatrix4(moved);
      return [q.key, [at.x - m.centre_m[0], at.y - m.centre_m[1], at.z - m.centre_m[2]] as V3];
    }),
  );
}
