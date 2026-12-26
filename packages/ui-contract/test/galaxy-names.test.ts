// Galaxies named (GZM1): what each is called, how a name is given and taken back, and that naming one reads no sky again.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { editedAt, redoEdit, undoEdit } from "../src/edit.ts";
import { Session } from "../src/session.ts";
import { gmSeat, tableSeat } from "../src/seat.ts";
import { cellHalo, cellName } from "../src/galaxy.ts";
import { COMMON_NAME, canNameGalaxy, galaxyLabel, isGalaxy, nameGalaxy } from "../src/galaxy-names.ts";
import { nodeKernel } from "./node-kernel.ts";
import { plainWorkspace } from "./workspace.ts";

const HOME = "u:k/cell:0.2.-2/halo:4";
const OTHER = "u:k/cell:1.0.0/halo:7";

test("a galaxy goes by its given name, else Our galaxy for home, else its catalogue number", () => {
  assert.equal(galaxyLabel(HOME, {}, HOME), "Our galaxy");
  assert.equal(galaxyLabel(HOME), "Halo 4, cell 0.2.-2");
  assert.equal(galaxyLabel(`${HOME}/prog:3`), "Satellite 3");
  // The ones every universe has go by the catalogue's own name for them.
  const ours = "u:k/cell:0.0.0/halo:milky-way";
  assert.equal(galaxyLabel(ours, {}, ours), "Milky Way");
  assert.equal(galaxyLabel(`${ours}/prog:gaia-enceladus`), "Gaia Enceladus");
  assert.equal(galaxyLabel(`${ours}/prog:b12-0`), "Satellite b12-0");
  assert.deepEqual(cellHalo(ours), { cell: [0, 0, 0], halo: "halo:milky-way", key: "milky-way" });
  assert.equal(galaxyLabel(HOME, { [HOME]: "The Long River" }, HOME), "The Long River");
  assert.ok(isGalaxy(OTHER) && isGalaxy(`${HOME}/prog:3`) && !isGalaxy("u:k/sys:5/body:3"));
});

test("a cell goes by the name of the galaxy it is named after", () => {
  assert.equal(cellName([1, 0, 0], OTHER, [0, 2, -2], { [OTHER]: "Ember" }, HOME), "Ember neighbourhood");
  assert.equal(cellName([0, 2, -2], OTHER, [0, 2, -2], { [HOME]: "The Long River" }, HOME), "The Long River neighbourhood");
  assert.equal(cellName([0, 2, -2], OTHER, [0, 2, -2], {}, HOME), "Milky Way neighbourhood");
});

test("a galaxy is named only where a change is the campaign's", () => {
  const gm = { seat: gmSeat() };
  assert.ok(canNameGalaxy(gm, { mode: "edit", branch: null }));
  assert.ok(!canNameGalaxy(gm, { mode: "view", branch: null }));
  assert.ok(!canNameGalaxy(gm, { mode: "edit", branch: { id: "b" } as never }));
  assert.ok(!canNameGalaxy({ seat: tableSeat() }, { mode: "edit", branch: null }));
});

test("named, undone and put back through the kernel, and the sky is read once", async () => {
  const packs = ["base-physics", "base-time", "base-sol"].map((p) => JSON.parse(readFileSync(new URL(`../../../packs/${p}/pack.json`, import.meta.url), "utf8")));
  const k = nodeKernel();
  try {
    let skies = 0;
    const raw = k.client.callRaw.bind(k.client);
    // The sky is seconds of work and not what is tested: one galaxy stands for it.
    k.client.callRaw = async (req: string) =>
      (JSON.parse(req) as { op: string }).op === "sky_from_here" ? (skies++, JSON.stringify({ type: "sky", sky: { galaxies: [{ address: OTHER, dir: [1, 0, 0], distance_mpc: 3 }] } })) : raw(req);
    const s = await Session.open(k.client, gmSeat(), { id: "k", seed: "k" }, packs);
    const ws = plainWorkspace();
    assert.ok((await s.nearby()).ok);
    assert.equal(await nameGalaxy(s, ws, OTHER, " Ember ", {}), null);
    assert.deepEqual(await s.galaxyNames(), { [OTHER]: "Ember" });
    assert.equal(ws.undo[0]!.field, COMMON_NAME);
    assert.equal(ws.undo[0]!.after.display, "Ember");
    assert.ok((await s.nearby()).ok);
    // Undone and done again as any edit is.
    await undoEdit(s, ws);
    assert.deepEqual(await s.galaxyNames(), {});
    await redoEdit(s, ws);
    assert.deepEqual(await s.galaxyNames(), { [OTHER]: "Ember" });
    // Emptied, the catalogue name is back.
    assert.equal(await nameGalaxy(s, ws, OTHER, "", { [OTHER]: "Ember" }), null);
    assert.equal(ws.undo.at(-1)!.after.display, "Halo 7, cell 1.0.0");
    assert.deepEqual(await s.galaxyNames(), {});
    // Text the kernel will not keep says why.
    assert.match((await nameGalaxy(s, ws, OTHER, "bad\u202ename", {}))!, /\w/);
    assert.ok((await s.nearby()).ok);
    assert.equal(skies, 1, "a name changes no sky");
    // Anything else might: it is read again.
    const w = await s.send({ kind: "set_value", address: "u:k/sys:5/body:1", field: "body.mass", value: 1e24, at_yr: editedAt(ws) });
    assert.equal(w.status, "applied", JSON.stringify(w));
    assert.ok((await s.nearby()).ok);
    assert.equal(skies, 2);
  } finally {
    await k.close();
  }
});
