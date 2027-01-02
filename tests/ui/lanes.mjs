// How many browser tests run side by side (run-all.mjs), by the machine: a lane for every four cores and 4 GB, and no
// more beside the first while the memory free over the last five minutes has been short.

/** Each test runs a kernel, a page and its drawing (with three lanes on ten cores two tests missed their 20 s to start);
 * it holds from 1.2 to 4.6 GB (perf, globe; M1 Pro, 1 Jan 2027). Never none: that would pass. */
export const lanesFor = (cores, memory_gb) => Math.max(1, Math.floor(Math.min(cores / 4, memory_gb / 4)));

/** The least memory free, GB on average, for a test to start beside another: most hold less. */
const FREE_GB = 2;
const EVERY_S = 10;
const KEPT = (5 * 60) / EVERY_S;

/** Watches the free memory. `room()`: whether a test may start beside another; always, where it cannot be read. */
export function watchFree(read = () => process.availableMemory?.() / 2 ** 30) {
  const seen = [];
  const look = () => {
    const gb = read();
    if (gb > 0) seen.push(gb);
    if (seen.length > KEPT) seen.shift();
  };
  look();
  setInterval(look, EVERY_S * 1000).unref();
  return { look, room: () => !seen.length || seen.reduce((a, x) => a + x, 0) / seen.length >= FREE_GB };
}
