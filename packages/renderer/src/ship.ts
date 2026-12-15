// Ship records as the ship sums read them, and the tanks as the 3D model sizes them. Every figure (tank room from
// propellant over density, the shield's mass, the drive's thrust, jet power, delta-v and burn) is the kernel's
// `ship_sums` answer (SS1, ui-contract ship-sums.ts), worked out by the editable ship blocks. The old flat drawing of a
// hull (hullFromShip, shipPaths, the Chart side view) is gone (Alex 15 Dec 2026): a picture of a ship is its 3D model.
import type { ShipDrive, ShipTankNeed } from "../../ui-contract/src/index.ts";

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

/** The density a tank is drawn at when the sheet cannot size its fuel: authored, in the fudge register. */
export const STAND_IN_KG_M3 = 100;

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
  return tanks.map((k) => ({ name: k.name, t: k.t, volume_m3: k.volume_m3 ?? (k.t * 1e3) / STAND_IN_KG_M3, stand_in: k.volume_m3 === null, ...(k.src ? { src: k.src } : {}) }));
}
