// A station built piece by piece (track HC, HC2): an assembly is its elements, each a part with the dates it joined,
// where it sat, and where it moved to; the station on a day is the build of every element there that day, each where
// its latest placement put it. One mechanism for any construct that grew or was rearranged in orbit (the ISS, Mir,
// Tiangong), read from pack data, never a special per station.
import type { Livery } from "./belly-lander.ts";
import { heldFiles, stackPalette, type Part, type PartsPalette, type ShipState } from "../../ui-contract/src/index.ts";
import type { BuildRecipe, BuiltPart, BuiltWay } from "./ship-build.ts";
import { rocketRecipe, type Rocket } from "./rockets.ts";

/** Where an element sat from a day on: a build part's joining fields. */
export interface Placement extends Omit<BuiltPart, "key" | "part"> {
  /** The UTC day it took this place (YYYY-MM-DD). */
  from: string;
}

export interface AssemblyElement {
  key: string;
  part: string;
  /** In date order: the first is when it joined. */
  placements: Placement[];
  /** The day it left (undocked, burned up), if it did. */
  until?: string;
  src?: string;
  mark?: string;
  why?: string;
}

export interface Assembly {
  format: "sse.assembly/1";
  id: string;
  name: string;
  elements: AssemblyElement[];
  /** Ways laid on the ground with it (a base's roads, a crawlerway), each from the day it was laid. */
  ways?: (BuiltWay & { from: string; until?: string })[];
}

/** A real craft's hull: as new as when it flew, with no hatch or vent it never had. */
const AS_NEW: Livery = { wear: 0, fittings: false };

/** The day of a date, as the assembly writes days. */
export const dayOf = (d: Date | string): string => (typeof d === "string" ? d.slice(0, 10) : d.toISOString().slice(0, 10));

/** The day a time falls on, as a pack's assemblies name their days (the present is J2000.0, UTC noon). */
export const dayAt = (t_s: number): string | undefined => {
  const d = new Date(Date.UTC(2000, 0, 1, 12) + t_s * 1000);
  return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10) : undefined;
};

/** The station as it stood on `day` (YYYY-MM-DD): every element whose first placement is on or before it and that had
 * not left, each at its latest placement, carriers before what they carry. An element whose carrier is not there is
 * left out and named, as is one that would come before its carrier (a loop in the data). */
export function assemblyAt(a: Assembly, day: string): { build: BuildRecipe; notes: string[]; present: string[] } {
  const notes: string[] = [];
  const here = new Map<string, BuiltPart>();
  for (const e of a.elements) {
    const first = e.placements[0];
    if (!first || first.from > day || (e.until !== undefined && e.until <= day)) continue;
    let p = first;
    for (const q of e.placements) if (q.from <= day) p = q;
    const { from: _from, ...rest } = p;
    here.set(e.key, { key: e.key, part: e.part, ...rest });
  }
  // Carriers first: repeatedly take the parts whose carrier is already in (or that have none).
  const out: BuiltPart[] = [];
  const done = new Set<string>();
  let left = [...here.values()];
  while (left.length) {
    const next = left.filter((b) => b.on === undefined || done.has(b.on));
    if (!next.length) break;
    for (const b of next) (out.push(b), done.add(b.key));
    left = left.filter((b) => !done.has(b.key));
  }
  for (const b of left) notes.push(here.has(b.on ?? "") ? `${b.key} and its carrier ${b.on} hold each other up, so they are left out.` : `${b.key} sits on ${b.on}, which was not there on ${day}, so it is left out.`);
  const ways = (a.ways ?? []).flatMap(({ from, until, ...w }) => (from > day || (until !== undefined && until <= day) ? [] : [w]));
  return { build: { format: "sse.build/1", name: a.name, parts: out, running_lights: 0, looks: { livery: { ...AS_NEW } }, ...(ways.length ? { ways } : {}) }, notes, present: out.map((b) => b.key) };
}

/** The days the station changed: each first placement, each move and each leaving, in order, with what happened. */
export function assemblySteps(a: Assembly): { day: string; key: string; what: "joined" | "moved" | "left" }[] {
  const out: { day: string; key: string; what: "joined" | "moved" | "left" }[] = [];
  for (const e of a.elements) {
    e.placements.forEach((p, i) => out.push({ day: p.from, key: e.key, what: i ? "moved" : "joined" }));
    if (e.until) out.push({ day: e.until, key: e.key, what: "left" });
  }
  return out.sort((x, y) => (x.day < y.day ? -1 : x.day > y.day ? 1 : 0));
}

/** The historic parts, assemblies and rockets the packs in a stack hold (`provides.other.builds`: parts files,
 * assembly files and a rockets file, held in the pack as Sol today holds its logs). Later packs add to earlier ones; a
 * part id given twice keeps the later pack's. */
export function heldBuilds(packs: readonly unknown[]): { parts: Part[]; assemblies: Assembly[]; rockets: Rocket[]; craft: CraftDesign[] } {
  const parts = new Map<string, Part>();
  const assemblies: Assembly[] = [];
  const rockets: Rocket[] = [];
  const craft = new Map<string, CraftDesign>();
  for (const d of packDesigns(packs)) craft.set(d.id, d);
  const list = (v: unknown): string[] => (typeof v === "string" ? [v] : Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  for (const p of packs) {
    const held = heldFiles(p);
    const b = (p as { provides?: { other?: { builds?: { parts?: unknown; assemblies?: unknown; rockets?: unknown } } } }).provides?.other?.builds;
    if (!held || !b) continue;
    for (const f of list(b.parts)) for (const x of (held(f) as { parts?: Part[] } | null)?.parts ?? []) if (x && typeof x.id === "string") parts.set(x.id, x);
    for (const f of list(b.assemblies)) {
      const a = held(f) as Assembly | null;
      if (a && a.format === "sse.assembly/1" && Array.isArray(a.elements)) assemblies.push(a);
    }
    for (const f of list(b.rockets)) for (const r of (held(f) as { rockets?: Rocket[] } | null)?.rockets ?? []) if (r && typeof r.id === "string" && Array.isArray(r.stack)) rockets.push(r);
  }
  return { parts: [...parts.values()], assemblies, rockets, craft: [...craft.values()] };
}

/** Every part a build in this stack may name: the app's own, the packs' palettes, and the historic parts packs hold in
 * files of their own. Any view that draws a build reads its parts from here, or a real craft has none there. */
export function everyPart(base: PartsPalette, packs: readonly unknown[]): PartsPalette {
  const all = stackPalette(base, packs);
  return { ...all, parts: [...new Map([...heldBuilds(packs).parts, ...all.parts].map((p) => [p.id, p])).values()] };
}

/** A ship design a pack carries (`designs`, `sse.design/1`) that is built from parts: the historic craft of the
 * spaceflight parts pack, a fan pack's ships. */
export interface CraftDesign {
  id: string;
  name: string;
  /** A label ("ship", "station", "probe"); never a rule. */
  class?: string;
  about?: string;
  year?: number;
  build: BuildRecipe;
  /** Its named states (YD19). */
  states?: ShipState[];
}

/** A design's build wearing its livery (its `look`), unless the build already has one of its own. */
export function dressed(build: BuildRecipe, look: unknown): BuildRecipe {
  return look && typeof look === "object" && !build.looks?.livery ? { ...build, looks: { ...build.looks, livery: look as Livery } } : build;
}

/** The last year of real craft: one flown by then is a record of what was, so nothing we made up is put on it. */
const FLOWN_BY = 2026;

const flown = (year: unknown): boolean => typeof year === "number" && year <= FLOWN_BY;

/** A design's `look` as it is drawn: a real craft's is `AS_NEW` where it says nothing itself. */
export function lookOf(d: { look?: unknown; year?: unknown }): Livery | undefined {
  const own = d.look && typeof d.look === "object" ? (d.look as Livery) : undefined;
  return flown(d.year) ? { ...AS_NEW, ...own } : own;
}

/** A design's build as it is drawn, wearing its look; a real craft is given no lights we made up. */
export function asDesigned(b: BuildRecipe, d: { look?: unknown; year?: unknown }): BuildRecipe {
  return dressed(flown(d.year) ? { ...b, running_lights: b.running_lights ?? 0 } : b, lookOf(d));
}

/** Every design built from parts in the stack's packs, its `look` worn by its build, a later pack's design of the same id winning (as the kernel's
 * `ShipParts::from_stack` reads them). */
export function packDesigns(packs: readonly unknown[]): CraftDesign[] {
  const out = new Map<string, CraftDesign>();
  for (const p of packs) {
    const list = (p as { provides?: { other?: { designs?: unknown } } }).provides?.other?.designs;
    if (!Array.isArray(list)) continue;
    for (const d of list as { id?: unknown; name?: unknown; class?: unknown; about?: unknown; year?: unknown; states?: unknown; look?: unknown; made?: { build?: unknown } }[]) {
      const b = d?.made?.build as BuildRecipe | undefined;
      if (typeof d?.id !== "string" || !b || b.format !== "sse.build/1" || !Array.isArray(b.parts)) continue;
      out.set(d.id, { id: d.id, name: typeof d.name === "string" ? d.name : d.id, ...(typeof d.class === "string" ? { class: d.class } : {}), ...(typeof d.about === "string" ? { about: d.about } : {}), ...(typeof d.year === "number" ? { year: d.year } : {}), build: asDesigned(b, d), ...(Array.isArray(d.states) && d.states.length ? { states: d.states as ShipState[] } : {}) });
    }
  }
  return [...out.values()];
}

/** What a real craft looks like (Alex 15 Dec 2026: every craft a Shipyard model; any picture of it is that model from
 * one angle): the design or station a history pack names for its catalogue id (`provides.other.files.craft_designs`,
 * `{ by_jcat: { <id>: "design:<id>" | "assembly:<id>" | "rocket:<id>" } }`), found among the stack's designs and assemblies. A
 * station is drawn as it stood on `day` (its whole history's last day when none is given). Null when no pack in the
 * stack names one, or the one it names is not loaded (the parts pack missing). */
export function craftModel(packs: readonly unknown[], craftId: string, day?: string): { build: BuildRecipe; name: string; design?: string; assembly?: string } | null {
  let to: string | undefined;
  for (const p of packs) {
    const held = heldFiles(p);
    const file = (p as { provides?: { other?: { files?: { craft_designs?: unknown } } } }).provides?.other?.files?.craft_designs;
    if (!held || typeof file !== "string") continue;
    const by = (held(file) as { by_jcat?: Record<string, unknown> } | null)?.by_jcat;
    const v = by?.[craftId];
    if (typeof v === "string") to = v;
  }
  if (!to) return null;
  const { craft, assemblies, rockets, parts } = heldBuilds(packs);
  if (to.startsWith("rocket:")) {
    const r = rockets.find((x) => x.id === to!.slice(7));
    if (!r) return null;
    // As it stood on its pad: a fairing over what it carried, wider than the stage under it.
    const { build } = rocketRecipe(r, { parts } as PartsPalette);
    const top = build.parts.filter((p) => /^s\d+$/.test(p.key)).at(-1);
    const R = parts.find((p) => p.id === top?.part)?.shape?.radius_m ?? 0;
    const over = (key: string, on: string, length_m: number, ends: [number, number]): BuiltPart => ({ key, part: "hull-section", on, place: "front", length_m, radius_m: R * 1.4, ends });
    const fairing = top && R > 0 ? [over("fairing", top.key, R * 4, [0.75, 1]), over("nose", "fairing", R * 3, [1, 0.12])] : [];
    return { build: { ...build, parts: [...build.parts, ...fairing] }, name: r.name };
  }
  if (to.startsWith("design:")) {
    const d = craft.find((x) => x.id === to!.slice(7));
    return d ? { build: d.build, name: d.name, design: d.id } : null;
  }
  if (to.startsWith("assembly:")) {
    const a = assemblies.find((x) => x.id === to!.slice(9));
    if (!a) return null;
    const steps = assemblySteps(a);
    const at = day ?? steps[steps.length - 1]?.day ?? "9999-12-31";
    return { build: assemblyAt(a, at).build, name: a.name, assembly: a.id };
  }
  return null;
}
