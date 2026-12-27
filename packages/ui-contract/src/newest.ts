/**
 * Reads asked for again on every write, one at a time: while one runs, only the newest ask waits, and those between are
 * never made. A set of twenty things put down writes twenty times, and twenty overlapping reads of the same ground would
 * all stand in the kernel's one queue before the last, the only one anybody wants.
 */
export function newestOnly(): (read: () => Promise<unknown>) => void {
  let busy = false;
  let next: (() => Promise<unknown>) | null = null;
  const run = async (read: () => Promise<unknown>) => {
    busy = true;
    for (let r: (() => Promise<unknown>) | null = read; r; ) {
      await r().catch((e) => console.warn(`a read failed: ${String(e)}`));
      [r, next] = [next, null];
    }
    busy = false;
  };
  return (read) => {
    if (busy) next = read;
    else void run(read);
  };
}
