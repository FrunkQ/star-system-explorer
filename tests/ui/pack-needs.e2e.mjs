// A pack that needs others, in a real browser against the built shell (scripts/build-shell.sh first), with Explorers
// stood in by page routes that answer as the store does. Alex, 14 Dec 2026: ask before fetching a required pack, say
// whether it is available, show the version the campaign has and the one needed, offer the needed version or the
// newest, and let the GM say "don't ask next time". Checked: nothing is fetched before a press; the needed choice
// fetches the version in range; a met need still offers the newest; "don't ask" is kept and then fetches by itself,
// said so, until "Ask me next time". Usage: node tests/ui/pack-needs.e2e.mjs [chromium] [--screens <dir>]
import "./chart-first.mjs";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { more } from "./nav.mjs";
import { collectErrors, serve } from "./harness.mjs";

const pw = createRequire(import.meta.url)("playwright");
const args = process.argv.slice(2);
const si = args.indexOf("--screens");
const shots = si >= 0 ? args.splice(si, 2)[1] : null;
const engines = args.length ? args : ["chromium"];
if (shots) mkdirSync(shots, { recursive: true });

const E = "https://explorers.starsystemx.com";
const pack = (id, version, requires = []) => ({
  format: "sse.pack/2", id, version, kind: ["universe"], kernel_range: "^0.1", licence: "CC-BY-4.0",
  about: { title: id, summary: `Test pack ${id} ${version}.` }, ...(requires.length ? { requires } : {}), provides: {},
});
const shelves = { "acme.parts": ["1.2.0", "1.3.0", "2.0.0"], "acme.paint": ["1.0.0", "1.4.0"], "acme.hull": ["1.0.0"] };
const files = new Map();
for (const [id, vs] of Object.entries(shelves)) for (const v of vs) files.set(`${id}-${v}`, Buffer.from(JSON.stringify(pack(id, v))));
const sha = (b) => createHash("sha256").update(b).digest("hex");
const cmp = (a, b) => { const x = a.split(".").map(Number), y = b.split(".").map(Number); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; };
// Enough of the range rules for this test's ranges: "*", "^1", "^1.2", "^1.3".
const fits = (v, r) => r === "*" || (v.split(".")[0] === r.slice(1).split(".")[0] && cmp(v, r.slice(1).split(".").concat(["0", "0"]).slice(0, 3).join(".")) >= 0);

const server = await serve();
const port = server.port;
try {
  for (const engine of engines) {
    const browser = await pw[engine].launch();
    const errors = [];
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: shots ? 2 : 1 });
    const fetched = [];
    const cors = { "access-control-allow-origin": "*", "access-control-expose-headers": "x-sse-sha256" };
    await context.route(`${E}/**`, (r) => {
      const url = new URL(r.request().url());
      if (url.pathname === "/api/v4/resolve") {
        const packs = [], missing = [];
        for (const n of url.searchParams.get("need").split(",")) {
          const [id, range] = n.split("@");
          const v = (shelves[id] ?? []).filter((x) => fits(x, range)).sort(cmp).pop();
          if (v) packs.push({ id, version: v, sha256: sha(files.get(`${id}-${v}`)), byteSize: files.get(`${id}-${v}`).length, licence: "CC-BY-4.0", maker: { name: "Acme", handle: "acme" }, price: "free", listed: true, neededBy: [n], metaUrl: `${E}/api/v4/${id}-${v}` });
          else missing.push({ id, range, why: `nobody has published ${id} in ${range}`, neededBy: n });
        }
        return r.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify({ packs, missing, totalBytes: 0, cut: false }) });
      }
      const m = /^\/api\/v4\/([a-z.]+-[0-9.]+)(\/file)?$/.exec(url.pathname);
      const body = m && files.get(m[1]);
      if (!body) return r.fulfill({ status: 404, headers: cors, body: "no" });
      if (m[2]) {
        fetched.push(m[1]);
        return r.fulfill({ status: 200, body, headers: { ...cors, "x-sse-sha256": sha(body) } });
      }
      const [id, version] = [m[1].slice(0, m[1].lastIndexOf("-")), m[1].slice(m[1].lastIndexOf("-") + 1)];
      return r.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify({ sha256: sha(body), pack: { id, version }, source: { site: "Explorers", title: id, url: `${E}/v/${m[1]}`, creditChain: ["Acme"] } }) });
    });
    const page = await context.newPage();
    collectErrors(page, errors);
    await page.goto(`http://localhost:${port}/#chart`);
    await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 60000 });
    await more(page, "Campaign…");
    const od = page.getByRole("dialog", { name: "Campaign" });
    const open = async (doc) => {
      await od.getByLabel("File", { exact: true }).setInputFiles({ name: `${doc.id}.json`, mimeType: "application/json", buffer: Buffer.from(JSON.stringify(doc)) });
      await od.locator("[data-opened='pack']").waitFor({ timeout: 60000 });
    };
    const row = (id) => od.locator(`[data-needs-row='${id}']`).textContent();
    const add = async () => {
      await od.locator("[data-pack-check], [data-pack-problem]").first().waitFor({ timeout: 120000 });
      const problem = od.locator("[data-pack-problem]");
      assert.ok(!(await problem.count()), `the kernel accepts it: ${await problem.textContent().catch(() => "")}`);
      await od.getByRole("button", { name: /^Add it/ }).click();
      await od.getByText(/^Added\./).waitFor({ timeout: 120000 });
    };
    const shot = (n) => shots && od.screenshot({ path: join(shots, `${n}-${engine}.png`) });

    page.on("console", (m) => m.type() === "error" && console.log("console:", m.text()));
    // 1. It asks first: each need with what the campaign has and what Explorers has; nothing fetched yet.
    await open(pack("acme.kestrel", "1.0.0", [{ id: "acme.parts", range: "^1.2" }, { id: "sse.base-sol", range: "^0.1" }]));
    await od.locator("[data-needs-fetch]").waitFor({ timeout: 60000 });
    assert.equal(await row("acme.parts"), "acme.parts ^1.2: not in this campaign. Explorers has 1.3.0; the newest is 2.0.0, outside ^1.2.");
    assert.equal(await row("sse.base-sol"), "sse.base-sol ^0.1: built into SSE4.");
    assert.ok(await od.locator("[data-needs-newest]").isVisible(), "the newest is offered too");
    assert.equal(await od.locator("[data-needs-newest-list]").textContent(), "The newest instead: acme.parts 2.0.0.");
    assert.ok(await od.locator("[data-needs-waiting]").isVisible(), "no refusal while it waits for the GM's choice");
    assert.equal(await od.locator("[data-pack-problem]").count(), 0);
    assert.deepEqual(fetched, [], "nothing is fetched before the GM chooses");
    await shot("needs-ask");
    await od.locator("[data-needs-fetch]").click();
    await od.locator("[data-needs-words]").waitFor({ timeout: 60000 });
    assert.deepEqual(fetched, ["acme.parts-1.3.0"]);
    await add();

    // 2. A met need still offers the newest; a new need is fetched; "don't ask next time" is kept.
    await open(pack("acme.yards", "1.0.0", [{ id: "acme.parts", range: "^1.3" }, { id: "acme.paint", range: "^1" }]));
    await od.locator("[data-needs-fetch]").waitFor({ timeout: 60000 });
    assert.equal(await row("acme.parts"), "acme.parts ^1.3: you have 1.3.0. Explorers has a newer one, 2.0.0, which is outside ^1.3.");
    assert.equal(await row("acme.paint"), "acme.paint ^1: not in this campaign. Explorers has 1.4.0.");
    await shot("needs-met-and-newer");
    await od.locator("[data-needs-dont-ask]").check();
    await od.locator("[data-needs-fetch]").click();
    await od.locator("[data-needs-words]").waitFor({ timeout: 60000 });
    assert.deepEqual(fetched.slice(1), ["acme.paint-1.4.0"], "the needed version only: parts is met and stays");
    assert.equal(await page.evaluate(() => localStorage.getItem("sse4.packs.needs-choice")), "needed");
    await add();

    // 3. Not asked again: fetched by itself and said so, until "Ask me next time".
    await open(pack("acme.dock", "1.0.0", [{ id: "acme.hull", range: "^1" }]));
    await od.locator("[data-needs-auto]").waitFor({ timeout: 60000 });
    assert.deepEqual(fetched.slice(2), ["acme.hull-1.0.0"]);
    await shot("needs-not-asked");
    await od.locator("[data-needs-ask-again]").click();
    assert.equal(await page.evaluate(() => localStorage.getItem("sse4.packs.needs-choice")), null);
    await add();
    await page.waitForFunction(() => (localStorage.getItem("sse4.campaign") ?? "").includes("acme.dock"), null, { timeout: 30000 });
    const kept = await page.evaluate(() => localStorage.getItem("sse4.campaign") ?? "");
    for (const id of ["acme.kestrel", "acme.parts", "acme.yards", "acme.paint", "acme.dock", "acme.hull"]) assert.ok(kept.includes(id), `${id} is in the campaign`);

    assert.deepEqual(errors, [], `page errors in ${engine}`);
    await browser.close();
    console.log(`pack needs ${engine}: asked first with versions, needed and newest offered, don't-ask kept and undone`);
  }
} finally {
  server.kill();
}
