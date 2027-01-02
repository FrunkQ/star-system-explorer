// Ready-made roles and one screen that plays several (CN2), in a real browser against the built shell.
// Usage: node tests/ui/roles.e2e.mjs [--screens <dir>]
// Pilot, Cartographer and Sensors are added at a press and one renamed. Then "One player, every role": the players' own
// link gets a tab for each role (what it then knows is in consoles.e2e.mjs, with the example's secret); a send to one role brings that role's tab in front; the pilot alone can play Sensors as well.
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
  await startAt(gm, server.base);
  const board = gm.locator("[data-switchboard]");
  await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 60000 });
  await drive(gm, "desk", { desk: "run" });
  await drive(gm, "screen", { screen: "switchboard" });
  await board.waitFor();
  assert.equal(await board.locator("[data-solo]").count(), 0, "nobody to play yet");
  await board.locator("[data-go-on-air]").click();

  // Three ready-made roles, at a press each.
  await board.locator("[data-add-role]").click();
  for (const does of ["fly", "plot", "scan"]) {
    await board.locator(`[data-ready='${does}']`).click();
    await board.locator(`[data-ready='${does}']:disabled`, { hasText: "added" }).waitFor({ timeout: 15000 });
  }
  await shot(gm, "1-ready-made");
  await board.locator("[data-role-card='new'] [data-role-card-close]").click();
  const role = (name) => board.locator("[data-role-id]", { has: gm.locator(`[data-role-open] b:text-is("${name}")`) });
  assert.equal(await board.locator("[data-role-id]").count(), 4);
  for (const [name, tag] of [["Pilot", "Destination"], ["Cartographer", "Charted"], ["Sensors", "Contact"]]) assert.match(await role(name).locator("[data-console-item]").innerText(), new RegExp(tag), `${name}'s console`);
  // It is an ordinary role: renamed, it is still the one that flies.
  await role("Pilot").locator("[data-role-open]").click();
  await board.locator("[data-role-card] [data-role-name]").fill("Helm");
  await board.locator("[data-role-card] [data-role-name]").blur();
  await role("Helm").waitFor();
  await board.locator("[data-role-card-close]").click();

  const screen = async (link, name) => {
    const p = await cx.newPage();
    await p.setViewportSize({ width: 1280, height: 860 });
    collectErrors(p, errors, name);
    await p.goto(`${link}&name=${name}`);
    await p.waitForSelector(live, { timeout: 60000 });
    return p;
  };
  const helm = await screen(await role("Helm").locator("[data-role-link]").getAttribute("href"), "Helm");
  assert.equal(await helm.locator("[data-role-tabs]").count(), 0, "one role, no role tabs");
  await shot(helm, "2-pilot");

  const sensorsId = await role("Sensors").getAttribute("data-role-id");
  const helmId = await role("Helm").getAttribute("data-role-id");

  // A game for one: the players' own link plays them all.
  const one = await screen(await board.locator("[data-players-link]").getAttribute("data-players-link"), "Solo");
  assert.equal(await one.locator("[data-role-tabs]").count(), 0);
  await board.locator("[data-solo]").click();
  await one.locator("[data-role-tabs]").waitFor({ timeout: 20000 });
  assert.deepEqual(await one.locator("[data-role-tab]").allInnerTexts(), ["Table", "Helm", "Cartographer", "Sensors"]);
  await board.locator("[data-role-id='table'] [data-also-plays]", { hasText: "every role" }).waitFor();
  await role("Sensors").locator("[data-played-on]").waitFor();
  await shot(gm, "3-one-player");
  const front = (id) => one.waitForFunction((x) => document.querySelector("[data-role-tab][aria-current]")?.getAttribute("data-role-tab") === x, id, { timeout: 15000 });
  for (const [id, name] of [[helmId, "pilot"], [sensorsId, "sensors"]]) {
    await one.locator(`[data-role-tab='${id}']`).click();
    await front(id);
    await one.waitForTimeout(600);
    await shot(one, `4-solo-${name}`);
  }
  // Sent to one role, that role comes to the front; sent to everyone, the one in front stays.
  const drop = async (dest) => {
    await board.locator("[data-source-dot='live']").first().press("Enter");
    await board.locator(`[data-dest='${dest}']`).first().click({ position: { x: 300, y: 8 } });
  };
  await drop(`role:${helmId}`);
  await front(helmId);
  await board.locator("[data-send-live]").click();
  await one.waitForTimeout(800);
  await front(helmId);

  // A role made later is played too, and one put away is not.
  await board.locator("[data-add-role]").click();
  await board.locator("[data-role-card='new'] [data-role-name]").fill("Gunner");
  await board.locator("[data-role-add]").click();
  await one.locator("[data-role-tab]", { hasText: "Gunner" }).waitFor({ timeout: 15000 });
  await one.setViewportSize({ width: 390, height: 844 });
  assert.ok(await one.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "nothing wider than a phone");
  await shot(one, "5-phone");
  await board.locator("[data-solo]").click();
  await one.locator("[data-role-tabs]").waitFor({ state: "detached", timeout: 15000 });

  // Two roles on one screen, chosen on the role's card.
  await role("Helm").locator("[data-role-open]").click();
  await board.locator(`[data-plays='${sensorsId}']`).check();
  await helm.locator("[data-role-tabs]").waitFor({ timeout: 15000 });
  assert.deepEqual(await helm.locator("[data-role-tab]").allInnerTexts(), ["Helm", "Sensors"]);
  await shot(gm, "6-also-plays");

  // A role that starts with nothing (fog of war) says so, and a press puts it right (Mr. Wagyu, 1 January 2027).
  await board.locator("[data-role-card-close]").click();
  await board.locator("[data-add-role]").click();
  await board.locator("[data-role-card='new'] [data-role-name]").fill("Scout");
  await board.locator("[data-role-card='new'] [data-role-knows]").selectOption("fog");
  await board.locator("[data-role-add]").click();
  const scout = await screen(await role("Scout").locator("[data-role-link]").getAttribute("href"), "Scout");
  await drop(`role:${await role("Scout").getAttribute("data-role-id")}`);
  const fix = (kind) => role("Scout").locator(`[data-dest-fix='${kind}']`).first();
  await fix("share").waitFor({ timeout: 20000 });
  await scout.locator("[data-screens-off]").waitFor();
  await shot(gm, "7-scout-knows-nothing");
  await fix("share").click();
  await scout.locator("[data-screens-off]").waitFor({ state: "detached", timeout: 15000 });
  await fix("orbits").waitFor({ timeout: 15000 });
  await fix("orbits").click();
  await role("Scout").locator("[data-dest-gets]").first().waitFor({ state: "detached", timeout: 20000 });
  await shot(gm, "8-scout-told");
  await scout.waitForFunction(() => /\d AU/.test(document.querySelector("main")?.innerText ?? ""), null, { timeout: 20000 });
  await shot(scout, "9-scout-screen");
  assert.deepEqual(errors, []);
  await browser.close();
  console.log("roles: ok");
} finally {
  server.kill();
}
