// V3 gap item 14, part 1: ships drawn from their own physics. A hull is not a model someone uploads; it is built
// from what the ship record says it carries. Every figure (tank room from propellant over density, the shield's mass,
// the drive's thrust, jet power, delta-v and burn) is the kernel's `ship_sums` answer (SS1, ui-contract ship-sums.ts),
// worked out by the editable ship blocks; this file only draws and words it.
import { constant, SHEET_BANDS, type ShipDrive, type ShipNeeds, type ShipTankNeed } from "../../ui-contract/src/index.ts";

/** A ship as NAV reads it (ui-contract NavShip), with the fuels the base-nav record lists. */
export interface ShipRecord {
  name: string;
  accel_g: number;
  sustained: boolean;
  exhaust_km_s: number;
  wet_t: number;
  dry_t: number;
  fuels?: string[];
  /** Each fuel's share of the propellant mass (galaxy and travel thread's nav package). Missing: equal shares. */
  fuel_shares?: Readonly<Record<string, number>>;
  shield_g_cm2?: number;
  jump?: { tank_t?: number };
}

/** The drive's figures, as the kernel's ship blocks give them. */
export type DriveFacts = ShipDrive;

const sq = (x: number) => x * x;

/** The band light of a wavelength falls in, in plain words: a label read off the sheet's Bands table (RK10), never a gate. */
export function bandOf(m: number): string {
  const rows = SHEET_BANDS.filter((b) => b.kind === "light" && b.from_m !== undefined && b.to_m !== undefined);
  const row = rows.find((b) => m >= b.from_m! && m < b.to_m!) ?? (m < rows[0]!.from_m! ? rows[0]! : rows.at(-1)!);
  return row.plain;
}

export type HullPartKind = "engine" | "tank" | "crew";

export interface HullPart {
  kind: HullPartKind;
  name: string;
  /** Along the axis from the nozzle's exit, in metres. */
  from_m: number;
  to_m: number;
  radius_m: number;
  mass_t?: number;
  volume_m3?: number;
  /** True when the sheet does not give this part's size, so it is drawn at a stand-in length. */
  stand_in?: boolean;
  src?: string;
}

export interface Hull {
  name: string;
  radius_m: number;
  length_m: number;
  parts: HullPart[];
  /** Mass the crew module's shield needs, against the ship's dry mass. */
  shield_t: number;
  notes: string[];
}

/** Hull proportions: authored, in the fudge register. */
export const HULL_SHAPE = { fineness: 4, crew_length: 1, engine_length: 1.2, bell_exit: 0.8, throat: 0.25, stand_in_kg_m3: 100 } as const;

/** One tank as drawn: its mass, its volume at the stored density (or the stand-in density), and whether the sheet
 * sized it. */
export interface TankNeed {
  name: string;
  t: number;
  volume_m3: number;
  stand_in: boolean;
  src?: string;
}

/** The kernel's tanks as drawn: a fuel the sheet cannot size is drawn at a stand-in density (fudge register), marked
 * as such. Presentation only: the stand-in never reaches a figure. */
export function drawnTanks(tanks: readonly ShipTankNeed[]): TankNeed[] {
  return tanks.map((k) => ({ name: k.name, t: k.t, volume_m3: k.volume_m3 ?? (k.t * 1e3) / HULL_SHAPE.stand_in_kg_m3, stand_in: k.volume_m3 === null, ...(k.src ? { src: k.src } : {}) }));
}

/** The hull's radius: the one at which the tanks make a cylinder `fineness` diameters long. */
const hullRadius = (tanks: readonly TankNeed[]) => Math.cbrt(Math.max(1, tanks.reduce((a, k) => a + k.volume_m3, 0)) / (2 * Math.PI * HULL_SHAPE.fineness));

/** The crew module's outer shell, m2: what its shield wraps (ask `ship_sums` with it as `shell_m2`). */
export function hullShell(n: ShipNeeds): number {
  const r = hullRadius(drawnTanks(n.tanks));
  return 2 * Math.PI * r * HULL_SHAPE.crew_length * r + 2 * Math.PI * r * r;
}

/** Build a hull from the kernel's needs: one tank per stored part of each fuel, a crew module whose skin is the
 * shield (its mass the kernel's, asked over `hullShell`), and an engine at the back. */
export function hullFromShip(s: ShipRecord, n: ShipNeeds): Hull {
  const tanks = drawnTanks(n.tanks);
  const notes = n.notes.filter((x) => !x.startsWith("The ship record gives no crew"));
  const r = hullRadius(tanks);
  const parts: HullPart[] = [];
  let at = 0;
  const engine = HULL_SHAPE.engine_length * r;
  parts.push({ kind: "engine", name: "engine", from_m: 0, to_m: engine, radius_m: HULL_SHAPE.bell_exit * r });
  at = engine;
  for (const k of tanks) {
    const v = k.stand_in ? undefined : k.volume_m3;
    const len = k.volume_m3 / (Math.PI * r * r);
    parts.push({ kind: "tank", name: k.name, from_m: at, to_m: at + len, radius_m: r, mass_t: k.t, volume_m3: v, stand_in: k.stand_in, src: k.src });
    at += len;
  }
  const crewLen = HULL_SHAPE.crew_length * r;
  const shield_t = n.shield_t;
  parts.push({ kind: "crew", name: "crew module", from_m: at, to_m: at + crewLen, radius_m: r, mass_t: shield_t || undefined });
  at += crewLen;
  if (shield_t > s.dry_t) notes.push(`Its shield alone would weigh ${round(shield_t)} t, more than the ship's dry mass of ${round(s.dry_t)} t.`);
  return { name: s.name, radius_m: r, length_m: at, parts, shield_t, notes };
}

/** The hull's outline as (along, radius) pairs from the nozzle to the nose, for a lathe (three.js LatheGeometry
 * takes these as x = radius, y = along). The bell narrows to its throat, then the hull runs at full radius. */
export function hullProfile(h: Hull): [number, number][] {
  const e = h.parts[0]!;
  const r = h.radius_m;
  const out: [number, number][] = [[0, 0], [0, e.radius_m]];
  const steps = 8;
  // A bell: radius falls from the exit to the throat along a parabola.
  for (let i = 1; i <= steps; i++) {
    const u = i / steps;
    out.push([u * e.to_m * 0.8, HULL_SHAPE.throat * r + (e.radius_m - HULL_SHAPE.throat * r) * sq(1 - u)]);
  }
  out.push([e.to_m, HULL_SHAPE.throat * r], [e.to_m, r], [h.length_m, r], [h.length_m, 0]);
  return out;
}

export interface PlumeShape {
  /** Length of the Chart glyph in hull radii: grows by one radius per factor of ten in jet power above 1 MW. */
  length_r: number;
  /** Half-angle of the Chart glyph's cone. */
  half_angle_deg: number;
}

/** The Chart glyph for a plume (schematic, in the fudge register): its length reads the jet power on a log scale. */
export function plumeShape(d: DriveFacts): PlumeShape {
  const decades = Math.log10(Math.max(d.jet_power_w, 1e6) / 1e6);
  return { length_r: 1 + decades, half_angle_deg: 12 };
}

/** Side-view SVG paths for the Chart style: hull outline, part dividers and the plume, nozzle to the left.
 * `size` is the frame [width, height] in pixels; the drawing fits with a margin. */
export function shipPaths(h: Hull, d: DriveFacts, size: [number, number]): { hull: string; dividers: string; plume: string; scale: number } {
  const p = plumeShape(d);
  const plumeLen = p.length_r * h.radius_m;
  const total = h.length_m + plumeLen;
  const scale = Math.min((size[0] * 0.9) / total, (size[1] * 0.8) / (2 * Math.max(h.radius_m, plumeLen * Math.tan((p.half_angle_deg * Math.PI) / 180))));
  const x0 = (size[0] - total * scale) / 2 + plumeLen * scale;
  const cy = size[1] / 2;
  const X = (a: number) => (x0 + a * scale).toFixed(1);
  const Y = (rr: number) => (cy - rr * scale).toFixed(1);
  const prof = hullProfile(h);
  const top = prof.map(([a, rr], i) => `${i ? "L" : "M"}${X(a)} ${Y(rr)}`).join(" ");
  const bottom = [...prof].reverse().map(([a, rr]) => `L${X(a)} ${Y(-rr)}`).join(" ");
  // The step from the engine to the first tank is already in the outline.
  const dividers = h.parts.slice(2).map((q) => `M${X(q.from_m)} ${Y(q.radius_m)} L${X(q.from_m)} ${Y(-q.radius_m)}`).join(" ");
  const e = h.parts[0]!.radius_m;
  const spread = e + plumeLen * Math.tan((p.half_angle_deg * Math.PI) / 180);
  const plume = `M${X(0)} ${Y(e)} L${X(-plumeLen)} ${Y(spread)} L${X(-plumeLen)} ${Y(-spread)} L${X(0)} ${Y(-e)} Z`;
  return { hull: `${top} ${bottom} Z`, dividers, plume, scale };
}

const round = (x: number) => (x >= 100 ? Math.round(x).toLocaleString("en-GB") : x >= 10 ? x.toFixed(0) : x.toPrecision(2));

function siWords(x: number, unit: string): string {
  const steps: [number, string][] = [[1e18, "E"], [1e15, "P"], [1e12, "T"], [1e9, "G"], [1e6, "M"], [1e3, "k"], [1, ""]];
  for (const [f, p] of steps) if (Math.abs(x) >= f) return `${round(x / f)} ${p}${unit}`;
  return `${x.toPrecision(2)} ${unit}`;
}

function timeWords(s: number): string {
  const day = constant("day");
  if (s < 120) return `${round(s)} seconds`;
  if (s < 7200) return `${round(s / 60)} minutes`;
  if (s < 2 * day) return `${round(s / 3600)} hours`;
  return `${round(s / day)} days`;
}

/** Words for the text tier and the Curious depth. */
export function narrateShip(h: Hull, d: DriveFacts): string {
  const tanks = h.parts.filter((p) => p.kind === "tank");
  const sized = tanks.filter((p) => !p.stand_in);
  const lines = [
    `${h.name}: ${round(h.length_m)} m long and ${round(2 * h.radius_m)} m across, built round ${round(sized.reduce((a, p) => a + (p.volume_m3 ?? 0), 0))} m³ of tanks.`,
    `Thrust ${siWords(d.thrust_n, "N")}; the jet carries ${siWords(d.jet_power_w, "W")} and the tanks last ${timeWords(d.burn_s)} at full thrust, for ${round(d.delta_v_m_s / 1e3)} km/s of change in speed.`,
    `Each hydrogen atom's weight of exhaust carries ${siWords(d.ev_per_u, "eV")}: where the jet stops, that is enough for light up to ${bandOf(d.photon_m)}.`,
  ];
  if (h.shield_t > 0) lines.push(`The crew module's shield weighs ${round(h.shield_t)} t.`);
  return [...lines, ...h.notes].join(" ");
}

export const SHIP_REFS = {
  rocket: "Ackeret, J. 1946, Zur Theorie der Raketen, Helvetica Physica Acta 19, 103 (the relativistic rocket equation)",
  tsiolkovsky: "Tsiolkovsky, K. E. 1903, Exploration of the Universe with Reaction Machines, Nauchnoye Obozreniye 5",
  photon: "Planck: a photon of energy E has wavelength h c / E, with h and c from the master data sheet",
} as const;
