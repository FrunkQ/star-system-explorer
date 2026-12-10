// How much of a screen is the player's (PV1, the dial that replaced Theirs and Read only) and what a send carries
// (PV1 the whole postcard, PV2 photographs), in a real browser against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/steer.e2e.mjs [--screens <dir>]
// A screen joins at Adjust. Watch makes it a picture that asks nothing; driving it follows the GM; Let go leaves it.
// Look draws only the presses that read (the table cannot be sorted); a role's heading moves all its screens. The GM's
// chart sent in 3D arrives as the 3D stage in the box that takes what is sent. Sky from here (a still) goes as a
// photograph of the GM's own view (it does not draw through See as yet): it goes to no player, even seen as the table,
// until the GM ticks "Let players see my own view" on the Switchboard; then it arrives captioned as that, with its time.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { desk, go, view } from "./nav.mjs";
import { chromium, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";

const { screens } = cli();
const server = await serve();
const base = server.base;
const shot = shooter(screens, { settle: 600 });
const cardIs = (p, name) => p.waitForFunction((n) => document.querySelector("[data-view='sse.view.card'] article")?.getAttribute("aria-label") === n, name, { timeout: 15000 });
const freedomIs = (p, f) => p.waitForFunction((f) => document.querySelector("main.grid")?.getAttribute("data-freedom") === f, f, { timeout: 15000 });

try {
  const browser = await chromium.launch();
  const context = await browser.newContext();
  const errors = [];
  const gm = await context.newPage();
  await gm.setViewportSize({ width: 1440, height: 1000 });
  collectErrors(gm, errors, "gm");
  await startAt(gm, base);
  await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 30000 });
  await desk(gm, "Play");
  await go(gm, "switchboard"); // On Run the rail is folded into the view controls (three desks design 3.1).
  await gm.locator("[data-go-on-air]").click();
  const link = await gm.locator("[data-switchboard] [data-players-link]").getAttribute("data-players-link");
  const wall = await context.newPage();
  await wall.setViewportSize({ width: 1280, height: 860 });
  collectErrors(wall, errors, "wall");
  await wall.goto(`${link}&name=Wall`);
  await wall.waitForSelector("footer[data-link='live'][data-state-hash]:not([data-state-hash=''])", { timeout: 30000 });
  await cardIs(wall, "Tarn");
  const box = gm.locator("[data-switchboard] .screen", { hasText: "Wall" });
  await box.waitFor({ timeout: 15000 });
  const id = await box.getAttribute("data-screen");
  const dial = gm.locator(`select[data-freedom="screen:${id}"]`);
  assert.equal(await dial.inputValue(), "adjust", "a new screen starts at Adjust");
  assert.deepEqual(await dial.locator("option").evaluateAll((os) => os.map((o) => o.textContent)), ["Watch", "Look", "Adjust", "Roam"]);
  await freedomIs(wall, "adjust");
  assert.equal(await wall.locator("[data-read-only]").count(), 0);

  // Watch: a picture; it asks the GM nothing.
  await dial.selectOption("watch");
  await wall.locator("[data-steered]").waitFor({ timeout: 10000 });
  assert.equal(await wall.locator("main[data-read-only]").count(), 1);
  assert.equal(await wall.locator("section.ask").count(), 0, "a screen at Watch asks nothing");

  // Drive it: the chart opens; the screen follows the GM's selection.
  await gm.locator(`[data-drive="screen:${id}"]`).click();
  await gm.locator("[role=button][aria-label^='Vault'] circle.hit").first().waitFor();
  assert.match(await gm.locator("header.bar [data-on-air]").innerText(), /You are driving Wall/);
  await gm.locator("[role=button][aria-label^='Vault'] circle.hit").first().click();
  await cardIs(wall, "Vault");
  await gm.locator("[role=button][aria-label^='Tarn'] circle.hit").first().click();
  await cardIs(wall, "Tarn");
  await shot(gm, "steer-driving-gm");
  await shot(wall, "steer-driving-wall");

  // Let go on the Switchboard; it stays where it was left.
  await gm.locator("header.bar [data-on-air]").click();
  await gm.locator("[data-switchboard]").waitFor();
  // The Switchboard draws its lines after it opens: wait for the driven one before counting (CI raced it, 29 Nov).
  await gm.locator("[data-line].driving").first().waitFor({ timeout: 10000 }).catch(() => {});
  assert.equal(await gm.locator("[data-line].driving").count(), 1, "the driven line is drawn in accent");
  await shot(gm, "steer-switchboard");
  await gm.locator("[data-switchboard] [data-driving] [data-let-go]").click();
  assert.equal(await gm.locator("[data-driving]").count(), 0);
  await gm.waitForTimeout(800);
  assert.equal(await wall.evaluate(() => document.querySelector("[data-view='sse.view.card'] article")?.getAttribute("aria-label")), "Tarn");

  // Look: the presses that read stay, the part's own presses go (the table's sort, from Adjust); nothing is a picture.
  await dial.selectOption("look");
  await wall.locator("[data-steered]").waitFor({ state: "detached", timeout: 10000 });
  await freedomIs(wall, "look");
  assert.equal(await wall.locator("main[data-read-only]").count(), 0);
  await shot(wall, "steer-look-wall");
  await dial.selectOption("adjust");
  await freedomIs(wall, "adjust");

  // A role's heading moves all its screens.
  const roleDial = gm.locator('select[data-freedom="role:table"]');
  await roleDial.selectOption("watch");
  await wall.locator("[data-steered]").waitFor({ timeout: 10000 });
  assert.equal(await dial.inputValue(), "watch", "the screen follows its role");
  await roleDial.selectOption("adjust");
  await wall.locator("[data-steered]").waitFor({ state: "detached", timeout: 10000 });

  // PV1: a send is the whole postcard. The chart sent in 3D arrives as the 3D stage in the sent box.
  await go(gm, "system");
  await view(gm, "View style", "3D");
  await gm.locator("[data-send-view]").click();
  await wall.locator("[data-view='sse.view.system-3d']").waitFor({ timeout: 20000 });
  assert.equal(await wall.locator("[data-view='sse.view.chart']").count(), 0, "the chart gave way to the stage the GM sent");
  await shot(wall, "pv1-chart-in-3d-wall");
  // The GM's camera goes with the send: turned on the GM's stage and sent, the wall's stage looks from the same angle. The
  // table is not told the star's size here, so the wall keeps its own distance (no metres to stand by) and says nothing.
  const S3D = "main.stage .area-chart .s3d";
  await gm.waitForFunction((q) => document.querySelector(q)?.getAttribute("data-tier"), S3D, { timeout: 20000 });
  const gmStage = gm.locator(S3D);
  const wallStage = wall.locator("[data-view='sse.view.system-3d'] .s3d");
  await wall.waitForFunction((q) => document.querySelector(q)?.getAttribute("data-tier"), "[data-view='sse.view.system-3d'] .s3d", { timeout: 20000 });
  const wallDist0 = Number(await wallStage.getAttribute("data-dist"));
  const stageBox = await gmStage.boundingBox();
  await gm.mouse.move(stageBox.x + stageBox.width * 0.5, stageBox.y + stageBox.height * 0.45);
  await gm.mouse.down();
  for (let i = 1; i <= 8; i++) await gm.mouse.move(stageBox.x + stageBox.width * 0.5 + i * 20, stageBox.y + stageBox.height * 0.45 + i * 6);
  await gm.mouse.up();
  await gm.waitForTimeout(600);
  const gmCam = { yaw: Number(await gmStage.getAttribute("data-yaw")), pitch: Number(await gmStage.getAttribute("data-pitch")) };
  const wallCam0 = { yaw: Number(await wallStage.getAttribute("data-yaw")), pitch: Number(await wallStage.getAttribute("data-pitch")) };
  assert.ok(Math.abs(gmCam.yaw - wallCam0.yaw) > 0.1, `the GM turned away from the wall's angle (${JSON.stringify(gmCam)}, ${JSON.stringify(wallCam0)})`);
  await gm.locator("header.bar [data-on-air]").click();
  await gm.locator("[data-switchboard] [data-send-live]").click();
  await wall.locator("[data-view='sse.view.system-3d'] [data-sent-pose='taken']").waitFor({ timeout: 20000 });
  await wall.waitForFunction((q) => !document.querySelector(q)?.hasAttribute("data-flying"), "[data-view='sse.view.system-3d'] .s3d");
  const wallCam = { yaw: Number(await wallStage.getAttribute("data-yaw")), pitch: Number(await wallStage.getAttribute("data-pitch")) };
  assert.ok(Math.abs(wallCam.yaw - gmCam.yaw) < 0.02 && Math.abs(wallCam.pitch - gmCam.pitch) < 0.02, `the wall looks from the GM's angle (GM ${JSON.stringify(gmCam)}, wall ${JSON.stringify(wallCam)})`);
  assert.equal(Number(await wallStage.getAttribute("data-dist")), wallDist0, "without the star's size the wall keeps its own distance");
  assert.equal(await wall.locator("[data-sent-note]").count(), 0, "a camera taken says nothing");
  await shot(wall, "pv-camera-wall");
  await go(gm, "system");
  await view(gm, "View style", "Chart");
  await gm.locator("[data-send-view]").click();
  await wall.locator("[data-view='sse.view.chart']").waitFor({ timeout: 20000 });

  // PV2: a still. Seen as the game master, the photograph goes to no player; the screen says so and draws what it can.
  await go(gm, "window");
  await gm.locator("main.stage .area-chart .fill").first().waitFor({ timeout: 20000 });
  await gm.waitForTimeout(1500);
  await gm.locator("[data-send-view]").click();
  await wall.locator("[data-photo-withheld]").waitFor({ timeout: 20000 });
  assert.equal(await wall.locator("[data-view='sse.view.still']").count(), 0);
  // Seen as the table it still goes to no player: Sky from here does not draw through See as yet, so its photograph is
  // the GM's own view whatever the lens says. The Switchboard says so and warns; only a tick lets it go.
  await gm.locator("select[aria-label='Lens']").selectOption("players");
  await gm.waitForFunction(() => document.querySelector("main.stage")?.getAttribute("data-lens") === "players");
  await gm.waitForTimeout(1500);
  await gm.locator("[data-send-view]").click().catch(() => {});
  await gm.locator("header.bar [data-on-air]").click();
  await gm.locator("[data-switchboard] [data-live-goes]").waitFor({ timeout: 10000 });
  assert.match(await gm.locator("[data-live-goes]").innerText(), /photograph of your own view, taken at \d\d:\d\d, so no player gets it.*does not draw through See as yet/);
  await gm.locator("[data-send-live]").click();
  await gm.waitForTimeout(2000);
  assert.equal(await wall.locator("[data-view='sse.view.still']").count(), 0, "the GM's own view does not reach a player by default");
  await wall.locator("[data-photo-withheld]").waitFor({ timeout: 5000 });
  assert.equal(await gm.locator("[data-own-view]").isChecked(), false);
  await gm.locator("[data-own-view]").check();
  await gm.locator("[data-live-goes]").filter({ hasText: "because you let it" }).waitFor({ timeout: 5000 });
  await shot(gm, "pv2-live-goes-gm");
  await gm.locator("[data-send-live]").click();
  await wall.locator("[data-still-caption]").waitFor({ timeout: 20000 });
  assert.match(await wall.locator("[data-still-caption]").innerText(), /^Sky from here: the game master's own view, as sent at \d\d:\d\d$/);
  assert.ok(((await wall.locator("[data-view='sse.view.still'] img").getAttribute("src")) ?? "").startsWith("data:image/jpeg;base64,"), "the photograph is a picture as data");
  const size = await wall.locator("[data-view='sse.view.still'] img").evaluate((i) => [i.naturalWidth, i.naturalHeight]);
  assert.ok(size[0] > 200 && size[1] > 100, `the photograph has a picture in it (${size})`);
  await shot(wall, "pv2-still-wall");

  assert.deepEqual(errors, []);
  await browser.close();
  console.log("steer e2e: ok");
} finally {
  server.kill();
}
