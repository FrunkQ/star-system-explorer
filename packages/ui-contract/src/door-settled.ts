// The drive door's `settled(level)` (DR3c; drive API design 4.2 and 4.5): one answer to "is it done", in place of the
// fixed sleeps and screen scraping a test or a script used before. Settled means the kernel has answered (no ask queued
// or running at the door), the view in front has its picture at the level asked (its own port: a stand-in for "rough",
// the real picture for "proper", the camera still and sharpened for "rest"), and the kernel is still quiet after that
// picture came in (a picture may ask for more). A view with no camera (a sheet, a chart drawn flat) has nothing to wait
// for beyond the kernel. Presentation only: nothing here reaches the kernel or the state hash.
import type { SettleLevel, ViewPort } from "./view-port.ts";
import type { ViewRecord } from "./bookmark.ts";

/** The door's `where()` (DR3c): where the GM is now, as the one view record `go` takes, and what it was read from. */
export interface DoorWhere {
  /** Where and how, as a bookmark would keep it (system, scale, instrument, date, view, selection, camera). */
  record: ViewRecord;
  /** The shell's screen key and desk in front (a record keeps the instrument by its screen document's id instead). */
  screen: string;
  desk: string;
  /** The door's stamp of the universe the answers were read from (KR2c); null before a campaign is open. */
  stamp: string | null;
  /** Kernel asks queued or running at the door now, and background reads (pictures ahead of need, the sky) apart. */
  asking: number;
  behind: number;
}

/**
 * The door's half that knows about kernel asks: the session's count of asks queued or running and its watcher, and
 * `drained` (every ask queued before the call answered), which ends even while a running clock keeps asking.
 */
export interface AskCount {
  readonly asking?: number;
  watchAsking?(listener: (asking: number) => void): () => void;
  drained?(): Promise<void>;
}

/** What `settled` answers: settled, or what it was still waiting on when the time ran out. */
export type SettledResult =
  | { settled: true; level: SettleLevel; ms: number }
  | { settled: false; level: SettleLevel; ms: number; waiting: "kernel" | "picture"; why: string };

export interface SettleOptions {
  /** The most to wait, in milliseconds (default 60 s). */
  timeout_ms?: number;
  /** The view in front, asked afresh each round (a command may have changed it). */
  port: () => ViewPort | null;
  /** Resolves after the page has drawn a frame (so a command's effects have landed and views have mounted). */
  frame: () => Promise<void>;
  /** The wall clock in milliseconds, for the timeout only. */
  now?: () => number;
}

/** Resolves when every ask queued before now has its answer (or, without `drained`, when nothing is queued or running). */
export function kernelQuiet(k: AskCount): Promise<void> {
  if (k.drained) return k.drained();
  if (!k.asking || !k.watchAsking) return Promise.resolve();
  return new Promise((res) => {
    let stop: (() => void) | null = null;
    let done = false;
    stop = k.watchAsking!((n) => {
      if (n > 0 || done) return;
      done = true;
      stop?.();
      res();
    });
    // Watching may have started after the last ask ended.
    if (!k.asking && !done) {
      done = true;
      stop();
      res();
    }
  });
}

/** The most rounds of "kernel, then picture" before giving up on a view in front that keeps changing. */
const ROUNDS = 8;

/**
 * Wait until the door is settled at `level`. Never throws for slowness: past the timeout it answers what it was still
 * waiting on, so a test can fail in words and a script can carry on.
 */
export async function doorSettled(kernel: AskCount, level: SettleLevel, o: SettleOptions): Promise<SettledResult> {
  const now = o.now ?? (() => Date.now());
  const t0 = now();
  const limit = o.timeout_ms ?? 60_000;
  let waiting: "kernel" | "picture" = "kernel";
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<"late">((res) => (timer = setTimeout(() => res("late"), limit)));
  const within = async (p: Promise<unknown>): Promise<boolean> => (await Promise.race([p.then(() => "in" as const), late])) === "in";
  const out = (ok: boolean, why = ""): SettledResult => {
    clearTimeout(timer);
    const ms = Math.round(now() - t0);
    return ok ? { settled: true, level, ms } : { settled: false, level, ms, waiting, why };
  };
  if (!(await within(o.frame()))) return out(false, "the page drew no frame");
  for (let round = 0; round < ROUNDS; round++) {
    waiting = "kernel";
    if (!(await within(kernelQuiet(kernel)))) return out(false, `${kernel.asking ?? 0} kernel asks still running`);
    waiting = "picture";
    const port = o.port();
    if (port && port.hasCamera?.() !== false) {
      if (!(await within(port.settled(level)))) return out(false, port.hasCamera?.() === null ? "the view in front has no camera yet" : `the view in front is not yet ${level}`);
    }
    if (!(await within(o.frame()))) return out(false, "the page drew no frame");
    // What the picture asked for answered too, and still the same view in front: settled.
    waiting = "kernel";
    if (!(await within(kernelQuiet(kernel)))) return out(false, `${kernel.asking ?? 0} kernel asks still running after the picture`);
    if (o.port() === port) return out(true);
  }
  return out(false, `the view in front kept changing (${ROUNDS} times)`);
}
