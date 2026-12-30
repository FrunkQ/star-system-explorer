// SV8: the packs a player's screen is given hold nothing the game master keeps to put into play.
import { test } from "node:test";
import assert from "node:assert/strict";
import { packForPlayers, stackForPlayers } from "../src/players-packs.ts";

const adventure = {
  format: "sse.pack/1", id: "gm.adventure", version: "1.0.0",
  provides: {
    flows: [
      { id: "local.plague", attach: { to: "world", sets: { y: "settlements.population" } }, nodes: [{ atom: "local.plague-law@1" }] },
      { id: "local.tide", nodes: [{ atom: "local.tide-law@1" }] },
    ],
    formulas: [
      { family: "local", atoms: [{ id: "local.plague-law" }, { id: "local.tide-law" }] },
      { family: "local", atoms: [{ id: "local.plague-law" }] },
    ],
    other: {
      groups: [{ id: "vault", name: "Drowned vault" }],
      scenarios: [{ name: "The betrayal" }],
      something_new: { name: "Nobody has named this yet" },
      tags: [{ id: "red" }, { id: "traitor", gm_only: true }],
      life_kinds: { moss: { name: "Moss" }, worm: { name: "The worm", gm_only: true } },
      builds: { hull: { file: "kits/hull.json" } },
      contents: { "kits/hull.json": "{}", "pages/twist.md": "The twist" },
    },
  },
};

test("a stacked pack goes to players without its adventure, its marked entries, its chains, or anything new", () => {
  const p = packForPlayers(adventure, false);
  const text = JSON.stringify(p);
  for (const s of ["vault", "betrayal", "Nobody", "traitor", "worm", "twist", "plague"]) assert.ok(!text.toLowerCase().includes(s.toLowerCase()), s);
  assert.deepEqual(p.provides.flows.map((f) => f.id), ["local.tide"]);
  assert.deepEqual(p.provides.formulas, [{ family: "local", atoms: [{ id: "local.tide-law" }] }]);
  assert.deepEqual(Object.keys(p.provides.other).sort(), ["builds", "contents", "life_kinds", "tags"]);
  assert.deepEqual(p.provides.other.contents, { "kits/hull.json": "{}" });
});

test("a pack that comes with the app goes whole but for what is marked", () => {
  const p = packForPlayers(adventure, true);
  assert.ok(JSON.stringify(p).includes("Drowned vault") && !JSON.stringify(p).includes("traitor"));
});

test("the game master's own pack is trimmed like any other they stacked", () => {
  const app = { id: "sse.base", provides: { other: { groups: [1] } } };
  const s = stackForPlayers({ base: [app, adventure], added: [adventure], campaign: adventure });
  assert.deepEqual(s.opening, [app]);
  for (const p of [...s.added, s.campaign]) assert.ok(!JSON.stringify(p).includes("vault"));
});
