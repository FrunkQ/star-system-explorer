// Falling drops heard (AS4): each landing is a short knock whose pitch is how quickly the drop flattens (its speed over
// its width), so Earth's rain hisses and Titan's fat slow drops patter low. How many land, how fast and how large is
// the kernel's (`falls`). A loop of a few seconds is made once for a place, never one node a drop.
import { keyedStream, type Falls, type SoundAir } from "../../ui-contract/src/index.ts";
import { carries, survivesTo } from "./thunder.ts";

/** The patch of ground whose drops are heard one by one, m²; the rest is the steady hiss under them. */
const PATCH_M2 = 12;
/** Most knocks a second made one by one. */
const KNOCKS = 900;
/** A blow, N s on a square metre each second, that plays at half loudness (fudge register, AS4-heard). */
const HALF_LOUD = 0.012;

/** How loud the fall is, 0 to 1, from the blow it lands with: mass falling a second times its speed. */
export function rainLoudness(f: Falls, air: SoundAir): number {
  if (f.kind === "snow" || f.kind === "virga") return 0;
  const mass = (f.count_m3 * f.fall_m_s * f.density_kg_m3 * Math.PI * f.width_m ** 3) / 6;
  const blow = mass * f.fall_m_s * carries(air);
  return blow / (blow + HALF_LOUD);
}

/** The pitch of one drop's knock, Hz: it flattens in about its width over its speed. */
export const knockHz = (f: Pick<Falls, "fall_m_s" | "width_m">): number => f.fall_m_s / Math.max(1e-6, f.width_m) / 2;

/** A loop of the fall on open ground, or `on_hull`, where each knock rings the plate it lands on. Always about as loud: `rainLoudness` says how loud to play it. */
export function rainLoop(f: Falls, air: SoundAir, rate: number, seconds = 4, on_hull = false): Float32Array {
  const n = Math.floor(rate * seconds);
  const y = new Float32Array(n);
  const r = keyedStream(`rain/${f.of}/${f.width_m}/${on_hull}`);
  const hz = Math.min(rate * 0.4, knockHz(f));
  const count = Math.min(KNOCKS, f.count_m3 * f.fall_m_s * PATCH_M2) * seconds;
  for (let i = 0; i < count; i++) {
    const at = Math.floor(r() * n);
    // Near drops are few and loud, far ones many and soft.
    const amp = 0.08 / Math.sqrt(0.006 + r());
    const pitch = hz * (0.6 + 0.9 * r()) * (on_hull ? 0.35 : 1);
    const tau = (on_hull ? 6 : 1.5) / pitch;
    const w = (2 * Math.PI * pitch) / rate;
    const m = Math.floor(tau * 5 * rate);
    for (let j = 0; j < m; j++) y[(at + j) % n]! += amp * Math.sin(w * j) * Math.exp(-j / (tau * rate));
  }
  // The steady hiss of all the rest, dulled to the pitch the knocks have and the air leaves.
  const cut = Math.min(hz * 1.5, survivesTo(air, 30), rate * 0.45);
  const k = 1 - Math.exp((-2 * Math.PI * cut) / rate);
  let lp = 0;
  const hiss = 0.05 * Math.min(1, (f.count_m3 * f.fall_m_s) / 300);
  for (let pass = 0; pass < 2; pass++)
    for (let i = 0; i < n; i++) {
      lp += k * ((r() * 2 - 1) * hiss - lp);
      if (pass) y[i]! += lp;
    }
  // Level by the whole of it, not by its one loudest knock, and round that knock off.
  let sum = 1e-18;
  for (const v of y) sum += v * v;
  const level = 0.16 / Math.sqrt(sum / n);
  for (let i = 0; i < n; i++) y[i] = Math.tanh(y[i]! * level);
  return y;
}
