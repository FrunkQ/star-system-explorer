// The sums a megastructure's hull is worked out in (MY0), written once: on the processor, where its blocks and ports are
// placed, and on the graphics card, where its skin is drawn, so the two never disagree. Beside the few float operations are
// whole-number keys (place-noise.ts): a tile's key comes from its parent's and which quarter it is, so a hull of any size has
// no number too large for the card.
import { mix32 } from "./place-noise.ts";

/** A value that changes as a loop goes. */
export interface Cell<T> {
  get(): T;
  set(v: T): void;
}

/** F: a float; K: a key; B: true or false. */
export interface HullOps<F, K, B> {
  k(v: number): F;
  add(a: F, b: F): F;
  sub(a: F, b: F): F;
  mul(a: F, b: F): F;
  div(a: F, b: F): F;
  min(a: F, b: F): F;
  max(a: F, b: F): F;
  lt(a: F, b: F): B;
  and(a: B, b: B): B;
  sel(b: B, yes: F, no: F): F;
  /** The key of one draw from a key. */
  draw(key: K, n: number): K;
  /** The key of a quarter: `right` and `up` are 0 or 1. */
  child(key: K, right: F, up: F): K;
  /** Two shares from a key, each 0 to just under 1. */
  hi(key: K): F;
  lo(key: K): F;
  /** A value as it is now, whatever the cells it was read from do later. */
  hold(v: F): F;
  cell(v: F): Cell<F>;
  keyCell(v: K): Cell<K>;
  when(b: B, then: () => void): void;
  /** `body` up to `n` times, while `on` is above 0. */
  loop(n: number, on: Cell<F>, body: () => void): void;
}

const cell = <T>(v: T): Cell<T> => ({ get: () => v, set: (x) => void (v = x) });

/** Told apart from the numbers of quarters (1 to 4). */
export const DRAW = 0x51ed2700;

export const NUM_H: HullOps<number, number, boolean> = {
  k: (v) => v,
  add: (a, b) => a + b,
  sub: (a, b) => a - b,
  mul: (a, b) => a * b,
  div: (a, b) => a / b,
  min: Math.min,
  max: Math.max,
  lt: (a, b) => a < b,
  and: (a, b) => a && b,
  sel: (b, yes, no) => (b ? yes : no),
  draw: (key, n) => mix32((key ^ (DRAW + n)) >>> 0),
  child: (key, right, up) => mix32((key ^ (1 + right + 2 * up)) >>> 0),
  hi: (key) => (key >>> 16) / 65536,
  lo: (key) => (key & 0xffff) / 65536,
  hold: (v) => v,
  cell,
  keyCell: cell,
  when: (b, then) => void (b && then()),
  loop: (n, on, body) => {
    for (let i = 0; i < n && on.get() > 0; i++) body();
  },
};
