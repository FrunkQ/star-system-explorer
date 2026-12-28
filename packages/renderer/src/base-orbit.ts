// A colony in orbit (BM1; Alex 25 Dec 2026: "have it able to do orbital colonies too"): the same people, purposes and
// rooms as a base on the ground (base-maker.ts), put together from cans, nodes and trusses the Shipyard has. A small post
// hangs weightless round a string of nodes; a bigger one swings its cans round on spokes, at the radius the kernel says
// its people can stand (`station_sums`, never worked out here); a town in orbit is one of the station builder's own
// shapes (station-design.ts), which this only picks. The same seed gives the same colony. Pure numbers.
import { SIMPLE_LIGHTS } from "./running-lights.ts";
import { sayNumber, type BaseDesignRules, type BaseSums, type PartsPalette, type RoomStyle, type StationSums } from "../../ui-contract/src/index.ts";
import { boomDishes, boomDishesRoom, plantOf, tankFarm, tanksOf } from "./base-farm.ts";
import { linkWords, programme, storeWords, type BaseOrder } from "./base-maker.ts";
import type { BuildRecipe, BuiltPart } from "./ship-build.ts";
import type { StationRecipe, StationShape } from "./station-design.ts";

export interface OrbitOrder extends Omit<BaseOrder, "walkable" | "wet" | "temperature_k"> {
  /** Spun for weight, or weightless; missing: spun where there are enough people to live there. */
  spun?: boolean;
}

export interface MadeOrbital {
  name: string;
  /** Its own build, or the station builder's recipe where it is a town. */
  recipe: BuildRecipe | null;
  station: StationRecipe | null;
  style: RoomStyle | null;
  rooms: { id: string; name: string; count: number }[];
  why: string[];
}

/** More people than this live in a shape built as one, not in cans joined up; fewer than the second stay weightless. */
export const CANS_MOST = 480;
const SPUN_FROM = 20;
/** The most arms for ships one station has. */
const BERTHS_MOST = 8;
/** Jobs that need no weight or want none: kept on the still part when the rest spins. */
const STILL = new Set(["comms", "power", "stores", "workshop", "bay", "garage", "airlock", "plant"]);
const MARKED = new Set(["command", "comms", "medbay", "mess"]);
const WORKING = new Set(["garage", "workshop", "plant", "power", "stores"]);

function rng32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Lay a colony out. `sums` is the kernel's station sums for its people and sunlight, `power` its choice of power there. */
export function makeOrbital(o: OrbitOrder, rules: BaseDesignRules, palette: PartsPalette, shapes: Readonly<Record<string, StationShape>>, sums: StationSums, power: Pick<BaseSums, "source" | "source_why" | "reactor"> & Partial<Pick<BaseSums, "stores" | "links">>): MadeOrbital {
  const rnd = rng32(o.seed ^ 0x0b17);
  const people = Math.max(1, Math.round(o.people));
  const purpose = rules.purposes.find((p) => p.id === o.purpose) ?? rules.purposes[0];
  const styles = palette.room_styles ?? [];
  const style = styles.find((s) => s.id === o.style) ?? styles.find((s) => s.suits?.some((w) => purpose?.words?.includes(w))) ?? styles.filter((s) => !s.suits?.includes("strange"))[Math.floor(rnd() * styles.filter((s) => !s.suits?.includes("strange")).length)] ?? null;
  const g = sums.gravity_g;
  if (people > CANS_MOST) {
    const words = new Set([o.purpose, ...(o.words ?? [])]);
    const fit = Object.entries(shapes).filter(([, s]) => s.place === "space" && s.living === "home");
    const asked = fit.filter(([, s]) => s.words.some((w) => words.has(w)));
    const [id] = (asked.length ? asked : fit)[Math.floor(rnd() * (asked.length || fit.length))] ?? ["ring"];
    return {
      name: o.name,
      recipe: null,
      station: { shape: id, seed: o.seed, overrides: { population: people } },
      style: null,
      rooms: [],
      why: [`So many people live in one great hull, spun so they can stand at about ${sayNumber(g, 2)} g.`],
    };
  }
  const parts = new Map(palette.parts.map((p) => [p.id, p]));
  const spun = o.spun ?? people >= SPUN_FROM;
  // One size of can throughout, as a real one would be built.
  const can = parts.get(people <= 14 ? "habitat-4m" : "habitat-10m")!;
  const [canL, canR] = [can.shape.length_m, can.shape.radius_m];
  const list = programme(rules, purpose, people, false, 0, () => 0).filter((r) => r.id !== "airlock");
  const cans = Math.max(3, Math.ceil(sums.volume_m3 / (can.figures.volume_m3?.v ?? 100)) + (people <= 14 ? 2 : 0));
  const jobs = list.map((r) => r.id);
  const paints = style?.paints ?? ["#C9C5B8", "#C98A35", "#8E9291"];
  const paint = (id: string) => paints[(MARKED.has(id) ? 1 : WORKING.has(id) ? 2 : 0) % paints.length]!;
  const out: BuiltPart[] = [];
  const used = new Map<string, number>();
  const named = (id: string) => {
    const n = (used.get(id) ?? 0) + 1;
    used.set(id, n);
    return n > 1 ? `${id}-${n}` : id;
  };
  // A can has a hatch at each end and four round its middle, so cans in line are the string the rest hang on.
  const node = (key: string, on: string | null): BuiltPart => ({ key, part: can.id, paint: paints[0]!, ...(on ? { on, place: "front" as const } : {}) });
  let nodes = 1;
  const take = (still: boolean): string => {
    const i = jobs.findIndex((id) => STILL.has(id) === still);
    return i < 0 ? (still ? "stores" : "quarters") : jobs.splice(i, 1)[0]!;
  };
  /** A can does a room's job; the cargo ones are open bays, the gardens green. */
  const module = (id: string, at: Partial<BuiltPart>): BuiltPart => ({ key: named(id), part: id === "bay" || id === "garage" ? "bay" : can.id, ...(id === "bay" || id === "garage" ? { length_m: canL, radius_m: canR } : {}), paint: id === "greenhouse" ? "#5C7F4B" : paint(id), ...at });

  // The string: a node to start, what swings (or a second node), then what stays still at its nose.
  out.push(node("hub", null));
  let nose = "hub";
  if (spun) {
    const radius = sums.spin_min_radius_m;
    const arms = cans <= 6 ? 2 : 4;
    const row = Math.ceil(cans / arms);
    const off = 360 / arms;
    for (let a = 0; a < arms; a++) {
      const clock = a * off;
      const reach = Math.round(Math.max(1, radius - 2 * canR));
      out.push({ key: `spoke-${a + 1}`, part: "truss", on: "hub", place: "port", point: `port${(a * 4) / arms + 1}`, length_m: reach, radius_m: Math.max(0.6, canR * 0.22) });
      let last = "";
      for (let k = 0; k < row; k++) {
        const m = module(take(false), k === 0 ? { on: "hub", place: "hull", along: 0.5, clock_deg: clock, out_m: reach } : { on: last, place: "front" });
        // The row grows both ways from its middle, so the spoke meets it there.
        if (k > 0 && k % 2 === 0) Object.assign(m, { on: rowEnd(out, a, "behind"), place: "behind" });
        else if (k > 1) Object.assign(m, { on: rowEnd(out, a, "front") });
        m.sym = `arm-${a + 1}`;
        out.push(m);
        last = m.key;
      }
    }
    out.push(node("still", "hub"));
    nose = "still";
  }
  const still = spun ? Math.min(4, Math.max(2, jobs.filter((j) => STILL.has(j)).length)) : cans;
  let laid = false;
  for (let k = 0, port = 1; k < still; k++) {
    if (port > 4) {
      const next = `way-${++nodes}`;
      out.push(node(next, nose));
      nose = next;
      port = 1;
    }
    // Weightless, a room may lie along the string between two of them, so no two look alike.
    if (!spun && !laid && port === 1 && k > 0 && rnd() < 0.5) {
      laid = true;
      const m = module(take(rnd() < 0.5), { on: nose, place: "front" });
      out.push(m);
      nose = `way-${++nodes}`;
      out.push(node(nose, m.key));
      continue;
    }
    if (!spun && rnd() < 0.12) port++;
    if (port <= 4) out.push(module(spun ? take(true) : take(rnd() < 0.5), { on: nose, place: "port", point: `port${port}` }));
    port++;
  }
  // What it keeps and works on is racked ahead of its people, and ships come in at the far end of that.
  const tint = (k: number) => paints[k % paints.length]!;
  const tanks = tanksOf({ stores: power.stores ?? [] }, tint);
  const plant = plantOf(purpose, people, palette, { in_space: true });
  const berths = Math.max(1, Math.min(BERTHS_MOST, o.pads ?? purpose?.pads ?? 1));
  out.push(...tankFarm(nose, canR, tanks, plant, berths, palette, tint));

  // Astern: the boom with its power and its radiators, away from where people are.
  // Beside a reactor the panels carry half of it.
  const area = power.source === "solar" ? sums.solar_m2 : power.source === "both" ? sums.solar_m2 / 2 : 0;
  const wings = (total: number, most: number) => {
    const pairs = Math.max(1, Math.ceil(total / 2 / ((most * most) / 3)));
    const each = total / 2 / pairs;
    const span = Math.sqrt(each * 3);
    return { pairs, span, len: each / span };
  };
  // A panel is sized by its root's thickness, and its span goes with it.
  const thick = (id: string, span: number) => (span * parts.get(id)!.shape.radius_m) / (parts.get(id)!.shape.span_m ?? 1);
  const sun = area > 0 ? wings(area, 36) : null;
  const cool = wings(sums.radiator_m2 / 2, 18);
  const dishes = boomDishesRoom(power.links);
  const boomL = Math.ceil((sun ? sun.pairs * (sun.len + 1.5) : 0) + cool.pairs * (cool.len + 1.5) + 2 * canR + (sun ? 0 : 6 * canR) + dishes);
  out.push({ key: "boom", part: "truss", on: "hub", place: "behind", length_m: boomL, radius_m: Math.max(0.6, canR * 0.16) });
  let at = boomL - canR * 1.4;
  out.push(...boomDishes(power.links, "boom", boomL, at));
  at -= dishes;
  for (let i = 0; i < cool.pairs; i++) {
    at -= cool.len / 2;
    for (const c of [0, 180]) out.push({ key: `radiator-${2 * i + (c ? 2 : 1)}`, part: "radiator-panel", paint: "#D8D6CF", on: "boom", place: "hull", along: at / boomL, clock_deg: c, length_m: cool.len, radius_m: thick("radiator-panel", cool.span) });
    at -= cool.len / 2 + 1.5;
  }
  if (sun)
    for (let i = 0; i < sun.pairs; i++) {
      at -= sun.len / 2;
      for (const c of [90, 270]) out.push({ key: `array-${2 * i + (c > 90 ? 2 : 1)}`, part: "solar-panel", paint: "#1B2A4E", on: "boom", place: "hull", along: Math.max(0.02, at / boomL), clock_deg: c, length_m: sun.len, radius_m: thick("solar-panel", sun.span) });
      at -= sun.len / 2 + 1.5;
    }
  // Drawn as the one can whichever way it makes its heat.
  if (power.source !== "solar") out.push({ key: "shadow", part: "shadow-shield", on: "boom", place: "behind"}, { key: "reactor", part: "tech-fission-reactor", on: "shadow", place: "behind"});
  out.push({ key: "beacon", part: "beacon", on: "boom", place: "hull", along: 0.02, clock_deg: 45 });

  const count = new Map<string, number>();
  for (const [id, n] of used) count.set(id, n);
  const kind = power.reactor === "fusion" ? "a fusion reactor" : "a reactor";
  const why = [
    spun ? `Its rooms swing round at ${sayNumber(sums.spin_min_radius_m, 2)} m so its people can stand at about ${sayNumber(g, 2)} g without being made ill by the turning.` : `So few people live here for a tour, weightless, round a string of cans.`,
    power.source === "solar" ? `It runs on sunlight: about ${sayNumber(area, 2)} m² of panels.` : power.source === "both" ? `Sunlight gives half its power, from about ${sayNumber(area, 2)} m² of panels, and ${kind} at the end of a boom, behind a shield, gives the rest.` : `${power.source_why === "asked" ? "It runs on" : "Sunlight here is too weak, so it runs on"} ${kind} at the end of a boom, behind a shield.`,
    `About ${sayNumber(sums.radiator_m2, 2)} m² of radiators get rid of its heat.`,
  ];
  if (power.stores?.length) why.push(...storeWords({ stores: power.stores }, "racks"));
  why.push(...linkWords(power));
  if (berths > 1) why.push(`${sayNumber(berths)} ships can lie at its arms at once.`);
  return { name: o.name, recipe: { format: "sse.build/1", name: o.name, crew: people, parts: out, running_lights: SIMPLE_LIGHTS }, station: null, style, rooms: rules.rooms.map((r) => ({ id: r.id, name: r.name, count: count.get(r.id) ?? 0 })).filter((r) => r.count), why };
}

/** The can at one end of an arm's row. */
function rowEnd(parts: readonly BuiltPart[], arm: number, end: "front" | "behind"): string {
  const row = parts.filter((p) => p.sym === `arm-${arm + 1}`);
  let at = row[0]!.key;
  for (let next = row.find((p) => p.on === at && p.place === end); next; next = row.find((p) => p.on === at && p.place === end)) at = next.key;
  return at;
}
