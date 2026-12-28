// The ships on a postcard (card-ships.ts): kept from one universe, put in another, and there they stand as they did.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { orbitSet, putConstructs } from "../src/by-hand.ts";
import { layShips, missingWords, piecesAbout, shipsForCard, shipsOnCardFrom } from "../src/card-ships.ts";
import type { Json } from "../src/json.ts";
import { gmSeat } from "../src/seat.ts";
import { Session } from "../src/session.ts";
import { nodeKernel } from "./node-kernel.ts";
import { plainWorkspace } from "./workspace.ts";

const pack = (p: string) => JSON.parse(readFileSync(new URL(`../../../${p}/pack.json`, import.meta.url), "utf8")) as never;
const BASE = ["packs/base-physics", "packs/base-time", "packs/base-reference"].map(pack);
const FAN = pack("store-packs/hail-mary");

test("the piece in force goes with its neighbours, so a burn between two is there", () => {
  const p = [0, 10, 20, 30].map((from_s) => ({ from_s }));
  assert.deepEqual(piecesAbout(p, 25), [{ from_s: 10 }, { from_s: 20 }, { from_s: 30 }]);
  assert.deepEqual(piecesAbout(p, 5), [{ from_s: 0 }, { from_s: 10 }]);
});

test("a ship that does not read is left off; words for the GM never go", () => {
  const s = { id: "@ship:0", name: "Far", facts: [{ field: "construct.design", value: { design: "x" } }, { field: "gm.note", value: "it is a trap" }], pieces: [] };
  assert.deepEqual(shipsOnCardFrom({ at_s: 5, list: [s, { id: "nope" }] }), { at_s: 5, list: [{ ...s, facts: [s.facts[0]] }] });
  assert.equal(shipsOnCardFrom({ at_s: 5.5, list: [s] }), null);
  assert.equal(shipsOnCardFrom({ at_s: 5, list: [{ ...s, pieces: [{ why: "x".repeat(300_000) }] }] }), null);
});

test("ships whose design is not here are named, with the pack to add", () => {
  assert.equal(missingWords([]), null);
  assert.equal(missingWords([{ name: "Hail Mary", design: "fan.hail-mary.hail-mary" }]), "Hail Mary is not shown: this campaign has no design for it. Add the pack fan.hail-mary to see it.");
});

/** A star and one world, set by hand. */
const world = (system: string) =>
  ([["", "name", "Star"], ["", "body.mass", 1.99e30], ["", "body.radius", 6.96e8], ["", "star.effective_temperature", 5772], ["", "star.luminosity", 3.8e26], ["", "system.age", 1.4e17], ["/body:w", "name", "World"], ["/body:w", "body.mass", 5.97e24], ["/body:w", "body.radius", 6.371e6], ["/body:w", "orbit.semi_major_axis", 1.496e11], ["/body:w", "orbit.eccentricity", 0]] as const).map(([a, field, value]) => ({ address: system + a, field, value: value as Json }));

test("a set in orbit keeps the distances it says, and moves along as one where a berth is in use", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, [...BASE, FAN]);
    const here = "u:kestrel/sys:t";
    assert.equal((await s.send({ kind: "set_values", edits: world(here), at_yr: 0, evidence: "authored" })).status, "applied");
    const at = { around: "world" as const, world: `${here}/body:w`, label: "World", radius_m: 6.4e6, height_km: 1500, angle_deg: 0 };
    const ship = (d: string, name: string) => ({ from: { design: { id: `fan.hail-mary.${d}`, kind: "ship", label: d } }, name });
    const first = await putConstructs(s, plainWorkspace(), { ...ship("beetle", "There first"), at: [at], since_present_s: 0 });
    assert.ok(first.ok, JSON.stringify(first));
    const [a, b] = orbitSet([{ height_km: 1500, east_m: 0 }, { height_km: 1500, east_m: 450 }], at)!;
    const set = await putConstructs(s, plainWorkspace(), { name: "apart", set: [{ ...ship("hail-mary", "Hail Mary"), at: a! }, { ...ship("blip-a", "Blip-A"), at: b! }], since_present_s: 0 });
    assert.ok(set.ok, JSON.stringify(set));
    const now = await s.shipsAt({ at_s: 0, system: here });
    assert.ok(now.ok);
    const r = (n: string) => now.ships.ships.find((x) => x.name === n)!.near!.r_m;
    const gap = (p: string, q: string) => Math.hypot(...r(p).map((x, i) => x - r(q)[i]!));
    assert.ok(Math.abs(gap("Hail Mary", "Blip-A") - 450) < 1, `${gap("Hail Mary", "Blip-A")} m apart`);
    assert.ok(gap("There first", "Hail Mary") > 2900, `${gap("There first", "Hail Mary")} m from the one there first`);
  } finally {
    await k.close();
  }
});

test("ships in orbit, one held by another, kept on a card and opened in another universe, are where they were and stand as they did", async () => {
  const [k, l, m] = [nodeKernel(), nodeKernel(), nodeKernel()];
  try {
    const at = 5000;
    const home = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, [...BASE, FAN]);
    const [here, there] = ["u:kestrel/sys:t", "u:visit/sys:1"];
    assert.equal((await home.send({ kind: "set_values", edits: world(here), at_yr: 0, evidence: "authored" })).status, "applied");
    const ship = (d: string, i: number) => ({ from: { design: { id: `fan.hail-mary.${d}`, kind: "ship", label: d } }, name: d, at: { around: "world" as const, world: `${here}/body:w`, label: "World", radius_m: 6.371e6, height_km: 900, angle_deg: i * 0.05 } });
    const put = await putConstructs(home, plainWorkspace(), { name: "met", set: [ship("hail-mary", 0), ship("blip-a", 1)], since_present_s: 1000 });
    assert.ok(put.ok, JSON.stringify(put));
    const facts = [
      { address: put.made[0]!, field: "construct.state", value: { state: "turning" } as Json },
      { address: put.made[1]!, field: "construct.heading", value: { of: "sky", x: [0, 1, 0], y: [-1, 0, 0] } as Json },
    ];
    assert.equal((await home.send({ kind: "set_values", edits: facts, at_yr: 0, evidence: "authored" })).status, "applied");
    // A third is held by the first, at a berth on her.
    const beetle = await putConstructs(home, plainWorkspace(), { name: "John", set: [{ ...ship("beetle", 2), name: "John" }], since_present_s: 1000 });
    assert.ok(beetle.ok, JSON.stringify(beetle));
    const held = await home.attachCraft({ address: beetle.made[0]!, on: put.made[0]!, place: "outside", berth: { at_m: [0, 0, 40], x: [1, 0, 0], y: [0, 1, 0], out: [0, 0, 1] }, system: here, at_s: 2000 });
    assert.ok(held.ok, JSON.stringify(held));
    const kept = await shipsForCard(home, { system: here, at_s: at, worlds: new Map([[`${here}/body:w`, "@n1"]]), first: put.made[1]! });
    assert.ok(typeof kept !== "string" && kept.ships, JSON.stringify(kept));
    const text = JSON.stringify(kept.ships);
    assert.ok(!text.includes("u:kestrel"), `no address of the maker's is on the card: ${text}`);
    assert.ok(text.length < 4000, `light enough for a link: ${text.length} letters`);
    const read = shipsOnCardFrom(JSON.parse(text))!;
    assert.deepEqual(read, kept.ships);

    const visit = async (kernel: typeof l, packs: never[]) => {
      const v = await Session.open(kernel.client, gmSeat(), { id: "visit", seed: "v" }, packs);
      assert.equal((await v.send({ kind: "set_values", edits: world(there), at_yr: 0, evidence: "authored" })).status, "applied");
      const laid = await layShips(v, read, { system: there, worlds: new Map([["@n1", `${there}/body:w`]]), key: "fan.hail-mary.card-turning-together" });
      assert.ok(typeof laid !== "string", String(laid));
      return { v, laid };
    };
    const { v, laid } = await visit(l, [...BASE, FAN]);
    assert.deepEqual(laid.missing, []);
    const [a, b] = await Promise.all([home.shipsAt({ at_s: at, system: here }), v.shipsAt({ at_s: at, system: there })]);
    assert.ok(a.ok && b.ok);
    assert.equal(b.ships.ships.length, 3);
    for (const s of a.ships.ships) {
      const t = b.ships.ships.find((x) => x.construct === laid.at.get(kept.names.get(s.construct)!))!;
      assert.ok(t, `${s.name} is there`);
      assert.equal(t.name, s.name);
      assert.deepEqual(t.heading, s.heading);
      assert.deepEqual(t.held?.berth, s.held?.berth);
      assert.equal(t.held?.on, s.held && laid.at.get(kept.names.get(s.held.on)!));
      for (const i of [0, 1, 2]) assert.ok(Math.abs(t.near!.r_m[i]! - s.near!.r_m[i]!) < 1, `${s.name} within a metre: ${t.near!.r_m} and ${s.near!.r_m}`);
    }
    // Without the pack they were drawn from, each is named.
    const bare = await visit(m, BASE);
    assert.deepEqual(bare.laid.missing.map((x) => x.design).sort(), ["fan.hail-mary.beetle", "fan.hail-mary.blip-a", "fan.hail-mary.hail-mary"]);
  } finally {
    await Promise.all([k.close(), l.close(), m.close()]);
  }
});
