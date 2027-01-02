// V3 gap item 14, stage 2: a ship designed from its parts. Each system's size comes from what it must do (tanks
// from propellant over density, quarters from crew, holds from cargo, radiators from the drive's waste heat), using
// rules from the base-ships pack. A style (also pack data) only arranges the parts and sets the look; it never
// changes a size. A design is kept as a recipe (ship, style, seed, hand overrides), never as a mesh, and is drawn
// from that recipe on any machine: a side view and a top view with call-outs here, a 3D model in the next stage.
import type { RockShape } from "./mined-rock.ts";
import type { RoomTone, ShipNeeds } from "../../ui-contract/src/index.ts";
import type { Abilities, Fitted } from "./ship-abilities.ts";
import type { SkinSpec } from "./ship-mesh.ts";
import { ringPoints, type PortMark } from "./compound-layout.ts";
import { drawnTanks, type DriveFacts, type ShipRecord, type TankNeed } from "./ship.ts";

export type SystemKind = "sensors" | "crew" | "cargo" | "tanks" | "radiators" | "drive" | "spine" | "plume" | "shield" | "wings" | "legs" | "chute" | "scoop" | "bay" | "tether" | "port";

/** A ship as the designer reads it: the NAV record plus the fields the travel thread is adding. */
export interface DesignShip extends ShipRecord {
  crew?: number;
  cargo_t?: number;
  /** Waste heat the drive leaves in the ship, per watt of jet. Overrides the pack's rule for the ship's fuel. */
  waste_per_jet?: number;
  /** How it refuels (base-nav): "scoop" draws an intake. */
  refuel?: string[];
  /** Bays (compound ships, CM7): room inside the ship for what it carries, sized by `sizeBays` in compound-layout.ts
   * from what each holds, or from the kernel's typed `part.<id>.bay_length` and `bay_radius_m`. */
  bays?: DesignBay[];
}

/** A bay as the designer lays it: a hollow body of this length and inner radius, named by its part id. */
export interface DesignBay {
  id: string;
  length_m: number;
  radius_m: number;
  label: string;
}

/** base-ships `ship_design`. */
export interface DesignRules {
  crew: { habitable_m3_per_person: number; net_to_gross: number };
  cargo: { stowage_kg_m3: number };
  radiator: { emissivity: number; two_sided: boolean };
  drive_heat: { fuels: string[]; waste_per_jet: number; radiator_k: number; why: string }[];
}

/** base-ships `ship_styles` entry. Ranges are [low, high]; a remix picks inside them. */
export interface ShipStyle {
  name: string;
  order: SystemKind[];
  tank_cluster: number[];
  tank_fineness: [number, number];
  drive_gap_r: [number, number];
  nose_r?: [number, number];
  /** A radiator wing's span over its chord. */
  radiator_aspect: [number, number];
  spine_width_r: number;
  sensor_r: number;
  hull: "open" | "skin";
  /** The look of each surface in 3D (ship-mesh.ts SkinSpec). */
  skin?: SkinSpec;
}

/** Sizes set by hand win over the rules, and the words say so. */
export interface DesignOverrides {
  crew_m3?: number;
  cargo_m3?: number;
  radiator_m2?: number;
}

/** What each system must hold, before any style arranges it: the kernel's `ship_sums` needs (SS1), its tanks as
 * drawn, and the sizes set by hand. */
export interface Needs {
  drive: DriveFacts;
  tanks: TankNeed[];
  crew: number;
  crew_m3: number;
  cargo_m3: number;
  waste_w: number;
  radiator_k: number;
  /** One face's area of all radiator panels together. */
  radiator_m2: number;
  heat_why: string;
  shield_t: number;
  by_hand: (keyof DesignOverrides)[];
  notes: string[];
}

/** The kernel's needs for drawing, with any sizes set by hand winning over the rules. No sums here. */
export function needsFrom(k: ShipNeeds, over: DesignOverrides = {}): Needs {
  const by_hand = (Object.keys(over) as (keyof DesignOverrides)[]).filter((x) => over[x] !== undefined);
  return {
    drive: k.drive,
    tanks: drawnTanks(k.tanks),
    crew: k.crew,
    crew_m3: over.crew_m3 ?? k.crew_m3,
    cargo_m3: over.cargo_m3 ?? k.cargo_m3,
    waste_w: k.waste_w,
    radiator_k: k.radiator_k,
    radiator_m2: over.radiator_m2 ?? k.radiator_m2,
    heat_why: k.heat_why ?? "",
    shield_t: k.shield_t,
    by_hand,
    notes: k.notes.map((x) => x.replace("so its tank's size is not known", "so its tank is drawn at a stand-in size").replace("no quarters are sized", "no quarters are drawn")),
  };
}

/** Which way a rounded skin faces at each corner of an outline. */
export interface SkinWays {
  from: [number, number, number][];
  to: [number, number, number][];
}

/** One solid of the layout. Axis x runs from the stern (0) to the nose; y is to the side, z is up.
 * A "body" is a solid of revolution about a line parallel to x through (y, z), radius r0 at x0 and r1 at x1.
 * A "panel" is flat in the x-y plane: from x0 to x1 at its root (y), reaching `span` outward (sign of y), its tip
 * swept back by `sweep` metres. */
export interface Piece {
  system: SystemKind;
  shape: "body" | "panel";
  x0: number;
  x1: number;
  r0: number;
  r1: number;
  y: number;
  z: number;
  span?: number;
  sweep?: number;
  label?: string;
  /** A panel's plane turned about its root line (compound ships, CM7): its span runs along (cos roll, -sin roll) in
   * (y, z) and its face along (sin roll, cos roll). Missing is 0, flat in the x-y plane. Bodies need none: their axis
   * stays parallel to x whichever way a construct is turned. */
  roll_deg?: number;
  /** A body on the y or z axis (a module at a side port, a truss across): it runs from a0 (radius r0) to a1 (radius
   * r1) along that axis through (x, y, z), x at the middle of x0..x1, which span its widest radius. Missing is along x.
   * A panel with an axis lies face on to x: its root line runs from a0 to a1 along that axis, and it reaches `span`
   * along the other one (z for "y", y for "z"), as the arrays on a module at a station's side port do. */
  axis?: "y" | "z";
  /** A panel lying flat across the x axis (a part whose look is "flat"): its root line, this long, runs across the
   * span at (y, z) and the middle of x0..x1, and its face looks along x. Missing is a panel whose root runs along x. */
  flat?: number;
  a0?: number;
  a1?: number;
  /** A body drawn with this many flat sides round (a box bus is 4, an octagonal bus 8) in place of a smooth round;
   * its radius is to the middle of a flat, so a 2 m box is 2 m across its faces. Missing is round. */
  sides?: number;
  /** A body with its own outline in place of a round one: the corners of its foot (at x0) and its head (at x1), as many of
   * each, convex and anticlockwise in (y, z) from the piece's own line. What draws only round bodies draws its box. */
  prism?: { foot: [number, number][]; head: [number, number][]; /** Lit as one rounded skin: which way it faces at each corner, for the wall that starts there and the one that ends there (the same but at an edge), and which ends are closed. */ skin?: { foot: SkinWays; head: SkinWays; lid0: boolean; lid1: boolean } };
  /** A prism with no lids and an inside wall: an engine's nozzle, seen into from behind. */
  hollow?: boolean;
  /** A small asteroid in place of a round body: its own lump, with what was cut from it (mined-rock.ts). */
  rock?: RockShape;
  /** A round body about a line of its own, through (the middle of x0..x1, y, z) along `dir` (up the ship, y, z): from
   * radius r0 at `from` to r1 at `to`, metres along it. A bowl is a dish antenna's: open at `to`, its floor at `from`. What
   * draws only bodies along x draws the block it fits in (x0..x1, `reach`). */
  aimed?: { dir: [number, number, number]; from: number; to: number; r0: number; r1: number; bowl?: boolean };
  /** One band of a taller turned shape: no lids where the next band covers them, its slope at each end (metres in for
   * each metre up) so that light runs over the joins, and how many sides round are enough for its size. */
  band?: { slope0: number; slope1: number; lid0: boolean; lid1: boolean; round: number };
  /** Drawn in a colour of its own, not the part's paint: glass and openings, or frames and legs. */
  tone?: RoomTone;
  /** It is a window: a picture that lights the room behind it does so here (lit-rooms.ts). */
  pane?: boolean;
  /** That tone's own colour (#rrggbb), where the way it is built gives one. */
  hue?: string;
  /** A panel's half thickness, metres, where it is paint on what lies under it. Missing is the build's own plate. */
  thick_m?: number;
  /** It is soot on a landing pad of this radius, metres: a picture that can shade it draws a soft mark in its place (ground-built.ts). */
  soot_m?: number;
  /** The part id, for a bay. */
  part?: string;
  /** In a compound, which construct the piece belongs to (its address). */
  member?: string;
}

export interface ShipLayout {
  name: string;
  style: string;
  seed: number;
  pieces: Piece[];
  length_m: number;
  /** Widest extent across, radiators included. */
  across_m: number;
  needs: Needs;
  /** What this arrangement could not do well, in words. */
  notes: string[];
  /** The parts its abilities fitted (ship-abilities.ts), if any. */
  fit?: Fitted;
}

/** Recipe: everything needed to rebuild the same design anywhere. */
export interface DesignRecipe {
  style: string;
  seed: number;
  overrides?: DesignOverrides;
  /** Where it must aerobrake and land; the parts these need are sized by the kernel's judgement, not stored. */
  abilities?: Abilities;
}

/** A small deterministic generator (mulberry32) for remix choices. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const between = (r: () => number, [a, b]: [number, number]) => a + (b - a) * r();
const pick = <T>(r: () => number, xs: readonly T[]) => xs[Math.min(xs.length - 1, Math.floor(r() * xs.length))]!;
/** Radius of a cylinder `fineness` diameters long that holds `v`. */
const radiusFor = (v: number, fineness: number) => Math.cbrt(Math.max(v, 1e-6) / (2 * Math.PI * fineness));

/** Lay a ship out in a style from its needs (`needsFrom` of the kernel's `ship_sums`). The same ship, needs, style
 * and seed always give the same layout. */
export function designShip(s: DesignShip, n: Needs, styleId: string, style: ShipStyle, seed: number, fit?: Fitted): ShipLayout {
  const r = rng(seed);
  const cluster = pick(r, style.tank_cluster);
  const fineness = between(r, style.tank_fineness);
  const gapR = between(r, style.drive_gap_r);
  const noseR = style.nose_r ? between(r, style.nose_r) : 0;
  const aspect = between(r, style.radiator_aspect);
  // Each of the two wings carries half the area; its chord follows from the area and the style's aspect.
  const wingChord = n.radiator_m2 > 0 ? Math.sqrt(n.radiator_m2 / 2 / aspect) : 0;
  const pieces: Piece[] = [];
  const notes: string[] = [];
  const tankV = n.tanks.reduce((a, t) => a + t.volume_m3, 0);
  const skin = style.hull === "skin";

  // The hull radius: for a skin, one body round everything; for a spine, the tank cluster's outer radius.
  const allV = tankV + n.crew_m3 + n.cargo_m3;
  const R = skin ? radiusFor(allV, fineness) : 0;
  const tankR = skin ? R : radiusFor(Math.max(...n.tanks.map((t) => t.volume_m3), 1) / cluster, fineness);
  const ring = cluster === 1 ? 0 : tankR / Math.sin(Math.PI / cluster);
  const outer = skin ? R : ring + tankR;
  const crewR = skin ? R : radiusFor(n.crew_m3, 0.5);
  const cargoR = skin ? R : radiusFor(n.cargo_m3, 0.5);
  const big = Math.max(outer, n.crew_m3 > 0 ? crewR : 0, n.cargo_m3 > 0 ? cargoR : 0);

  // Walk from the nose aft (x falling), then shift so the stern is at 0.
  let x = 0;
  // A body of length `len` ending at x, radius `fore` at its front and `aft` at its back.
  const body = (system: SystemKind, len: number, fore: number, aft: number, y = 0, z = 0, label?: string) => {
    pieces.push({ system, shape: "body", x0: x - len, x1: x, r0: aft, r1: fore, y, z, ...(label ? { label } : {}) });
  };
  let radiatorSlot: [number, number] | null = null;
  // Bays go where the style puts them, or straight after the hold (a style written before bays existed).
  const bays = s.bays ?? [];
  const order: SystemKind[] = !bays.length || style.order.includes("bay") ? style.order : style.order.flatMap((k) => (k === "cargo" ? [k, "bay"] : [k]));
  if (bays.length && !order.includes("bay")) order.unshift("bay");
  for (const sys of order) {
    if (sys === "sensors") {
      const len = skin ? noseR * R : style.sensor_r * big;
      body("sensors", len, skin ? 0 : style.sensor_r * big * 0.6, skin ? R : style.sensor_r * big * 0.6, 0, 0, "sensors");
      x -= len;
    } else if (sys === "crew" && n.crew_m3 > 0) {
      const len = n.crew_m3 / (Math.PI * crewR * crewR);
      body("crew", len, crewR, crewR, 0, 0, `crew quarters, ${n.crew} aboard`);
      x -= len;
    } else if (sys === "cargo" && n.cargo_m3 > 0) {
      const len = n.cargo_m3 / (Math.PI * cargoR * cargoR);
      body("cargo", len, cargoR, cargoR, 0, 0, "cargo hold");
      x -= len;
    } else if (sys === "bay") {
      for (const b of bays) {
        const r = Math.max(b.radius_m, skin ? R : 0);
        pieces.push({ system: "bay", shape: "body", x0: x - b.length_m, x1: x, r0: r, r1: r, y: 0, z: 0, label: b.label, part: b.id });
        x -= b.length_m;
      }
    } else if (sys === "tanks") {
      for (const t of n.tanks) {
        const len = t.volume_m3 / (cluster * Math.PI * tankR * tankR);
        for (let k = 0; k < cluster; k++) {
          const a = (2 * Math.PI * k) / cluster + Math.PI / 4;
          body("tanks", len, tankR, tankR, ring * Math.cos(a), ring * Math.sin(a), k === 0 ? `${t.name} tank${cluster > 1 ? `s (${cluster})` : ""}` : undefined);
        }
        x -= len;
      }
    } else if (sys === "radiators" && n.radiator_m2 > 0) {
      const len = Math.max(2 * big, wingChord);
      radiatorSlot = [x - len, x];
      x -= len;
    } else if (sys === "drive") {
      if (!skin && gapR > 0) {
        const len = gapR * big;
        x -= len;
      }
      const len = 1.2 * big;
      body("drive", len, 0.35 * big, 0.8 * big, 0, 0, "drive");
      x -= len;
    }
  }
  const length = -x;
  for (const p of pieces) (p.x0 += length), (p.x1 += length);
  // The spine: a truss from the drive to the nose, drawn behind the modules.
  if (!skin) pieces.unshift({ system: "spine", shape: "body", x0: 0.6 * big, x1: length, r0: style.spine_width_r * big, r1: style.spine_width_r * big, y: 0, z: 0, label: "spine" });
  // Radiators: two wings, each half of the area. A spine carries them flat off its middle; a skin sweeps them back
  // as fins along the aft half.
  if (n.radiator_m2 > 0) {
    // A skin has no slot: its fins sit along the aft hull, their chord at most 60% of the hull, so a big area
    // becomes a long span; the sweep stops the tips at the stern, clear of the plume.
    const skinChord = Math.min(wingChord, 0.6 * (length - 1.2 * big));
    const [a, b] = radiatorSlot ? [radiatorSlot[0] + length, radiatorSlot[0] + length + wingChord] : [1.2 * big, 1.2 * big + skinChord];
    const chord = b - a;
    const span = n.radiator_m2 / 2 / chord;
    const sweep = skin ? Math.min(span * Math.tan((40 * Math.PI) / 180), a) : 0;
    const root = skin ? R : style.spine_width_r * big;
    if (skin && span > 10 * length)
      notes.push(`A smooth hull has nowhere to put this much radiator: its fins would reach ${lengthWords(span)} out on each side. Ships with drives this hot carry radiators on booms.`);
    for (const side of [1, -1])
      pieces.push({ system: "radiators", shape: "panel", x0: a, x1: b, r0: 0, r1: 0, y: side * root, z: 0, span: side * span, sweep, ...(side > 0 ? { label: `radiators at ${Math.round(n.radiator_k)} K` } : {}) });
  }
  const grown = fit ? fitParts(pieces, fit, length, big, skin ? R : big) : length;
  const across = Math.max(2 * big, ...pieces.filter((p) => p.shape === "panel").map((p) => 2 * (Math.abs(p.y) + Math.abs(p.span ?? 0))));
  if (fit?.notes) notes.push(...fit.notes);
  return { name: s.name, style: styleId, seed, pieces, length_m: grown, across_m: across, needs: n, notes, ...(fit ? { fit } : {}) };
}

/** Draw what the ship's abilities fitted (ship-abilities.ts): a shield cap ahead of the nose, wings low on the hull,
 * legs round the stern (or wheels under the belly), a parachute canister behind the shield, an intake under the
 * bow. Sizes come from `fit`; only the placing is the designer's. Returns the new length. */
function fitParts(pieces: Piece[], fit: Fitted, length: number, big: number, bodyR: number): number {
  let end = length;
  const nose = pieces.filter((p) => p.shape === "body" && p.system !== "spine").reduce((a, p) => (p.x1 > a.x1 ? p : a));
  if (fit.shield) {
    // A blunt sphere-cone: the base meets the nose, the cap stands a third of the base radius proud. A pointed nose
    // is cut short and blunted to carry it: a spike cannot lead a ship into the air.
    const b = fit.shield.base_r;
    if (nose.r1 < 0.2 * nose.r0) {
      nose.x1 = nose.x0 + 0.4 * (nose.x1 - nose.x0);
      nose.r1 = Math.min(nose.r0, 0.8 * b);
      end = nose.x1;
    }
    const depth = 0.35 * b;
    pieces.push({ system: "shield", shape: "body", x0: end, x1: end + depth, r0: b, r1: 0.4 * b, y: 0, z: 0, label: `${fit.shield.name} heat shield` });
    end += depth;
  }
  if (fit.chute) {
    const r = 0.18 * nose.r1 + 0.12 * nose.r0;
    pieces.push({ system: "chute", shape: "body", x0: nose.x1 - 3 * r, x1: nose.x1 - r, r0: r, r1: r, y: 0, z: Math.max(nose.r0, nose.r1) + r, label: `parachute, ${Math.round(fit.chute.diameter_m)} m across` });
  }
  if (fit.scoop) {
    const r = fit.scoop.radius_m;
    const x1 = nose.x0;
    pieces.push({ system: "scoop", shape: "body", x0: Math.max(0, x1 - 4 * r), x1, r0: 0.4 * r, r1: r, y: 0, z: -(bodyR + r), label: "fuel scoop" });
  }
  if (fit.lift?.form === "wings") {
    // Two wings low on the hull, roots near the middle, tips swept back no further than the stern.
    const chord = Math.min(fit.lift.chord_m, 0.6 * length);
    const span = fit.lift.area_m2 / 2 / chord;
    const x0 = Math.max(0.1 * length, 0.45 * length - chord / 2);
    const sweep = Math.min(span * Math.tan((fit.lift.sweep_deg * Math.PI) / 180), x0);
    for (const side of [1, -1])
      pieces.push({ system: "wings", shape: "panel", x0, x1: x0 + chord, r0: 0, r1: 0, y: side * bodyR, z: -0.3 * bodyR, span: side * span, sweep, ...(side > 0 ? { label: `wings, ${Math.round(fit.lift.area_m2)} m²` } : {}) });
  }
  if (fit.legs?.gear === "legs") {
    // Four legs splayed round the stern, reaching past the drive's bell so the ship stands on them.
    const ring = 0.85 * big;
    const r = 0.05 * big;
    for (let k = 0; k < 4; k++) {
      const a = Math.PI / 4 + (k * Math.PI) / 2;
      pieces.push({ system: "legs", shape: "body", x0: -0.3 * big, x1: 1.2 * big, r0: r, r1: r, y: ring * Math.cos(a), z: ring * Math.sin(a), ...(k === 0 ? { label: "landing legs" } : {}) });
    }
  } else if (fit.legs?.gear === "wheels") {
    const r = 0.12 * bodyR;
    for (const x of [0.2 * length, 0.55 * length, 0.85 * length]) pieces.push({ system: "legs", shape: "body", x0: x - r, x1: x + r, r0: r, r1: r, y: 0, z: -(bodyR + r), ...(x > 0.8 * length ? { label: "landing gear" } : {}) });
  }
  return end;
}

/** A handful of remixes: the same ship and style, different choices inside the style's ranges. */
export function remixes(s: DesignShip, n: Needs, styleId: string, style: ShipStyle, count: number, first = 1): ShipLayout[] {
  return Array.from({ length: count }, (_, i) => designShip(s, n, styleId, style, first + i));
}

const words = (x: number) => (x >= 1e4 ? Math.round(x).toLocaleString("en-GB") : x >= 100 ? Math.round(x).toString() : x >= 10 ? x.toFixed(0) : x.toPrecision(2));

function lengthWords(m: number): string {
  return m >= 2000 ? `${words(m / 1000)} km` : `${words(m)} m`;
}

function powerWords(w: number): string {
  for (const [f, u] of [[1e15, "PW"], [1e12, "TW"], [1e9, "GW"], [1e6, "MW"], [1e3, "kW"]] as const) if (w >= f) return `${words(w / f)} ${u}`;
  return `${words(w)} W`;
}

/** Words for the design, for the text tier and the call-outs' "why". */
export function narrateDesign(l: ShipLayout, style: ShipStyle): string {
  const n = l.needs;
  const out = [`${l.name}, ${style.name.toLowerCase()}: ${lengthWords(l.length_m)} long and ${lengthWords(l.across_m)} across.`];
  if (n.crew > 0) out.push(`Quarters for ${n.crew} hold ${words(n.crew_m3)} m³.`);
  if (n.cargo_m3 > 0) out.push(`The hold takes ${words(n.cargo_m3)} m³.`);
  out.push(`Tanks hold ${words(n.tanks.reduce((a, t) => a + t.volume_m3, 0))} m³ of propellant.`);
  if (n.radiator_m2 > 0) {
    const area = n.radiator_m2 >= 1e6 ? `${words(n.radiator_m2 / 1e6)} km²` : `${words(n.radiator_m2)} m²`;
    out.push(`Its drive leaves ${powerWords(n.waste_w)} of waste heat, so its radiators span ${area} at ${Math.round(n.radiator_k)} K.`);
  } else out.push("Its drive carries its own heat away in the exhaust, so it needs no big radiators.");
  const f = l.fit;
  if (f?.shield) out.push(`A ${f.shield.name} heat shield ${words(2 * f.shield.base_r)} m across leads it into the air.`);
  if (f?.lift) out.push(f.lift.form === "wings" ? `Wings of ${words(f.lift.area_m2)} m², ${lengthWords(f.lift.span_m)} tip to tip, land it on a runway at ${(f.runway ?? []).join(" and ")}.` : `Its hull is shaped to lift, so it lands on a runway at ${(f.runway ?? []).join(" and ")} without wings.`);
  if (f?.legs?.gear === "legs") out.push("It stands on four landing legs.");
  if (f?.chute) out.push(`A parachute ${words(f.chute.diameter_m)} m across slows it before touchdown.`);
  if (f?.scoop) out.push(`A fuel scoop of ${words(f.scoop.area_m2)} m² fills its tanks skimming a giant's upper air.`);
  if (n.by_hand.length) out.push(`Set by hand: ${n.by_hand.map((k) => k.replace("_m3", "").replace("_m2", "")).join(", ")}.`);
  return [...out, ...n.notes, ...l.notes].join(" ");
}
