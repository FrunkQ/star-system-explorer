// The needs sheet asks before it fetches (Alex, 14 Dec 2026): each requirement shows whether it is available, the
// version the campaign has and the one needed; the GM chooses the needed versions or the newest, or tells this device
// not to ask again. Explorers is faked here by its own rule: the highest version that fits each asked range.
import { test } from "node:test";
import assert from "node:assert/strict";
import { NEEDS_CHOICE_KEY, askNeeds, choicePlan, needRowWords, needRows, readNeedsChoice, stackWith, unmetNeeds } from "../src/pack-needs.ts";
import { satisfies, newer } from "../src/semver.ts";
import type { PackDoc } from "../src/physics.ts";

const E = "https://explorers.starsystemx.com";
const pack = (id: string, version: string, more: Record<string, unknown> = {}): PackDoc =>
  ({ format: "sse.pack/2", id, version, kind: ["parts"], kernel_range: "^0.1", licence: "CC-BY-4.0", ...more }) as PackDoc;

/** Explorers with these versions on its shelves; answers /resolve as the store does (highest fitting, bottom first). */
function store(shelves: Record<string, string[]>): typeof fetch {
  return (async (u: string | URL | Request) => {
    const url = String(u);
    const need = decodeURIComponent(url.split("need=")[1] ?? "");
    const packs = [];
    const missing = [];
    for (const n of need.split(",")) {
      const [id, range] = n.split("@") as [string, string];
      const v = (shelves[id] ?? []).filter((x) => satisfies(x, range)).sort((a, b) => (newer(a, b) ? -1 : 1))[0];
      if (v) packs.push({ id, version: v, sha256: "ab", byteSize: 1000, licence: "CC-BY-4.0", maker: null, price: "free", listed: true, neededBy: [n], metaUrl: `${E}/api/v4/${id}-${v}` });
      else missing.push({ id, range, why: `nobody has published ${id} in ${range}`, neededBy: n });
    }
    return Response.json({ packs, missing, totalBytes: packs.length * 1000, cut: false });
  }) as typeof fetch;
}

const ship = pack("acme.kestrel", "1.0.0", {
  requires: [
    { id: "acme.parts", range: "^1.2" },
    { id: "acme.paint", range: "^1" },
    { id: "acme.hulls", range: "^2" },
    { id: "sse.base-sol", range: "^0.1" },
    { id: "sse.base-physics", range: "^0.1" },
  ],
});
const physics = pack("sse.base-physics", "0.1.0");
const oldParts = pack("acme.parts", "1.0.0");
const paint = pack("acme.paint", "1.1.0");
const stack = { base: [physics, oldParts, paint], added: [oldParts, paint], campaign: null };
const shelves = { "acme.parts": ["1.0.0", "1.2.0", "1.3.0", "2.0.0"], "acme.paint": ["1.1.0", "1.4.0"] };

test("a pack of the right id at the wrong version does not meet a need", () => {
  assert.deepEqual(unmetNeeds(ship, stack.base).needs.map((n) => n.id), ["acme.parts", "acme.hulls"]);
});

test("each need says what the campaign has, and whether it is met", () => {
  const rows = needRows(ship, stack);
  const by = Object.fromEntries(rows.map((r) => [r.id, r]));
  assert.deepEqual(by["acme.parts"]!.have, { version: "1.0.0", where: "added" });
  assert.equal(by["acme.parts"]!.met, false);
  assert.equal(by["acme.paint"]!.met, true);
  assert.equal(by["acme.hulls"]!.have, null);
  assert.deepEqual(by["sse.base-sol"]!.have, { version: null, where: "built-in" });
  assert.equal(by["sse.base-sol"]!.met, true);
  assert.deepEqual(by["sse.base-physics"]!.have, { version: "0.1.0", where: "opening" });
});

test("Explorers is asked once for what fits and once for the newest; the words say both", async () => {
  const r = await askNeeds(ship, stack, store(shelves));
  assert.ok(r.ok && r.sheet);
  const by = Object.fromEntries(r.sheet.rows.map((x) => [x.id, x]));
  assert.equal(by["acme.parts"]!.fits, "1.3.0");
  assert.equal(by["acme.parts"]!.newest, "2.0.0");
  assert.equal(by["acme.paint"]!.newest, "1.4.0");
  assert.equal(by["acme.hulls"]!.fits, null);
  assert.equal(needRowWords(by["acme.parts"]!), "acme.parts ^1.2: you have 1.0.0, which is not a version it can use. Explorers has 1.3.0; the newest is 2.0.0, outside ^1.2.");
  assert.equal(needRowWords(by["acme.paint"]!), "acme.paint ^1: you have 1.1.0. Explorers has a newer one, 1.4.0.");
  assert.equal(needRowWords(by["acme.hulls"]!), "acme.hulls ^2: not in this campaign. Not on Explorers.");
  assert.equal(needRowWords(by["sse.base-sol"]!), "sse.base-sol ^0.1: built into SSE4.");
  assert.equal(needRowWords(by["sse.base-physics"]!), "sse.base-physics ^0.1: you have 0.1.0 (one of SSE4's own).");
  assert.deepEqual(r.sheet.fit.missing.map((m) => m.id), ["acme.hulls"]);
});

test("the needed versions fetch only what is not met; the newest also upgrades; an upgrade takes the old one's place", async () => {
  const r = await askNeeds(ship, stack, store(shelves));
  assert.ok(r.ok && r.sheet);
  const needed = choicePlan(r.sheet, "needed", stack);
  assert.deepEqual(needed.plan.packs.map((p) => `${p.id} ${p.version}`), ["acme.parts 1.3.0"]);
  assert.deepEqual(needed.replaces, ["acme.parts"]);
  const newest = choicePlan(r.sheet, "newest", stack);
  assert.deepEqual(newest.plan.packs.map((p) => `${p.id} ${p.version}`), ["acme.parts 2.0.0", "acme.paint 1.4.0"]);
  assert.deepEqual(newest.replaces, ["acme.parts", "acme.paint"]);
  const lower = pack("acme.lower", "1.0.0");
  const after = stackWith([lower, oldParts, paint], [pack("acme.parts", "1.3.0"), pack("acme.new", "1.0.0")]);
  assert.deepEqual(after.map((p) => `${p.id} ${p.version}`), ["acme.lower 1.0.0", "acme.parts 1.3.0", "acme.paint 1.1.0", "acme.new 1.0.0"]);
});

test("a pack that needs only what is built in or opened with shows no sheet and asks nobody", async () => {
  const history = pack("sse.sol-today", "0.4.0", { requires: [{ id: "sse.base-sol", range: "^0.1" }] });
  let asked = 0;
  const r = await askNeeds(history, stack, (async () => (asked++, Response.json({}))) as unknown as typeof fetch);
  assert.ok(r.ok && r.sheet === null);
  assert.equal(asked, 0);
});

test("this device's standing answer is read back, and nothing else counts as one", () => {
  const kept = new Map<string, string>();
  const s = { getItem: (k: string) => kept.get(k) ?? null };
  assert.equal(readNeedsChoice(s), null);
  kept.set(NEEDS_CHOICE_KEY, "newest");
  assert.equal(readNeedsChoice(s), "newest");
  kept.set(NEEDS_CHOICE_KEY, "always");
  assert.equal(readNeedsChoice(s), null);
});

test("version ranges read as the kernel reads them", () => {
  assert.ok(satisfies("1.3.0", "^1.2") && !satisfies("2.0.0", "^1.2") && !satisfies("0.2.0", "^0.1") && satisfies("0.1.5", "^0.1"));
  assert.ok(satisfies("1.0.0", "*") && !satisfies("1.0.0-beta", "^1"));
  assert.ok(newer("1.10.0", "1.9.0") && !newer("1.0.0", "1.0.0"));
});
