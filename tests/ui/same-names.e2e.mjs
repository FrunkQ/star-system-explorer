// Two things of one name never stop a screen (28 Dec 2026, from the testers' Discord: "Something went wrong ...
// each_key_duplicate" on every handle of a world, and again after a reload). A real browser against the built shell
// (scripts/build-shell.sh first). Usage: node tests/ui/same-names.e2e.mjs
// Add two worlds to the Solar System and give neither a name, so both are "New world"; then open each of Mars's
// strips, set its day and its tilt, and do it again after a reload, which reads the kept campaign back.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { desk, go } from "./nav.mjs";
import { chromium, collectErrors, startAt, serve } from "./harness.mjs";

const server = await serve();
const browser = await chromium.launch();
try {
  const gm = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errors = collectErrors(gm);
  await startAt(gm, server.base, "sol");
  const mars = gm.locator('.area-chart .body[aria-label^="Mars,"]').first();
  await mars.waitFor({ timeout: 30000 });
  await desk(gm, "Edit");
  await go(gm, "system-edit");
  for (const n of [1, 2]) {
    await gm.locator("[data-strip-add]").click();
    await gm.locator("[data-add-distance]").evaluate((el, au) => {
      el.value = String(Math.log(au / 0.01) / Math.log(300 / 0.01));
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }, 1.8 + n * 0.7);
    const more = gm.locator("[data-system-edit] button.fold", { hasText: "Something else" });
    await more.waitFor({ timeout: 30000 });
    if ((await more.getAttribute("aria-expanded")) !== "true") await more.click();
    await gm.locator("[data-add-anything]").click();
    await gm.waitForFunction((k) => [...document.querySelectorAll("[data-strip-body]")].filter((e) => /New world/.test(e.textContent)).length === k, n, { timeout: 30000 });
  }

  const row = gm.locator('[data-handles="world"]');
  const figure = (id) => gm.locator(`[data-strip="${id}"] [data-strip-figure]`);
  async function type(id, text) {
    await figure(id).click();
    const entry = gm.locator(`[data-strip="${id}"] [data-strip-entry]`);
    await entry.fill(text);
    await entry.press("Enter");
    await gm.waitForFunction(([i, t]) => document.querySelector(`[data-strip="${i}"] [data-strip-figure]`)?.textContent.replace(/\s/g, "").includes(t.replace(/\s/g, "")), [id, text], { timeout: 30000 });
  }
  async function edit(day, tilt) {
    await mars.waitFor({ timeout: 30000 });
    await mars.locator(".hit").click();
    await row.waitFor({ timeout: 20000 });
    await gm.waitForFunction(() => !document.querySelector("[data-handles][data-reading]"), null, { timeout: 30000 });
    // Every handle with the system's other worlds as dots: both of one name are there.
    for (const id of ["orbit", "mass", "spin"]) {
      await row.locator(`[data-handle="${id}"]`).click();
      await gm.locator(`[data-strip="${id}"]`).waitFor({ timeout: 10000 }).catch(() => assert.fail(`the ${id} strip did not open: ${errors.join("; ") || "no error"}`));
      if (id === "mass") assert.equal(await gm.locator('[data-strip="mass"] [data-dot="New world"]').count(), 2, "both worlds of one name are dots");
    }
    await type("spin", day);
    await type("spin.tilt", tilt);
    assert.deepEqual(errors, [], errors.join("\n"));
  }
  await go(gm, "system");
  await edit("30 h", "40°");
  await gm.waitForTimeout(1500);
  await gm.reload();
  await edit("31 h", "41°");
  console.log("same names e2e: ok");
} finally {
  await browser.close();
  server.kill();
}
