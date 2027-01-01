// The site Worker's relay room (worker/index.js) with a stand-in Durable
// Object state: messages reach every other peer, `to` reaches one, a leaver
// is announced, and nothing is stored. The end-to-end run through workerd is
// `wrangler dev` plus `node tests/ui/p2p.e2e.mjs --relay <url>` (V4.md).
import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-expect-error plain JS Worker module
import worker, { SignalRoom } from "../../worker/index.js";

type Sock = { tag: string; sent: string[]; send(s: string): void; close(): void };
function fakeState() {
  const socks: Sock[] = [];
  return {
    socks,
    acceptWebSocket(ws: Sock, tags: string[]) {
      ws.tag = tags[0]!;
      socks.push(ws);
    },
    getWebSockets(tag?: string) {
      return socks.filter((s) => tag === undefined || s.tag === tag);
    },
    getTags(ws: Sock) {
      return [ws.tag];
    },
  };
}
const sock = (tag: string): Sock => ({ tag, sent: [], send(s) { this.sent.push(s); }, close() {} });

test("the relay room forwards, addresses and announces leavers", () => {
  const st = fakeState();
  const room = new SignalRoom(st);
  const [gm, a, b] = ["gm", "a", "b"].map((t) => {
    const s = sock(t);
    st.acceptWebSocket(s, [t]);
    return s;
  });
  room.webSocketMessage(a, JSON.stringify({ t: "hello", from: "spoofed" }));
  assert.deepEqual(JSON.parse(gm!.sent[0]!), { t: "hello", from: "a" }, "the room names the sender");
  assert.equal(b!.sent.length, 1);
  assert.equal(a!.sent.length, 0, "never echoed");
  room.webSocketMessage(gm, JSON.stringify({ t: "manifest", to: "a" }));
  assert.equal(a!.sent.length, 1);
  assert.equal(b!.sent.length, 1, "addressed to a only");
  room.webSocketMessage(gm, "not json");
  room.webSocketMessage(gm, "[1]");
  assert.equal(a!.sent.length, 1, "junk is dropped");
  room.webSocketClose(b);
  assert.deepEqual(JSON.parse(gm!.sent.at(-1)!), { t: "left", from: "b" });
});

test("a kernel the site does not hold comes from the bucket; without one the site answers as before", async () => {
  const name = `${"ab".repeat(32)}.wasm`;
  const site = { ASSETS: { fetch: async () => new Response("no such file", { status: 404, headers: { "cache-control": "max-age=31536000, immutable" } }) } };
  const asked: string[] = [];
  const KERNELS = { get: async (n: string) => (asked.push(n), n === name ? { body: "\0asm", httpEtag: '"e"' } : null) };
  const kept = new Map<string, Response>();
  const cache = { match: async (r: Request) => kept.get(r.url)?.clone(), put: async (r: Request, a: Response) => void kept.set(r.url, a) };
  const get = (path: string, env: object, init?: RequestInit) => worker.fetch(new Request(`https://x${path}`, init), env, { waitUntil: () => {} }, { cache });
  assert.equal((await get(`/kernel/wasm/${name}`, site)).status, 404, "no bucket bound: the site's own answer");
  for (const p of [`/kernel/wasm/${name}`, "/kernel/builtin/files/0123-physics.json"])
    assert.equal((await get(p, site)).headers.get("cache-control"), "no-store", "a browser never keeps a miss under a name that is kept for ever");
  const a = await get(`/kernel/wasm/${name}?x=1`, { ...site, KERNELS });
  assert.equal(await a.text(), "\0asm");
  assert.equal(a.headers.get("content-type"), "application/wasm", "so it compiles as it arrives");
  assert.match(a.headers.get("cache-control")!, /immutable/);
  await new Promise((r) => setTimeout(r));
  assert.deepEqual(asked, [name, name], "read once for the page and once for the edge");
  const again = await get(`/kernel/wasm/${name}`, { ...site, KERNELS });
  assert.equal(await again.text(), "\0asm");
  assert.equal(again.headers.get("content-type"), "application/wasm");
  assert.equal(asked.length, 2, "the second ask is answered at the edge");
  assert.equal((await get(`/kernel/wasm/${"cd".repeat(32)}.wasm`, { ...site, KERNELS })).status, 404, "a kernel nobody kept");
  for (const p of ["/kernel/wasm/x.wasm", `/kernel/wasm/../${name}`, `/kernel/wasm/${name}.map`, "/kernel/wasm/"]) await get(p, { ...site, KERNELS });
  await get(`/kernel/wasm/${name}`, { ...site, KERNELS }, { method: "DELETE" });
  assert.equal(asked.length, 3, "only a GET for a hash reaches the bucket");
});

test("a page left open across a deploy still gets its own build's code, from the bucket", async () => {
  const [old, live] = ["builder-scene-BZvdvB7y.js", "builder-scene-F2tjq9IT.js"];
  const policy = "script-src 'self'";
  const site = {
    ASSETS: {
      fetch: async (r: Request) =>
        r.url.endsWith(live) ? new Response("new", { headers: { "content-type": "text/javascript" } }) : new Response("no such file", { status: 404, headers: { "content-security-policy": policy, "cache-control": "max-age=60" } }),
    },
  };
  const asked: string[] = [];
  const KERNELS = { get: async (n: string) => (asked.push(n), n === `assets/${old}` ? { body: "old", httpEtag: '"e"' } : null) };
  const kept = new Map<string, Response>();
  const cache = { match: async (r: Request) => kept.get(r.url)?.clone(), put: async (r: Request, a: Response) => void kept.set(r.url, a) };
  const get = (path: string, env: object, init?: RequestInit) => worker.fetch(new Request(`https://x${path}`, init), env, { waitUntil: () => {} }, { cache });
  const miss = await get(`/assets/${old}`, site);
  assert.equal(miss.status, 404, "no bucket bound: the site's own answer");
  assert.equal(miss.headers.get("cache-control"), "no-store", "and a browser never keeps the miss");
  const a = await get(`/assets/${old}`, { ...site, KERNELS });
  assert.equal(a.status, 200);
  assert.equal(await a.text(), "old");
  assert.match(a.headers.get("content-type")!, /^text\/javascript/, "a browser runs a module only as JavaScript");
  assert.equal(a.headers.get("content-security-policy"), policy, "under the site's own policy");
  assert.equal(await (await get(`/assets/${old}`, { ...site, KERNELS })).text(), "old");
  assert.deepEqual(asked, [`assets/${old}`], "the second ask is answered at the edge");
  assert.equal(await (await get(`/assets/${live}`, { ...site, KERNELS })).text(), "new", "the site's own file comes first");
  assert.equal(asked.length, 1);
  assert.equal((await get("/assets/nobody-kept000.js", { ...site, KERNELS })).status, 404);
  const n = asked.length;
  for (const p of ["/assets/x.js", "/assets/", "/assets/a/b-12345678.js", "/assets/page-12345678.html"]) await get(p, { ...site, KERNELS });
  await get(`/assets/${old}`, { ...site, KERNELS }, { method: "DELETE" });
  assert.equal(asked.length, n, "only a GET for a named build file reaches the bucket");
});

test("and what its engine reads: packs, names and surfaces under their own build's names", async () => {
  const [old, live] = ["00b3f735a1b2a548-venus-L1.srg", "290a403c36fc54ac-physics.json"];
  const site = { ASSETS: { fetch: async (r: Request) => (r.url.endsWith(live) ? new Response("new") : new Response("no such file", { status: 404, headers: { "cache-control": "max-age=60" } })) } };
  const asked: string[] = [];
  const held = [`builtin/${old}`, "builtin/290a403c36fc54ad-physics.json"];
  const KERNELS = { get: async (n: string) => (asked.push(n), held.includes(n) ? { body: "old", httpEtag: '"e"' } : null) };
  const get = (name: string, env: object = { ...site, KERNELS }) => worker.fetch(new Request(`https://x/kernel/builtin/files/${name}`), env, { waitUntil: () => {} }, {});
  const a = await get(old);
  assert.equal(await a.text(), "old");
  assert.equal(a.headers.get("content-type"), "application/octet-stream");
  assert.equal((await get("290a403c36fc54ad-physics.json")).headers.get("content-type"), "application/json");
  assert.equal(await (await get(live)).text(), "new", "the site's own file comes first");
  assert.deepEqual(asked, held);
  for (const [name, env] of [[old, site], ["ffffffffffffffff-nobody.json", undefined], ["index.json", undefined], [`a/${old}`, undefined]] as const) {
    const miss = await get(name, env);
    assert.equal(miss.status, 404);
    assert.equal(miss.headers.get("cache-control"), "no-store", "a browser never keeps the miss");
  }
  assert.equal(asked.length, 3, "only a named file reaches the bucket");
});

test("the Worker serves the site and sends only well-formed room joins to rooms", async () => {
  const env = { ASSETS: { fetch: async () => new Response("site") }, ROOMS: { idFromName: (n: string) => n, get: () => ({ fetch: async () => new Response("room") }) } };
  assert.equal(await (await worker.fetch(new Request("https://x/"), env)).text(), "site");
  assert.equal((await worker.fetch(new Request("https://x/signal/v1/abcd1234?peer=p1"), env)).status, 426);
  const ws = { headers: { Upgrade: "websocket", Origin: "https://x" } };
  assert.equal((await worker.fetch(new Request("https://x/signal/v1/abcd1234?peer=BAD!", ws), env)).status, 400);
  assert.equal((await worker.fetch(new Request("https://x/signal/v1/abcd1234?peer=p1", ws), env)).status, 403, "every screen joins with a key");
  assert.equal(await (await worker.fetch(new Request(`https://x/signal/v1/abcd1234?peer=p1&key=${"k".repeat(24)}`, ws), env)).text(), "room");
  assert.equal(await (await worker.fetch(new Request("https://x/signal/v1/../etc", ws), env)).text(), "site");
});

test("the relay room has one GM, and no screen can take another's id: the first key claims an id, any other is refused", async () => {
  const env = { ASSETS: { fetch: async () => new Response("site") }, ROOMS: { idFromName: (n: string) => n, get: () => ({ fetch: async () => new Response("room") }) } };
  const ws = { headers: { Upgrade: "websocket", Origin: "https://x" } };
  assert.equal((await worker.fetch(new Request("https://x/signal/v1/abcd1234?peer=gm", ws), env)).status, 403, "no key, no GM");
  assert.equal((await worker.fetch(new Request("https://x/signal/v1/abcd1234?peer=gm&key=short", ws), env)).status, 403);

  const st = fakeState() as ReturnType<typeof fakeState> & { storage: { get(k: string): Promise<unknown>; put(k: string, v: unknown): Promise<void>; setAlarm(t: number): Promise<void>; deleteAll(): Promise<void> } };
  const kept = new Map<string, unknown>();
  let alarm = 0;
  st.storage = { get: async (k) => kept.get(k), put: async (k, v) => void kept.set(k, v), setAlarm: async (t) => void (alarm = t), deleteAll: async () => kept.clear() };
  (st.storage as unknown as { getAlarm(): Promise<number | null> }).getAlarm = async () => (alarm || null);
  const accept = st.acceptWebSocket;
  st.acceptWebSocket = (s: Sock, tags: string[]) => {
    accept(s, tags);
    (s as Sock & { tags: string[] }).tags = tags;
  };
  st.getTags = (s: Sock) => (s as Sock & { tags?: string[] }).tags ?? [s.tag];
  // Stand-ins for the Workers runtime's socket pair and its 101 answer, which Node's Response refuses.
  const g = globalThis as unknown as { WebSocketPair?: unknown; Response: typeof Response };
  const RealResponse = g.Response;
  g.WebSocketPair = class {
    0 = sock("client");
    1 = sock("server");
  };
  g.Response = class extends RealResponse {
    constructor(body: BodyInit | null, init?: ResponseInit & { webSocket?: unknown }) {
      super(body, init?.status === 101 ? { status: 200 } : init);
    }
  } as typeof Response;
  try {
    const room = new SignalRoom(st);
    const join = (q: string) => room.fetch(new Request(`https://x/signal/v1/abcd1234?${q}`));
    const gmKey = "a".repeat(48);
    assert.equal((await join(`peer=gm&key=${gmKey}`)).status, 200, "the first GM claims the room");
    assert.ok(alarm > 0, "the claim is cleared a week on");
    assert.equal(typeof kept.get("peer:gm"), "string");
    assert.notEqual(kept.get("peer:gm"), gmKey, "only a hash is kept");
    assert.equal((await join(`peer=gm&key=${"b".repeat(48)}`)).status, 403, "a player cannot join as the GM");
    assert.equal((await join(`peer=gm&key=${gmKey}`)).status, 200, "the GM reconnects with its key");
    assert.equal((await join("peer=p1")).status, 403, "a player screen joins with its key too");
    const p1Key = "p".repeat(32);
    assert.equal((await join(`peer=p1&key=${p1Key}`)).status, 200, "a player screen claims its id");
    // A player screen's id is seen by everyone in the room; taking it over (a reconnect under that id) needs its key.
    assert.equal((await join(`peer=p1&key=${"x".repeat(32)}`)).status, 403, "no screen takes over another's id");
    assert.equal((await join(`peer=p1&key=${p1Key}`)).status, 200, "the screen itself reconnects");
    // Even with the stored claims gone, the live sockets' keys still hold their ids.
    kept.clear();
    assert.equal((await join(`peer=gm&key=${"c".repeat(48)}`)).status, 403);
    assert.equal((await join(`peer=p1&key=${"x".repeat(32)}`)).status, 403);
    await room.alarm();
  } finally {
    g.Response = RealResponse;
    delete g.WebSocketPair;
  }
});

test("only this site's pages join its rooms, by the versioned path", async () => {
  const { originOk } = await import("../../worker/index.js");
  const env = { ASSETS: { fetch: async () => new Response("site") }, ROOMS: { idFromName: (n: string) => n, get: () => ({ fetch: async () => new Response("room") }) } };
  const join = (path: string, origin?: string, e: Record<string, unknown> = env) =>
    worker.fetch(new Request(`https://v4.example${path}`, { headers: { Upgrade: "websocket", ...(origin ? { Origin: origin } : {}) } }), e);
  const q = `?peer=p1&key=${"k".repeat(24)}`;
  assert.equal(await (await join(`/signal/v1/abcd1234${q}`, "https://v4.example")).text(), "room");
  assert.equal((await join(`/signal/v1/abcd1234${q}`, "https://evil.example")).status, 403, "another site's page");
  assert.equal((await join(`/signal/v1/abcd1234${q}`)).status, 403, "no Origin at all");
  assert.equal(await (await join(`/signal/abcd1234${q}`, "https://v4.example")).text(), "site", "the unversioned path is not a room");
  assert.equal(await (await join(`/signal/v1/abcd1234${q}`, "https://beta.example", { ...env, RELAY_ORIGINS: "https://beta.example, https://x.example" })).text(), "room", "a listed origin");
  const url = (u: string) => new URL(u);
  assert.ok(originOk("http://localhost:5173", url("http://localhost:8787/signal/v1/abcd"), ""), "localhost to localhost, for wrangler dev");
  assert.ok(!originOk("http://localhost:5173", url("https://v4.example/signal/v1/abcd"), ""), "never localhost to the live site");
  assert.ok(!originOk("null", url("https://v4.example/"), ""));
});

test("a player screen that floods the room is refused once and not passed on; the GM is not limited", () => {
  const st = fakeState();
  const room = new SignalRoom(st);
  const [gm, p] = ["gm", "p"].map((t) => {
    const s = sock(t);
    st.acceptWebSocket(s, [t]);
    return s;
  });
  for (let i = 0; i < 1000; i++) room.webSocketMessage(p, JSON.stringify({ t: "hello", i }));
  const passed = gm!.sent.length;
  assert.ok(passed >= 300 && passed <= 400, `the room passed ${passed} of a player's 1000 messages`);
  const told = p!.sent.map((x) => JSON.parse(x)).filter((m) => m.t === "refused" && m.from === "room");
  assert.equal(told.length, 1, "told once, not answered with a flood");
  for (let i = 0; i < 1000; i++) room.webSocketMessage(gm, JSON.stringify({ t: "part", i }));
  assert.equal(p!.sent.length, 1 + 1000, "every GM message reaches the player");
});

test("a full room still takes back a screen it holds and the GM, and limits new screen ids", async () => {
  const st = fakeState() as ReturnType<typeof fakeState> & { storage: Record<string, unknown> };
  const kept = new Map<string, unknown>();
  st.storage = { get: async (k: string) => kept.get(k), put: async (k: string, v: unknown) => void kept.set(k, v), setAlarm: async () => {}, getAlarm: async () => 1, deleteAll: async () => kept.clear() };
  const g = globalThis as unknown as { WebSocketPair?: unknown; Response: typeof Response };
  const RealResponse = g.Response;
  g.WebSocketPair = class {
    0 = sock("client");
    1 = sock("server");
  };
  g.Response = class extends RealResponse {
    constructor(body: BodyInit | null, init?: ResponseInit & { webSocket?: unknown }) {
      super(body, init?.status === 101 ? { status: 200 } : init);
    }
  } as typeof Response;
  try {
    const room = new SignalRoom(st);
    const join = (peer: string, key: string) => room.fetch(new Request(`https://x/signal/v1/abcd1234?peer=${peer}&key=${key}`));
    let refused = 0;
    for (let i = 0; i < 40; i++) if ((await join(`p${i}`, `${i}`.padEnd(24, "k"))).status === 429) refused++;
    assert.equal(st.socks.length, 30, "no more than thirty new screen ids a minute");
    assert.equal(refused, 10);
    assert.equal((await join("p3", "3".padEnd(24, "k"))).status, 200, "a screen the room holds comes back");
    assert.equal((await join("gm", "g".repeat(32))).status, 200, "the GM joins");
  } finally {
    g.Response = RealResponse;
    delete g.WebSocketPair;
  }
});

test("sector data: only named reads pass, answers carry attribution and are cached", async () => {
  const { tmapUpstream, ATTRIBUTION } = await import("../../worker/index.js");
  const u = (p: string) => tmapUpstream(new URL(`https://v4.example${p}`));
  assert.equal(u("/tmap/sector?sector=Spinward Marches&subsector=C").url, "https://travellermap.com/api/sec?sector=Spinward+Marches&type=TabDelimited&subsector=C");
  assert.equal(u("/tmap/metadata?sector=Deneb").url, "https://travellermap.com/api/metadata?sector=Deneb");
  assert.match(u("/tmap/sectors").url, /api\/universe/);
  assert.ok(u("/tmap/sector?sector=../../etc").error);
  assert.ok(u("/tmap/sector?sector=Deneb&subsector=Q").error);
  assert.ok(u("/tmap/anything?url=https://evil.example").error);

  const calls: string[] = [];
  const store = new Map<string, Response>();
  const deps = {
    fetch: async (url: string) => {
      calls.push(url);
      return url.includes("Nowhere") ? new Response("", { status: 404 }) : new Response("Sector\tSS\tHex\n", { status: 200, headers: { "content-type": "text/plain" } });
    },
    cache: {
      match: async (r: Request) => store.get(r.url)?.clone(),
      put: async (r: Request, res: Response) => void store.set(r.url, res),
    },
  };
  const get = (p: string, method = "GET") => worker.fetch(new Request(`https://v4.example${p}`, { method }), {}, {}, deps);
  const a = await get("/tmap/sector?sector=Deneb");
  assert.equal(a.status, 200);
  assert.equal(a.headers.get("x-attribution"), ATTRIBUTION);
  assert.match(await a.text(), /^Sector/);
  await get("/tmap/sector?sector=Deneb");
  assert.equal(calls.length, 1, "the second read comes from the cache");
  assert.equal((await get("/tmap/sector?sector=Nowhere")).status, 404);
  assert.equal((await get("/tmap/sector?sector=Deneb", "POST")).status, 405);
  assert.equal((await get("/tmap/sector?sector=<script>")).status, 400);
});

test("sector data is always served as plain text, whatever the upstream says it is", async () => {
  const deps = { fetch: async () => new Response("<html><script>1</script></html>", { status: 200, headers: { "content-type": "text/html" } }), cache: undefined };
  const res = await worker.fetch(new Request("https://v4.example/tmap/metadata?sector=Deneb"), {}, {}, deps);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "text/plain; charset=utf-8");
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
});

test("the client asks the Worker by name and keeps the attribution", async () => {
  const { fetchSector, sectorPath } = await import("../../packages/ui-contract/src/sector-fetch.ts");
  assert.equal(sectorPath("Spinward Marches", "C"), "/tmap/sector?sector=Spinward+Marches&subsector=C");
  const deps = { fetch: async () => new Response("Sector\tHex\n", { status: 200 }), cache: undefined };
  const via = (u: string) => worker.fetch(new Request(`https://v4.example${u}`), {}, {}, deps);
  const s = await fetchSector(via, "Deneb", "B");
  assert.equal(s.source, "Deneb, subsector B");
  assert.match(s.attribution, /travellermap\.com/);
  const none = { fetch: async () => new Response("", { status: 404 }), cache: undefined };
  await assert.rejects(fetchSector((u: string) => worker.fetch(new Request(`https://v4.example${u}`), {}, {}, none), "Nowhere"), /no sector called Nowhere/);
});

test("the client fetches a sector's metadata for its routes, or goes on without it", async () => {
  const { fetchMetadata, metadataPath } = await import("../../packages/ui-contract/src/sector-fetch.ts");
  assert.equal(metadataPath("Spinward Marches"), "/tmap/metadata?sector=Spinward+Marches");
  const xml = '<Sector><Routes><Route Start="0101" End="0202"/></Routes></Sector>';
  const ok = { fetch: async () => new Response(xml, { status: 200 }), cache: undefined };
  const via = (deps: unknown) => (u: string) => worker.fetch(new Request(`https://v4.example${u}`), {}, {}, deps);
  assert.equal(await fetchMetadata(via(ok), "Deneb"), xml);
  const none = { fetch: async () => new Response("", { status: 404 }), cache: undefined };
  assert.equal(await fetchMetadata(via(none), "Nowhere"), null);
  assert.equal(await fetchMetadata(async () => { throw new Error("offline"); }, "Deneb"), null);
});
