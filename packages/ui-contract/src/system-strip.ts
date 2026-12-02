// The system edit screen's strip (world histories design 2E and 2G): the system stood on end, star at the top and its
// worlds outward in order of distance, with the star's lines as ticks among them and the spine coloured through three
// stretches (the melting zone at the star's end, the liquid-water zone, past the frost line). Every distance here is
// the kernel's (`star_zones`): this file only orders, names and picks which two lines the compact key shows.
import { sayNumber } from "./figures.ts";

/** `star_zones`' answer (crates/sse-kernel/src/zones.rs). */
export interface StarZones {
  lines: { key: string; name: string; temperature_k: number; au: number }[];
  /** Null when no stacked pack gives the fits (the notes say so). */
  water_zone: { inner_au: number; outer_au: number; teff_fitted: number; outside_fits: boolean } | null;
  notes: string[];
  references: { text: string; doi?: string }[];
}

/** The three stretches the spine is coloured through. */
export type Stretch = "melting" | "water" | "frost";
export const STRETCH_WORDS: Record<Stretch, string> = { melting: "melting zone", water: "liquid-water zone", frost: "past the frost line" };

/** One line on the strip, with what crossing it means on each side. */
export interface StripTick {
  key: string;
  label: string;
  au: number;
  /** True on this side of the line (nearer the star). */
  inward: string;
  /** True beyond it. */
  outward: string;
}

// Which of the kernel's condensation lines the strip shows, in the words a GM reads (the CO line, far out past the
// dry-ice line, adds nothing a system edit needs; it stays in the answer).
const LINE_WORDS: Record<string, { label: string; inward: string; outward: string }> = {
  rock: { label: "Rock line", inward: "rock melts", outward: "rock can set" },
  soot: { label: "Soot line", inward: "carbon burns off", outward: "carbon stays" },
  water: { label: "Frost line", inward: "water stays vapour", outward: "water freezes to ice" },
  co2: { label: "Dry-ice line", inward: "carbon dioxide stays gas", outward: "carbon dioxide freezes" },
};

/** The strip's ticks, nearest the star first. */
export function zoneTicks(z: StarZones | null): StripTick[] {
  if (!z) return [];
  const out: StripTick[] = [];
  for (const l of z.lines) {
    const w = LINE_WORDS[l.key];
    if (w && l.au > 0) out.push({ key: l.key, au: l.au, ...w });
  }
  if (z.water_zone) {
    out.push({ key: "water-in", label: "Liquid-water zone starts", au: z.water_zone.inner_au, inward: "seas boil away", outward: "seas can last" });
    out.push({ key: "water-out", label: "Liquid-water zone ends", au: z.water_zone.outer_au, inward: "seas can last", outward: "seas freeze" });
  }
  return out.sort((a, b) => a.au - b.au);
}

/** Which stretch a distance is in, if any. */
export function stretchAt(z: StarZones | null, au: number): Stretch | null {
  if (!z) return null;
  const line = (k: string) => z.lines.find((l) => l.key === k)?.au;
  const rock = line("rock");
  const frost = line("water");
  if (rock !== undefined && au < rock) return "melting";
  if (z.water_zone && au >= z.water_zone.inner_au && au <= z.water_zone.outer_au) return "water";
  if (frost !== undefined && au > frost) return "frost";
  return null;
}

/** The compact key (Alex, 1 Dec 23:27 UTC, "dynamic minimalism is the key"): the line just inside and just beyond. */
export function linesAround(ticks: readonly StripTick[], au: number): { inside: StripTick | null; beyond: StripTick | null } {
  let inside: StripTick | null = null;
  let beyond: StripTick | null = null;
  for (const t of ticks) {
    if (t.au <= au) inside = t;
    else if (!beyond) beyond = t;
  }
  return { inside, beyond };
}

/** A body on the strip. */
export interface StripBody {
  address: string;
  label: string;
  kind: string;
  au: number;
}

export type StripRow = { type: "body"; body: StripBody } | { type: "tick"; tick: StripTick } | { type: "ghost"; au: number };

/** Bodies, ticks and the "New" ghost (while a world is being added) in order of distance. */
export function stripRows(bodies: readonly StripBody[], ticks: readonly StripTick[], ghostAu: number | null): StripRow[] {
  const rows: { au: number; rank: number; row: StripRow }[] = [
    ...bodies.map((b) => ({ au: b.au, rank: 1, row: { type: "body" as const, body: b } })),
    ...ticks.map((t) => ({ au: t.au, rank: 0, row: { type: "tick" as const, tick: t } })),
    ...(ghostAu !== null && ghostAu > 0 ? [{ au: ghostAu, rank: 2, row: { type: "ghost" as const, au: ghostAu } }] : []),
  ];
  return rows.sort((a, b) => a.au - b.au || a.rank - b.rank).map((r) => r.row);
}

/** A distance in AU as the strip says it. */
export function auWords(au: number): string {
  return `${sayNumber(au, 3)} AU`;
}

/** The distance slider's ends, AU, and its position on a log scale (0 to 1). */
export const DIST_RANGE: readonly [number, number] = [0.01, 300];
export function distAt(pos: number): number {
  const [lo, hi] = DIST_RANGE;
  return lo * Math.exp(Math.min(1, Math.max(0, pos)) * Math.log(hi / lo));
}
export function distPos(au: number): number {
  const [lo, hi] = DIST_RANGE;
  return Math.min(1, Math.max(0, Math.log(au / lo) / Math.log(hi / lo)));
}
