// The caves a world is known for (GU10d), as the app lists them and as a player may have them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cavesForPlayers, caveWords, landmarkOfCave, poisFromLandmarks, recordCaves } from "../src/index.ts";
import { CAVE } from "../../renderer/test/a-cave.ts";

const named = { ...CAVE, label: { id: "deepest-cave.1", address: "u:x/sys:y/body:z/mark:1", name: "Marn Abyss", notable: true } };

test("a record cave goes on the one list of places, under its own name", () => {
  const l = landmarkOfCave(named);
  assert.equal(l.name, "Marn Abyss");
  assert.equal(l.address, "u:x/sys:y/body:z/mark:1");
  assert.ok(poisFromLandmarks([l]).some((p) => JSON.stringify(p).includes("Marn Abyss")));
});

test("its words say how deep it is and how rare", () => {
  const w = caveWords(named);
  assert.match(w, /300 m down/);
  assert.match(w, /One of about 41,000 caves like it/);
  assert.doesNotMatch(caveWords({ ...named, one_in: 1 }), /One of about/);
});

test("players get the rock under their feet and no word of what it is", () => {
  const far = { ...named, parts: named.parts.map((p) => ({ ...p, points: p.points.map((q) => ({ ...q, x_m: q.x_m + 9000 })) })) };
  const [c, ...rest] = cavesForPlayers([named, far]);
  assert.equal(rest.length, 0, "only one near them");
  assert.equal(c!.parts.length, CAVE.parts.length);
  const told = { record: c!.record, name: c!.name, cause: c!.cause, one_in: c!.one_in, label: c!.label };
  assert.deepEqual(told, { record: "", name: "", cause: "", one_in: 0, label: undefined });
  assert.ok(!JSON.stringify(c).includes("Marn"));
});

test("a reply with no caves, or none at all, is no cave", () => {
  assert.deepEqual(recordCaves(null), []);
  assert.deepEqual(recordCaves({ caves: [{ parts: [] }] } as never), []);
});
