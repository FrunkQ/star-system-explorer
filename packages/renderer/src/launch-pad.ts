// A launch pad set out for a rocket (LP2; Alex 27 Dec 2026: "maybe even add a launch padmso we can see a takeoff
// vodeo"). Four ways of building one: `apollo`, after Launch Complex 39; `modern`, a low table with a slim walled tower
// and four lightning masts; `frontier`, a ring on legs where there is little to build with; `catch`, a lattice tower with two
// arms on a carriage that rides up it, to stack a rocket and to catch its stages as they come home (LP4). Everything is sized from the
// rocket that will stand there: its height, its width and how much it burns. The answer is an ordinary build of palette
// parts, so any campaign can stand it, change it in the Shipyard, or put a dozen in one place.
// The rocket's middle is the build's middle, its nozzles at `stand_m` above the build's foot. The flame goes out north and
// south (east and west at a catch tower, clear of its foot), the tower is on the north, the ramp comes up from the south. Pure: a script can call it.
import { armHalf, CARRIAGE, CATCHER, mastWidth, MOUNT } from "./launch-pieces.ts";
import type { BuildRecipe, BuiltPart } from "./ship-build.ts";

export const PAD_LOOKS = ["apollo", "modern", "frontier", "catch"] as const;
export type PadLook = (typeof PAD_LOOKS)[number];
export const PAD_WORDS: Record<PadLook, { label: string; says: string }> = {
  apollo: { label: "Apollo", says: "A raised pad with a flame trench, a steel mount and a tall red tower, as the Moon rockets left from" },
  modern: { label: "Modern", says: "A low mount, a slim walled tower with one crew arm, and four lightning masts" },
  frontier: { label: "Frontier", says: "A steel ring on legs over a cone, a light mast and two tanks: what a small place can build" },
  catch: { label: "Catch tower", says: "A lattice tower with two long arms on a carriage: they stack a rocket and catch its stages as they come home" },
};

/** Where a rocket stands to leave: on one of the pads, or in the liquid there, on its own hull (FL4). */
export type LaunchLook = PadLook | "afloat";
export const LAUNCH_LOOKS: readonly LaunchLook[] = [...PAD_LOOKS, "afloat"];
export const LAUNCH_WORDS: Record<LaunchLook, { label: string; says: string }> = {
  ...PAD_WORDS,
  afloat: { label: "Afloat", says: "No pad: it floats upright on its own hull in the liquid here, and lights its engines under the surface" },
};

/** The rocket a pad is for. */
export interface PadRocket {
  length_m: number;
  width_m: number;
  /** From its nozzles' ends up to where it can be held; missing: a third of its width. */
  hold_m?: number;
  /** Its width at heights above its nozzles, lowest first, [height, width]: arms reach in to a narrower stage. Missing: the same all the way. */
  widths_m?: [number, number][];
  /** Heights above its nozzles the arms reach for; missing: spread up it. */
  arms_m?: number[];
  /** What its tanks take, cubic metres each (the largest first); missing: from its size. */
  tanks_m3?: number[];
}
/** How a catch tower's two arms stand. `open`: swung wide, for a rocket to leave or a stage to come down between them;
 * `closed`: drawn in with room to spare round the rocket; `holding`: against the skin of what they hold. */
export const CATCH_STANDS = ["open", "closed", "holding"] as const;
export type CatchStand = (typeof CATCH_STANDS)[number];
export interface CatchArms {
  /** Missing: open. */
  stand?: CatchStand;
  /** Their rails' height over where a rocket's nozzles stand, metres: a stage held by pins so far up it hangs with them
   * there. Missing: a little over half the rocket's height. Kept to what the carriage can reach. */
  at_m?: number;
  /** How wide what they hold is, metres; missing: as wide as the rocket. */
  held_m?: number;
  /** Hinge to tip, metres; missing: from the rocket's width. */
  arm_m?: number;
}
export interface PadAsk {
  look: PadLook;
  rocket: PadRocket;
  name?: string;
  /** Without the ramp and the tanks: a pad among others that share them. */
  bare?: boolean;
  /** The `catch` look's arms; the other looks have none. */
  catch?: CatchArms;
  /** The tower's top over the ground, metres, where a real one is known (`catch` only); missing: from the rocket's height. */
  tower_m?: number;
}
/** A part of the pad that moves out of the rocket's way, by its key: what it swings about and how. */
export interface PadMoves {
  /** Arms swing about their own root's side, at the tower's face, all to the east, until they lie along it; clamps fall back from the hold. */
  arms: { key: string; hinge: [number, number]; height_m: number; crew?: boolean }[];
  clamps: { key: string; clock_deg: number }[];
  /** A catch tower's two arms and what carries them up it: hinged each about an upright line, their rails' top `rail_m`
   * over the build's foot, between `reach_m`. What they hold has its middle on the build's. Angles are in toward each
   * other from due south, degrees: as built (`now_deg`), wide open, and against something `held_m` wide. */
  catch?: { carriage: string; arms: { key: string; hinge: [number, number]; now_deg: number }[]; open_deg: number; holding_deg: number; held_m: number; arm_m: number; rail_m: number; reach_m: [number, number] };
}
export interface LaunchPad {
  build: BuildRecipe;
  /** The rocket's nozzles over the build's foot, metres. */
  stand_m: number;
  /** The tower's top over the build's foot, metres: what the rocket has cleared when its nozzles pass it. */
  clear_m: number;
  /** How far from the middle its slab reaches. */
  radius_m: number;
  /** Which way the flame leaves: unit [east, north] each; none, and it goes out all round. */
  flame: [number, number][];
  moves: PadMoves;
}

const PAINT = { concrete: "#A09C92", steel: "#8E9294", red: "#B4432C", white: "#DAD8D0", grey: "#6E7377", dark: "#3E4245", slab: "#7C7A72" } as const;
/** A catch tower beside its rocket: Starbase's first is 146 m (479 ft, the FAA's obstruction study 2021-ASW-4185-OE) for one 121.4 m tall. */
const TOWER_OVER = 1.205;
/** An arm's hinge stands this far out from the tower's face, metres, so that swung back it lies clear of the beams there. */
const HINGE_OUT = 0.15;
/** How far each arm swings out from due south to stand open. */
const OPEN_DEG = 50;
const clockOf = (y: number, z: number) => (((Math.atan2(y, z) * 180) / Math.PI) + 360) % 360;

/** Nothing is built for one that floats: what a pad is asked for, with only the rocket there. */
export const noPad = (r: PadRocket): LaunchPad => ({ build: { parts: [] } as unknown as BuildRecipe, stand_m: 0, clear_m: r.length_m, radius_m: r.width_m, flame: [], moves: { arms: [], clamps: [] } });

export function launchPad(ask: PadAsk): LaunchPad {
  const { look, rocket: r } = ask;
  const [L, D] = [Math.max(1, r.length_m), Math.max(0.3, r.width_m)];
  const hold = r.hold_m ?? D / 3;
  const parts: BuiltPart[] = [];
  const moves: PadMoves = { arms: [], clamps: [] };
  /** Stood on another part's top, its middle so far east and north of that part's. */
  const on = (key: string, part: string, under: string | null, y: number, z: number, length_m: number, radius_m: number, paint: string, more: Partial<BuiltPart> = {}) => {
    const out = Math.hypot(y, z);
    parts.push({ key, part, ...(under ? { on: under, place: "front" as const } : {}), ...(out > 1e-6 ? { ring_m: out, clock_deg: clockOf(y, z) } : {}), length_m, radius_m, paint, ...more });
  };
  /** A bank of lamps on a mast, on the side toward the rocket. */
  const lamp = (key: string, mast: string, y: number, z: number, along: number) => {
    const w = parts.find((p) => p.key === mast)!.radius_m!;
    parts.push({ key, part: "area-light", on: mast, place: "hull", along, clock_deg: (clockOf(y, z) + 180) % 360, out_m: mastWidth(w, along) - w });
  };
  const widthAt = (up: number) => (r.widths_m ?? []).filter(([h]) => h <= up).at(-1)?.[1] ?? D;
  // What the pad keeps to fill it with: a kerosene or methane rocket is nearly all tank.
  const tanks = r.tanks_m3 ?? [0.5, 0.3].map((k) => k * (Math.PI / 4) * D * D * L * 0.7);
  const ball = (m3: number) => Math.cbrt((3 * m3) / (4 * Math.PI)) + 0.3;
  /** Arms from a tower's south face to the rocket's skin. `face`: that face's north; `foot`: the tower's foot over the nozzles. */
  const arms = (tower: string, face: number, tall: number, foot: number, paint: string, wanted: number[]) => {
    wanted.forEach((up, i) => {
      const key = `arm-${i + 1}`;
      const reach = face - widthAt(up) / 2;
      if (!(reach > 0.5)) return;
      const deep = Math.max(1.6, Math.min(2.8, 0.024 * L));
      const mid = up - foot;
      if (!(mid > deep && mid < tall - deep)) return;
      parts.push({ key, part: "launch-arm", on: tower, place: "hull", along: mid / tall, clock_deg: 180, length_m: deep, radius_m: reach / 2, paint });
      moves.arms.push({ key, hinge: [armHalf(reach / 2, deep), face - HINGE_OUT], height_m: up, ...(i === wanted.length - 1 ? { crew: true } : {}) });
    });
  };

  if (look === "apollo") {
    // Launch Complex 39 round a rocket 10 m wide: the mound 14.6 m high, the mount on it 41 by 49 m, the tower 12 m square.
    const k = D / 10.06;
    const wide = 49.5 * k;
    const mound = 14.6 * k;
    const mount = 14.3 * k;
    const radius = 122 * k;
    on("slab", "slab", null, 0, 0, 0.6, radius, PAINT.slab);
    on("mound", "launch-mound", "slab", 0, 0, mound, wide, PAINT.concrete);
    const half = (20.5 * k * 24.5) / 20.5;
    const at = MOUNT.south * half;
    on("mount", "launch-mount", "mound", 0, at, mount, 20.5 * k, PAINT.steel);
    const stand = 0.6 + mound + mount;
    // The hole is under the rocket and the tower north of it, both on the mount.
    const across = D / 2 + 0.62 * 2 * k;
    for (const [i, c] of [0, 90, 180, 270].entries()) {
      const [y, z] = [across * Math.sin((c * Math.PI) / 180), across * Math.cos((c * Math.PI) / 180)];
      on(`clamp-${i + 1}`, "launch-clamp", "mount", y, z - at, hold, 1.2 * k, PAINT.red, { turn_deg: c });
      moves.clamps.push({ key: `clamp-${i + 1}`, clock_deg: c });
    }
    const tower = 1.05 * L;
    const w = 6.1 * k;
    const north = MOUNT.tower * half;
    on("tower", "launch-tower", "mount", 0, north, tower, w, PAINT.red);
    // Its arm is turned aside, as it is for a launch.
    on("crane", "launch-crane", "tower", 0, 0, 9 * k, 3 * k, PAINT.red, { turn_deg: 90 });
    on("rod", "launch-mast", "crane", 0, 0, 12 * k, 0.8 * k, PAINT.white);
    arms("tower", at + north - w, tower, 0, PAINT.red, r.arms_m ?? [0.13, 0.27, 0.38, 0.47, 0.56, 0.65, 0.73, 0.82, 0.9].map((s) => s * L));
    for (const [i, [y, z]] of ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).entries()) {
      const [my, mz] = [y * 0.76 * wide, z * 0.82 * 59.5 * k];
      on(`light-${i + 1}`, "launch-mast", "mound", my, mz, 38 * k, 1.5 * k, PAINT.white);
      lamp(`lamp-${i + 1}`, `light-${i + 1}`, my, mz, 0.84);
    }
    if (!ask.bare) {
      on("ramp", "launch-ramp", "slab", 0, -(59.5 * 0.94 + 146) * k, mound, 20 * k, PAINT.concrete);
      const far = 0.8 * radius;
      on("tank-1", "room-ball", "slab", -0.72 * far, 0.7 * far, 2.25 * ball(tanks[0]!), ball(tanks[0]!), PAINT.white);
      if (tanks[1]) on("tank-2", "room-ball", "slab", 0.72 * far, 0.7 * far, 2.25 * ball(tanks[1]), ball(tanks[1]), PAINT.white);
      on("water", "room-tank", "slab", 0.85 * far, -0.35 * far, 30 * k, 4 * k, PAINT.white);
    }
    return { build: { format: "sse.build/1", name: ask.name ?? "Apollo launch pad", parts }, stand_m: stand, clear_m: stand + tower + 9 * k, radius_m: radius, flame: [[0, 1], [0, -1]], moves };
  }

  if (look === "modern") {
    const mound = Math.max(2.5, 0.75 * D);
    const wide = Math.max(12, 3.6 * D);
    const table = Math.max(2, 0.8 * D);
    const tall = Math.max(0.62 * L, Math.min(L, 24));
    const w = Math.max(1.8, 0.36 * D);
    const radius = 2.1 * wide;
    on("slab", "slab", null, 0, 0, 0.6, radius, PAINT.slab);
    on("mound", "launch-mound", "slab", 0, 0, mound, wide, PAINT.concrete);
    const half = Math.max(5, 1.5 * D);
    const at = MOUNT.south * half * (24.5 / 20.5);
    on("mount", "launch-mount", "mound", 0, at, table, half, PAINT.dark);
    const across = D / 2 + 0.12 * D;
    for (const [i, c] of [0, 90, 180, 270].entries()) {
      const a = (c * Math.PI) / 180;
      on(`clamp-${i + 1}`, "launch-clamp", "mount", across * Math.sin(a), across * Math.cos(a) - at, hold, 0.12 * D, PAINT.grey, { turn_deg: c });
      moves.clamps.push({ key: `clamp-${i + 1}`, clock_deg: c });
    }
    const north = Math.max(D / 2 + w + 0.75 * D, at + half * (24.5 / 20.5) + w + 0.5);
    on("tower", "launch-clad", "mound", 0, north, tall + table, w, PAINT.white);
    arms("tower", north - w, tall + table, -table, PAINT.white, r.arms_m ?? [0.28 * tall, 0.93 * tall]);
    for (const [i, [y, z]] of ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).entries()) {
      const [my, mz] = [y * 1.32 * wide, z * 1.32 * wide];
      on(`mast-${i + 1}`, "launch-mast", "slab", my, mz, 1.35 * L + mound + table, Math.max(1.2, 0.02 * L), PAINT.white);
      lamp(`lamp-${i + 1}`, `mast-${i + 1}`, my, mz, 0.42);
    }
    if (!ask.bare) {
      const far = 1.72 * wide;
      on("tank-1", "room-ball", "slab", -far, 0.35 * far, 2.25 * ball(tanks[0]!), ball(tanks[0]!), PAINT.white);
      if (tanks[1]) on("tank-2", "room-tank", "slab", far, 0.35 * far, 3 * Math.cbrt(tanks[1] / (3 * Math.PI)), Math.cbrt(tanks[1] / (3 * Math.PI)), PAINT.white);
    }
    const stand = 0.6 + mound + table;
    return { build: { format: "sse.build/1", name: ask.name ?? "Launch pad", parts }, stand_m: stand, clear_m: 0.6 + mound + table + tall, radius_m: radius, flame: [[0, 1], [0, -1]], moves };
  }

  if (look === "catch") {
    const c = ask.catch ?? {};
    const mound = Math.max(2.5, 0.75 * D);
    const wide = Math.max(12, 3.6 * D);
    const table = Math.max(2, 0.8 * D);
    const radius = 2.1 * wide;
    const half = Math.max(5, 1.5 * D);
    on("slab", "slab", null, 0, 0, 0.6, radius, PAINT.slab);
    // The trench runs east to west, so the flame passes the tower's foot by. The mount is turned with it.
    on("mound", "launch-mound", "slab", 0, 0, mound, wide, PAINT.concrete, { turn_deg: 90 });
    const at = MOUNT.south * half * (24.5 / 20.5);
    on("mount", "launch-mount", "mound", at, 0, table, half, PAINT.dark, { turn_deg: 90 });
    const across = D / 2 + 0.12 * D;
    for (const [i, k] of [0, 90, 180, 270].entries()) {
      const a = (k * Math.PI) / 180;
      on(`clamp-${i + 1}`, "launch-clamp", "mount", across * Math.sin(a) - at, across * Math.cos(a), hold, 0.12 * D, PAINT.grey, { turn_deg: k });
      moves.clamps.push({ key: `clamp-${i + 1}`, clock_deg: k });
    }
    // The tower, and the carriage that goes round it.
    const w = Math.max(1.8, 0.67 * D);
    const round = w * CARRIAGE;
    const north = half + 1 + 0.45 * D + round;
    const tall = Math.max(ask.tower_m ?? TOWER_OVER * L, 0.7 * L) - 0.6 - mound;
    on("tower", "launch-tower", "mound", 0, north, tall, w, PAINT.dark);
    on("rod", "launch-mast", "tower", 0, 0, 0.09 * L, 0.2 * w, PAINT.white);
    // The arms: long enough to reach well past the rocket's middle from hinges on the carriage's front corners.
    const hinge = north - round;
    const arm = Math.max(c.arm_m ?? 3.1 * D, 1.25 * hinge);
    const thick = arm * CATCHER.half;
    const deep = arm * CATCHER.deep;
    const frame = 1.12 * deep;
    const reach: [number, number] = [deep + 0.06 * L - table, tall - table - 0.03 * L];
    const rail = Math.min(reach[1], Math.max(reach[0], c.at_m ?? 0.55 * L));
    const held = c.held_m ?? D;
    // An arm's inner face lies against a circle about the middle, or as near as the two tips can come to each other.
    const inward = (gap: number) => {
      const most = Math.asin(Math.min(1, Math.max(0, round - thick - 0.1) / arm));
      return (Math.min(most, Math.atan2(round, hinge) - Math.asin(Math.min(1, (gap / 2 + thick) / Math.hypot(round, hinge)))) * 180) / Math.PI;
    };
    const stand = c.stand ?? "open";
    const now = stand === "open" ? -OPEN_DEG : inward(stand === "closed" ? 1.35 * D : held);
    // Both are hung from the carriage, so that what moves it moves them.
    const mid = rail + table - deep / 2;
    parts.push({ key: "carriage", part: "launch-carriage", on: "tower", place: "hull", along: mid / tall, clock_deg: 180, out_m: -w - round, length_m: frame, radius_m: round, paint: PAINT.steel });
    const catching: NonNullable<PadMoves["catch"]>["arms"] = [];
    for (const [i, side] of [-1, 1].entries()) {
      const a = (now * Math.PI) / 180;
      const [y, z] = [side * (round - (arm / 2) * Math.sin(a)), -round - (arm / 2) * Math.cos(a)];
      parts.push({ key: `catch-${i + 1}`, part: "launch-catcher", on: "carriage", place: "hull", along: 0.5, clock_deg: clockOf(y, z), out_m: Math.hypot(y, z) - round - thick, turn_deg: side * now, length_m: deep, radius_m: thick, paint: PAINT.dark });
      catching.push({ key: `catch-${i + 1}`, hinge: [side * round, hinge], now_deg: now });
    }
    const foot = 0.6 + mound + table;
    moves.catch = { carriage: "carriage", arms: catching, open_deg: -OPEN_DEG, holding_deg: inward(held), held_m: held, arm_m: arm, rail_m: foot + rail, reach_m: [foot + reach[0], foot + reach[1]] };
    // The arm that fills the upper stage: only while the carriage is not in its way and there is a whole rocket to fill.
    if (stand === "open") arms("tower", north - w, tall, -table, PAINT.dark, (r.arms_m ?? [0.63 * L]).filter((up) => Math.abs(up + table - mid) > frame / 2 + 1.5));
    for (const [i, side] of [-1, 1].entries()) {
      const [my, mz] = [side * 1.32 * wide, -1.32 * wide];
      on(`mast-${i + 1}`, "launch-mast", "slab", my, mz, Math.max(9, 0.4 * L), Math.max(0.8, 0.014 * L), PAINT.white);
      lamp(`lamp-${i + 1}`, `mast-${i + 1}`, my, mz, 0.8);
    }
    if (!ask.bare) for (const [i, m3] of tanks.slice(0, 2).entries()) {
      const wideOf = Math.cbrt(m3 / (4 * Math.PI));
      on(`tank-${i + 1}`, "room-tank", "slab", (i ? 1 : -1) * 1.1 * wide, 1.4 * wide, 4 * wideOf, wideOf, PAINT.white);
    }
    return { build: { format: "sse.build/1", name: ask.name ?? "Launch pad with a catch tower", parts }, stand_m: foot, clear_m: 0.6 + mound + tall, radius_m: radius, flame: [[1, 0], [-1, 0]], moves };
  }

  const ring = Math.max(1.5, 0.75 * D);
  const table = Math.max(1.6, 0.55 * D);
  const radius = Math.max(9, 2.6 * D);
  on("slab", "slab", null, 0, 0, 0.6, radius, PAINT.slab);
  on("ring", "launch-ring", "slab", 0, 0, table, ring, PAINT.grey);
  const tall = 0.72 * L + table;
  const w = Math.max(0.8, 0.012 * L);
  const north = D / 2 + w + Math.max(1.2, 0.35 * D);
  on("tower", "launch-tower", "slab", 0, north, tall, w, PAINT.grey);
  arms("tower", north - w, tall, -table, PAINT.grey, r.arms_m ?? [0.68 * L]);
  on("light", "launch-mast", "slab", -0.8 * radius, -0.3 * radius, Math.max(9, 0.5 * L), 0.8, PAINT.white);
  lamp("lamp", "light", -0.8 * radius, -0.3 * radius, 0.8);
  if (!ask.bare) for (const [i, m3] of tanks.slice(0, 2).entries()) on(`tank-${i + 1}`, "room-tank", "slab", 0.72 * radius, (0.45 - 0.75 * i) * radius, 3.4 * Math.cbrt(m3 / (3.4 * Math.PI)), Math.cbrt(m3 / (3.4 * Math.PI)), PAINT.white);
  return { build: { format: "sse.build/1", name: ask.name ?? "Frontier launch pad", parts }, stand_m: 0.6 + table, clear_m: 0.6 + tall, radius_m: radius, flame: [], moves };
}

/** A pad standing ready in the parts pack, for whoever wants one by a base with no rocket picked yet. */
export interface StandingPad {
  id: string;
  name: string;
  about: string;
  ask: PadAsk;
}
export const STANDING_PADS: readonly StandingPad[] = [
  { id: "launch-pad-apollo", name: "Launch pad, Moon rocket", about: "A raised pad with a flame trench, a steel mount and a tall red tower, for a rocket the size of a Saturn V", ask: { look: "apollo", rocket: { length_m: 110.6, width_m: 10.06, hold_m: 3.7, widths_m: [[0, 10.06], [67, 6.6], [92, 3.9]] } } },
  { id: "launch-pad-modern", name: "Launch pad, modern", about: "A low mount, a slim walled tower with one crew arm, and four lightning masts, for a rocket 70 m tall", ask: { look: "modern", rocket: { length_m: 70, width_m: 5 } } },
  { id: "launch-pad-frontier", name: "Launch pad, frontier", about: "A steel ring on legs over a cone, a light mast and two tanks, for a rocket 30 m tall", ask: { look: "frontier", rocket: { length_m: 30, width_m: 3 } } },
  { id: "launch-pad-catch", name: "Launch pad, catch tower", about: "A lattice tower with two long arms that stack a rocket and catch its stages, a low mount and a flame trench, for a rocket 121 m tall", ask: { look: "catch", rocket: { length_m: 121.4, width_m: 9 } } },
];
/** It as the parts pack keeps it, to the millimetre. */
export const standingPad = (p: StandingPad): { id: string; name: string; about: string; parts: BuiltPart[] } => ({
  id: p.id,
  name: p.name,
  about: p.about,
  parts: JSON.parse(JSON.stringify(launchPad(p.ask).build.parts, (_, v: unknown) => (typeof v === "number" ? Math.round(v * 1000) / 1000 : v))) as BuiltPart[],
});
