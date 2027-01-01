// GD1: a star ages while you stand on one of its worlds, in a real browser against the built shell
// (scripts/build-shell.sh first). Usage: node tests/ui/ground-ages.e2e.mjs [chromium firefox] [--screens <dir>]
// Varrow's Ixora, stood on at a shore. Today no date is marked. Looking ahead, the same spot is stood on at every step: the
// sea falls, turns to steam and is gone, its plants burn on the way, the air goes last, the page says so, and
// throwing the look away brings today back. In True, the picture says when it is whole for the date, the sea's place
// changes, and the swollen star fills far more of the sky than today's.
import { keepGlobe } from "./chart-first.mjs";
import assert from "node:assert/strict";
import { chromium, firefox, cli, collectErrors, drive, serve, shooter, startAt } from "./harness.mjs";
import { view } from "./nav.mjs";
import { TRUE } from "./true.mjs";
keepGlobe();

const { screens, engines } = cli();
const server = await serve();
const shot = shooter(screens);

try {
  for (const name of engines) {
    const browser = await { chromium, firefox }[name].launch();
    const gm = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" })).newPage();
    const errors = collectErrors(gm);
    await startAt(gm, server.base);
    await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 30000 });
    await drive(gm, "starter", { id: "varrow" });
    const world = await gm.locator('[data-address$="/body:ixora"]').first().getAttribute("data-address", { timeout: 60000 });
    const system = world.slice(0, world.lastIndexOf("/"));
    // Her card's surface opens on its steps, and they end on the figure the card shows.
    await drive(gm, "select", { address: world });
    await gm.getByRole("button", { name: "Why surface?" }).first().click();
    const steps = gm.locator(".explain");
    const reads = (await steps.locator("[data-reads]").innerText({ timeout: 20000 })).replace(" on the card", "");
    assert.match(reads, /\d °C/);
    assert.ok((await gm.locator(".field").filter({ hasText: /^surface/i }).first().innerText()).includes(reads), `the card shows ${reads}`);
    assert.equal(await steps.locator("[data-apart]").count(), 0);
    await steps.getByRole("button", { name: "Close the explanation" }).click();
    await drive(gm, "place", { place: { scale: "world", system, world, screen: "surface", site: { lat_deg: -11.93343, lon_deg: 24.58686, time: "dawn", arrive: { height_m: 1.7, heading_deg: 117, pitch_deg: 0 } } } });
    const ground = gm.locator("[data-surface][data-phase='down']");
    await ground.waitFor({ timeout: 90000 });
    assert.equal(await ground.getAttribute("data-then"), null, "today is no date");
    const place = await ground.getAttribute("data-place");

    await gm.getByRole("button", { name: "Look ahead…" }).click();
    const panel = gm.getByRole("group", { name: "Look ahead" });
    await panel.getByLabel("Target age in Gyr").fill("45");
    await panel.getByRole("button", { name: "Look ahead" }).click();
    await gm.waitForSelector(".ahead[data-ahead=open]", { timeout: 60000 });
    const step = (n) => panel.getByLabel("Age shown").evaluate((e, v) => { e.value = String(v); e.dispatchEvent(new Event("input", { bubbles: true })); }, n);
    await step(0);
    await gm.waitForSelector("[data-surface][data-then-sea='1']", { state: "attached", timeout: 30000 });
    const says = () => gm.locator("[data-then-note]").allTextContents().then((t) => t.join(" "));
    /** Goes to the first step from here on at which the page says this. */
    const last = Number(await panel.getByLabel("Age shown").getAttribute("max"));
    let at = 0;
    const until = async (what, by) => {
      for (; at <= last; at += by) {
        await step(at);
        const age = await gm.locator("[data-surface]").getAttribute("data-then");
        await gm.waitForFunction((a) => document.querySelector("[data-surface]")?.getAttribute("data-then-read") === a, age, { timeout: 60000 });
        if (what.test(await says())) return at;
      }
      assert.fail(`no step says ${what}`);
    };
    const fire = await until(/what is left of it burns/, 1);
    const boiling = await until(/boiling away: \d\d% of it is left/, 1);
    const sea = Number(await gm.locator("[data-surface]").getAttribute("data-then-sea"));
    assert.ok(sea > 0 && sea < 1, `part of the sea is left (${sea})`);
    assert.match(await says(), /steam overhead weighs/);
    assert.doesNotMatch(await says(), /burns/, "the fire is over");
    const dry = await until(/last of the sea boiled away at 4\.6/, 1);
    assert.equal(await gm.locator("[data-surface]").getAttribute("data-place"), place, "the same spot, looking the same way");
    assert.ok(Number(await gm.locator("[data-surface]").getAttribute("data-then-k")) > 1500, "under the whole sea as steam the rock is far past red heat");
    await until(/last of the steam was lost/, 1);
    const airless = await until(/last of the air went at 10\.2/, 3);

    if (TRUE) {
      await view(gm, "View style", "True");
      const whole = async (n) => {
        await step(n);
        await gm.waitForSelector("[data-surface][data-look='true'][data-land-whole='whole']", { state: "attached", timeout: 120000 });
        await shot(gm, `ground-ages-${n}`);
      };
      for (const n of [0, fire, boiling, dry, airless]) await whole(n);
    }

    await panel.getByRole("button", { name: /Throw/ }).click();
    await gm.waitForFunction(() => !document.querySelector("[data-surface]")?.hasAttribute("data-then"), null, { timeout: 30000 });
    assert.equal(await gm.locator("[data-surface]").getAttribute("data-place"), place, "and today again, on the same spot");
    assert.deepEqual(errors, []);
    await browser.close();
    console.log(`${name}: a star's life from the ground passed`);
  }
} finally {
  server.kill();
}
