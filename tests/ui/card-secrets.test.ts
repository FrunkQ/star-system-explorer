// What a postcard gives away of the things only the game master knows of: read in the file that would be sent, not in
// what is drawn. Two ships circle a world, one shown to players and one not, and a third the players know is held by
// the one they do not. Sent as players know the place, nothing in the card names the secret; sent as the game master
// sees it, they are told what it gives away.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { packForSending, type Packed } from "../../packages/shell/src/postcards/pack.ts";
import { fixDate, makeCard, putConstructs, someNames, tableHides, type Card, type SceneSubject, type SystemScene, type ViewContext } from "../../packages/ui-contract/src/index.ts";
import { gmSeat } from "../../packages/ui-contract/src/seat.ts";
import { Session } from "../../packages/ui-contract/src/session.ts";
import { nodeKernel } from "../../packages/ui-contract/test/node-kernel.ts";
import { plainWorkspace } from "../../packages/ui-contract/test/workspace.ts";

const pack = (p: string) => JSON.parse(readFileSync(new URL(`../../${p}/pack.json`, import.meta.url), "utf8")) as never;
const SYS = "u:kestrel/sys:t";
const WORLD = `${SYS}/body:w`;
const STAMP = "data:image/png;base64,iVBORw0KGgo=";
const subject = (address: string, kind: string, label: string, parent?: string): SceneSubject => ({ address, kind, label, ...(parent ? { parent } : {}), facts: [], stamps: [], tags: [] });
const scene = { schema: "sse.scene.system/0", fixture: false, universe: { id: "kestrel", seed: "k" }, system: SYS, title: "Star", subtitle: "", now_yr: 0, span_yr: [0, 1], surveyed_to_au: 1, subjects: [subject(SYS, "star", "Star"), subject(WORLD, "planet", "World", SYS)], events: [] } as unknown as SystemScene;

test("a card sent as players know the place names nothing they have not been shown; sent as the game master sees it, it says so", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, [...["packs/base-physics", "packs/base-time", "packs/base-reference", "store-packs/hail-mary"].map(pack), JSON.parse(readFileSync(new URL("../../packages/shell/src/documents/kestrel.player-data.pack.json", import.meta.url), "utf8")) as never]);
    const facts: [string, string, number | string][] = [["", "name", "Star"], ["", "body.mass", 1.99e30], ["", "body.radius", 6.96e8], ["", "star.effective_temperature", 5772], ["", "star.luminosity", 3.8e26], ["", "system.age", 1.4e17], ["/body:w", "name", "World"], ["/body:w", "body.mass", 6e24], ["/body:w", "body.radius", 6.371e6], ["/body:w", "orbit.semi_major_axis", 1.5e11]];
    const set = await s.send({ kind: "set_values", edits: facts.map(([a, field, value]) => ({ address: SYS + a, field, value })), at_yr: 0, evidence: "authored" });
    assert.equal(set.status, "applied", JSON.stringify(set));
    const show = async (address: string) => {
      const r = await s.send({ kind: "set_known", address, audience: "everyone", landmark: "known", scope: "this", at_yr: 0 });
      assert.equal(r.status, "applied", JSON.stringify(r));
    };
    await show(SYS);
    await show(WORLD);
    const put = async (design: string, name: string, angle_deg: number, players_know: boolean) => {
      const r = await putConstructs(s, plainWorkspace(), { from: { design: { id: `fan.hail-mary.${design}`, kind: "ship", label: design } }, name, at: [{ around: "world", world: WORLD, label: "World", radius_m: 6.371e6, height_km: 900, angle_deg }], since_present_s: 0, players_know });
      assert.ok(r.ok, JSON.stringify(r));
      return r.made[0]!;
    };
    const open = await put("hail-mary", "Open Hand", 0, true);
    const secret = await put("blip-a", "Sallow Wreck", 5, false);
    const pod = await put("beetle", "Lost Pod", 10, true);
    const held = await s.attachCraft({ address: pod, on: secret, place: "outside", berth: { at_m: [0, 0, 40], x: [1, 0, 0], y: [0, 1, 0], out: [0, 0, 1] }, system: SYS, at_s: 100 });
    assert.ok(held.ok, JSON.stringify(held));

    const ws = plainWorkspace();
    const ctx = { session: s, workspace: ws } as unknown as ViewContext;
    const card = (about: string, name: string): Card & { at_yr: number } => ({ ...fixDate(makeCard([], { scope: SYS, instrument: "sse.workspace.gm", selected: about, at_yr: null } as never, name, "System"), 0), name, at_s: 1000, stamp: STAMP });
    const send = (c: Card & { at_yr: number }, asTable: boolean) => packForSending(ctx, scene, c, { packs: [], kernel: "0", credit: [], asTable });
    const ok = (r: Packed | string): Packed => (assert.ok(typeof r !== "string", String(r)), r as Packed);
    const ships = (p: Packed) => (p.card.world.how === "clip" ? (p.card.world.ships?.list ?? []) : []).map((x) => x.name).sort();

    // As the game master sees it: all three go, and the one only they know of is named to them.
    const mine = ok(await send(card(open, "Beside the Open Hand"), false));
    assert.deepEqual(ships(mine), ["Lost Pod", "Open Hand", "Sallow Wreck"]);
    assert.deepEqual([mine.only_you, mine.left, mine.card.stamp], [["Sallow Wreck"], [], STAMP]);

    // As players know it: not its name, its address, its design or the picture it is in.
    const theirs = ok(await send(card(open, "Beside the Open Hand"), true));
    const text = JSON.stringify(theirs.card);
    assert.deepEqual(ships(theirs), ["Lost Pod", "Open Hand"]);
    assert.deepEqual([theirs.only_you, theirs.left, theirs.card.stamp], [[], ["Sallow Wreck"], undefined]);
    for (const word of ["Sallow", secret, secret.split("/").at(-1)!, "blip-a"]) assert.ok(!text.includes(word), `${word} is in the card: ${text}`);

    // A card of the world itself, seen from above, with a base on it only the game master knows: the picture may show it.
    const base = await s.createFrom({ design: { id: "wreck", kind: "wreck", label: "Wreck" }, under: WORLD, name: "Quiet Hollow", known: "gm_only", at_s: 0 });
    assert.ok(base.ok, JSON.stringify(base));
    const above = ok(await send({ ...card(WORLD, "The world"), at_s: undefined } as never, true));
    assert.ok(above.left.includes("Quiet Hollow"), JSON.stringify(above.left));
    assert.deepEqual([above.card.stamp, JSON.stringify(above.card).includes("Quiet Hollow")], [undefined, false]);
    assert.match(String(await send(card(WORLD, "Over Quiet Hollow"), true)), /speaks of it/);
    assert.equal((await s.send({ kind: "set_known", address: base.result.address, audience: "everyone", landmark: "known", scope: "this", at_yr: 0 })).status, "applied");

    // A card that is of it, or is named after it, does not go at all until it is shown.
    assert.match(String(await send(card(secret, "Beside something"), true)), /Players do not know of Sallow Wreck, and this card is of it/);
    assert.match(String(await send(card(open, "The Sallow Wreck, from the Open Hand"), true)), /speaks of it/);
    await show(secret);
    const shown = ok(await send(card(secret, "Beside something"), true));
    assert.deepEqual([ships(shown), shown.left, shown.card.stamp], [["Lost Pod", "Open Hand", "Sallow Wreck"], [], STAMP]);

    // One fact kept back on a ship they know is not in it either.
    assert.equal((await s.send({ kind: "set_known", address: secret, audience: "everyone", landmark: "gm_only", field: "construct.design", scope: "this", at_yr: 0 })).status, "applied");
    assert.ok(!JSON.stringify(ok(await send(card(open, "Beside the Open Hand"), true)).card).includes("fan.hail-mary.blip-a"), "the design kept back stays back");
  } finally {
    await k.close();
  }
});

test("a question that fails is taken as hidden, but a campaign with no record of what players know hides nothing", async () => {
  const fails = (code: string) => tableHides({ knownTo: async () => ({ ok: false, code, message: "" }) });
  assert.equal(await fails("bad_request")("u:k/sys:1/body:1"), true);
  assert.equal(await fails("no_data_views")("u:k/sys:1/body:1"), false);
  assert.equal(await fails("bad_request")("a plain word"), false);
});

test("many hidden things are said in one short line", () => {
  assert.equal(someNames(["a"]), "a");
  assert.equal(someNames(["a", "b", "a"]), "a and b");
  assert.equal(someNames(["a", "b", "c", "d", "e"]), "a, b, c and 2 more");
});
