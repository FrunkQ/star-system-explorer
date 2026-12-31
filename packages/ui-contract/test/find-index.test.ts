// Find's list of the whole campaign (find-index.ts): every system's worlds, what flies and what stands on the ground, and
// the worlds in a pack nobody has opened. The kernel's own reads feed it; a player's list is built from a player's scene.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../src/session.ts";
import { gmSeat } from "../src/seat.ts";
import { putConstructs } from "../src/by-hand.ts";
import { packSystems } from "../src/sol.ts";
import { listedTitle } from "../src/make.ts";
import { findIndex, packWorlds, standBeside, type FoundSystem } from "../src/find-index.ts";
import type { PlayerScene } from "../src/player-scene.ts";
import { systemFromPlayer } from "../src/player-system.ts";
import { nodeKernel } from "./node-kernel.ts";
import { plainWorkspace } from "./workspace.ts";

const root = new URL("../../../", import.meta.url);
const text = (p: string) => readFileSync(new URL(p, root), "utf8");
const json = (p: string) => JSON.parse(text(p));
const line = (all: FoundSystem[], label: string) => {
  const i = all.flatMap((s) => s.items).filter((x) => x.label === label);
  assert.equal(i.length, 1, `${label} is listed once: ${JSON.stringify(i)}`);
  return i[0]!;
};

test("the whole campaign in two reads: worlds, craft where they are, and places, each once", async () => {
  const k = nodeKernel();
  try {
    const packs = [...["base-physics", "base-time", "base-nav", "base-sol"].map((n) => json(`packs/${n}/pack.json`)), json("packages/shell/src/documents/kestrel.player-data.pack.json")];
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, packs, k.scratch);
    const sol = "u:kestrel/sys:sol";
    assert.ok((await s.enterSheet({ system: sol, title: "The Solar System", pack: "sse.base-sol", id: "sol", apply: true })).ok);
    const v3 = await s.adopt({ import_v3: text("tests/fixtures/v3/synthetic-sol.json") });
    assert.ok(v3.ok);
    const mars = `${sol}/body:mars`;
    const from = { design: { id: "x", kind: "ship", label: "X" } };
    const ws = plainWorkspace();
    const put = async (name: string, at: object) => {
      const r = await putConstructs(s, ws, { from, name, at: [at as never], since_present_s: 0 });
      assert.ok(r.ok, JSON.stringify(r));
      return r;
    };
    await put("Heron", { around: "world", world: mars, radius_m: 3.39e6, height_km: 400, angle_deg: 0 });
    const base = await put("Base One", { around: "world", world: mars, ground: { lat_deg: 10, lon_deg: 20 } });
    const place = `${mars}/feature:@old-dam`;
    assert.equal((await s.send({ kind: "write", op: "make_thing", ask: { address: place, level: "place", facts: { "feature.kind": "site", "place.lat": 0.1, "place.lon": 0.2 }, known: "gm_only" } })).status, "applied");
    assert.equal((await s.send({ kind: "rename", address: place, layer: "common", text: "Old Dam", at_yr: 0 })).status, "applied");

    const listed = await s.listSystems();
    assert.ok(listed.ok);
    const systems = listed.systems.map((x) => ({ system: x.system, title: listedTitle(x) }));
    const read = async (at: string, audience?: string) => {
      const scene = await s.scene("u:kestrel", audience ? { audience } : {});
      assert.ok(scene.ok, JSON.stringify(scene).slice(0, 200));
      const ships = await s.shipsAt({ at_s: 0, system: at, ...(audience ? { audience } : {}) });
      assert.ok(ships.ok);
      return findIndex({ scene: scene.scene, systems, ships: ships.ships, ships_of: at });
    };
    const here = await read(sol);
    assert.deepEqual(here.map((x) => x.title).sort(), ["Sol", "The Solar System"]);
    const moon = line(here, "Phobos");
    assert.deepEqual([moon.at, moon.parent, moon.kinds, moon.where], ["world", mars, ["Moons"], "in The Solar System"]);
    assert.equal(line(here, "Main asteroid belt").at, "frame");
    const heron = line(here, "Heron");
    assert.deepEqual([heron.at, heron.parent, heron.caption, heron.where], ["frame", mars, "orbiting Mars", "orbiting Mars, in The Solar System"]);
    // The base and the place made for it are one thing to anyone looking for it; a place on its own is listed.
    const one = line(here, "Base One");
    assert.deepEqual([one.id, one.at, one.caption], [base.ok && base.made[0], "ground", "on the ground on Mars"]);
    assert.deepEqual([line(here, "Old Dam").at, line(here, "Old Dam").where], ["ground", "on Mars, in The Solar System"]);

    // Asked from another system, it says the same.
    const away = await read(v3.result.systems[0]!);
    assert.deepEqual([line(away, "Heron").where, line(away, "Heron").system, line(away, "Base One").at], [heron.where, sol, "ground"]);

    // A player's list holds only what a player knows: a thing the game master placed is the game master's until told.
    const names = (await read(sol, "players")).flatMap((x) => x.items.map((i) => i.label));
    assert.ok(!names.includes("Heron") && !names.includes("Base One") && !names.includes("Old Dam"), names.join(", "));
  } finally {
    await k.close();
  }
});

test("a player's list hangs a moon on its world though neither has a known place, and never names what the scene leaves out", () => {
  const S = "u:k/sys:1";
  const named = (address: string, name: string) => ({ address, view: "v", tags: [], facts: [{ field: "name", value: name }] });
  const scene = { audience: "crew", scope: S, subjects: [named(S, "Kestrel"), named(`${S}/body:2`, "Far Light"), named(`${S}/body:2/body:3`, "Dot"), named(`${S}/body:2/ship:4`, "Ferry"), named(`${S}/region:r`, "The Rocks")] } as PlayerScene;
  const got = findIndex({ scene, systems: [{ system: S, title: "Kestrel" }], drawn: { [S]: systemFromPlayer(scene)!.subjects } });
  assert.deepEqual(
    got.flatMap((x) => x.items).map((i) => [i.label, i.parent, i.kinds[0]]),
    [["Kestrel", null, "Stars"], ["Far Light", S, "Planets"], ["Dot", `${S}/body:2`, "Moons"], ["The Rocks", S, "Belts and rings"], ["Ferry", `${S}/body:2`, "Ships and stations"]],
  );
});

test("a pack's star system lists its worlds before anyone opens it", () => {
  const p = packSystems([json("store-packs/another-bug-hunt/pack.json")])[0]!;
  const got = packWorlds(p, "Another Bug Hunt");
  assert.deepEqual([got.title, got.pack?.title, got.items.length], ["Samsa", "Another Bug Hunt", 9]);
  const six = got.items.find((i) => i.label === "Samsa VI")!;
  assert.deepEqual([six.id, six.parent, six.at, six.where], ["samsa|5", "samsa|samsa", "pack", "in Samsa, not opened yet"]);
});

test("the eye stands off a thing on the ground, facing it, at any latitude", () => {
  const at = standBeside(10, 20, 3.39e6);
  assert.ok(at.lat_deg < 10 && 10 - at.lat_deg < 0.01 && at.arrive.heading_deg === 0);
  const pole = standBeside(-90, 0, 3.39e6);
  assert.ok(pole.lat_deg > -90 && pole.arrive.heading_deg === 180);
});
