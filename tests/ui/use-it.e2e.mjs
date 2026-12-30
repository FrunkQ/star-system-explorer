// The "Use it in your work" page (US2), in a real browser against the built shell (scripts/build-shell.sh first): every
// picture loads, each credit copies in one press, the logos download, both themes, nothing off the side on a phone, and
// Help opens it. Usage: node tests/ui/use-it.e2e.mjs [--screens <dir>]
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { chromium, cli, collectErrors, serve, shooter, startAt } from "./harness.mjs";

const { screens } = cli();
const server = await serve();
const { base } = server;
const shot = shooter(screens, { settle: 300 });
const browser = await chromium.launch();
try {
  for (const [vp, viewport] of [["desk", { width: 1280, height: 900 }], ["phone", { width: 390, height: 844 }]]) {
    for (const theme of ["chart-room", "night-chart"]) {
      const ctx = await browser.newContext({ viewport, permissions: ["clipboard-read", "clipboard-write"] });
      await ctx.addInitScript((t) => localStorage.setItem("sse4.theme", t), theme);
      const page = await ctx.newPage();
      const errors = collectErrors(page);
      await page.goto(`${base}use-it.html`);
      await page.locator("h1").waitFor();
      assert.equal(await page.getAttribute("html", "data-theme"), theme);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "nothing off the side");
      const blank = await page.evaluate(async () => {
        const imgs = [...document.images];
        for (const i of imgs) i.loading = "eager";
        await Promise.all(imgs.map((i) => i.decode().catch(() => undefined)));
        return { n: imgs.length, bad: imgs.filter((i) => !i.naturalWidth || !i.alt).map((i) => i.src) };
      });
      assert.ok(blank.n >= 15, `${blank.n} pictures`);
      assert.deepEqual(blank.bad, [], "every picture loads and says what it is");
      await shot(page, `page-${vp}-${theme}`, true);
      for (const id of ["video", "screen", "end"]) {
        await page.locator(`[data-credit-copy='${id}']`).click();
        await page.locator(`[data-credit-copy='${id}']`).filter({ hasText: "Copied" }).waitFor();
        const text = await page.evaluate(() => navigator.clipboard.readText());
        assert.equal(text, await page.locator(`[data-credit-line='${id}']`).innerText());
        assert.match(text, /Star System Explorer.*starsystemx\.com/);
      }
      const [logo] = await Promise.all([page.waitForEvent("download"), page.locator("a[download$='.png']").click()]);
      assert.equal(logo.suggestedFilename(), "star-system-explorer-white.png");
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  }
  const app = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await startAt(app, base);
  await app.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
  await app.keyboard.press("?");
  const door = app.locator("dialog[open] [data-help-use-it]");
  await door.waitFor();
  assert.equal(await door.getAttribute("href"), "./use-it.html");
  await shot(app, "help");
  console.log("use it: page, credits, logos, Help door");
} finally {
  await browser.close();
  server.kill();
}
