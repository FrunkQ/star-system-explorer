/// <reference path="./vite.d.ts" />
// What is heard where the picture stands, live in the browser (AS3, AS4, FS2). `listening.ts` says what sounds; the desk
// that plays it runs in the browser's own sound thread, and thunder, rain and the hull are made in a worker, so a busy
// picture never breaks the sound and the sound never holds up the picture.
import deskUrl from "./sound-worklet.ts?worker&url";
import { makeGround, type GroundAnswer, type GroundMade, type GroundWork } from "./ground-worker.ts";
import type { HeardHere, HeardNow } from "./here.ts";
import { Listening, TICK_S } from "./listening.ts";
import type { DeskWord } from "./sound-desk.ts";

let worker: Worker | null | undefined;
let asked = 0;
const waiting = new Map<number, (m: GroundMade) => void>();
function make(q: GroundWork): Promise<GroundMade> {
  if (worker === undefined) {
    try {
      worker = new Worker(new URL("./ground-worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = (ev: MessageEvent<GroundAnswer>) => {
        waiting.get(ev.data.id)?.(ev.data);
        waiting.delete(ev.data.id);
      };
      worker.onerror = () => {
        for (const done of waiting.values()) done({ samples: null, delay_s: 0, pan: 0, near_m: 0 });
        waiting.clear();
        worker = null;
      };
    } catch {
      worker = null;
    }
  }
  if (!worker) return Promise.resolve(makeGround(q));
  const id = ++asked;
  return new Promise((done) => {
    waiting.set(id, done);
    worker!.postMessage({ ...q, id });
  });
}

export interface GroundSound {
  hear(p: HeardHere | null): void;
  /** What sounds now, in words. */
  caption(): string;
  close(): void;
}

export function groundSound(ctx: AudioContext, out: AudioNode, small: boolean): GroundSound {
  let place: HeardHere | null = null;
  let node: AudioWorkletNode | null = null;
  let over = false;
  let broken = false;
  // The desk's own clock, as it last said it, against the page's.
  let desk = { at: 0, ctx_s: 0 };
  const deskNow = (): number => desk.at + Math.max(0, ctx.currentTime - desk.ctx_s);
  const early: DeskWord[] = [];
  const tell = (w: DeskWord): void => {
    if (node) node.port.postMessage(w, w.op === "cue" ? [w.cue.samples.buffer as ArrayBuffer] : []);
    else if (!broken && w.op !== "score") early.push(w);
  };
  void (ctx.audioWorklet?.addModule(deskUrl) ?? Promise.reject(new Error("no sound thread"))).then(
    () => {
      if (over) return;
      node = new AudioWorkletNode(ctx, "sse-desk", { numberOfInputs: 0, outputChannelCount: [2], processorOptions: { small } });
      node.port.onmessage = (ev: MessageEvent<number>) => (desk = { at: ev.data, ctx_s: ctx.currentTime });
      node.connect(out);
      for (const w of early.splice(0)) tell(w);
    },
    () => ((broken = true), (early.length = 0)),
  );
  const listening = new Listening(tell, make, ctx.sampleRate);
  let last = 0;
  let said: Pick<HeardNow, "rate" | "eases"> = { rate: 1 };
  const timer = setInterval(() => {
    if (!place || !node || ctx.state !== "running") return void (last = 0);
    const now = ctx.currentTime;
    const dt = last ? Math.min(0.5, now - last) : TICK_S;
    if (!(dt > 0)) return;
    last = now;
    const n = place.now();
    said = n;
    listening.step(dt, deskNow(), n);
  }, TICK_S * 1000);

  return {
    hear(p) {
      place = p;
      listening.at(p);
    },
    caption: () => (broken ? "This browser cannot play the sound of a place" : listening.caption(deskNow(), said)),
    close() {
      over = true;
      clearInterval(timer);
      node?.port.postMessage({ op: "close" });
      node?.disconnect();
    },
  };
}
