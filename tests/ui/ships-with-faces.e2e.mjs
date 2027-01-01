// SF1: ships that wear a face, in a real browser against the built shell (scripts/build-shell.sh first). The pack is
// added as a file; the lander the app suggests is landed on the sample Earth and its face follows its readings all the way down, on the
// GM's own seat. Then the pack's own walk is played to its end: from the face, in one press, to the rule behind it, where
// changing one number changes the face. Usage: node tests/ui/ships-with-faces.e2e.mjs [--screens DIR]
import { keepGlobe } from "./chart-first.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { go, more } from "./nav.mjs";
import { chromium, cli, collectErrors, serve, shooter, startAt } from "./harness.mjs";
keepGlobe();

const { screens } = cli();
const shot = shooter(screens, { settle: 2500 });
const server = await serve();
const surface = "[data-surface]";

try {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: screens ? 2 : 1 });
  const errors = collectErrors(page);
  await startAt(page, server.base);
  await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 60000 });
  await more(page, "Campaign…");
  const od = page.getByRole("dialog", { name: "Campaign" });
  await od.getByLabel("File", { exact: true }).setInputFiles("store-packs/ships-with-faces/pack.json");
  await od.locator("[data-pack-check]").waitFor({ timeout: 120000 });
  await od.getByRole("button", { name: "Add it to this campaign" }).click();
  await od.getByText(/^Added\./).waitFor({ timeout: 120000 });
  await od.getByRole("button", { name: "Close", exact: true }).click();

  await go(page, "system");
  await more(page, "Make a system");
  const dlg = page.getByRole("dialog", { name: "Make a system" });
  await dlg.getByRole("tab", { name: "Import a V3 save" }).click();
  await dlg.getByRole("button", { name: "Try a sample save" }).click();
  await dlg.getByLabel("Import report").waitFor({ timeout: 30000 });
  await dlg.getByRole("button", { name: "Add this system to the campaign" }).click();
  const earth = page.locator('.area-chart .body[aria-label^="Earth"]').first();
  await earth.waitFor({ timeout: 30000 });
  await earth.locator(".hit").click();
  await go(page, "surface");
  await page.waitForSelector(`${surface} [data-landmark-row^='continent']`, { timeout: 60000 });
  await page.locator("[data-landmark-row^='continent']").first().click();
  await page.waitForSelector(`${surface}:not([data-verdict=''])`, { timeout: 30000 });
  assert.equal(await page.locator(`${surface} [data-lander]`).inputValue(), "design:kittiwake", "the lander the app suggests wears one");
  await page.locator("[data-land]").click();
  await page.waitForSelector(`${surface}[data-phase='flying']`, { timeout: 60000 });
  await page.waitForSelector(`${surface}[data-face]`, { timeout: 60000 });

  // Slow the film right down, so that each moment asked for is the moment looked at.
  const slide = (which, v) => page.locator(which).evaluate((el, x) => ((el.value = String(x)), el.dispatchEvent(new Event("input", { bubbles: true }))), v);
  await slide("[data-film-pace]", 0);
  const seen = [];
  for (let u = 0.02; u < 1; u += 0.07) {
    await slide("[data-film-at]", u);
    await page.waitForTimeout(400);
    const face = await page.locator(surface).getAttribute("data-face");
    if (seen.at(-1) === face) continue;
    seen.push(face);
    await shot(page, `land-${String(Math.round(u * 100)).padStart(2, "0")}-${face}`);
  }
  console.log(`the faces of one landing: ${seen.join(", ")}`);
  assert.ok(seen.length >= 3, "its face changes as it comes down");
  assert.ok(seen.some((f) => ["scared", "terrified", "alarmed"].includes(f)), "the heat or the ground frightens it");
  await page.locator("[data-skip]").click({ timeout: 5000 }).catch(() => {});
  await page.waitForSelector(`${surface}[data-phase='down']`, { timeout: 60000 });
  await page.waitForFunction(() => ["content", "happy", "overjoyed", "dizzy", "dead"].includes(document.querySelector("[data-surface]")?.getAttribute("data-face") ?? ""), null, { timeout: 30000 });
  await shot(page, "down");

  // The pack's walk, which this campaign now offers: each step's control is the one the walk points at.
  const { walk } = JSON.parse(readFileSync("store-packs/ships-with-faces/pack.json", "utf8")).provides.other.introduction;
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.locator("[data-more-start]").click();
  await shot(page, "offered");
  await page.locator(`[data-pack-walk="${walk.id}"]`).click();
  for (const s of walk.steps.filter((x) => x.size !== "phone")) {
    await page.waitForSelector(`[data-walk-step="${s.id}"]`, { timeout: 60000 }).catch(() => assert.fail(`the walk never reached step ${s.id}`));
    const t = page.locator("[data-walk-target]").first();
    await t.waitFor({ timeout: 60000 }).catch(() => assert.fail(`step ${s.id} found no control on the page`));
    await shot(page, `walk-${s.id}`);
    if (s.id === "moment") await t.selectOption({ label: /"(.*)"/.exec(s.turn)[1] });
    else if (s.id === "brave") (await t.fill(/type (\d+)/.exec(s.turn)[1]), await t.press("Enter"));
    else await t.click({ button: s.gesture === "menu" ? "right" : "left" });
  }
  await page.waitForSelector('[data-walk-step="end"]', { timeout: 60000 }).catch(() => assert.fail("the last step never finished"));
  const face = await page.locator("[data-flow-face]").getAttribute("data-flow-face");
  console.log(`terrified, until one number is changed: ${face}`);
  assert.notEqual(face, "terrified", "the braver ship is no longer terrified");
  await shot(page, "walk-end");
  assert.match(await page.locator('[aria-label="Before and with it"] [data-kind="feeling.fright"]').innerText(), /Follows/i, "the draft says the faces follow it");
  assert.deepEqual(errors, []);
  await browser.close();
  console.log("ships with faces: ok");
} finally {
  server.kill();
}
