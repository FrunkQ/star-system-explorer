// KR2c, the one screen store (kept-results design section 3.6; drive API design 4.1). Every kernel answer a screen keeps
// is filed here under a key the screen names (what it asked for: a system and a world, a place in the sky) and the stamp
// it was read at: the door's stamp (`ViewSession.stamp`), or a key the kernel gave for that answer (a world's
// `kept.picture` on the system read). An answer is handed out again only under the same stamp; a new stamp reads
// again. Reads under way are shared. One byte budget for everything kept (picture-memory.ts), least recently used
// dropped first. Nothing here decides when an answer is stale: the stamp does.
import { countPictures, overPictureBudget } from "./picture-memory.ts";

type Entry = { stamp: string; value: unknown; bytes: number };

export class KeptStore {
  readonly #entries = new Map<string, Entry>();
  readonly #reading = new Map<string, { stamp: string; answer: Promise<unknown> }>();
  readonly #most: number;

  /**
   * `name` counts this store's bytes in the picture budget. `most` caps how many answers it keeps, whatever their
   * bytes (a store of small answers needs a cap too).
   */
  constructor(name: string, most = Infinity) {
    this.#most = most;
    countPictures(name, () => this.bytes);
  }

  /** The answer kept for `key` under `stamp`, if any (most recently used moves to the back). */
  get<T>(key: string, stamp: string): T | undefined {
    const e = this.#entries.get(key);
    if (!e || e.stamp !== stamp) return undefined;
    this.#entries.delete(key);
    this.#entries.set(key, e);
    return e.value as T;
  }

  /** The answer kept for `key` under any stamp: for a stand-in while the answer for the new stamp is read. */
  last<T>(key: string): T | undefined {
    return this.#entries.get(key)?.value as T | undefined;
  }

  /** Keep `value` for `key` under `stamp`, replacing what was kept for `key`. */
  put<T>(key: string, stamp: string, value: T, bytes = 0): T {
    this.#entries.delete(key);
    this.#entries.set(key, { stamp, value, bytes });
    this.#trim();
    return value;
  }

  /**
   * The answer for `key` under `stamp`: kept, or read once by `read` (concurrent asks under the same stamp share the
   * read). `keep` says whether an answer is kept (a refusal is not), and `bytes` what it weighs.
   */
  read<T>(key: string, stamp: string, read: () => Promise<T>, o: { keep?: (t: T) => boolean; bytes?: (t: T) => number } = {}): Promise<T> {
    const hit = this.get<T>(key, stamp);
    if (hit !== undefined) return Promise.resolve(hit);
    const on = this.#reading.get(key);
    if (on && on.stamp === stamp) return on.answer as Promise<T>;
    const answer = read().then((t) => {
      if (this.#reading.get(key)?.answer === answer && (o.keep?.(t) ?? true)) this.put(key, stamp, t, o.bytes?.(t) ?? 0);
      return t;
    });
    const done = () => {
      if (this.#reading.get(key)?.answer === answer) this.#reading.delete(key);
    };
    answer.then(done, done);
    this.#reading.set(key, { stamp, answer });
    return answer;
  }

  /** Whether an answer for `key` is kept under `stamp` (no work). */
  has(key: string, stamp: string): boolean {
    return this.#entries.get(key)?.stamp === stamp;
  }

  /** Drop what is kept for `key`, or every key `which` picks, or everything. */
  drop(which?: string | ((key: string) => boolean)): void {
    if (which === undefined) return void this.#entries.clear();
    if (typeof which === "string") return void this.#entries.delete(which);
    for (const k of [...this.#entries.keys()]) if (which(k)) this.#entries.delete(k);
  }

  get size(): number {
    return this.#entries.size;
  }

  get bytes(): number {
    let n = 0;
    for (const e of this.#entries.values()) n += e.bytes;
    return n;
  }

  #trim(): void {
    while (this.#entries.size > this.#most || (this.#entries.size > 1 && overPictureBudget())) this.#entries.delete(this.#entries.keys().next().value!);
  }
}
