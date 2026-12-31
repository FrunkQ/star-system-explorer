// The parts palette (compound ships, CM13; design `handover/design/SSE4-compound-ships-design.md` sections 8A.4, 8A.5,
// 8B.2 and ruling 14A.5): the one part format every part uses, whether the base palette ships it, a store pack brings
// it or a user makes it in the part editor later (CM17). A drive from any pack clips in through the same format, with
// its shape rules as data, never as a special.
//
// A part is figures (what the physics reads, each with its source and mark), connection points (where it can clip,
// what size, what passes), a shape (drawn the same in 3D and as the plans' outline), a scaling law (how it stretches
// and widens), and the year it first flew. Nothing here is physics: stretching only rescales a part's own figures by
// the law the part names, and every figure the kernel sizes is marked so. The palette itself is pack data
// (`packs/base-parts`, built by scripts/build-base-parts.py).

/** What a part is for. A part that can exist on its own (a stage, a module with its own ports) is `alone`. */
export type PartKind = "stage" | "engine" | "tank" | "habitat" | "node" | "truss" | "power" | "solar" | "radiator" | "bay" | "deck" | "pod" | "sensor" | "dish" | "shield" | "legs" | "wing" | "weapon" | "light" | "shell" | "decoration" | "drive" | "store";

/** The part record's format name (YD0): the kernel's strict reader is crates/sse-nav/src/part.rs, its shared cases
 * tests/formats/sse.part-1.json. Unknown fields are refused. */
export const PART_FORMAT = "sse.part/1";

/** Where a figure comes from: read in a cited source, set for play, predicted from a trend (CM15), worked out here from
 * cited ones, or a stand-in until read. */
export type FigureMark = "cited" | "authored" | "predicted" | "derived" | "estimated";

export interface PartFigure {
  v: number;
  unit: string;
  src: string;
  mark: FigureMark;
  /** "unverified" until the citation run-through reads the source. */
  check?: "unverified";
  why?: string;
}

/** What may pass across a joint (the mount's `lines`, CM1). */
export type Line = "propellant" | "power" | "air" | "people" | `propellant:${string}`;

/** A line's kind and what flows in it (YD18): `propellant:hydrogen` is a propellant line carrying hydrogen; a bare
 * `propellant` carries whatever its store holds. Mirrors sse-nav `line_parts`. */
export function lineParts(l: Line): { kind: string; flows?: string } {
  const i = l.indexOf(":");
  return i < 0 ? { kind: l } : { kind: l.slice(0, i), flows: l.slice(i + 1) };
}

/** When a running part draws on its mix (YD18). */
export type RunsWhen = "always" | "ftl" | "on_call" | "thrust";

/** What a store holds (YD18, design 18.4 fix 1): a sheet row or mix id, by mass where the part fixes it, and how it is
 * kept. Boil-off and an antimatter trap are the same record with different numbers. */
export interface PartHolds {
  of: string;
  kg?: number;
  keep?: { power_w?: number; loss_per_day?: number; unpowered_loss_per_day?: number; all_at_once?: boolean; why?: string };
}

/** One thing a part runs on (YD18, design 18.4 fix 2): a mix at a rate at full, its electric draw, heat left over, and
 * when it runs. */
export interface PartRunsOn {
  mix: string;
  kg_s: number;
  draw_w?: number;
  heat_w?: number;
  when: RunsWhen;
  why?: string;
}

/** Which kind of joint a connection point makes (the mount's places, design 4.2). `bay` is a bay's mouth. */
export type PointPlace = "front" | "behind" | "hull" | "bay" | "port";

export interface ConnectionPoint {
  id: string;
  place: PointPlace;
  /** Its size on the port size standard (pack `port_sizes`), metres across. */
  size_m: number;
  lines: Line[];
  /** Where on the part, in metres, in the layout frame (x from the stern, y to the side, z up). */
  at: [number, number, number];
  /** Which way it faces (a unit vector). Any direction: nothing is held to right angles (ruling 14A.3). */
  facing: [number, number, number];
}

/** One shape, drawn the same in 3D and in the plans. A lathe is a profile turned about x; a dish faces `facing`. */
export interface PartShape {
  hint: "lathe" | "panel" | "truss" | "dish" | "box";
  length_m: number;
  radius_m: number;
  /** Lathe: [share along, share of radius] from stern to nose. Missing is a plain cylinder. */
  profile?: [number, number][];
  /** Panel or box: its span across. */
  span_m?: number;
  /** How the builder draws it where its kind alone does not say (a capsule is a habitat, a docking port a node; open
   * trusswork between stages shows the stages through it; a flat panel lies across its carrier's axis, facing along
   * it, as four-wing arrays that face the Sun together do; a fluted section has raised ribs running along it; petals close round what
   * sits inside and leave gaps; a panel may be a
   * rack of rods lying along the ship, or an open lattice; an outline is drawn just as its profile says, whatever kind the part is).
   * `marking` is a landing pad's ring, target, number and scorch on the face it is clipped to; `room` is a prefabricated room of
   * square cells on legs, which joins the rooms beside it (renderer room-pieces.ts); `table` is a row of panels on
   * a frame, tilted across its width; what has three or more a `wheel` stands on them on the ground, and rolls.
   * A picture hint only: no figure reads it. */
  look?: "capsule" | "port" | "open" | "flat" | "fluted" | "petals" | "outline" | "rods" | "lattice" | "marking" | "room" | "table" | "wheel";
  /** Room: how wide a cell is, how many of its ends (across its span) are half round, and what its walls carry: windows
   * (missing), nothing (`blind`), or a way in at the wall its span starts from, a person's (`door`) or a vehicle's (`gate`). */
  cell_m?: number;
  round_ends?: 0 | 1 | 2;
  opening?: "door" | "gate" | "blind";
  /** What a room carries on its roof, by the name the renderer knows (room-pieces.ts `ROOFS`): it says what the room is. */
  roof?: string;
  /** How much of its block a room that is no plain block fills, 0 to 1 (a ball, a dome, a tower that steps in); all of it when missing. */
  fills?: number;
  /** A lathe drawn with this many flat sides round (an octagonal or hexagonal bus) in place of a smooth round; a
   * truss, with this many spars. */
  sides?: number;
  /** Panel: the tip's chord as a share of the root's (a delta or tapered wing; missing is 1), and how far back the
   * tip's leading edge sits from the root's. */
  taper?: number;
  sweep_m?: number;
  /** Flat-sided bodies in place of the hint's own (a wedge, an armoured hull, a leg with its foot): outlines along the
   * part, joined corner to corner. The part's volume and area follow them (kernel part.rs `Solid`). */
  solids?: PartSolid[];
}

/** One flat-sided body: each station's share along from the stern, and its corners [y, z] in the part's radius, convex and
 * anticlockwise seen from the nose, as many in each. `tone`: glass and openings, or frames and legs (a picture only). */
export interface PartSolid {
  tone?: "dark" | "trim";
  /** Lit as one rounded skin (a grown hull, a cast shell), not as flat walls. */
  smooth?: boolean;
  /** One stave of a round wall (a hull with a door cut in it, doors.ts): the middle it goes round and how far out the middle
   * of the wall is, in the part's radius. Its outside and its inside are lit as one curve with the next. Never in a pack. */
  round?: { at: [number, number]; r: number };
  stations: { at: number; corners: [number, number][] }[];
}

/** A flat-sided engine's nozzle: the body whose mouth is at the part's stern and narrows ahead of it. None where the part has no such body. */
export function nozzleOf(solids?: readonly PartSolid[] | null): PartSolid | null {
  const wide = (s: { corners: readonly [number, number][] }) => Math.max(...s.corners.map((c) => Math.hypot(...c)));
  return solids?.find((b) => b.stations[0]!.at === 0 && wide(b.stations[b.stations.length - 1]!) < wide(b.stations[0]!)) ?? null;
}

/** A flat-sided body's volume and outer area, as the kernel works them (build.rs `solid_size`). */
function solidSize(b: PartSolid, length_m: number, radius_m: number): [number, number] {
  const area = (c: readonly [number, number][]) => (0.5 * c.reduce((a, p, i) => a + p[0] * c[(i + 1) % c.length]![1] - c[(i + 1) % c.length]![0] * p[1], 0)) * radius_m * radius_m;
  let [v, a] = [0, 0];
  for (let k = 1; k < b.stations.length; k++) {
    const [f, g] = [b.stations[k - 1]!, b.stations[k]!];
    const h = (g.at - f.at) * length_m;
    const mid = f.corners.map((p, i): [number, number] => [(p[0] + g.corners[i]![0]) / 2, (p[1] + g.corners[i]![1]) / 2]);
    v += (h / 6) * (area(f.corners) + 4 * area(mid) + area(g.corners));
    for (let i = 0; i < mid.length; i++) {
      const j = (i + 1) % mid.length;
      const d = [h, (g.corners[j]![0] - f.corners[i]![0]) * radius_m, (g.corners[j]![1] - f.corners[i]![1]) * radius_m];
      const e = [h, (g.corners[i]![0] - f.corners[j]![0]) * radius_m, (g.corners[i]![1] - f.corners[j]![1]) * radius_m];
      a += 0.5 * Math.hypot(d[1]! * e[2]! - d[2]! * e[1]!, d[2]! * e[0]! - d[0]! * e[2]!, d[0]! * e[1]! - d[1]! * e[0]!);
    }
  }
  return [v, a + area(b.stations[0]!.corners) + area(b.stations[b.stations.length - 1]!.corners)];
}

/** How a part resizes in place (ruling 14A.4: "you got the volume, that's all that matters"). `volume`: figures in
 * m3 and the contents follow length times radius squared, structure follows the area; `area`: output follows the
 * area; `fixed`: offered only in its listed sizes. */
export interface PartScale {
  law: "volume" | "area" | "fixed";
  stretch: boolean;
  widen: boolean;
  /** Its two ends may be narrowed on their own: a build's `ends` then sets its outline. */
  taper?: boolean;
  /** Figures that follow each measure. Anything not named stays as it is. */
  with_volume?: string[];
  with_area?: string[];
  /** The law's source; a structure scaled by area is marked estimated until a sizing block replaces it. */
  src: string;
}

/** A drive's need on the rest of the ship (ruling 14A.5), read by the builder, which warns and offers, never refuses. */
export interface ShapeRule {
  kind: "keep_away" | "shadow_cone" | "pusher_plate" | "radiator_area" | "clear_view" | "couches_past_g";
  /** keep_away: metres the crew must be kept from it; shadow_cone: half angle in degrees; radiator_area: m2;
   * couches_past_g: the push in g past which the crew must lie in couches. */
  v: number;
  why: string;
  src: string;
}

export interface Part {
  id: string;
  /** Physics name only (14A.5): never a brand, a setting's coinage or a named screen ship. */
  name: string;
  kind: PartKind;
  /** Can exist on its own: becomes a construct with a mount when clipped, rather than a part of what it joins. */
  alone: boolean;
  figures: Record<string, PartFigure>;
  points: ConnectionPoint[];
  shape: PartShape;
  scale: PartScale;
  /** The year it first flew or was built at working scale (8A.5); missing for a generic primitive. */
  year?: number;
  year_src?: string;
  maker?: string;
  /** The reactant mix it burns (YD17a): a base-reference `mixes` id, whose ideal energy its efficiency is judged against. */
  mix?: string;
  /** Reaction mass it carries besides its mix (a nuclear rocket's hydrogen, the A-4's water), as mix ids. */
  carries?: string[];
  /** A store's load and how it is kept (YD18). */
  holds?: PartHolds;
  /** What it draws as it runs (YD18). */
  runs_on?: PartRunsOn[];
  /** How it moves and its named poses (YD19): a hinge (degrees), slide or reel (metres). */
  motion?: { kind: "hinge" | "slide" | "reel"; axis: [number, number, number]; at?: [number, number, number]; poses: Record<string, number> };
  rules?: ShapeRule[];
  /** A weapon (fit-out, CM14g): what it sends, in the kernel's own terms (sse_sense::reach), so its range rings come
   * from `effect_at_range` and never from a typed range. */
  weapon?: import("./range-rings.ts").RangeWeapon;
  /** A light (track LT): the same numbers as any light, placed or carried (renderer lights.ts `StageLight`). */
  light?: PartLight;
  /** A walker's own (a hand lamp): not offered in the ship builder. */
  carried?: boolean;
  /** A part whose figures are a future tech advance's (base-tech `advances`), read at the setting's level, never copied. */
  advance?: string;
  /** The advance's home level on the ladder. */
  level?: number;
  /** The era a part with no first-flight year belongs to (a tech drive: when it first flew, or the first future era its
   * ladder level reaches), and why. A part with a year falls in the era its year does. */
  era?: string;
  era_src?: string;
  /** Figures still wanted from a source. */
  to_read?: string[];
  credit?: string;
  /** A tank's wall material, by the master data sheet's mixtures id: the thin-wall block sizes the wall from its
   * density and strength (CM14c part 3). */
  wall_material?: string;
  /** What a part with a function does, by reference to the table that holds it (YD0): a sensor kind from a pack's
   * `sensors.kinds`, or a fitting from the palette's `fittings` and how many. */
  does?: { sense?: string; fitting?: string; count?: number };
  /** Paint areas, a finish, where a name and a logo may go: presentation only. */
  surface?: { paint_areas?: string[]; finish?: string; name_at?: [number, number, number]; logo_at?: [number, number, number] };
  /** A price in a named unit of account: shown, never summed (Yard question 6). */
  cost?: { v: number; unit: string };
  /** Overrides the pack's licence where it differs. */
  licence?: string;
  /** A fictional part's answers to base-tech's `fictional_where` questions (light, heat, momentum, energy). */
  where?: Record<string, string>;
  /** Reserved for what a part looks like (design section 10): an `sse.form/1`
   *  record, a list of `sse.material/1`, and named alternative looks. Opaque
   *  objects until the look lands. */
  form?: Record<string, unknown>;
  materials?: Record<string, unknown>[];
  looks?: Record<string, Record<string, unknown>>;
  check?: "unverified";
  size_src?: string;
  /** Whether its bell is kept cool by its own fuel or a lining, so it does not glow (TV12). Unsaid, one that burns its fuel is cooled. */
  cooled?: boolean;
  energy_from?: string;
  /** A stage's engine, by part id. */
  engine?: string;
  format?: typeof PART_FORMAT;
}

/** A light part's numbers (one light design): lumens out, the beam's half-angle (180 all round), its colour temperature
 * (absent: white, so colours show true under it) and its light per watt drawn, for the power books. */
export interface PartLight {
  flux_lm: number;
  beam_deg: number;
  colour_k?: number;
  /** A marker that flashes once in this many seconds. Absent: steady. */
  flash_s?: number;
  efficacy_lm_w: number;
}

export interface PortSize {
  size_m: number;
  name: string;
  src: string;
  check?: "unverified";
}

/** An era of spaceflight (Alex, 27 Nov 2026: "not by age but by eras... a few future eras", "they can vary in
 * length"): named by what changed, any length. Pack data, so a setting renames, moves or adds them. */
export interface Era {
  id: string;
  name: string;
  /** First and last year, inclusive; missing is open-ended. */
  from?: number;
  to?: number;
  /** The base-tech ladder level the era reaches. */
  level: number;
  /** Not flown yet: its parts are predicted or a tech advance's. */
  future?: boolean;
  about: string;
}

/** base-parts `palette`. */
/** The palette in force for a stack of packs, bottom first: each pack's `palette.parts` and `palette.eras` laid over the
 * base by id, a later pack's entry replacing an earlier one's (the `palette` key is by id in the pack contents table, as
 * the kernel's settings door reads it). So a pack's parts reach the builder exactly as they reach `ship_sums`. */
export function stackPalette(base: PartsPalette, stack: readonly unknown[]): PartsPalette {
  const parts = new Map(base.parts.map((p) => [p.id, p]));
  const eras = new Map((base.eras ?? []).map((e) => [e.id, e]));
  const wheels = new Map((base.wheels ?? []).map((w) => [w.id, w]));
  for (const pack of stack) {
    const pal = (pack as { provides?: { other?: { palette?: { parts?: unknown; eras?: unknown; wheels?: unknown } } } }).provides?.other?.palette;
    if (!pal) continue;
    for (const x of Array.isArray(pal.parts) ? pal.parts : []) if (x && typeof (x as Part).id === "string") parts.set((x as Part).id, x as Part);
    for (const x of Array.isArray(pal.eras) ? pal.eras : []) if (x && typeof (x as Era).id === "string") eras.set((x as Era).id, x as Era);
    for (const x of Array.isArray(pal.wheels) ? pal.wheels : []) if (x && typeof (x as WheelKit).id === "string") wheels.set((x as WheelKit).id, x as WheelKit);
  }
  return { ...base, parts: [...parts.values()], ...(wheels.size ? { wheels: [...wheels.values()] } : {}), ...(eras.size ? { eras: [...eras.values()] } : {}) };
}

/** A way rooms are built (BM1): its walls' outline, windows, corners and colours. A style decides how a room looks and
 * never its size, so any base can be redrawn in another. Presentation only; a pack may bring its own. */
export interface RoomStyle {
  id: string;
  name: string;
  about: string;
  /** Its walls from the floor (0) to the roof (1): how far in from the room's edge they stand there, metres, and the
   * tone of the band up to the next ring. */
  wall: [number, number, RoomTone?][];
  /** It stands clear of the ground on legs; else it sits on it. */
  legs: boolean;
  /** Its free corners cut back this far, in this many steps (1 a flat, more a curve). */
  corner?: { cut_m: number; steps: number };
  /** A window in each cell of a free wall: its half width in metres, and where it starts and ends up the wall
   * (between two of the wall's rings, or the wall's own curve would cover it). */
  window?: { half: number; lo: number; hi: number; glow?: boolean };
  /** The top of the walls run in to a ridge along the room, or to a point over a round one. */
  gable?: boolean;
  /** What stands on the walls where the room is no box with a roof: bubbles, shards, bulbs, tents (room-masses.ts). */
  masses?: RoomMass[];
  /** Colours of odd plates let into its walls and roof, here and there: patched with whatever came to hand. */
  patches?: string[];
  /** Posts at each cell, and roof plates. */
  posts?: boolean;
  plates?: boolean;
  /** False: its walls are one stuff with no joints (fabric, foam, anything grown or printed), so none are drawn on them. */
  seams?: boolean;
  /** Colours for its tones, and the paints a base in it is given: the first for most rooms, then those set apart. */
  tones?: Partial<Record<RoomTone, string>>;
  paints: string[];
  /** Where and for whom it is a natural choice, read by the base maker: each a weight of 1 when it holds. */
  suits?: string[];
}

/** Masses of one kind in a style: a profile turned about an upright line, so many of them, set out one way. */
export interface RoomMass {
  /** Along the room's middle, anywhere on its floor, round its free edge, on a packed grid, or wound in a coil. */
  at: "spine" | "scatter" | "edge" | "grid" | "coil";
  /** Sizes and spacing in metres; missing they are shares of the room's half width, so a passage's are small. */
  metres?: boolean;
  /** How far apart (scattered: one to a square this wide), the least and most radius, and the least and most height in
   * radii. A coil's `tall` is each step's height in radii, then how high it climbs. */
  each: number;
  r: [number, number];
  tall: [number, number];
  /** Up its height (0 to 1): how wide it is there as a share of its radius, and the tone of the band above. */
  profile: [number, number, RoomTone?][];
  /** Flat sides; missing is round. */
  sides?: number;
  /** Metres across for each metre up, away from the room's middle. */
  lean?: number;
  /** How far it starts above the walls' foot, least and most. */
  up?: [number, number];
  /** How much lower it is at the room's edge than in its middle, 0 to 1. */
  dome?: number;
  /** How far inside the edge its middle stays, in its own radii (below 0 is outside). */
  within?: number;
  jitter?: number;
  /** A coil's turns. */
  turns?: number;
  tone?: RoomTone;
  /** A bead at its top. */
  tip?: { r: number; tone?: RoomTone };
  /** Only on rooms, or only on passages; only on rooms whose part carries one of these roofs, or none of them. */
  on?: "halls" | "passages";
  roofs?: string[];
  unless?: string[];
}
export type RoomTone = "dark" | "trim" | "glass" | "light" | "soil";

/** A ready-made crew wheel (CW1): the parts it is made of and the settings it starts with. */
export interface WheelKit {
  id: string;
  name: string;
  about: string;
  hub: string;
  spoke: string;
  pod: string;
  /** What joins the two hubs of a pair. */
  link: string;
  pods: number;
  /** From the axis to the floor, metres. */
  floor_m: number;
  pod_m: number;
  felt_g: number;
  why?: string;
}

/** Legs for a ship that stands on its tail (OS1): which part, how many to choose from, the room under the engine, how
 * far out the edge between two pads is for each metre of height, and the weight one leg holds. */
export interface LegRule {
  part: string;
  counts: number[];
  clear_m: number;
  spread: number;
  each_n: number;
}

export interface PartsPalette {
  legs?: LegRule;
  /** Ready-made crew wheels. */
  wheels?: WheelKit[];
  /** The ways rooms are built (BM1). */
  room_styles?: RoomStyle[];
  /** Eras of spaceflight, in order. */
  eras?: Era[];
  port_sizes: PortSize[];
  parts: Part[];
  /** What a part of a kind weighs per unit of one of its own figures, when nothing else gives its mass (CM14c part 3c):
   * one cited, editable row per kind, from a flown example. */
  mass_by_kind?: KindMass[];
  /** How a truss weighs (CM14d): a share of its cylinder in the strongest structural alloy flown by the build's year. */
  structure?: StructureRule;
  /** The ship broker's own choices (CM16). */
  broker?: BrokerRules;
  /** Crew fittings for the fit-out (seats, couches, berths), each fitted by count. */
  fittings?: Fitting[];
  /** The ship a weapon's range rings are read against on the Fit out tab: the build's size and push, under this skin. */
  weapon_target?: { material: string; thickness_m: number; src: string; why: string };
  credits: string[];
}

/** A crew fitting: holds one person, and what it does for them in words until the crew limits read it (ship flight
 * design 8B, TV17). No mass until one is cited. */
export interface Fitting {
  id: string;
  name: string;
  /** What it is for, in a few words. */
  does: string;
  /** What it lets a person take, as far as is known, with its source. */
  g_said?: string;
}

export interface StructureRule {
  kinds: PartKind[];
  /** Share of the part's cylinder that is metal, for the reference alloy. */
  fill: { v: number; unit: string; src: string; check?: "unverified"; why: string; cross_check?: string };
  /** The alloy the share is set for, by the data sheet's mixtures id. */
  ref_alloy: string;
  /** Structural alloys by the data sheet's ids, with the year each first flew (none: always). */
  alloys: { id: string; from?: number; why: string; src: string }[];
}

/** base-parts `palette.broker`: the broker's own choices, authored and said. */
export interface BrokerRules {
  /** Push at the start of the first burn, in standard gravities, by pace. */
  start_g: { fast: number; cheap: number };
  /** A tank's length over its width before the broker adds another tank behind it. */
  tank_fineness: number;
  /** Propellant over dry mass past which the broker calls the sums run away. */
  runaway_ratio: number;
  src: string;
  why: string;
}

export interface KindMass {
  kind: PartKind;
  /** The part's figure it multiplies (area_m2 or volume_m3). */
  per: string;
  v: number;
  unit: string;
  src: string;
  check?: "unverified";
  why: string;
}

const PAIRS: Record<PointPlace, PointPlace[]> = {
  front: ["behind"],
  behind: ["front"],
  hull: ["hull", "port"],
  port: ["port", "hull"],
  bay: ["behind", "front"],
};

/** Whether two connection points can clip together: matching kinds of joint (a front meets a behind, ports and hull
 * stations meet each other, a bay's mouth takes either end), the same size on the standard, so parts from different
 * packs fit (8B.3). Returns the lines both pass. */
export function clips(a: ConnectionPoint, b: ConnectionPoint, tol = 1e-6): { ok: boolean; lines: Line[]; why?: string } {
  if (!PAIRS[a.place].includes(b.place)) return { ok: false, lines: [], why: `a ${a.place} point does not meet a ${b.place} point` };
  if (Math.abs(a.size_m - b.size_m) > tol * Math.max(a.size_m, b.size_m, 1)) return { ok: false, lines: [], why: `sizes differ (${a.size_m} m and ${b.size_m} m): an adapter joins them` };
  // Lines pass where both carry the kind; a named propellant line meets a bare one (it carries whatever flows) or
  // one naming the same thing, and the joint carries the named one.
  const lines: Line[] = [];
  for (const la of a.lines) {
    const pa = lineParts(la);
    for (const lb of b.lines) {
      const pb = lineParts(lb);
      if (pa.kind !== pb.kind || (pa.flows && pb.flows && pa.flows !== pb.flows)) continue;
      const l = pa.flows ? la : lb;
      if (!lines.includes(l)) lines.push(l);
    }
  }
  return { ok: true, lines };
}

/** The shape's volume: a lathe from its profile (frustum by frustum), a box or panel as length times span times its
 * radius doubled, a dish or truss none. */
export function shapeVolume(s: PartShape): number {
  if (s.solids) return s.solids.reduce((v, b) => v + solidSize(b, s.length_m, s.radius_m)[0], 0);
  if (s.hint === "lathe") {
    const prof = s.profile ?? [[0, 1], [1, 1]];
    let v = 0;
    // Its radius is to its flats, so flat sides hold a little more than a round of the same radius.
    const round = s.sides && s.sides >= 3 ? s.sides * Math.tan(Math.PI / s.sides) : Math.PI;
    for (let i = 1; i < prof.length; i++) {
      const [x0, a] = prof[i - 1]!;
      const [x1, b] = prof[i]!;
      const r0 = a * s.radius_m;
      const r1 = b * s.radius_m;
      v += (round / 3) * (x1 - x0) * s.length_m * (r0 * r0 + r0 * r1 + r1 * r1);
    }
    return v;
  }
  if (s.look === "room") return (s.fills ?? 1) * s.length_m * (2 * s.radius_m * (s.span_m ?? 2 * s.radius_m) - (s.round_ends ?? 0) * (2 - Math.PI / 2) * s.radius_m ** 2);
  if (s.hint === "box" || s.hint === "panel") return s.length_m * (s.span_m ?? 2 * s.radius_m) * 2 * s.radius_m;
  return 0;
}

/** The shape's outer area (a lathe's side and ends; a panel's two faces). */
export function shapeArea(s: PartShape): number {
  if (s.solids) return s.solids.reduce((a, b) => a + solidSize(b, s.length_m, s.radius_m)[1], 0);
  if (s.hint === "lathe") {
    const prof = s.profile ?? [[0, 1], [1, 1]];
    let a = 0;
    for (let i = 1; i < prof.length; i++) {
      const r0 = prof[i - 1]![1] * s.radius_m;
      const r1 = prof[i]![1] * s.radius_m;
      const h = (prof[i]![0] - prof[i - 1]![0]) * s.length_m;
      a += Math.PI * (r0 + r1) * Math.hypot(h, r1 - r0);
    }
    const ends = prof[0]![1] ** 2 + prof[prof.length - 1]![1] ** 2;
    return a + Math.PI * s.radius_m * s.radius_m * ends;
  }
  if (s.hint === "panel" || s.hint === "dish") return 2 * s.length_m * (s.span_m ?? 2 * s.radius_m);
  return 2 * (s.length_m * (s.span_m ?? 2 * s.radius_m) + s.length_m * 2 * s.radius_m + (s.span_m ?? 2 * s.radius_m) * 2 * s.radius_m);
}

/** Stretch and widen a part (the mouse wheel and pinch of 14A.4). Its own figures follow by the law it names: those it
 * lists with the volume scale with the volume, those with the area with the area, and each rescaled figure is marked
 * `derived` from the original, with the law in `why`. A `fixed` part, or a measure it does not allow, is left as it
 * is and the reason given. Connection points move with the ends; their sizes stay on the standard. */
export function stretchPart(p: Part, to: { length_m?: number; radius_m?: number; ends?: readonly [number, number] }): { part: Part; note?: string } {
  const length = p.scale.stretch ? to.length_m ?? p.shape.length_m : p.shape.length_m;
  const radius = p.scale.widen ? to.radius_m ?? p.shape.radius_m : p.shape.radius_m;
  const refused = (to.length_m !== undefined && !p.scale.stretch) || (to.radius_m !== undefined && !p.scale.widen);
  const note = refused ? `${p.name} comes in the sizes its pack offers; ${!p.scale.stretch && to.length_m !== undefined ? "it does not stretch" : "it does not widen"}.` : undefined;
  const ends = p.scale.taper && to.ends?.every(Number.isFinite) ? to.ends.map((x) => Math.min(1, Math.max(0, x))) : null;
  const outline = ends && ends[0]! + ends[1]! > 0 ? ([[0, ends[0]!], [1, ends[1]!]] as [number, number][]) : null;
  if (length === p.shape.length_m && radius === p.shape.radius_m && !outline) return note ? { part: p, note } : { part: p };
  const shape: PartShape = { ...p.shape, length_m: length, radius_m: radius, ...(outline ? { profile: outline } : {}), ...(p.shape.span_m !== undefined ? { span_m: (p.shape.span_m * radius) / p.shape.radius_m } : {}) };
  const kv = shapeVolume(shape) / Math.max(shapeVolume(p.shape), 1e-12);
  const ka = shapeArea(shape) / Math.max(shapeArea(p.shape), 1e-12);
  const figures: Record<string, PartFigure> = { ...p.figures };
  for (const [list, k, law] of [[p.scale.with_volume ?? [], kv, "volume"], [p.scale.with_area ?? [], ka, "area"]] as const)
    for (const id of list) {
      const f = p.figures[id];
      if (!f) continue;
      figures[id] = { v: f.v * k, unit: f.unit, src: p.scale.src, mark: "derived", why: `${id} follows the ${law} (${law === "volume" ? "length times radius squared" : "outer area"}) from ${p.name}'s own figure` };
    }
  const sx = length / p.shape.length_m;
  const sr = radius / p.shape.radius_m;
  const points = p.points.map((c) => ({ ...c, at: [c.at[0] * sx, c.at[1] * sr, c.at[2] * sr] as [number, number, number] }));
  // A hinge line keeps its place on a part that is resized.
  const at = p.motion?.at;
  const motion = p.motion && at ? { ...p.motion, at: [at[0] * sx, at[1] * sr, at[2] * sr] as [number, number, number] } : p.motion;
  return { part: { ...p, shape, figures, points, ...(motion ? { motion } : {}) }, ...(note ? { note } : {}) };
}

/** What a part's figures and shape disagree on (8B.2), in words: warnings, never refusals. A part with no figures is a
 * decoration and says so; a tank that cannot hold its stated volume; a port or hull point off the size standard (axial joints take their part's own diameter, and an adapter joins two that differ, as real stacks do). */
export function partWarnings(p: Part, sizes: readonly PortSize[]): string[] {
  const out: string[] = [];
  // A part that says it is a decoration is one on purpose.
  if (!Object.keys(p.figures).length && !p.advance && p.kind !== "decoration") out.push(`${p.name} has no figures, so it is a decoration: the physics reads nothing from it.`);
  const vol = p.figures.volume_m3?.v;
  const room = shapeVolume(p.shape);
  if (vol !== undefined && room > 0 && vol > room * 1.001) out.push(`${p.name} is said to hold ${vol} m3 but its shape holds ${Math.round(room * 10) / 10} m3.`);
  for (const c of p.points) if ((c.place === "port" || c.place === "hull") && !sizes.some((s) => Math.abs(s.size_m - c.size_m) <= 1e-6 * s.size_m)) out.push(`${p.name}'s ${c.id} point (${c.size_m} m) is not on the port size standard, so only an adapter joins it.`);
  return out;
}

/** The era a part belongs to: its own `era` if it names one, else the era its first-flight year falls in. A generic
 * shape with neither belongs to none. */
export function eraOf(p: Part, eras: readonly Era[]): Era | undefined {
  if (p.era) return eras.find((e) => e.id === p.era);
  if (p.year === undefined) return undefined;
  return eras.find((e) => (e.from === undefined || p.year! >= e.from) && (e.to === undefined || p.year! <= e.to));
}

/** The palette offered in a year, grouped by era in order, generic shapes first. The picker reads exact years: a part
 * with a year is offered once it has flown; a part with only an era once that era has begun. */
export function paletteByEra(palette: PartsPalette, year: number): { era?: Era; label: string; parts: Part[] }[] {
  const eras = palette.eras ?? [];
  const from = (p: Part) => p.year ?? eraOf(p, eras)?.from ?? -Infinity;
  const offered = palette.parts.filter((p) => from(p) <= year);
  const out: { era?: Era; label: string; parts: Part[] }[] = [];
  const generic = offered.filter((p) => !eraOf(p, eras));
  if (generic.length) out.push({ label: "Shapes", parts: generic });
  for (const e of eras) {
    const ps = offered.filter((p) => eraOf(p, eras)?.id === e.id).sort((a, b) => from(a) - from(b) || a.name.localeCompare(b.name));
    if (ps.length) out.push({ era: e, label: e.name, parts: ps });
  }
  return out;
}

/** The palette by what parts are for (the mock-up's groups): crew and rooms, tanks, drives, power and heat, structure,
 * sensors. In each, shapes with no year first, then by first flight. Every part is listed whatever the year; the picker
 * fades the ones not flown yet. */
export const PART_USES: readonly { label: string; kinds: readonly PartKind[] }[] = [
  { label: "Crew and rooms", kinds: ["habitat", "node", "pod", "bay"] },
  { label: "Tanks and stages", kinds: ["tank", "stage"] },
  { label: "Drives", kinds: ["engine"] },
  { label: "Power and heat", kinds: ["power", "solar", "radiator"] },
  { label: "Structure", kinds: ["truss", "shell", "deck", "legs", "shield", "wing", "decoration"] },
  { label: "Sensors and dishes", kinds: ["sensor", "dish"] },
  { label: "Weapons", kinds: ["weapon"] },
  { label: "Lights", kinds: ["light"] },
];
export function paletteByUse(palette: PartsPalette): { label: string; parts: Part[] }[] {
  const eras = palette.eras ?? [];
  const from = (p: Part) => p.year ?? eraOf(p, eras)?.from ?? -Infinity;
  const out: { label: string; parts: Part[] }[] = [];
  const offered = palette.parts.filter((p) => !p.carried);
  for (const u of PART_USES) {
    const ps = offered.filter((p) => u.kinds.includes(p.kind)).sort((a, b) => from(a) - from(b) || a.name.localeCompare(b.name));
    if (ps.length) out.push({ label: u.label, parts: ps });
  }
  const rest = offered.filter((p) => !PART_USES.some((u) => u.kinds.includes(p.kind)));
  if (rest.length) out.push({ label: "Other", parts: rest });
  return out;
}

/** The palette as it stood in a year (the era control is CM15; this is its reading): parts that had flown by then,
 * and generic parts, which have no year. */
export function flownBy(parts: readonly Part[], year: number): Part[] {
  return parts.filter((p) => p.year === undefined || p.year <= year);
}
