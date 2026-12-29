// The game master destroys a ship (DS1), against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/destroy-ship.e2e.mjs [--screens <dir>]
// A ship is put in orbit of Jupiter. Explore offers nothing. On Edit its hull's limit is said, a count is started and
// stopped with nothing written, then it runs to its end and the ship is in pieces, which players do not know until
// they are shown; undone, it is whole. Then its hull gives way at once. In True (a real GPU) the pieces are seen.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { desk as chooseDesk, go, kernelAsk, more } from "./nav.mjs";
import { TRUE } from "./true.mjs";
import { chromium, cli, collectErrors, serve, shooter, startAt } from "./harness.mjs";

const { screens } = cli();
const server = await serve();
const shot = shooter(screens, { settle: 800 });
const step = (s) => console.log(`destroy ship e2e: ${s}`);

try {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: screens ? 2 : 1 })).newPage();
  const errors = collectErrors(page);
  const workers = [];
  page.on("worker", (w) => workers.push(w));
  await startAt(page, server.base);
  await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 30000 });
  await go(page, "system");
  await more(page, "Start sheet");
  await page.locator('[data-door="sol"]').click();
  const jupiter = page.locator('.area-chart .body[aria-label^="Jupiter"]').first();
  await jupiter.waitFor({ timeout: 30000 });
  await more(page, "Campaign…");
  const od = page.getByRole("dialog", { name: "Campaign" });
  for (const pack of ["starship-parts", "longburn-fleet"]) {
    await od.getByLabel("File", { exact: true }).setInputFiles(`store-packs/${pack}/pack.json`);
    await od.locator("[data-pack-check]").waitFor({ timeout: 60000 });
    await od.getByRole("button", { name: "Add it to this campaign" }).click();
    await od.getByText(/^Added\./).waitFor({ timeout: 60000 });
  }
  await od.getByRole("button", { name: "Close", exact: true }).click();
  await jupiter.locator(".hit").click({ timeout: 30000 });
  const address = `${decodeURIComponent(page.url()).match(/u:[^/]+\/sys:[\w@-]+/)?.[0]}/body:jupiter`;
  await chooseDesk(page, "Edit");
  assert.equal((await page.evaluate((at) => globalThis.sse.drive("add_construct", { at }), address)).status, "done");
  const form = page.locator("[data-add-construct]");
  await form.locator('[data-construct-design$="sse.longburn-fleet.ice-hauler"]').click({ timeout: 60000 });
  await form.locator("[data-construct-name]").fill("Cold Comfort");
  await form.locator("[data-construct-add]").click();
  await form.waitFor({ state: "hidden", timeout: 30000 }).catch(async () => assert.fail(await form.innerText()));

  const row = page.locator("[data-ship-card] [data-destroy]");
  const said = async () => assert.fail(`${await row.innerText()}\n${errors.join("\n")}`);
  await row.locator("[data-destroy-open]").click({ timeout: 60000 });
  await row.locator("[data-hull-limit]").waitFor({ timeout: 60000 }).catch(said);
  assert.match(await row.innerText(), /hull gives way at .+ first where its .+ meets its .+Only you see this\./s);
  const id = await row.getAttribute("data-destroy");
  await chooseDesk(page, "Explore");
  await page.waitForFunction(() => !document.querySelector("[data-destroy]"));
  await chooseDesk(page, "Edit");
  await row.locator("[data-destroy-open]").click();
  await row.locator("[data-hull-limit]").waitFor({ timeout: 60000 }).catch(said);
  step("its limit is said, on Edit alone");

  const count = async (seconds) => {
    await row.locator("[data-destroy-when]").selectOption("own");
    await row.locator("[data-destroy-own]").fill(String(seconds));
    await row.locator("[data-destroy-ask]").click();
    assert.match(await row.locator("[data-destroy-sure]").innerText(), /Everyone aboard Cold Comfort goes with it\./);
  };
  await count(60);
  await shot(page, "1-sure");
  await row.locator("[data-destroy-go]").click();
  await page.waitForFunction(() => Number(document.querySelector("[data-counting]")?.dataset.counting) <= 57, null, { timeout: 30000 }).catch(said);
  await shot(page, "2-counting");
  await row.locator("[data-stop-count]").click();
  await row.locator("[data-destroy-open]").waitFor();
  assert.equal(await row.locator("[data-broken]").count(), 0);
  step("counted down, and stopped with nothing done");

  if (TRUE) {
    await page.locator("[data-go-beside]").click({ timeout: 60000 });
    await page.waitForSelector(".s3d[data-visiting]", { timeout: 90000 });
    await page.waitForTimeout(6000);
  }
  await row.locator("[data-destroy-open]").click();
  await row.locator("[data-hull-limit]").waitFor({ timeout: 60000 }).catch(said);
  await count(3);
  await row.locator("[data-destroy-go]").click();
  await row.locator("[data-broken]").waitFor({ timeout: 30000 }).catch(said);
  assert.match(await row.innerText(), /Blown up by its own charges\. .+ large pieces? (is|are) left, with .+ of small debris.*Players still see it whole\./s);
  for (let i = 0; TRUE && i < 6; i++) (await shot(page, `3-true-${i}`), await page.waitForTimeout(700));
  await shot(page, "3-broken");
  let [main, now] = [null, null];
  for (const w of workers.filter((x) => /kernel/.test(x.url()))) {
    now = await kernelAsk([w], { op: "campaign_now" });
    if (now.type === "campaign_now_is") { main = [w]; break; }
  }
  assert.ok(main, JSON.stringify(now));
  await page.waitForTimeout(1500);
  const system = address.replace(/\/body:.*/, "");
  now = await kernelAsk(main, { op: "campaign_now" });
  const at_s = Number(now.at_s) + 128; // read as a number, a date is good to a minute here
  const gm = await kernelAsk(main, { op: "ships_at", system, at_s });
  const mine = gm.ships.find((s) => s.construct === id);
  assert.ok(mine.broken.pieces.length > 1 && mine.broken.cloud.debris_kg > 0, JSON.stringify(mine));
  if (screens) writeFileSync(`${screens}/broken.json`, JSON.stringify(mine));
  const theirs = await kernelAsk(main, { op: "ships_at", system, at_s, audience: "everyone" });
  assert.ok(!JSON.stringify(theirs).includes('"broken"'), JSON.stringify(theirs));
  step("broken up on its second; players do not know");

  await row.locator("[data-tell-break]").click();
  await row.locator("[data-told]").waitFor({ timeout: 30000 }).catch(said);
  await row.locator("[data-undo-break]").click();
  await row.locator("[data-destroy-open]").waitFor({ timeout: 30000 }).catch(said);
  step("shown to the players, then undone: whole again");

  await page.waitForTimeout(500);
  if (!(await row.locator("[data-destroy-how]").isVisible())) await row.locator("[data-destroy-open]").click();
  await row.locator("[data-hull-limit]").waitFor({ timeout: 60000 }).catch(said);
  // As time passes its limits are read again, and what was said stands until then: the button never goes dead.
  await row.locator("[data-destroy-ask]").evaluate((b) => {
    globalThis.wentDead = 0;
    new MutationObserver((changes) => void (globalThis.wentDead += changes.length)).observe(b, { attributes: true, attributeFilter: ["disabled"] });
  });
  for (let i = 0; i < 4; i++) {
    await page.locator('[data-clock-step="hour"]:visible, button[aria-label^="Forward"]:not([data-nav-forward]):visible').first().click();
    await page.waitForTimeout(800);
  }
  assert.equal(await page.evaluate(() => globalThis.wentDead), 0, "the button to destroy it stays ready as time passes");
  await row.locator("[data-destroy-how]").selectOption("hull");
  await row.locator("[data-destroy-when]").selectOption("0");
  await row.locator("[data-destroy-ask]").click();
  await row.locator("[data-destroy-go]").click();
  await row.locator("[data-broken=hull]").waitFor({ timeout: 30000 }).catch(said);
  assert.match(await row.innerText(), /Its hull gave way\./);
  await shot(page, "4-hull");
  step("its hull gave way at once");

  assert.deepEqual(errors, []);
  await browser.close();
  console.log("destroy ship e2e: ok");
} finally {
  await server.kill();
}
