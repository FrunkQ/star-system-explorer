// The app kept on a device (OF1; Alex, 2 Jan 2027: "It proves to them that there is no server ... because they can run it
// entirely locally"), in a real browser on the built shell, with the plug really pulled: the site's server is stopped.
// Checked: a plain opening asks only its own site and keeps nothing; packs from Explorers come only on a press, each
// checked, its needs with it; the kept app opens, makes a system and takes a kept pack with nothing to ask; a newer
// build is offered, not fetched, arrives whole, and takes over only when no other window is open; a damaged build never
// does; ?live and our own switch each take the kept app away with its campaign left alone; Clear all takes the lot. Usage: node tests/ui/offline.e2e.mjs [chromium firefox webkit] [--screens <dir>]
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { CSP } from "../../scripts/site-csp.mjs";
import { cli, collectErrors, launch, shooter } from "./harness.mjs";
import "./chart-first.mjs";
import { more } from "./nav.mjs";

const { screens, engines } = cli();
const shot = shooter(screens, { settle: 300 });
const E = "https://explorers.starsystemx.com";
const sha = (b) => createHash("sha256").update(b).digest("hex");

// The store as it answers: one pack of ours, one that needs it, and one whose maker wrote their own terms.
const pack = (id, version, licence, requires = []) => ({ format: "sse.pack/2", id, version, kind: ["universe"], kernel_range: "^0.1", licence, about: { title: id, summary: `Test pack ${id}.` }, ...(requires.length ? { requires } : {}), provides: {} });
const store = [
  pack("sse.test-parts", "1.0.0", "CC-BY-4.0"),
  pack("acme.hull", "1.2.0", "CC-BY-SA-4.0", [{ id: "sse.test-parts", range: "^1" }]),
  pack("fan.own-terms", "0.1.0", "Free to enjoy; ask me before you share it."),
].map((doc) => ({ doc, slug: `${doc.id}-${doc.version}`, body: Buffer.from(JSON.stringify(doc)) }));
const listing = (p) => ({ sha256: sha(p.body), pack: { id: p.doc.id, version: p.doc.version }, source: { site: "Explorers", title: p.doc.id, url: `${E}/v/${p.slug}`, creditChain: ["Acme"] } });
const shelf = () => ({ items: store.map((p) => ({ slug: p.slug, pack_id: p.doc.id, pack_version: p.doc.version, title: p.doc.id, summary: p.doc.about.summary, creator: { name: "Acme" }, licence: p.doc.licence, sha256: sha(p.body), byte_size: p.body.length, requires: p.doc.requires ?? [], metaUrl: `${E}/api/v4/${p.slug}` })) });

/** The site, as Cloudflare serves it: every answer with the policy, and /players.html sent on to /players. */
const types = { ".html": "text/html", ".js": "text/javascript", ".wasm": "application/wasm", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };
async function site(dir, port = 0) {
  const asked = [];
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
    asked.push(path);
    if (path !== "/index.html" && path.endsWith(".html")) return void res.writeHead(307, { location: path.slice(0, -5) }).end();
    for (const name of path.endsWith("/") ? [`${path}index.html`] : [path, `${path}.html`]) {
      try {
        const body = readFileSync(join(dir, name));
        return void res.writeHead(200, { "content-type": types[extname(name)] ?? "application/octet-stream", "content-security-policy": CSP }).end(body);
      } catch { /* the next name */ }
    }
    res.writeHead(404).end();
  });
  server.listen(port);
  await once(server, "listening");
  return { port: server.address().port, asked, stop: () => new Promise((ok) => (server.close(ok), server.closeAllConnections())) };
}
const list = (dir, commit, env = {}) => execFileSync(process.execPath, ["scripts/build-offline.mjs", dir], { env: { ...process.env, ...env, ...(commit ? { WORKERS_CI_COMMIT_SHA: commit } : {}) }, stdio: "pipe" });
/** Another build: the same app with a mark in its page. */
function newer(dir, mark) {
  appendFileSync(join(dir, "index.html"), `<!-- ${mark} -->\n`);
  list(dir, mark.padEnd(40, "0"));
}

for (const name of engines) {
  const dir = mkdtempSync(join(tmpdir(), "sse-offline-"));
  cpSync("packages/shell/dist", dir, { recursive: true });
  list(dir);
  const files = JSON.parse(readFileSync(join(dir, "offline.json"), "utf8")).files;
  let server = await site(dir);
  const base = `http://localhost:${server.port}/`;
  const browser = await launch(name);
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: screens ? 2 : 1 });
    const errors = [];
    const outside = [];
    context.on("request", (r) => /^(https?|wss?):/.test(r.url()) && !r.url().startsWith(base) && outside.push(r.url()));
    const cors = { "access-control-allow-origin": "*", "access-control-expose-headers": "x-sse-sha256" };
    await context.route(/^https:/, (r) => {
      const url = new URL(r.request().url());
      if (url.origin !== E) return r.abort();
      if (url.pathname === "/api/v4") return r.fulfill({ json: shelf(), headers: cors });
      const p = store.find((s) => url.pathname.startsWith(`/api/v4/${s.slug}`));
      if (!p) return r.fulfill({ status: 404, headers: cors, body: "no" });
      return url.pathname.endsWith("/file") ? r.fulfill({ status: 200, body: p.body, headers: { ...cors, "x-sse-sha256": sha(p.body) } }) : r.fulfill({ json: listing(p), headers: cors });
    });
    const sol = (p) => p.locator('[data-door="sol"]:not([disabled])').waitFor({ timeout: 120000 });
    const page = await context.newPage();
    collectErrors(page, errors);
    // A report sent before: looking for its reply as the app opens is off until it is asked for.
    await page.addInitScript(() => localStorage.getItem("sse4.reports") ?? localStorage.setItem("sse4.reports", JSON.stringify([{ code: "TEST-1", title: "a report", sent: "2026-12-01T00:00:00Z" }])));

    // 1. A plain opening: its own site and nobody else, and nothing kept.
    await page.goto(base);
    await sol(page);
    await page.waitForTimeout(1500);
    assert.deepEqual(outside, [], "opening the app asks nobody but its own site");
    assert.equal(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length + (await caches.keys()).length), 0, "and keeps nothing unasked");
    await shot(page, `offline-start-${name}`);

    // 2. Packs: opening the dialog asks nothing; the list says sizes, makers and terms; only a press downloads.
    await page.locator("[data-start-device]").click();
    const d = page.locator("[data-this-device]");
    await d.locator("[data-packs-see]").waitFor();
    for (const id of ["site", "explorers", "players", "reports", "agents"]) assert.equal(await d.locator(`[data-outside-line="${id}"]`).count(), 1, `the list names ${id}`);
    assert.deepEqual(outside, [], "opening This device asks nobody");
    await d.locator("[data-packs-see]").click();
    await d.locator('[data-pack="acme.hull"]').waitFor();
    assert.deepEqual(outside.map((u) => new URL(u).pathname), ["/api/v4"], "looking reads the list alone");
    assert.match(await d.locator('[data-packs="others"]').innerText(), /fan\.own-terms[^]*ask me before you share it/, "a maker's own terms are shown, apart from the suggested");
    assert.equal(await d.locator('[data-pack="fan.own-terms"] input').isChecked(), false, "and not ticked");
    await d.locator('[data-pack="sse.test-parts"] input').uncheck();
    assert.match(await d.locator("[data-packs-brought]").innerText(), /sse\.test-parts/, "what a pack needs comes with it");
    await shot(page, `offline-packs-${name}`);
    await d.locator("[data-packs-fetch]").click();
    await d.locator("[data-packs-note]").waitFor({ timeout: 30000 });
    assert.match(await d.locator("[data-packs-note]").innerText(), /2 packs are on this device/);

    // 3. Keep the app: the size first, then every file the build lists.
    await d.locator("[data-app-price]").click();
    assert.match(await d.locator("[data-app-keep]").innerText(), /Download it \([\d.]+ MB\)/);
    await d.locator("[data-app-keep]").click();
    await d.locator("[data-app-kept]").waitFor({ timeout: 90000 });
    assert.equal(await d.locator("[data-app-problem]").count(), 0);
    await shot(page, `offline-kept-${name}`);
    await page.close();

    // 4. The plug: the site is gone, and so is everything else.
    await server.stop();
    // No page route may stand from here on: with one, Playwright's Firefox passes the kept app's worker by, and the page is
    // refused. (Found 2 Jan 2027: the same build opens in that Firefox once the route is gone.)
    await context.unrouteAll();
    outside.length = 0;
    const off = await context.newPage();
    collectErrors(off, errors);
    await off.goto(base);
    await off.locator('[data-door="sol"]:not([disabled])').click({ timeout: 120000 });
    await off.waitForFunction(() => { const h = document.querySelector("[data-state-hash]")?.getAttribute("data-state-hash"); return !!h && (localStorage.getItem("sse4.campaign") ?? "").includes(h); }, null, { timeout: 120000 });
    await off.locator("[data-frame-chips]").waitFor({ timeout: 60000 });
    // Every file of the build answers, as the build made it: what a later press will ask for is here too.
    const wrong = await off.evaluate(async (fs) => {
      const bad = [];
      for (const f of fs) {
        const r = await fetch(new URL(f.path, document.baseURI)).catch(() => null);
        const h = r?.ok ? Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", await r.arrayBuffer())), (b) => b.toString(16).padStart(2, "0")).join("") : "nothing";
        if (h !== f.sha256) bad.push(`${f.path}: ${h}`);
      }
      return bad;
    }, files);
    assert.deepEqual(wrong, [], "every file is here, byte for byte");
    // A kept pack joins the campaign, and brings the one it needs.
    await more(off, /^This device/);
    const od = off.locator("[data-this-device]");
    await od.locator('[data-pack-add="acme.hull"]').click();
    const camp = off.getByRole("dialog", { name: "Campaign" });
    await camp.locator("[data-needs-fetch], [data-pack-check]").first().waitFor({ timeout: 60000 });
    await shot(off, `offline-pack-${name}`);
    if (await camp.locator("[data-needs-fetch]").count()) await camp.locator("[data-needs-fetch]").click();
    await camp.locator("[data-pack-check]").waitFor({ timeout: 120000 });
    await camp.getByRole("button", { name: /^Add it/ }).click();
    await camp.getByText(/^Added\./).waitFor({ timeout: 120000 });
    await shot(off, `offline-plug-pulled-${name}`);
    await off.close();
    assert.deepEqual(outside, [], "the kept app asked nobody for anything");
    // The app's other pages, by the names the live site gives them.
    for (const path of ["players", "acknowledgements.html", "use-it"]) {
      const p = await context.newPage();
      assert.equal((await p.goto(base + path)).status(), 200, `${path} opens`);
      await p.close();
    }

    // 5. A newer build is out: offered with its size, and not fetched.
    newer(dir, "second");
    server = await site(dir, server.port);
    const two = await context.newPage();
    collectErrors(two, errors);
    const mark = (p) => p.evaluate(async () => [...(await (await fetch(new URL("./", document.baseURI))).text()).matchAll(/<!-- (first|second|third) -->/g)].pop()?.[1] ?? "first");
    await two.goto(base);
    await sol(two);
    await two.locator("[data-start-device]", { hasText: "A newer version is out" }).waitFor({ timeout: 30000 });
    assert.deepEqual([...new Set(server.asked)].sort(), ["/offline.json", "/sw.js"], "the browser's own look and the list, and nothing more");
    assert.equal(await mark(two), "first", "the kept build still answers");
    await two.locator("[data-start-device]").click();
    const td = two.locator("[data-this-device]");
    await shot(two, `offline-newer-${name}`);
    await td.locator("[data-app-newer]").click();
    await td.locator("[data-app-switch]").waitFor({ timeout: 60000 });
    assert.deepEqual([...new Set(server.asked)].filter((p) => !/sw\.js|offline\.json/.test(p)), ["/index.html"], "only the changed file was fetched");
    assert.equal(await mark(two), "first", "and nothing of it is used yet");
    // Not while another window runs the old one.
    const other = await context.newPage();
    await other.goto(base);
    await sol(other);
    await td.locator("[data-app-switch]").click();
    assert.match(await td.locator("[data-app-note]").innerText(), /Close the other window/);
    assert.equal(await mark(other), "first");
    await other.close();
    await two.waitForTimeout(500);
    await Promise.all([two.waitForEvent("load", { timeout: 60000 }), td.locator("[data-app-switch]").click()]);
    await sol(two);
    assert.equal(await mark(two), "second", "the newer build answers now, whole");
    assert.equal(await two.evaluate(async () => (await caches.keys()).filter((k) => k !== "sse4-app-notes").length), 1, "and the old one is gone");

    // 6. A build that arrives damaged is refused, and the kept one carries on.
    newer(dir, "third");
    appendFileSync(join(dir, "index.html"), "damaged");
    // A reload while the page still brings in its code is an error in Safari's engine, whoever serves it.
    for (let was = -1, now = 0; was !== now; was = now, now = await two.evaluate(() => performance.getEntriesByType("resource").length)) await two.waitForTimeout(1500);
    await two.reload();
    await two.locator("[data-start-device]", { hasText: "A newer version is out" }).click({ timeout: 60000 });
    await td.locator("[data-app-newer]").click();
    await td.locator("[data-app-problem]").waitFor({ timeout: 60000 });
    assert.match(await td.locator("[data-app-problem]").innerText(), /index\.html is not the file this build lists/);
    assert.equal(await td.locator("[data-app-switch]").count(), 0);
    assert.equal(await mark(two), "second");

    // 7. A player's screen on an older kept copy: a plain reload would only open that copy again, so Reload fetches the
    // newest first. The game master is stood in by what it sends a joining screen of another version.
    list(dir, "third".padEnd(40, "0"));
    await two.goto(`${base}players.html?join=offlinetest`);
    await two.evaluate(() => {
      const ch = new BroadcastChannel("sse4.room.offlinetest");
      ch.onmessage = (e) => e.data?.t === "hello" && ch.postMessage({ t: "manifest", from: "gm", to: e.data.from, manifest: { protocol: "sse.p2p/1", run: "r", kernel: "k", app: "another", universe: { id: "u", seed: "1" }, packs: [], log: [], seats: [], data_views: [], clock_yr: 0, you: "table" } });
    });
    await two.locator("[data-link-reload]").waitFor({ timeout: 90000 });
    await Promise.all([two.waitForEvent("load", { timeout: 60000 }), two.locator("[data-link-reload]").click()]);
    assert.match(await mark(two), /third/, "the newest build answers after one press");

    // 8. The ways out. ?live: with no connection the kept copy still opens; with one, the site answers and the copy goes.
    const kept = () => two.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length + (await caches.keys()).length);
    const keepIt = async () => {
      await two.goto(base);
      await sol(two);
      await two.locator("[data-start-device]").click();
      await td.locator("[data-app-price]").click();
      await td.locator("[data-app-keep]").click();
      await td.locator("[data-app-kept]").waitFor({ timeout: 90000 });
    };
    await server.stop();
    await two.goto(`${base}?live`);
    await sol(two);
    assert.ok((await kept()) > 0, "no connection: nothing is given up");
    server = await site(dir, server.port);
    await two.goto(`${base}?live`);
    await sol(two);
    assert.ok(server.asked.includes("/"), "the page came from the site");
    assert.equal(await kept(), 0, "and the kept copy is gone");
    // Our own switch: the next look for a newer version takes every kept copy away, unasked, and none can be made.
    await keepIt();
    const state = () => two.evaluate(() => JSON.parse(localStorage.getItem("sse4.campaign")).state_hash);
    const campaign = await state();
    list(dir, undefined, { SSE_KEEPING: "off" });
    await two.goto(base);
    await sol(two);
    // The browser looks a moment after the page has opened.
    for (let i = 0; i < 60 && (await kept()); i++) await two.waitForTimeout(500);
    assert.equal(await kept(), 0, "the kept copy let go by itself");
    server.asked.length = 0;
    await two.goto(base);
    await sol(two);
    assert.ok(server.asked.includes("/"), "the next opening comes from the site");
    assert.equal(await state(), campaign, "the campaign is untouched");
    await two.locator("[data-start-device]").click();
    await td.locator("[data-app-price]").click();
    await td.locator("[data-app-note]", { hasText: "turned off for now" }).waitFor();
    await td.locator('[data-kept-pack="acme.hull"]').waitFor();
    list(dir);
    await keepIt();

    // 9. Clear all data takes the app's copy and the packs with it.
    await td.press("Escape").catch(() => {});
    await two.evaluate(() => document.querySelector("[data-this-device]")?.close());
    await two.goto(`${base}#chart`);
    await two.reload();
    await two.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 60000 });
    await more(two, "Campaign…");
    await two.getByRole("button", { name: "Clear all data…" }).click();
    await Promise.all([two.waitForEvent("load", { timeout: 60000 }), two.locator("[data-clear-all]").click()]);
    await two.waitForTimeout(1000);
    assert.equal(await two.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length + (await caches.keys()).length), 0, "nothing of it is left");
    if (name !== "firefox") assert.ok(!(await two.evaluate(async () => (await indexedDB.databases()).map((x) => x.name))).includes("sse-shelf"), "nor the packs");
    assert.deepEqual(errors, [], "no page errors");
    console.log(`${name}: kept whole (${files.length} files), works with the site stopped, updates only when asked, never mixes two builds, clears away`);
  } finally {
    await browser.close();
    await server.stop().catch(() => {});
    rmSync(dir, { recursive: true, force: true });
  }
}
