// FC2 and FC3 (free camera design 4.1 to 4.3, section 8) in a real browser, against the built shell
// (scripts/build-shell.sh first). Usage: node tests/ui/free-camera.e2e.mjs [--screens <dir>]
// The GM's System 3D carries the camera's tools: the Zoom changes the field and not the distance (a stop sets it
// exactly), Hold its size moves the camera so the subject keeps its size, Look around holds the eye and turns the
// head, and a slid camera is kept on a bookmark and brought back (before FC2 a slide dropped the camera). The Sky
// switch sits beside the HUD in the shared view controls, in True only.
import "./chart-first.mjs";
import { cameraBox, view as pick } from "./nav.mjs";
import assert from "node:assert/strict";
import { chromium, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";
import { TRUE } from "./true.mjs";

const { screens } = cli();
const server = await serve();
const base = server.base;
const shot = shooter(screens);
const VAULT = "u:kestrel/sys:1/body:4";
const S3D = "[aria-roledescription='3D chart']";

try {
  const browser = await chromium.launch();
  const errors = [];
  const gm = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  collectErrors(gm, errors);
  await startAt(gm, base);
  await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
  await pick(gm, "View style", "3D");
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
  await gm.getByRole("button", { name: "Keep a postcard" }).click();
  const marks = gm.locator("[data-bookmarks-list]");
  await marks.locator("[data-bookmark-add]").click();
  await marks.locator("[data-bookmark-name]").press("Enter");
  await gm.keyboard.press("Escape");
  // Elsewhere: a fixed Seen from puts the camera back at its framing, the slide gone.
  await pick(gm, "Seen from", "Tilted");
  await gm.waitForFunction((d) => Math.abs(Number(document.querySelector("[aria-roledescription='3D chart']")?.getAttribute("data-dist")) - d) > 1e-3, keptD).catch(() => {});
  await gm.getByRole("button", { name: "Keep a postcard" }).click();
  await marks.locator("[data-bookmark-go]").last().click();
  await gm.waitForFunction((d) => Math.abs(Number(document.querySelector("[aria-roledescription='3D chart']")?.getAttribute("data-dist")) - d) < 1e-3, keptD, { timeout: 15000 });
  await gm.keyboard.press("Escape");
  await settled();
  const backX = Number(await view.locator(`[data-body='${VAULT}']`).getAttribute("data-x"));
  assert.ok(Math.abs(backX - keptX) < 1.5, `the slid camera came back: Vault at ${keptX}, now ${backX}`);
  await shot(gm, "fc2-slid-camera-back");

  // FC5: the camera numbers. The distance typed in goes straight to the camera; the field and fill are said.
  await view.locator("[data-zoom-chip]").click();
  const distIn = view.locator("[data-camera-distance]");
  await distIn.fill("20 million km");
  await distIn.press("Enter");
  assert.equal(await distIn.inputValue(), "20 million km");
  assert.match(await view.locator("[data-camera-fills]").innerText(), /% of the height$/);
  // Guides: a square frame with thirds over the picture.
  await view.locator("[data-guide-shape]").selectOption("1");
  await view.locator("[data-guide-thirds]").click();
  assert.equal(await view.locator("svg[data-guides]").getAttribute("data-guides"), "1");
  await shot(gm, "fc5-numbers-guides");
  await view.locator("[data-guide-shape]").selectOption("0");
  await view.locator("[data-guide-thirds]").click();
  await view.locator("[data-zoom-chip]").click();

  // FC4: the camera's menu on empty space: Look here turns the head; Reset puts the camera back.
  await view.click({ button: "right", position: { x: 110, y: Math.round(box.height * 0.5) } });
  const camMenu = view.locator("[data-camera-menu]");
  await camMenu.waitFor({ timeout: 5000 });
  await shot(gm, "fc4-camera-menu");
  await camMenu.locator("[data-camera-action='look-here']").click();
  assert.equal(await cam.getAttribute("data-camera-move"), "look");
  await view.click({ button: "right", position: { x: 110, y: Math.round(box.height * 0.5) } });
  await camMenu.locator("[data-camera-action='reset']").click();
  assert.equal(await cam.getAttribute("data-camera-move"), "orbit");
  assert.equal(await num("data-dist"), 26);

  // FC4: the object menu leads with the camera's actions; Look at turns the head toward the world, the eye unmoved.
  await settled();
  await view.locator(`[data-body='${VAULT}']`).click({ button: "right" });
  const om = gm.locator("[data-object-menu]");
  await om.waitFor({ timeout: 5000 });
  const ids = await om.locator("[data-action]").evaluateAll((b) => b.map((x) => x.getAttribute("data-action")));
  assert.deepEqual(ids.slice(0, 5), ["frame", "orbit", "look_at", "look_from", "enter"], String(ids));
  await shot(gm, "fc4-object-menu");
  const dBefore = await num("data-dist");
  await om.locator("[data-action='look_at']").click();
  await gm.waitForFunction(() => document.querySelector("[data-camera-move]")?.getAttribute("data-camera-move") === "look");
  assert.equal(await num("data-dist"), dBefore, "Look at turns the head only");
  // The line of sight: the middle of what the side card leaves clear (PRESS2), said on the view as host pixels. Both are
  // read at one moment: the side card opens just after the press and moves the two together.
  const { sx, sy, vx, vy } = await view.evaluate((v, id) => {
    const at = v.getBoundingClientRect();
    const b = v.querySelector(`[data-body='${id}']`).getBoundingClientRect();
    const [sx, sy] = v.getAttribute("data-sight").split(",").map(Number);
    return { sx, sy, vx: b.x + b.width / 2 - at.x, vy: b.y + b.height / 2 - at.y };
  }, VAULT);
  assert.ok(Math.abs(vx - sx) < 3 && Math.abs(vy - sy) < 3, `Vault, at (${vx},${vy}), is on the line of sight (${sx},${sy}): it is at ${vb.x + vb.width / 2 - box.x},${vb.y + vb.height / 2 - box.y}`);
  await view.locator("[data-camera-orbit]").click();

  // FC5: roll turns the picture; Level the horizon out among the worlds is no roll. Words say which way.
  await view.locator("[data-zoom-chip]").click();
  await view.locator("[data-camera-roll]").fill("30");
  assert.equal(await cam.getAttribute("data-roll"), "30");
  assert.equal(await view.locator("[data-roll-words]").innerText(), "30° clockwise");
  await shot(gm, "fc5-roll-30");
  await view.locator("[data-camera-level]").click();
  assert.equal(await cam.getAttribute("data-roll"), "0");
  assert.equal(await view.locator("[data-roll-words]").innerText(), "Level");
  await view.locator("[data-zoom-chip]").click();

  // FC5: Frame these: the camera's menu fits two or more things drawn here, by the one shot function.
  await settled();
  await view.locator(`[data-body='${VAULT}']`).click();
  await settled();
  await view.click({ button: "right", position: { x: 110, y: Math.round(box.height * 0.5) } });
  await camMenu.locator("[data-camera-action='frame-these']").click();
  const framer = view.locator("[data-frame-these]");
  await framer.waitFor();
  const picks = await framer.locator("[data-frame-pick]").evaluateAll((b) => b.map((x) => [x.getAttribute("data-frame-pick"), x.checked]));
  assert.ok(picks.length >= 2 && picks.some(([id, on]) => id === VAULT && on), JSON.stringify(picks));
  const others = picks.filter(([id, on]) => !on && id !== VAULT).map(([id]) => id);
  if (others[0]) await framer.locator(`[data-frame-pick='${others[0]}']`).check();
  await framer.locator("[data-frame-these-go]").click();
  await settled();
  const chosen = [VAULT, ...(others[0] ? [others[0]] : [])];
  for (const id of chosen) {
    const b = await view.locator(`[data-body='${id}']`).boundingBox();
    assert.ok(b && b.x > box.x && b.x + b.width < box.x + box.width && b.y > box.y && b.y + b.height < box.y + box.height, `${id} is in the picture`);
  }
  await shot(gm, "fc5-frame-these");

  // FC5: Follow keeps the chosen world in view as the clock runs; its chip says so and stops it. A world drawn here
  // other than the one at the centre is chosen with ] (choosing, not framing).
  let followed = null;
  for (let i = 0; i < 8 && !followed; i++) {
    await gm.keyboard.press("]");
    await view.click({ button: "right", position: { x: 110, y: Math.round(box.height * 0.5) } });
    await camMenu.waitFor();
    if (await camMenu.locator("[data-camera-action='follow']").count()) {
      await camMenu.locator("[data-camera-action='follow']").click();
      followed = await cam.getAttribute("data-following");
    } else await gm.keyboard.press("Escape");
  }
  assert.ok(followed && followed !== (await attr("data-frame")), `following a world drawn here: ${followed}`);
  await view.locator("[data-following-chip]").click();
  assert.equal(await cam.getAttribute("data-following"), null);

  // FC6: Fly: W goes forward, R rises and E rolls (the shell's own R and E are not taken while flying), the HUD shows,
  // and the stick moves the camera too.
  await view.locator("[data-camera-fly]").click();
  assert.equal(await cam.getAttribute("data-camera-move"), "fly");
  await view.locator("[data-fly-stick]").waitFor();
  await view.locator("[data-zoom-chip]").click();
  const far = () => view.locator("[data-camera-distance]").inputValue();
  const f0 = await far();
  await view.focus();
  await gm.keyboard.down("w");
  await gm.waitForTimeout(500);
  await gm.keyboard.up("w");
  const f1 = await far();
  assert.notEqual(f1, f0, `W flew the camera: ${f0} then ${f1}`);
  await view.locator("[data-fly-hud]").waitFor();
  await view.focus();
  await gm.keyboard.down("r");
  await gm.waitForTimeout(300);
  await gm.keyboard.up("r");
  assert.equal(await gm.locator(".app").getAttribute("data-desk"), "explore", "R rose the camera, it did not change desk");
  const r0 = await cam.getAttribute("data-roll");
  await view.focus();
  await gm.keyboard.down("e");
  await gm.waitForTimeout(300);
  await gm.keyboard.up("e");
  assert.equal(await gm.locator(".app").getAttribute("data-desk"), "explore", "E rolled the camera, it did not change desk");
  assert.notEqual(await cam.getAttribute("data-roll"), r0, "E rolled the camera");
  await view.locator("[data-camera-roll]").fill("0");
  const sb = await view.locator("[data-fly-stick]").boundingBox();
  await gm.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2);
  await gm.mouse.down();
  await gm.mouse.move(sb.x + sb.width / 2, sb.y + 4);
  await gm.waitForTimeout(400);
  await gm.mouse.up();
  assert.notEqual(await far(), f1, "the stick flew the camera");
  await shot(gm, "fc6-fly");
  await view.locator("[data-zoom-chip]").click();
  await view.locator("[data-camera-orbit]").click();
  assert.equal(await cam.getAttribute("data-camera-move"), "orbit");
  assert.equal(await view.locator("[data-fly-stick]").count(), 0);
  // Back to the whole system from its usual place, as the steps below expect.
  await view.focus();
  for (let i = 0; i < 3; i++) await gm.keyboard.press("Escape");
  await settled();
  await pick(gm, "Seen from", "Tilted");
  await settled();

  // Sky (Alex, 4 Dec): beside the HUD in the camera bar's HUD box (CB1), in True; not offered in 3D.
  const vc = gm.locator("[data-frame-chips]").first();
  const hudBox = await cameraBox(gm, "hud");
  const skyGroup = hudBox.getByRole("group", { name: "Sky", exact: true });
  assert.equal(await skyGroup.count(), 0, "no Sky switch outside True");
  await gm.keyboard.press("Escape");
  if (TRUE) {
    await pick(gm, "View style", "True");
    assert.equal(await vc.getAttribute("data-show-sky"), "on");
    await pick(gm, "Sky", "Off");
    await gm.waitForFunction(() => document.querySelector("[data-frame-chips]")?.getAttribute("data-show-sky") === "off");
    await gm.waitForFunction((s) => /Sky off/.test(document.querySelector(`${s} .note`)?.textContent ?? ""), S3D, { timeout: 15000 });
    await shot(gm, "fc3-sky-off");
    await pick(gm, "Sky", "On");
    await gm.waitForFunction(() => document.querySelector("[data-frame-chips]")?.getAttribute("data-show-sky") === "on");

    // FC3b: a card's Lens, HUD and Sky are changed on the card, its camera fixed; Keep as a new postcard makes a second.
    await view.click({ button: "right", position: { x: 110, y: Math.round(box.height * 0.5) } });
    await camMenu.locator("[data-camera-action='postcard']").click();
    const card = gm.locator("[data-postcard]");
    await card.waitFor({ timeout: 20000 });
    await card.locator("[data-postcard-relook]").click();
    const panel = card.locator("[data-postcard-relook-panel]");
    await panel.locator("[data-bar-hud]").click();
    await panel.getByRole("group", { name: "Sky", exact: true }).getByRole("button", { name: "Off", exact: true }).click();
    assert.match(await panel.locator("[data-postcard-relook-said]").innerText(), /the card itself is unchanged/);
    await shot(gm, "fc3b-card-relook");
    await gm.keyboard.press("Escape"); // close the bar's HUD box before Keep
    await panel.locator("[data-postcard-keep-new]").click();
    await gm.waitForFunction(() => /no sky/.test(document.querySelector("[data-postcard]")?.getAttribute("aria-label") ?? ""), null, { timeout: 10000 });
    await gm.locator("[data-postcard-close]").click();
    const tiles = await gm.locator("[data-postcard-row='campaign'] [data-postcard-tile] .name").allInnerTexts();
    const fresh = tiles.filter((t) => /no sky/.test(t));
    assert.equal(fresh.length, 1, `the new card beside the first: ${tiles}`);
    assert.ok(tiles.includes(fresh[0].replace(/ \(.*\)$/, "")), `the first card is unchanged: ${tiles}`);
  }

  assert.deepEqual(errors, []);
  await browser.close();
  console.log("free camera: zoom, hold its size, look around, slid camera kept, numbers, guides, both menus, roll and level, frame these, follow, fly, sky switch, card relook: ok");
} finally {
  server.kill();
}
