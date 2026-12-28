// A thing the game master puts down for themselves alone, and what the table is sent of it (Alex's table test, 27 Dec
// 2026), against the built shell (scripts/build-shell.sh first). Usage: node tests/ui/placed-secret.e2e.mjs [--screens <dir>].
// What leaves the GM's window is read off the wire: no send, seat or screen names it until its eye is pressed. The
// Switchboard says when a send shows players little, and is put away by a desk, Escape and Back. The thing's place is on
// the landing map, a postcard is kept on the ground, and F leaves nothing on the Globe or the Land picture.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { desk, go, more } from "./nav.mjs";
import { chromium, cli, collectErrors, drive, serve, shooter, startAt } from "./harness.mjs";

const { screens } = cli();
const server = await serve();
const shot = shooter(screens, { settle: 800 });
const SECRET = "Sallow Wreck";

try {
  const browser = await chromium.launch();
  const cx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: screens ? 2 : 1 });
  const gm = await cx.newPage();
  const errors = collectErrors(gm);
  // Every message this window sends a room, but for the record itself: an ordinary screen replays that (hidden, not secret).
  await gm.addInitScript(() => {
    const w = /** @type {any} */ (window);
    w.__sent = [];
    const post = BroadcastChannel.prototype.postMessage;
    BroadcastChannel.prototype.postMessage = function (m) {
      if (m?.t && m.t !== "event") w.__sent.push(JSON.stringify(m.manifest ? { ...m, manifest: { ...m.manifest, log: [], opening_export: null } } : m));
      return post.call(this, m);
    };
  });
  await startAt(gm, server.base);
  await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 60000 });
  await more(gm, "Start sheet");
  await gm.locator('[data-door="sol"]').click();
  await gm.locator('.area-chart .body[aria-label^="Mars"]').first().waitFor({ timeout: 60000 });
  await desk(gm, "Edit");
  await gm.locator('.area-chart .body[aria-label^="Mars"]').first().locator(".hit").click();
  await drive(gm, "add_construct");
  const form = gm.locator("[data-add-construct]");
  await form.locator("[data-construct-ground]").check();
  await form.locator("[data-construct-lat]").fill("10");
  await form.locator("[data-construct-lon]").fill("20");
  await form.locator('[data-construct-design="landing-pad"]').click({ timeout: 40000 });
  await form.locator("[data-construct-name]").fill(SECRET);
  assert.equal(await form.locator("[data-players-know]").isChecked(), false, "only the game master knows, unless they say so");
  await shot(gm, "1-only-you");
  await form.locator("[data-construct-add]").click();
  await form.waitFor({ state: "hidden", timeout: 40000 });
  await gm.locator("[data-clip-note]", { hasText: "Only you know of it" }).waitFor({ timeout: 10000 });

  await desk(gm, "Play");
  await go(gm, "switchboard");
  await gm.locator("[data-go-on-air]").click();
  const board = gm.locator("[data-switchboard]");
  const link = await board.locator("[data-players-link]").getAttribute("data-players-link");
  const player = await cx.newPage();
  await player.goto(link + "&name=Mira");
  await player.waitForSelector("footer[data-link='live'][data-state-hash]:not([data-state-hash=''])", { timeout: 60000 });
  // The table knows Mars and no orbit in the system: the Switchboard says what they get instead of "Showing".
  await board.locator('[data-dest-gets="everyone"]').waitFor({ timeout: 30000 });
  assert.match(await board.locator('[data-dest-gets="everyone"]').innerText(), /do not know what you picked|star alone/);

  // The wreck picked and sent: nothing sent names it, and the GM is told it was left out.
  const it = await gm.evaluate((n) => /** @type {any} */ (window).sse.where?.()?.record?.selected ?? n, SECRET);
  assert.match(String(it), /^u:/, "what was put down is selected");
  await board.locator("[data-send-live]").click();
  await gm.waitForFunction(() => /do not know what you picked/.test(document.querySelector('[data-dest-gets="everyone"]')?.textContent ?? ""), null, { timeout: 30000 });
  await player.waitForTimeout(2000);
  const sent = () => gm.evaluate(() => /** @type {any} */ (window).__sent.join("\n"));
  const seen = () => player.evaluate(() => document.documentElement.outerHTML);
  assert.ok((await sent()).length > 0, "the wire was read");
  for (const word of [SECRET, String(it)]) {
    assert.ok(!(await sent()).includes(word), `the GM's window sent ${word}`);
    assert.ok(!(await seen()).includes(word), `the player's page holds ${word}`);
  }
  await shot(gm, "2-left-out");
  await shot(player, "2-player");

  // One press on its eye, and what was sent before shows it.
  await drive(gm, "screen", { screen: "constructs" });
  await gm.locator(`li:has([data-construct="${it}"]) [data-known-eye]`).first().click();
  await player.waitForFunction((n) => document.documentElement.outerHTML.includes(n), SECRET, { timeout: 40000 });
  await gm.waitForFunction((n) => /** @type {any} */ (window).__sent.some((m) => m.includes(n)), String(it), { timeout: 10000 });

  // The Switchboard is put away by a desk, by Escape and by Back.
  const up = () => gm.locator("[data-switchboard]").count();
  for (const [what, leave] of /** @type {const} */ ([["Explore", () => desk(gm, "Explore")], ["Play", () => desk(gm, "Play")], ["Escape", () => gm.keyboard.press("Escape")], ["Back", () => gm.goBack()]])) {
    await go(gm, "switchboard");
    assert.equal(await up(), 1, `open before ${what}`);
    await leave();
    await gm.waitForFunction(() => !document.querySelector("[data-switchboard]"), null, { timeout: 5000 }).catch(() => assert.fail(`${what} leaves the Switchboard up`));
  }

  // Its place on the landing map; a postcard kept on the ground; the picture alone.
  await drive(gm, "world", { address: String(it).replace(/\/[^/]*$/, "") });
  for (const s of ["body", "surface"]) {
    await go(gm, s);
    await gm.waitForTimeout(2500);
    if (s === "surface") {
      const pin = gm.locator(`[data-site-map] [data-placed][title*="${SECRET}"]`);
      await pin.waitFor({ timeout: 60000 });
      await pin.click();
      await shot(gm, "3-landing-map");
    }
    await gm.keyboard.press("f");
    await gm.waitForSelector(".app[data-filled]");
    await gm.mouse.move(700, 500);
    assert.equal(await gm.locator("[data-words-line]").isVisible(), false, `${s}: F leaves the picture alone`);
    await shot(gm, `4-filled-${s}`);
    await gm.keyboard.press("f");
    await gm.waitForSelector(".app:not([data-filled])");
  }
  await gm.locator("[data-land]").click({ timeout: 40000 });
  await gm.waitForSelector("[data-surface][data-phase='flying'], [data-surface][data-phase='down']", { timeout: 60000 });
  if ((await gm.locator("[data-surface]").getAttribute("data-phase")) === "flying") await gm.locator("[data-skip]").click();
  await gm.waitForSelector("[data-surface][data-phase='down']", { timeout: 60000 });
  await gm.getByRole("button", { name: /^Take a postcard/ }).first().click();
  await gm.locator("[data-postcard-taken]", { hasText: "Postcard kept" }).waitFor({ timeout: 10000 });
  assert.ok(!/No camera was kept/.test(await gm.evaluate(() => document.body.innerText)), "a postcard is kept on the ground");
  await shot(gm, "5-ground-postcard");
  await gm.keyboard.press("f");
  await gm.waitForSelector(".app[data-filled]");
  assert.equal(await gm.locator("[data-walk-pad]").isVisible(), false, "nor the walk's buttons on the ground");
  assert.deepEqual(errors, []);
  await browser.close();
  console.log("placed-secret: ok");
} finally {
  server.kill();
}
