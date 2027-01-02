// R4: a belt's or far cloud's bodies, and the comets it sends in. Nothing is on record until one is named; naming takes
// its mass out of its cloud, and one Undo gives it back.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../src/session.ts";
import { gmSeat } from "../src/seat.ts";
import { sceneFromResolved } from "../src/make.ts";
import { undoEdit } from "../src/edit.ts";
import { cometSubjects, drawnSmall, findSmallBody, nameSmallBody, notKept, writePass } from "../src/small-bodies.ts";
import { DEFAULT_VIEW } from "../src/view-controls.ts";
import { withHudTick } from "../src/hud.ts";
import type { SceneSubject, SystemScene } from "../src/scene.ts";
import { nodeKernel } from "./node-kernel.ts";
import { plainWorkspace } from "./workspace.ts";

const pack = (p: string) => JSON.parse(readFileSync(new URL(`../../../packs/${p}/pack.json`, import.meta.url), "utf8"));
const system = "u:kestrel/sys:40";

test("comets come by themselves, and one named is a body of its system until undone", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, ["base-physics", "base-time"].map(pack));
    assert.ok((await s.adopt({ formation: { seed: "first light", system } })).ok);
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

test("a map leaves the small things out by its ticks, and opens with the named comets and the brightest", () => {
  const s = (address: string, more: Partial<SceneSubject>): SceneSubject => ({ address, kind: "planet", label: address, facts: [], stamps: [], tags: [], ...more });
  const scene = {
    subjects: [
      s("star", { kind: "star" }),
      s("world", {}),
      s("rings", { kind: "belt", ring: { inner_m: 1, outer_m: 2, tau: null, albedo: null } as SceneSubject["ring"] }),
      s("belt", { kind: "belt" }),
      s("rock", { small: "asteroid" }),
      s("named", { small: "comet" }),
      s("bright", { small: "comet", not_kept: {} }),
      s("faint", { small: "comet", not_kept: {}, quiet: true }),
    ],
  } as unknown as SystemScene;
  const seen = (c: typeof DEFAULT_VIEW, selected: string | null = null) => drawnSmall(scene, c, selected).subjects.map((x) => x.address);
  const [all, opens] = [scene.subjects.map((x) => x.address), seen(DEFAULT_VIEW)];
  assert.deepEqual(opens, all.filter((x) => x !== "faint"));
  for (const style of ["true", "wireframe", "3d"] as const) assert.deepEqual(seen({ ...DEFAULT_VIEW, style }), opens, style);
  assert.deepEqual(seen({ ...DEFAULT_VIEW, hud: false }), opens, "the HUD off moves none of them");
  assert.deepEqual(seen(DEFAULT_VIEW, "faint"), all, "what is chosen always shows");
  const every = withHudTick(DEFAULT_VIEW, "every-comet", true, true);
  assert.deepEqual(seen(every), all);
  assert.deepEqual(seen(withHudTick(every, "comets", false)), ["star", "world", "rings", "belt", "rock"]);
  assert.deepEqual(seen(withHudTick(DEFAULT_VIEW, "asteroids", false)), opens.filter((x) => x !== "rock"));
  assert.deepEqual(seen(withHudTick(DEFAULT_VIEW, "belts", false)), opens.filter((x) => x !== "belt"), "a world keeps its rings");
});

test("only one comet nobody has named is not quiet, and one found is real and hidden from the table", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, ["base-physics", "base-time"].map(pack));
    assert.ok((await s.adopt({ formation: { seed: "first light", system } })).ok);
    const r = await s.resolvedSystem(system);
    assert.ok(r.ok);
    const n = await s.cometsNear({ system, ahead_s: 100 * 31_557_600, most: 5 });
    assert.ok(n.ok);
    const loose = cometSubjects(n.near, sceneFromResolved(r.result));
    assert.ok(loose.length > 1 && loose.every((c) => c.small === "comet"));
    const of = (a: string) => n.near.comets.find((x) => x.address === a)!;
    const star = (c: { facts: Record<string, unknown> }) => c.facts["orbit.host"];
    const shows = loose.filter((c) => !c.quiet).map((c) => of(c.address));
    const awake = n.near.comets.filter((c) => c.here);
    assert.equal(shows.length, new Set(awake.map(star)).size, "one round each star that has any awake");
    assert.ok(shows.every((c) => c.here && awake.every((x) => star(x) !== star(c) || x.body!.activity!.gas_kg_s <= c.body!.activity!.gas_kg_s)));
    const ws = plainWorkspace();
    const at = loose[0]!.address;
    assert.equal(await findSmallBody(s, ws, at), null);
    const again = await s.resolvedSystem(system);
    assert.ok(again.ok);
    const real = sceneFromResolved(again.result).subjects.find((x) => x.address === at);
    assert.match(real!.label, /^Comet, /);
    assert.equal(real!.small, "comet");
    assert.equal((await undoEdit(s, ws))?.status, "applied");
  } finally {
    await k.close();
  }
});
