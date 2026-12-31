// Bookmarks (PB2b), in a real browser against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/bookmarks.e2e.mjs [--screens <dir>]
// The GM selects Tarn, bookmarks it beside Undo and names it, goes elsewhere, and the bookmark takes them back exactly
// (the world selected, the instrument in front). The bookmark is kept with the campaign: it is still there after a
// reload, and it opens its own system from another one. Reordered by dragging; removed. On the Play desk the on-air chip sits in the top bar.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { desk, go, more } from "./nav.mjs";
import { chromium, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";

const { screens } = cli();
const server = await serve();
const base = server.base;
const shot = shooter(screens, { settle: 500 });

try {
  const browser = await chromium.launch();
  const context = await browser.newContext();
  const errors = [];
  const gm = await context.newPage();
  await gm.setViewportSize({ width: 1440, height: 900 });
  collectErrors(gm, errors, "gm");
  await startAt(gm, base);
  await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])");

  // Select Tarn and open the Bookmarks list beside the tools (B does the same).
  await gm.locator("[role=button][aria-label^='Tarn'] circle.hit").first().click();
  await gm.waitForSelector("section[aria-label='Tarn']");
  const screenNow = await gm.locator("main.stage").getAttribute("data-screen");
  await gm.getByRole("button", { name: "Keep a postcard" }).click();
  const list = gm.locator("[data-bookmarks-list]");
  await list.waitFor();
  assert.match(await list.innerText(), /A postcard keeps where you are/);
  await list.locator("[data-bookmark-add]").click();
  const name = list.locator("[data-bookmark-name]");
  await name.waitFor();
  assert.match(await name.inputValue(), /^Tarn/);
  await name.fill("Tarn, the approach");
  await name.press("Enter");
  assert.equal(await list.locator("[data-bookmark-go]").first().innerText(), "Tarn, the approach");
  await shot(gm, "bookmarks-list");

  // Somewhere else, then back.
  await gm.keyboard.press("Escape");
  await list.waitFor({ state: "detached" });
  await gm.keyboard.press("Escape");
  await gm.waitForFunction(() => !document.querySelector("section[aria-label='Tarn']"));
  await go(gm, "physics");
  await gm.keyboard.press("b");
  await list.locator("[data-bookmark-go]").first().click();
  await list.waitFor({ state: "detached" });
  await gm.waitForSelector("section[aria-label='Tarn']");
  assert.equal(await gm.locator("main.stage").getAttribute("data-screen"), screenNow, "back on the same instrument");

  // Kept with the campaign.
  await gm.waitForTimeout(2500);
  await gm.reload();
  await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])");
  await gm.getByRole("button", { name: "Keep a postcard" }).click();
  await list.waitFor();
  assert.equal(await list.locator("[data-bookmark-go]").count(), 1);
  assert.equal(await list.locator("[data-bookmark-go]").first().innerText(), "Tarn, the approach");

  // From another system of the campaign (the Solar System, by the start sheet's door), the bookmark opens its own system
  // again (DR3b: a bookmark holds its system; before, it said "in another campaign" and stayed put).
  await gm.keyboard.press("Escape");
  await list.waitFor({ state: "detached" });
  await more(gm, "Start sheet");
  await gm.locator('[data-door="sol"]').click();
  const bodyNamed = (re) => [...document.querySelectorAll(".area-chart .body")].some((b) => new RegExp(re).test(b.getAttribute("aria-label") ?? ""));
  await gm.waitForFunction(bodyNamed, "^Earth\\b", { timeout: 30000 });
  await gm.getByRole("button", { name: "Keep a postcard" }).click();
  await list.waitFor();
  await list.locator("[data-bookmark-go]").first().click();
  await list.waitFor({ state: "detached" });
  await gm.waitForFunction(bodyNamed, "^Tarn\\b", { timeout: 30000 });
  await gm.waitForSelector("section[aria-label='Tarn']", { timeout: 30000 });
  assert.equal(await gm.locator("main.stage").getAttribute("data-screen"), screenNow, "back in its own system, on the same instrument");

  // A second, then drag it to the top, then remove the first.
  await gm.locator("[role=button][aria-label^='Kestrel'] circle.hit").first().click();
  await gm.getByRole("button", { name: "Keep a postcard" }).click();
  await list.waitFor();
  await list.locator("[data-bookmark-add]").click();
  await list.locator("[data-bookmark-name]").press("Enter");
  const rows = list.locator("li[data-bookmark]");
  assert.equal(await rows.count(), 2);
  await rows.nth(1).dragTo(rows.nth(0));
  assert.match(await rows.nth(0).innerText(), /Kestrel/);
  await list.locator("[data-bookmark-remove='b1']").click();
  assert.equal(await rows.count(), 1);
  await shot(gm, "bookmarks-reordered");
  await gm.keyboard.press("Escape");

  // The Play desk: the on-air chip is in the top bar once shared, and opens the Switchboard.
  await desk(gm, "Play");
  const popup = context.waitForEvent("page", { timeout: 3000 }).catch(() => null);
  await gm.getByRole("button", { name: "Share with players" }).click();
  (await popup)?.close();
  const chip = gm.locator("header.bar [data-on-air]");
  await chip.waitFor();
  assert.equal(await gm.locator("[data-on-air]").count(), 1, "one chip, in the top bar");
  await shot(gm, "bookmarks-run-bar");
  // In a small window the level in view keeps its name, which opens its list: on air it was squeezed to nothing (the red
  // "element is not visible" of placed-secret.e2e). The line stays clear of Find beside it.
  const size = gm.viewportSize();
  for (const width of [1180, 1000, 901, 900, 800, 765]) {
    await gm.setViewportSize({ width, height: 700 });
    const name = await gm.locator("nav.place [data-level-open]").first().boundingBox();
    assert.ok(name && name.width >= 20, `at ${width} px the place's name is ${name?.width} px wide`);
    const [end, find] = [await gm.locator("nav.place .lv").last().boundingBox(), await gm.locator("nav.place .goto").boundingBox()];
    assert.ok(end && find && end.x + end.width <= find.x + 1, `at ${width} px the line runs under Find`);
  }
  if (size) await gm.setViewportSize(size);
  await chip.click();
  await gm.locator("[data-switchboard]").waitFor();
  await go(gm, "system");
  await desk(gm, "Explore");
  assert.equal(await gm.locator("header.bar [data-on-air]").count(), 0);
  assert.equal(await gm.locator("[data-on-air]").count(), 1, "on the status line on other desks");

  assert.deepEqual(errors, []);
  await browser.close();
  console.log("bookmarks e2e: ok");
} finally {
  server.kill();
}
