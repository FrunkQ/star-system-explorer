// A clip taken through a world's air, off the page's own thread (FH13): fifteen seconds of it is a transform of half a
// million samples. It says what is left at each pitch too, so the chart is what is played.
import type { AirPath } from "../../ui-contract/src/index.ts";
import { fft, levelled, throughAir } from "./path.ts";

export interface ListenWork {
  samples: Float32Array;
  rate: number;
  path: AirPath;
  even: boolean;
}
export interface ListenMade {
  samples: Float32Array;
  /** How much louder it is played than it would be, dB (`even`), or would have to be made to match the clip. */
  raised_db: number;
  /** Its true loudness is more than a device can play, so its tops are cut. */
  clipped: boolean;
  /** Loudness by pitch at its true loudness, dB, one for each of `CHART_HZ`; and the clip's own. */
  here_db: number[];
  clip_db: number[];
}
export type ListenAnswer = ListenMade & { id: number };

/** The pitches the chart shows, a third of an octave apart. */
export const CHART_HZ: readonly number[] = Array.from({ length: 22 }, (_, i) => 62.5 * 2 ** (i / 3));

/** How loud a sound is within a sixth of an octave either side of each of `CHART_HZ`, dB. */
export function loudnessByPitch(x: Float32Array, rate: number): number[] {
  const n = 2 ** Math.ceil(Math.log2(Math.max(2, x.length)));
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  re.set(x);
  fft(re, im);
  return CHART_HZ.map((hz) => {
    let e = 0;
    const to = Math.min(n / 2, Math.floor((hz * 2 ** (1 / 6) * n) / rate));
    for (let k = Math.ceil((hz * 2 ** (-1 / 6) * n) / rate); k <= to; k++) e += re[k]! ** 2 + im[k]! ** 2;
    return 10 * Math.log10(Math.max(1e-30, (2 * e) / (n * Math.max(1, x.length))));
  });
}

export function makeListen(q: ListenWork): ListenMade {
  const y = throughAir(q.samples, q.rate, q.path);
  const even = levelled(y, q.samples);
  const clipped = !q.even && y.some((v) => Math.abs(v) > 1);
  return {
    samples: q.even ? even.samples : clipped ? y.map((v) => Math.max(-1, Math.min(1, v))) : y,
    raised_db: even.raised_db,
    clipped,
    here_db: loudnessByPitch(y, q.rate),
    clip_db: loudnessByPitch(q.samples, q.rate),
  };
}

const here = globalThis as unknown as { document?: unknown; postMessage?(m: unknown, t: Transferable[]): void; onmessage?: ((ev: MessageEvent<ListenWork & { id: number }>) => void) | null };
if (typeof WorkerGlobalScope !== "undefined" && !here.document) {
  here.onmessage = (ev) => {
    const made = makeListen(ev.data);
    here.postMessage!({ ...made, id: ev.data.id }, [made.samples.buffer as ArrayBuffer]);
  };
}
declare const WorkerGlobalScope: unknown;
