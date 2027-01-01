// What a lifter carries under her deck (GV6): what fits, where it hangs, how it is let down and how she leaves.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bellyShip, builtModel, builtPoint, fitsUnder, gone, hangs_m, leavingAt, letDown, LEAVES_S, LET_DOWN_S, slingRoom, slungStand } from "../src/index.ts";

const pack = JSON.parse(readFileSync(new URL("../../../packs/base-parts/pack.json", import.meta.url), "utf8"));
const { designs, palette } = pack.provides.other;
const design = (id: string) => designs.find((d: { id: string }) => d.id === id);
const shipOf = (id: string) => bellyShip(design(id).made.build, design(id).states, palette)!;
const lifter = design("fulmar");
const ship = shipOf("fulmar");
const room = slingRoom(ship, lifter.lander.carries_kg)!;
const vehicle = (id: string) => builtModel(design(id).made.build, palette, {}, 12)!;
const mass = (id: string) => 1000 * design(id).made.build.parts.reduce((t: number, p: { part: string }) => t + (palette.parts.find((x: { id: string }) => x.id === p.part).figures.mass_t?.v ?? 0), 0);
const size = (id: string) => vehicle(id).bounds[1][2] - vehicle(id).bounds[0][2];

test("only a lander that says it carries something has room under it", () => {
  assert.ok(room.high_m > 3.5 && room.high_m < 5, `${room.high_m} m high`);
  assert.ok(room.wide_m > 4, `${room.wide_m} m wide`);
  assert.equal(slingRoom(shipOf("kittiwake"), design("kittiwake").lander.carries_kg), null);
  assert.equal(slingRoom(undefined, 8000), null);
});

test("the trucks fit between her legs; what is too tall, too wide or too heavy is refused in words", () => {
  for (const id of ["ox", "camel", "otter", "hare"]) assert.deepEqual(fitsUnder(room, vehicle(id), mass(id)), { ok: true }, id);
  for (const [id, why] of [["walrus", /tall/], ["tortoise", /wide|heavy/], ["rhino", /tall|heavy|wide/]] as const) {
    const r = fitsUnder(room, vehicle(id), mass(id));
    assert.ok(!r.ok && why.test(r.why), `${id}: ${JSON.stringify(r)}`);
  }
});

test("it hangs clear of the ground under her deck, touches none of her, and is let down onto its wheels", () => {
  for (const id of ["ox", "hare"]) {
    const m = vehicle(id);
    const off = hangs_m(room, m);
    assert.ok(off > 0.1 && off + size(id) < room.high_m, `${id} hangs ${off} m up`);
    const at = (d: number) => slungStand({ at: [10, 20, 5], heading: [1, 0, 0], up: [0, 0, 1] }, m, d);
    const low = (s: ReturnType<typeof at>) => builtPoint(s, m.bounds[0])[2];
    assert.ok(Math.abs(low(at(off)) - 5 - off) < 1e-9);
    assert.ok(Math.abs(low(at(0)) - 5) < 1e-9, "on the ground at the end");
    // Its middle is hers.
    const mid = builtPoint(at(0), [0, 1, 2].map((k) => (m.bounds[0][k]! + m.bounds[1][k]!) / 2));
    assert.ok(Math.hypot(mid[0] - 10, mid[1] - 20) < 1e-9);
  }
  assert.equal(letDown(0), 1);
  assert.equal(letDown(LET_DOWN_S), 0);
  for (let s = 0; s < LET_DOWN_S; s += 0.25) assert.ok(letDown(s + 0.25) < letDown(s));
});

test("a nose along her way and a top the way hers is, however she leans", () => {
  const s = slungStand({ at: [0, 0, 0], heading: [0.9, 0.1, 0.3], up: [-0.2, 0.1, 0.97] }, vehicle("ox"), 1);
  const dot = (a: readonly number[], b: readonly number[]) => a.reduce((t, x, k) => t + x * b[k]!, 0);
  for (const [i, j] of [[0, 1], [0, 2], [1, 2]] as const) assert.ok(Math.abs(dot(s.axes[i], s.axes[j])) < 1e-12);
  assert.ok(dot(s.axes[2], [-0.2, 0.1, 0.97]) > 0.99);
});

test("she leaves the way she came, and is gone after the last of it", () => {
  assert.equal(leavingAt(100, 0, 0), 100);
  assert.ok(leavingAt(100, 0, 10) < leavingAt(100, 0, 5));
  assert.equal(leavingAt(100, 90, 60), 90, "no further back than her film goes");
  assert.equal(gone(LEAVES_S), false);
  assert.equal(gone(LEAVES_S + 2), true);
});
