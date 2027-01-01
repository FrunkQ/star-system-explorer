// RF3: a ship's standing orders, read off its record and said in one line.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ordersOf, ordersWords } from "../src/orders.ts";

const rec = (kept: Record<string, unknown>) => ({ kept: Object.entries(kept).map(([kind, value]) => ({ kind, value })) }) as never;

test("orders read off the record, a bare place as a stop, and what it is doing in words", () => {
  const name = (a: string) => a.toUpperCase();
  const o = ordersOf(rec({ "orders.stops": ["mars", { to: "earth", do: "refuel", hold_days: 3 }, { to: "venus", do: "refuel_if_can" }, { nothing: 1 }], "orders.repeat": "loop", "orders.stops_made": 3 }), true);
  assert.deepEqual(o.stops, [{ to: "mars" }, { to: "earth", do: "refuel", hold_days: 3 }, { to: "venus", do: "refuel_if_can" }]);
  assert.equal(ordersWords(o, name), "Flying its round.");
  assert.equal(ordersWords({ ...o, loop: false }, name), "On its last orders, to VENUS.");
  assert.equal(ordersWords({ ...o, running: false }, name), "Its orders are not started.");
  const stuck = ordersOf(rec({ "orders.stops": ["mars"], "orders.stuck": "cannot refuel at Mars: the ship needs a scoop" }), true);
  assert.equal(ordersWords(stuck, name), "It is waiting: cannot refuel at Mars: the ship needs a scoop.");
  assert.match(ordersWords(ordersOf(rec({}), false), name), /no orders/);
});
