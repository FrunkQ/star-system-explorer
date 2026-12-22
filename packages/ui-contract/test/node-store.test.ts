// UR3, the one node store: a second ask for the same node reads nothing; a write the node rests on reads it again and
// one it does not rest on leaves it kept; a person's ask never waits for one read ahead that has not begun.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../src/session.ts";
import { gmSeat } from "../src/seat.ts";
import { NodeStore, nodeKey, weigh } from "../src/node-store.ts";
import { nodeKernel } from "./node-kernel.ts";

const packs = ["base-physics", "base-time", "base-sol"].map((p) => JSON.parse(readFileSync(new URL(`../../../packs/${p}/pack.json`, import.meta.url), "utf8")));

test("a node's key does not mind the order of the ask, and its weight is near its size", () => {
  assert.equal(nodeKey("web_slice", { n: 48, extent_mpc: 200 }), nodeKey("web_slice", { extent_mpc: 200, n: 48, t_gyr: undefined }));
  assert.notEqual(nodeKey("web_slice", { n: 48 }), nodeKey("web_slice", { n: 64 }));
  const w = weigh({ density: new Array(48 ** 3).fill(1.5) });
  assert.ok(w > 8 * 48 ** 3 && w < 9 * 48 ** 3, `${w}`);
});

test("a person's ask passes a read ahead still waiting, which then takes its answer", async () => {
  const s = new NodeStore();
  let turn!: () => void;
  const asked: string[] = [];
  const ask = (who: string) => async () => (asked.push(who), { ok: true, who });
  const ahead = s.ahead("k", "1", ask("ahead"), async (t) => (await new Promise<void>((r) => (turn = r)), t()));
  assert.equal((await s.read("k", "1", ask("person"))).who, "person");
  turn();
  assert.equal((await ahead).who, "person");
  assert.deepEqual(asked, ["person"], "read once");
  assert.equal((await s.ahead("k", "2", ask("again"), (t) => t())).who, "again", "a new stamp reads again");
  assert.equal(s.kept("k", "1"), undefined);
});

test("the session keeps each level's reads under the state they rest on", async () => {
  const k = nodeKernel();
  try {
    const sent: string[] = [];
    const raw = k.client.callRaw.bind(k.client);
    k.client.callRaw = async (req: string) => (sent.push((JSON.parse(req) as { op: string }).op), raw(req));
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, packs);
    const count = (op: string) => sent.filter((o) => o === op).length;
    const web = { centre: [0, 0, 0] as [number, number, number], extent_mpc: 50, n: 16 };
    const h = await s.homeGalaxy();
    assert.ok(h.ok);
    await Promise.all([s.webSlice(web), s.webSlice({ ...web })]);
    const first = await s.galaxyChart({ halo: "home" });
    const second = await s.galaxyChart({ halo: "home" });
    assert.ok(first.ok && second.ok && first.chart.light && second.chart.light === first.chart.light, "one light node, shared");
    const plain = await s.galaxyChart({ halo: "home" }, { light: false });
    assert.ok(plain.ok && plain.chart.light === null, "a chart asked for without its light has none");
    assert.deepEqual(["web_slice", "home_galaxy", "galaxy_chart", "scene_node"].map(count), [1, 1, 1, 1]);
    // A new home: the galaxy is read again, the web (which rests on the seed and the packs alone) is not.
    const cell = await s.haloCell({ cell: [...h.home.cell], min_mass_msun: 1e11 });
    assert.ok(cell.ok);
    const other = cell.cell.haloes.find((x) => x.address !== h.home.halo)!;
    const made = await s.setHome(other.address);
    assert.ok(made.ok, JSON.stringify(made));
    const moved = await s.homeGalaxy();
    assert.ok(moved.ok && moved.home.halo === other.address, "never the old home");
    await Promise.all([s.webSlice(web), s.galaxyChart({ halo: "home" })]);
    assert.deepEqual(["web_slice", "home_galaxy", "galaxy_chart"].map(count), [1, 2, 2]);
  } finally {
    await k.close();
  }
});
