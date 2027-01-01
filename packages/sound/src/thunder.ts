// Thunder (AS4; audioscope and ground weather design, sections 19 and 24): the sum of the sound from every stretch of a
// flash's channel. Where a stretch lies side-on its pulses arrive together, a clap; where it runs toward or away they
// arrive strung out, the roll. It is never built from a handful of clicks. Alex, 19 Dec 2026, of this method on the
// listening page: "The thunder is amazing now". The flash is the one the picture draws (ui-contract flash.ts), and the
// air is the world's own: how fast it carries sound and what it takes out of it are the kernel's (`sse.sound.*`).
import { flashShape, keyedStream, type Flash, type SoundAir } from "../../ui-contract/src/index.ts";

export interface Thunder {
  samples: Float32Array;
  /** Seconds from the flash to the first of it. */
  delay_s: number;
  nearest_m: number;
  strikes: number;
  forks: number;
}

/** The pitch above which the air has taken more than half the wave's height on the way, Hz. */
export function survivesTo(air: SoundAir, distance_m: number): number {
  const b = air.bands;
  if (!b.length) return 0;
  const most = Math.LN2 / Math.max(1e-6, distance_m);
  if (b[0]!.loss_per_m > most) return b[0]!.hz;
  for (let i = 1; i < b.length; i++) {
    const [lo, hi] = [b[i - 1]!, b[i]!];
    if (hi.loss_per_m <= most) continue;
    // Straight between bands on a log scale, as the losses run.
    const f = Math.log(most / Math.max(1e-30, lo.loss_per_m)) / Math.log(hi.loss_per_m / Math.max(1e-30, lo.loss_per_m));
    return lo.hz * Math.pow(hi.hz / lo.hz, Math.min(1, Math.max(0, f)));
  }
  return b[b.length - 1]!.hz;
}

/** The speed of sound for the pitches a roll is made of, m/s. */
export function soundSpeed(air: SoundAir): number {
  const b = air.bands;
  return b.length ? b.reduce((best, x) => (Math.abs(Math.log(x.hz / 125)) < Math.abs(Math.log(best.hz / 125)) ? x : best)).speed_m_s : 0;
}

/** How loudly this air carries the same blow, against air of the impedance a loudness of 1 stands for (kg/m² s; fudge register, AS4-heard). */
const PLAIN_AIR = 415;
export const carries = (air: SoundAir): number => Math.sqrt((air.density_kg_m3 * soundSpeed(air)) / PLAIN_AIR);

/** Below this nothing is sent out: it is felt, not heard (design 19). */
export const FLOOR_HZ = 30;
/** Each stretch's pulse, seconds, and how long a roll is played at most. */
const PULSE_S = 0.008;
const LONGEST_S = 60;

/** A stretch's length, m, short enough that its pulses overlap, and the most there are. */
export const fineStep = (f: Flash): number => (f.size_m > 5000 ? 4 : 1.5);
const MOST = 120000;

/** How far the nearest of a flash is from an ear at a height over the site, m: from a coarse drawing of it, so it can be
 * asked at every moment. The thunder itself says it exactly. */
export function howFar(f: Flash, cloud_m: number, step_m = 100): (ear_m: number) => number {
  const at = flashShape(f, cloud_m, step_m, MOST).stretches.map((s) => [s.b[0] ** 2 + s.b[1] ** 2, s.b[2]] as const);
  return (ear_m) => {
    let least = Infinity;
    for (const [flat2, z] of at) least = Math.min(least, flat2 + (z - ear_m) ** 2);
    return Math.sqrt(least);
  };
}

/** The thunder of a flash heard at the site `ear_m` above the ground. Null where there is no air to carry it. */
export function thunder(f: Flash, cloud_m: number, air: SoundAir, rate: number, ear_m = 2): Thunder | null {
  const c = soundSpeed(air);
  if (!(c > 0) || !(air.density_kg_m3 > 0)) return null;
  const { stretches, strikes, forks } = flashShape(f, cloud_m, fineStep(f), MOST);
  const r = keyedStream(`${f.key}/thunder`);
  let near = Infinity;
  let far = 0;
  const heard = stretches.map((s) => {
    const d = Math.max(1, Math.hypot(s.b[0], s.b[1], s.b[2] - ear_m));
    if (d < near) near = d;
    if (d > far) far = d;
    return { d, t: s.t, w: s.weight };
  });
  const n = Math.max(1, Math.floor(rate * Math.min(LONGEST_S, (far - near) / c + 3)));
  const y = new Float32Array(n);
  const pulse = Math.floor(rate * PULSE_S);
  for (const s of heard) {
    const amp = (s.w * near) / s.d;
    // A stroke runs the whole channel again: every one of them is heard.
    for (const k of f.strokes) {
      const at = Math.floor(((s.d - near) / c + s.t + k.t) * rate);
      if (at >= n) continue;
      const m = Math.floor(pulse * (0.5 + r()));
      for (let j = 0; j < m && at + j < n; j++) y[at + j]! += amp * k.share * (1 - (2 * j) / m);
    }
  }
  // Echoes off ground and cloud: a soft tail, so it fades instead of stopping.
  const [e1, e2] = [Math.floor(rate * 0.37), Math.floor(rate * 0.83)];
  for (let i = e2; i < n; i++) y[i]! += 0.3 * y[i - e1]! + 0.2 * y[i - e2]!;
  // What arrives later has come further and lost more of its high notes, so the roll sinks as it fades.
  const kd = 1 - Math.exp((-2 * Math.PI * FLOOR_HZ) / rate);
  let [k, p1, p2, dc, peak] = [1, 0, 0, 0, 1e-9];
  for (let i = 0; i < n; i++) {
    if ((i & 1023) === 0) k = 1 - Math.exp((-2 * Math.PI * Math.max(FLOOR_HZ, survivesTo(air, near + (c * i) / rate))) / rate);
    p1 += k * (y[i]! - p1);
    p2 += k * (p1 - p2);
    dc += kd * (p2 - dc);
    y[i] = p2 - dc;
    peak = Math.max(peak, Math.abs(y[i]!));
  }
  // Half the true fall in loudness with distance, so a far one is still heard at a table (fudge register, AS4-heard).
  const loud = Math.min(1, 0.9 * Math.sqrt((carries(air) * 1000) / near)) / peak;
  for (let i = 0; i < n; i++) y[i]! *= loud * Math.min(1, (n - i) / (rate * 1.5));
  return { samples: y, delay_s: near / c, nearest_m: near, strikes, forks };
}
