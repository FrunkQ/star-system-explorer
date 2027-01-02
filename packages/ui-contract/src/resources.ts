// What a world holds that a base or a ship could take (RF1): the kernel's `read_inventory` and the survey's ore sites,
// as the card, the lit map and the globe say them. Nothing here works an amount out.
import { say, sayNumber } from "./figures.ts";
import { AU_M } from "./orbits.ts";
import type { SystemScene } from "./scene.ts";
import type { LitMarks } from "./tags.ts";

/** One kind of matter at one world, as `read_inventory` gives it. */
export interface ResourceAmount {
  id: string;
  name?: string | null;
  matter?: string | null;
  family?: string | null;
  /** False: nothing says how much there is, which is not the same as none. */
  known?: boolean;
  /** Only part of it is known, so there is this much or more. */
  at_least?: boolean;
  /** It lies under a giant's deep gas, where nothing digs. */
  out_of_reach?: boolean;
  held_kg: number;
  note?: string;
}
export interface WorldResources {
  body: string;
  label: string;
  kinds: ResourceAmount[];
  /** The tags the flows put on it for what it holds. */
  labels?: string[];
  /** Asked with a ship (RF2): whether it could fill its tanks here. */
  refuel?: RefuelHere;
}

/** Whether a ship can fill its tanks at a world, and how, or why not. */
export interface RefuelHere {
  answer: "yes" | "some" | "unknown" | "no";
  words: string;
  most_kg: number;
  full_kg: number;
}

/** One place an ore or ice gathered (`survey.holdings.places`). */
export interface OrePlace {
  id: string;
  kind: string;
  lat_deg: number;
  lon_deg: number;
  footprint_km2: number;
  elements: { id: string; kg: number; grade: number }[];
}

const named = (k: ResourceAmount): string => k.name ?? k.id;
/** Whether anything can be taken that is counted. */
const some = (k: ResourceAmount): boolean => k.held_kg > 0;

/** An amount in words: tonnes, "at least" where only part is known, "not known" where nothing says. */
export function amountWords(k: ResourceAmount): string {
  if (k.out_of_reach && !some(k)) return "out of reach";
  if (k.known === false && !some(k)) return "not known";
  if (!some(k)) return "none";
  return `${k.at_least ? "at least " : "about "}${say(k.held_kg, "mass", { class: "planet", what: "amount" }, { sig: 2 }).text}`;
}

/** The kinds a card lists, under their headings, each heading's own in order of name. Kinds with no heading are not listed. */
export function resourceFamilies(w: WorldResources): { family: string; kinds: ResourceAmount[] }[] {
  const by = new Map<string, ResourceAmount[]>();
  for (const k of w.kinds) if (k.family) by.set(k.family, [...(by.get(k.family) ?? []), k]);
  return [...by]
    .map(([family, kinds]) => ({ family, kinds: kinds.sort((a, b) => named(a).localeCompare(named(b))) }))
    .sort((a, b) => b.kinds.length - a.kinds.length || a.family.localeCompare(b.family));
}

/** The three tones of a lit resource, most first: the strongest mark is where there is most of it. */
const TONES = ["#ffb000", "#c98a1b", "#7d6230"] as const;
/** How far below the richest world each tone reaches, as a factor: within ten times, within a thousand, the rest. */
const STEPS = [10, 1000, Infinity] as const;
const WORDS = ["Most", "Less", "Little"] as const;

/** Every world with some of `kind`, marked by how much it holds beside the richest here. */
export function litResource(worlds: readonly WorldResources[], kind: string): LitMarks {
  const have = worlds.flatMap((w) => w.kinds.filter((k) => k.id === kind).map((k) => ({ a: w.body, k })));
  const top = Math.max(0, ...have.map((h) => h.k.held_kg));
  const marks = new Map<string, string[]>();
  const count = [0, 0, 0];
  for (const h of have) {
    if (!some(h.k)) continue;
    const i = STEPS.findIndex((s) => top / h.k.held_kg <= s);
    count[i]!++;
    marks.set(h.a, [TONES[i]!]);
  }
  const key: LitMarks["key"] = TONES.map((colour, i) => ({ tag: `${kind}-${i}`, label: WORDS[i]!, colour: colour as string, count: count[i]! })).filter((k) => k.count > 0);
  const dark = have.filter((h) => h.k.known === false && !h.k.out_of_reach && !some(h.k)).length;
  if (dark) key.push({ tag: `${kind}-unknown`, label: "Not known", colour: "transparent", count: dark });
  return { title: have[0] ? named(have[0].k) : kind, key, marks, badges: new Map() };
}

const ANSWERS = [
  ["yes", "Full tanks", TONES[0]],
  ["some", "Some fuel", TONES[1]],
] as const;

/** Every world where a ship can fill its tanks (RF2). */
export function litRefuel(worlds: readonly WorldResources[], name: string): LitMarks {
  const at = (a: string) => worlds.filter((w) => w.refuel?.answer === a);
  const key: LitMarks["key"] = ANSWERS.map(([a, label, colour]) => ({ tag: `refuel-${a}`, label, colour: colour as string, count: at(a).length })).filter((k) => k.count > 0);
  const dark = at("unknown").length;
  if (dark) key.push({ tag: "refuel-unknown", label: "Not known", colour: "transparent", count: dark });
  return { title: `Where ${name} can refuel`, key, marks: new Map(ANSWERS.flatMap(([a, , colour]) => at(a).map((w) => [w.body, [colour]] as [string, string[]]))), badges: new Map() };
}

/** The same in words for the ship's card: each way of refuelling with its worlds, then what nothing says, then why not elsewhere. */
export function refuelWords(worlds: readonly WorldResources[]): { how: string; worlds: WorldResources[] }[] {
  const by = new Map<string, WorldResources[]>();
  for (const w of worlds) if (w.refuel && w.refuel.answer !== "no" && w.refuel.answer !== "unknown") by.set(w.refuel.words, [...(by.get(w.refuel.words) ?? []), w]);
  return [...by].map(([how, worlds]) => ({ how, worlds }));
}
/** Most places a ship's card names for filling up, until asked for the rest (Alex, 1 Jan 2027: "a shortlist of no more than half a dozen"). */
export const REFUEL_SHORTLIST = 6;
/**
 * The places a ship can fill up at, the ones worth going to first: full tanks before some fuel, then the nearest: those
 * round the planet it is at by how far out they are, then the rest by how far their paths round the star are from it.
 */
export function refuelNearest(scene: Pick<SystemScene, "subjects">, worlds: readonly WorldResources[], ship: { with?: string; r_m: readonly number[] }): WorldResources[] {
  const of = new Map(scene.subjects.map((s) => [s.address, s]));
  const star = scene.subjects.find((s) => !s.parent)?.address;
  const placed = (a: string | undefined): { round: string; star_au: number; out_au: number } | null => {
    let s = a ? of.get(a) : undefined;
    let out_au = 0;
    while (s?.parent && s.parent !== star) [out_au, s] = [s.orbit?.a_au ?? 0, of.get(s.parent)];
    return s && s.address !== star ? { round: s.address, star_au: s.orbit?.a_au ?? 0, out_au } : null;
  };
  const here = placed(ship.with) ?? { round: "", star_au: Math.hypot(...ship.r_m) / AU_M, out_au: 0 };
  const far = (w: WorldResources): number[] => {
    const p = placed(w.body);
    const near = p?.round === here.round;
    return [w.refuel?.answer === "yes" ? 0 : 1, near ? 0 : 1, !p ? Infinity : near ? Math.abs(p.out_au - here.out_au) : Math.abs(p.star_au - here.star_au), p?.out_au ?? 0];
  };
  return worlds
    .filter((w) => w.refuel?.answer === "yes" || w.refuel?.answer === "some")
    .map((w) => ({ w, k: far(w) }))
    .sort((a, b) => a.k.map((x, i) => (x === b.k[i] ? 0 : x - b.k[i]!)).find((d) => d !== 0) ?? 0)
    .map((x) => x.w);
}
/** Why it cannot refuel anywhere here, commonest reason first. */
export function refuelWhyNot(worlds: readonly WorldResources[]): string | null {
  const n = new Map<string, number>();
  for (const w of worlds) if (w.refuel?.answer === "no") n.set(w.refuel.words, (n.get(w.refuel.words) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
}

/** What each kind of site is, in plain words, and what the globe's key calls it. */
const SITES: Readonly<Record<string, string>> = {
  "copper-arc": "Old volcano chain",
  "gold-orogenic": "Worn-down mountain belt",
  "nickel-flood": "Lava flood",
  "nickel-impact": "Great impact's melt",
  "ice-shadowed": "Crater floor in endless shadow",
};
export const siteName = (kind: string): string => SITES[kind] ?? kind.replace(/-/g, " ");

/** The metals an ore is named for; one a pack adds without a name here keeps its symbol. */
const METALS: Readonly<Record<string, string>> = { cu: "copper", au: "gold", ni: "nickel", pt: "platinum", pd: "palladium", ir: "iridium", rh: "rhodium", fe: "iron", ag: "silver", u: "uranium" };

/** What a tonne of its ore holds, richest by weight first: "nickel 12 kg, platinum 2.5 g in each tonne". */
export function siteHolds(p: OrePlace): string {
  if (p.elements.length === 1 && p.elements[0]!.grade >= 1) return `about ${say(p.elements[0]!.kg, "mass", { class: "planet", what: "amount" }, { sig: 2 }).text} of water ice`;
  const grade = (g: number) => (g >= 1e-3 ? `${sayNumber(g * 1000, 2)} kg` : g >= 1e-7 ? `${sayNumber(g * 1e6, 2)} g` : `${sayNumber(g * 1e9, 2)} mg`);
  const list = [...p.elements].filter((e) => e.grade > 0).sort((a, b) => b.grade - a.grade);
  return list.length ? `each tonne of its ore holds about ${list.map((e) => `${grade(e.grade)} of ${METALS[e.id] ?? e.id}`).join(", ")}` : "nothing worth digging";
}

/** The sites to mark on the globe: the biggest of every kind, so one kind does not crowd the rest out. */
export function sitesToShow(places: readonly OrePlace[], each = 12): OrePlace[] {
  const n = new Map<string, number>();
  return [...places]
    .sort((a, b) => b.footprint_km2 - a.footprint_km2 || a.id.localeCompare(b.id))
    .filter((p) => {
      const c = (n.get(p.kind) ?? 0) + 1;
      n.set(p.kind, c);
      return c <= each;
    });
}
