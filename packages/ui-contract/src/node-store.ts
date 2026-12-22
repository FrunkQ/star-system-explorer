// The one node store (UR3, one render engine design section 8): every answer the levels from the cosmic web down to a
// galaxy draw from, kept once for the page on the one screen store (kept-store.ts), in the one picture budget, oldest
// dropped first. The session files each read here itself, under what was asked (the node: an address or a place, its
// size, date and edits) and the stamp of the state the answer rests on, so a view asks as it always did and a second
// view, a second visit or the Grand Zoom gets the answer already read. No view keeps its own.
//
// What is kept is shared: callers read it and never write to it.
import { KeptStore } from "./kept-store.ts";

/** Most nodes kept, whatever they weigh (a place chain weighs next to nothing). */
const MOST = 256;
// One for the page, however many sessions are open: one budget. Each session's keys carry its own number.
const nodes = new KeptStore("nodes", MOST);
let sessions = 0;

/** What an answer takes in memory, bytes: near enough for a budget. Long lists are weighed by a few of their items. */
export function weigh(v: unknown): number {
  if (typeof v === "string") return 16 + 2 * v.length;
  if (v === null || typeof v !== "object") return 8;
  if (ArrayBuffer.isView(v)) return v.byteLength;
  if (Array.isArray(v)) {
    const step = Math.max(1, Math.floor(v.length / 16));
    let sum = 0;
    let n = 0;
    for (let i = 0; i < v.length; i += step, n++) sum += weigh(v[i]);
    return 16 + (n ? (sum / n) * v.length : 0);
  }
  let sum = 16;
  for (const x of Object.values(v)) sum += 8 + weigh(x);
  return sum;
}

/** A node's key: its kind and what was asked, whatever order the ask was written in. */
export function nodeKey(kind: string, ask: object): string {
  const part = Object.entries(ask).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1));
  return `${kind}|${JSON.stringify(part, (_, v) => (typeof v === "bigint" ? `${v}` : (v as unknown)))}`;
}

type Ahead = { stamp: string; answer: Promise<unknown>; begun: boolean };

export class NodeStore {
  readonly #own = `${++sessions}|`;
  /** Reads made ahead of need, under way or waiting their turn. */
  readonly #ahead = new Map<string, Ahead>();

  /** The node kept for `key` under `stamp`, if any. */
  kept<T>(key: string, stamp: string): T | undefined {
    return nodes.get<T>(this.#own + key, stamp);
  }

  /** The node for `key`: kept, joined to a read under way, or read now by `ask`. A refusal is not kept. */
  read<T extends { ok: boolean }>(key: string, stamp: string, ask: () => Promise<T>): Promise<T> {
    const on = this.#ahead.get(key);
    // One already with the kernel is joined; one still waiting behind other work is not waited for.
    if (on?.begun && on.stamp === stamp) return on.answer as Promise<T>;
    return nodes.read(this.#own + key, stamp, ask, { keep: (t) => t.ok, bytes: weigh });
  }

  /**
   * The node for `key` read ahead of need: `queue` puts the read it is given behind every other ask. When its turn
   * comes and someone has read the node meanwhile, that answer is taken and the kernel is not asked.
   */
  ahead<T extends { ok: boolean }>(key: string, stamp: string, ask: () => Promise<T>, queue: (turn: () => Promise<T>) => Promise<T>): Promise<T> {
    const hit = this.kept<T>(key, stamp);
    if (hit) return Promise.resolve(hit);
    const on = this.#ahead.get(key);
    if (on?.stamp === stamp) return on.answer as Promise<T>;
    const mine = { stamp, begun: false } as Ahead;
    const answer = queue(async () => {
      const had = this.kept<T>(key, stamp);
      if (had) return had;
      mine.begun = true;
      const t = await ask();
      if (t.ok) nodes.put(this.#own + key, stamp, t, weigh(t));
      return t;
    });
    mine.answer = answer;
    this.#ahead.set(key, mine);
    const done = () => {
      if (this.#ahead.get(key) === mine) this.#ahead.delete(key);
    };
    answer.then(done, done);
    return answer;
  }
}
