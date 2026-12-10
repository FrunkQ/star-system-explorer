// The app's half of the push to the store (PS2 to PS4): places of open packs, the plan in words, the files, and the
// store calls as agreed with the Explorers builder (project file sse4/push/store-push-api.md), against a fake fetch.
import { test } from "node:test";
import assert from "node:assert/strict";
import { campaignFile, gunzipText, packFile, placeOf, planWords, pollPairing, releasePush, sendPush, startPairing, statedFigures, thingWords, connection, keepConnection, type PushPlan } from "../../packages/ui-contract/src/index.ts";
import { EXPLORERS_ORIGIN } from "../../packages/ui-contract/src/pack-needs.ts";
import { fromBase64 } from "../../packages/ui-contract/src/chronicle-pack.ts";

test("each open pack has one place, read from its id unless someone says", () => {
  assert.equal(placeOf("sse.base-parts"), "app");
  assert.equal(placeOf("kestrel.drives", { explorers: true }), "store");
  assert.equal(placeOf("local.frontier"), "mine");
  assert.equal(placeOf("campaign.c-1"), "mine");
  assert.equal(placeOf("alex.frontier", { handle: "alex" }), "mine");
  assert.equal(placeOf("old.fleet", { handle: "alex" }), "file");
});

test("the plan reads in words, the sheet's four kinds", () => {
  const p: PushPlan = {
    goes: [{ thing: "designs/wayfarer", pack: "campaign.designs" }],
    comes: [{ thing: "palette/parts/local.ring", pack: "local.frontier", by: "designs/wayfarer" }],
    needs: [{ pack: "kestrel.drives", version: "1.2.0", things: ["palette/parts/kestrel.torch"] }],
    standard: { "sse.base-parts": ["palette/parts/habitat-4m", "palette/fittings/seat"] },
    stays: [{ thing: "palette/parts/old.hull", pack: "old.fleet", why: "it came from a file" }],
    whole_only: [],
    whole: [],
  };
  const w = planWords(p);
  assert.deepEqual(w.goes, ["ship wayfarer"]);
  assert.deepEqual(w.comes, ["part local.ring (used by ship wayfarer)"]);
  assert.deepEqual(w.needs, ["kestrel.drives 1.2.0 (1 thing used)"]);
  assert.equal(w.standard, "Uses 2 standard things that ship with SSE4");
  assert.deepEqual(w.stays, ["part old.hull: it came from a file"]);
  assert.equal(thingWords("tags/groups/fan.x"), "tag group fan.x");
});

test("a pack file keeps only the manifest; a campaign file is built from the goes list and gzipped", async () => {
  const f = packFile({ format: "sse.pack/2", id: "alex.frontier", version: "0.1.0", licence: "CC-BY-4.0", provides: { other: {} }, stray: 1 }, "alex.frontier@0.1.0#ab");
  assert.equal(f.file.name, "alex.frontier-0.1.0.json");
  assert.equal(f.file.fingerprint, "alex.frontier@0.1.0#ab");
  assert.ok(!new TextDecoder().decode(fromBase64(f.file.base64)).includes("stray"));
  const c = await campaignFile({ schema: "sse.campaign-save/2", title: "Kestrel Reach", workspace: { undo: [{ secret: "MARK" }] } }, { title: "Kestrel Reach" });
  assert.equal(c.file.name, "kestrel-reach.sse-campaign.json.gz");
  const text = await gunzipText(fromBase64(c.file.base64));
  assert.ok(text.includes("Kestrel Reach") && !text.includes("MARK"));
});

test("stated designs give their headline figures as published", () => {
  const f = statedFigures({ provides: { other: { designs: [{ id: "fan.expanse.rocinante", made: { stated: { wet_t: 1000, dry_t: 500, accel_g: 12, crew: 4, fuels: ["water"] } } }, { id: "x.built", made: { build: {} } }] } } });
  assert.deepEqual(f, { "designs/fan.expanse.rocinante": { wet_t: 1000, dry_t: 500, accel_g: 12, crew: 4 } });
});

type Call = { url: string; init?: RequestInit };
function fakeFetch(answers: Record<string, { status: number; body: unknown }>, calls: Call[]): typeof fetch {
  return (async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), ...(init ? { init } : {}) });
    const a = answers[String(url).replace(EXPLORERS_ORIGIN, "")] ?? { status: 404, body: { message: "no" } };
    return new Response(JSON.stringify(a.body), { status: a.status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
}

test("a push stages with the bearer token, attests, and releases in the same call when asked", async () => {
  const calls: Call[] = [];
  const get = fakeFetch(
    {
      "/api/v4/push": { status: 200, body: { ok: true, push: { id: "p1", expiresAt: "2026-12-16", state: "released" }, items: [{ kind: "pack", slug: "alex.frontier", listing: "alex.frontier", title: "Frontier", problems: [], warnings: [] }], problems: [], released: [{ slug: "alex.frontier-0.1.0", listing: "alex.frontier", url: `${EXPLORERS_ORIGIN}/l/alex.frontier` }, { slug: "x", listing: "x", url: "https://elsewhere.example/l/x" }] } },
      "/api/v4/push/p1/release": { status: 409, body: { message: "not-staged" } },
    },
    calls,
  );
  const a = await sendPush("tok", [{ name: "a.json", base64: "e30=" }], { title: "Frontier", licence: "CC-BY-4.0" }, { release: true, get });
  assert.ok(a.ok);
  assert.equal(calls[0]!.url, `${EXPLORERS_ORIGIN}/api/v4/push`);
  assert.equal((calls[0]!.init!.headers as Record<string, string>).authorization, "Bearer tok");
  const body = JSON.parse(String(calls[0]!.init!.body));
  assert.equal(body.attest, true);
  assert.equal(body.release, true);
  assert.equal(body.files[0].name, "a.json");
  // Only Explorers' own listing pages are kept as links.
  assert.deepEqual(a.ok && a.released!.map((r) => r.url), [`${EXPLORERS_ORIGIN}/l/alex.frontier`]);
  const r = await releasePush("tok", "p1", get);
  assert.ok(!r.ok && r.why === "not-staged");
});

test("a push the store finds problems with comes back with them, and nothing is staged", async () => {
  const get = fakeFetch({ "/api/v4/push": { status: 400, body: { ok: false, push: null, items: [{ title: "Frontier", problems: ["version 0.1.0 exists"] }], problems: ["one problem"] } } }, []);
  const a = await sendPush("tok", [], {}, { get });
  assert.ok(!a.ok);
  assert.deepEqual(!a.ok && a.problems, ["one problem", "Frontier: version 0.1.0 exists"]);
  const gone = await sendPush("tok", [], {}, { get: fakeFetch({ "/api/v4/push": { status: 401, body: {} } }, []) });
  assert.ok(!gone.ok && gone.status === 401);
  const early = await sendPush("tok", [], {}, { get: fakeFetch({ "/api/v4/push": { status: 503, body: { error: "not-ready" } } }, []) });
  assert.match(!early.ok ? early.why : "", /not taking pushes yet/);
});

test("Connect: start, poll until ready, keep the token in this browser only", async () => {
  const get = fakeFetch(
    {
      "/api/device/start": { status: 200, body: { device_code: "d", user_code: "ABCD-1234", verification_url: `${EXPLORERS_ORIGIN}/link`, expires_in: 600, interval: 5 } },
      "/api/device/poll": { status: 200, body: { status: "ready", token: "tok", handle: "alex" } },
    },
    [],
  );
  const s = await startPairing(get);
  assert.ok(s.ok && s.pairing.user_code === "ABCD-1234");
  const p = await pollPairing("d", get);
  assert.ok(p.status === "ready" && p.connected.handle === "alex");
  const mem = new Map<string, string>();
  const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
  keepConnection({ token: "tok", handle: "alex" }, store);
  assert.deepEqual(connection(store), { token: "tok", handle: "alex" });
  keepConnection(null, store);
  assert.equal(connection(store), null);
});

// One home (PS3) and credit on copies (PS6).
import { copiedFrom, homeOfPick, homesAfter, nextVersion } from "../../packages/ui-contract/src/index.ts";

test("a published thing keeps its home: the next push grows the same pack by a minor version", () => {
  assert.equal(nextVersion("0.1.0"), "0.2.0");
  assert.equal(nextVersion("1.4.2"), "1.5.0");
  assert.equal(nextVersion("rubbish"), "0.1.0");
  const plan: PushPlan = { goes: [{ thing: "designs/wayfarer", pack: "campaign.designs" }], comes: [{ thing: "palette/parts/local.tank", pack: "local.frontier", by: "designs/wayfarer" }, { thing: "palette/parts/kestrel.torch", pack: "kestrel.drives" }], needs: [], standard: {}, stays: [], whole_only: [], whole: [] } as unknown as PushPlan;
  const homes = homesAfter([], plan, { wayfarer: "alex.wayfarer", "local.tank": "alex.tank" }, "alex.frontier", "0.1.0", "2026-12-09T14:00:00Z");
  assert.deepEqual(homes.map((h) => [h.thing, h.as, h.pack]), [["designs/wayfarer", "alex.wayfarer", "alex.frontier"], ["palette/parts/local.tank", "alex.tank", "alex.frontier"]], "only the campaign's own things get a home; a store pack's part does not");
  assert.deepEqual(homeOfPick(homes, ["designs/wayfarer"]), { pack: "alex.frontier", version: "0.1.0" });
  assert.equal(homeOfPick(homes, ["designs/other"]), null, "a thing never published has no home");
  const two = homesAfter(homes, { ...plan, goes: [{ thing: "designs/skiff", pack: "campaign.designs" }], comes: [] } as unknown as PushPlan, {}, "alex.skiffs", "0.1.0", "2026-12-09T15:00:00Z");
  assert.equal(homeOfPick(two, ["designs/wayfarer", "designs/skiff"]), null, "things in two homes share none: the sheet asks for a name");
});

test("a design copied from someone else's pack credits that pack; the app's own and the maker's do not", () => {
  const made = { provides: { other: { designs: [{ id: "alex.copy", made: { build: { format: "sse.build/1", parts: [], from: "kestrel.corvette" } } }, { id: "alex.mine", made: { of: "sse.wayfarer" } }] } } };
  const packs = [
    { pack: { id: "kestrel.ships", version: "2.1.0", licence: "CC-BY-SA-4.0", about: { maker: { name: "Kestrel" } }, provides: { other: { examples: [{ id: "kestrel.corvette" }] } } }, place: "store" as const },
    { pack: { id: "sse.base-parts", version: "1.0.0", provides: { other: { examples: [{ id: "sse.wayfarer" }] } } }, place: "app" as const },
  ];
  assert.deepEqual(copiedFrom(made, packs as never), [{ pack: "kestrel.ships", version: "2.1.0", maker: "Kestrel", licence: "CC-BY-SA-4.0" }]);
});
