// FC2 and FC3 (free camera design 4.1 to 4.3, section 8) in a real browser, against the built shell
// (scripts/build-shell.sh first). Usage: node tests/ui/free-camera.e2e.mjs [--screens <dir>]
// The GM's System 3D carries the camera's tools: the Zoom changes the field and not the distance (a stop sets it
// exactly), Hold its size moves the camera so the subject keeps its size, Look around holds the eye and turns the
// head, and a slid camera is kept on a bookmark and brought back (before FC2 a slide dropped the camera). The Sky
// switch sits beside the HUD in the shared view controls, in True only.
import "./chart-first.mjs";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { view as pick } from "./nav.mjs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
const args = process.argv.slice(2);
const si = args.indexOf("--screens");
const screens = si >= 0 ? args.splice(si, 2)[1] : null;
const port = 9600 + Math.floor(Math.random() * 300);
const base = `http://localhost:${port}/`;
const server = spawn(process.execPath, ["scripts/serve.mjs", "packages/shell/dist", String(port)], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 400));
const shot = async (page, n) => {
  if (screens) (mkdirSync(screens, { recursive: true }), await page.screenshot({ path: `${screens}/${n}.png` }));
};
const VAULT = "u:kestrel/sys:1/body:4";
const S3D = "[aria-roledescription='3D chart']";

try {
  const browser = await chromium.launch();
  const errors = [];
  const gm = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  gm.on("pageerror", (e) => errors.push(e.message));
  await gm.goto(base + "#chart");
  await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
  await gm.getByRole("button", { name: "3D", exact: true }).click();
  const view = gm.locator(S3D);
  await view.waitFor();
  await gm.waitForFunction((s) => document.querySelector(s)?.getAttribute("data-tier"), S3D, { timeout: 20000 });
  const attr = (n) => view.getAttribute(n);
  const num = async (n) => Number(await attr(n));
  const cam = view.locator("[data-camera-move]");
  const settled = () => gm.waitForFunction((s) => !document.querySelector(s)?.hasAttribute("data-flying"), S3D);

  // The tools are there, orbiting, at the 45 degree field FC1 kept (about 29 mm).
  assert.equal(await cam.getAttribute("data-camera-move"), "orbit");
  assert.equal(Number(await cam.getAttribute("data-zoom-mm")), 29);

  // The Zoom: a stop sets the field exactly and leaves the distance where it was.
  const d0 = await num("data-dist");
  await view.locator("[data-zoom-chip]").click();
  await view.locator("[data-zoom-stop='250']").click();
  assert.equal(Number(await cam.getAttribute("data-zoom-mm")), 250);
  assert.ok(Math.abs(Number(await cam.getAttribute("data-fov")) - 5.496) < 0.001, await cam.getAttribute("data-fov"));
  assert.equal(await view.locator("[data-zoom-words]").innerText(), "250 mm, 5.5° across");
  assert.equal(await num("data-dist"), d0, "the zoom does not move the camera");
  await shot(gm, "fc3-zoom-250");

  // Hold its size: from Normal to Long the camera stands five times further off.
  await view.locator("[data-zoom-stop='50']").click();
  const d50 = await num("data-dist");
  await view.locator("[data-zoom-hold]").click();
  await view.locator("[data-zoom-stop='250']").click();
  const d250 = await num("data-dist");
  assert.ok(Math.abs(d250 / d50 - 5) < 0.01, `hold its size: ${d50} to ${d250}`);
  await view.locator("[data-zoom-hold]").click();
  await view.locator("[data-zoom-stop='50']").click();
  await view.locator("[data-zoom-chip]").click();

  // Look around: the eye stays put (the distance holds) while a drag turns the picture; the wheel zooms.
  await view.locator("[data-camera-look]").click();
  assert.equal(await cam.getAttribute("data-camera-move"), "look");
  const before = await view.locator(`[data-body='${VAULT}']`).getAttribute("data-x");
  const dLook = await num("data-dist");
  const box = await view.boundingBox();
  await gm.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.3);
  await gm.mouse.down();
  await gm.mouse.move(box.x + box.width * 0.3 + 120, box.y + box.height * 0.3, { steps: 6 });
  await gm.mouse.up();
  const after = await view.locator(`[data-body='${VAULT}']`).getAttribute("data-x").catch(() => null);
  assert.notEqual(after, before, "the head turned");
  assert.equal(await num("data-dist"), dLook, "the eye stayed put");
  const mmBefore = Number(await cam.getAttribute("data-zoom-mm"));
  await gm.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await gm.mouse.wheel(0, -300);
  await gm.waitForFunction((m) => Number(document.querySelector("[data-camera-move]")?.getAttribute("data-zoom-mm")) > m, mmBefore);
  assert.equal(await num("data-dist"), dLook, "the wheel zooms while looking around");
  await shot(gm, "fc3-look-around");
  await view.locator("[data-camera-orbit]").click();
  assert.equal(await cam.getAttribute("data-camera-move"), "orbit");

  // FC2: a slid camera is kept. Slide with Shift-drag, bookmark it, go elsewhere, and the bookmark brings it back.
  await view.locator("[data-zoom-chip]").click();
  await view.locator("[data-zoom-stop='50']").click();
  await view.locator("[data-zoom-chip]").click();
  await gm.keyboard.down("Shift");
  await gm.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.4);
  await gm.mouse.down();
  await gm.mouse.move(box.x + box.width * 0.4 + 90, box.y + box.height * 0.4 + 40, { steps: 6 });
  await gm.mouse.up();
  await gm.keyboard.up("Shift");
  const keptX = Number(await view.locator(`[data-body='${VAULT}']`).getAttribute("data-x"));
  const keptD = await num("data-dist");
  await gm.getByRole("button", { name: "Bookmarks" }).click();
  const marks = gm.locator("[data-bookmarks-list]");
  await marks.locator("[data-bookmark-add]").click();
  await marks.locator("[data-bookmark-name]").press("Enter");
  await gm.keyboard.press("Escape");
  // Elsewhere: a fixed Seen from puts the camera back at its framing, the slide gone.
  await pick(gm, "Seen from", "Tilted");
  await gm.waitForFunction((d) => Math.abs(Number(document.querySelector("[aria-roledescription='3D chart']")?.getAttribute("data-dist")) - d) > 1e-3, keptD).catch(() => {});
  await gm.getByRole("button", { name: "Bookmarks" }).click();
  await marks.locator("[data-bookmark-go]").last().click();
  await gm.waitForFunction((d) => Math.abs(Number(document.querySelector("[aria-roledescription='3D chart']")?.getAttribute("data-dist")) - d) < 1e-3, keptD, { timeout: 15000 });
  await gm.keyboard.press("Escape");
  await settled();
  const backX = Number(await view.locator(`[data-body='${VAULT}']`).getAttribute("data-x"));
  assert.ok(Math.abs(backX - keptX) < 1.5, `the slid camera came back: Vault at ${keptX}, now ${backX}`);
  await shot(gm, "fc2-slid-camera-back");

  // Sky (Alex, 4 Dec): beside the HUD in the shared view controls, in True; quiet in 3D.
  const vc = gm.locator("[data-view-controls]").first();
  await vc.locator("[data-view-more]").click();
  const skyGroup = vc.getByRole("group", { name: "Sky", exact: true });
  assert.equal(await skyGroup.count(), 0, "no Sky switch outside True");
  await gm.keyboard.press("Escape");
  await gm.getByRole("group", { name: "View style" }).getByRole("button", { name: "True", exact: true }).click();
  assert.equal(await vc.getAttribute("data-show-sky"), "on");
  await pick(gm, "Sky", "Off");
  await gm.waitForFunction(() => document.querySelector("[data-view-controls]")?.getAttribute("data-show-sky") === "off");
  assert.match(await vc.locator("[data-view-more]").innerText(), /Sky off/);
  await gm.waitForFunction((s) => /Sky off/.test(document.querySelector(`${s} .note`)?.textContent ?? ""), S3D, { timeout: 15000 });
  await shot(gm, "fc3-sky-off");
  await pick(gm, "Sky", "On");
  await gm.waitForFunction(() => document.querySelector("[data-view-controls]")?.getAttribute("data-show-sky") === "on");

  assert.deepEqual(errors, []);
  await browser.close();
  console.log("free camera: zoom, hold its size, look around, slid camera kept, sky switch: ok");
} finally {
  server.kill();
}
