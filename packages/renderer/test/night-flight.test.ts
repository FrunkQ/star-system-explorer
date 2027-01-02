// A craft on its way in by night: the glowing air round it has no hard rim, and its crew fly with the cabin lights down.
import assert from "node:assert/strict";
import { test } from "node:test";
import { cabinNits, CABIN_NIGHT_NITS, ROOM_NITS } from "../src/lit-rooms.ts";
import { SHEATH_SEEN } from "../src/landing-film.ts";
import { throughAir } from "../src/streaming.ts";

/** Over the disc, a ring at a time: `c` is the slant's cosine, so a ring's share is 2c dc. */
const overDisc = (f: (c: number) => number) => Array.from({ length: 4000 }, (_, i) => (i + 0.5) / 4000).reduce((s, c) => s + (2 * c * f(c)) / 4000, 0);

test("glowing air round a craft fades out at its rim, and gives as much light as the thin shell it was drawn as", () => {
  assert.ok(throughAir(0) === 0 && throughAir(Math.sqrt(2 * 0.001)) < 0.03, "nothing at the rim");
  const most = Math.max(...Array.from({ length: 101 }, (_, i) => throughAir(i / 100)));
  assert.ok(most > 0.6 && most < 1 && throughAir(1) < most / 2, `${most}: most inside the rim, and seen through face on`);
  const shell = overDisc((c) => 1 - 0.75 * c);
  assert.ok(Math.abs(shell - SHEATH_SEEN) < 0.001);
  assert.ok(Math.abs(overDisc(throughAir) - shell) < 0.002);
});

test("a cabin is lit like an office by day and like its instruments by night, with no jump at dusk", () => {
  assert.equal(cabinNits(0.5), ROOM_NITS);
  assert.equal(cabinNits(-0.5), CABIN_NIGHT_NITS);
  for (let z = -0.2; z < 0.2; z += 0.01) assert.ok(cabinNits(z + 0.01) >= cabinNits(z) && cabinNits(z + 0.01) < 1.4 * cabinNits(z));
});
