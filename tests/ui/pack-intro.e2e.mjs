// A pack introduces itself on the front page (Alex, 15 Dec 2026), in a real browser against the built shell
// (scripts/build-shell.sh first). A fresh start sheet offers no pack: packs stay optional. Then History of spaceflight
// (and the parts pack it needs) is added as files through Campaign…, like any pack; the start sheet, reopened from
// More, offers it at the top with what it is and how it is used, and "Show me how" plays the pack's own walk to its
// end on the real app by doing what each step asks: a mission postcard and Go there, Roll call, stepping the campaign's date, the craft on the chart,
// the clock. The walk is the pack's, so no walk in it promises what the app does not do.
// Usage: node tests/ui/pack-intro.e2e.mjs [--screens DIR]
import "./chart-first.mjs";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { more, pinClock } from "./nav.mjs";
import { chromium, cli, collectErrors, serve } from "./harness.mjs";

const { screens } = cli();
if (screens) mkdirSync(screens, { recursive: true });
const shot = async (page, n) => screens && (await page.screenshot({ path: `${screens}/pack-intro-${n}.png` }));
const intro = JSON.parse(readFileSync("store-packs/sol-today/pack.json", "utf8")).provides.other.introduction;
const server = await serve();
const bundle = join(tmpdir(), `sol-today-intro-${server.port}.json`);
const parts = join(tmpdir(), `spaceflight-parts-intro-${server.port}.json`);
execFileSync(process.execPath, ["scripts/bundle-pack.mjs", "store-packs/sol-today", bundle], { stdio: "pipe" });
execFileSync(process.execPath, ["scripts/bundle-pack.mjs", "store-packs/spaceflight-parts", parts], { stdio: "pipe" });

let failed = false;
try {
  const browser = pinClock(await chromium.launch());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = collectErrors(page);
  await page.goto(server.base);
  const sheet = page.locator("[data-start]");
  await sheet.waitFor({ timeout: 60000 });
  await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 60000 });
  assert.equal(await page.locator("[data-pack-intros]").count(), 0, "a fresh campaign offers no pack");
  await sheet.locator('[data-door="chart"]').click();

  for (const file of [parts, bundle]) {
    await more(page, "Campaign…");
    const od = page.getByRole("dialog", { name: "Campaign" });
    await od.getByLabel("File", { exact: true }).setInputFiles(file);
    await od.locator("[data-opened='pack']").waitFor({ timeout: 60000 });
    await od.locator("[data-pack-check]").waitFor({ timeout: 120000 });
    await od.getByRole("button", { name: "Add it to this campaign" }).click();
    await od.getByText(/^Added\./).waitFor({ timeout: 120000 });
    await od.getByRole("button", { name: "Close", exact: true }).click();
  }

  // Reopened, the start sheet offers the pack at the top, above everything else on it.
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.locator("[data-more-start]").click();
  const card = page.locator('[data-pack-intro="sse.sol-today"]');
  await card.waitFor({ timeout: 30000 });
  const text = await card.innerText();
  assert.match(text, /History of spaceflight/);
  assert.ok(text.includes(intro.what), "what it is");
  for (const l of intro.how) assert.ok(text.includes(l), `how: ${l}`);
  const [introTop, alphaTop] = await Promise.all([card, page.locator("[data-alpha]")].map((l) => l.evaluate((e) => e.getBoundingClientRect().top)));
  assert.ok(introTop < alphaTop, "offered at the top");
  assert.ok(Number(await card.locator("[data-pack-postcards]").getAttribute("data-pack-postcards")) >= 10, "it starts on its postcards");
  await shot(page, "start-sheet");

  // Show me how: the pack's walk, played as walks.e2e plays the app's own.
  await card.locator(`[data-pack-walk="${intro.walk.id}"]`).click();
  for (const [i, s] of intro.walk.steps.entries()) {
    await page.waitForSelector(`[data-walk-step="${s.id}"]`, { timeout: 90000 }).catch(() => assert.fail(`never reached step ${s.id}`));
    const [phase, auto] = await page.locator(".guide-walk").evaluate((e) => [e.getAttribute("data-walk-phase"), e.hasAttribute("data-walk-auto")]);
    if (phase !== "done" && s.target && s.gesture !== "none") {
      const t = page.locator("[data-walk-target]").first();
      await t.waitFor({ timeout: 60000 }).catch(() => assert.fail(`step ${s.id} found no control on the page`));
      // A craft on Chart 2D is pressed as a pointer goes down (ShipsLayer, an SVG mark); on Chart 3D it is a button.
      if ((await t.evaluate((e) => e.tagName.toLowerCase())) === "g") await t.dispatchEvent("pointerdown"), await t.dispatchEvent("pointerup");
      else await t.click();
    }
    await shot(page, `walk-${i + 1}-${s.id}`);
    if (!s.done || (phase === "done" && !auto)) await page.locator("[data-walk-next]").click();
  }
  await page.waitForSelector('[data-walk-step="end"]', { timeout: 60000 }).catch(() => assert.fail("the last step never finished"));
  await shot(page, "walk-end");
  await page.locator("[data-walk-finish]").click();
  await page.waitForSelector(".guide-walk", { state: "detached", timeout: 5000 });

  // Walked once: the offer stays, and says it can walk again.
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.locator("[data-more-start]").click();
  await card.waitFor({ timeout: 30000 });
  assert.match(await card.locator(`[data-pack-walk="${intro.walk.id}"]`).innerText(), /again/);

  assert.deepEqual(errors, [], "no page errors");
  await browser.close();
  console.log(`pack-intro e2e: History of spaceflight offered at the top, its walk of ${intro.walk.steps.length} steps done`);
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  server.kill();
}
process.exit(failed ? 1 : 0);
