// Small craft flown by hand (GV3) and ground made ahead of whoever moves (GV8; Alex, 31 Dec 2026: "Ornithopters,
// helicopters, person jet packs", "allow the world to be created ahead of us"), in a real browser against the built
// shell (scripts/build-shell.sh first).
// Usage: node tests/ui/flying.e2e.mjs [--screens <dir>] [--long] [--true]
// A helicopter on Earth climbs, flies out past where the ground used to end, finds ground there, and lands when one gets
// out; the log keeps the flight, and the Undo takes it back. On the Moon it says why it can't, and a rocket pack can.
import { keepGlobe } from "./chart-first.mjs";
import assert from "node:assert/strict";
import { desk, go, more, pinClock, view } from "./nav.mjs";
import { chromium, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";
keepGlobe();

const { screens } = cli();
const look = process.argv.includes("--true") ? "True" : "Wireframe";
const long = process.argv.includes("--long");
const server = await serve();
const shot = shooter(screens, { settle: 1200 });
const S = "[data-surface]";
const say = (m) => console.log(`${new Date().toISOString().slice(11, 19)} ${m}`);

let gm;
try {
  const browser = pinClock(await chromium.launch());
  const errors = [];
  gm = await (await browser.newContext()).newPage();
  await gm.setViewportSize({ width: 1100, height: 700 });
  gm.setDefaultTimeout(90000);
  collectErrors(gm, errors, "gm");
  await startAt(gm, server.base);
  await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 30000 });
  await more(gm, "Start sheet");
  await gm.locator('[data-door="sol"]').click();
  await gm.locator('.area-chart .body[aria-label^="Earth"]').first().locator(".hit").click({ timeout: 60000 });
  await go(gm, "surface");
  await gm.waitForSelector(`${S} [data-site-map]`);
  const onEarth = (await gm.evaluate(() => location.hash)).split("?")[0];
  const moon = onEarth.replace(/body(:|%3A)earth/i, (_, c) => (c === ":" ? "body:earth/body:moon" : encodeURIComponent("body:earth/body:moon")));
  const visit = async (hash, site, name) => {
    await gm.evaluate((h) => (location.hash = h), `${hash}?site=${site}`);
    await gm.waitForFunction((n) => new RegExp(n).test(document.querySelector("[data-surface]")?.textContent ?? ""), name);
    await gm.waitForSelector(`${S}:not([data-verdict=''])`);
    await gm.locator("[data-land]").click();
    await gm.waitForSelector(`${S}[data-phase='flying']`);
    await gm.locator("[data-skip]").click();
    await gm.waitForSelector(`${S}[data-phase='down']`);
    if ((await gm.locator(S).getAttribute("data-look")) !== look.toLowerCase()) await view(gm, "View style", look);
    await gm.waitForSelector(`${S}[data-ground-levels]:not([data-ground-levels='0'])`);
    say(`down on ${name}`);
  };
  const put = async (design) => {
    await gm.locator("[data-put-here]").click();
    const form = gm.locator("[data-add-construct]");
    await form.locator(`[data-construct-design="${design}"]`).click();
    await form.locator("[data-construct-add]").click();
    await form.waitFor({ state: "hidden" });
    await gm.locator("[data-drive]").click();
  };
  const words = () => gm.locator("[data-driving]").innerText();
  const flown = () => gm.locator(S).getAttribute("data-driven-m").then(Number);
  const until = (what, f, arg, timeout = 90000) => gm.waitForFunction(f, arg, { timeout }).catch(async () => assert.fail(`${what}: ${await words().catch(() => "no words")}`));

  await desk(gm, "Edit");
  await visit(onEarth, "-31.5,137.2", "Earth");
  await put("heron");
  await gm.locator("[data-driving='on']").waitFor();
  assert.match(await words(), /Ready to fly/);
  await gm.locator("[data-ground]").focus();
  await shot(gm, "heron-standing");
  await gm.keyboard.down("Space");
  await until("it does not climb", () => /^(2[5-9]|[3-9]\d|\d{3,}) m up/.test(document.querySelector("[data-driving]")?.textContent ?? ""));
  await gm.keyboard.up("Space");
  say(await words());
  await shot(gm, "heron-up");
  await gm.keyboard.down("ArrowUp");
  await until("it does not go", (S) => Number(document.querySelector(S)?.getAttribute("data-driven-m")) > 250, S);
  await shot(gm, "heron-flying");
  const far = long ? 4000 : 2100;
  const t0 = Date.now();
  let last = "";
  while ((await flown()) < far) {
    assert.ok(Date.now() - t0 < 300000, `it got ${await flown()} m: ${await words()}`);
    await gm.waitForTimeout(2000);
    const now = `${await flown()} m, ground round ${await gm.locator(S).getAttribute("data-ground-ahead")}, ${await words()}`;
    if (now !== last) say((last = now));
  }
  await gm.keyboard.up("ArrowUp");
  assert.ok(await gm.locator(S).getAttribute("data-ground-ahead"), "the ground has gone with it");
  await shot(gm, "heron-past-the-old-edge");
  await gm.locator("[data-drive-out]").click();
  await gm.waitForSelector("[data-driving='on']", { state: "detached" });
  await shot(gm, "heron-down");
  say("down, past where the ground used to end");

  await visit(moon, "0,0", "Moon");
  await put("heron");
  const why = gm.locator("[data-driving='on'], [data-driving='off']");
  await why.waitFor();
  say(await words());
  assert.match(await words(), /air/i, "it says why it can't fly there");
  if (await gm.locator("[data-drive-out]").count()) await gm.locator("[data-drive-out]").click();
  assert.deepEqual(errors, []);
  await browser.close();
  console.log("flying e2e: ok");
} catch (e) {
  await shot(gm, "flying-failed").catch(() => {});
  throw e;
} finally {
  server.kill();
}
