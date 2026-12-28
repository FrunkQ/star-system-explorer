// What a station in orbit keeps, racked along its spine (BM4; Alex, 26 Dec 2026: "gas stations floting habs with harvested gas
// in pressure tanks in orbit in gas giants"): the plant that squeezes and sorts it, the tanks in fours round an open frame,
// largest nearest the plant, and arms at the far end for ships to come to, clear of all of it. How much is kept is the
// kernel's (`base_sums` stores); this says how it is held. The works round a small asteroid straps the same tanks on.
import type { BasePurpose, BaseSums, PartsPalette } from "../../ui-contract/src/index.ts";
import type { BuiltPart } from "./ship-build.ts";

/** A thing held: a part at a size, in a colour. */
export interface Held {
  key: string;
  part: string;
  length_m: number;
  radius_m: number;
  paint?: string;
}

const near = (x: number) => Math.round(x * 100) / 100;
/** Authored for the picture (fudge register, BM4-farm): a long tank's length for its radius and the least a tank is across; the
 * frame's half width for the radius of the tanks round it, so four fit; the gap between rows; how long an arm for a ship is. */
const FARM = { long: 5, least_m: 1.5, frame: 0.46, gap_m: 1.5, arm_m: 16 } as const;

/** What draws from the ground under it, and so has no work in orbit. */
const WELLS = new Set(["works-wellhead"]);

/** The tanks a store is kept in, largest first: gas in spheres, the rest in long tanks. */
export function tanksOf(s: Pick<BaseSums, "stores">, paint: (k: number) => string): Held[] {
  return s.stores
    .filter((x) => !x.indoors)
    .flatMap((x, k) => {
      const ball = x.keep === "pressure" || x.id === "air";
      const r = near(Math.max(FARM.least_m, ball ? Math.cbrt((3 * x.each_m3) / (4 * Math.PI)) : Math.cbrt(x.each_m3 / (FARM.long * Math.PI))));
      return Array.from({ length: x.count }, (_, i) => ({ key: `${x.id}-${i + 1}`, part: ball ? "tank-round" : "tank-10m", length_m: near(ball ? 2 * r : FARM.long * r), radius_m: r, paint: x.keep ? paint(1 + k) : "#D8D6CF" }));
    })
    .sort((a, b) => b.radius_m - a.radius_m);
}

/** The plant for so many people, by part, that is not stood well apart. */
export function plantOf(purpose: BasePurpose | undefined, people: number, palette: PartsPalette, o: { most?: number; in_space?: boolean } = {}): string[] {
  const has = new Set(palette.parts.map((p) => p.id));
  return (purpose?.works ?? []).flatMap((w) => (has.has(w.part) && !w.apart_m && !(o.in_space && WELLS.has(w.part)) ? Array.from({ length: Math.min(w.most, Math.max(1, Math.round(people / w.people_each))) }, () => w.part) : [])).slice(0, o.most ?? 5);
}

/** A run of parts laid nose to tail, and the part whose front is free for what comes next. */
export interface Run {
  parts: BuiltPart[];
  nose: string;
}
/** Clipped in front of a part, or the first of its build. */
const ahead = (on: string | null): Partial<BuiltPart> => (on ? { on, place: "front" } : {});

/** The plant, each works standing on one plate that carries them all, round the spine (`hold_m` its radius) where there are
 * several. */
export function plantDeck(on: string, hold_m: number, plant: readonly string[], palette: PartsPalette, paint: (k: number) => string): Run {
  if (!plant.length) return { parts: [], nose: on };
  const parts = new Map(palette.parts.map((p) => [p.id, p]));
  // Each works lies with its long side across its own arm from the spine.
  const [wide, deep] = [0, 1].map((k) => Math.max(...plant.map((id) => [parts.get(id)!.shape.radius_m, (parts.get(id)!.shape.span_m ?? 0) / 2].sort((a, b) => b - a)[k]!))) as [number, number];
  const ring = plant.length === 1 ? 0 : deep + 0.5 + Math.max(hold_m, plant.length > 2 ? wide / Math.tan(Math.PI / plant.length) : 0);
  const tall = Math.max(...plant.map((id) => parts.get(id)!.shape.length_m));
  const out: BuiltPart[] = [{ key: "plant-floor", part: "slab", radius_m: near(Math.hypot(ring + deep, wide) + 0.5), paint: "#8E9291", ...ahead(on) }];
  plant.forEach((id, i) => out.push({ key: `works-${i + 1}`, part: id, paint: paint(i), on: "plant-floor", place: "front", ...(ring ? { ring_m: near(ring), clock_deg: (360 * i) / plant.length, turn_deg: 90 - (360 * i) / plant.length } : {}) }));
  // One works alone stands on the spine, so what comes next stands on it.
  if (ring) out.push({ key: "plant-spine", part: "truss", length_m: near(tall + FARM.gap_m), radius_m: near(Math.max(0.6, 0.5 * hold_m)), on: "plant-floor", place: "front" });
  return { parts: out, nose: ring ? "plant-spine" : "works-1" };
}

/** The tanks round open frames, up to four to each, unlike sizes never on one frame. */
export function racks(on: string | null, tanks: readonly Held[]): Run {
  const out: BuiltPart[] = [];
  let nose = on ?? "";
  for (let i = 0, rack = 1; i < tanks.length; rack++) {
    const alike = tanks.slice(i, i + 4).findIndex((t) => t.part !== tanks[i]!.part || t.radius_m !== tanks[i]!.radius_m);
    const four = tanks.slice(i, i + (alike < 0 ? 4 : alike));
    i += four.length;
    const [r, l] = [Math.max(...four.map((t) => t.radius_m)), Math.max(...four.map((t) => t.length_m))];
    const key = `rack-${rack}`;
    out.push({ key, part: "truss", length_m: near(l + FARM.gap_m), radius_m: near(Math.max(0.6, FARM.frame * r)), ...ahead(nose || null) });
    four.forEach((t, k) => out.push({ ...t, on: key, place: "hull", along: 0.5, clock_deg: 45 + (360 * k) / four.length }));
    nose = key;
  }
  return { parts: out, nose };
}

/** Arms out sideways for ships to lie at, four to a hub, clear of the tanks beside them and of each other. */
export function arms(on: string | null, berths: number, tanks: readonly Held[]): Run {
  const out: BuiltPart[] = [];
  let nose = on ?? "";
  const reach = near(FARM.arm_m + 2 * Math.max(0, ...tanks.map((t) => t.radius_m)));
  for (let i = 0; i < berths; i++) {
    const hub = `berths-${1 + Math.floor(i / 4)}`;
    if (i % 4 === 0) {
      const next = `clear-${1 + i / 4}`;
      // The first of a build has nothing to stand clear of.
      if (nose) out.push({ key: next, part: "truss", length_m: reach, radius_m: 0.9, on: nose, place: "front" });
      out.push({ key: hub, part: "node-4", ...ahead(nose ? next : null) });
      nose = hub;
    }
    out.push({ key: `arm-${i + 1}`, part: "truss", length_m: reach, radius_m: 0.7, on: hub, place: "port", point: `port${1 + (i % 4) * (berths === 2 ? 2 : 1)}` }, { key: `dock-${i + 1}`, part: "docking-port", on: `arm-${i + 1}`, place: "front" });
  }
  return { parts: out, nose };
}

/** The plant, the racks and the berths, on from the front of `on`, whose radius is `hold_m`. */
export function tankFarm(on: string, hold_m: number, tanks: readonly Held[], plant: readonly string[], berths: number, palette: PartsPalette, paint: (k: number) => string): BuiltPart[] {
  const deck = plantDeck(on, hold_m, plant, palette, paint);
  const held = racks(deck.nose, tanks);
  const out = [...deck.parts, ...held.parts];
  return berths < 2 ? [...out, { key: "dock", part: "docking-port", on: held.nose, place: "front" }] : [...out, ...arms(held.nose, berths, tanks).parts];
}

/** A station's dishes, in pairs back to back along a boom from `from` metres up it toward its root: each its own way to
 * look, clear of the next. What is left of the boom comes back with them. */
export function boomDishes(links: BaseSums["links"], on: string, boom_m: number, from: number): BuiltPart[] {
  let at = from;
  return dishesOf(links).map(({ id, r }, i, all) => {
    const second = i % 2 === 1 && all[i - 1]!.r === r;
    if (!second) at -= dishRoom(r);
    return { key: id, part: "dish", on, place: "hull", along: Math.max(0.02, (at + dishRoom(r) / 2) / boom_m), clock_deg: second ? 225 : 45, radius_m: r };
  });
}
/** How much of a boom they take. */
export function boomDishesRoom(links: BaseSums["links"]): number {
  const all = dishesOf(links);
  return all.reduce((t, { r }, i) => t + (i % 2 === 1 && all[i - 1]!.r === r ? 0 : dishRoom(r)), 0);
}
const dishRoom = (r: number) => 2.15 * r + 0.5;
/** Every dish of every job, the widest first. */
export const dishesOf = (links: BaseSums["links"]): { id: string; r: number }[] =>
  (links ?? []).flatMap((l) => Array.from({ length: l.count }, (_, i) => ({ id: `dish-${l.id}-${i + 1}`, r: Math.round(50 * l.dish_m) / 100 }))).sort((a, b) => b.r - a.r);
