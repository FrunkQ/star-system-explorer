// Find anything in the campaign (FA1), in a real browser against the built shell (scripts/build-shell.sh first).
// The button is on the rail at every level, as SSE3 had it, and opens the one Find beside it. A ship in orbit, a base on
// the ground, the campaign's other system and a pack's system nobody has opened are all in it, to browse or to type, and
// a press goes straight there: the ship in the picture, the ground beside the base, the world itself.
// Usage: node tests/ui/find-anywhere.e2e.mjs [--screens DIR]
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { level, more } from "./nav.mjs";
import { chromium, cli, collectErrors, drive, serve, shooter, startAt } from "./harness.mjs";

const { screens } = cli();
const shot = shooter(screens, { settle: 900 });
const server = await serve();
const T0 = performance.now();
const step = (w) => console.log(`${((performance.now() - T0) / 1000).toFixed(1)} s  ${w}`);

let failed = false;
let page;
try {
  const browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: screens ? 2 : 1 });
  const errors = collectErrors(page);
  await startAt(page, server.base, "sol");
  await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 60000 });
  for (const pack of ["starship-parts", "mothership-ships", "another-bug-hunt"]) {
    await more(page, "Campaign…");
    const od = page.getByRole("dialog", { name: "Campaign" });
    await od.getByLabel("File", { exact: true }).setInputFiles(`store-packs/${pack}/pack.json`);
    await od.locator("[data-pack-check]").waitFor({ timeout: 120000 });
    await od.getByRole("button", { name: "Add it to this campaign" }).click();
    await od.getByText(/^Added\./).waitFor({ timeout: 120000 });
    await od.getByRole("button", { name: "Close", exact: true }).click();
  }
  step("packs added");
  const mars = `${await page.evaluate(() => document.querySelector('.area-chart .body[data-address$="body:mars"]').getAttribute("data-address"))}`;
  const put = async (name, at) => {
    await drive(page, "add_construct", { at: mars, ...at });
    const form = page.locator("[data-add-construct]");
    await form.locator('[data-construct-design="kittiwake"]').click({ timeout: 60000 });
    await form.locator("[data-construct-name]").fill(name);
    await form.locator("[data-construct-add]").click();
    await form.waitFor({ state: "hidden", timeout: 30000 }).catch(async () => assert.fail(await form.innerText()));
  };
  await put("Long Haul", {});
  await put("Red Camp", { lat: 12, lon: 30 });
  step("a ship and a camp at Mars");

  const pop = page.locator("[data-picker-pop]");
  const input = page.locator("[data-picker-find]");
  const rail = page.getByRole("button", { name: "Find anything in the campaign" });
  const row = (name) => pop.locator("li").filter({ has: page.locator(".name", { hasText: new RegExp(`^${name}$`) }) });
  const title = (t) => page.waitForFunction((x) => document.querySelector(".place h1.title")?.textContent?.trim() === x, t, { timeout: 60000 });
  const open = async (typed) => {
    await rail.click();
    await pop.waitFor();
    if (typed) await input.fill(typed);
  };

  // From the rail, beside its button: this system first, then the others folded with everything in them.
  await open();
  await pop.evaluate((e) => Promise.all(e.getAnimations().map((a) => a.finished)));
  const [b, p] = [await rail.boundingBox(), await pop.boundingBox()];
  assert.ok(p.x >= b.x + b.width && p.x < b.x + b.width + 40, `it opens beside its button: ${JSON.stringify([b, p])}`);
  await pop.locator("[data-picker-far]").waitFor();
  await row("Samsa").waitFor({ timeout: 30000 });
  assert.match(await row("Samsa").locator(".cap").innerText(), /^not opened yet, from .*Another Bug Hunt/i);
  await shot(page, "1-find-from-the-rail");
  await row("Kestrel").locator("[data-picker-fold]").click();
  await row("Tarn").waitFor();
  await pop.locator('[data-picker-kind="Ships and stations"]').click();
  await row("Long Haul").waitFor();
  assert.equal(await row("Long Haul").locator(".cap").innerText(), "orbiting Mars");
  assert.equal(await row("Red Camp").count(), 1, "the camp and the place it stands at are one thing");
  await row("Long Haul").scrollIntoViewIfNeeded();
  await shot(page, "2-ships-and-stations");
  // Pressed again, the button puts it away.
  await rail.click();
  await pop.waitFor({ state: "detached" });
  // The rail is one Tab stop, however many tools it holds; the arrows go along it.
  const held = () => page.evaluate(() => document.activeElement?.getAttribute("aria-label"));
  await rail.focus();
  assert.equal(await page.locator('[data-frame-rail] .tool:not(:disabled):not([tabindex="-1"])').count(), 1);
  await page.keyboard.press("ArrowUp");
  assert.equal(await held(), "Postcards");
  await page.keyboard.press("ArrowDown");
  assert.equal(await held(), "Find anything in the campaign");
  await page.keyboard.press("Tab");
  assert.ok(!(await page.evaluate(() => !!document.activeElement?.closest("[data-frame-rail]"))), "one Tab leaves the rail");

  // From another system: typing finds the ship and says where it is; a press goes to it.
  await open("tarn");
  await row("Tarn").locator("[data-pick]").click();
  await title("Tarn");
  step("Tarn, in Kestrel");
  // Read afresh from here (not the list left from the last place), it says the same.
  await open();
  await page.waitForTimeout(1500);
  assert.equal(await pop.locator('[data-picker-kind="Places on the ground"]').count(), 0, "the camp is still one thing");
  await input.fill("long");
  assert.equal(await row("Long Haul").locator(".cap").innerText(), "orbiting Mars, in The Solar System");
  await shot(page, "3-typed-from-another-system");
  await row("Long Haul").locator("[data-pick]").click();
  await page.waitForSelector(".s3d[data-visiting]", { timeout: 90000 });
  assert.equal(await page.locator('nav.place .lv[data-current]').getAttribute("data-level"), "system");
  await shot(page, "4-at-the-ship");
  step("beside the ship");
  // Beside a ship the picture is always True, and the ground would keep it: up to 45 s a picture with no graphics card.
  await page.locator('[data-frame-chip="View style"]').click();
  await page.locator("[data-chip-tray]").getByRole("group", { name: "View style" }).getByRole("button", { name: "3D", exact: true }).click();
  await page.keyboard.press("Escape");

  // A pack's system nobody has opened: a press on one of its worlds opens it and goes there.
  await level(page, "galaxy");
  await open("samsa vi");
  assert.equal(await row("Samsa VI").locator(".cap").innerText(), "in Samsa, not opened yet");
  await shot(page, "5-a-world-not-opened-yet");
  await row("Samsa VI").locator("[data-pick]").click();
  await title("Samsa VI");
  step("Samsa VI, opened");

  // The camp on the ground: standing beside it.
  await page.keyboard.press("/");
  await pop.waitFor();
  await input.fill("red camp");
  await row("Red Camp").locator("[data-pick]").click();
  await page.waitForFunction(() => document.querySelector("nav.place .lv[data-current]")?.getAttribute("data-level") === "ground", null, { timeout: 90000 });
  await page.locator("[data-surface] canvas").first().waitFor({ timeout: 90000 });
  if (screens) await page.waitForTimeout(12000);
  assert.notEqual(await page.locator("[data-surface]").getAttribute("data-look"), "true", "the ground is not drawn in True here");
  await shot(page, "6-beside-the-camp");
  step("on the ground");
  assert.deepEqual(errors, [], "no page errors");
  await browser.close();
  console.log("find anywhere: ok");
} catch (e) {
  failed = true;
  console.error(e);
  if (screens) await page?.screenshot({ path: `${screens}/failed.png` }).catch(() => {});
} finally {
  server.kill();
}
process.exit(failed ? 1 : 0);
