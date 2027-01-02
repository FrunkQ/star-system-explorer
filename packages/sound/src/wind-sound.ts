// Wind over things, and air over a hull (AS4; design sections 6 and 19): air shedding past an edge sings at about a
// fifth of its speed over the edge's width (Strouhal), and grows with the sixth power of its speed. One rule for a
// breeze on a helmet and the roar of an entry: only the speed, the air and the edges differ.
import type { SoundAir } from "../../ui-contract/src/index.ts";
import { soundSpeed } from "./thunder.ts";

export interface Edge {
  /** Width, m. */
  d: number;
  weight: number;
}
/** What a person stands among: wires and edges, seams, a hand, a fist, a helmet. */
export const ABOUT_A_PERSON: readonly Edge[] = [{ d: 0.003, weight: 0.5 }, { d: 0.008, weight: 0.8 }, { d: 0.02, weight: 1 }, { d: 0.06, weight: 0.9 }, { d: 0.2, weight: 0.7 }];
/** What the air meets on a craft `across_m` wide: seams, fittings, legs, and the hull itself. */
export const onAHull = (across_m: number): Edge[] => [{ d: 0.01, weight: 0.35 }, { d: 0.05, weight: 0.6 }, { d: 0.25, weight: 0.9 }, { d: Math.max(0.5, across_m * 0.2), weight: 1 }, { d: Math.max(1, across_m), weight: 1 }];

const STROUHAL = 0.2;
/** The wind, m/s, and air that a loudness of 0 dB stands for (fudge register, AS4-heard). */
const PLAIN = { wind: 10, density: 1.2, speed: 340 };

/** How loud it truly is against that breeze, decibels: rises 18 dB each time the wind doubles. */
export function windDb(speed_m_s: number, air: Pick<SoundAir, "density_kg_m3" | "bands">): number {
  const c = soundSpeed(air as SoundAir);
  if (!(speed_m_s > 0) || !(c > 0)) return -Infinity;
  return 10 * Math.log10((air.density_kg_m3 / PLAIN.density) * (speed_m_s / PLAIN.wind) ** 6 * (PLAIN.speed / c) ** 3);
}

export interface WindVoice {
  /** How loud to play it, 0 to 1: a quarter of the true range in decibels, so a breeze is heard and a gale drowns nothing. */
  gain: number;
  bands: { hz: number; gain: number }[];
}

/** What to play for a wind over these edges. Pitches below hearing are left out: they are felt. */
export function windVoice(speed_m_s: number, air: Pick<SoundAir, "density_kg_m3" | "bands">, edges: readonly Edge[]): WindVoice {
  const db = windDb(speed_m_s, air);
  const gain = Number.isFinite(db) ? Math.min(1, 0.2 * 10 ** (Math.max(-60, Math.min(14, db * 0.25)) / 20)) : 0;
  return { gain, bands: edges.map((e) => ({ hz: Math.min(16000, (STROUHAL * speed_m_s) / e.d), gain: (STROUHAL * speed_m_s) / e.d < 30 ? 0 : e.weight })) };
}
