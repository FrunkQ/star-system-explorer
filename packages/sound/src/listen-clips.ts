// The clips Listen plays (FH13). The built-in ones are made from numbers when they are asked for, so none is shipped
// (Alex, 26 Dec 2026: "less to ship"); a voice is never made this way (his ear, 24 Dec: a made voice is "awful and
// distracting"), so a voice is the user's own file or microphone. That stays in this page's memory: it is never kept,
// sent or put in the campaign.
import { keyedStream, type ListenSource } from "../../ui-contract/src/index.ts";

/** Samples a second of every clip. */
export const CLIP_RATE = 22050;
/** The longest clip of the user's own, s. */
export const CLIP_MOST_S = 15;
/** The largest file read: the browser unpacks the whole of it before the first seconds can be taken. */
export const CLIP_MOST_BYTES = 30_000_000;
const PEAK = 0.7;

export interface Clip {
  id: string;
  label: string;
  source: ListenSource;
  samples: Float32Array;
}

const blank = (s: number) => new Float32Array(Math.round(CLIP_RATE * s));
/** The same loudness at its loudest, whatever it was. */
function raised(x: Float32Array): Float32Array {
  let top = 0;
  for (const v of x) top = Math.max(top, Math.abs(v));
  return top > 0 ? x.map((v) => (v * PEAK) / top) : x;
}

/** A flute: a few harmonics, a breath of noise, and the player's slow waver. */
function flute(): Float32Array {
  const y = blank(4.6);
  const r = keyedStream("listen/flute");
  let breath = 0;
  for (const [at, step, dur] of [[0.05, 1, 0.5], [0.55, 5 / 4, 0.5], [1.05, 3 / 2, 0.5], [1.55, 2, 1.1], [2.65, 5 / 3, 0.45], [3.1, 3 / 2, 1.3]] as const) {
    const hz = 523.3 * step;
    const from = Math.round(at * CLIP_RATE);
    const n = Math.round((dur + 0.06) * CLIP_RATE);
    let turn = 0;
    for (let i = 0; i < n && from + i < y.length; i++) {
      const t = i / CLIP_RATE;
      const waver = Math.min(1, t / 0.4) * Math.sin(2 * Math.PI * 5 * t);
      turn += (2 * Math.PI * hz * (1 + 0.004 * waver)) / CLIP_RATE;
      const swell = Math.min(1, t / 0.05) * Math.min(1, (n - i) / (0.06 * CLIP_RATE)) * (1 + 0.12 * waver);
      breath += 0.25 * (r() * 2 - 1 - breath);
      y[from + i]! += swell * (Math.sin(turn) + 0.35 * Math.sin(2 * turn) + 0.12 * Math.sin(3 * turn) + 0.04 * Math.sin(4 * turn) + 0.09 * breath);
    }
  }
  return y;
}

/** Plucked strings: a burst of noise going round a loop as long as the note's wave, duller each time round. */
function strings(): Float32Array {
  const y = blank(4.5);
  const r = keyedStream("listen/strings");
  [[0.05, 110], [0.35, 164.8], [0.65, 220], [0.95, 277.2], [1.25, 329.6], [1.55, 440], [2.4, 110], [2.42, 220], [2.44, 277.2], [2.46, 329.6]].forEach(([at, hz]) => {
    const loop = Float32Array.from({ length: Math.round(CLIP_RATE / hz! - 0.5) }, () => r() * 2 - 1);
    // Plucked with a finger, not a pick.
    for (let k = 1; k < loop.length; k++) loop[k] = 0.5 * loop[k]! + 0.5 * loop[k - 1]!;
    for (let i = Math.round(at! * CLIP_RATE), k = 0; i < y.length; i++, k = (k + 1) % loop.length) {
      y[i]! += loop[k]! * Math.min(1, (y.length - i) / (0.3 * CLIP_RATE));
      loop[k] = 0.998 * 0.5 * (loop[k]! + loop[(k + 1) % loop.length]!);
    }
  });
  return y;
}

function claps(): Float32Array {
  const y = blank(2.4);
  const r = keyedStream("listen/claps");
  for (const t of [0.1, 0.8, 1.5]) for (let i = 0; i < CLIP_RATE * 0.08; i++) y[Math.round(t * CLIP_RATE) + i]! += (r() * 2 - 1) * Math.exp(-i / (CLIP_RATE * 0.008));
  return y;
}

/** A dropped spanner: a free steel bar's own notes, struck again at each bounce. */
function spanner(): Float32Array {
  const y = blank(2.6);
  // A free bar's bending notes stand at 1, 2.757, 5.404 and 8.933 times the lowest (Rossing and Fletcher).
  const notes = [1, 2.757, 5.404, 8.933];
  const r = keyedStream("listen/spanner");
  let at = 0.1;
  for (let gap = 0.42, blow = 1; gap > 0.03; at += gap, gap *= 0.62, blow *= 0.66) {
    const from = Math.round(at * CLIP_RATE);
    const share = notes.map(() => 0.4 + 0.6 * r());
    for (let i = 0; from + i < y.length; i++) {
      const t = i / CLIP_RATE;
      let v = (r() * 2 - 1) * Math.exp(-t / 0.002);
      for (let k = 0; k < notes.length; k++) v += share[k]! * Math.sin(2 * Math.PI * 940 * notes[k]! * t) * Math.exp(-t * (5 + 6 * k));
      y[from + i]! += blow * v * Math.min(1, (y.length - from - i) / (0.2 * CLIP_RATE));
    }
  }
  return y;
}

const MADE: Record<string, { label: string; source: ListenSource; make: () => Float32Array }> = {
  flute: { label: "Flute", source: "pipe", make: flute },
  strings: { label: "Plucked strings", source: "thing", make: strings },
  claps: { label: "Three claps", source: "thing", make: claps },
  spanner: { label: "Dropped spanner", source: "thing", make: spanner },
};
export const MADE_CLIPS: readonly { id: string; label: string }[] = Object.entries(MADE).map(([id, m]) => ({ id, label: m.label }));

const kept = new Map<string, Clip>();
export function madeClip(id: string): Clip {
  const m = MADE[id] ?? MADE.flute!;
  let c = kept.get(id);
  if (!c) kept.set(id, (c = { id, label: m.label, source: m.source, samples: raised(m.make()) }));
  return c;
}

/** Many channels to one, the first seconds only, brought to the built-in clips' loudness. Null when there is nothing to hear. */
export function ownClip(label: string, channels: readonly Float32Array[]): Clip | null {
  const n = Math.min(channels[0]?.length ?? 0, CLIP_RATE * CLIP_MOST_S);
  const x = new Float32Array(n);
  for (const c of channels) for (let i = 0; i < n; i++) x[i]! += c[i]! / channels.length;
  return x.some((v) => Math.abs(v) > 1e-4) ? { id: "own", label, source: "voice", samples: raised(x) } : null;
}

/** A file or recording read on this device. Throws with plain words when it cannot be. */
export async function readOwnClip(label: string, file: Blob): Promise<Clip> {
  if (file.size > CLIP_MOST_BYTES) throw new Error(`That file is too large. Up to ${CLIP_MOST_BYTES / 1e6} MB can be read; only the first ${CLIP_MOST_S} seconds are used.`);
  let d: AudioBuffer;
  try {
    // Unpacking at the clip's own rate does the resampling.
    d = await new OfflineAudioContext(1, 1, CLIP_RATE).decodeAudioData(await file.arrayBuffer());
  } catch {
    throw new Error("This browser could not read any sound in that file.");
  }
  const c = ownClip(label, Array.from({ length: d.numberOfChannels }, (_, i) => d.getChannelData(i)));
  if (!c) throw new Error("There is nothing to hear in that.");
  return c;
}
