// GD1: a star ages while you stand on one of its worlds, in a real browser against the built shell
// (scripts/build-shell.sh first). Usage: node tests/ui/ground-ages.e2e.mjs [chromium firefox] [--screens <dir>]
// Varrow's Ixora, stood on at a shore. Today no date is marked. Looking ahead, the same spot is stood on at every step: the
// sea is there before the kernel's date and gone after it, the page says when it went and what is not worked out, and
// throwing the look away brings today back. In True, the picture says when it is whole for the date, the sea's place
// changes, and the swollen star fills far more of the sky than today's.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { chromium, firefox, cli, collectErrors, drive, serve, shooter, startAt } from "./harness.mjs";
import { view } from "./nav.mjs";
import { TRUE } from "./true.mjs";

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
    await step(1);
    await gm.waitForSelector("[data-surface][data-then-sea='0']", { state: "attached", timeout: 30000 });
    assert.equal(await gm.locator("[data-surface]").getAttribute("data-place"), place, "the same spot, looking the same way");
    // The giant at its largest: the rock under it is far past red heat.
    await step(93);
    await gm.waitForFunction(() => Number(document.querySelector("[data-surface]")?.getAttribute("data-then-k")) > 1000, null, { timeout: 60000 });
    const says = await gm.locator("[data-then-note]").allTextContents();
    assert.match(says.join(" "), /The seas went at 4\.6/);
    assert.match(says.join(" "), /not worked out yet/);

    if (TRUE) {
      await view(gm, "View style", "True");
      const whole = async (n) => {
        await step(n);
        await gm.waitForSelector("[data-surface][data-look='true'][data-land-whole='whole']", { state: "attached", timeout: 120000 });
        await shot(gm, `ground-ages-${n}`);
      };
      for (const n of [0, 1, 93, 177]) await whole(n);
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
