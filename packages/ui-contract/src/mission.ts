// A historic craft's mission, for its card (Alex, 15 Dec 2026: from a chosen craft, "the info on the mission"). A pure
// look-up over what a history pack already holds: its logs' index (the craft's name and GCAT id), the catalogue's row
// for that craft (GCAT: launched, owner, mass, size, shape, where it went) and, for a showcase craft, its own record
// (COSPAR id and the source it was taken from). Nothing here is worked out; the pack's words and figures are said.
import type { Json } from "./json.ts";
import { sayNumber } from "./figures.ts";

/** Reads one file a pack holds, by its path in the pack; null when it is not there. */
export type HeldRead = (path: string) => Json | null;

export interface MissionFact {
  label: string;
  text: string;
}

export interface Mission {
  facts: MissionFact[];
  /** What names its Shipyard model: its GCAT catalogue id from its row or its log, or its own name where a flight's log has none. */
  jcat?: string;
  /** The log's own sentence about the craft, when it has one. */
  about?: string;
  /** Where to read more: the craft's source page, or its Wikidata entry. */
  link?: { href: string; label: string };
  /** The credit the catalogue asks for. */
  credit?: string;
}

// GCAT's destination codes, said in words; any other is a place name as GCAT gives it.
const PLACES: Record<string, string> = {
  HCO: "orbit round the Sun",
  Luna: "the Moon",
  Earth: "back past Earth",
  SEL1: "the Sun–Earth L1 point",
  SEL2: "the Sun–Earth L2 point",
  EML1: "the Earth–Moon L1 point",
  EML2: "the Earth–Moon L2 point",
  SSE: "out of the Solar System",
  LOST: "lost",
};

const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const text = (v: unknown): string | null => (typeof v === "string" && v.trim() && v.trim() !== "-" ? v.trim() : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);
const metres = (x: number) => `${x >= 10 ? sayNumber(x, 1, { decimals: 0 }) : sayNumber(x, 2)} m`;

/** A craft's mission as the pack holds it, or null when the pack has nothing on it. */
export function missionOf(read: HeldRead, construct: string): Mission | null {
  const index = obj(read("logs/index.json"));
  const entry = (Array.isArray(index?.logs) ? index.logs : []).map(obj).find((e) => e?.construct === construct) ?? null;
  const name = text(entry?.name);
  const gcat = text(entry?.gcat);
  const log = entry && typeof entry.path === "string" ? obj(read(`logs/${entry.path}`)) : null;
  const catalogue = obj(read("catalogue.json"));
  const rows = ["departed", "landings"].flatMap((k) => (Array.isArray(catalogue?.[k]) ? (catalogue[k] as unknown[]) : [])).map(obj);
  const row = rows.find((r) => r && gcat && r.jcat === gcat) ?? rows.find((r) => r && name && typeof r.name === "string" && r.name.toLowerCase() === name.toLowerCase()) ?? null;
  const crafts = obj(read("craft.json"));
  const craft = (Array.isArray(crafts?.craft) ? crafts.craft : []).map(obj).find((c) => c?.id === construct) ?? null;
  if (!row && !craft && !log) return null;

  const model = text(row?.jcat) ?? gcat ?? (log ? construct : null);
  const facts: MissionFact[] = [];
  const add = (label: string, v: string | null) => v && facts.push({ label, text: v });
  add("Launched", text(row?.launched));
  add("Flown by", text(row?.owner));
  add("COSPAR id", text(craft?.cospar) ?? text(row?.piece));
  const mass = num(row?.mass_kg);
  const dry = num(row?.dry_mass_kg);
  add("Mass", mass ? `${sayNumber(mass, 1, { decimals: 0 })} kg${dry && dry < mass ? ` (${sayNumber(dry, 1, { decimals: 0 })} kg dry)` : ""}` : null);
  const len = num(row?.length_m);
  const dia = num(row?.diameter_m);
  const span = num(row?.span_m);
  add("Size", len ? `${metres(len)} long${dia ? `, ${metres(dia)} across` : ""}${span && span !== len ? `, ${metres(span)} span` : ""}` : null);
  add("Shape", text(row?.shape));
  const went = (Array.isArray(row?.destinations) ? row.destinations : []).map(text).filter((x): x is string => !!x);
  add("Went to", went.length ? [...new Set(went.map((d) => PLACES[d] ?? d))].join(", ") : null);

  const src = text(craft?.src);
  const wiki = text(row?.wikidata);
  const link = src ? { href: src, label: "Its source record" } : wiki && /^Q\d+$/.test(wiki) ? { href: `https://www.wikidata.org/wiki/${wiki}`, label: "More on Wikidata" } : undefined;
  return {
    facts,
    ...(model ? { jcat: model } : {}),
    ...(text(log?.about) ? { about: text(log?.about)! } : {}),
    ...(link ? { link } : {}),
    ...(row && text(catalogue?.credit) ? { credit: text(catalogue?.credit)! } : {}),
  };
}
