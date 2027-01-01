// A film's soundtrack (FS2), made after its pictures from the figures they were drawn from: the same `Listening` and the
// same desk as the app's own sound, so a film sounds as the app does for the same flight and cameras. Nothing is placed
// by hand. No browser is needed: `scripts/trailer/soundtrack.mjs` runs this in Node. How to use it: docs/film-sound.md.
import { makeGround } from "./ground-worker.ts";
import type { HeardNow, HeardPlace } from "./here.ts";
import { Listening, TICK_S } from "./listening.ts";
import { SoundDesk } from "./sound-desk.ts";

/** One picture: its second of the film, and what was heard then. `place` only where it is not the last one's; null: nothing there. */
export interface HeardPicture {
  film_s: number;
  place?: HeardPlace | null;
  now?: HeardNow;
}

export interface Soundtrack {
  rate: number;
  left: Float32Array;
  right: Float32Array;
}

/** The sound of a film `length_s` long. A picture is heard until the next one. */
export function soundtrack(pictures: readonly HeardPicture[], length_s: number, rate = 48000): Soundtrack {
  const n = Math.ceil(length_s * rate);
  const [left, right] = [new Float32Array(n), new Float32Array(n)];
  const desk = new SoundDesk(rate);
  const listening = new Listening((w) => desk.tell(w), makeGround, rate);
  const step = Math.round(TICK_S * rate);
  let k = -1;
  for (let i = 0; i < n; i += step) {
    const film_s = i / rate;
    while (k + 1 < pictures.length && pictures[k + 1]!.film_s <= film_s + 1e-6) {
      const p = pictures[++k]!;
      if (p.place !== undefined) listening.at(p.place);
    }
    const now = pictures[k]?.now;
    if (now) listening.step(step / rate, film_s, now);
    desk.fill(left.subarray(i, Math.min(n, i + step)), right.subarray(i, Math.min(n, i + step)));
  }
  return { rate, left, right };
}

/** A soundtrack as a WAV file, 16 bits. */
export function wavFile(s: Soundtrack): Uint8Array {
  const n = s.left.length;
  const bytes = new Uint8Array(44 + n * 4);
  const v = new DataView(bytes.buffer);
  const word = (at: number, w: string): void => void [...w].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  (word(0, "RIFF"), v.setUint32(4, 36 + n * 4, true), word(8, "WAVEfmt "), v.setUint32(16, 16, true), v.setUint16(20, 1, true), v.setUint16(22, 2, true));
  (v.setUint32(24, s.rate, true), v.setUint32(28, s.rate * 4, true), v.setUint16(32, 4, true), v.setUint16(34, 16, true), word(36, "data"), v.setUint32(40, n * 4, true));
  for (let i = 0; i < n; i++) {
    v.setInt16(44 + i * 4, Math.max(-1, Math.min(1, s.left[i]!)) * 32767, true);
    v.setInt16(46 + i * 4, Math.max(-1, Math.min(1, s.right[i]!)) * 32767, true);
  }
  return bytes;
}
