// The blueprint's sizes: its lettering has room on its walls at any size of build, and large builds are as they were.
import { test } from "node:test";
import assert from "node:assert/strict";
import { roomSizes } from "../src/blueprint-room.ts";

/** A line of the drawing's lettering, metres: IBM Plex Mono is 0.6 of its size wide, and `textPlane` sets 64 px letters on 90 px. */
const width = (chars: number, h: number) => chars * 0.6 * (64 / 90) * h;

test("the lettering fits the walls, from a probe in the hand to a ship of half a kilometre", () => {
  for (const len of [0.1, 0.5, 2, 5, 9.9, 10, 47, 500]) {
    const across = len * 0.36;
    const r = roomSizes(len, across, across);
    const [side, end] = [len + 2 * r.pad, 2 * r.half];
    assert.ok(width("SIDE · 100.0 m long · 100.0 m high".length, r.letter) < side, `${len} m: the side drawing's title`);
    assert.ok(width("FRONT · 100.0 m across".length, r.letter) < end, `${len} m: the end wall's title`);
    assert.ok(r.letter * 1.2 * 5 < end / 2, `${len} m: the notes keep to their half of the floor`);
  }
});

test("a build ten metres long or more is drawn as it was", () => {
  assert.deepEqual(roomSizes(10, 4, 3), { pad: 2, half: 4.2, letter: 0.6, off: 1 });
  assert.deepEqual(roomSizes(100, 20, 30), { pad: 20, half: 37, letter: 3.5999999999999996, off: 1 });
});
