// The browser's own sound thread runs the desk (FS2): the page only posts what sounds now, twenty times a second, so a
// busy picture never breaks the sound.
import { SoundDesk, type DeskWord } from "./sound-desk.ts";

declare const sampleRate: number;
declare const registerProcessor: (name: string, of: unknown) => void;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
  constructor(o?: unknown);
}

registerProcessor(
  "sse-desk",
  class extends AudioWorkletProcessor {
    private readonly desk: SoundDesk;
    private over = false;
    private from = -1;
    constructor(o?: { processorOptions?: { small?: boolean } }) {
      super(o);
      this.desk = new SoundDesk(sampleRate, !!o?.processorOptions?.small);
      this.port.onmessage = (ev: MessageEvent<DeskWord | { op: "close" }>) => {
        const w = ev.data;
        if (w.op === "close") this.over = true;
        else this.desk.tell(w);
      };
    }
    process(_in: Float32Array[][], out: Float32Array[][]): boolean {
      const [l, r] = out[0]!;
      if (l && r) this.desk.fill(l, r);
      // The page times its cues by the desk's own clock: told where that stands.
      if (this.from < 0 || this.desk.time_s - this.from > 1) this.port.postMessage((this.from = this.desk.time_s));
      return !this.over;
    }
  },
);
