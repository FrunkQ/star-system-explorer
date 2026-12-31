// A ship's running lights, put where its own shape says, by the rules aircraft fly by (Alex, 29 Dec 2026: "use plane
// standards", "top white? bottom orange beacon??", "rows of the same colour are RIGHT - long boats have multiple sets. the
// number of lights slider will have full regular rows of each light - quite dense at HIGH, but sparser and more irregular as
// the slider drops - have it defaul to mid point"). Each kind has a row of its own, all of one colour: red along the port
// side and green along the starboard, each seen only from its own side, a white one low on both, white beacons flashing on
// top and orange ones beneath. One white light is right aft. Nothing is placed by hand: each sits on the hull where a line
// from outside first meets it.
// Colours, arcs, light and flashes: US 14 CFR 25.1385 to 25.1401 (position and anticollision lights), but for the orange,
// which is Alex's: those rules have beacons red or white.
import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import { keyedShare } from "../../ui-contract/src/index.ts";
import { partShapes } from "./builder-shapes.ts";
import type { LightNumbers } from "./lights.ts";
import { isEnvelope, type BuildRecipe, type PlacedPart } from "./ship-build.ts";

type V3 = [number, number, number];

/** A lamp on a ship, in the build's frame: the part it is on, and how it burns. */
export interface ShipLamp extends LightNumbers {
  key: string;
  at: V3;
  /** Which way the hull it is fixed to faces there, where that is known. */
  out?: V3;
  /** Flashes once in this many seconds, lit for `lit` of it (half when not given). Absent: steady. */
  flash_s?: number;
  lit?: number;
  /** It is seen only from this arc round the ship: its middle and its half, degrees from the nose toward port. Absent: all round. */
  arc?: { mid_deg: number; half_deg: number };
}

/** Where the slider stands on a ship that says nothing. */
export const SIMPLE_LIGHTS = 0.5;

// How each burns (fudge register, MS3-running-lights): the least light the rules ask for, sent out evenly. 40 candelas for
// the red and the green, 20 for the white aft and 400 for a beacon are 500, 250 and 5,000 lumens all round.
const RED_NM = 625;
const GREEN_NM = 525;
const ORANGE_NM = 590;
const ROUND = { beam_deg: 180 };
/** The arcs of 25.1387: from dead ahead round to 110 degrees on each side, and 70 to each side of dead astern. */
const PORT = { ...ROUND, flux_lm: 500, colour_nm: RED_NM, arc: { mid_deg: 55, half_deg: 55 } };
const STARBOARD = { ...ROUND, flux_lm: 500, colour_nm: GREEN_NM, arc: { mid_deg: -55, half_deg: 55 } };
const STERN = { ...ROUND, flux_lm: 250, arc: { mid_deg: 180, half_deg: 70 } };
/** 43 flashes a minute: the rule is 40 to 100. */
const BEAT = { ...ROUND, flux_lm: 5000, flash_s: 1.4 };
const ABOVE = { ...BEAT, lit: 0.12 };
const BELOW = { ...BEAT, colour_nm: ORANGE_NM, lit: 0.25 };
const ALONG: LightNumbers = { ...ROUND, flux_lm: 250 };
const TIP: LightNumbers = { ...ROUND, flux_lm: 150 };

/** A full row has a light about every so many metres, but no fewer or more than this; its beacons stand so many times farther apart. */
const EVERY_M = 2.5;
const FULL = [4, 36] as const;
const BEACONS = 4;
/** However low the slider, a ship keeps a set for about each so many metres of it. */
const SET_M = 45;
/** The clock angles of the rows, port first: the coloured ones a little above the middle, clear of the windows and the name. */
const SIDES = [72, 288] as const;
const LOW = [118, 242] as const;
const MIDDLE = [0, 180] as const;

/** What a light may be fixed to: the ship's body, not its panels, engines, feet, frames or its other lights. */
const BODY = new Set(["stage", "tank", "habitat", "node", "power", "bay", "deck", "pod", "shell", "store", "sensor"]);
const isPanel = (q: PlacedPart) => q.part.kind === "radiator" || q.part.kind === "solar" || q.part.kind === "wing";

/** How far up the slider a build stands: its own setting, or the middle for a craft with engines. */
export const lightsSetting = (recipe: Pick<BuildRecipe, "running_lights">, placed: readonly PlacedPart[]): number =>
  Math.max(0, Math.min(1, recipe.running_lights ?? (placed.some((q) => q.part.kind === "engine") ? SIMPLE_LIGHTS : 0)));

/**
 * How lit a craft is inside, 0 (dark) to 1 (every room): its lights' one setting drives its rooms as well (Alex, 31 Dec
 * 2026: "all ships have indoor lights also linked to # lights"). One that says nothing is lit as usual, engines or none; a
 * real craft, drawn with what it had and no more, is dark until somebody lights it.
 */
export const indoorLights = (recipe: Pick<BuildRecipe, "running_lights" | "looks">): number =>
  Math.max(0, Math.min(1, recipe.running_lights ?? (recipe.looks?.livery?.fittings === false ? 0 : SIMPLE_LIGHTS)));

/** The share of its rooms with a light on, at a setting: none at 0, most in the middle, all at 1. */
export const roomsLit = (setting: number): number => 1 - (1 - Math.max(0, Math.min(1, setting))) ** 2.65;

/**
 * The order a row's places are lit in as the slider rises, from the one it starts with: each next is far from those already
 * lit, but not evenly so, by a throw of its own that is always the same. So a sparse row is irregular and never bunched, a
 * light once lit stays, and full on every place is.
 */
export function lightingOrder(places: number, first: number, row: number): number[] {
  const out = places > 0 ? [first] : [];
  const left = new Set(Array.from({ length: places }, (_, i) => i).filter((i) => i !== first));
  while (left.size) {
    let best = { i: -1, worth: -1 };
    for (const i of left) {
      const clear = Math.min(...out.map((j) => Math.abs(i - j)));
      const worth = Math.min(clear, places / (2 * out.length + 2)) * (0.2 + 0.8 * keyedShare(`lights/${row}/${places}/${i}`));
      if (worth > best.worth) best = { i, worth };
    }
    out.push(best.i);
    left.delete(best.i);
  }
  return out;
}

/** The lights of a build at a setting, 0 (none) to 1 (as many as fit). */
export function runningLights(placed: readonly PlacedPart[], setting: number): ShipLamp[] {
  if (!(setting > 0)) return [];
  const paint = new MeshBasicMaterial({ side: DoubleSide });
  const body: Mesh[] = [];
  const tips: ShipLamp[] = [];
  const [lo, hi] = [new Vector3(Infinity, Infinity, Infinity), new Vector3(-Infinity, -Infinity, -Infinity)];
  for (const q of placed) {
    if (q.built.unlit) continue;
    const panel = isPanel(q);
    if (!panel && (!BODY.has(q.part.kind) || (q.part.kind === "shell" && q.part.shape.hint === "panel"))) continue;
    const pieces = partShapes(q, 12);
    if (panel) {
      // Its tip: the corner furthest from the ship's line.
      let far = -1;
      let at: V3 = [0, 0, 0];
      for (const p of pieces) {
        const pos = p.geometry.attributes.position!;
        for (let i = 0; i < pos.count; i++) {
          const r = Math.hypot(pos.getY(i), pos.getZ(i));
          if (r > far + 1e-6) (far = r), (at = [pos.getX(i), pos.getY(i), pos.getZ(i)]);
        }
      }
      tips.push({ key: q.key, at, ...TIP });
    } else
      for (const p of pieces) {
        p.geometry.computeBoundingBox();
        lo.min(p.geometry.boundingBox!.min);
        hi.max(p.geometry.boundingBox!.max);
        const m = new Mesh(p.geometry, paint);
        m.userData.key = q.key;
        body.push(m);
      }
    if (panel) for (const p of pieces) p.geometry.dispose();
  }
  if (!body.length) return [];
  const reach = 2 * Math.max(hi.y, -lo.y, hi.z, -lo.z, 1);
  const long = hi.x - lo.x;
  const ray = new Raycaster();
  /** Where a line coming in from outside first meets the ship, a hand's width off it. */
  const meet = (from: Vector3, way: Vector3): Pick<ShipLamp, "key" | "at" | "out"> | null => {
    ray.set(from, way);
    const hit = ray.intersectObjects(body, false)[0];
    if (!hit) return null;
    const face = hit.face!.normal.clone();
    if (face.dot(way) > 0) face.negate();
    return { key: hit.object.userData.key as string, at: hit.point.addScaledVector(way, -0.05).toArray() as V3, out: face.toArray() as V3 };
  };
  const beside = (x: number, clock_deg: number) => {
    // A touch off the hour, so that a line never runs along the seam between two faces and slips through.
    const a = ((clock_deg + 0.4) * Math.PI) / 180;
    const out = new Vector3(0, Math.sin(a), Math.cos(a));
    return meet(out.clone().multiplyScalar(reach).setX(x), out.negate());
  };
  const out: ShipLamp[] = [];
  const put = (hit: ReturnType<typeof meet>, lamp: Omit<ShipLamp, "key" | "at" | "out">) => {
    if (hit) out.push({ ...hit, ...lamp });
  };
  // Only a craft that goes somewhere has a left, a right and a stern: a station has beacons and white lights alone.
  const flies = placed.some((q) => q.part.kind === "engine" && !q.built.unlit);
  const full = Math.round(Math.max(FULL[0], Math.min(FULL[1], long / EVERY_M)));
  // The white one as far aft as there is hull to fix it to.
  for (let i = 0; flies && i < full; i++) {
    const hit = beside(lo.x + ((i + 0.5) / full) * long, 0);
    if (!hit) continue;
    put(hit, STERN);
    break;
  }
  const held = placed.find(isEnvelope);
  // On an envelope the name is across the middle, back and front: no beacon sits on it.
  const named = (x: number) => !!held && Math.abs(x - (held.x0 + held.part.shape.length_m / 2)) < 0.4 * held.part.shape.radius_m;
  /** Two rows facing each other, lit alike, wherever there is hull for both; the first where it is widest, or nearest the middle. */
  const rows = (row: number, places: number, clocks: readonly [number, number], [a, b]: readonly [Omit<ShipLamp, "key" | "at" | "out">, Omit<ShipLamp, "key" | "at" | "out">], widest: boolean) => {
    const at: { a: ReturnType<typeof meet>; b: ReturnType<typeof meet>; worth: number }[] = [];
    for (let i = 0; i < places; i++) {
      const x = lo.x + ((i + 0.5) / places) * long;
      if (clocks === MIDDLE && named(x)) continue;
      const [p, q] = [beside(x, clocks[0]), beside(x, clocks[1])];
      if (p && q) at.push({ a: p, b: q, worth: (widest ? Math.round((p.at[1] - q.at[1]) * 10) : 0) - Math.abs((i + 0.5) / places - 0.5) });
    }
    const first = at.reduce((best, x, i) => (x.worth > at[best]!.worth ? i : best), 0);
    const least = Math.min(at.length, Math.max(1, Math.round(long / SET_M)));
    const lit = Math.round(least + (at.length - least) * setting ** 2);
    for (const i of lightingOrder(at.length, first, row).slice(0, lit).sort((x, y) => x - y)) put(at[i]!.a, a), put(at[i]!.b, b);
  };
  if (flies) rows(1, full, SIDES, [PORT, STARBOARD], true);
  rows(2, full, LOW, [ALONG, ALONG], false);
  rows(3, Math.max(1, Math.round(full / BEACONS)), MIDDLE, [ABOVE, BELOW], false);
  out.push(...tips.slice(0, Math.round(tips.length * setting ** 2)));
  for (const m of body) m.geometry.dispose();
  paint.dispose();
  return out;
}

/** The lights a ship's own light parts carry, in the build's frame. */
export function partLamps(placed: readonly PlacedPart[]): ShipLamp[] {
  return placed.filter((q) => q.part.light).map((q) => {
    const l = q.part.light!;
    return { key: q.key, at: q.c ? ([...q.c] as V3) : [q.x0 + q.part.shape.length_m / 2, q.y, q.z], flux_lm: l.flux_lm, beam_deg: l.beam_deg, ...(l.colour_k !== undefined ? { colour_k: l.colour_k } : {}), ...(l.flash_s ? { flash_s: l.flash_s } : {}) };
  });
}

/** The edge of a lamp's arc, degrees: it fades over this, so none snaps on. */
const EDGE_DEG = 4;

/** How much of a lamp is seen, 0 to 1, from a way off it in the build's frame (x to the nose, y to port). */
export function shownFrom(l: Pick<ShipLamp, "arc">, [x, y]: readonly [number, number, ...number[]]): number {
  if (!l.arc) return 1;
  const off = Math.abs(((((Math.atan2(y, x) * 180) / Math.PI - l.arc.mid_deg) % 360) + 540) % 360 - 180);
  return Math.max(0, Math.min(1, (l.arc.half_deg + EDGE_DEG / 2 - off) / EDGE_DEG));
}

/** Whether a flashing lamp is lit at a moment, and how long until that changes, s. Null time (reduced motion): steady. */
export function beatAt(l: Pick<ShipLamp, "flash_s" | "lit">, t_s: number | null): { on: boolean; left_s: number } {
  if (!l.flash_s || t_s === null) return { on: true, left_s: Infinity };
  const x = t_s / l.flash_s - Math.floor(t_s / l.flash_s);
  const lit = l.lit ?? 0.5;
  return x < lit ? { on: true, left_s: (lit - x) * l.flash_s } : { on: false, left_s: (1 - x) * l.flash_s };
}
