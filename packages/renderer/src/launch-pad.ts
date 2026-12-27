// A launch pad set out for a rocket (LP2; Alex 27 Dec 2026: "maybe even add a launch padmso we can see a takeoff
// vodeo"). Three ways of building one: `apollo`, after Launch Complex 39; `modern`, a low table with a slim walled tower
// and four lightning masts; `frontier`, a ring on legs where there is little to build with. Everything is sized from the
// rocket that will stand there: its height, its width and how much it burns. The answer is an ordinary build of palette
// parts, so any campaign can stand it, change it in the Shipyard, or put a dozen in one place.
// The rocket's middle is the build's middle, its nozzles at `stand_m` above the build's foot. The flame goes out north and
// south, the tower is on the north, the ramp comes up from the south. Pure: a script can call it.
import { mastWidth, MOUNT } from "./launch-pieces.ts";
import type { BuildRecipe, BuiltPart } from "./ship-build.ts";

export const PAD_LOOKS = ["apollo", "modern", "frontier"] as const;
export type PadLook = (typeof PAD_LOOKS)[number];
export const PAD_WORDS: Record<PadLook, { label: string; says: string }> = {
  apollo: { label: "Apollo", says: "A raised pad with a flame trench, a steel mount and a tall red tower, as the Moon rockets left from" },
  modern: { label: "Modern", says: "A low mount, a slim walled tower with one crew arm, and four lightning masts" },
  frontier: { label: "Frontier", says: "A steel ring on legs over a cone, a light mast and two tanks: what a small place can build" },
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
export interface PadAsk {
  look: PadLook;
  rocket: PadRocket;
  name?: string;
  /** Without the ramp and the tanks: a pad among others that share them. */
  bare?: boolean;
}
/** A part of the pad that moves out of the rocket's way, by its key: what it swings about and how. */
export interface PadMoves {
  /** Arms swing about the tower's corner; clamps fall back from the hold. */
  arms: { key: string; hinge: [number, number]; height_m: number; crew?: boolean }[];
  clamps: { key: string; clock_deg: number }[];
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
const clockOf = (y: number, z: number) => (((Math.atan2(y, z) * 180) / Math.PI) + 360) % 360;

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
  const arms = (tower: string, face: number, half: number, tall: number, foot: number, paint: string, wanted: number[]) => {
    wanted.forEach((up, i) => {
      const key = `arm-${i + 1}`;
      const reach = face - widthAt(up) / 2;
      if (!(reach > 0.5)) return;
      const deep = Math.max(1.6, Math.min(2.8, 0.024 * L));
      const mid = up - foot;
      if (!(mid > deep && mid < tall - deep)) return;
      parts.push({ key, part: "launch-arm", on: tower, place: "hull", along: mid / tall, clock_deg: 180, length_m: deep, radius_m: reach / 2, paint });
      moves.arms.push({ key, hinge: [i % 2 ? -half : half, face], height_m: up, ...(i === wanted.length - 1 ? { crew: true } : {}) });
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
    arms("tower", at + north - w, w, tower, 0, PAINT.red, r.arms_m ?? [0.13, 0.27, 0.38, 0.47, 0.56, 0.65, 0.73, 0.82, 0.9].map((s) => s * L));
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
    arms("tower", north - w, w, tall + table, -table, PAINT.white, r.arms_m ?? [0.28 * tall, 0.93 * tall]);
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

  const ring = Math.max(1.5, 0.75 * D);
  const table = Math.max(1.6, 0.55 * D);
  const radius = Math.max(9, 2.6 * D);
  on("slab", "slab", null, 0, 0, 0.6, radius, PAINT.slab);
  on("ring", "launch-ring", "slab", 0, 0, table, ring, PAINT.grey);
  const tall = 0.72 * L + table;
  const w = Math.max(0.8, 0.012 * L);
  const north = D / 2 + w + Math.max(1.2, 0.35 * D);
  on("tower", "launch-tower", "slab", 0, north, tall, w, PAINT.grey);
  arms("tower", north - w, w, tall, -table, PAINT.grey, r.arms_m ?? [0.68 * L]);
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
];
/** It as the parts pack keeps it, to the millimetre. */
export const standingPad = (p: StandingPad): { id: string; name: string; about: string; parts: BuiltPart[] } => ({
  id: p.id,
  name: p.name,
  about: p.about,
  parts: JSON.parse(JSON.stringify(launchPad(p.ask).build.parts, (_, v: unknown) => (typeof v === "number" ? Math.round(v * 1000) / 1000 : v))) as BuiltPart[],
});
