// A thing the game master puts down for themselves alone, and what the table is sent of it (Alex's table test, 27 Dec
// 2026), against the built shell (scripts/build-shell.sh first). Usage: node tests/ui/placed-secret.e2e.mjs [--screens <dir>].
// What leaves the GM's window is read off the wire: no send, seat or screen names it until its eye is pressed. The
// Switchboard says when a send shows players little, and is put away by a desk, Escape and Back. The thing's place is on
// the landing map, a postcard is kept on the ground, and F leaves nothing on the Globe or the Land picture. Ground dug
// for it reaches players when it does, and leaves them when it is hidden again; the mark a secret ship's landing makes, too.
import { keepGlobe } from "./chart-first.mjs";
import assert from "node:assert/strict";
import { desk, go, kernelAsk, more } from "./nav.mjs";
import { chromium, cli, collectErrors, drive, serve, shooter, startAt } from "./harness.mjs";
keepGlobe();

const { screens } = cli();
const server = await serve();
const shot = shooter(screens, { settle: 800 });
const SECRET = "Sallow Wreck";
const SHIP = "Quiet Petrel";

try {
  const browser = await chromium.launch();
  const cx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: screens ? 2 : 1 });
  const gm = await cx.newPage();
  const workers = [];
  gm.on("worker", (w) => workers.push(w));
  const errors = collectErrors(gm);
  // Every message this window sends a room, whole: a copy's packed parts are opened, their texts being UTF-8 as they are.
  await gm.addInitScript(() => {
    const w = /** @type {any} */ (window);
    w.__sent = [];
    const post = BroadcastChannel.prototype.postMessage;
    BroadcastChannel.prototype.postMessage = function (m) {
      const plainly = (/** @type {string} */ _, /** @type {unknown} */ v) => (typeof v === "string" && v.length > 16 && v.length % 2 === 0 && /^[0-9a-f]+$/.test(v) ? new TextDecoder().decode(Uint8Array.from(v.match(/../g) ?? [], (x) => parseInt(x, 16))) : v);
      if (m?.t) w.__sent.push(JSON.stringify(m, plainly));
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
  const form = gm.locator("[data-add-construct]");
  // A second secret, a drop ship in orbit there: it is what the landings below are flown with.
  await drive(gm, "add_construct");
  await form.locator('[data-construct-design="kittiwake"]').click({ timeout: 60000 });
  await form.locator("[data-construct-name]").fill(SHIP);
  await form.locator("[data-construct-add]").click();
  await form.waitFor({ state: "hidden", timeout: 40000 });
  await gm.waitForFunction(() => /\/ship:|construct/.test(String(/** @type {any} */ (window).sse.where?.()?.record?.selected)), null, { timeout: 10000 });
  const ship = await gm.evaluate(() => String(/** @type {any} */ (window).sse.where().record.selected));
  await drive(gm, "add_construct", { at: ship.replace(/\/[^/]*$/, "") });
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
  assert.ok(/"copy":/.test(await sent()), "the campaign went to the player's screen too");
  for (const word of [SECRET, String(it), SHIP, ship]) {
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

  // A pit dug for it, and a quarry dug for nothing.
  const world = String(it).replace(/\/[^/]*$/, "");
  for (const [id, extra] of /** @type {const} */ ([["sallow-pit", { made_for: it }], ["open-quarry", {}]])) {
    const r = await kernelAsk(workers, { op: "set_groundwork", world, id, name: id, kind: "pit", at_s: 1, shape: { line: [[10, 40]], half_width_m: 20, side_m: 20, change: { by_m: -8 } }, ...extra });
    assert.notEqual(r.type, "error", JSON.stringify(r));
  }

  // Its place on the landing map; a postcard kept on the ground; the picture alone.
  await drive(gm, "world", { address: world });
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
  // The landing sent: the table knows the wreck, so it has the pit too, and is never told whose it is.
  await gm.locator("[data-send-view]").click();
  const landed = () => gm.evaluate(() => /** @type {any} */ (window).__sent.filter((m) => m.includes('"landing"')).at(-1) ?? "");
  const last = (/** @type {boolean} */ pit) => gm.waitForFunction(([p, n]) => { const m = /** @type {any} */ (window).__sent.filter((x) => x.includes('"landing"')).at(-1); return !!m && m.includes("open-quarry") && m.includes("sallow-pit") === p && m.includes(n) === p; }, [pit, SECRET], { timeout: 30000 });
  await last(true).catch(async () => assert.fail((await landed()).match(/"works.*/)?.[0].slice(0, 3000)));
  assert.ok(!(await sent()).includes("made_for"), "what it was dug for stays here");
  await gm.getByRole("button", { name: /^Take a postcard/ }).first().click();
  await gm.locator("[data-postcard-taken]", { hasText: "Postcard kept" }).waitFor({ timeout: 10000 });
  assert.ok(!/No camera was kept/.test(await gm.evaluate(() => document.body.innerText)), "a postcard is kept on the ground");
  await shot(gm, "5-ground-postcard");
  await gm.keyboard.press("f");
  await gm.waitForSelector(".app[data-filled]");
  assert.equal(await gm.locator("[data-walk-pad]").isVisible(), false, "nor the walk's buttons on the ground");
  await gm.keyboard.press("f");
  await gm.waitForSelector(".app:not([data-filled])");

  // A room dug under the ground for it, with the ground tools.
  await gm.locator("[data-shape-ground]").click();
  await gm.locator("[data-ground-tool='chamber']").click();
  const picture = await gm.locator("[data-ground]").boundingBox();
  // The wreck stands on a slope, so what is seen across it may be ground too far off to dig: press nearer until one takes.
  for (const [x, y] of [0.6, 0.64, 0.68, 0.72, 0.76, 0.8].flatMap((y) => [[0.85, y], [0.92, y]])) {
    await gm.mouse.click(picture.x + x * picture.width, picture.y + y * picture.height);
    if (await gm.locator("[data-ground-for]").waitFor({ timeout: 2000 }).then(() => true, () => false)) break;
  }
  assert.equal(await gm.locator("[data-ground-for]").inputValue(), "", "beside a thing players know, a hole is for all to see unless it is said whose it is");
  await gm.locator("[data-ground-for]").selectOption(String(it));
  await gm.locator("[data-ground-keep]").click();
  await gm.waitForFunction(() => /** @type {any} */ (window).__sent.filter((/** @type {string} */ m) => m.includes('"landing"')).at(-1)?.includes('"kind":"chamber"'), null, { timeout: 30000 }).catch(async () => assert.fail(`the room dug for a known thing is not sent: ${(await landed()).match(/"works.*/)?.[0].slice(0, 2000)}`));
  await gm.locator("[data-ground-tools-close]").click();

  // Hidden again, its pit, its room and its name on the landing go with it; the quarry stays.
  await drive(gm, "screen", { screen: "constructs" });
  await gm.locator(`li:has([data-construct="${it}"]) [data-known-eye]`).first().click();
  await last(false).catch(async () => assert.fail((await landed()).match(/"works.*/)?.[0].slice(0, 3000)));
  assert.ok(!(await landed()).includes('"kind":"chamber"'), "the room dug for it is still sent");

  // The secret ship lands on open ground: its mark is kept here, and players have it only once they know of her. What is
  // sent is read off this window, so the player's page is closed; a small picture keeps the film of her landing short.
  await player.close();
  // F may have filled the screen a moment after it was pressed again, and a filled screen can't be made smaller.
  await gm.waitForFunction(() => (document.fullscreenElement ? void document.exitFullscreen().catch(() => {}) : true), null, { polling: 500 });
  await gm.setViewportSize({ width: 1000, height: 640 });
  await go(gm, "surface");
  await gm.evaluate(() => (location.hash = `${location.hash.split("?")[0]}?site=-20,60`));
  await gm.waitForSelector("[data-surface][data-verdict^='landed']", { timeout: 60000 });
  assert.equal(await gm.locator("[data-lander]").inputValue(), "design:kittiwake");
  await gm.locator("[data-land]").click();
  // The film of a ship this size keeps a machine with no graphics card busy: it is skipped from inside the page.
  await gm.waitForFunction(() => (/** @type {HTMLElement | null} */ (document.querySelector("[data-skip]"))?.click(), document.querySelector("[data-surface][data-phase='down']")), null, { timeout: 120000, polling: 500 });
  /** @type {any[]} */
  let marks = [];
  for (let i = 0; i < 60 && marks.length < 2; i++) {
    await gm.waitForTimeout(1000);
    marks = (await kernelAsk(workers, { op: "groundworks_on", world })).groundworks.filter((/** @type {any} */ g) => g.kind === "landing mark");
  }
  assert.deepEqual([...new Set(marks.map((g) => g.made_for))], [ship], "the mark is in the record as hers");
  // The table is on this landing already, so what is sent follows it.
  const marked = (/** @type {boolean} */ mark) => gm.waitForFunction((k) => { const m = /** @type {any} */ (window).__sent.filter((x) => x.includes('"landing"')).at(-1); return !!m && /"lat_deg":-20\b/.test(m) && m.includes("open-quarry") && m.includes("landing mark") === k; }, mark, { timeout: 30000 });
  await marked(false).catch(async () => assert.fail((await landed()).match(/"works.*/)?.[0].slice(0, 3000) ?? "no works"));
  await gm.waitForTimeout(2000);
  assert.ok(!(await sent()).includes("landing mark"), "a secret ship's landing mark was sent");
  await drive(gm, "screen", { screen: "constructs" });
  await gm.locator(`li:has([data-construct="${ship}"]) [data-known-eye]`).first().click();
  await marked(true).catch(async () => assert.fail((await landed()).match(/"works.*/)?.[0].slice(0, 3000) ?? "no works"));
  assert.ok(!(await sent()).includes("made_for") && !(await sent()).includes("landed here"), "whose landing it was stays here");
  assert.deepEqual(errors, []);
  await browser.close();
  console.log("placed-secret: ok");
} finally {
  server.kill();
}
