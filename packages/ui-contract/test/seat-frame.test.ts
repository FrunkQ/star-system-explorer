// The one frame on a player's screen (track UF5): which part is the picture, which level it is at, what the read-only
// level line may name, and which places the dial opens.
import { test } from "node:test";
import assert from "node:assert/strict";
import { pictureOf, seatLevel, seatLevelLine, seatPlaces, type Shown } from "../src/index.ts";

const shown = (s: object) => ({ scope: "u:kestrel/sys:1", title: "Kestrel", ...s }) as unknown as Shown;

test("one part that fills a box, in a grid or a stack, is the picture; anything else is an arrangement", () => {
  assert.equal(pictureOf("grid", [false, true, false]), 1);
  assert.equal(pictureOf("stack", [true, false]), 0);
  assert.equal(pictureOf("grid", [true, true, false]), null, "two pictures: the GM's arrangement stands");
  assert.equal(pictureOf("grid", [false, false]), null, "cards only");
  assert.equal(pictureOf("page", [true]), null, "a report reads down the page");
  assert.equal(pictureOf("flow", [true]), null);
});

test("the level a player's screen is at follows what was sent", () => {
  assert.equal(seatLevel(null), "system");
  assert.equal(seatLevel({ off: true } as unknown as Shown), "system");
  assert.equal(seatLevel(shown({})), "system");
  assert.equal(seatLevel(shown({ scale: "web" })), "filament");
  assert.equal(seatLevel(shown({ scale: "cluster" })), "nearby");
  assert.equal(seatLevel(shown({ scale: "galaxy" })), "galaxy");
  assert.equal(seatLevel(shown({ scale: "world" })), "world");
  assert.equal(seatLevel(shown({ scale: "galaxy", instrument: "sse.workspace.gm.your-systems" })), "local");
  assert.equal(seatLevel(shown({ scale: "a scale of a later version" })), "system");
});

test("the level line names only what the seat knows, and marks one level", () => {
  const line = seatLevelLine("world", { system: "Kestrel", world: "" });
  assert.equal(line.length, 8);
  assert.deepEqual(line.filter((c) => c.current).map((c) => c.level), ["world"]);
  assert.deepEqual(line.filter((c) => c.name !== null).map((c) => c.name), ["Kestrel"], "an unknown world stays unnamed");
});

test("the dial fills the frame's places one by one", () => {
  assert.deepEqual(seatPlaces("watch"), { rail: false, chips: false });
  assert.deepEqual(seatPlaces("look"), { rail: true, chips: false });
  assert.deepEqual(seatPlaces("adjust"), { rail: true, chips: true });
});
