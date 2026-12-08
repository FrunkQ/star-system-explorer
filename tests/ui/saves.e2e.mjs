// Saves keep packs by name in the browser and travel zipped (save size, 6 Dec 2026), in a real browser against the
// built shell (scripts/build-shell.sh first). Usage: node tests/ui/saves.e2e.mjs [chromium firefox webkit]
// A pack added to the campaign is installed once in this browser and the save kept in local storage names it. The
// downloaded file is gzipped and carries every free pack whole (launch review question 5, Alex 7 Dec 2026: yes), so
// another browser that never had the pack opens it. A kept save whose pack is gone says which pack to add first.
import "./chart-first.mjs";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import assert from "node:assert/strict";
import { more } from "./nav.mjs";
import { createRequire } from "node:module";

const { chromium, firefox, webkit } = createRequire(import.meta.url)("playwright");
const asked = process.argv.slice(2).filter((a) => ["chromium", "firefox", "webkit"].includes(a));
const engines = asked.length ? asked : ["chromium"];
const port = 9800 + Math.floor(Math.random() * 90);
const server = spawn(process.execPath, ["scripts/serve.mjs", "packages/shell/dist", String(port)], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 400));
const paper = readFileSync("packages/ui-contract/test/fixtures/paper.pack.json");
const paperId = JSON.parse(paper.toString("utf8")).id;
try {
  for (const name of engines) {
    const browser = await { chromium, firefox, webkit }[name].launch();
    const errors = [];
    const gm = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })).newPage();
    gm.on("pageerror", (e) => errors.push(e.message));
    const ready = () => gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 30000 });
    const hash = () => gm.locator("[data-state-hash]").getAttribute("data-state-hash");
    await gm.goto(`http://localhost:${port}/#chart`);
    await ready();

    // Add a pack through the Open door.
    await more(gm, "Campaign…");
    const od = gm.getByRole("dialog", { name: "Campaign" });
    await od.getByLabel("File", { exact: true }).setInputFiles({ name: "paper.json", mimeType: "application/json", buffer: paper });
    await od.getByRole("button", { name: "Add it to this campaign" }).click({ timeout: 30000 });
    await od.getByText(/^Added\./).waitFor({ timeout: 30000 });
    await od.getByRole("button", { name: "Close" }).first().click().catch(() => {});

    // The kept save names it by a stub: never the pack itself.
    const kept = () => gm.evaluate(() => JSON.parse(localStorage.getItem("sse4.campaign") ?? "null"));
    await gm.waitForFunction((id) => JSON.parse(localStorage.getItem("sse4.campaign") ?? "null")?.stack?.added?.some((p) => p.id === id), paperId, { timeout: 20000 });
    const save = await kept();
    const stub = save.stack.added.find((p) => p.id === paperId);
    assert.equal(stub.format, "sse.pack.kept/1", "the kept save names the pack");
    assert.equal(stub.provides, undefined, "the pack's own text is not in the kept save");
    const h1 = await hash();

    // Save campaign: a gzipped file that also names the pack.
    await more(gm, "Campaign…");
    const [dl] = await Promise.all([gm.waitForEvent("download"), od.getByRole("button", { name: "Save campaign" }).click()]);
    assert.match(dl.suggestedFilename(), /\.json\.gz$/);
    const path = join(tmpdir(), `saves-${port}.json.gz`);
    await dl.saveAs(path);
    const bytes = readFileSync(path);
    assert.deepEqual([bytes[0], bytes[1]], [0x1f, 0x8b], "the file is gzipped");
    const file = JSON.parse(gunzipSync(bytes).toString("utf8"));
    assert.equal(file.stack.added.find((p) => p.id === paperId)?.format, "sse.pack/1", "the file carries the free pack whole");
    assert.equal(file.export.events.format, "sse.events.packed/1", "the file's events are packed");
    assert.equal(file.state_hash, h1);

    // This browser has the pack: the file opens and the campaign is the same.
    await od.getByLabel("File", { exact: true }).setInputFiles(path);
    await od.locator("[data-offered]").waitFor();
    await Promise.all([gm.waitForEvent("load"), od.getByRole("button", { name: "Open it" }).click()]);
    await ready();
    await gm.waitForFunction((h) => document.querySelector("[data-state-hash]")?.getAttribute("data-state-hash") === h, h1, { timeout: 30000 });

    // Another browser, without the pack: the file opens, the pack comes with it.
    const other = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    other.on("pageerror", (e) => errors.push(e.message));
    await other.goto(`http://localhost:${port}/#chart`);
    await other.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 30000 });
    await more(other, "Campaign…");
    const od2 = other.getByRole("dialog", { name: "Campaign" });
    await od2.getByLabel("File", { exact: true }).setInputFiles(path);
    await od2.locator("[data-offered]").waitFor();
    await Promise.all([other.waitForEvent("load"), od2.getByRole("button", { name: "Open it" }).click()]);
    await other.waitForFunction((h) => document.querySelector("[data-state-hash]")?.getAttribute("data-state-hash") === h, h1, { timeout: 30000 });

    // A kept save whose pack this browser no longer has: it says which pack to add first, and starts fresh.
    // Only the pack goes (packs are kept as text, the universe's events as bytes, in the same store).
    await other.evaluate(() => new Promise((done) => {
      const o = indexedDB.open("sse-packs", 1);
      o.onsuccess = () => {
        const st = o.result.transaction("packs", "readwrite").objectStore("packs");
        const c = st.openCursor();
        c.onsuccess = () => { const cur = c.result; if (!cur) return; if (typeof cur.value === "string") cur.delete(); cur.continue(); };
        st.transaction.oncomplete = () => (o.result.close(), done(null));
      };
      o.onerror = () => done(null);
    }));
    await other.reload();
    await other.locator("[data-kept-note]").getByText(new RegExp(`uses the pack ${paperId.replace(".", "\\.")} .*add that pack first`)).waitFor({ timeout: 30000 });

    assert.deepEqual(errors, [], `${name}: page errors`);
    console.log(`${name}: packs named in the kept save, whole in the gzipped file (${bytes.length} bytes); the file opens in a browser that never had the pack; a kept save missing its pack says which to add`);
    await browser.close();
  }
} finally {
  server.kill();
}
