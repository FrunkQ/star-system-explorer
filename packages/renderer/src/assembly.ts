// A station built piece by piece (track HC, HC2): an assembly is its elements, each a part with the dates it joined,
// where it sat, and where it moved to; the station on a day is the build of every element there that day, each where
// its latest placement put it. One mechanism for any construct that grew or was rearranged in orbit (the ISS, Mir,
// Tiangong), read from pack data, never a special per station.
import { heldFiles, type Part } from "../../ui-contract/src/index.ts";
import type { BuildRecipe, BuiltPart } from "./ship-build.ts";
import type { Rocket } from "./rockets.ts";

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
}

/** The day of a date, as the assembly writes days. */
export const dayOf = (d: Date | string): string => (typeof d === "string" ? d.slice(0, 10) : d.toISOString().slice(0, 10));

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
  return { build: { format: "sse.build/1", name: a.name, parts: out }, notes, present: out.map((b) => b.key) };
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
export function heldBuilds(packs: readonly unknown[]): { parts: Part[]; assemblies: Assembly[]; rockets: Rocket[] } {
  const parts = new Map<string, Part>();
  const assemblies: Assembly[] = [];
  const rockets: Rocket[] = [];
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
  return { parts: [...parts.values()], assemblies, rockets };
}
