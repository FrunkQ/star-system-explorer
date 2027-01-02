// UR6 and UR7: in True one turn of the wheel goes from a whole system to the world under the hand and on down to its
// ground. No card opens under the hand, and the last picture from orbit stays over the ground's page until the ground is
// drawn: there is never a blank page between the two.
import assert from "node:assert/strict";
import { view } from "./nav.mjs";
import { chromium, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";
import { trueOnly } from "./true.mjs";

trueOnly();

const { screens } = cli();
const server = await serve();
const shot = shooter(screens);
const S3D = "[aria-roledescription='3D chart']";

try {
  const browser = await chromium.launch();
  const gm = await browser.newPage({ viewport: { width: 560, height: 620 } });
  const errors = collectErrors(gm);
  await startAt(gm, server.base, "sol");
  await view(gm, "View style", "True");
  const mars = gm.locator(`${S3D} [data-body$='/body:mars']`);
  await mars.waitFor({ timeout: 60000 });
  const MARS = await mars.getAttribute("data-body");
  const at = await mars.boundingBox();
  await gm.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  const wheel = async (n, until) => {
    for (let i = 0; i < n && !(await gm.evaluate(until)); i++) (await gm.mouse.wheel(0, -120), await gm.waitForTimeout(80));
  };
  await wheel(60, `document.querySelector("${S3D}")?.dataset.frame === "${MARS}"`);
  assert.equal(await gm.locator(S3D).getAttribute("data-frame"), MARS, "the wheel goes on to the world under the hand");
  assert.equal(await gm.locator(S3D).getAttribute("data-selection"), null, "and chooses nothing, so no card comes up under the hand");
  await shot(gm, "wheel-to-ground-1-mars");

  // What is over the page at every frame from here to the ground.
  await gm.evaluate(() => {
    const seen = (window.__seen = { blank: 0, held: 0 });
    const look = () => {
      const s = document.querySelector("[data-surface]");
      if (s && s.dataset.phase !== "down") seen[document.querySelector("[data-level-picture]")?.offsetParent ? "held" : "blank"]++;
      requestAnimationFrame(look);
    };
    look();
  });
  // On down, a notch every second and a half: the wheel waits at the lowest point until the ground there is read.
  const there = 'document.querySelector("[data-surface]")';
  for (let i = 0; i < 160 && !(await gm.evaluate(`!!${there}`)); i++) (await gm.mouse.wheel(0, -120), await gm.waitForTimeout(i < 20 ? 80 : 1500));
  await gm.waitForSelector("[data-surface]", { timeout: 5000 });
  await shot(gm, "wheel-to-ground-2-held");
  await gm.waitForSelector("[data-surface][data-phase='down']", { timeout: 120000 });
  await gm.waitForFunction(() => !document.querySelector("[data-level-picture]"), null, { timeout: 60000 });
  const seen = await gm.evaluate(() => window.__seen);
  assert.ok(seen.held > 0 && seen.blank <= 1, `the picture stays until the ground is drawn: ${JSON.stringify(seen)}`);
  await shot(gm, "wheel-to-ground-3-down");
  assert.deepEqual(errors, []);
  await browser.close();
  console.log("PASS");
} finally {
  server.kill();
}
