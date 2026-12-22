// The one want list (UR3, one render engine design section 8): what the pictures would like next, each with how much it
// matters (its size on screen, how near it is to where the camera is going), and the one loader that takes the list in
// order, one small ask at a time, and lets go of an ask that stopped mattering. First made for the ground's finer tiles
// (renderer ground-wants.ts, which now stands on it); the neighbours' faces are read through it too, and the levels of
// the one stage will be (UR4 on).

/** A note older than this is of a thing no longer drawn. */
export const WANT_STALE_MS = 1500;

export interface Want {
  /** What is wanted: an address, and whatever else tells two wants apart. */
  id: string;
  /** How much it matters: higher first. */
  priority: number;
  /** When it was last noted (performance.now()); Infinity for one held until it is let go. */
  at: number;
}

/** Highest first, ties by id, so two runs take the same order. */
const order = (a: Want, b: Want) => b.priority - a.priority || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export class WantList<W extends Want = Want> {
  readonly #notes = new Map<string, W>();

  /** Note a want, again each frame while it is drawn (cheap: one map write), or once with `at: Infinity`. */
  note(w: W): void {
    this.#notes.set(w.id, w);
  }

  /** The want noted for `id`, unless it has gone stale. */
  get(id: string, now = performance.now()): W | undefined {
    const w = this.#notes.get(id);
    return w && now - w.at <= WANT_STALE_MS ? w : undefined;
  }

  drop(id: string): void {
    this.#notes.delete(id);
  }

  /** What is wanted now, most wanted first; stale notes are forgotten. */
  wanted(now = performance.now()): W[] {
    for (const [id, w] of this.#notes) if (now - w.at > WANT_STALE_MS) this.#notes.delete(id);
    return [...this.#notes.values()].sort(order);
  }
}

type Held = Want & { read: () => Promise<unknown>; settle: (v: unknown) => void };

/** The loader: one read at a time, the most wanted first, looked at afresh after each. */
export class WantLoader {
  readonly #list = new WantList<Held>();
  #busy = false;

  /**
   * Ask for something in its turn. `answer` is what `read` gives, or null if the want was let go before its turn came
   * (or the read failed). The same id asked again replaces the first ask, which is let go.
   */
  want<T>(id: string, priority: number, read: () => Promise<T>): { answer: Promise<T | null>; drop: () => void } {
    this.#list.get(id)?.settle(null);
    let settle!: (v: unknown) => void;
    const answer = new Promise<T | null>((res) => (settle = res as (v: unknown) => void));
    const w: Held = { id, priority, at: Infinity, read, settle };
    this.#list.note(w);
    // After the caller's own turn, so wants noted together are taken in order, not first come first served.
    queueMicrotask(() => void this.#next());
    return {
      answer,
      drop: () => {
        if (this.#list.get(id) === w) this.#list.drop(id);
        settle(null);
      },
    };
  }

  async #next(): Promise<void> {
    if (this.#busy) return;
    this.#busy = true;
    try {
      for (let w = this.#list.wanted()[0]; w; w = this.#list.wanted()[0]) {
        this.#list.drop(w.id);
        w.settle(await w.read().catch(() => null));
      }
    } finally {
      this.#busy = false;
    }
  }
}
