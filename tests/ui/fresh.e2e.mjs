// Start fresh (alpha aid, AF1) in a real browser, against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/fresh.e2e.mjs [chromium firefox webkit] [--screens <dir>]
// The start sheet and the top of More both open Start fresh. Reset settings forgets this browser's remembered choices
// and keeps the campaign and agent keys; Clear everything forgets the campaign too, and the start sheet then offers the
// sample campaign rather than "Carry on". A campaign that entered the Solar System keeps the fingerprint of the sheet it
// came from; one kept from another sheet says so, with Start fresh beside it.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { more } from "./nav.mjs";
import { chromium, firefox, webkit, cli, collectErrors, pinDate, serve, shooter } from "./harness.mjs";
import { TRUE } from "./true.mjs";

const { screens, engines } = cli();
const server = await serve();
const base = server.base;
const shot = shooter(screens);

try {
  for (const name of engines) {
    const browser = await { chromium, firefox, webkit }[name].launch();
    const errors = [];
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    // The kernel calls the page makes, by op (AF3): none of the True view's heavy reads while the start sheet covers it.
    await context.addInitScript(() => {
      window.__ops = [];
      const post = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (m, ...rest) {
        try {
          const d = typeof m === "string" ? JSON.parse(m) : m;
          const r = d && typeof d.request === "string" ? JSON.parse(d.request) : d?.request;
          if (r && typeof r === "object") window.__ops.push(String(r.op ?? "") + (r.tiles ? "+tiles" : ""));
        } catch {
          /* not a kernel call */
        }
        return post.call(this, m, ...rest);
      };
    });
    const gm = await context.newPage();
    // The Solar System on the pinned sky date, as every other test that opens it (the device's own date moves it daily).
    await pinDate(gm);
    collectErrors(gm, errors);
    const store = () => gm.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter((k) => k.startsWith("sse4.")).map((k) => [k, localStorage.getItem(k)])));
    const kept = () => gm.evaluate(() => JSON.parse(localStorage.getItem("sse4.campaign") ?? "null"));

    // The start sheet offers it on a first visit.
    await gm.goto(base);
    await gm.waitForSelector('[data-door="sol"]:not([disabled])', { timeout: 120000 });
    assert.ok(await gm.locator("[data-start-fresh]").isVisible(), "the start sheet offers Start fresh");
    await gm.waitForTimeout(3000);
    const ops = await gm.evaluate(() => window.__ops);
    assert.ok(ops.length > 0, "kernel calls are seen");
    const heavy = ops.filter((op) => op === "resolved_system+tiles" || op === "weather" || op === "sky_from_here");
    assert.deepEqual(heavy, [], "no True faces or sky are read behind the start sheet (they held the Solar System door up to 27 s)");
    await shot(gm, "af1-start-sheet");

    // Open the Solar System, and wait until the kept campaign holds it.
    await gm.locator('[data-door="sol"]').click();
    await gm.locator('[aria-label^="Earth"]').first().waitFor({ state: "attached", timeout: 120000 });
    await gm.waitForFunction(() => { const h = document.querySelector("[data-state-hash]")?.getAttribute("data-state-hash"); return !!h && (localStorage.getItem("sse4.campaign") ?? "").includes(h); }, null, { timeout: 120000 });
    assert.equal(await gm.locator("[data-sol-news]").count(), 0, "a Sol entered from today's catalogue has no news");
    // A first visit opens in True (alpha setting, AF2), so the new pictures show without a press.
    const styleTrue = () => gm.locator("[data-view-controls]").first().getByRole("group", { name: "View style", exact: true }).getByRole("button", { name: "True", exact: true });
    await gm.waitForFunction(() => !!document.querySelector("[data-view-controls]"), null, { timeout: 120000 });
    if (TRUE) {
      assert.equal(await styleTrue().getAttribute("aria-pressed"), "true", "a first visit opens in True");
      // In True a keyboard reaches the worlds as on Chart (AF3): Tab to Earth by its name, Enter chooses it. Earth's pin
      // first: the kept campaign above is written as soon as the Sol door's changes land, before True has drawn its worlds.
      await gm.locator('[aria-label="Earth"]').first().waitFor({ timeout: 120000 });
      await gm.locator("[data-view-controls]").first().focus();
      let tabs = 0;
      while (!(await gm.evaluate(() => document.activeElement?.getAttribute("aria-label") === "Earth"))) {
        if (++tabs > 120) throw new Error("could not reach Earth with Tab in True");
        await gm.keyboard.press("Tab");
      }
      await gm.keyboard.press("Enter");
      await gm.waitForFunction(() => document.activeElement?.getAttribute("aria-pressed") === "true", null, { timeout: 30000 });
    }

    // A catalogue newer than the one the campaign was kept with: the built-in sheet the app loads next names Ceres
    // otherwise. The campaign keeps what it has, and offers the change.
    const solPlace = await gm.evaluate(() => location.hash);
    const newer = (t) => t.replace(/(name\\*": *\\*")Ceres(\\*")/, "$1Ceres, measured again$2");
    let served = 0;
    await context.route("**/kernel/builtin/**", async (r) => {
      const res = await r.fetch();
      const was = await res.text();
      const body = newer(was);
      if (body !== was) served++;
      await r.fulfill({ response: res, body });
    });
    // An empty page served by the test itself (the static server's bare 404 never finishes loading in Firefox).
    await context.route("**/no-app-here", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>No app here</title>" }));
    await gm.goto(base + "no-app-here");
    await gm.goto(base + solPlace);
    // The reopened campaign's own note comes first; the catalogue's news takes its place once it is closed.
    await gm.locator("[data-kept-note]").waitFor({ timeout: 120000 });
    await gm.locator("[data-kept-note]").getByRole("button", { name: "OK" }).click();
    await gm.locator("[data-sol-news]").waitFor({ timeout: 120000 });
    assert.ok(served > 0, "the newer sheet was served (each kernel the page starts reads it)");
    assert.match(await gm.locator("[data-sol-news]").innerText(), /1 value is new or changed/);
    await shot(gm, "af1-sol-news");
    await gm.locator("[data-sol-bring]").click();
    await gm.locator("[data-sol-news]").waitFor({ state: "detached", timeout: 60000 });
    await gm.locator('[aria-label^="Ceres, measured again"]').first().waitFor({ state: "attached", timeout: 120000 });

    // Reset settings from More: remembered choices go; the campaign and agent keys stay.
    await gm.evaluate(() => {
      localStorage.setItem("sse4.depth", "engine");
      localStorage.setItem("sse4.view", JSON.stringify({ style: "3d", seen: "edge" }));
      localStorage.setItem("sse4.agents.key.test", "not-a-real-key");
    });
    const campaignBefore = (await store())["sse4.campaign"];
    assert.ok(campaignBefore, "a campaign is kept");
    await more(gm, /Start fresh/);
    const fd = gm.getByRole("dialog", { name: "Start fresh" });
    await fd.getByRole("button", { name: /Reset settings…/ }).click();
    await fd.getByText(/agent keys stay/).waitFor();
    await shot(gm, "af1-reset-settings");
    await Promise.all([gm.waitForNavigation({ timeout: 120000 }), fd.locator("[data-fresh-settings]").click()]);
    await gm.waitForSelector('[data-door="sol"]:not([disabled])', { timeout: 120000 });
    const afterReset = await store();
    assert.equal(afterReset["sse4.depth"], undefined, "depth forgotten");
    // In the cloud every page is given Chart when it holds no view (true.mjs), so there the 3D choice made above is gone.
    if (TRUE) assert.equal(afterReset["sse4.view"], undefined, "view forgotten");
    else assert.doesNotMatch(afterReset["sse4.view"] ?? "", /"edge"/, "view forgotten");
    assert.equal(afterReset["sse4.agents.key.test"], "not-a-real-key", "agent keys kept");
    assert.ok((await kept())?.workspace, "the campaign kept");
    // Carry on names where the campaign was last looked at, and goes back there (not to the base system).
    const carry = gm.locator('[data-door="carry"]');
    assert.match(await carry.innerText(), /Carry on: The Solar System/);
    await carry.click();
    await gm.waitForFunction(() => /The Solar System/.test(document.querySelector(".place")?.textContent ?? ""), null, { timeout: 120000 });
    await gm.goto(base);
    await gm.waitForSelector('[data-door="sol"]:not([disabled])', { timeout: 120000 });

    // Clear everything from the start sheet: the campaign goes too.
    await gm.locator("[data-start-fresh]").click();
    await fd.getByRole("button", { name: /Clear everything…/ }).click();
    await fd.getByText(/cannot be undone/).waitFor();
    await shot(gm, "af1-clear-everything");
    await Promise.all([gm.waitForNavigation({ timeout: 120000 }), fd.locator("[data-fresh-everything]").click()]);
    await gm.waitForSelector('[data-door="sol"]:not([disabled])', { timeout: 120000 });
    const sample = gm.locator('[data-door="carry"]').getByText(/Open the sample campaign/);
    await sample.waitFor({ timeout: 30000 }).catch(() => {});
    assert.ok(await sample.isVisible(), "no campaign to carry on");
    assert.equal((await store())["sse4.agents.key.test"], undefined, "keys forgotten too");

    // A campaign whose Solar System was entered before 26 December 2026 stands at numbered addresses, and its Earth has
    // no seas in today's app (Alex, 31 Dec 2026: "earth looks er..."). No catalogue can be laid over it: it is said, with
    // the way to save it or start a new one. The kept campaign is the real one the app of 6 December made.
    const old = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const oldPage = await old.newPage();
    collectErrors(oldPage, errors);
    await old.route("**/no-app-here", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>No app here</title>" }));
    await oldPage.goto(base + "no-app-here");
    await oldPage.evaluate((t) => localStorage.setItem("sse4.campaign", t), gunzipSync(readFileSync("tests/fixtures/campaigns/sol-by-number-2026-12-06.json.gz")).toString());
    await oldPage.goto(base + solPlace);
    await oldPage.locator("[data-sol-old]").waitFor({ timeout: 120000 });
    assert.match(await oldPage.locator("[data-sol-old]").innerText(), /early version of SSE4/);
    assert.equal(await oldPage.locator("[data-sol-news]").count(), 0, "today's catalogue is not offered over it");
    await shot(oldPage, "press3-sol-old");
    await oldPage.locator("[data-sol-old-new]").click();
    const campaign = oldPage.getByRole("dialog", { name: "Campaign", exact: true });
    await campaign.getByRole("button", { name: "New campaign…" }).click();
    await Promise.all([oldPage.waitForNavigation({ timeout: 120000 }), campaign.getByRole("button", { name: /as shipped/ }).click()]);
    // The Solar System opened there is today's: each world at its own name, with nothing to say about it.
    await oldPage.goto(base);
    await oldPage.waitForSelector('[data-door="sol"]:not([disabled])', { timeout: 120000 });
    await oldPage.locator('[data-door="sol"]').click();
    await oldPage.locator('[data-address$="/body:earth"], [data-body$="/body:earth"]').first().waitFor({ state: "attached", timeout: 120000 });
    assert.equal(await oldPage.locator("[data-sol-old]").count(), 0, "a new campaign's Solar System is today's");
    await old.close();

    assert.deepEqual(errors, []);
    await browser.close();
    console.log(`${name}: Start fresh offered, settings reset keeping the campaign, everything cleared, an old Sol named`);
  }
} finally {
  server.kill();
}
