// The campaign's old screens (ui-contract tube.ts), in a real browser: set once in the Campaign dialog, a player's screen on
// the other end wears it at once (both inks, its CRT level, its kind), one colour alone may be any colour, a role that takes a
// palette of its own keeps it, and the choice is still there when the page comes back.
// Usage: node tests/ui/old-screens.e2e.mjs [chromium] [--screens <dir>]
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium, cli, collectErrors, serve, startAt } from "./harness.mjs";
import { desk, more } from "./nav.mjs";

const { screens } = cli();
const server = await serve();
const base = `http://localhost:${server.port}/`;
if (screens) mkdirSync(screens, { recursive: true });
const errors = [];
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: screens ? 2 : 1 });
  const gm = await context.newPage();
  collectErrors(gm, errors, "gm");
  await startAt(gm, base);
  await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])");
  await desk(gm, "Play");
  const popup = context.waitForEvent("page", { timeout: 3000 }).catch(() => null);
  await gm.getByRole("button", { name: "Share with players" }).click();
  (await popup)?.close();
  await gm.locator("[data-on-air]").click();
  await gm.locator("[data-switchboard]").waitFor();
  await gm.locator("[data-add-role]").click();
  const card = gm.locator("[data-role-card='new']");
  await card.locator("[data-role-name]").fill("Bridge crew");
  await card.locator("[data-role-knows]").selectOption("everyone");
  await card.locator("[data-role-add]").click();
  await card.waitFor({ state: "detached" });
  await gm.locator("[data-role-open^='bridge-crew-']").click();
  const rc = gm.locator("[data-role-card^='bridge-crew-']");
  await rc.locator("[data-role-kit]").selectOption("sse.kit.hauler");
  const player = await context.newPage();
  collectErrors(player, errors, "player");
  await player.goto(await rc.locator("[data-seat-link]").first().getAttribute("href"));
  await player.waitForSelector("footer[data-link='live'][data-state-hash]:not([data-state-hash=''])", { timeout: 30000 });

  const ink = (name) => player.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(`--sse-${n}`).trim().toUpperCase(), name);
  const wears = (first, second, what) =>
    player
      .waitForFunction(([a, b]) => { const s = getComputedStyle(document.documentElement); const v = (n) => s.getPropertyValue(`--sse-${n}`).trim().toUpperCase(); return v("ink") === a && (b === null || v("target") === b); }, [first, second], { timeout: 15000 })
      .catch(async () => assert.fail(`${what}: ink ${await ink("ink")}, target ${await ink("target")}`));
  const filters = () => player.locator("[data-filter]").evaluateAll((all) => all.map((e) => e.dataset.filter));
  await wears("#5CFF8A", "#FF5B45", "green and red to begin with");
  assert.ok((await filters()).includes("scanlines"), "a tube has scan lines");

  // The setting itself, in the Campaign dialog.
  await gm.keyboard.press("Escape");
  await more(gm, "Campaign…");
  const dialog = gm.getByRole("dialog", { name: "Campaign" });
  const box = dialog.locator("[data-old-screens]");
  const shot = async (name) => {
    if (!screens) return;
    await player.waitForTimeout(400);
    await player.screenshot({ path: `${screens}/player-${name}.png` });
    await box.screenshot({ path: `${screens}/setting-${name}.png` });
  };
  const pick = (kind) => box.getByRole("button", { name: kind, exact: true }).click();
  const press = async () => {
    const b = player.locator(".body[role='button']").nth(2);
    if (await b.count()) await b.locator(".hit").click({ force: true });
  };
  await press();
  await shot("green-red");
  for (const b of await box.locator("[data-tube-pair]").all()) {
    const id = await b.getAttribute("data-tube-pair");
    await b.click();
    assert.equal(await b.getAttribute("aria-checked"), "true", id);
    if (id === "amber-ice") await wears("#FFB547", "#7FD4FF", id);
    await shot(id);
  }
  await box.locator("[data-tube-pair='amber-ice']").click();
  await wears("#FFB547", "#7FD4FF", "amber and ice blue");
  assert.equal(await ink("alert"), "#7FD4FF");

  // A vector screen: no raster. A colour one keeps its reds.
  await pick("Vector");
  await player.waitForFunction(() => !document.querySelector("[data-filter='scanlines'], [data-filter='flicker']"), null, { timeout: 15000 });
  assert.match(await ink("point-glow"), /#FFB547/, "its points glow");
  await shot("amber-ice-vector");
  await pick("Colour vector");
  await player.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue("--sse-alert").trim().toUpperCase() === "#FF5B45", null, { timeout: 15000 });
  await shot("amber-ice-colour-vector");

  // One colour alone, any colour: a deep blue is lifted until it reads.
  await pick("Tube");
  await box.locator("[data-tube-two]").uncheck();
  const set = (sel, v) => box.locator(sel).evaluate((e, to) => { e.value = to; e.dispatchEvent(new Event("input", { bubbles: true })); }, v);
  await set("[data-tube-ink]", "#ff5fc4");
  await wears("#FF5FC4", null, "pink alone");
  await shot("one-colour");
  await set("[data-tube-level]", "0");
  await player.waitForFunction(() => !document.querySelector("[data-filter]"), null, { timeout: 15000 });

  // A role with a palette of its own keeps it, whatever the campaign's is; and gives it back.
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  if (!(await rc.isVisible())) {
    if (!(await gm.locator("[data-switchboard]").isVisible())) await gm.locator("[data-on-air]").click();
    if (!(await rc.isVisible())) await gm.locator("[data-role-open^='bridge-crew-']").click();
  }
  await rc.locator("[data-role-palette='phosphor-green']").click();
  await wears("#5CFF8A", "#FF5B45", "the role's own green");
  await rc.locator("[data-role-palette='old-screens']").click();
  await wears("#FF5FC4", null, "the campaign's again");

  // Kept with the campaign.
  await gm.waitForTimeout(1500);
  await gm.reload();
  await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])");
  await more(gm, "Campaign…");
  assert.equal(await box.locator("[data-tube-ink]").inputValue(), "#ff5fc4", "still pink after a reload");
  assert.equal(await box.locator("[data-tube-level]").inputValue(), "0");

  assert.deepEqual(errors, []);
  console.log("old screens e2e: ok");
} finally {
  await browser.close();
  server.kill();
}
