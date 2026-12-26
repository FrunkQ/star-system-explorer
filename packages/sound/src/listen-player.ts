// Plays one made clip at a time, for Listen (FH13). The browser's audio is started by the press that asks for a sound,
// never before.
import { CLIP_RATE } from "./listen-clips.ts";

let ctx: AudioContext | null = null;
let playing: AudioBufferSourceNode | null = null;

export const canPlay = (): boolean => typeof AudioContext !== "undefined";

/** Call inside the press itself, before any waiting: some browsers allow sound to start only then. */
export function wake(): void {
  ctx ??= new AudioContext();
  void ctx.resume();
}
export function stop(): void {
  const s = playing;
  playing = null;
  s?.stop();
}
/** Play `x` in place of whatever is playing; `done` when it ends or is stopped. */
export function play(x: Float32Array, done: () => void): void {
  wake();
  stop();
  const b = ctx!.createBuffer(1, Math.max(1, x.length), CLIP_RATE);
  b.copyToChannel(x as Float32Array<ArrayBuffer>, 0);
  const s = ctx!.createBufferSource();
  s.buffer = b;
  s.connect(ctx!.destination);
  s.onended = () => {
    s.disconnect();
    if (playing === s) playing = null;
    done();
  };
  s.start();
  playing = s;
}
