// The Starship to Mars packs in a real browser, against the built shell (scripts/build-shell.sh first): the parts, craft and
// timeline added through the Open door over the Solar System, Roll call while the first crew is on its way, a ship's
// card with its model, and the base on the ground on the day you look, as big as it was then.
// Usage: node tests/ui/starship-to-mars.e2e.mjs [--screens <dir>]
import { keepGlobe } from "./chart-first.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { go, more } from "./nav.mjs";
import { chromium, cli, collectErrors, serve, shooter, startAt } from "./harness.mjs";
keepGlobe();

const { screens } = cli();
const shot = shooter(screens, { settle: 2500 });
const packs = ["spaceflight-parts", "starship-to-mars-craft", "starship-to-mars"];
const dir = mkdtempSync(join(tmpdir(), "stm-"));
for (const p of packs) execFileSync(process.execPath, ["scripts/pack.mjs", "bundle", `store-packs/${p}`, join(dir, `${p}.json`)], { stdio: "pipe" });
const server = await serve();
const surface = "[data-surface]";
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

  const panel = page.locator("[data-rollcall]");
  const dated = async (day) => {
    await go(page, "rollcall");
    await panel.waitFor({ timeout: 60000 });
    await panel.locator("[data-rollcall-date]").click();
    await panel.locator("[data-rollcall-type]").fill(day);
    await panel.locator("[data-rollcall-type]").press("Enter");
    await page.waitForFunction((d) => document.querySelector("[data-rollcall-date]")?.textContent?.trim() === d, day, { timeout: 30000 });
  };

  // The second fleet, with the first people for Mars aboard one of its ships.
  await dated("1 May 2031");
  await page.waitForFunction(() => /ON THE WAY TO MARS/i.test(document.querySelector("[data-rollcall]")?.textContent ?? ""), null, { timeout: 30000 });
  assert.ok((await panel.innerText()).includes("Mars ship 25"), "the first crew are on the roll");
  await shot(page, "1-roll-call-2031");
  await go(page, "system");
  const mark = page.locator('.area-chart [data-ship="stm-2031-ship-1"]');
  await mark.waitFor({ timeout: 60000 });
  await mark.dispatchEvent("pointerdown");
  const card = page.locator('[data-ship-card="stm-2031-ship-1"]');
  await card.locator("[data-craft-model]").waitFor({ timeout: 60000 });
  await shot(page, "2-mars-ship-2031");

  // On the ground beside a base, on a day: how many parts of the picture stand there.
  let steady = false;
  const beside = async (world, base, day, name) => {
    await dated(day);
    await go(page, "system");
    await page.locator(`.area-chart .body[aria-label^="${world}"]`).first().locator(".hit").click({ timeout: 30000 });
    // Picked in the page the moment the list is there: a pick made before the world was read used to do nothing.
    await page.evaluate((base) => {
      const seen = new MutationObserver(() => {
        const list = document.querySelector("[data-held-here]");
        const it = [...(list?.options ?? [])].find((o) => o.textContent === base);
        if (!it) return;
        seen.disconnect();
        list.value = it.value;
        list.dispatchEvent(new Event("change", { bubbles: true }));
      });
      seen.observe(document.body, { childList: true, subtree: true });
    }, base);
    await go(page, "surface");
    await page.locator("[data-held-here]").waitFor({ timeout: 90000 });
    await page.waitForSelector(`${surface}:not([data-verdict=''])`, { timeout: 60000 });
    await page.locator("[data-land]").click();
    await page.waitForSelector(`${surface}[data-phase='flying'], ${surface}[data-phase='down']`, { timeout: 60000 });
    if ((await page.locator(surface).getAttribute("data-phase")) === "flying") {
      // The ship's screen is known a while into the way down; what it brings to the film bar moves no button there.
      if (!steady) {
        const skip = () => page.evaluate(() => { const r = document.querySelector("[data-skip]")?.getBoundingClientRect(); return r && [Math.round(r.x), Math.round(r.y)]; });
        const before = (await page.locator("[data-call-alert]").count()) ? null : await skip();
        await page.locator("[data-call-alert]").waitFor({ timeout: 60000 });
        if (before) assert.deepEqual(await skip(), before, "Skip to the ground stays where it was");
        steady = true;
      }
      await page.locator("[data-skip]").click();
    }
    await page.waitForSelector(`${surface}[data-phase='down']`, { timeout: 60000 });
    await page.waitForSelector(`${surface}[data-built]:not([data-built='0'])`, { timeout: 90000 });
    await shot(page, name);
    const n = Number(await page.locator(surface).getAttribute("data-built"));
    await page.locator("[data-take-off]").click();
    return n;
  };
  const works = await beside("Mars", "Arcadia base", "1 March 2030", "3-fuel-works-2030");
  assert.ok(works >= 1, `the fuel works stands in 2030, not ${works} things`);
  const later = await beside("Mars", "Arcadia base", "1 March 2034", "4-arcadia-2034");
  assert.ok(later > works, `more stands there in 2034 (${later}) than in 2030 (${works})`);
  assert.deepEqual(errors, [], "page errors");
  console.log("starship to mars e2e: ok");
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
