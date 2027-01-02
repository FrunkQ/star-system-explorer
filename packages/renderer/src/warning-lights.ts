// The red lights that warn aircraft off a launch or landing pad's tall parts (WL1; Alex 1 Jan 2027: "landing pads need red
// warning lights at the top strobing", "authentically"). Nothing is placed by hand: each comes from the pad's own parts, by
// the United States' rules for lighting tall structures (FAA Advisory Circular 70/7460-1N, 11 Aug 2026, sections 5.3 to 5.5 and
// figure A-6; the lamps themselves, 150/5345-43J, tables 3-4 and 3-5).
// Apollo 17's tower had one just so, red, at the foot of the rod on its crane (NASA photograph S72-54813).
import { isLaunch, mastWidth, ROD } from "./launch-pieces.ts";
import type { PlacedPart } from "./ship-build.ts";

type V3 = [number, number, number];

/** A warning light, in the pad's frame: x up. */
export interface WarningLight {
  at: V3;
  flux_lm: number;
  beam_deg: number;
  colour_nm: number;
  /** Flashes once in this many seconds, all of them together. Absent: it burns steadily. */
  flash_s?: number;
  lit?: number;
  /** The part it is on. */
  key: string;
}

const FT = 0.3048;
/** Up to so tall a structure has small lights alone; over it, a flashing one at the top and small ones below. */
const TALL_M = 150 * FT;
/** Over this, its lower lights are as bright as the top one, and there is a level of lights for each so much of its height. */
const LEVEL_M = 350 * FT;
/** A rod or aerial no longer than this may stand above the light; on a longer one the light goes to within this of its tip. */
const ROD_M = 40 * FT;
// Candelas, as sent out evenly all round (fudge register, WL1-warning-lights).
const ROUND = { beam_deg: 180, colour_nm: 625 };
const lumens = (cd: number) => 4 * Math.PI * cd;
/** 30 flashes a minute, every one in step, each alight for half its beat (a bulb's half to two thirds). */
const BEAT = { flash_s: 2, lit: 0.5 };
/** The flashing red beacon (L-864) and the small red light (L-810), which below a beacon flashes with it. */
const BEACON = { ...ROUND, flux_lm: lumens(2000), ...BEAT };
const SMALL = { ...ROUND, flux_lm: lumens(32.5) };
/** Something much lower than the tallest thing beside it is warned of by that. */
const LOW = 0.6;
/** How far a lamp stands clear of what it is fixed to. */
const CLEAR_M = 0.35;

const roofOf = (q: PlacedPart) => q.part.shape.roof;
const upright = (q: PlacedPart) => (!q.m || Math.abs(q.m[0]) > 0.99) && (q.part.kind === "truss" ? !isLaunch(roofOf(q)) || ["launch-tower", "launch-clad", "launch-mast"].includes(roofOf(q)!) : false);
const isMast = (q: PlacedPart) => roofOf(q) === "launch-mast";
const isBox = (q: PlacedPart) => roofOf(q) === "launch-tower" || roofOf(q) === "launch-clad";
const topOf = (q: PlacedPart) => q.x0 + q.part.shape.length_m;

/** Is it a launch or landing pad? Nothing that flies is one, whatever deck it has. */
export const isPad = (placed: readonly PlacedPart[]): boolean =>
  !placed.some((q) => q.part.kind === "engine") && placed.some((q) => isLaunch(roofOf(q)) || (typeof q.part.figures.deck_rated_kg?.v === "number" && q.part.figures.deck_rated_kg.v > 0));

export function warningLights(placed: readonly PlacedPart[]): WarningLight[] {
  if (!isPad(placed)) return [];
  const foot = Math.min(...placed.map((q) => q.x0));
  const on = (q: PlacedPart) => placed.filter((o) => o !== q && o.built.on === q.key && o.built.place === "front" && o.part.kind === "truss");
  const by = new Map(placed.map((q) => [q.key, q]));
  /** `top` is where its light goes, `tip` the end of its rod: its height, by the rules. */
  const columns: { base: PlacedPart; head: PlacedPart; top: number; tip: number }[] = [];
  for (const base of placed) {
    if (!upright(base) || base.built.unlit) continue;
    // What stands on another tower, or on the crane at its head, is part of that one.
    const under = base.built.on !== undefined && base.built.place === "front" ? by.get(base.built.on) : undefined;
    if (under && (upright(under) || roofOf(under) === "launch-crane")) continue;
    let head = base;
    for (let next = on(head)[0]; next; next = on(head)[0]) {
      if (isMast(next) && next.part.shape.length_m <= ROD_M) break;
      head = next;
    }
    const rod = isMast(head) ? ROD * head.part.shape.length_m : 0;
    columns.push({ base, head, top: topOf(head) - Math.min(rod, ROD_M), tip: topOf(on(head)[0] ?? head) });
  }
  if (!columns.length) return [];
  const tallest = Math.max(...columns.map((c) => c.tip - foot));
  const out: WarningLight[] = [];
  /** Two on opposite sides of a column at a height, so one shows from anywhere. `turn`: the other two corners. */
  const pair = (q: PlacedPart, x: number, lamp: Omit<WarningLight, "at" | "key">, turn: boolean) => {
    const w = q.part.shape.radius_m;
    const share = (x - q.x0) / q.part.shape.length_m;
    const r = (isMast(q) ? mastWidth(w, Math.min(share, 1 - ROD)) * Math.SQRT1_2 : w) + (x >= topOf(q) ? -0.1 * w : CLEAR_M);
    const a = ((q.built.turn_deg ?? 0) * Math.PI) / 180;
    for (const s of [-1, 1]) {
      const [y, z] = [s * r, (turn ? -s : s) * r];
      out.push({ key: q.key, at: [x, q.y + y * Math.cos(a) + z * Math.sin(a), q.z - y * Math.sin(a) + z * Math.cos(a)], ...lamp });
    }
  };
  for (const { base, head, top, tip } of columns) {
    const high = tip - foot;
    if (high < LOW * tallest) continue;
    const tall = high > TALL_M;
    const lamp = tall ? BEACON : high === tallest ? { ...SMALL, ...BEAT } : SMALL;
    const needle = isMast(head) && ROD * head.part.shape.length_m > ROD_M;
    // Two on a wide roof, round a long rod, and of the small ones always; else one beacon, beside whatever stands there.
    if (!tall || needle || (isBox(head) && head.part.shape.radius_m > 1.5)) pair(head, top + (needle ? 0 : CLEAR_M), lamp, false);
    else {
      const rod = on(head)[0] ?? (isMast(head) ? head : undefined);
      const aside = rod && rod !== head ? rod.part.shape.radius_m : rod ? mastWidth(head.part.shape.radius_m, 1 - ROD) : 0;
      out.push({ key: head.key, at: [top + CLEAR_M, head.y, head.z - aside], ...lamp });
    }
    if (!tall) continue;
    const levels = Math.max(2, Math.ceil(high / LEVEL_M));
    for (let i = 1; i < levels; i++) {
      const x = foot + ((top - foot) * i) / levels;
      if (x <= base.x0 || x >= topOf(base)) continue;
      pair(base, x, high > LEVEL_M ? BEACON : { ...SMALL, ...BEAT }, i % 2 === 1);
    }
  }
  return out;
}
