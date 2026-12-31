// The level line at every level (track UF1b, one render engine design 14.7, 17.1, 17.3), in a real browser against the
// built shell (scripts/build-shell.sh first). Usage: node tests/ui/place.e2e.mjs [--screens <dir>]
// Eight levels, Web to Ground, each naming the thing on the chain at that level; the level in view is the camera. A
// pick in a list or Find makes a world the target; World goes to it; up at the galaxy the system and the world stay
// named as the way back. The level in view's list holds what is in it and the ways of looking at it. Find holds the
// campaign's systems and recent places. Esc climbs a level. Each place is the address bar's hash: the line's Back and
// Forward (and the browser's) move through places, and a link opens straight on its place with no start sheet. On a
// phone the line is its own row and scrolls sideways. Moving about writes nothing.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { desk, go, more } from "./nav.mjs";
import { chromium, cli, collectErrors, serve, shooter } from "./harness.mjs";

const { screens } = cli();
const server = await serve();
const root = server.base;
const shot = shooter(screens, { settle: 400 });
const at = (page) => page.locator(".place h1.title").getAttribute("data-place");
const until = (page, scale) => page.waitForFunction((s) => document.querySelector(".place h1.title")?.getAttribute("data-place") === s, scale, { timeout: 20000 });
const atLevel = (page, l) => page.waitForFunction((l) => document.querySelector("nav.place")?.getAttribute("data-level") === l, l, { timeout: 20000 });
const cell = (page, l) => page.locator(`nav.place [data-level-go="${l}"]`);
// Find: open it (once), then the row for an id.
const pop = async (page) => {
  const chip = page.locator(".place [data-picker-chip]");
  if ((await chip.getAttribute("aria-expanded")) !== "true") await chip.click();
  const p = page.locator("[data-picker-pop]");
  await p.waitFor({ timeout: 20000 });
  return p;
};
const pick = async (page, id) => (await pop(page)).locator(`[data-pick="${id}"]`).click();
const ready = (page) => page.waitForFunction(() => document.querySelector("[data-state-hash]")?.getAttribute("data-state-hash"), null, { timeout: 20000 });

try {
  const browser = await chromium.launch();
  const errors = [];
  const gm = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  collectErrors(gm, errors);
  await gm.goto(root + "#chart");
  await ready(gm);
  const hash0 = await gm.locator("[data-state-hash]").first().getAttribute("data-state-hash");
  const line = gm.locator(".place");
  assert.equal(await at(gm), "system");
  assert.deepEqual(await line.locator(".lv").evaluateAll((b) => b.map((x) => x.getAttribute("data-level"))), ["web", "filament", "nearby", "galaxy", "local", "system", "world", "ground"]);
  assert.equal((await line.locator("h1").innerText()).trim(), "Kestrel");
  assert.equal(await line.locator("[data-camera-level]").getAttribute("data-camera-level"), "system", "the camera marker sits under the level in view");
  assert.equal(await cell(gm, "web").getAttribute("aria-disabled"), null, "the whole web round home is a level of its own (UF2)");
  assert.match(await cell(gm, "world").innerText(), /none chosen/);
  assert.ok(await gm.locator("[data-nav-back]").isDisabled(), "nowhere to go back to yet");

  // World with nothing chosen opens the system's list, to choose one there; the list also holds the system's ways of
  // looking (the old rail, folded in: 17.1).
  await cell(gm, "world").click();
  const sysList = gm.locator('[data-level-list="system"]');
  await sysList.waitFor({ timeout: 15000 });
  assert.ok(await sysList.locator('[data-go="system"]').count(), "the system's ways of looking are in its list");
  await shot(gm, "uf1b-system-list");
  const below = sysList.locator("[data-level-thing]").nth(3);
  const tarn = await below.getAttribute("data-level-thing");
  const tarnName = (await below.innerText()).trim();
  // A pick selects it and frames it where the GM is (FC1, design 4.8), and the World level names it.
  await below.click();
  await sysList.waitFor({ state: "detached" });
  await line.locator(`[data-crumb="${tarn}"]`).waitFor({ timeout: 20000 });
  assert.equal(await at(gm), "system", "a pick frames where the GM is");
  await cell(gm, "world").click();
  await until(gm, "world");
  assert.equal((await line.locator("h1").innerText()).trim(), tarnName);
  assert.equal(new URL(gm.url()).hash, `#chart/world//${encodeURIComponent(tarn)}`);
  // The world's list: what goes round it, and its ways of looking.
  await line.locator("[data-level-open]").click();
  const worldList = gm.locator('[data-level-list="world"]');
  assert.ok(await worldList.locator('[data-go="cutaway"]').count(), "the cutaway is one of the world's ways of looking");
  assert.equal(await worldList.locator('[data-go="surface"]').count(), 0, "Land is the Ground level's");
  await gm.keyboard.press("Escape");
  await worldList.waitFor({ state: "detached" });
  assert.equal(await at(gm), "world", "Esc closes the list and goes nowhere");

  // Up to the galaxy: the system and the world stay named on the line as the way back.
  await cell(gm, "galaxy").click();
  await until(gm, "galaxy");
  await gm.locator(".gal").waitFor({ timeout: 30000 });
  // The galaxy chart says which galaxy is in view: its name is the place, and its key is in the link.
  await gm.waitForFunction(() => location.hash === "#chart/galaxy//home", null, { timeout: 20000 });
  // Its name comes with the kernel's answer; until then it is "Our galaxy".
  await line.locator("h1", { hasText: "Milky Way" }).waitFor({ timeout: 20000 });
  assert.match(await cell(gm, "system").innerText(), /Kestrel/);
  assert.match(await cell(gm, "world").innerText(), new RegExp(tarnName));
  // Find holds the campaign's systems, the levels above, and recent places.
  const down = await pop(gm);
  assert.deepEqual((await down.locator('.tree [data-pick^="sys:"] .name').allInnerTexts()).map((t) => t.trim()), ["Kestrel"]);
  assert.deepEqual(await down.locator('.above [data-pick]').evaluateAll((b) => b.map((x) => x.dataset.pick)), ["up:cluster", "up:web"], "the level above comes first");
  assert.ok((await down.locator('[data-pick^="recent:"]').allInnerTexts()).some((t) => t.trim().startsWith(`${tarnName} · Kestrel`)), "the world is a recent place");
  await shot(gm, "uf1b-galaxy-trail");
  await gm.keyboard.press("Escape");

  // Local stars (Alex, 1 Dec; 17.3): a level between the galaxy and the system, on the galaxy's Your systems screen
  // until the Local stars rung lands; its list holds Your systems, and the galaxy's does not.
  await cell(gm, "local").click();
  await gm.waitForFunction(() => location.hash === "#chart/galaxy//home~systems", null, { timeout: 20000 });
  await gm.locator(".ys").waitFor({ timeout: 30000 });
  await atLevel(gm, "local");
  assert.match((await line.locator("h1").innerText()).trim(), /^Round Kestrel/);
  await line.locator("[data-level-open]").click();
  assert.ok(await gm.locator('[data-level-list="local"] [data-go="systems"]').count());
  await gm.keyboard.press("Escape");
  await cell(gm, "galaxy").click();
  await gm.waitForFunction(() => location.hash === "#chart/galaxy//home", null, { timeout: 20000 });
  await gm.locator(".gal").waitFor({ timeout: 30000 });
  await gm.keyboard.press("Escape");
  await down.waitFor({ state: "detached" });

  // One press back to where the GM was.
  await cell(gm, "world").click();
  await until(gm, "world");
  assert.equal((await line.locator("h1").innerText()).trim(), tarnName);

  // The line's Back and Forward, and the browser's, move through places.
  await gm.locator("[data-nav-back]").click();
  await until(gm, "galaxy");
  await gm.goBack();
  await until(gm, "galaxy");
  await atLevel(gm, "local");
  await gm.locator("[data-nav-forward]").click();
  await until(gm, "galaxy");
  await gm.goForward();
  await until(gm, "world");
  await gm.goBack();
  await until(gm, "galaxy");

  // Esc climbs a level at a time; the list below goes back down.
  await gm.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
  await gm.keyboard.press("Escape");
  if ((await at(gm)) === "galaxy") await gm.keyboard.press("Escape"); // the first may clear a picked galaxy
  await until(gm, "cluster");
  await gm.keyboard.press("Escape");
  await until(gm, "web");
  await atLevel(gm, "filament");
  await pick(gm, "scale:cluster");
  await until(gm, "cluster");
  // The galaxies nearby name their cell and list its galaxies in their list; picking one charts it.
  await gm.waitForFunction(() => /\S/.test(document.querySelector("nav.place h1.title")?.textContent ?? "") && document.querySelector("nav.place h1.title")?.textContent?.trim() !== "Galaxies nearby", null, { timeout: 30000 });
  await line.locator("[data-level-open]").click();
  const nearby = gm.locator('[data-level-list="nearby"]');
  const kids = nearby.locator('[data-level-thing^="child:"]');
  await kids.first().waitFor({ timeout: 30000 });
  assert.match(await nearby.locator("h2").first().textContent(), /^In Milky Way neighbourhood/);
  const kid = (await kids.first().innerText()).trim();
  assert.match(kid, /^(Halo \d+|[A-Z][a-z]+)/, "by its number, or the name the catalogue has it under");
  await shot(gm, "uf1b-nearby-list");
  await kids.first().click();
  await until(gm, "galaxy");
  await gm.waitForFunction(() => /^#chart\/galaxy\/\/.*cell%3A.*halo%3A/.test(location.hash), null, { timeout: 30000 });
  await gm.waitForFunction((kid) => document.querySelector(".place h1.title")?.textContent?.trim().startsWith(kid), kid.split(",")[0].trim(), { timeout: 30000 });
  assert.match(await cell(gm, "nearby").innerText(), /Milky Way neighbourhood/, "the level above is the cell by name");
  await shot(gm, "uf1b-galaxy-named");
  await cell(gm, "nearby").click();
  await until(gm, "cluster");
  await pick(gm, "sys:");
  await until(gm, "system");
  assert.equal((await line.locator("h1").innerText()).trim(), "Kestrel");

  // A link opens straight on its place, with no start sheet.
  const linked = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  collectErrors(linked, errors, "link");
  await linked.goto(root + `#chart/world//${encodeURIComponent(tarn)}~cutaway`);
  await ready(linked);
  await until(linked, "world");
  assert.equal(await linked.locator(".stage").getAttribute("data-screen"), "cutaway");
  assert.equal(await linked.locator(".start, [data-start-sheet]").count(), 0);
  await linked.goto(root + "#chart/web");
  await ready(linked);
  await until(linked, "web");
  // A link names a galaxy above the system, and the chart opens on it.
  await linked.goto(root + "#chart/galaxy//dwarf");
  await linked.reload();
  await ready(linked);
  await until(linked, "galaxy");
  await linked.waitForFunction(() => document.querySelector(".place h1.title")?.textContent?.trim() === "A dwarf galaxy", null, { timeout: 30000 });

  await more(gm, /Night chart/);
  await go(gm, "galaxy");
  await shot(gm, "u24-galaxy-night");

  // A narrow window on the Play desk, whose bar is the fullest: the level in view is in sight, and its list opens there.
  // The levels once shared what was left and came to nothing (31 Dec 2026).
  await desk(linked, "Play");
  await linked.goto(root + `#chart/world//${encodeURIComponent(tarn)}`);
  await linked.reload();
  await ready(linked);
  await until(linked, "world");
  for (const width of [1200, 1000, 800]) {
    await linked.setViewportSize({ width, height: 700 });
    await linked.waitForFunction(() => {
      const c = document.querySelector("nav.place .lv.current")?.getBoundingClientRect();
      const b = document.querySelector("nav.place .levels")?.getBoundingClientRect();
      return !!c && !!b && c.width >= 56 && c.left >= b.left - 1 && c.right <= b.right + 1;
    }, null, { timeout: 5000 }).catch(() => assert.fail(`the level in view can't be seen in a window ${width} px wide`));
    await linked.locator("nav.place [data-level-open]").click({ timeout: 5000 });
    await linked.locator("[data-level-list]").waitFor({ timeout: 15000 });
    await linked.keyboard.press("Escape");
    await linked.locator("[data-level-list]").waitFor({ state: "detached" });
    await shot(linked, `narrow-play-${width}`);
  }

  // Phone: the level line is its own row and scrolls sideways; nothing else runs off the side.
  const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage();
  collectErrors(phone, errors, "phone");
  await phone.goto(root + `#chart/world//${encodeURIComponent(tarn)}`);
  await ready(phone);
  await until(phone, "world");
  const pl = phone.locator("nav.place");
  const [plBox, deskBox] = [await pl.boundingBox(), await phone.locator(".bar .seg").first().boundingBox()];
  assert.ok(plBox.y >= deskBox.y + deskBox.height - 1, "the level line is a row of its own under the bar");
  assert.ok(await pl.locator("[data-picker-chip]").isVisible() || (await pl.locator("[data-picker-chip]").count()) === 1, "Find is on the line");
  await shot(phone, "uf1b-phone-world");
  await go(phone, "galaxy");
  assert.equal(await at(phone), "galaxy");
  await cell(phone, "system").click();
  await until(phone, "system");
  const overflow = await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 1, `nothing runs off the side (${overflow}px)`);
  await shot(phone, "uf1b-phone-system");

  assert.equal(await gm.locator("[data-state-hash]").first().getAttribute("data-state-hash"), hash0, "moving about writes nothing");
  assert.deepEqual(errors, []);
  await browser.close();
  console.log("place e2e: ok");
} finally {
  server.kill();
}
