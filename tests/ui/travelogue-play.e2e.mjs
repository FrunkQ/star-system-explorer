// Travelogues dropped on a channel (TL5, travelogues design section 6), against the built shell (scripts/build-shell.sh
// first). Usage: node tests/ui/travelogue-play.e2e.mjs [--screens <dir>]
// The GM keeps a postcard of Earth on the Globe, sets it to arrive by "Zoom in from the galaxies nearby", goes on air with one screen and
// puts the postcard on the page as a preset. Fired, the screen gets its levels ready at the zoom's start (a players' seat
// may read the galaxies for the journey it was sent), its light on the Switchboard turns ready, and Play zooms it in
// and onto Earth, once.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { chromium, cli, collectErrors, drive, serve, shooter, startAt } from "./harness.mjs";
import { trueOnly } from "./true.mjs";

trueOnly();

const { screens } = cli();
const server = await serve();
const shot = shooter(screens);

try {
  const browser = await chromium.launch();
  const context = await browser.newContext();
  const errors = [];
  const gm = await context.newPage();
  await gm.setViewportSize({ width: 1440, height: 1000 });
  collectErrors(gm, errors, "gm");
  await startAt(gm, server.base, "sol");
  await gm.locator('.area-chart .body[aria-label^="Earth,"]').first().waitFor({ timeout: 60000 });
  // A postcard of Earth on the Globe (it keeps a camera), set to arrive by a zoom in from the galaxies nearby on its back.
  await drive(gm, "world", { address: "u:kestrel/sys:sol/body:earth" });
  await drive(gm, "screen", { screen: "body" });
  await gm.locator("[data-motion]").first().waitFor({ timeout: 60000 });
  for (let i = 0; i < 40; i++) {
    const took = await gm.evaluate(() => window.sse.drive("take_postcard", {}));
    if (took.status === "done") break;
    await gm.waitForTimeout(500);
  }
  await gm.waitForSelector("[data-postcard-back]", { state: "attached", timeout: 30000 });
  await gm.locator("[data-postcard-turn]").first().click();
  await gm.locator("[data-postcard-arrive-by]").selectOption("zoom:cluster");
  await gm.locator("[data-postcard-travelogue]").first().waitFor({ state: "attached" });
  await drive(gm, "desk", { desk: "run" });

  // On air, with one screen.
  const popup = context.waitForEvent("page", { timeout: 3000 }).catch(() => null);
  await gm.getByRole("button", { name: "Share with players" }).click();
  (await popup)?.close();
  const link = await gm.getAttribute("[data-players-link]", "data-players-link");
  const pl = await context.newPage();
  await pl.setViewportSize({ width: 1280, height: 860 });
  collectErrors(pl, errors, "player");
  await pl.goto(`${link}&name=Wall`);
  await pl.waitForSelector("footer[data-link='live'][data-state-hash]:not([data-state-hash=''])", { timeout: 30000 });

  // The postcard as a preset, fired: the screen waits at the zoom's start, and nothing is on the Switchboard to play
  // until then.
  await gm.locator("header.bar [data-on-air]").click();
  const book = gm.locator("[data-playbook]");
  await book.waitFor();
  assert.equal(await gm.locator("[data-travel-ready]").count(), 0, "no travelogue on air yet");
  await book.locator("[data-add-to]").first().click();
  await book.locator("[data-add-kind='bookmark']").click();
  await book.locator("[data-add-bookmark]").first().click();
  const monitor = gm.locator("[data-monitor]");
  await monitor.waitFor();
  await monitor.locator("[data-monitor-done]").click();
  const id = await monitor.getAttribute("data-monitor");
  await book.locator(`[data-fire='${id}']`).click();
  // The screen gets its levels ready at the zoom's start (the place is not shown yet): a players' seat may read the
  // galaxies for the journey it was sent, and no more (Alex, 14 Dec 2026).
  const player = pl.locator("[data-journey-player]");
  await player.waitFor({ timeout: 30000 });
  assert.equal(await player.getAttribute("data-journey-t"), "0.00", "the screen waits at the start for Play");
  const panel = gm.locator("[data-travel-ready]");
  await panel.waitFor({ timeout: 30000 });
  await gm.waitForSelector("[data-ready-light][data-state='ready']", { timeout: 120000 }).catch(async (e) => {
    const lights = await gm.locator("[data-ready-light]").evaluateAll((ls) => ls.map((l) => `${l.getAttribute("data-ready-light")}=${l.getAttribute("data-state")}`));
    const text = await player.innerText().catch(() => "");
    throw new Error(`${e.message}\nlights ${lights.join(" ")}; screen ${text.slice(0, 400)}`);
  });
  assert.match(await panel.innerText(), /The screen is ready\./);
  await shot(gm, "1-switchboard-ready");
  await shot(pl, "2-screen-waiting");
  await pl.waitForTimeout(1500);
  assert.equal(await player.getAttribute("data-journey-t"), "0.00", "ready is not playing: the GM plays");
  await panel.locator("[data-travel-play]").click();
  await pl.waitForFunction(() => Number(document.querySelector("[data-journey-player]")?.getAttribute("data-journey-t") ?? 0) > 0, null, { timeout: 15000 });
  await shot(pl, "3-screen-zooming");
  assert.equal(await pl.locator("[data-journey-step=web]").getAttribute("data-state"), "off", "it starts at the galaxies nearby, as the card says, not the web");
  // It ends on the place and is not played again; the Switchboard has nothing left to play.
  await player.waitFor({ state: "detached", timeout: 120000 });
  await gm.locator("[data-travel-ready]").waitFor({ state: "detached", timeout: 10000 });
  await pl.waitForTimeout(2000);
  assert.equal(await pl.locator("[data-journey-player]").count(), 0, "played once");
  await shot(pl, "4-screen-on-the-place");
  assert.deepEqual(errors, []);
  await browser.close();
  console.log("travelogue play e2e: ok");
} finally {
  server.kill();
}
