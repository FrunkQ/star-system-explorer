// The shadow filter's nine looks: whole wherever a point falls in a texel, and no jump from one texel to the next.
import assert from "node:assert/strict";
import test from "node:test";
import { tentLooks } from "../src/shadow-soft.ts";

const NUM = { k: (v: number) => v, add: (a: number, b: number) => a + b, mul: (a: number, b: number) => a * b, div: (a: number, b: number) => a / b };

/** How much of the light comes through one side of an edge at `edge`, texels, asked at `x`: what the card's own blend makes of the looks. */
const past = (x: number, edge: number) => {
  const base = Math.floor(x + 0.5);
  const { at, share } = tentLooks(x + 0.5 - base, NUM);
  return at.reduce((sum, u, i) => {
    const p = base - 0.5 + u - 0.5;
    const [a, f] = [Math.floor(p), p - Math.floor(p)];
    return sum + (share[i]! / 12) * ((a >= edge ? 1 : 0) * (1 - f) + (a + 1 >= edge ? 1 : 0) * f);
  }, 0);
};

test("a shadow's edge rises evenly across its five texels, with no step", () => {
  let last = 0;
  for (let x = 2; x <= 18; x += 0.05) {
    const v = past(x, 10);
    assert.ok(v >= last - 1e-9 && v - last < 0.03, `${x}: ${last} to ${v}`);
    last = v;
  }
  assert.equal(past(2, 10), 0);
  assert.ok(Math.abs(last - 1) < 1e-9);
});
