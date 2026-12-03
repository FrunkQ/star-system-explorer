// PQ15b: which season a world's ground is drawn for. With no date asked, the kernel draws a world at the campaign's now
// (its snow, sea ice and air frost at that phase of its year; PQ15), so a picture kept from before the campaign's clock
// moved can show the wrong season. A world's picture is kept for one season at a time: a twelfth of its own year (the
// climate's season step), read again once the campaign's now has moved into another, and only when its ground has
// something seasonal on it (ice or lying snow or frost); a bare world keeps its picture whatever the date.
import { SURFACE_COVERS, YEAR_S, type SceneSubject, type SurfaceTile } from "../../../ui-contract/src/index.ts";

const ICE = SURFACE_COVERS.indexOf("ice");

export interface SeasonReader {
  campaignNow(): Promise<{ ok: true; at_s?: bigint } | { ok: false }>;
}

/** The campaign's now on the universe clock, s, or undefined when the campaign has none (the kernel then draws the system's present). */
export async function campaignAt(session: SeasonReader): Promise<bigint | undefined> {
  const now = await session.campaignNow();
  return now.ok ? now.at_s : undefined;
}

/** One season of a world with a year `year_s` long (a Julian year when not known), s: a twelfth of it, at least a day. */
export function seasonStep(year_s?: number): bigint {
  const y = year_s !== undefined && Number.isFinite(year_s) && year_s > 0 ? BigInt(Math.round(year_s)) : YEAR_S;
  const step = y / 12n;
  return step > 86_400n ? step : 86_400n;
}

/** The season `at_s` falls in, as a key ("present" with no campaign date); floored either side of the clock's zero. */
export function seasonKey(at_s: bigint | undefined, year_s?: number): string {
  if (at_s === undefined) return "present";
  const step = seasonStep(year_s);
  return String(at_s / step - (at_s % step < 0n ? 1n : 0n));
}

/** Whether a world's ground has anything a season changes: ice, or lying snow or frost (PQ15c `snow`). */
export function seasonal(tiles: readonly SurfaceTile[]): boolean {
  return tiles.some((t) => (t.snow?.length ?? 0) > 0 || t.cover.some((c) => c === ICE));
}

/** The year of a world: the orbit of the body round its star that carries it (a moon's year is its planet's), s. */
export function yearOf(subjects: readonly Pick<SceneSubject, "address" | "parent" | "kind" | "orbit">[], address: string): number | undefined {
  const by = new Map(subjects.map((s) => [s.address, s]));
  let b = by.get(address);
  for (let hop = 0; b && hop < 8; hop++) {
    const up = b.parent ? by.get(b.parent) : undefined;
    if (!up || up.kind === "star") return b.orbit?.period_s;
    b = up;
  }
  return undefined;
}
