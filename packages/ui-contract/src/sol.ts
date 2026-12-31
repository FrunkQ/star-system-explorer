// The Solar System as catalogued facts (top-level design 3.1, U21 part 2): the start sheet's "Open the Solar System"
// door enters SSE4's own Sol from packs/base-sol (sse.base-sol). The kernel lays a sheet out (`enter_sheet`,
// crates/sse-kernel/src/sheets.rs): every row at its own id, in one event, each value in SI with its source read from the
// sheet. This file reads the sheets packs carry, and names the doors.

export interface SolValue {
  v: number | string; // a string only where unit is "substance" (a gas id on the master data sheet)
  unit: string;
  src: string;
  note?: string;
  check?: string;
}
export interface SolBody {
  id: string;
  name: string;
  kind: string;
  host: string | null;
  values: Record<string, SolValue>;
}
export interface SolRegion {
  id: string;
  name: string;
  host: string;
  inner_m: number;
  outer_m: number;
  src: string;
  grade: string;
  note?: string;
  check?: string;
  /** "ring" for a planet's ring; a belt otherwise. */
  kind?: string;
  /** A ring's printed optical depth (the middle of a printed range). */
  optical_depth?: number;
  /** A ring's particle albedo as printed (the middle of a printed range). */
  albedo?: number;
  /** A ring's printed range of optical depth, low and high. */
  optical_depth_range?: [number, number];
}
export interface SolSource {
  id: string;
  text: string;
  status?: string;
  doi?: string;
  url?: string;
}
export interface SolSheet {
  /** What the system is called on the chart's list (a content pack's own systems). */
  title?: string;
  about: string;
  bodies: SolBody[];
  regions: SolRegion[];
  sources: SolSource[];
}

/** What the system is called on the chart's list. */
export const SOL_TITLE = "The Solar System";

/** A catalogued system's sheet inside a pack document (`provides.other.systems.<id>`, contract sse.pack/2: base-sol
 * carries `sol`, base-starters the double stars), or null when the pack does not carry it. */
export function readSol(pack: unknown, id = "sol"): SolSheet | null {
  const s = (pack as { provides?: { other?: { systems?: Record<string, SolSheet> } } } | null)?.provides?.other?.systems?.[id];
  return s && Array.isArray(s.bodies) && Array.isArray(s.regions) && Array.isArray(s.sources) ? s : null;
}

/** The star systems the campaign's own packs carry, ready to open (`provides.other.systems`), a later pack's winning. */
export function packSystems(packs: readonly { id: string }[]): { id: string; title: string; about: string; pack: string; sheet: SolSheet }[] {
  const out = new Map<string, { id: string; title: string; about: string; pack: string; sheet: SolSheet }>();
  for (const p of packs) {
    const all = (p as { provides?: { other?: { systems?: Record<string, SolSheet> } } }).provides?.other?.systems ?? {};
    for (const id of Object.keys(all)) {
      const sheet = readSol(p, id);
      if (sheet) out.set(id, { id, title: sheet.title ?? sheet.bodies[0]?.name ?? id, about: sheet.about, pack: p.id, sheet });
    }
  }
  return [...out.values()];
}

/** The address a pack's system has once it is opened: its id under the universe ("tau_ceti" at "…/sys:tau-ceti"). */
export const packSystemAddress = (universe: string, id: string): string => `u:${universe}/sys:${id.replace(/_/g, "-")}`;

/** A star system one of the campaign's packs carries that has not been opened yet, so nothing in the campaign holds it. */
export interface OfferedSystem {
  /** Its id in the pack (the `pack_system` command's argument). */
  id: string;
  title: string;
  about: string;
  pack: string;
  /** The address it will have once opened. */
  system: string;
}

/** The pack systems still to open, for the lists that offer them beside the campaign's own (Alex, 31 Dec 2026: Samsa
 * was in the pack and no list named it). `opened`: the addresses of the systems the campaign already has. */
export function packSystemsOffered(packs: readonly { id: string }[], universe: string, opened: readonly string[]): OfferedSystem[] {
  return packSystems(packs)
    .map(({ id, title, about, pack }) => ({ id, title, about, pack, system: packSystemAddress(universe, id) }))
    .filter((x) => !opened.includes(x.system));
}

/** SI units the kernel's facts are held in: a value printed in one of these goes in as it is. */
const SI_UNITS: ReadonlySet<string> = new Set(["1", "m", "kg", "s", "K", "W", "W/m2", "Pa", "m/s", "kg/m3", "rad"]);
/**
 * A value as the kernel holds it, in SI. The sheet keeps each value in the unit it was printed in; the reader converts
 * by that unit. Angles printed in degrees become radians (a matter of geometry, not a measured constant). A unit the
 * door does not know stops the door rather than entering a value in the wrong unit.
 */
export function toSI(x: SolValue, what = "a value"): number {
  if (typeof x.v !== "number") throw new Error(`sol: ${what} is text, not a number`);
  if (SI_UNITS.has(x.unit)) return x.v;
  if (x.unit === "deg") return (x.v * Math.PI) / 180;
  throw new Error(`sol: ${what} is in "${x.unit}", which the door cannot convert to SI`);
}

/** What entering a sheet did, or would do (kernel `enter_sheet`): where each row stands, and how many values changed. */
export interface SheetEntered {
  /** Row id to address: the Sun at `<system>/star:sun`, the Moon at `<system>/body:earth/body:moon`. */
  addresses: Record<string, string>;
  /** Values written; sheet values taken away because the sheet dropped them; and those left because the table changed them. */
  written: number;
  removed: number;
  left: number;
}

/** Enter the built-in Solar System under `system` (or bring one entered before up to date): each row's address by its id. */
export async function enterSol(session: Pick<import("./session.ts").ViewSession, "enterSheet">, system: string): Promise<Record<string, string>> {
  const r = await session.enterSheet({ system, title: SOL_TITLE, pack: "sse.base-sol", id: "sol", apply: true });
  if (!r.ok) throw new Error(r.message);
  return r.entered.addresses;
}

/** The rows of a sheet with a value it marks unverified, for the GM's honesty marks. */
export function unverifiedRows(sheet: SolSheet): string[] {
  const doubted = (b: SolBody) => Object.values(b.values).some((x) => x.check === "unverified");
  return [...sheet.bodies.filter(doubted), ...sheet.regions.filter((r) => r.check === "unverified")].map((x) => x.id);
}
