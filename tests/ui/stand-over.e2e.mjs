// Stand over (FC8 follow-up, 10 Dec 2026): an Earthrise stood 110 km over the Moon, looking at Earth, drew a dark
// stand-in ball for the Moon. The ground under a held camera is the picture whatever is chosen: the camera's world is
// under it (data-ground-under), its face is read (data-centre-face) and its finer ground is laid (data-stack-body) though
// Earth is the choice and the camera stands still.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { view } from "./nav.mjs";
import { chromium, cli, collectErrors, settled, startAt, serve, shooter } from "./harness.mjs";

const { screens } = cli();
const server = await serve();
const shot = shooter(screens);
const S3D = "[aria-roledescription='3D chart']";

try {
  const browser = await chromium.launch();
  const gm = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = collectErrors(gm);
  await startAt(gm, server.base, "sol");
  await gm.waitForSelector("[data-motion]", { timeout: 60000 });
  // Earth chosen first, as a person comes to the Moon from it; the Moon's face is never asked for while Earth is chosen.
  await gm.locator(".place [data-picker-chip]").click();
  await gm.locator("[data-picker-find]").fill("moon");
  const MOON0 = await gm.locator("[data-picker-pop] .tree li").filter({ has: gm.locator(".name", { hasText: /^Moon$/ }) }).first().locator("[data-address]").first().getAttribute("data-address");
  assert.ok(MOON0, "the Moon's address on the picker");
  assert.deepEqual(await gm.evaluate((m) => window.sse.drive("world", { address: m }), MOON0), { status: "done" });
  // The Moon's page is in (the door's settled, DR3c; was a fixed one-second sleep).
  await settled(gm, "proper");
  await gm.locator(".rail").getByRole("button", { name: "In space" }).click();
  const view3d = gm.locator(S3D);
  await view3d.waitFor({ timeout: 30000 });
  await view(gm, "Scale", "Real");
  const moon = await gm.waitForFunction((s) => {
    const f = document.querySelector(s)?.getAttribute("data-frame");
    return f && /body:\d+\/body:\d+$/.test(f) ? f : null;
  }, S3D, { timeout: 30000 });
  const MOON = await moon.jsonValue();
  const EARTH = MOON.replace(/\/body:\d+$/, "");
  // Choose Earth (as "Look at Earth" does), then stand 110 km up and look at it.
  await gm.evaluate((a) => window.sse.drive("select", { address: a }), EARTH);
  await view3d.locator("[data-zoom-chip]").click();
  await view3d.locator("[data-camera-height]").fill("110 km");
  await view3d.locator("[data-camera-stand]").click();
  await view3d.locator("[data-zoom-chip]").click();
  await view3d.evaluate((v, a) => v.dispatchEvent(new CustomEvent("sse:object-menu", { bubbles: true, detail: { address: a, x: 600, y: 400 } })), EARTH);
  await gm.getByRole("menuitem", { name: /^Look at Earth from here/ }).click();
  assert.equal(await view3d.getAttribute("data-frame"), MOON, "still over the Moon");
  assert.equal(await view3d.getAttribute("data-selection"), EARTH, "Earth is the choice");
  await gm.waitForFunction(([s, m]) => document.querySelector(s)?.getAttribute("data-ground-under") === m, [S3D, MOON], { timeout: 10000 });
  await gm.waitForFunction((s) => document.querySelector(s)?.hasAttribute("data-centre-face"), S3D, { timeout: 120000 });
  // The finer ground under the camera is laid on the Moon, though Earth is chosen.
  await gm.waitForFunction((m) => {
    const c = document.querySelector(".chart[data-stack-body]");
    return c?.getAttribute("data-stack-body") === m && !!c.getAttribute("data-stack-laid");
  }, MOON, { timeout: 300000 });
  // The picture at rest before the shot (the door's settled, DR3c; was a fixed two-second sleep).
  await settled(gm, "rest", { timeout: 120000 });
  await shot(gm, "stand-over-moon-earth");
  assert.deepEqual(errors, []);
  await browser.close();
  console.log("PASS");
} finally {
  server.kill();
}
