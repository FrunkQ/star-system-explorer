// Every rocket as a build (track HC4): a rocket is its stages in order with their strap-ons by count, as GCAT lists
// them (store-packs/spaceflight-parts/builds/rockets.json); this lays it out with the builder's own joins. Stages go end to
// end, strap-ons round the first stage with their bottoms level with it, each stage's engines in rings under it, a
// fairing on top when the rocket had one. One mechanism for all 565 launchers, flown or studied; nothing per rocket.
import type { Part, PartsPalette } from "../../ui-contract/src/index.ts";
import type { BuildRecipe, BuiltPart } from "./ship-build.ts";

/** So many of one engine under a stage, and the bells' own size and ring where they are known, metres. */
export interface BellSet {
  engine: string;
  count: number;
  radius_m?: number;
  length_m?: number;
  ring_m?: number;
  /** Where each stands on its ring, when they are not spaced evenly from the top. */
  clocks_deg?: number[];
}

export interface RocketStage {
  /** GCAT's stage number: 0 for strap-ons, then 1, 2... in order; a letter for an interstage. */
  no?: number | string;
  stage?: string;
  count?: number;
  /** The payload fairing, when the rocket had one. */
  fairing?: boolean;
  /** Hand-checked stacks only (the pack's hand list, e.g. the Shuttle): the engines this stage carries instead of its
   * part's own (an empty list for none: GCAT books the Shuttle's main engines on the tank, but they sit on the orbiter).
   * A set that says how big its bells are stands on the ring it says; the rest are fitted to the stage. */
  engines?: BellSet[];
  /** Rides on the side of the stage below instead of on top of it (the orbiter on its tank), its middle this share up
   * it and at this clock. */
  ride?: { along?: number; clock_deg?: number };
  /** Parts on this stage's hull whose mass its own dry mass already counts (the orbiter's wings and fin). */
  extras?: ({ key: string; part: string } & Pick<BuiltPart, "along" | "clock_deg" | "out_m" | "turn_deg">)[];
}

export interface Rocket {
  id: string;
  name: string;
  family?: string;
  year?: number;
  launches?: number;
  /** False for a rocket designed but never flown (Sea Dragon): `year` is then the design's year. */
  flown?: boolean;
  about?: string;
  /** What it was made to lift, tonnes: it stands and flies with that aboard. */
  payload_t?: number;
  /** It flew with no fairing, and why (a capsule in the open, the Shuttle): none is worked out for it. */
  no_fairing?: string;
  /** The design that is this rocket whole, with what it carried. */
  whole?: string;
  stack: RocketStage[];
}

/** A rocket's line in a list: when it first flew and how often, or that it was only ever designed. */
export function rocketLine(r: Rocket): string {
  if (r.flown === false) return `designed${r.year ? ` ${r.year}` : ""}, never flown`;
  return `${r.year ? `first flew ${r.year}` : ""}${r.launches ? ` · ${r.launches} launch${r.launches === 1 ? "" : "es"} in the pack` : ""}`;
}

/** Where n engines sit under a stage of radius R: each bell's radius, and each one's distance out and clock. The
 * bells fill rings from the edge in, an odd cluster of five or more keeping one in the middle (as the Saturn V's
 * five and Falcon 9's nine do). A drawing estimate only: no figure depends on it. */
export function engineRing(n: number, R: number): { r: number; at: { ring_m: number; clock_deg: number }[] } {
  // Start from bells that share the base's area, and shrink them until the rings hold them apart.
  for (let r = Math.min(0.6, 0.75 / Math.sqrt(Math.max(1, n))) * R; ; r *= 0.95) {
    const at = layout(n, R, r);
    if (r < R * 0.02 || clear(at, r)) return { r, at };
  }
}

function layout(n: number, R: number, r: number): { ring_m: number; clock_deg: number }[] {
  if (n <= 1) return [{ ring_m: 0, clock_deg: 0 }];
  const at: { ring_m: number; clock_deg: number }[] = [];
  const centre = n >= 5 && n % 2 === 1 ? 1 : 0;
  let left = n - centre;
  for (let k = 0; left > 0; k++) {
    const rho = R - 1.05 * r - k * 2.1 * r;
    if (rho < r) {
      // No room for another ring: the rest share the middle (and the bells shrink until they need not).
      for (let i = 0; i < left; i++) at.push({ ring_m: 0, clock_deg: 0 });
      break;
    }
    const cap = Math.max(1, Math.floor(Math.PI / Math.asin(Math.min(1, (1.02 * r) / rho))));
    // An outer ring takes what fits, leaving at least three for the next unless all fit.
    const take = left <= cap ? left : left - cap >= 3 ? cap : left - 3;
    for (let i = 0; i < take; i++) at.push({ ring_m: rho, clock_deg: (i * 360) / take + (k % 2 ? 180 / take : 0) });
    left -= take;
  }
  if (centre) at.push({ ring_m: 0, clock_deg: 0 });
  return at;
}

function clear(at: readonly { ring_m: number; clock_deg: number }[], r: number): boolean {
  const p = at.map((a) => [a.ring_m * Math.sin((a.clock_deg * Math.PI) / 180), a.ring_m * Math.cos((a.clock_deg * Math.PI) / 180)] as const);
  for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) if (Math.hypot(p[i]![0] - p[j]![0], p[i]![1] - p[j]![1]) < 2 * r) return false;
  return true;
}

const figure = (p: Part, id: string) => p.figures[id]?.v;

/** A rocket laid out as a build of its stages and engines. Stages its palette does not have are left out and named. */
export function rocketRecipe(rk: Rocket, palette: PartsPalette): { build: BuildRecipe; notes: string[] } {
  const notes: string[] = [];
  const parts: BuiltPart[] = [];
  const partOf = (id: string) => palette.parts.find((p) => p.id === id);
  const core = rk.stack.filter((s) => s.stage && s.no !== 0);
  const straps = rk.stack.filter((s) => s.stage && s.no === 0);
  // Each engine's mass is inside its stage's dry mass (GCAT weighs a stage with its engines), so it is placed with
  // mass_in naming the stage and the sum counts it once.
  const engines = (key: string, stage: Part, sym: string, given?: BellSet[]) => {
    const own = (stage as Part & { engine?: string }).engine;
    const sets: BellSet[] = given ?? (own ? [{ engine: own, count: Math.round(figure(stage, "engine_count") ?? 0) }] : []);
    let e = 0;
    if (sets.some((x) => x.radius_m)) {
      for (const x of sets)
        for (let i = 0; i < (partOf(x.engine) ? x.count : 0); i++) parts.push({ key: `${key}-e${++e}`, part: x.engine, on: key, place: "behind", radius_m: x.radius_m!, length_m: x.length_m!, ...(x.ring_m ? { ring_m: x.ring_m, clock_deg: x.clocks_deg?.[i] ?? (i * 360) / x.count } : {}), sym: `${sym}-engines`, mass_in: key });
      return;
    }
    const n = sets.reduce((a, x) => a + (partOf(x.engine) ? x.count : 0), 0);
    if (!n) return;
    const ids = sets.flatMap((x) => (partOf(x.engine) ? Array<string>(x.count).fill(x.engine) : []));
    const { r, at } = engineRing(n, stage.shape.radius_m);
    at.forEach((a, i) => parts.push({ key: `${key}-e${i + 1}`, part: ids[i]!, on: key, place: "behind", radius_m: r, length_m: 2.2 * r, ...(a.ring_m ? { ring_m: a.ring_m, clock_deg: a.clock_deg } : {}), sym: `${sym}-engines`, mass_in: key }));
  };
  let below: string | undefined;
  let top: Part | undefined;
  core.forEach((s, i) => {
    const p = partOf(s.stage!);
    if (!p) {
      notes.push(`${rk.name}: the stage ${s.stage} is not on the palette, so it is left out.`);
      return;
    }
    const key = `s${i + 1}`;
    if (s.ride && below) {
      const under = partOf(parts.find((x) => x.key === below)!.part)!;
      parts.push({ key, part: p.id, on: below, place: "hull", along: s.ride.along ?? Math.min(0.5, p.shape.length_m / 2 / under.shape.length_m), clock_deg: s.ride.clock_deg ?? 0 });
    } else parts.push({ key, part: p.id, ...(below ? { on: below, place: "front" as const } : {}) });
    engines(key, p, key, s.engines);
    for (const x of s.extras ?? []) if (partOf(x.part)) parts.push({ ...x, key: `${key}-${x.key}`, on: key, place: "hull", mass_in: key });
    if (s.ride) return;
    below = key;
    top = p;
  });
  const first = parts[0];
  const firstPart = first ? partOf(first.part) : undefined;
  for (const [j, s] of straps.entries()) {
    const p = partOf(s.stage!);
    if (!p || !first || !firstPart) {
      notes.push(`${rk.name}: the strap-on ${s.stage} has no stage to hold it, so it is left out.`);
      continue;
    }
    const m = Math.max(1, s.count ?? 1);
    // Bottoms level with the first stage's: its middle half its own length up the core.
    const along = Math.min(0.5, p.shape.length_m / 2 / firstPart.shape.length_m);
    for (let i = 0; i < m; i++) {
      const key = `b${j + 1}-${i + 1}`;
      parts.push({ key, part: p.id, on: first.key, place: "hull", along, clock_deg: (i * 360) / m + (m === 2 ? 90 : 0), sym: `b${j + 1}` });
      engines(key, p, `b${j + 1}`, s.engines);
    }
  }
  if (rk.stack.some((s) => s.fairing) && below && top && partOf("lv-fairing")) {
    const R = top.shape.radius_m;
    parts.push({ key: "fairing", part: "lv-fairing", on: below, place: "front", radius_m: R, length_m: Math.max(1.5, 4 * R) });
  }
  return { build: { format: "sse.build/1", name: rk.name, parts, running_lights: 0, ...(rk.payload_t ? { cargo_t: rk.payload_t } : {}) }, notes };
}

/** Falcon 9's fairing, 13.1 m long and 5.2 m across (SpaceX user's guide): how long one is for its width, and how wide
 * one that overhangs its stage is taken to be at the most. */
const FAIRING = { long: 13.1 / 5.2, overhang: 1.4, widest_m: 2.6 };

/** A rocket as it stood on its pad: its own fairing where the record has one; else one worked out from its top stage,
 * since most records leave it out. None where it flew without, or where its top already comes to a nose. */
export function withTop(rk: Rocket, palette: PartsPalette): { build: BuildRecipe; notes: string[]; worked_out: boolean } {
  const { build, notes } = rocketRecipe(rk, palette);
  const as_is = { build, notes, worked_out: false };
  if (rk.no_fairing || rk.stack.some((s) => s.fairing || s.ride)) return as_is;
  const top = build.parts.filter((p) => /^s\d+$/.test(p.key)).at(-1);
  const shape = palette.parts.find((p) => p.id === top?.part)?.shape;
  if (!top || !shape) return as_is;
  const end = shape.profile?.at(-1)?.[1] ?? 1;
  if (end < 0.5) return as_is;
  const R = shape.radius_m;
  const r = Math.max(R, Math.min(FAIRING.overhang * R, FAIRING.widest_m));
  const long = 2 * r * FAIRING.long;
  // Its foot comes in to the stage under it; the whole of it is weighed as the fairing, by its area.
  const fairing: BuiltPart[] = [
    { key: "fairing-foot", part: "hull-section", on: top.key, place: "front", length_m: long * 0.08, radius_m: r, ends: [(end * R) / r, 1], mass_in: "fairing" },
    { key: "fairing", part: "lv-fairing", on: "fairing-foot", place: "front", length_m: long * 0.92, radius_m: r },
  ];
  return { build: { ...build, parts: [...build.parts, ...fairing] }, notes, worked_out: true };
}
