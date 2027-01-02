// The app kept on this device (OF1; Alex, 2 Jan 2027: "It proves to them that there is no server ... because they can run
// it entirely locally"). This worker exists only once a person has pressed Keep the app on this device: a plain
// visit never registers it, and nor does installing the app. It holds one whole build, every file checked against the SHA-256 the build lists
// (offline.json, written by scripts/build-offline.mjs), and answers the page from there, so the app opens with no
// connection. It never answers from two builds: a new one is fetched whole beside the old, and takes over only when no
// window of the app is open, or when the one open window asks.
//
// A newer build is never fetched unasked. The browser looks at this file by itself when the app opens; if it has
// changed, `install` runs, tells the page what the new build would cost, and stops there unless the person asked for that
// build or chose to keep it up to date.
//
// LIST is the SHA-256 of offline.json: it makes this file differ with every build, and the list is checked against it.
const LIST = "__LIST__";
const PREFIX = "sse4-app-";
const MINE = PREFIX + LIST.slice(0, 16);
const NOTES = "sse4-app-notes";
const ROOT = new URL("./", self.location.href);
const at = (path) => new URL(path, ROOT).href;
const LISTED = at("offline.json");

const hex = async (bytes) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (b) => b.toString(16).padStart(2, "0")).join("");

async function tell(message) {
  for (const c of await self.clients.matchAll({ type: "window", includeUncontrolled: true })) c.postMessage({ sse4App: true, ...message });
}

/** What the page wrote down: `wanted` (a list's hash the person asked for) and `always` (keep it up to date). */
async function notes() {
  const r = await (await caches.open(NOTES)).match(at("notes"));
  return r ? r.json() : {};
}

async function readList() {
  const r = await fetch(LISTED, { cache: "no-store" });
  if (!r.ok) throw new Error(`the site would not give its list of files (${r.status})`);
  const bytes = await r.arrayBuffer();
  // Another build was published between this file and its list: the browser tries again the next time the app opens.
  if ((await hex(bytes)) !== LIST) throw new Error("the site changed while this was being fetched; try again");
  return { list: JSON.parse(new TextDecoder().decode(bytes)), bytes };
}

/** The whole builds kept here (each holds its own list), newest first is not known: only whether a file is in one. */
async function otherBuilds() {
  const out = [];
  for (const name of await caches.keys()) {
    if (!name.startsWith(PREFIX) || name === NOTES || name === MINE) continue;
    const cache = await caches.open(name);
    const r = await cache.match(LISTED);
    if (r) out.push({ cache, list: await r.json() });
  }
  return out;
}

/** The files of this build not on this device yet, and those an earlier build here already holds byte for byte. */
async function missing(list, cache) {
  const have = new Set((await cache.keys()).map((r) => r.url));
  // The site's headers (its security policy above all) are kept with each file, so a change to them fetches afresh.
  const others = (await otherBuilds()).filter((o) => o.list.headers === list.headers);
  const held = new Map();
  for (const o of others) for (const f of o.list.files) held.set(`${f.path} ${f.sha256}`, o.cache);
  const need = [];
  const copy = [];
  for (const f of list.files) {
    if (have.has(at(f.path))) continue;
    const from = held.get(`${f.path} ${f.sha256}`);
    if (from) copy.push([f, from]);
    else need.push(f);
  }
  return { need, copy };
}

async function fetchFile(f, cache) {
  // Cloudflare answers x.html by sending the reader to x; a page may not be answered with a redirected reply, so the
  // file is kept as a plain one under its own name.
  const r = await fetch(at(f.path), { cache: "no-cache" });
  if (!r.ok) throw new Error(`${f.path} did not arrive (${r.status})`);
  const kept = r.redirected ? null : r.clone();
  const bytes = await r.arrayBuffer();
  if ((await hex(bytes)) !== f.sha256) throw new Error(`${f.path} is not the file this build lists; try again`);
  const headers = new Headers(r.headers);
  for (const h of ["content-encoding", "content-length", "transfer-encoding"]) headers.delete(h);
  await cache.put(at(f.path), kept ?? new Response(bytes, { headers }));
}

async function keepBuild() {
  const { list, bytes } = await readList();
  const cache = await caches.open(MINE);
  const { need, copy } = await missing(list, cache);
  const size = need.reduce((n, f) => n + f.send, 0);
  const update = !!self.registration.active;
  if (update) {
    const n = await notes();
    if (!n.always && n.wanted !== LIST) {
      await caches.delete(MINE);
      // Written down as well as told: a page that opens later still knows.
      await (await caches.open(NOTES)).put(at("offered"), new Response(JSON.stringify({ id: LIST, size })));
      await tell({ kind: "offered", id: LIST, commit: list.commit, size });
      throw Object.assign(new Error("a newer build is out; it is fetched when the person asks"), { offered: true });
    }
  }
  await tell({ kind: "progress", done: 0, size });
  for (const [f, from] of copy) {
    const r = await from.match(at(f.path));
    if (r) await cache.put(at(f.path), r);
    else need.push(f);
  }
  let done = 0;
  const queue = [...need].sort((a, b) => b.send - a.send);
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let f; (f = queue.shift()); ) {
      await fetchFile(f, cache);
      done += f.send;
      await tell({ kind: "progress", done, size });
    }
  }));
  // The list goes in last: a build without it here is not whole, and is never offered as kept.
  await cache.put(LISTED, new Response(bytes, { headers: { "content-type": "application/json" } }));
}

self.addEventListener("install", (e) =>
  e.waitUntil(
    keepBuild().then(
      () => tell({ kind: "kept", id: LIST }),
      async (err) => {
        // What did arrive stays, so the next try takes up where this one stopped.
        if (!err?.offered) await tell({ kind: "stopped", why: String(err?.message ?? err) });
        throw err;
      },
    ),
  ),
);

self.addEventListener("activate", (e) =>
  e.waitUntil(
    (async () => {
      // This build is now the one in use, and no window is on an older one: those go.
      for (const name of await caches.keys()) if (name.startsWith(PREFIX) && name !== MINE && name !== NOTES) await caches.delete(name);
      await (await caches.open(NOTES)).delete(at("offered"));
    })(),
  ),
);

self.addEventListener("message", (e) => {
  const m = e.data;
  const answer = (v) => e.ports[0]?.postMessage(v);
  if (m?.ask === "switch") {
    e.waitUntil(
      (async () => {
        const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
        // With other windows open the old build is still in use there, and two builds must never answer one page.
        if (open.length > 1) return answer({ others: open.length - 1 });
        answer({ others: 0 });
        await self.skipWaiting();
      })(),
    );
  }
  // A page that was loaded from the very build now kept is answered from it at once; any other waits for its next opening.
  if (m?.ask === "claim") e.waitUntil(caches.match(LISTED, { cacheName: MINE }).then(async (r) => {
    const same = !!r && (await r.json()).commit === m.commit;
    if (same) await self.clients.claim();
    answer({ claimed: same });
  }));
});

/** The listed name a page's address stands for: "/" is index.html, and Cloudflare writes players.html as /players. */
function pageName(url) {
  const path = url.pathname.slice(ROOT.pathname.length);
  return path === "" ? "index.html" : /\.[a-z0-9]+$/i.test(path) || path.endsWith("/") ? path : `${path}.html`;
}

/** The way back, whatever state the kept app is in: any page of it opened with ?live comes from the site, and the kept
 * copy goes once the site has answered. With no connection the kept copy still opens. */
async function backToSite(r, kept) {
  try {
    const live = await fetch(r);
    if (!live.ok && live.type !== "opaqueredirect") throw new Error("the site did not answer");
    for (const name of await caches.keys()) if (name.startsWith(PREFIX)) await caches.delete(name);
    await self.registration.unregister();
    return live;
  } catch {
    return (await caches.match(kept, { cacheName: MINE, ignoreVary: true })) ?? Response.error();
  }
}

self.addEventListener("fetch", (e) => {
  const r = e.request;
  if (r.method !== "GET") return;
  const url = new URL(r.url);
  if (url.origin !== ROOT.origin || !url.pathname.startsWith(ROOT.pathname)) return;
  // A page asking the site itself what it runs now (build.json, offline.json) says no-store: never answered from here.
  if (r.cache === "no-store") return;
  const key = r.mode === "navigate" || url.pathname === ROOT.pathname ? at(pageName(url)) : url.origin + url.pathname;
  if (r.mode === "navigate" && url.searchParams.has("live")) return e.respondWith(backToSite(r, key));
  e.respondWith(caches.match(key, { cacheName: MINE, ignoreVary: true }).then((hit) => hit ?? fetch(r)));
});
