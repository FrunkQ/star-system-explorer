// The story finder over the Solar System (22 Dec 2026): the shipped sifters, run by the kernel over Sol entered from
// packs/base-sol beside the sample campaign, find Sol's own stories and none of the sample's.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../src/session.ts";
import { enterFacts, type AuthoredFacts } from "../src/data-views.ts";
import { gmSeat } from "../src/seat.ts";
import { enterSol, readSol } from "../src/sol.ts";
import { evidenceWords, storyBrief, type SifterDoc } from "../src/story.ts";
import type { FieldWords } from "../src/player-scene.ts";
import { nodeKernel } from "./node-kernel.ts";

const root = new URL("../../../", import.meta.url);
const json = (p: string) => JSON.parse(readFileSync(new URL(p, root), "utf8"));
const starters = json("packages/views/story-finder/src/starters.json") as { sifters: SifterDoc[]; words: Record<string, FieldWords> };

test("the Solar System's stories come from its own facts", async () => {
  const facts = json("packages/shell/src/documents/kestrel.player-facts.json") as AuthoredFacts;
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), facts.universe, [json("packs/base-physics/pack.json"), json("packs/base-time/pack.json")], k.scratch);
    assert.equal(await enterFacts(s, facts), null);
    const sol = `u:${facts.universe.id}/sys:sol`;
    const addresses = await enterSol(s, sol);
    const names = Object.fromEntries(readSol(json("packs/base-sol/pack.json"))!.bodies.map((b) => [addresses[b.id]!, b.name]));

    const r = await s.sift({ scope: sol, sifters: starters.sifters });
    assert.ok(r.ok, JSON.stringify(r));
    const found = r.result.hits.map((h) => `${h.sifter.replace("world.", "")}: ${names[h.subject]}`).sort();
    assert.deepEqual(found, [
      "backwards: Nix",
      "backwards: Venus",
      "crushing-air: Venus",
      "frozen-air: Titan",
      "heated-inside: Io",
      "on-its-side: Hydra",
      "on-its-side: Kerberos",
      "on-its-side: Pluto",
      "on-its-side: Styx",
      "on-its-side: Uranus",
      "wild-orbit: Halley's Comet",
      "wild-orbit: Mercury",
      "wild-orbit: Pluto",
      "wrong-way-round: Halley's Comet",
      "wrong-way-round: Phoebe",
      "wrong-way-round: Triton",
    ]);
    const venus = r.result.hits.find((h) => h.sifter === "world.backwards" && names[h.subject] === "Venus")!;
    assert.deepEqual(evidenceWords(venus.evidence[0]!, starters.words), { label: "Axial tilt", text: "177.4 °" });
    assert.match(storyBrief(venus, (a) => names[a]!, starters.words), /at Venus[^]*- Venus: Axial tilt = 177\.4 °/);

    // The sample campaign keeps its own, and the GM's own words outrank a world's physics there.
    const mine = await s.sift({ scope: facts.scope, sifters: starters.sifters });
    assert.ok(mine.ok);
    assert.ok(mine.result.hits.some((h) => h.sifter === "story.ruins") && mine.result.hits.every((h) => h.subject.startsWith(facts.scope)));
    const at = (id: string) => mine.result.hits.findIndex((h) => h.sifter === id);
    const physical = mine.result.hits.findIndex((h) => h.sifter.startsWith("world."));
    assert.ok(physical < 0 || at("story.danger-at-home") < physical);
  } finally {
    await k.close();
  }
});
