// A bounded wait for graphics start-up, shared by the device probe and the globe runtime (no imports, so no cycle).
/**
 * How long a graphics start-up (a WebGPU adapter, a renderer's init) may take before the view draws without it. A
 * browser can report WebGPU present but broken and never answer (seen on CI, 2 Dec 2026: "A valid external Instance
 * reference no longer exists"), which left the globe with no picture at all; "always a picture" wins, so the view
 * falls back to the plain canvas and moves up if the GPU answers later.
 */
export const GPU_START_MS = 8000;

/** `p`, or null if it has not settled within `ms`; a late answer still reaches `late` (to move a view up). */
export function inTime<T>(p: Promise<T>, ms = GPU_START_MS, late?: (v: T) => void): Promise<T | null> {
  return new Promise((resolve) => {
    let done = false;
    const timer = setTimeout(() => ((done = true), resolve(null)), ms);
    p.then(
      (v) => {
        if (!done) return void ((done = true), clearTimeout(timer), resolve(v));
        late?.(v);
      },
      () => {
        if (!done) ((done = true), clearTimeout(timer), resolve(null));
      },
    );
  });
}
