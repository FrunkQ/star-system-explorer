// Long sums done a step at a time (OB8), so the page keeps drawing while they run: a generator that yields where it may
// pause is run to its end at once (`drain`) or a few milliseconds a frame (`inSlices`). The answer is the same.
import { pageFrame } from "./picture-time.ts";

/** Most of a frame a sliced sum may take before it lets the page draw, ms. */
export const SLICE_MS = 6;
/** On a page whose frames take longer, this share of a frame: a slow device then finishes in good time too. */
export const SLICE_SHARE = 0.25;

/** Run steps to their end at once. */
export function drain<T>(steps: Generator<void, T, void>): T {
  for (;;) {
    const s = steps.next();
    if (s.done) return s.value;
  }
}

/** The same steps, given up (null) once `so` no longer holds: work nobody wants any more. */
export function* whileSo<T>(steps: Generator<void, T, void>, so: () => boolean): Generator<void, T | null, void> {
  while (so()) {
    const s = steps.next();
    if (s.done) return s.value;
    yield;
  }
  return null;
}

const now = () => performance.now();
/** The page's next frame; a hidden page draws none, so there it is the next turn. */
const frame = () => new Promise<void>((r) => void (globalThis.document?.hidden ? setTimeout(r, 0) : pageFrame(r)));

/** Run steps between the page's frames. */
export async function inSlices<T>(steps: Generator<void, T, void>): Promise<T> {
  let slice = SLICE_MS;
  let from = now();
  for (;;) {
    const s = steps.next();
    if (s.done) return s.value;
    if (now() - from < slice) continue;
    const left = now();
    await frame();
    from = now();
    slice = Math.max(SLICE_MS, SLICE_SHARE * (from - left));
  }
}
