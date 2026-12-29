// Mission scenarios (MS1, MS2, MS4) in a real browser, against the built shell: the Starship to Mars pack added over the Solar
// System offers itself on the front page, its offer opens the screen, and the totals, the distance curve and the dates
// are there; a figure moved works the plan out again, and flown, its ships are on the map (MS4); on a phone nothing runs off the side. Usage: node tests/ui/scenarios.e2e.mjs [--screens <dir>]
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { go, more } from "./nav.mjs";
import { chromium, cli, collectErrors, serve, shooter, startAt } from "./harness.mjs";

const { screens } = cli();
const shot = shooter(screens, { settle: 1000 });
const dir = mkdtempSync(join(tmpdir(), "scenarios-"));
const packs = ["spaceflight-parts", "starship-to-mars-craft", "starship-to-mars"];
for (const p of packs) execFileSync(process.execPath, ["scripts/pack.mjs", "bundle", `store-packs/${p}`, join(dir, `${p}.json`)], { stdio: "pipe" });
const server = await serve();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: screens ? 2 : 1 });
const errors = collectErrors(page);
try {
  await startAt(page, server.base, "sol");
  await page.locator('.area-chart .body[aria-label^="Earth,"]').first().waitFor({ timeout: 60000 });
  await more(page, "Campaign…");
  const od = page.getByRole("dialog", { name: "Campaign" });
  for (const p of packs) {
    await od.getByLabel("File", { exact: true }).setInputFiles(join(dir, `${p}.json`));
    await od.locator("[data-opened='pack']").waitFor({ timeout: 60000 });
    await od.locator("[data-pack-check]").waitFor({ timeout: 120000 });
    await od.getByRole("button", { name: "Add it to this campaign" }).click();
    await od.getByText(/^Added\./).waitFor({ timeout: 120000 });
  }
  await od.getByRole("button", { name: "Close", exact: true }).click();

  // The front page offers the pack, and its offer opens the scenarios.
  await more(page, "Start sheet");
  await page.locator('[data-pack-open="fan.starship-to-mars"]').click();
  await page.locator("[data-scenario-plan]:not([data-distances='0'])").waitFor({ timeout: 60000 });
  const answer = page.locator("[data-scenario-answer]");
  const figure = (k) => page.locator(`[data-scenario-figure="${k}"] dd`).innerText();
  assert.equal(await answer.innerText(), "193 launches to put the first 12 people on Mars");
  assert.deepEqual([await figure("ships"), await figure("tankers"), await figure("poured"), await figure("people")], ["25", "158", "14,203 t", "August 2031"]);
  await shot(page, "1-first-people");

  // A figure moved works the flights out again, says what the pack had, and goes back to it.
  const slider = page.locator('[data-figure="tanker"] input');
  await page.locator('[data-figure="tanker"] [data-figure-moves]').waitFor({ timeout: 30000 });
  await slider.fill("200");
  await page.locator("[data-scenario-changed]").waitFor({ timeout: 30000 });
  assert.match(await page.locator("[data-scenario-changed]").innerText(), /where the pack has 193/);
  assert.equal(await figure("tankers"), "86", "14,203 t needs 71 at least; the rest is what boils away and what is left in each store");
  assert.equal(await figure("ships"), "25");
  await page.evaluate(() => globalThis.sse.drive("scenario_set", { figure: "cargo", value: 150 }));
  await page.locator("[data-scenario-warnings]").waitFor({ timeout: 30000 });
  await page.locator('[data-figure="cargo"] [data-figure-moves]').waitFor({ timeout: 30000 });
  await shot(page, "4-changed");
  await page.locator("[data-scenario-figures]").scrollIntoViewIfNeeded();
  await shot(page, "5-figures");

  // Flown, its ships are on the map in place of the pack's own; it is one pack of the campaign's, and one press takes it off.
  const flown = (as) => page.locator(`[data-scenario-flown="${as}"]`).waitFor({ timeout: 90000 });
  const tankers = await figure("tankers");
  // Its words are read off its own ground: a colour name no theme has fell back to ink on ink (29 Dec 2026).
  const told = await page.locator("[data-scenario-fly]").evaluate((b) => {
    const light = (c) => c.match(/[\d.]+/g).slice(0, 3).map((v) => ((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))(v / 255)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
    const [x, y] = [getComputedStyle(b).color, getComputedStyle(b).backgroundColor].map(light).sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  });
  assert.ok(told > 4.5, `the button's words stand ${told.toFixed(1)} to 1 off it`);
  await page.locator("[data-scenario-fly]").scrollIntoViewIfNeeded();
  await shot(page, "6-fly-button");
  await page.locator("[data-scenario-fly]").click();
  await flown("yes");
  assert.equal(await figure("tankers"), tankers, "the plan on the page is still the changed one");
  await shot(page, "8-flown");
  await page.locator("[data-scenario-see]").click();
  await answer.waitFor({ state: "detached", timeout: 15000 });
  await page.waitForTimeout(6000);
  assert.match(await page.locator("body").innerText(), /9 December 2028/, "the day after the first ship leaves");
  await shot(page, "9-on-the-map");
  await page.locator("[data-ship*='fly-first-people-on-mars-machines-2028-ship']").first().waitFor({ state: "attached", timeout: 30000 });
  await go(page, "scenarios");
  await flown("yes");
  await page.locator("[data-scenario-reset]").click();
  await page.locator("[data-scenario-changed]").waitFor({ state: "detached" });
  assert.equal(await answer.innerText(), "193 launches to put the first 12 people on Mars");
  const refused = await page.evaluate(() => globalThis.sse.drive("scenario_set", { figure: "nothing", value: 1 }));
  assert.match(JSON.stringify(refused), /no figure called nothing/);

  // The Moon plan has no flights in the pack: it is worked out from its figures, and says so.
  await page.locator('[data-scenario-pick="fan.first-base-on-the-moon"]').click();
  await page.locator("[data-scenario-plan]:not([data-distances='0'])").waitFor({ timeout: 30000 });
  assert.match(await answer.innerText(), /^\d+ launches to land 6 people on the Moon and start a base$/);
  assert.match(await page.locator(".scenarios .foot").innerText(), /no ship on the map flies this plan yet/);
  await shot(page, "7-moon");
  await page.locator("[data-scenario-fly]").click();
  await flown("yes");
  assert.doesNotMatch(await page.locator(".scenarios .foot").innerText(), /no ship on the map/);
  await page.locator("[data-scenario-see]").click();
  await answer.waitFor({ state: "detached", timeout: 15000 });
  await page.waitForTimeout(6000);
  await shot(page, "10-moon-on-the-map");
  await go(page, "scenarios");
  assert.deepEqual(await page.evaluate(() => globalThis.sse.drive("scenario_unfly")), { status: "done" });
  await flown("no");

  // The other plan, and a press on a date moves the date in view.
  await page.locator('[data-scenario-pick="fan.growing-mars-base"]').click();
  assert.match(await answer.innerText(), /^334 launches/);
  await page.locator("[data-scenario-plan]:not([data-distances='0'])").waitFor({ timeout: 30000 });
  await page.getByRole("button", { name: "Back to now" }).click();
  await page.locator("[data-scenario-seen]").waitFor({ state: "detached", timeout: 15000 });
  assert.equal(await page.locator("[data-scenario-seen]").count(), 0, "today is before the plan");
  await page.locator('[data-scenario-step="people-2031"] .link').first().click();
  await page.locator("[data-scenario-seen]").waitFor({ state: "attached", timeout: 15000 });
  await shot(page, "2-growing-base");

  // Kept while the page is: away and back is the same plan.
  await go(page, "system");
  await go(page, "scenarios");
  assert.match(await answer.innerText(), /^334 launches/);

  // A command opens the screen on one plan, as a pack's page will; a plan nobody has says so.
  await go(page, "system");
  assert.deepEqual(await page.evaluate(() => globalThis.sse.drive("scenario_open", { scenario: "fan.first-people-on-mars" })), { status: "done" });
  await answer.waitFor({ timeout: 15000 });
  assert.match(await answer.innerText(), /^193 launches/);
  assert.match(JSON.stringify(await page.evaluate(() => globalThis.sse.drive("scenario_open", { scenario: "nobodys" }))), /No pack in this campaign has a plan called nobodys/);

  await page.evaluate(() => globalThis.sse.drive("theme"));
  await shot(page, "6-dark");
  await page.setViewportSize({ width: 390, height: 844 });
  await shot(page, "3-phone");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "nothing runs off a phone's side");
  assert.deepEqual(errors, [], "page errors");
  console.log("scenarios e2e: ok");
} catch (e) {
  console.error(e);
  process.exitCode = 1;
  await shot(page, "failed").catch(() => {});
} finally {
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
  server.kill();
}
process.exit();
