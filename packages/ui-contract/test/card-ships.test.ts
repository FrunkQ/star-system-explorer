// The ships on a postcard (card-ships.ts): kept from one universe, put in another, and there they stand as they did.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { orbitSet, putConstructs } from "../src/by-hand.ts";
import { layShips, missingWords, piecesAbout, shipsForCard, shipsOnCardFrom } from "../src/card-ships.ts";
import type { Json } from "../src/json.ts";
import { constant } from "../src/sheet.ts";
import { gmSeat } from "../src/seat.ts";
import { Session } from "../src/session.ts";
import { nodeKernel } from "./node-kernel.ts";
import { plainWorkspace } from "./workspace.ts";

const pack = (p: string) => JSON.parse(readFileSync(new URL(`../../../${p}/pack.json`, import.meta.url), "utf8")) as never;
const BASE = ["packs/base-physics", "packs/base-time", "packs/base-reference"].map(pack);
const NAV = pack("packs/base-nav");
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

test("two let go of each other between the stars go on a card together, and stand as far apart where it is opened", async () => {
  const [k, l] = [nodeKernel(), nodeKernel()];
  try {
    const home = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, [...BASE, NAV, FAN]);
    const [here, there] = ["u:kestrel/sys:t", "u:visit/sys:1"];
    assert.equal((await home.send({ kind: "set_values", edits: world(here), at_yr: 0, evidence: "authored" })).status, "applied");
    const at = { around: "world" as const, world: `${here}/body:w`, label: "World", radius_m: 6.371e6, height_km: 900, angle_deg: 0 };
    const ship = (d: string, name: string) => ({ from: { design: { id: `fan.hail-mary.${d}`, kind: "ship", label: d } }, name, at });
    const put = await putConstructs(home, plainWorkspace(), { name: "met", set: [ship("hail-mary", "Hail Mary"), ship("beetle", "John")], since_present_s: 1000 });
    assert.ok(put.ok, JSON.stringify(put));
    const [mary, john] = put.made as [string, string];
    const berth = { at_m: [0, 0, 40], x: [1, 0, 0], y: [0, 1, 0], out: [0, 0, 1] } as const;
    const held = await home.attachCraft({ address: john, on: mary, place: "outside", berth: berth as never, heading: { of: "sky", x: [0, 1, 0], y: [0, 0, 1] } as never, system: here, at_s: 2000 });
    assert.ok(held.ok, JSON.stringify(held));
    // Two parsecs out at nine tenths of light's speed.
    const piece = { from_s: 3000, mark: "authored", state: { kind: "adrift", at_pc: [1, 2, 3], v_km_s: [0, 2.7e5, 0], epoch_s: 3000, from: `${here}`, to: "u:kestrel/sys:far" } };
    assert.ok((await home.logFlight({ construct: mary, at_s: 3000, piece: piece as Json })).ok);
    const off = await home.detachCraft({ address: john, push_m_s: 0.5, system: here, at_s: 4000 });
    assert.ok(off.ok, JSON.stringify(off));
    const at_s = 4100;
    const kept = await shipsForCard(home, { system: here, at_s, worlds: new Map([[here, "@n0"]]), first: john });
    assert.ok(typeof kept !== "string" && kept.ships, JSON.stringify(kept));
    assert.deepEqual(kept.ships.list.map((x) => x.name).sort(), ["Hail Mary", "John"]);
    const text = JSON.stringify(kept.ships);
    assert.ok(!text.includes("u:kestrel"), `no address of the maker's is on the card: ${text}`);
    const v = await Session.open(l.client, gmSeat(), { id: "visit", seed: "v" }, [...BASE, NAV, FAN]);
    assert.equal((await v.send({ kind: "set_values", edits: world(there), at_yr: 0, evidence: "authored" })).status, "applied");
    const laid = await layShips(v, shipsOnCardFrom(JSON.parse(text))!, { system: there, worlds: new Map([["@n0", there]]), key: "fan.hail-mary.card-The beetles, and how they go home again" });
    // A pack's card has dots and more in its id, and an address does not: each still gets its own.
    assert.ok(typeof laid !== "string", String(laid));
    assert.equal(new Set(laid.at.values()).size, 2);
    const gap = async (s: Session, system: string, a: string, b: string) => {
      const r = await s.shipsAt({ at_s, system });
      assert.ok(r.ok);
      const [p, q] = [a, b].map((id) => r.ships.elsewhere.find((x) => x.construct === id)?.near);
      assert.ok(p && q && p.with === q.with, JSON.stringify(r.ships.elsewhere));
      // It was held until it was let go, and a picture draws one that is held at its berth, wherever it says it is.
      assert.ok(r.ships.elsewhere.every((x) => !x.held), JSON.stringify(r.ships.elsewhere));
      return Math.hypot(...p.r_m.map((x, i) => x - q.r_m[i]!));
    };
    const slow = 1 / Math.sqrt(1 - (2.7e8 / constant("c")) ** 2);
    const one = await gap(home, here, mary, john);
    assert.ok(Math.abs(one - (40 + (0.5 * 100) / slow)) < 0.01, `${one} m apart`);
    const two = await gap(v, there, laid.at.get(kept.names.get(mary)!)!, laid.at.get(kept.names.get(john)!)!);
    assert.ok(Math.abs(one - two) < 1e-6, `${one} m and ${two} m`);
    // A card of a moment before that has it held still, whatever has become of it since.
    const before = await shipsForCard(home, { system: here, at_s: 3500, worlds: new Map([[here, "@n0"]]), first: mary });
    assert.ok(typeof before !== "string" && before.ships, JSON.stringify(before));
    assert.equal(before.ships.list.find((x) => x.name === "John")?.facts.find((f) => f.field === "mount.on")?.value, before.names.get(mary));
    // Off on a voyage of its own: the leg goes, and what it calls the stars at its ends stays.
    const leg = { from: here, to: "u:kestrel/sys:far", means: "flight", words: "Fly 3 pc from Hidden Star to Far Star", from_pc: [1, 2, 3], to_pc: [1, 5, 3], distance_pc: 3, peak_beta: 0.95, coast: true, leaves: { v_km_s: [0, 2.7e5, 0], accel_m_s2: 12 } };
    assert.ok((await home.logFlight({ construct: john, at_s: 4200, piece: { from_s: 4200, to_s: 4.2e8, mark: "planned", state: { kind: "between_stars", leg } } as Json })).ok);
    const away = await shipsForCard(home, { system: here, at_s: 4300, worlds: new Map([[here, "@n0"]]), first: john });
    assert.ok(typeof away !== "string" && away.ships, JSON.stringify(away));
    const sent = JSON.stringify(away.ships);
    assert.ok(sent.includes('"peak_beta":0.95') && !/u:kestrel|Hidden Star|Far Star/.test(sent), sent);
  } finally {
    await Promise.all([k.close(), l.close()]);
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

test("two met in orbit round a star go on a card together, name no address, and stand as far apart where it is opened", async () => {
  const [k, l] = [nodeKernel(), nodeKernel()];
  try {
    const home = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, [...BASE, NAV, FAN]);
    const [here, there] = ["u:kestrel/sys:t", "u:visit/sys:1"];
    assert.equal((await home.send({ kind: "set_values", edits: world(here), at_yr: 0, evidence: "authored" })).status, "applied");
    const [a, b] = orbitSet([{ height_km: 1500, east_m: 0 }, { height_km: 1500, east_m: 450 }], { around: "star", system: here, a_au: 0.8, angle_deg: 40 })!;
    const ship = (d: string, name: string) => ({ from: { design: { id: `fan.hail-mary.${d}`, kind: "ship", label: d } }, name });
    const put = await putConstructs(home, plainWorkspace(), { name: "met", set: [{ ...ship("hail-mary", "Hail Mary"), at: a! }, { ...ship("blip-a", "Blip-A"), at: b! }], since_present_s: 1000 });
    assert.ok(put.ok, JSON.stringify(put));
    const other = await putConstructs(home, plainWorkspace(), { ...ship("beetle", "Far round"), at: [{ around: "star", system: here, a_au: 0.8, angle_deg: 200 }], since_present_s: 1000 });
    assert.ok(other.ok);
    // The app's own systems keep the star under the system, so its address is not the one the log says.
    const kept = await shipsForCard(home, { system: here, at_s: 5000, worlds: new Map([[`${here}/star:s`, "@n0"]]), first: put.made[0]! });
    assert.ok(typeof kept !== "string" && kept.ships, JSON.stringify(kept));
    assert.deepEqual(kept.ships.list.map((x) => x.name).sort(), ["Blip-A", "Hail Mary"], "the one across the orbit is not in the picture");
    const text = JSON.stringify(kept.ships);
    assert.ok(!text.includes("u:kestrel"), text);
    const v = await Session.open(l.client, gmSeat(), { id: "visit", seed: "v" }, [...BASE, NAV, FAN]);
    assert.equal((await v.send({ kind: "set_values", edits: world(there), at_yr: 0, evidence: "authored" })).status, "applied");
    const laid = await layShips(v, shipsOnCardFrom(JSON.parse(text))!, { system: there, worlds: new Map([["@n0", `${there}/star:s`]]), key: "card" });
    assert.ok(typeof laid !== "string", String(laid));
    const now = await v.shipsAt({ at_s: 5000, system: there });
    assert.ok(now.ok && now.ships.ships.length === 2 && now.ships.ships.every((x) => x.near), JSON.stringify(now));
    const [p, q] = now.ships.ships.map((x) => x.near!.r_m);
    const gap = Math.hypot(...p!.map((x, i) => x - q![i]!));
    assert.ok(Math.abs(gap - 450) < 1, `${gap} m`);
  } finally {
    await k.close();
    await l.close();
  }
});
