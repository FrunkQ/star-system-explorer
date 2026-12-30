// A big opening handover through the real relay room (worker/index.js), the relay client (p2p.ts relayHub) and a
// stand-in for the sockets between them. With the Sol today pack stacked (5.4 million characters, past the room's
// four million) the room used to drop both the live event and the opening manifest, and nobody was told (6 Dec 2026).
// Now a long message goes in parts and is joined again: a player in the room and one joining late are in step with the
// GM by state hash. Anything the room still refuses is said back to the sender, and parts that go missing make the
// player ask again.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
// @ts-expect-error plain JS Worker module
import { SignalRoom } from "../../worker/index.js";
import { bundlePack } from "../../packages/ui-contract/src/pack-bundle.ts";
import { Session } from "../../packages/ui-contract/src/session.ts";
import { gmSeat, tableSeat } from "../../packages/ui-contract/src/seat.ts";
import { GmHost, PART_CHARS, PART_WIRE_MAX, PlayerReplica, ZIP_ABOVE, partJoiner, relayHub, splitWire, wireOut, type Manifest, type Wire } from "../../packages/ui-contract/src/p2p.ts";
import type { Json } from "../../packages/ui-contract/src/json.ts";
import { inStep } from "../../packages/ui-contract/test/in-step.ts";
import { nodeKernel } from "../../packages/ui-contract/test/node-kernel.ts";

const root = new URL("../../", import.meta.url);
const dir = new URL("store-packs/sol-today/", root);
const readIn = (dir: URL) => (p: string): Json | null => {
  try {
    return JSON.parse(readFileSync(new URL(p, dir), "utf8"));
  } catch {
    return null;
  }
};
const listIn = (dir: URL) => {
  const list = (d: string): string[] => {
    const dd = d.endsWith("/") ? d : `${d}/`;
    return readdirSync(new URL(dd, dir)).flatMap((f) => (statSync(new URL(dd + f, dir)).isDirectory() ? list(`${dd}${f}/`) : f.endsWith(".json") ? [dd + f] : []));
  };
  return list;
};
const read = readIn(dir);
const list = listIn(dir);
// Sol today needs its parts and craft pack below it (Alex 15 Dec 2026: packs stay separate).
const partsDir = new URL("store-packs/spaceflight-parts/", root);
const MAX = 4 * 1024 * 1024;

type Sock = { tag: string; send(s: string): void; close(): void };
/** One relay room and WebSocket stand-ins that reach it, so relayHub runs unchanged against the real room. */
function roomWithSockets() {
  const socks: Sock[] = [];
  const state = {
    acceptWebSocket: () => undefined,
    getWebSockets: (tag?: string) => socks.filter((s) => tag === undefined || s.tag === tag),
    getTags: (ws: Sock) => [ws.tag],
  };
  const room = new SignalRoom(state);
  const longest = { chars: 0, total: 0 };
  class FakeSocket {
    readyState = 0;
    onopen: (() => void) | null = null;
    onmessage: ((e: { data: string }) => void) | null = null;
    onclose: (() => void) | null = null;
    #sock: Sock;
    constructor(url: URL) {
      const tag = url.searchParams.get("peer")!;
      this.#sock = { tag, send: (s) => queueMicrotask(() => this.onmessage?.({ data: s })), close: () => undefined };
      socks.push(this.#sock);
      queueMicrotask(() => {
        this.readyState = 1;
        this.onopen?.();
      });
    }
    send(text: string) {
      longest.chars = Math.max(longest.chars, text.length);
      longest.total += text.length;
      queueMicrotask(() => room.webSocketMessage(this.#sock, text));
    }
    close() {}
  }
  return { FakeSocket, longest };
}

async function until(f: () => boolean, what: string, ms = 120000) {
  for (let i = 0; i < ms / 20; i++) {
    if (f()) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  assert.fail(`timed out waiting for ${what}`);
}

test("Sol today stacked: the change and the opening handover reach players through the real room, in parts", async () => {
  const sol = bundlePack(read("pack.json"), read, list);
  assert.deepEqual(sol.problems, []);
  const parts = bundlePack(readIn(partsDir)("pack.json"), readIn(partsDir), listIn(partsDir));
  assert.deepEqual(parts.problems, []);
  assert.ok(JSON.stringify(sol.pack).length > MAX, "the pack is past what one room message carries, as on 6 Dec");
  const { FakeSocket, longest } = roomWithSockets();
  const saved = (globalThis as { WebSocket?: unknown }).WebSocket;
  (globalThis as { WebSocket?: unknown }).WebSocket = FakeSocket;
  const ks: ReturnType<typeof nodeKernel>[] = [];
  const kernel = () => {
    const k = nodeKernel();
    ks.push(k);
    return k;
  };
  const hubs: { close(): void }[] = [];
  try {
    const base = JSON.parse(readFileSync(new URL("packs/base-physics/pack.json", root), "utf8"));
    const universe = { id: "kestrel", seed: "k" };
    const gk = kernel();
    const gm = await Session.open(gk.client, gmSeat(), universe, [base], gk.scratch);
    const version = await gm.kernelVersion();
    const gmHub = relayHub("http://room.test/", "abcd1234", "gm");
    hubs.push(gmHub);
    const host = new GmHost(gm, gmHub, { run: "r", kernel: version, app: "a", universe, packs: [base], opening_hash: await gm.stateHash(), clock_yr: 0 });
    const open = async (m: Manifest) => {
      const k = kernel();
      return Session.open(k.client, tableSeat(), m.universe, m.packs, k.scratch);
    };
    const player = (id: string) => {
      const hub = relayHub("http://room.test/", "abcd1234", id);
      hubs.push(hub);
      const p = new PlayerReplica(hub, open, { kernel: version, app: "a", now: () => 0 });
      p.join();
      return p;
    };
    const a = player("p1");
    await until(() => a.status.state === "live", "the first player to join");
    // Live: Sol today stacked while the player watches.
    assert.equal((await gm.send({ kind: "stack_packs", packs: [parts.pack, sol.pack] })).status, "applied");
    await inStep(host, "p1", a, "the player to take the new packs");
    assert.deepEqual(a.session!.stack().added.map((p) => p.id), [parts.pack, sol.pack].map((p) => (p as { id: string }).id));
    // The opening handover: a player joining now gets a manifest carrying the pack.
    assert.ok(JSON.stringify(host.manifest()).length > MAX);
    const before = longest.total;
    const late = player("p2");
    await until(() => late.status.state !== "joining", "the late joiner");
    assert.equal(late.status.state, "live", JSON.stringify(late.status));
    await inStep(host, "p2", late, "the late joiner in step");
    assert.equal(late.session!.stack().hash, a.session!.stack().hash);
    // What the packs hold for the GM to put into play stays at home.
    assert.ok(!JSON.stringify(late.session!.stack()).includes('"postcard_sets"'));
    assert.ok(longest.chars <= PART_WIRE_MAX, `no message to the room past one part (${longest.chars})`);
    // Zipped (save size, 6 Dec 2026): the 5.5 million character handover goes as well under a quarter of that.
    const handover = longest.total - before;
    assert.ok(handover < JSON.stringify(host.manifest()).length / 4, `the handover travels zipped: ${handover} characters`);
    assert.equal(host.state().problem, undefined);
  } finally {
    (globalThis as { WebSocket?: unknown }).WebSocket = saved;
    hubs.forEach((h) => h.close());
    for (const k of ks) await k.close();
  }
});

test("the room refuses an oversized message back to its sender, never in silence", () => {
  const st = { socks: [] as (Sock & { sent: string[] })[], acceptWebSocket() {}, getWebSockets(t?: string) { return this.socks.filter((s) => t === undefined || s.tag === t); }, getTags: (w: Sock) => [w.tag] };
  const mk = (tag: string) => {
    const s = { tag, sent: [] as string[], send(x: string) { s.sent.push(x); }, close() {} };
    st.socks.push(s);
    return s;
  };
  const gm = mk("gm");
  const p = mk("p1");
  new SignalRoom(st).webSocketMessage(gm, JSON.stringify({ t: "manifest", to: "p1", pad: "x".repeat(MAX) }));
  assert.equal(p.sent.length, 0);
  assert.equal(gm.sent.length, 1);
  const back = JSON.parse(gm.sent[0]!);
  assert.equal(back.t, "refused");
  assert.match(back.reason, /past the room/);
});

test("parts: joined in order, addressed like their message; a missing part is reported, not waited on", () => {
  const text = JSON.stringify({ t: "manifest", to: "p1", pad: "y".repeat(PART_CHARS * 2 + 7) });
  const parts = splitWire(text, "gm.1");
  assert.equal(parts.length, 3);
  assert.ok(parts.every((x) => JSON.parse(x).to === "p1"), "each part goes only where its message goes");
  const join = partJoiner();
  const got = parts.map((x) => join({ ...JSON.parse(x), from: "gm" }, x));
  assert.deepEqual(got.slice(0, 2), [null, null]);
  assert.deepEqual(got[2], { text });
  const again = partJoiner();
  assert.equal(again({ ...JSON.parse(parts[0]!), from: "gm" }, parts[0]!), null);
  assert.ok("broken" in (again({ ...JSON.parse(parts[2]!), from: "gm" }, parts[2]!) as object), "part 3 without part 2 is broken");
  assert.deepEqual(splitWire('{"t":"beat"}', "x"), ['{"t":"beat"}'], "a short message goes as itself");
  const w: Wire = { t: "broken", reason: "r" };
  assert.equal(w.t, "broken");
});

test("zipped: a long message goes gzipped in marked parts and comes back whole; a short one goes as itself", async () => {
  const { gunzipText } = await import("../../packages/ui-contract/src/zip.ts");
  const { fromBase64 } = await import("../../packages/ui-contract/src/chronicle-pack.ts");
  const long = { t: "manifest", to: "p1", pad: "abc".repeat(ZIP_ABOVE) } as unknown as Wire;
  const parts = await wireOut(long, "gm.9");
  const first = JSON.parse(parts[0]!);
  assert.equal(first.z, true);
  assert.equal(first.to, "p1", "a zipped part keeps its message's address");
  assert.ok(parts.join("").length < JSON.stringify(long).length / 10);
  const join = partJoiner();
  let got: ReturnType<ReturnType<typeof partJoiner>> = null;
  for (const t of parts) got = join(JSON.parse(t), t);
  assert.ok(got && "text" in got && got.z);
  assert.deepEqual(JSON.parse(await gunzipText(fromBase64(got.text))), long);
  assert.deepEqual(await wireOut({ t: "beat" } as unknown as Wire, "x"), ['{"t":"beat"}']);
});
