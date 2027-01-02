import test from "node:test";
import assert from "node:assert/strict";
import { AIR_FILM_S, airFilm, heightOn, type AirWay } from "../src/air-way.ts";

const way: AirWay["path"] = [[0, 0, 120_000], [600, 0.6, 60_000], [700, 0.7, 20_000], [4000, 1, 10_000]];

test("a dive's height is read along its way, and holds at both ends", () => {
  assert.equal(heightOn(way, -5), 120_000);
  assert.equal(heightOn(way, 300), 90_000);
  assert.equal(heightOn(way, 9999), 10_000);
});

test("the film starts where there is air to see, runs to the end, and says how fast it goes", () => {
  const f = airFilm(way, 90_000)!;
  assert.ok(Math.abs(f.at(0) - 300) < 1e-6);
  assert.ok(Math.abs(f.at(1) - 4000) < 1e-6);
  let was = -1;
  let took = 0;
  for (let i = 0; i < 400; i++) {
    const t = f.at((i + 0.5) / 400);
    assert.ok(t > was, "it never goes back");
    was = t;
    took += f.rate((i + 0.5) / 400) * (AIR_FILM_S / 400);
  }
  // Its speeds add up to the time it was really flown in.
  assert.ok(Math.abs(took - 3700) < 40, `${took}`);
  assert.equal(airFilm(way, 5000), null);
});

test("a climb starts at the bottom", () => {
  const up = airFilm([[0, 0, 10_000], [100, 0.1, 40_000], [300, 1, 100_000]], 70_000)!;
  assert.equal(up.at(0), 0);
  assert.ok(Math.abs(up.at(1) - 200) < 1e-6);
});
