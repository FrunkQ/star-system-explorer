// The acknowledgements page, in a real browser against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/acknowledgements.e2e.mjs [--screens <dir>]
// From a "why?" to the page at that block, from a block on the page back to the app's flow, finding and the checked
// states, the doors in Help and on the start sheet, both themes, and nothing off the side on a phone.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { chromium, cli, collectErrors, serve, shooter } from "./harness.mjs";

const { screens } = cli();
const server = await serve();
const { base } = server;
const shot = shooter(screens, { settle: 300 });
const browser = await chromium.launch();
try {
  for (const [vp, viewport] of [["desk", { width: 1280, height: 900 }], ["phone", { width: 390, height: 844 }]]) {
    for (const theme of ["chart-room", "night-chart"]) {
      const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2 });
      await ctx.addInitScript((t) => localStorage.setItem("sse4.theme", t), theme);
      const page = await ctx.newPage();
      const errors = collectErrors(page);
      await page.goto(`${base}acknowledgements.html`);
      await page.locator("[data-ack-source]").first().waitFor();
      assert.equal(await page.getAttribute("html", "data-theme"), theme);
      assert.equal(await page.locator("[data-ack-source]").count(), 60, "a first page, not the whole list");
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "nothing off the side");
      await shot(page, `page-${vp}-${theme}`);
      if (theme === "chart-room") {
        await page.locator("[data-ack-find]").fill("koester 2009");
        const row = page.locator("[data-ack-source='koester2009']");
        await row.waitFor();
        assert.match(await row.innerText(), /Checked/);
        await page.locator("[data-ack-find]").fill("");
        // On the whole list: how many wait to be checked shrinks as the reference check goes on.
        await page.locator("[data-ack-more]").click();
        assert.equal(await page.locator("[data-ack-source]").count(), 300);
        await page.locator("[data-ack-state='unchecked']").click();
        assert.match(await page.locator("[data-ack-source]").first().innerText(), /Not checked yet/);
        for (const id of ["data", "code", "libraries"]) await page.locator(`#${id}`).scrollIntoViewIfNeeded().then(() => shot(page, `${id}-${vp}`));
        await page.locator("#libraries details").first().locator("summary").click();
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "a licence's lines wrap");
      }
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  }

  // From a "why?" to its block on the page, and back to the app at that block.
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const app = await ctx.newPage();
  const errors = collectErrors(app);
  await app.goto(base);
  const door = app.locator("[data-start-acknowledgements]");
  await door.waitFor();
  assert.equal(await door.getAttribute("href"), "./acknowledgements.html");
  await app.goto(`${base}#chart`);
  await app.reload();
  await app.locator("[role=button][aria-label^='Tarn']").focus();
  await app.keyboard.press("Enter");
  await app.locator("section[aria-label='Tarn'] .field").filter({ hasText: /^surface/i }).getByRole("button", { name: /why/i }).click();
  const link = app.locator(".explain [data-ack-link]");
  await link.waitFor();
  await link.scrollIntoViewIfNeeded();
  await shot(app, "why");
  const block = new URL(await link.getAttribute("href"), base).searchParams.get("block");
  assert.match(block, /^sse\./);
  const [page] = await Promise.all([ctx.waitForEvent("page"), link.click()]);
  await page.locator(`[data-ack-block='${block}']`).waitFor();
  assert.ok((await page.locator("[data-ack-source]").count()) >= 1, "the block's own sources, and only those");
  assert.ok((await page.locator("[data-ack-source]").count()) < 20);
  await shot(page, "block");
  await page.locator("[data-ack-open]").click();
  await page.locator("[data-state-hash]").first().waitFor();
  await page.locator(".editor").waitFor({ timeout: 20000 });
  await page.waitForTimeout(500);
  assert.equal(await page.locator("[data-start-acknowledgements]").count(), 0, "no start sheet in the way");
  await shot(page, "back-in-the-app");
  await page.goto(`${base}acknowledgements.html?block=my.own.block`);
  await page.getByText("my.own.block is not one of the blocks SSE4 ships").waitFor();

  await app.keyboard.press("Escape");
  await app.locator("body").click({ position: { x: 5, y: 895 } });
  await app.keyboard.press("?");
  await app.locator("dialog[open] [data-help-acknowledgements]").waitFor();
  await shot(app, "help");
  assert.deepEqual(errors, []);
  console.log("acknowledgements: page, why? and back, Help and start sheet doors");
} finally {
  await browser.close();
  server.kill();
}
