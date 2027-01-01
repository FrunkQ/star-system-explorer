// NAV1 in a real browser, against the built shell (scripts/build-shell.sh first). Usage: node tests/ui/surface-map.e2e.mjs
// [--screens <dir>]. On the ground, the map: add the sample system, land on Earth, open Map; the world's points and
// the region scan round the place show (the scan in the background, the ground still drawing); you are marked on it;
// Around here and the world both draw; pressing a point takes you there on the ground, and the time it takes is printed
// (a record, never a gate: Alex 2 Dec, speed targets are soft).
import { keepGlobe } from "./chart-first.mjs";
import assert from "node:assert/strict";
import { go, more, view } from "./nav.mjs";
import { chromium, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";
import { TRUE } from "./true.mjs";
keepGlobe();

const { screens } = cli();
const server = await serve();
const base = server.base;
const shot = shooter(screens);
const attr = (page, a) => page.locator("[data-surface]").getAttribute(a);

try {
  const browser = await chromium.launch();
  const errors = [];
  const gm = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  collectErrors(gm, errors);
  await startAt(gm, base);
  await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
  await go(gm, "system");
  await more(gm, "Make a system");
  const dlg = gm.getByRole("dialog", { name: "Make a system" });
  await dlg.getByRole("tab", { name: "Import a V3 save" }).click();
  await dlg.getByRole("button", { name: "Try a sample save" }).click();
  await dlg.getByLabel("Import report").waitFor({ timeout: 8000 });
  await dlg.getByRole("button", { name: "Add this system to the campaign" }).click();
  await gm.locator('.area-chart .body[aria-label^="Earth"]').first().waitFor({ timeout: 15000 });
  await gm.locator('.area-chart .body[aria-label^="Earth"]').first().locator(".hit").click();
  await go(gm, "surface");

  // Land on the first continent and skip the descent.
  await gm.waitForSelector("[data-surface] [data-landmark-row^='continent']", { timeout: 30000 });
  await gm.locator("[data-landmark-row^='continent']").first().click();
  await gm.waitForSelector("[data-surface]:not([data-verdict=''])", { timeout: 15000 });
  await gm.locator("[data-land]").click();
  await gm.waitForSelector("[data-surface][data-phase='flying'], [data-surface][data-phase='down']", { timeout: 30000 });
  if ((await attr(gm, "data-phase")) === "flying") await gm.locator("[data-skip]").click();
  await gm.waitForSelector("[data-surface][data-phase='down']");
  const landedAt = await attr(gm, "data-site");

  // The map: points arrive (the register at once, the region scan in the background), you are on it.
  await gm.locator("[data-map-open]").click();
  await gm.waitForSelector("[data-surface-map]");
  await gm.waitForSelector("[data-map-eye]");
  const t0 = Date.now();
  await gm.waitForFunction(() => !document.querySelector("[data-surface-map]")?.hasAttribute("data-map-scanning"), null, { timeout: 60000 });
  console.log(`region scan round the landing: done within ${Date.now() - t0} ms of the map opening`);
  await shot(gm, "nav1-map-around");
  // R3: what the scan found is on the campaign's record, said so, and pinned as kept.
  const says = await gm.locator("[data-map-scan-says]").innerText();
  assert.match(says, /New on this campaign's record/, "the scan keeps what stands out");
  await gm.waitForFunction(() => document.querySelector("[data-surface-map] [data-poi-kept]"), null, { timeout: 15000 });
  await gm.locator("[data-map-world]").click();
  await gm.waitForSelector("[data-surface-map][data-map-view='world']");
  const points = Number(await gm.locator("[data-surface-map]").getAttribute("data-map-points"));
  assert.ok(points >= 3, `the world's points on the map: ${points}`);
  assert.ok((await gm.locator("[data-surface-map] [data-poi]").count()) >= 3, "points pinned on the world map");
  await shot(gm, "nav1-map-world");

  // NAV5: the GM marks a place where they stand; it is one made thing, named, pinned and first in the list.
  await gm.locator("[data-map-mark]").click();
  await gm.locator("[data-mark-name]").fill("Port Test");
  await gm.locator("[data-mark-kind]").selectOption("city");
  await gm.locator("[data-mark-save]").click();
  await gm.waitForFunction(() => /marked here/.test(document.querySelector("[data-mark-says]")?.textContent ?? ""), null, { timeout: 30000 }).catch(async () => assert.fail(`marking: ${await gm.locator("[data-mark-says]").textContent({ timeout: 500 }).catch(() => "no answer")}; form ${await gm.locator("[data-map-mark-form]").count()}, save ${await gm.locator("[data-mark-save]").innerText({ timeout: 500 }).catch(() => "gone")}; errors ${errors.join("; ")}`));
  assert.equal(await gm.locator("[data-surface-map] [data-poi='@port-test']").count(), 1, "the marked place is pinned");
  assert.match(await gm.locator("[data-surface-map] [data-poi-row]").first().innerText(), /^Port Test/, "the marked place leads the list");
  await shot(gm, "nav5-place-marked");

  // Press a point far from here: the one "go to this place" command stands you there on the ground, no descent.
  const row = gm.locator("[data-surface-map] [data-poi-row]").nth(2);
  // A timeline of the page's own marks after the press (printed, not asserted): where the wait is.
  await gm.evaluate(() => {
    const t0 = performance.now();
    const log = [];
    let last = "";
    const id = setInterval(() => {
      const s = document.querySelector("[data-surface]");
      const now = ["data-site", "data-phase", "data-arrive", "data-floor-m", "data-tier", "data-ground-levels", "data-arrived"].map((a) => s?.getAttribute(a) ?? "").join("|");
      if (now !== last) log.push(`${Math.round(performance.now() - t0)} ms ${now}`);
      last = now;
      if (performance.now() - t0 > 30000) clearInterval(id);
    }, 50);
    globalThis.__hopLog = log;
  });
  const t1 = Date.now();
  await row.click();
  await gm.waitForFunction((was) => {
    const s = document.querySelector("[data-surface]");
    return s?.getAttribute("data-site") !== was && s?.getAttribute("data-phase") === "down" && s?.getAttribute("data-arrive") === "ground";
  }, landedAt, { timeout: 30000 });
  console.log(`press to standing on the ground there: ${Date.now() - t1} ms (${landedAt} -> ${await attr(gm, "data-site")})`);
  assert.equal(await gm.locator("[data-descent-log]").count(), 0, "no descent is flown");
  if (TRUE) {
    // In True the finer ground round the eye is drawn too (the way down's data-arrived).
    await view(gm, "View style", "True");
    await gm.waitForSelector("[data-surface][data-arrived]", { timeout: 60000 });
    console.log(`press to finer ground drawn (True): ${Date.now() - t1} ms`);
    console.log((await gm.evaluate(() => globalThis.__hopLog)).join("\n"));
    // It goes on sharpening for a while, a frame at a time. On a graphics card nobody notices; drawn in software each frame
    // takes seconds, and a press waits several of them, so the next press waits for the ground to be done.
    await gm.waitForSelector("[data-surface][data-ground-still]", { timeout: 120000 });
    console.log(`press to the ground done sharpening: ${Date.now() - t1} ms`);
  }
  // Back to a place already seen: the tiles are kept, so it is quick.
  await gm.locator("[data-map-open]").click();
  // The scan round this landing adds its own points to the record: let it, or the state read below is not the last one.
  await gm.waitForFunction(() => /found within/.test(document.querySelector("[data-map-scan-says]")?.textContent ?? ""), null, { timeout: 60000 });
  await gm.locator("[data-map-world]").click();
  const back = gm.locator("[data-surface-map] [data-poi-row]").nth(2);
  const t2 = Date.now();
  const here = await attr(gm, "data-site");
  await back.click();
  await gm.waitForFunction((was) => document.querySelector("[data-surface]")?.getAttribute("data-site") !== was && document.querySelector("[data-surface]")?.hasAttribute("data-arrived"), here, { timeout: 60000 });
  console.log(`press to the next point, finer ground drawn: ${Date.now() - t2} ms`);
  await gm.waitForTimeout(800);
  await shot(gm, "nav1-after-press");

  // R3: a new visit to the campaign finds the scan's points still on its record, and a scan of the same place adds none.
  const hash = await gm.locator("[data-state-hash]").first().getAttribute("data-state-hash");
  await gm.waitForFunction((h) => (localStorage.getItem("sse4.campaign") ?? "").includes(h), hash, { timeout: 20000 });
  await gm.reload();
  await gm.waitForFunction((h) => document.querySelector("[data-state-hash]")?.getAttribute("data-state-hash") === h, hash, { timeout: 30000 });
  await go(gm, "surface");
  await gm.waitForSelector("[data-surface] [data-landmark-row^='continent']", { timeout: 30000 });
  await gm.locator("[data-landmark-row^='continent']").first().click();
  await gm.waitForSelector("[data-surface]:not([data-verdict=''])", { timeout: 15000 });
  await gm.locator("[data-land]").click();
  await gm.waitForSelector("[data-surface][data-phase='flying'], [data-surface][data-phase='down']", { timeout: 30000 });
  if ((await attr(gm, "data-phase")) === "flying") await gm.locator("[data-skip]").click();
  await gm.waitForSelector("[data-surface][data-phase='down']");
  await gm.locator("[data-map-open]").click();
  await gm.waitForFunction(() => document.querySelector("[data-surface-map] [data-poi-kept]"), null, { timeout: 15000 });
  await gm.locator("[data-map-scan-says]").waitFor({ timeout: 60000 });
  assert.doesNotMatch(await gm.locator("[data-map-scan-says]").innerText(), /New on this|could not/, "nothing is kept twice");
  assert.equal(await gm.locator("[data-surface-map] [data-poi='@port-test']").count(), 1, "the marked place is still there");
  await shot(gm, "r3-map-after-reload");

  // CF1: the ground's Chart 2D is that map filling the picture, height lines and all; Map turns it back to the ground.
  await gm.locator("[data-map-open]").click();
  await gm.waitForSelector("[data-surface-map]", { state: "detached" });
  await view(gm, "View style", "Chart");
  await gm.waitForSelector("[data-surface-map='page'][data-contours]", { timeout: 20000 });
  const [page, stage] = await gm.evaluate(() => {
    const map = document.querySelector("[data-surface-map] canvas");
    return [map, map.closest(".map-layer")].map((q) => q.getBoundingClientRect().width);
  });
  assert.ok(page > stage * 0.9, `the map fills the picture (${page} of ${stage})`);
  assert.ok(Number(await gm.locator("[data-surface-map]").getAttribute("data-contours")) > 0, "a height between lines");
  assert.match(await gm.locator("[data-map-contours]").innerText(), /every fifth brown/, "the lines are explained");
  assert.equal(await gm.locator("[data-surface-map] [data-poi='@port-test']").count(), 1, "your own place is on it");
  // You can walk while you read it.
  const eye = () => gm.locator("[data-map-eye]").getAttribute("style");
  await shot(gm, "cf1-ground-2d");
  const stood = await eye();
  await gm.getByRole("button", { name: "Turn left" }).click({ delay: 400 });
  await gm.waitForFunction((was) => document.querySelector("[data-map-eye]")?.getAttribute("style") !== was, stood, { timeout: 15000 });
  await gm.locator("[data-map-open]").click();
  await gm.waitForSelector("[data-surface-map]", { state: "detached" });
  await shot(gm, "cf1-ground-3d");
  assert.deepEqual(errors, [], `page errors: ${errors.join("; ")}`);
  await browser.close();
  console.log("surface-map.e2e: ok");
} finally {
  server.kill();
}
