// One travelogue over three postcards (LP6), in a real browser against the built shell (scripts/build-shell.sh first):
// the first of the History of spaceflight's Flight 16 set is pressed on the wall, its rocket stands and leaves by itself,
// and each card goes on to the next when it has ended: the orbits are ridden, then the ship comes down to the arms.
// Usage: node tests/ui/flight-16.e2e.mjs [--screens <dir>]
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { go, more, pinClock } from "./nav.mjs";
import { trueOnly } from "./true.mjs";
import { chromium, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";

trueOnly();
const { screens } = cli();
const dir = mkdtempSync(join(tmpdir(), "flight-16-"));
const server = await serve();
const shot = shooter(screens, { settle: 600 });
const S = "[data-surface]";
const SET = "sse.sol-today.flight-16";
const log = (...a) => console.log(`${(performance.now() / 1000) | 0}s`, ...a);

try {
  const browser = pinClock(await chromium.launch());
  const page = await browser.newPage({ viewport: { width: 1100, height: 680 } });
  const errors = [];
  collectErrors(page, errors, "gm");
  await startAt(page, server.base, "sol");
  await page.locator('.area-chart .body[aria-label^="Earth,"]').first().waitFor({ timeout: 60000 });
  await more(page, "Campaign…");
  const box = page.getByRole("dialog", { name: "Campaign" });
  for (const p of ["spaceflight-parts", "sol-today"]) {
    const file = join(dir, `${p}.json`);
    execFileSync(process.execPath, ["scripts/bundle-pack.mjs", `store-packs/${p}`, file], { stdio: "pipe" });
    await box.getByLabel("File", { exact: true }).setInputFiles(file);
    await box.locator("[data-pack-check]").waitFor({ timeout: 120000 });
    await box.getByRole("button", { name: "Add it to this campaign" }).click();
    await box.getByText(/^Added\./).waitFor({ timeout: 120000 });
  }
  await box.getByRole("button", { name: "Close", exact: true }).click();
  await go(page, "postcards");
  log("packs in");

  const press = (key) => page.locator(`[data-postcard-row="set:${SET}"] [data-postcard-press="${SET}.${key}"]`).click({ timeout: 60000 });
  // Pressed in the page: a software card drawing the air holds a real click past its patience.
  const tap = async (what) => { await page.waitForSelector(what, { timeout: 60000 }); await page.evaluate((q) => document.querySelector(q).click(), what); };
  const said = async () => (await page.locator(S).innerText().catch(() => "no Land screen")).slice(0, 500);
  await press("launch");
  await page.waitForSelector(`${S}[data-rocket='leaving']`, { timeout: 180000 }).catch(async () => assert.fail(`its rocket does not leave: ${await said()}`));
  log("leaving");
  const at = await page.evaluate(() => window.sse.where().record);
  assert.deepEqual(at.site.launch, { rocket: "design:starship-v3-stack", pad: "catch", heading_deg: 106.5 }, "its place says what is launched");
  await page.locator('[data-takeoff-view="home"]').waitFor({ timeout: 30000 });
  await shot(page, "flight-16-1-launch");
  // TV23: its way home cut by the campaign's rules, and the rule behind a shot.
  const put = (what, to, kind) => page.evaluate(([q, v, k]) => { const e = document.querySelector(q); e.value = v; e.dispatchEvent(new Event(k, { bubbles: true })); }, [what, to, kind]);
  await put("[data-takeoff-pace]", 0, "input");
  const seen = [];
  for (const u of [0.72, 0.8, 0.86, 0.9, 0.93]) {
    await put("[data-takeoff-at]", u, "input");
    await page.waitForFunction((v) => Math.abs(JSON.parse(document.querySelector("[data-surface]").getAttribute("data-film-now") ?? "{}").u - v) < 0.002, u, { timeout: 60000 });
    seen.push(await page.evaluate(() => document.querySelector("[data-takeoff-why]")?.dataset.takeoffWhy ?? "-"));
    await shot(page, `flight-16-1b-rules-${u}`);
  }
  log("by the rules", seen.join(" "));
  assert.ok(seen.includes("nearly_down") || seen.includes("taken"), `the rules cut its way home: ${seen}`);
  await put("[data-takeoff-pace]", 1, "input");
  // A postcard taken as it leaves is of the launch.
  assert.equal((await page.evaluate(() => window.sse.drive("take_postcard", { then: "stay" }))).status, "done");
  await tap("[data-takeoff-skip]");
  await page.waitForSelector(`[data-next-card="${SET}.orbit"]`, { timeout: 60000 });
  await shot(page, "flight-16-2-next");
  // Left to itself it goes on.
  await page.waitForSelector("[data-ride='starship-flight-16'][data-ride-stops]", { timeout: 60000 });
  log("riding its orbits");
  await page.waitForFunction(() => Number(document.querySelector("[data-ride]")?.getAttribute("data-ride-t")) > 2, null, { timeout: 120000 });
  assert.equal(await page.evaluate(() => window.sse.where().record.pose?.about), "starship-flight-16", "the camera stands beside the ship");
  await shot(page, "flight-16-2b-orbits");
  // The ride keeps the picture's own time, which a software card stretches.
  // Go on is pressed as it shows: a software card holds the page for seconds, and the card goes on by itself after seven.
  await page.waitForFunction((id) => { const go = document.querySelector(`[data-next-card="${id}"] [data-next-go]`); go?.click(); return !!go; }, `${SET}.catch`, { timeout: 240000, polling: 100 }).catch(async () => assert.fail(`the ride did not end: ${await page.evaluate(() => document.querySelector("[data-ride]")?.getAttribute("data-ride-t"))} s of it`));
  log("ridden");
  await page.waitForSelector(`${S}[data-phase='flying'][data-arms]`, { timeout: 180000 }).catch(async () => assert.fail(`the ship does not come down to the arms: ${await said()}`));
  log("coming down");
  assert.equal(await page.locator("[data-ride]").count(), 0, "the ride is put away");
  await tap("[data-skip]");
  await page.waitForSelector(`${S}[data-phase='down'][data-arms]`, { timeout: 90000 });
  assert.equal(await page.locator("[data-next-card]").count(), 0, "the last card goes on to nothing");
  await shot(page, "flight-16-3-caught");

  // Your own, taken in the air, flies again; Stay here is an answer too.
  await go(page, "postcards");
  await page.locator('[data-postcard-row="campaign"] [data-postcard-press]').first().click();
  await page.waitForSelector(`${S}[data-rocket='leaving']`, { timeout: 180000 }).catch(async () => assert.fail(`a postcard taken of a launch does not launch: ${await said()}`));
  await go(page, "postcards");
  await press("launch");
  await page.waitForSelector(`${S}[data-rocket='leaving']`, { timeout: 180000 });
  await tap("[data-takeoff-skip]");
  await tap("[data-next-stay]");
  await page.waitForTimeout(8000);
  assert.equal(await page.locator(`${S}[data-rocket='gone'], ${S}[data-rocket='ready']`).count(), 1, "it stays");

  assert.deepEqual(errors, []);
  await browser.close();
  console.log("flight-16.e2e: ok");
} finally {
  server.kill();
}
