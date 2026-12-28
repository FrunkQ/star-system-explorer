// A page left open while the site was updated (28 Dec 2026), in a real browser on the built shell.
// Usage: node tests/ui/site-update.e2e.mjs [chromium firefox webkit] [--screens <dir>]
// The code a page asks for later is gone, as it is after a deploy when nothing kept it. The page says so in plain words,
// never reloads by itself, keeps the campaign before it does, and does not reload at all when it could not be kept.
import assert from "node:assert/strict";
import { chromium, firefox, webkit, cli, pinDate, serve, shooter } from "./harness.mjs";
import "./chart-first.mjs";

const { screens, engines } = cli();
const server = await serve();
const shot = shooter(screens);
try {
  for (const name of engines) {
    const browser = await { chromium, firefox, webkit }[name].launch();
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    let gone = true;
    let missed = 0;
    // The 3D views' code (gpu-<hash>.js), which no page asks for until one is opened.
    await context.route("**/assets/*.js", (r) => {
      const file = new URL(r.request().url()).pathname.split("/").pop();
      if (!gone || !/^gpu-[\w-]{8}\.js$/.test(file)) return r.continue();
      missed++;
      return r.fulfill({ status: 404, body: "" });
    });
    await context.route("**/build.json", (r) => r.fulfill({ json: { channel: "beta", commit: "another-build", tag: null } }));
    const gm = await context.newPage();
    await pinDate(gm);
    let loads = 0;
    gm.on("load", () => loads++);
    await gm.goto(server.base);
    await gm.locator('[data-door="sol"]:not([disabled])').click({ timeout: 120000 });
    await gm.waitForFunction(() => { const h = document.querySelector("[data-state-hash]")?.getAttribute("data-state-hash"); return !!h && (localStorage.getItem("sse4.campaign") ?? "").includes(h); }, null, { timeout: 120000 });
    const notice = gm.locator("[data-site-update]");
    // The chart needs none of the 3D code; the 3D view asks for it.
    const turn3D = () => gm.locator("[data-view-controls]").first().getByRole("group", { name: "View style", exact: true }).getByRole("button", { name: "3D", exact: true }).click({ timeout: 60000 });
    await turn3D();
    await notice.waitFor({ timeout: 60000 });
    assert.ok(missed > 0, "code asked for later was missing");
    assert.equal(await notice.getAttribute("data-site-update"), "updated");
    assert.match(await notice.innerText(), /The site has been updated since you opened this page/);
    assert.equal(await notice.count(), 1, "one notice however many files are missing");
    assert.equal(await gm.locator("[data-page-problem]").count(), 0, "not the browser's own words as well");
    await shot(gm, `site-update-${name}`);
    assert.equal(loads, 1, "the page never reloads by itself");

    // A browser that will not keep the campaign: no reload, and the campaign offered as a file.
    await gm.evaluate(() => {
      window.__set = Storage.prototype.setItem;
      Storage.prototype.setItem = () => { throw new DOMException("quota exceeded", "QuotaExceededError"); };
    });
    await gm.locator("[data-site-reload]").click();
    await gm.locator("[data-site-file]").waitFor({ timeout: 60000 });
    assert.match(await notice.innerText(), /Not reloaded: .*storage is full/);
    await shot(gm, `site-update-not-kept-${name}`);
    const [file] = await Promise.all([gm.waitForEvent("download", { timeout: 60000 }), gm.locator("[data-site-file]").click()]);
    assert.match(file.suggestedFilename(), /\.json/);
    assert.equal(loads, 1, "still the same page");

    // Kept at the press, not at the last autosave: the kept copy is taken away first, and is back after the reload.
    await gm.goto(server.base + "?again");
    await gm.locator('[data-door="carry"]').click({ timeout: 120000 });
    await turn3D();
    await notice.waitFor({ timeout: 60000 });
    await gm.waitForTimeout(1500);
    const before = await gm.evaluate(() => { const s = localStorage.getItem("sse4.campaign"); localStorage.removeItem("sse4.campaign"); return JSON.parse(s).state_hash; });
    gone = false;
    await Promise.all([gm.waitForEvent("load", { timeout: 60000 }), gm.locator("[data-site-reload]").click()]);
    assert.equal(await gm.evaluate(() => JSON.parse(localStorage.getItem("sse4.campaign") ?? "{}").state_hash), before, "the campaign was kept before the reload");
    await gm.locator('[data-door="carry"], [data-kept-note]').first().waitFor({ timeout: 120000 });
    assert.equal(await notice.count(), 0, "and the new page has all its code");
    await browser.close();
    console.log(`${name}: a page left open across an update says so, keeps the campaign, then reloads`);
  }
} finally {
  server.kill();
}
