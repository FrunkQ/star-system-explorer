// Consoles (CN1), in a real browser against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/consoles.e2e.mjs [--screens <dir>]
// A view is put on everyone's console: it arrives on the player's screen as a new tab and turns nothing. The player
// opens it, and a send from the GM comes in front again. The example table then sets up three players: a tag fills a
// console, what the role has not been told of waits for the GM and no word of it leaves the GM's window until they
// say so. One key turns every screen, and again turns them back. It is kept over a reload, and cleared at a press.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { chromium, cli, collectErrors, drive, serve, shooter, startAt } from "./harness.mjs";

const { screens } = cli();
const server = await serve();
const shot = shooter(screens, { settle: 500 });
const live = "footer[data-link='live'][data-state-hash]:not([data-state-hash=''])";

try {
  const browser = await chromium.launch();
  const cx = await browser.newContext({ deviceScaleFactor: screens ? 2 : 1 });
  const errors = [];
  const gm = await cx.newPage();
  await gm.setViewportSize({ width: 1440, height: 1000 });
  collectErrors(gm, errors, "gm");
  // Every message that leaves the GM's window, its copies read as words.
  await gm.addInitScript(() => {
    const w = /** @type {any} */ (window);
    w.__sent = [];
    const post = BroadcastChannel.prototype.postMessage;
    BroadcastChannel.prototype.postMessage = function (m) {
      const plainly = (_, v) => (typeof v === "string" && v.length > 16 && v.length % 2 === 0 && /^[0-9a-f]+$/.test(v) ? new TextDecoder().decode(Uint8Array.from(v.match(/../g) ?? [], (x) => parseInt(x, 16))) : v);
      if (m?.t) w.__sent.push(JSON.stringify(m, plainly));
      return post.call(this, m);
    };
  });
  const board = gm.locator("[data-switchboard]");
  const openBoard = async () => {
    await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 60000 });
    await drive(gm, "desk", { desk: "run" });
    await drive(gm, "screen", { screen: "switchboard" });
    await board.waitFor();
  };
  const screen = async (link, name) => {
    const p = await cx.newPage();
    await p.setViewportSize({ width: 1280, height: 860 });
    collectErrors(p, errors, name);
    await p.goto(`${link}&name=${name}`);
    await p.waitForSelector(live, { timeout: 60000 });
    return p;
  };
  const shows = (p) => p.evaluate(() => document.querySelector("[data-console-tab][aria-current]")?.getAttribute("data-console-tab"));
  const tab = (p, name) => p.locator("[data-console-tab]", { hasText: name });

  await startAt(gm, server.base);
  await openBoard();
  assert.equal(await board.locator("[data-console-item]").count(), 0);
  await shot(gm, "1-before");
  await board.locator("[data-go-on-air]").click();
  const wall = await screen(await board.locator("[data-players-link]").getAttribute("data-players-link"), "Wall");
  assert.equal(await wall.locator("[data-console-tabs]").count(), 0, "no console, no tabs: today's screen");

  // Put where I am on everyone's console: a new tab, and nothing turns.
  await board.locator('[data-console-add="everyone"]').click();
  await shot(gm, "2-put");
  await board.locator('[data-console-put="here"]').click();
  await wall.locator("[data-console-tab][data-new]").waitFor({ timeout: 20000 });
  assert.equal(await shows(wall), "now", "putting a thing there interrupts nobody");
  const first = wall.locator("[data-console-tab]").nth(1);
  await first.click();
  assert.equal(await shows(wall), await first.getAttribute("data-console-tab"));
  assert.equal(await wall.locator("[data-console-tab][data-new]").count(), 0, "opened, it is not new");
  await board.locator("[data-send-live]").click();
  await wall.waitForFunction(() => document.querySelector("[data-console-tab='now'][aria-current]"), null, { timeout: 15000 });
  const take = board.locator("[data-console-take]");
  if (!(await take.count())) await board.locator("[data-console-item]").first().click();
  await take.click();
  await wall.locator("[data-console-tabs]").waitFor({ state: "detached", timeout: 15000 });

  // The example table.
  await board.locator("[data-example-set]").click();
  await board.locator("[data-example-clear]").waitFor({ timeout: 90000 });
  assert.equal(await board.locator("[data-role-id]").count(), 4, "the table and three players");
  const role = (name) => board.locator("[data-role-id]", { hasText: name });
  const link = (name) => role(name).locator("[data-role-link]").getAttribute("href");
  const sensors = await screen(await link("Sensors"), "Scope");
  const cartographer = await screen(await link("Cartographer"), "Helm");
  const chip = role("Sensors").locator("[data-console-item]");
  await chip.locator("[data-waiting='1']").waitFor({ timeout: 30000 }).catch(async (e) => {
    console.log(await board.innerText(), await gm.evaluate(() => JSON.stringify(window.sse?.where?.())));
    throw e;
  });
  await chip.click();
  const waiting = board.locator("[data-console-tell]");
  const secret = await waiting.getAttribute("data-console-tell");
  const name = await board.locator("[data-console-open] li span").innerText();
  await shot(gm, "3-example-waiting");
  await tab(sensors, "Strange signals").waitFor({ timeout: 30000 });
  await tab(sensors, "Strange signals").click();
  assert.equal(await sensors.locator("[data-console-row]").count(), 1);
  const to = async (who) => gm.evaluate((w) => /** @type {any} */ (window).__sent.filter((m) => m.includes(w)).length, who);
  assert.ok((await to("Strange signals")) > 0, "the wire was read");
  const html = () => sensors.evaluate(() => document.documentElement.outerHTML);
  for (const word of [secret, name]) assert.ok(!(await html()).includes(word), `the sensors' page holds ${word}`);
  // Nor is it in any message addressed to that screen (the Carsonids, who know, have no screen here).
  for (const word of [`"${secret}"`, `"${name}"`]) assert.equal(await to(word), 0, `the GM's window sent ${word}`);
  await shot(sensors, "4-sensors-list");

  // Told: it joins the list by itself.
  await waiting.click();
  await sensors.locator(`[data-console-row="${secret}"]`).waitFor({ timeout: 30000 });
  await board.locator("[data-console-open] [data-waiting]").waitFor({ state: "detached" });
  assert.equal(await chip.locator("[data-waiting]").count(), 0);
  await sensors.locator("[data-console-row]").first().click();
  await sensors.locator("[data-console-list]").waitFor({ state: "detached" });
  assert.notEqual(await shows(sensors), "now");
  await shot(sensors, "5-sensors-opened");

  // One key turns every screen; again, back.
  const key = async (k) => (await board.locator("[data-page-picker]").focus(), await gm.keyboard.press(k));
  await key("2");
  await sensors.locator("[data-console-list]").waitFor({ timeout: 20000 });
  await board.locator("[data-fire][aria-pressed='true']").waitFor();
  await shot(gm, "6-every-screen");
  await shot(cartographer, "7-cartographer");
  await key("1");
  await cartographer.locator("[data-console-list]").waitFor({ timeout: 20000 });
  await sensors.locator("[data-console-list]").waitFor({ state: "detached", timeout: 20000 });
  await key("1");
  await sensors.locator("[data-console-list]").waitFor({ timeout: 20000 });
  await key("2");
  await sensors.locator("[data-console-list]").waitFor({ state: "detached", timeout: 20000 });
  assert.equal(await board.locator("[data-fire][aria-pressed='true']").count(), 0);

  // Keep this set-up: a preset of every screen as it is.
  const had = await board.locator("[data-preset]").count();
  await board.locator("[data-keep-setup]").click();
  await board.locator("[data-monitor-table]").waitFor({ state: "attached", timeout: 5000 }).catch(() => {});
  assert.equal(await board.locator("[data-preset]").count(), had + 1);
  await board.locator("[data-monitor-done]").click();
  assert.match(await board.locator("[data-monitor-table]").innerText(), /Everyone/);
  await board.locator("[data-monitor-close]").click();

  // Everyone but one.
  await board.locator('[data-console="everyone"] [data-console-item]').click();
  await board.locator("[data-console-not]").nth(1).check();
  await cartographer.waitForFunction(() => document.querySelectorAll("[data-console-tab]").length === 2, null, { timeout: 15000 });

  // One player, every role (CN2): the table's screen was told nothing of the secret; playing the Sensors, it knows.
  const atWall = () => wall.evaluate(() => document.documentElement.outerHTML);
  assert.ok(!(await atWall()).includes(secret));
  await board.locator("[data-solo]").click();
  await wall.locator("[data-role-tab]", { hasText: "Sensors" }).click({ timeout: 20000 });
  await tab(wall, "Strange signals").click({ timeout: 20000 });
  await wall.locator(`[data-console-row="${secret}"]`).waitFor({ timeout: 20000 });
  await shot(wall, "9-one-player");
  await board.locator("[data-solo]").click();
  await wall.locator("[data-role-tabs]").waitFor({ state: "detached", timeout: 20000 });
  await wall.waitForFunction((s) => !document.documentElement.outerHTML.includes(s), secret, { timeout: 20000 });

  // On a phone.
  await cartographer.setViewportSize({ width: 390, height: 844 });
  await tab(cartographer, "Ports of call").click();
  assert.ok(await cartographer.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "nothing wider than a phone");
  await shot(cartographer, "8-phone");

  // Kept with the campaign, and cleared at a press.
  await gm.waitForTimeout(1500);
  await gm.reload();
  await openBoard();
  await board.locator("[data-example-clear]").waitFor({ timeout: 60000 });
  assert.ok((await board.locator("[data-console-item]").count()) >= 5);
  await board.locator("[data-example-clear]").click();
  await board.locator("[data-example-clear]").waitFor({ state: "detached", timeout: 60000 });
  assert.equal(await board.locator("[data-role-id]").count(), 1);
  assert.equal(await board.locator("[data-console-item]").count(), 0);
  assert.equal(await board.locator("[data-example-table] [role='status']").count(), 0);
  const left = await gm.evaluate(() => /** @type {any} */ (window).sse.where?.()?.record?.scope ?? "");
  assert.ok(left);
  assert.deepEqual(errors, []);
  await browser.close();
  console.log("consoles: ok");
} finally {
  server.kill();
}
