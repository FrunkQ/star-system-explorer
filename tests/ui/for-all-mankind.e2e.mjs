// The For All Mankind fan packs in a real browser, against the built shell (scripts/build-shell.sh first): the parts,
// the craft and the timeline added through the Open door over the Solar System, Roll call on a day of the race to Mars,
// a craft's card with its model, and the bases standing on the ground on the day you look, as big as they were then;
// with the space centres pack it suggests, Launch Complex 39 the day before Apollo 11.
// Usage: node tests/ui/for-all-mankind.e2e.mjs [--screens <dir>]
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
const packs = ["spaceflight-parts", "starship-parts", "for-all-mankind-parts", "for-all-mankind", "space-centres"];
const dir = mkdtempSync(join(tmpdir(), "fam-"));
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

  // The race to Mars: three crews on the way, and one nobody knew of.
  await dated("1 December 1994");
  await page.waitForFunction(() => /ON THE WAY TO MARS/i.test(document.querySelector("[data-rollcall]")?.textContent ?? ""), null, { timeout: 30000 });
  for (const name of ["Phoenix", "Sojourner 1", "Mars-94", "North Korean Mars capsule"]) assert.ok((await panel.innerText()).includes(name), name);
  await shot(page, "1-roll-call-1994");
  await go(page, "system");
  const mark = page.locator('.area-chart [data-ship="fam-phoenix"]');
  await mark.waitFor({ timeout: 60000 });
  await mark.dispatchEvent("pointerdown");
  const card = page.locator('[data-ship-card="fam-phoenix"]');
  await card.locator("[data-craft-model]").waitFor({ timeout: 60000 });
  await shot(page, "2-phoenix-1994");

  // Goldilocks on its way in, before anyone reached it: the asteroid itself is its model.
  await dated("1 August 2003");
  await go(page, "system");
  const asteroid = page.locator('.area-chart [data-ship="fam-goldilocks"]');
  await asteroid.waitFor({ timeout: 60000 });
  await asteroid.dispatchEvent("pointerdown");
  await page.locator('[data-ship-card="fam-goldilocks"] [data-craft-model] canvas[data-parts="1"]').waitFor({ timeout: 60000 });
  await shot(page, "5-goldilocks-2003");

  // On the ground beside a base, on a day: how many parts of the picture stand there.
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
    if ((await page.locator(surface).getAttribute("data-phase")) === "flying") await page.locator("[data-skip]").click();
    await page.waitForSelector(`${surface}[data-phase='down']`, { timeout: 60000 });
    await page.waitForSelector(`${surface}[data-built]:not([data-built='0'])`, { timeout: 90000 });
    await shot(page, name);
    const n = Number(await page.locator(surface).getAttribute("data-built"));
    await page.locator("[data-take-off]").click();
    return n;
  };
  const first = await beside("Mars", "Happy Valley", "1 March 1995", "3-happy-valley-1995");
  assert.ok(first >= 2, `the base and the ship stranded beside it stand in 1995, not ${first} things`);
  const later = await beside("Mars", "Happy Valley", "1 June 2012", "4-happy-valley-2012");
  assert.ok(later > first, `more stands there in 2012 (${later}) than in 1995 (${first})`);
  const pads = await beside("Earth", "Launch Pad 39A", "15 July 1969", "5-pad-39a-1969");
  assert.ok(pads >= 5, `the pad, its neighbour and what serves them stand in 1969, not ${pads} things`);
  assert.deepEqual(errors, [], "page errors");
  console.log("for all mankind e2e: ok");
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
