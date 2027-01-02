// How much work runs at once, by the machine it runs on: kernels by its cores and memory, work on the graphics card by
// the card's threads and memory. Only how soon a picture is there depends on any of this, never what is in it.
//
// A browser does not tell a page how much memory is free now, nor anything of the card's threads or memory. So free memory
// is left out, the threads come from the speed probe, and the card's memory counts only where the person has given it.

export interface Machine {
  /** `navigator.hardwareConcurrency`. */
  cores?: number | undefined;
  /** `navigator.deviceMemory`, GB: rounded by the browser, absent in Firefox and Safari. */
  memory_gb?: number | undefined;
}

/** More than four workers fill the sky no sooner (DL14). */
const MOST_WORKERS = 4;
/** What the page holds at its fullest with the Solar System open and two kernels, and each worker more, GB (M1 Pro, 1 Jan 2027). */
const PAGE_GB = 2.2;
const WORKER_GB = 0.3;
/** The share of the machine's memory the page may come to with its workers. */
const PAGE_SHARE = 1 / 4;

/**
 * How many kernels a desktop's page runs: one; from 8 GB a second, which draws the worlds (DL13); then workers for that one,
 * as far as there are cores (the page keeps one) and memory. A machine that does not say how much it has gets one.
 */
export function kernelsFor({ cores = 1, memory_gb = 0 }: Machine): number {
  if (cores < 2 || memory_gb < 8) return 1;
  const room = Math.floor((memory_gb * PAGE_SHARE - PAGE_GB) / WORKER_GB);
  return 2 + Math.max(0, Math.min(MOST_WORKERS, cores - 3, room));
}

export interface GraphicsCard {
  /** Threads it runs side by side, as far as is known. */
  threads?: number | undefined;
  /** Its memory, GB. */
  memory_gb?: number | undefined;
}

/** Threads of the probe's reference card, a mid-range desktop's. An M1 Pro (2,048) measures as 2,089. */
const REFERENCE_THREADS = 3584;
/** A card's threads from the speed probe's march, as times the reference card's. */
export const threadsFrom = (march: number): number => Math.round(REFERENCE_THREADS / march);

/** Pixels of heavy work a thread is given in one draw: the longest then takes about a tenth of a second on a card of any size (DL16). */
const PIXELS_A_THREAD = 24;
/** Cards below these do one piece of background work fewer at once. */
const THREADS_A_JOB = 512;
const GB_A_JOB = 1;
/** The kinds of background work there are: a giant's folds, its traced still, the sky's strands. */
const JOBS = 3;
/** The share of the card's memory one view's baked worlds may hold. */
const BAKES_SHARE = 1 / 4;

/** What the card is given at once: pieces of background work, pixels in one draw of them, bytes of baked worlds. */
export function cardShare({ threads = Infinity, memory_gb = Infinity }: GraphicsCard): { jobs: number; pixels: number; bakes: number } {
  return {
    jobs: Math.max(1, Math.min(JOBS, Math.floor(threads / THREADS_A_JOB), Math.floor(memory_gb / GB_A_JOB))),
    pixels: threads * PIXELS_A_THREAD,
    bakes: memory_gb * 2 ** 30 * BAKES_SHARE,
  };
}

/** Lets so many run at a time, the rest in the order they came; `most` is asked each time. */
export function inTurn(most: () => number): <T>(work: () => Promise<T>) => Promise<T> {
  let running = 0;
  const waiting: (() => void)[] = [];
  const next = () => {
    while (waiting.length && running < most()) (running++, waiting.shift()!());
  };
  return async (work) => {
    await new Promise<void>((go) => (waiting.push(go), next()));
    try {
      return await work();
    } finally {
      running--;
      next();
    }
  };
}
