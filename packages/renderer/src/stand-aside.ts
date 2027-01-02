// The page's own slow reading stands aside while someone waits for a picture. Reading a world's True face is done on the
// page's thread in steps (true-air.ts `breathe`), and on a slow phone one step takes over a second; landing between two
// frames of a photograph it pushed the photograph past the time it keeps to (4 frames in 7.6 s against 6 s, 1 Jan 2027).
let waiting = 0;
let clear: Promise<void> = Promise.resolve();
let open: () => void = () => undefined;

/** Run `draw` with the slow reading held at its next step; it goes on when the last picture is done, or has failed. */
export async function whileWaited<T>(draw: () => Promise<T>): Promise<T> {
  if (waiting++ === 0) clear = new Promise((r) => (open = r));
  try {
    return await draw();
  } finally {
    if (--waiting === 0) open();
  }
}

/** Settles when nobody waits for a picture. */
export async function noneWaited(): Promise<void> {
  while (waiting > 0) await clear;
}
