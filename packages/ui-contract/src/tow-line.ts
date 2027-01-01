// HL1: one craft towing another on a line in empty space (kernel `tow_line`, crates/sse-nav/src/tow.rs). The same line
// sums as a line let down into air, with nothing holding either end.
import type { LetDown } from "./hang-line.ts";

export interface TowLineAsk {
  design: string;
  state?: string;
  aboard?: { propellant_t?: number };
  load: { design?: string; state?: string; mass_t?: number };
  /** What is on its end is `load`'s. */
  line: LetDown;
  throttle?: number;
  burn_s: number;
  slack_m?: number;
  aside_m?: number;
  brakes_n?: number;
  meet_m?: number;
  run_s: number;
}
export interface TowMoment {
  after_s: number;
  ship_m_s: number;
  load_m_s: number;
  /** Between the line's two ends. */
  apart_m: number;
  closing_m_s: number;
  pull_n: number;
  load_pull_n: number;
  felt_g: number;
  load_felt_g: number;
}
/** Places are x the way she burns, metres, from where she starts, drifting with them both. */
export interface LineTows {
  ship: { mass_t: number; felt_most_g: number; g_limit: number | null };
  load: { mass_t: number; felt_most_g: number; g_limit: number | null };
  thrust_n: number;
  every_s: number;
  run: { moments: TowMoment[]; shapes: [number, number, number][][]; parts_at_n: number; pull_most_n: number; most_after_s: number; steady_n: number; parted_s: number | null; loose_s: number | null; met_s: number | null; met_m_s: number | null };
}

/** The share of what parts it that a line is let carry when its thickness is left to the sums. */
export const LINE_HELD_TO = 0.5;
/**
 * A tow on a line thick enough for it: from what would hold her steady push, thickened until the hardest pull is no more
 * than `LINE_HELD_TO` of what parts it. A thicker line is stiffer too, so the snatch grows with it, but as the square root.
 */
export async function towThickEnough<R extends { ok: boolean; tow?: LineTows }>(run: (radius_m: number) => Promise<R>, line: { density_kg_m3: number; strength_j_kg: number }): Promise<{ r: R; radius_m: number }> {
  const parts_pa = line.density_kg_m3 * line.strength_j_kg;
  let radius_m = 0.01;
  let r = await run(radius_m);
  for (let i = 0; i < 12 && r.ok && r.tow; i++) {
    const { run: t, thrust_n } = r.tow;
    const share = t.parted_s === null ? t.pull_most_n / t.parts_at_n : 0;
    if (share > 0 && share <= LINE_HELD_TO) break;
    const least = Math.sqrt(thrust_n / (LINE_HELD_TO * parts_pa * Math.PI));
    radius_m = Math.max(least, radius_m * (share > 0 ? Math.max(1.1, share / LINE_HELD_TO) : 1.6));
    r = await run(radius_m);
  }
  return { r, radius_m };
}

/** The moment a clock shows, and how far on to the next: the last one once the run is out. */
export function towAt(t: LineTows, t_s: number): { i: number; k: number } {
  const m = t.run.moments;
  let i = Math.min(m.length - 1, Math.max(0, Math.floor(t_s / t.every_s)));
  while (i > 0 && m[i]!.after_s > t_s) i--;
  while (i + 1 < m.length && m[i + 1]!.after_s <= t_s) i++;
  const next = m[i + 1];
  return { i, k: next ? Math.max(0, Math.min(1, (t_s - m[i]!.after_s) / (next.after_s - m[i]!.after_s))) : 0 };
}
