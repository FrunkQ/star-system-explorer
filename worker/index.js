// The v4 site's Worker (H9.2): serves the built site from dist/ and relays
// signalling for player rooms. A room is one Durable Object that forwards
// messages between the sockets joined to it (the GM and the players' screens)
// and stores no campaign data: the only thing a room keeps is a hash of each
// screen's key, cleared a week after the room's first claim.
//
//   GET /signal/v1/<room>?peer=<id>&key=<k>  (WebSocket)  join a room as <id>.
//     The path carries the relay's version: a change that old screens could not
//     follow takes a new path. Only a page on this site may join (its Origin
//     header must be this site's, or one listed in RELAY_ORIGINS; localhost may
//     join a relay on localhost, for `wrangler dev`).
//     Every screen joins with a key of its own. The first to join under an id
//     claims it; a later join under that id (a reconnect) must bring the same
//     key or is refused (403). So no screen can take over another's id: not
//     the GM's (`gm`), and not a player screen's, whose id the room's
//     messages show to everyone.
//   Messages are JSON objects; the room adds `from`. One with `to` goes to that
//   peer only; others go to every other peer. When a peer leaves, the others
//   hear { t: "left", from }. A message over MAX_BYTES is refused back to its
//   sender ({ t: "refused", reason }); screens split longer ones into parts.
//   Each player screen may send at most RATE_MSGS messages and RATE_CHARS
//   characters in RATE_MS; past that its messages are refused back to it (once)
//   and not passed on. The GM's screen, which serves the table, is not limited.
//   A room takes at most NEW_IDS_PER_MIN new screen ids a minute, and a full
//   room still lets a screen it already holds (the GM's above all) reconnect.
//
// It also fetches community sector data for the Traveller pack's importer
// (handoff 7A part 4) on the user's request, so browsers need no cross-origin
// access, and caches it for a day. Only these reads, by name, are passed on:
//
//   GET /tmap/sectors                         the sector list (JSON)
//   GET /tmap/sector?sector=<name>[&subsector=<A-P>]   T5 tab-delimited worlds
//   GET /tmap/metadata?sector=<name>          sector metadata (XML)
//
// Every answer carries the data's attribution. No campaign data is sent.
//
// And it is the kernel's safety net (size review, 27 Dec 2026). Kernels are named by their hash; one that is among the
// site's files is served without this Worker. One that is not (the last build's, asked for by a page that was starting as
// a deploy landed, or one over Cloudflare's 25 MiB limit for a site file) comes from the KERNELS bucket. Without that bucket the
// answer is the site's own 404, as before.
//
//   GET /kernel/wasm/<sha256>.wasm   the kernel; <sha256>.js, its glue
//
// The page's own code has the same net (28 Dec 2026). Every build names its code by content, and a page fetches much of
// it only when a view needs it, so a page left open across a deploy asks for names the new site no longer has. Those come
// from the same bucket, under assets/ (scripts/keep-kernel.mjs), so an open page works on until its reader reloads it.
//
//   GET /assets/<name>-<hash>.js or .css
//   GET /kernel/builtin/files/<hash>-<name>   what the engine reads: packs, names, surfaces (under builtin/)
//
// An hourly timer reports what that bucket could do without (worker/clear-out.js). It deletes nothing.

import { hourly } from "./clear-out.js";

export const RELAY_PATH = "/signal/v1/";
const ROOM = /^\/signal\/v1\/([a-z0-9]{4,40})$/;
const PEER = /^[a-z0-9-]{1,40}$/;
const GM = "gm";
const KEY = /^[A-Za-z0-9_-]{16,64}$/;
const CLAIM_MS = 7 * 86400 * 1000;
const MAX_PEERS = 32;
const MAX_BYTES = 4 * 1024 * 1024;
const RATE_MS = 10_000;
const RATE_MSGS = 400;
const RATE_CHARS = 8 * MAX_BYTES;
const NEW_IDS_PER_MIN = 30;
const LOCAL = /^(localhost|127\.0\.0\.1)$/;

/** May a page from this Origin join a room on this site? Its own site, a listed origin, or localhost to localhost. */
export function originOk(origin, url, listed = "") {
  if (!origin) return false;
  if (origin === url.origin) return true;
  if (listed.split(",").map((x) => x.trim()).filter(Boolean).includes(origin)) return true;
  try {
    const o = new URL(origin);
    return LOCAL.test(o.hostname) && LOCAL.test(url.hostname) && (o.protocol === "http:" || o.protocol === "https:");
  } catch {
    return false;
  }
}

const TMAP = "https://travellermap.com";
const SECTOR = /^[A-Za-z0-9 '\-.]{1,40}$/;
const SUBSECTOR = /^[A-P]$/;
const DAY_S = 86400;
export const ATTRIBUTION = "Sector data from the Traveller Map (travellermap.com); see that site for its terms of use and the trademark notice.";

/** The upstream URL for a /tmap/ request, or an error. */
export function tmapUpstream(url) {
  const q = url.searchParams;
  const sector = q.get("sector") ?? "";
  switch (url.pathname) {
    case "/tmap/sectors":
      return { url: `${TMAP}/api/universe?requireData=1` };
    case "/tmap/sector": {
      if (!SECTOR.test(sector)) return { error: "a sector name is letters, digits, spaces and ' - . only" };
      const sub = q.get("subsector");
      if (sub !== null && !SUBSECTOR.test(sub)) return { error: "a subsector is one letter A to P" };
      const u = new URL(`${TMAP}/api/sec`);
      u.searchParams.set("sector", sector);
      u.searchParams.set("type", "TabDelimited");
      if (sub) u.searchParams.set("subsector", sub);
      return { url: u.toString() };
    }
    case "/tmap/metadata": {
      if (!SECTOR.test(sector)) return { error: "a sector name is letters, digits, spaces and ' - . only" };
      const u = new URL(`${TMAP}/api/metadata`);
      u.searchParams.set("sector", sector);
      return { url: u.toString() };
    }
    default:
      return { error: "unknown sector data request" };
  }
}

async function tmap(request, deps) {
  const plain = (status, text) =>
    new Response(text, { status, headers: { "content-type": "text/plain; charset=utf-8", "x-attribution": ATTRIBUTION } });
  if (request.method !== "GET") return plain(405, "GET only");
  const up = tmapUpstream(new URL(request.url));
  if (up.error) return plain(400, up.error);
  const cache = deps.cache;
  const key = new Request(up.url);
  const hit = cache ? await cache.match(key) : undefined;
  if (hit) return hit;
  let res;
  try {
    res = await deps.fetch(up.url, { headers: { "user-agent": "StarSystemExplorer-v4", accept: "*/*" } });
  } catch {
    return plain(502, "the Traveller Map could not be reached");
  }
  if (!res.ok) return plain(res.status === 404 ? 404 : 502, res.status === 404 ? "no such sector" : `the Traveller Map answered ${res.status}`);
  const out = new Response(await res.text(), {
    status: 200,
    headers: {
      // Always plain text, never sniffed: whatever the Traveller Map answers (JSON, tab text, XML, or an HTML error
      // page) is data for the importer, and must never be served as a page or picture on this site's origin.
      "content-type": "text/plain; charset=utf-8",
      "x-content-type-options": "nosniff",
      "cache-control": `public, max-age=${DAY_S}`,
      "x-attribution": ATTRIBUTION,
    },
  });
  if (cache) await cache.put(key, out.clone());
  return out;
}

const KERNEL = /^\/kernel\/wasm\/([0-9a-f]{64}\.(?:wasm|js))$/;

/** A kernel the site's files do not hold, from the bucket (kept at the edge after the first ask), or undefined. */
async function keptKernel(request, name, env, ctx, cache) {
  if (!env.KERNELS || request.method !== "GET") return undefined;
  const key = new Request(new URL(request.url).origin + `/kernel/wasm/${name}`);
  const hit = await cache?.match(key);
  if (hit) return hit;
  const object = await env.KERNELS.get(name);
  if (!object) return undefined;
  // application/wasm: browsers compile it as it arrives, and Cloudflare compresses it for those that ask. The bytes
  // never change under this name; the page checks them against the hash all the same.
  const headers = {
    "content-type": name.endsWith(".js") ? "text/javascript" : "application/wasm",
    "cache-control": "public, max-age=31536000, immutable",
    "x-content-type-options": "nosniff",
    etag: object.httpEtag,
  };
  // The edge's copy is read from the bucket again, not cloned from this answer: a clone holds in memory all that a slow
  // reader has not taken yet, and a kernel over 25 MiB comes this way for every first visit.
  if (cache) ctx?.waitUntil(env.KERNELS.get(name).then((o) => o && cache.put(key, new Response(o.body, { headers }))));
  return new Response(object.body, { headers });
}

/** A site file whose name is its content's hash. Found, it is kept for ever (dist/_headers); that rule also marks the 404
 * for one that is not there, which a browser would then keep for a year, so a miss is never stored. */
async function hashedAsset(request, env) {
  const res = await env.ASSETS.fetch(request);
  if (res.status !== 404) return res;
  const miss = new Response(res.body, res);
  miss.headers.set("cache-control", "no-store");
  return miss;
}

// Vite's names: <name>-<8 characters of hash>.<ext>. Fonts are left out: they do not change, and a page has a fallback.
const ASSET = /^\/assets\/([A-Za-z0-9_.-]+-[A-Za-z0-9_-]{8}\.(?:js|css))$/;

// What the kernel reads (scripts/build-builtin.mjs): <16 of hash>-<name>, named by the page's own index.
const BUILTIN = /^\/kernel\/builtin\/files\/([0-9a-f]{16}-[A-Za-z0-9_.-]+)$/;
const TYPES = { js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8", json: "application/json" };

/** A page's own file: the site's, or an earlier build's from the bucket. The site's 404 carries the site's headers
 * (dist/_headers), and the kept file takes them, so a worker started from one runs under the same security policy. */
async function pageAsset(request, kept, env, ctx, cache) {
  const site = await hashedAsset(request, env);
  if (site.status !== 404 || !env.KERNELS || request.method !== "GET") return site;
  const key = new Request(new URL(request.url).origin + new URL(request.url).pathname);
  const hit = await cache?.match(key);
  if (hit) return hit;
  const object = await env.KERNELS.get(kept);
  if (!object) return site;
  const headers = new Headers({
    "content-type": TYPES[kept.split(".").pop()] ?? "application/octet-stream",
    "cache-control": "public, max-age=31536000, immutable",
    "x-content-type-options": "nosniff",
    etag: object.httpEtag,
  });
  for (const h of ["content-security-policy", "referrer-policy"]) if (site.headers.has(h)) headers.set(h, site.headers.get(h));
  const out = new Response(object.body, { headers });
  if (cache) ctx?.waitUntil(cache.put(key, out.clone()));
  return out;
}

export default {
  async scheduled(event, env) {
    await hourly(env, event.scheduledTime);
  },
  async fetch(request, env, ctx, deps) {
    const url = new URL(request.url);
    const cache = deps ? deps.cache : typeof caches !== "undefined" ? caches.default : undefined;
    const kernel = KERNEL.exec(url.pathname);
    if (kernel) return (await keptKernel(request, kernel[1], env, ctx, cache)) ?? hashedAsset(request, env);
    const asset = ASSET.exec(url.pathname);
    if (asset) return pageAsset(request, `assets/${asset[1]}`, env, ctx, cache);
    const builtin = BUILTIN.exec(url.pathname);
    if (builtin) return pageAsset(request, `builtin/${builtin[1]}`, env, ctx, cache);
    if (url.pathname.startsWith("/kernel/builtin/files/")) return hashedAsset(request, env);
    if (url.pathname.startsWith("/tmap/")) {
      return tmap(request, deps ?? { fetch: (u, o) => fetch(u, o), cache });
    }
    const m = ROOM.exec(url.pathname);
    if (!m) return env.ASSETS.fetch(request);
    if (request.headers.get("Upgrade") !== "websocket") return new Response("expected a WebSocket", { status: 426 });
    if (!originOk(request.headers.get("Origin"), url, env.RELAY_ORIGINS)) return new Response("only this site's pages may join its rooms", { status: 403 });
    const peer = url.searchParams.get("peer") ?? "";
    if (!PEER.test(peer)) return new Response("bad peer id", { status: 400 });
    if (!KEY.test(url.searchParams.get("key") ?? "")) return new Response("a screen joins with its key", { status: 403 });
    return env.ROOMS.get(env.ROOMS.idFromName(m[1])).fetch(request);
  },
};

async function keyHash(key) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

export class SignalRoom {
  constructor(state) {
    this.state = state;
    /** Per socket, its sending in the current window (kept in memory; a room woken from sleep starts afresh). */
    this.rate = new Map();
    /** When new screen ids joined, for NEW_IDS_PER_MIN. */
    this.newIds = [];
  }

  async fetch(request) {
    const url = new URL(request.url);
    const peer = url.searchParams.get("peer");
    const key = url.searchParams.get("key") ?? "";
    if (!KEY.test(key)) return new Response("a screen joins with its key", { status: 403 });
    const hash = await keyHash(key);
    // The claim on this id: what the room stored, else the key a live socket under it carries.
    const live = this.state.getWebSockets(peer).map((ws) => this.state.getTags(ws)[1]).find(Boolean);
    const stored = await this.state.storage.get(`peer:${peer}`);
    const claim = stored ?? live;
    if (claim && claim !== hash) return new Response(peer === GM ? "this room already has its GM" : "another screen holds this id", { status: 403 });
    // Full is checked after the key: a screen the room already holds, and the GM, may always come back.
    const held = this.state.getWebSockets(peer).length > 0;
    if (!held && peer !== GM && this.state.getWebSockets().length >= MAX_PEERS) return new Response("room is full", { status: 429 });
    // The GM's id can be claimed only once, so it never waits behind a burst of new screens.
    if (!claim && peer !== GM) {
      const now = Date.now();
      this.newIds = this.newIds.filter((t) => now - t < 60_000);
      if (this.newIds.length >= NEW_IDS_PER_MIN) return new Response("too many new screens at once; try again in a minute", { status: 429 });
      this.newIds.push(now);
    }
    if (!stored) {
      await this.state.storage.put(`peer:${peer}`, hash);
      if ((await this.state.storage.getAlarm?.()) == null) await this.state.storage.setAlarm(Date.now() + CLAIM_MS);
    }
    const tags = [peer, hash];
    // A peer that reconnects replaces its old socket.
    for (const old of this.state.getWebSockets(peer)) old.close(1000, "replaced");
    const pair = new WebSocketPair();
    this.state.acceptWebSocket(pair[1], tags);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  async alarm() {
    await this.state.storage.deleteAll();
  }

  /** Counts a message against its socket's window; the reason it is refused, or null. */
  over(ws, size) {
    // The GM's own screen serves the whole table (a manifest in parts to every screen that joins), so it is not
    // limited here; its id is held by its key. Every other screen is.
    if (this.state.getTags(ws)[0] === GM) return null;
    const now = Date.now();
    let r = this.rate.get(ws);
    if (!r || now - r.t0 >= RATE_MS) this.rate.set(ws, (r = { t0: now, n: 0, chars: 0 }));
    r.n += 1;
    r.chars += size;
    if (r.n <= RATE_MSGS && r.chars <= RATE_CHARS) return null;
    // Told once a window, so a flood is not answered with a flood.
    if (r.told) return "";
    r.told = true;
    return `this screen sent more than the room passes in ${RATE_MS / 1000} seconds (${RATE_MSGS} messages, ${RATE_CHARS} characters); the rest were not passed on`;
  }

  webSocketMessage(ws, data) {
    // Never dropped in silence: the sender is told (screens send longer messages in parts, p2p.ts splitWire).
    const busy = this.over(ws, typeof data === "string" ? data.length : (data?.byteLength ?? 0));
    if (busy === "") return;
    if (busy || typeof data !== "string" || data.length > MAX_BYTES) {
      const reason = busy ?? (typeof data !== "string" ? "the room passes text messages only" : `a message of ${data.length} characters is past the room's ${MAX_BYTES}`);
      try {
        ws.send(JSON.stringify({ t: "refused", from: "room", reason }));
      } catch {
        // a closing socket
      }
      return;
    }
    let msg;
    try {
      msg = JSON.parse(data);
    } catch {
      return;
    }
    if (!msg || typeof msg !== "object" || Array.isArray(msg)) return;
    const from = this.state.getTags(ws)[0];
    const out = JSON.stringify({ ...msg, from });
    const to = typeof msg.to === "string" ? msg.to : null;
    for (const other of to ? this.state.getWebSockets(to) : this.state.getWebSockets()) {
      if (other === ws) continue;
      try {
        other.send(out);
      } catch {
        // a closing socket; its close handler tells the room
      }
    }
  }

  webSocketClose(ws) {
    this.rate.delete(ws);
    const from = this.state.getTags(ws)[0];
    const out = JSON.stringify({ t: "left", from });
    for (const other of this.state.getWebSockets()) if (other !== ws) try { other.send(out); } catch {}
  }

  webSocketError(ws) {
    this.webSocketClose(ws);
  }
}
