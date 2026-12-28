// Mission scenarios (MS1) in a real browser, against the built shell: the Starship to Mars pack added over the Solar
// System offers itself on the front page, its offer opens the screen, and the totals, the distance curve and the dates
// are there; on a phone nothing runs off the side. Usage: node tests/ui/scenarios.e2e.mjs [--screens <dir>]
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
const packs = ["starship-to-mars-craft", "starship-to-mars"];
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
  assert.deepEqual([await figure("ships"), await figure("tankers"), await figure("poured"), await figure("people")], ["25", "158", "14,220 t", "August 2031"]);
  await shot(page, "1-first-people");

  // The other plan, and a press on a date moves the date in view.
  await page.locator('[data-scenario-pick="fan.growing-mars-base"]').click();
  assert.match(await answer.innerText(), /^334 launches/);
  await page.locator("[data-scenario-plan]:not([data-distances='0'])").waitFor({ timeout: 30000 });
  assert.equal(await page.locator("[data-scenario-seen]").count(), 0, "today is before the plan");
  await page.locator('[data-scenario-step="people-2031"] .link').first().click();
  await page.locator("[data-scenario-seen]").waitFor({ state: "attached", timeout: 15000 });
  await shot(page, "2-growing-base");

  // Kept while the page is: away and back is the same plan.
  await go(page, "system");
  await go(page, "scenarios");
  assert.match(await answer.innerText(), /^334 launches/);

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
