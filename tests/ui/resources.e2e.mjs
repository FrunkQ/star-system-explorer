// What worlds hold (RF1), in a real browser against the built shell (scripts/build-shell.sh first).
// A world's card says about how much of each resource is within reach, and "not known" where nothing says; pressing one
// lights every world here that has it, strongest where there is most; the globe marks the likely mines.
// Usage: node tests/ui/resources.e2e.mjs [--screens DIR]
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { desk as chooseDesk, kernelAsk, more, view } from "./nav.mjs";
import { chromium, cli, collectErrors, drive, serve, shooter, startAt } from "./harness.mjs";

const { screens } = cli();
const server = await serve();
const shot = shooter(screens, { settle: 400 });
let failed = false;
let browser;
try {
  browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: screens ? 2 : 1 })).newPage();
  const errors = collectErrors(page);
  await startAt(page, server.base, "sol");
  await page.waitForSelector('svg .body[aria-label^="Mars"]', { timeout: 60000 });
  const at = (n) => page.evaluate((n) => document.querySelector(`svg .body[aria-label^="${n}"]`)?.getAttribute("data-address"), n);
  const [mars, earth, jupiter] = [await at("Mars"), await at("Earth"), await at("Jupiter")];
  const said = async (a, id) => (await page.locator(`[data-resources="${a}"] [data-resource="${id}"] b`).innerText()).trim();

  // Folded until asked for; then amounts in words.
  await drive(page, "select", { address: mars });
  const card = page.locator(`[data-resources="${mars}"]`);
  await card.waitFor({ timeout: 30000 });
  assert.equal(await card.locator("[data-resource]").count(), 0);
  await card.locator("[data-resources-open]").click();
  await card.locator('[data-resource="iron"]').waitFor({ timeout: 30000 });
  assert.match(await said(mars, "iron"), /^about .* tonnes$/);
  await card.scrollIntoViewIfNeeded();
  await shot(page, "1-mars-card");

  // It stays open from world to world. Nothing says what Mars's polar ice comes to, so its water is not "none".
  assert.doesNotMatch(await said(mars, "water"), /none/);
  await drive(page, "select", { address: jupiter });
  await page.locator(`[data-resources="${jupiter}"] [data-resource="hydrogen"]`).waitFor({ timeout: 30000 });
  assert.match(await said(jupiter, "hydrogen"), /tonnes$/);
  assert.equal(await said(jupiter, "iron"), "out of reach");
  assert.equal(await said(jupiter, "methane"), "not known");

  // What it holds tags it, by a tag block of a flow that says its limit, without anyone opening a card first.
  const tag = page.locator("[data-tag='resource.hydrogen']").first();
  await tag.waitFor({ timeout: 30000 });
  await tag.click();
  assert.match((await page.locator("[data-tag-why]").first().innerText()).replace(/\s+/g, " "), /^Found by the flow/);
  await tag.click();

  // Pressing one lights it on the map, with a key; lighting another takes its place; the same press turns it off.
  await page.locator(`[data-resources="${jupiter}"] [data-resource="hydrogen"]`).click();
  const key = page.locator("[data-lit-key]");
  await key.waitFor({ timeout: 30000 });
  assert.match(await key.innerText(), /Hydrogen[\s\S]*Most\s*\d/);
  await shot(page, "2-hydrogen-lit");
  await drive(page, "light_resource", { resource: "iron" });
  await page.waitForFunction(() => /Iron/.test(document.querySelector("[data-lit-key]")?.textContent ?? ""), null, { timeout: 30000 });
  assert.equal(await key.count(), 1);
  await shot(page, "3-iron-lit");
  await key.locator("[data-lit-off]").click();
  await key.waitFor({ state: "detached" });

  // The world's own map: where its ore likely is, each site saying what a tonne of it holds.
  await drive(page, "select", { address: earth });
  await drive(page, "screen", { screen: "body" });
  await page.locator("[data-planet-map]").first().waitFor({ state: "attached", timeout: 60000 });
  await view(page, "View style", "Chart");
  const map = page.locator("[data-planet-map='flat']");
  await map.locator('[data-overlay="ores"]').waitFor({ timeout: 60000 });
  await map.locator('[data-overlay="ores"]').click();
  assert.ok((await map.locator("[data-ore]").count()) > 3);
  await map.locator('[data-ore-kind="nickel-flood"] .hit').first().click({ force: true });
  assert.match(await map.locator("[data-ore-said]").innerText(), /Lava flood: each tonne of its ore holds about .* of nickel.* of platinum/);
  await map.scrollIntoViewIfNeeded();
  await shot(page, "4-earth-likely-mines");

  // RF2: an ice hauler at Jupiter. Its card names the worlds that hold what it burns, and lights them.
  await drive(page, "screen", { screen: "system" });
  await more(page, "Campaign…");
  const od = page.getByRole("dialog", { name: "Campaign" });
  for (const pack of ["starship-parts", "longburn-fleet"]) {
    await od.getByLabel("File", { exact: true }).setInputFiles(`store-packs/${pack}/pack.json`);
    await od.locator("[data-pack-check]").waitFor({ timeout: 60000 });
    await od.getByRole("button", { name: "Add it to this campaign" }).click();
    await od.getByText(/^Added\./).waitFor({ timeout: 60000 });
  }
  await od.getByRole("button", { name: "Close", exact: true }).click();
  await chooseDesk(page, "Edit");
  await drive(page, "add_construct", { at: jupiter });
  const form = page.locator("[data-add-construct]");
  await form.locator('[data-construct-design$="sse.longburn-fleet.ice-hauler"]').click({ timeout: 60000 });
  await form.locator("[data-construct-name]").fill("Cold Comfort");
  await form.locator("[data-construct-add]").click();
  await form.waitFor({ state: "hidden", timeout: 30000 });
  const refuel = page.locator("[data-ship-card] [data-refuel]");
  await refuel.locator("[data-refuel-open]").click({ timeout: 60000 });
  await refuel.locator("[data-refuel-way], [data-refuel-none], [role=alert]").first().waitFor({ timeout: 60000 });
  console.log("refuel card:", (await refuel.innerText()).replace(/\s+/g, " "));
  // The nearest six with enough, the moons beside it among them; the rest a press away.
  const named = async () => (await refuel.locator("[data-refuel-way]").allInnerTexts()).join(", ").split(", ");
  assert.equal((await named()).length, 6);
  assert.match(await refuel.innerText(), /Europa/);
  assert.doesNotMatch(await refuel.innerText(), /Triton/);
  await refuel.scrollIntoViewIfNeeded();
  await shot(page, "5-ship-card");
  await refuel.locator("[data-refuel-all]").click();
  assert.ok((await named()).includes("Triton"));
  await refuel.locator("[data-refuel-all]").click();
  await refuel.locator("[data-refuel-light]").click();
  await page.waitForFunction(() => /Where Cold Comfort can refuel/.test(document.querySelector("[data-lit-key]")?.textContent ?? ""), null, { timeout: 30000 });
  assert.match(await key.innerText(), /Full tanks\s*\d/);
  await shot(page, "6-refuel-lit");

  // RF3, RF4: standing orders. A round of two moons, Europa and Titan, filling up at Europa and wherever else it can;
  // started, it is on its way, and says so.
  const orders = page.locator("[data-ship-card] [data-orders]");
  await orders.locator("[data-orders-open]").click();
  await orders.locator("[data-orders-words]").waitFor({ timeout: 30000 });
  assert.match(await orders.locator("[data-orders-words]").innerText(), /no orders/);
  for (const n of ["Europa", "Titan"]) await orders.locator("[data-stop-add]").selectOption({ label: n });
  assert.equal(await orders.locator("[data-stop]").count(), 2);
  await orders.locator("[data-stop] [data-stop-refuel]").first().check();
  await orders.locator("[data-orders-loop]").check();
  await orders.scrollIntoViewIfNeeded();
  await shot(page, "7-orders");
  await orders.locator("[data-orders-start]").click();
  await page.waitForFunction(() => !/not started|no orders/.test(document.querySelector("[data-orders-words]")?.textContent ?? "not started"), null, { timeout: 60000 });
  console.log("orders card:", (await orders.innerText()).replace(/\s+/g, " "));
  assert.match(await orders.locator("[data-orders-words]").innerText(), /Flying its round/);
  assert.equal(await orders.locator("[data-orders-start]").count(), 0, "orders as they are flown need no starting");
  await shot(page, "8-orders-flying");
  // It left from Jupiter, where it was put, and filled up at the moon.
  let kept = "";
  for (const w of page.workers().filter((x) => /kernel/.test(x.url()))) {
    const now = await kernelAsk([w], { op: "campaign_now" });
    if (now.type !== "campaign_now_is") continue;
    const { ships } = await kernelAsk([w], { op: "ships_at", system: jupiter.replace(/\/body:.*/, ""), at_s: Number(now.at_s) + 128 });
    const ship = ships.find((x) => x.name === "Cold Comfort").construct;
    kept += JSON.stringify(await kernelAsk([w], { op: "record", address: ship }));
  }
  assert.ok(kept.includes(`from ${jupiter}"`), kept.slice(0, 3000));
  assert.match(kept, /refuelled at Europa/);
  assert.deepEqual(errors, []);
  console.log("resources e2e: amounts on the card in words, lit on the map by how much there is, likely mines on the world's own map");
} catch (e) {
  failed = true;
  console.error(e);
  console.error("key says:", await browser?.contexts()[0]?.pages()[0]?.locator("[data-lit-key]").allInnerTexts().catch(() => ""));
  const p = browser?.contexts()[0]?.pages()[0];
  console.error("card says:", await p?.locator("[data-resources]").allInnerTexts().catch(() => ""));
  if (screens && p) await p.screenshot({ path: `${screens}/failed.png` });
} finally {
  await browser?.close();
  await server.close?.();
}
process.exit(failed ? 1 : 0);
