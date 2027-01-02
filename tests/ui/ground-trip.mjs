// UR6 and UR7: in True one turn of the wheel goes from a whole system to the world under the hand and on down to its
// ground. No card opens under the hand, and the last picture from orbit stays over the ground's page until the ground is
// drawn: there is never a blank page between the two. The ground is drawn by the same renderer, on the same canvas, and the
// way back up is the same in reverse: the ground stays until the world from above is drawn, over the place it was left from.
import assert from "node:assert/strict";
import { view } from "./nav.mjs";

const S3D = "[aria-roledescription='3D chart']";
/** Every world stands where the kernel has it: it is drawn roughly in place first, and moves when its exact place is read (2 s
 * on a slow machine, with Mercury then where Mars was). */
async function placed(gm) {
  await gm.waitForSelector("[data-motion]", { state: "attached", timeout: 60000 });
  await gm.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

/** The trip on a page opened at the Solar System, in this look. `shot(page, name)` takes the pictures. */
export async function groundTrip(gm, look, name, shot) {
  await view(gm, "View style", look);
  const mars = gm.locator(`${S3D} [data-body$='/body:mars']`);
  await mars.waitFor({ timeout: 60000 });
  const MARS = await mars.getAttribute("data-body");
  await placed(gm);
  const at = await mars.boundingBox();
  await gm.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  const wheel = async (n, until) => {
    for (let i = 0; i < n && !(await gm.evaluate(until)); i++) (await gm.mouse.wheel(0, -120), await gm.waitForTimeout(80));
  };
  await wheel(60, `document.querySelector("${S3D}")?.dataset.frame === "${MARS}"`);
  assert.equal(await gm.locator(S3D).getAttribute("data-frame"), MARS, "the wheel goes on to the world under the hand");
  assert.equal(await gm.locator(S3D).getAttribute("data-selection"), null, "and chooses nothing, so no card comes up under the hand");
  await shot(gm, `${name}-1-mars`);

  await gm.evaluate(() => (window.__canvas = document.querySelector("[data-level-picture] canvas.gpu")));
  // What is over the page at every frame from here to the ground.
  await gm.evaluate(() => {
    const seen = (window.__seen = { blank: 0, held: 0 });
    const look = () => {
      const s = document.querySelector("[data-surface]");
      if (s && s.dataset.phase !== "down") seen[document.querySelector("[data-level-held]")?.offsetParent ? "held" : "blank"]++;
      requestAnimationFrame(look);
    };
    look();
  });
  // On down, a notch every second and a half: the wheel waits at the lowest point until the ground there is read.
  const there = 'document.querySelector("[data-surface]")';
  for (let i = 0; i < 160 && !(await gm.evaluate(`!!${there}`)); i++) (await gm.mouse.wheel(0, -120), await gm.waitForTimeout(i < 20 ? 80 : 1500));
  await gm.waitForSelector("[data-surface]", { timeout: 5000 });
  await shot(gm, `${name}-2-held`);
  await gm.waitForSelector("[data-surface][data-phase='down']", { timeout: 120000 });
  await gm.waitForFunction(() => !document.querySelector("[data-level-held]"), null, { timeout: 60000 });
  const seen = await gm.evaluate(() => window.__seen);
  assert.ok(seen.held > 0 && seen.blank <= 1, `the picture stays until the ground is drawn: ${JSON.stringify(seen)}`);
  const same = () => gm.evaluate(() => window.__canvas.isConnected && document.querySelectorAll("[data-level-picture] canvas.gpu").length === 1);
  assert.ok(await same(), "the ground is drawn on the canvas the web and the worlds are");
  assert.equal(await gm.locator("[data-surface] .stage canvas.gpu").count(), 1, "and on no other");
  await shot(gm, `${name}-3-down`);

  // UR7e: on down past a standing person's eyes, where the wheel stops a moment, to 4 mm over the ground.
  const eye = () => gm.evaluate(() => Number(document.querySelector("[data-eye-m]")?.dataset.eyeM));
  await gm.evaluate(() => {
    const heights = (window.__heights = new Set());
    const s = document.querySelector("[data-eye-m]");
    new MutationObserver(() => heights.add(Number(s.dataset.eyeM))).observe(s, { attributeFilter: ["data-eye-m"] });
  });
  for (let i = 0; i < 120 && (await eye()) > 0.004; i++) (await gm.mouse.wheel(0, -120), await gm.waitForTimeout(120));
  assert.equal(await eye(), 0.004, "down to 4 mm over the ground");
  assert.ok(await gm.evaluate(() => window.__heights.has(1.7)), "stopping on the way at a standing person's eyes");
  await shot(gm, `${name}-3-close`);

  // And back up, past the top of the hover.
  await gm.evaluate(() => {
    const seen = (window.__up = { blank: 0, held: 0, done: false });
    const look = () => {
      const held = document.querySelector("[data-level-held='system']");
      if (!document.querySelector("[data-surface]")) held ? seen.held++ : seen.held ? (seen.done = true) : seen.blank++;
      if (!seen.done) requestAnimationFrame(look);
    };
    look();
  });
  for (let i = 0; i < 120 && (await gm.evaluate(`!!${there}`)); i++) (await gm.mouse.wheel(0, 120), await gm.waitForTimeout(150));
  await gm.waitForSelector(S3D, { timeout: 20000 });
  await shot(gm, `${name}-4-held-up`);
  await gm.waitForFunction(() => window.__up.done, null, { timeout: 60000 });
  const up = await gm.evaluate(() => window.__up);
  assert.ok(up.held > 0 && up.blank <= 1, `the ground stays until the world from above is drawn: ${JSON.stringify(up)}`);
  assert.ok(await same(), "still the one canvas");
  assert.equal(await gm.locator(S3D).getAttribute("data-frame"), MARS, "back over the world it went down to");
  assert.equal(await gm.locator(S3D).getAttribute("data-selection"), null, "with no card, as it went");
  await shot(gm, `${name}-5-up`);
}

/**
 * UR7c: the same turn of the wheel over a giant, which has no ground: from orbit into its air, down through the clouds, and
 * back up to where it came from, on the one canvas and with never a blank page between.
 */
export async function airTrip(gm, look, name, shot) {
  await view(gm, "View style", look);
  const giant = gm.locator(`${S3D} [data-body$='/body:jupiter']`);
  await giant.waitFor({ timeout: 60000 });
  const WHO = await giant.getAttribute("data-body");
  await placed(gm);
  const at = await giant.boundingBox();
  await gm.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  const wheel = async (way, n, until, ms) => {
    for (let i = 0; i < n && !(await gm.evaluate(until)); i++) (await gm.mouse.wheel(0, 120 * way), await gm.waitForTimeout(ms(i)));
  };
  await wheel(-1, 60, `document.querySelector("${S3D}")?.dataset.frame === "${WHO}"`, () => 80);
  await gm.evaluate(() => {
    window.__canvas = document.querySelector("[data-level-picture] canvas.gpu");
    const seen = (window.__air = { blank: 0, held: 0 });
    const look = () => {
      const s = document.querySelector("[data-surface]");
      if (s && !document.querySelector("[data-godown] .view")) seen[document.querySelector("[data-level-held]")?.offsetParent ? "held" : "blank"]++;
      if (!window.__airDone) requestAnimationFrame(look);
    };
    look();
  });
  const air = "document.querySelector('[data-godown]')";
  await wheel(-1, 160, "!!document.querySelector('[data-surface]')", (i) => (i < 20 ? 80 : 1500));
  await gm.waitForSelector("[data-godown]", { timeout: 60000 });
  await gm.waitForFunction(() => !document.querySelector("[data-level-held]"), null, { timeout: 60000 });
  const seen = await gm.evaluate(() => ((window.__airDone = true), window.__air));
  assert.ok(seen.held > 0 && seen.blank <= 1, `the picture stays until the air is drawn: ${JSON.stringify(seen)}`);
  const same = () => gm.evaluate(() => window.__canvas.isConnected && document.querySelectorAll("canvas.gpu").length === 1);
  assert.ok(await same(), "the air is drawn on the canvas the worlds are");
  const station = () => gm.evaluate(`Number(${air}.dataset.station)`);
  const top = await station();
  await shot(gm, `${name}-1-over-the-clouds`);
  await wheel(-1, 80, `Number(${air}.dataset.station) > 0.7`, () => 250);
  assert.ok((await station()) > 0.7 && top < 0.1, `down through the clouds: ${top} to ${await station()} bar`);
  await shot(gm, `${name}-2-in-the-clouds`);

  await gm.evaluate(() => {
    const seen = (window.__up = { blank: 0, held: 0, done: false });
    const look = () => {
      const held = document.querySelector("[data-level-held='system']");
      if (!document.querySelector("[data-surface]")) held ? seen.held++ : seen.held ? (seen.done = true) : seen.blank++;
      if (!seen.done) requestAnimationFrame(look);
    };
    look();
  });
  await wheel(1, 120, `!${air}`, () => 250);
  await gm.waitForSelector(S3D, { timeout: 20000 });
  await gm.waitForFunction(() => window.__up.done, null, { timeout: 60000 });
  const up = await gm.evaluate(() => window.__up);
  assert.ok(up.held > 0 && up.blank <= 1, `the air stays until the world from above is drawn: ${JSON.stringify(up)}`);
  assert.ok(await same(), "still the one canvas");
  assert.equal(await gm.locator(S3D).getAttribute("data-frame"), WHO, "back over the world it went into");
  await shot(gm, `${name}-3-up`);
}
