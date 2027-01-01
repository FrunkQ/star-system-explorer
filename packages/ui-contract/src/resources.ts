// What a world holds that a base or a ship could take (RF1): the kernel's `read_inventory` and the survey's ore sites,
// as the card, the lit map and the globe say them. Nothing here works an amount out.
import { say, sayNumber } from "./figures.ts";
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
  return { title: have[0] ? named(have[0].k) : kind, key, marks };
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
