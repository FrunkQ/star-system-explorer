// A world, its star and its system are renamed after they are placed (ED15; Alex, 29 Dec 2026: "we cant edit a worlds
// name after placement?"). A real browser against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/rename.e2e.mjs
// In the Solar System: Mars's card on the Edit desk takes a new name, the chart follows, one Undo puts it back; a world
// added without a name is named on the page it opens; the system's own name is typed over; and a reload keeps them all.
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
  const body = (name) => gm.locator(`.area-chart .body[aria-label^="${name},"]`).first();
  const title = (t) => gm.waitForFunction((x) => document.querySelector(".place h1.title")?.textContent?.trim() === x, t, { timeout: 30000 });
  // Whether the browser would ask before the page is left: only while a change is not kept yet.
  const asks = () => gm.evaluate(() => !dispatchEvent(new Event("beforeunload", { cancelable: true })));
  const kept = () => gm.locator("[data-kept]:not([data-keeping])").waitFor({ state: "attached", timeout: 30000 });
  const type = async (field, name) => {
    await field.fill(name);
    await field.press("Enter");
  };
  await body("Mars").waitFor({ timeout: 30000 });
  await desk(gm, "Edit");
  await body("Mars").locator(".hit").click();
  const card = gm.locator("section.card [data-name-of$='/body:mars'] input");
  await card.waitFor({ timeout: 20000 });
  assert.equal(await card.inputValue(), "Mars");
  // The card re-reads its world soon after it opens: what is half typed must outlast that.
  await card.fill("Barsoom");
  await gm.waitForTimeout(800);
  assert.equal(await card.inputValue(), "Barsoom", "a re-read does not wipe what is being typed");
  await card.press("Enter");
  await body("Barsoom").waitFor({ timeout: 30000 });
  assert.equal(await body("Mars").count(), 0, "the old name is gone from the chart");
  await gm.locator("section.card h2", { hasText: "Barsoom" }).waitFor({ timeout: 10000 });
  if (process.env.SHOTS) await gm.screenshot({ path: `${process.env.SHOTS}/card.png` });
  await gm.keyboard.press("Escape");
  await gm.evaluate(() => document.activeElement?.blur());
  await gm.keyboard.press("Control+z");
  await body("Mars").waitFor({ timeout: 30000 });
  // With the clock running, a change is still kept while it runs, and the ticks alone hold nobody on the page.
  await kept();
  await gm.locator('button[aria-label="Play"]').first().click();
  await gm.waitForTimeout(1000);
  assert.equal(await asks(), false, "a running clock is not a change to lose");
  await gm.keyboard.press("Control+Shift+z");
  await body("Barsoom").waitFor({ timeout: 30000 });
  await kept();
  await gm.locator('button[aria-label="Pause"]').first().click();

  // A world just added, and the system, on the system edit screen.
  await go(gm, "system-edit");
  await gm.locator("[data-strip-add]").click();
  const more = gm.locator("[data-system-edit] button.fold", { hasText: "Something else" });
  await more.waitFor({ timeout: 30000 });
  if ((await more.getAttribute("aria-expanded")) !== "true") await more.click();
  await gm.locator("[data-add-anything]").click();
  const added = gm.locator("[data-system-edit] section.page [data-name-of] input");
  await added.waitFor({ timeout: 30000 });
  assert.equal(await added.inputValue(), "New world");
  await type(added, "Thistle");
  await gm.locator("[data-strip-body]", { hasText: "Thistle" }).waitFor({ timeout: 30000 });
  await type(gm.locator("[data-system-edit] aside [data-name-of] input"), "Homeward");
  await gm.waitForSelector("[data-keeping]", { state: "attached", timeout: 5000 });
  assert.equal(await asks(), true, "a change not kept yet: the browser asks before the page is left");
  await title("Homeward");
  if (process.env.SHOTS) await gm.screenshot({ path: `${process.env.SHOTS}/system-edit.png` });

  await go(gm, "system");
  await body("Thistle").waitFor({ timeout: 30000 });
  // The last change is kept in the browser before the page goes, however long the engine takes over it.
  await kept();
  assert.equal(await asks(), false, "with everything kept, the page is left without a word");
  await gm.reload();
  await body("Barsoom").waitFor({ timeout: 60000 });
  await body("Thistle").waitFor({ timeout: 30000 });
  await title("Homeward");
  assert.deepEqual(errors, [], errors.join("\n"));
  console.log("rename e2e: ok");
} finally {
  await browser.close();
  server.kill();
}
