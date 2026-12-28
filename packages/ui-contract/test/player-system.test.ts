// A player's own picture of a system: the chart's scene made from only what its audience has been given, the worlds whose
// faces it may draw, and a session that answers for its own audience whatever it is asked.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { facesOpen, systemFromPlayer } from "../src/player-system.ts";
import { clockStarting, clockTold, tableClock } from "../src/clock.ts";
import { withPhases } from "../src/orbits.ts";
import { Session } from "../src/session.ts";
import { gmSeat, tableSeat } from "../src/seat.ts";
import { enterFacts, type AuthoredFacts } from "../src/data-views.ts";
import type { PackDoc } from "../src/physics.ts";
import { describeFact } from "../src/player-scene.ts";
import type { PlayerFact, PlayerScene, PlayerSubject } from "../src/player-scene.ts";
import { nodeKernel } from "./node-kernel.ts";

const root = new URL("../../../", import.meta.url);
const json = (p: string) => JSON.parse(readFileSync(new URL(p, root), "utf8"));
const S = "u:k/sys:1";
const fact = (field: string, value: PlayerFact["value"]): PlayerFact => ({ field, value });
const subject = (address: string, facts: PlayerFact[]): PlayerSubject => ({ address, view: "v", facts, tags: [] });
const scene = (...subjects: PlayerSubject[]): PlayerScene => ({ audience: "crew", scope: S, subjects });

test("a world is placed only by a distance this audience was given, and a craft is never a world", () => {
  const read = systemFromPlayer(
    scene(
      subject(S, [fact("name", "Kestrel")]),
      subject(`${S}/body:1`, [fact("name", "Tarn"), fact("orbit.semi_major_axis", 8e10)]),
      subject(`${S}/body:2`, [fact("name", "Far Light"), { field: "orbit.semi_major_axis", placeholder: "not known" }]),
      subject(`${S}/construct:ferry`, [fact("name", "Ferry")]),
    ),
  )!;
  const by = (a: string) => read.subjects.find((s) => s.address === a);
  assert.equal(by(S)?.kind, "star");
  assert.ok(by(`${S}/body:1`)?.orbit);
  assert.equal(by(`${S}/body:1`)?.orbit?.spread, true, "its place on the ring is not known until the kernel says");
  assert.equal(by(`${S}/body:2`)?.orbit, undefined);
  assert.equal(by(`${S}/body:2`)?.unplaced, true);
  assert.equal(by(`${S}/body:2`)?.label, "Far Light");
  assert.equal(by(`${S}/construct:ferry`)?.unplaced, undefined, "a craft is not named among the worlds");
  const placed = withPhases(read, new Map([[`${S}/body:1`, 90]]));
  assert.equal(placed.subjects.find((s) => s.address === `${S}/body:1`)?.orbit?.spread, undefined);
  assert.equal(systemFromPlayer({ ...scene(), scope: "u:k" }), null);
});

test("a face is drawn only when nothing it shows is kept back", () => {
  const [a, b, c] = [`${S}/body:1`, `${S}/body:2`, `${S}/body:3`];
  const sea = fact("ocean.fraction", 0.6);
  const town = fact("settlements.population", 9000);
  const all = scene(subject(a, [sea]), subject(b, [sea, town]), subject(c, [sea]));
  const own = scene(subject(a, [sea]), subject(b, [sea, { field: "settlements.population", placeholder: "not known" }]), subject(c, [fact("name", "Third")]));
  assert.deepEqual(facesOpen(own, all), [a]);
});

test("a card says a craft's design and state by name, never the build they hold", () => {
  const vocab = { schema: "sse.vocab/0" as const, id: "v", fields: {} };
  const says = (field: string, value: PlayerFact["value"]) => describeFact(vocab, fact(field, value)).text;
  assert.equal(says("construct.design", { design: "sse.base-ships.long-hauler" }), "long hauler");
  assert.equal(says("construct.design", { build: { parts: [1, 2, 3] } }), "of its own");
  assert.equal(says("construct.state", { state: "entry-and-climb", since_s: 4 }), "entry and climb");
});

test("the clock is told as one small fact and read back whole", () => {
  const c = { ...clockStarting(435_485_000_000_000_123n), rate: 60 };
  assert.deepEqual(clockTold(JSON.parse(JSON.stringify(tableClock(c)))), { ...c, pace: "free" });
  // The game master looking at another date does not run the table's clock.
  assert.equal(tableClock({ ...c, view_s: c.now_s + 5n }).rate, 0);
});

test("a player's session answers for its own audience, whatever it is asked", async () => {
  const kernels: ReturnType<typeof nodeKernel>[] = [];
  try {
    const base: PackDoc = json("packs/base-physics/pack.json");
    const playerData: PackDoc = json("packages/shell/src/documents/kestrel.player-data.pack.json");
    const facts: AuthoredFacts = json("packages/shell/src/documents/kestrel.player-facts.json");
    const open = async (seat: ReturnType<typeof gmSeat>) => {
      const k = nodeKernel();
      kernels.push(k);
      const s = await Session.open(k.client, seat, { id: "kestrel", seed: "kestrel reach campaign" }, [base, playerData], k.scratch);
      return s;
    };
    const gm = await open(gmSeat());
    assert.equal(await enterFacts(gm, facts), null);
    const player = await open(tableSeat());
    const kept = await gm.exportChronicle();
    assert.ok(kept.ok && (await player.importChronicle(kept.export)).ok);
    const own = await player.resolvedSystem(facts.scope);
    assert.ok(own.ok);
    const shown = await player.scene(facts.scope);
    assert.ok(shown.ok);
    assert.deepEqual(Object.keys(own.result.facts).sort(), shown.scene.subjects.map((s) => s.address).sort());
    assert.equal((await player.resolvedSystem(facts.scope, undefined, "b1")).ok, false, "a branch is the game master's");
    const secret = `${facts.scope}/body:9`;
    assert.ok(!(await player.openFaces(facts.scope)).includes(secret));
    assert.equal((await player.surfaceTilesAt(facts.scope, secret, [{ face: 0, level: 0, x: 0, y: 0 }])).ok, false);
  } finally {
    await Promise.all(kernels.map((k) => k.close()));
  }
});
