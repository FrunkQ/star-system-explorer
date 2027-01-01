// R4: a belt's or far cloud's bodies, and the comets it sends in. Nothing is on record until one is named; naming takes
// its mass out of its cloud, and one Undo gives it back.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../src/session.ts";
import { gmSeat } from "../src/seat.ts";
import { sceneFromResolved } from "../src/make.ts";
import { undoEdit } from "../src/edit.ts";
import { cometSubjects, nameSmallBody, notKept, writePass } from "../src/small-bodies.ts";
import { nodeKernel } from "./node-kernel.ts";
import { plainWorkspace } from "./workspace.ts";

const pack = (p: string) => JSON.parse(readFileSync(new URL(`../../../packs/${p}/pack.json`, import.meta.url), "utf8"));
const system = "u:kestrel/sys:40";

test("comets come by themselves, and one named is a body of its system until undone", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, ["base-physics", "base-time"].map(pack));
    assert.ok((await s.adopt({ formation: { seed: "cold harbour", system } })).ok);
    const scene = async () => {
      const r = await s.resolvedSystem(system);
      assert.ok(r.ok, JSON.stringify(r));
      return sceneFromResolved(r.result);
    };
    const near = async () => {
      const r = await s.cometsNear({ system, ahead_s: 100 * 31_557_600, most: 3 });
      assert.ok(r.ok, JSON.stringify(r));
      return r.near;
    };
    const hash = await s.stateHash();
    const [sc, n] = [await scene(), await near()];
    const loose = cometSubjects(n, sc);
    assert.ok(loose.length > 0, "a comet near or due within a century");
    assert.equal(await s.stateHash(), hash, "looking writes nothing");
    const shown = { ...sc, subjects: [...sc.subjects, ...loose] };
    assert.deepEqual(notKept(shown).map((x) => x.address), loose.map((x) => x.address));
    assert.ok(loose.every((c) => c.orbit && c.subtitle), "drawn on its path, and said where it came from");

    const ws = plainWorkspace();
    const it = n.comets.find((c) => c.address === loose[0]!.address)!;
    const held = async () => {
      const r = await s.beltMembers({ system, cloud: it.cloud, count: 1 });
      assert.ok(r.ok, JSON.stringify(r));
      return r.belt;
    };
    const before = await held();
    assert.equal(await nameSmallBody(s, ws, it.address, "  "), "A name needs some letters.");
    assert.equal(await nameSmallBody(s, ws, it.address, "Old Snowball"), null);
    const after = await held();
    assert.ok(after.taken_kg > before.taken_kg && after.left_kg < before.left_kg, "its mass left the cloud");
    assert.ok(Math.abs(after.taken_kg + after.left_kg - before.mass_kg) <= before.mass_kg * 1e-9, "and nothing was made or lost");
    const real = (await scene()).subjects.find((x) => x.address === it.address);
    assert.equal(real?.label, "Old Snowball");
    assert.ok(!real.not_kept);
    assert.ok(!cometSubjects(await near(), await scene()).some((c) => c.address === it.address), "not drawn twice");

    const u = await undoEdit(s, ws);
    assert.equal(u?.status, "applied", JSON.stringify(u));
    assert.equal((await held()).taken_kg, before.taken_kg, "undone: back in the cloud");
    assert.ok(!(await scene()).subjects.some((x) => x.address === it.address));

    // A star passing close not long ago sends many more, and can be changed.
    const often = (x: typeof n) => x.supplies.filter((y) => y.came === "new").reduce((a, y) => a + y.a_century, 0);
    assert.equal(await writePass(s, ws, system, { years: -1e6, ly: 0.02, km_s: 20, suns: 1 }, n.at_s, null), null);
    const shaken = await near();
    const mine = shaken.passes.find((p) => p.by_hand)!;
    assert.ok(mine && often(shaken) > often(n), `${often(n)} -> ${often(shaken)}`);
    assert.equal(await writePass(s, ws, system, { years: -1e6, ly: 20, km_s: 20, suns: 1 }, n.at_s, mine), null);
    assert.ok(often(await near()) < often(shaken), "moved far off, it does nothing");
  } finally {
    await k.close();
  }
});
