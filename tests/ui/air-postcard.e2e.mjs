// Postcards from inside a world's air (DV1), in a real browser against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/air-postcard.e2e.mjs [--screens <dir>]. In Jupiter's air, with nothing by, a card keeps how deep, which
// way and when; its front is drawn again from that, and Go there comes back to it. At Venus a Kittiwake dives past what
// its makers say it stands: seen there on its engines, whole, its hull creaking; and a card is taken beside it.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { diveStart, putShip } from "./dive-start.mjs";
import { desk, go } from "./nav.mjs";
import { chromium, cli, serve, shooter } from "./harness.mjs";

const { screens } = cli();
const server = await serve();
const shot = shooter(screens, { settle: 300 });
const step = (s) => console.log(`air postcard e2e: ${s}`);

/** A 24 by 14 grey thumbnail of a canvas, 0 to 1; or of a picture taken of it, given as the PNG's base64. */
const thumb = async (c, png) => {
  if (png) c = await createImageBitmap(new Blob([Uint8Array.from(atob(png), (x) => x.charCodeAt(0))], { type: "image/png" }));
  const t = Object.assign(document.createElement("canvas"), { width: 24, height: 14 });
  const g = t.getContext("2d");
  // The card's front is square: what both show is the middle of the wide view.
  const side = Math.min(c.width, c.height);
  g.drawImage(c, (c.width - side) / 2, (c.height - side) / 2, side, side, 0, 0, 24, 14);
  const d = g.getImageData(0, 0, 24, 14).data;
  return Array.from({ length: 24 * 14 }, (_, i) => (d[4 * i] + d[4 * i + 1] + d[4 * i + 2]) / 765);
};
const apart = (a, b) => Math.sqrt(a.reduce((s, v, i) => s + (v - b[i]) ** 2, 0) / a.length);

async function card(gm, drive, errors, name) {
  // As it is on the screen: the card draws the air on one canvas, and what floats and falls goes on another over it.
  const seen = await gm.locator("[data-godown-canvas]").screenshot({ style: ".hud { visibility: hidden !important; }" });
  const view = await gm.locator("[data-godown-canvas]").evaluate(thumb, seen.toString("base64"));
  assert.ok(Math.max(...view) - Math.min(...view) > 0.1, "there is something to see in it");
  const took = await drive("take_postcard", {});
  assert.equal(took.status, "done", JSON.stringify(took));
  const c = gm.locator("[data-postcard]").first();
  if (!(await c.isVisible().catch(() => false))) {
    await go(gm, "postcards");
    await gm.locator('[data-postcard-row="campaign"] [data-postcard-tile]').last().click({ timeout: 30000 });
  }
  const drawn = gm.locator("[data-postcard-drawn]");
  await drawn.waitFor({ timeout: 60000 }).catch(async () => assert.fail(`${await gm.locator("[data-postcard]").first().innerText().catch(() => "no card")}\n${errors.join("\n")}`));
  await gm.waitForFunction(() => !document.querySelector("[data-postcard-progress]"), null, { timeout: 60000 });
  await shot(gm, `${name}-front`);
  const off = apart(view, await drawn.evaluate(thumb));
  step(`${name}: its front is ${off.toFixed(3)} from the view it was taken of`);
  return off;
}

async function jupiter(browser) {
  const { gm, errors, drive } = await diveStart(browser, server.base, "Jupiter");
  await drive("screen", { screen: "surface" });
  const down = gm.locator("[data-godown]");
  await gm.locator("[data-godown-canvas]").waitFor({ timeout: 90000 });
  // Over the cloud, where there is something to see: in it every way looks alike.
  await gm.locator("[data-godown-down]").click();
  await gm.waitForFunction(() => !document.querySelector("[data-godown]").hasAttribute("data-flying"), null, { timeout: 30000 });
  await gm.locator("[data-godown-up]").click().catch(() => {});
  await gm.waitForFunction(() => !document.querySelector("[data-godown]").hasAttribute("data-flying"), null, { timeout: 30000 });
  await gm.locator("[data-godown-canvas]").press("ArrowRight").catch(() => {});
  await gm.waitForTimeout(600);
  const deep = Number(await down.getAttribute("data-station"));
  await shot(gm, "jupiter-view");
  assert.ok((await card(gm, drive, errors, "jupiter")) < 0.08, "the front is the view");
  await gm.locator("[data-postcard-turn]").click();
  await gm.locator("[data-postcard-back] .foot").getByRole("button", { name: "Go there" }).click();
  await gm.locator("[data-godown-canvas]").waitFor({ timeout: 90000 });
  await gm.waitForFunction((d) => Math.abs(Math.log(Number(document.querySelector("[data-godown]")?.getAttribute("data-station")) / d)) < 0.01, deep, { timeout: 30000 }).catch(async () => assert.fail(`kept at ${deep} bar, back at ${await down.getAttribute("data-station")}`));
  assert.deepEqual(errors, []);
}

async function venus(browser) {
  const at = await diveStart(browser, server.base, "Venus");
  const { gm, errors, drive } = at;
  await putShip(at, "kittiwake", "Kittiwake");
  await desk(gm, "Edit");
  const row = gm.locator("[data-ship-card] [data-dive]");
  await row.locator("[data-dive-open]").click({ timeout: 60000 });
  await row.locator("[data-afloat-depth]").evaluate((e) => ((e.value = "930"), e.dispatchEvent(new Event("input", { bubbles: true }))));
  await row.getByText(/The hull creaks/).waitFor({ timeout: 60000 });
  await row.locator("[data-dive-go]").click();
  // Two days on it has long been there.
  const r = await drive("date", { when: "28 Nov 2026 12:00" });
  assert.equal(r.status, "done", JSON.stringify(r));
  await gm.locator("[data-go-beside]", { hasText: "See it in the air" }).click({ timeout: 60000 }).catch(async () => assert.fail(await gm.locator("[data-ship-card]").innerText()));
  const stays = gm.locator("[data-godown-stays]");
  await stays.waitFor({ timeout: 90000 }).catch(async () => assert.fail(`${await gm.locator("[data-godown]").innerText().catch(() => "no way down")}\n${errors.join("\n")}`));
  assert.match(await stays.innerText(), /Kittiwake holds itself up on its engines\. Its hull creaks/);
  await gm.waitForFunction(() => Number(document.querySelector("[data-godown-canvas]")?.getAttribute("data-afloat-pixels")) > 500 && !document.querySelector("[data-godown]").hasAttribute("data-flying"), null, { timeout: 30000 });
  await gm.waitForTimeout(600);
  step(await stays.innerText());
  await shot(gm, "venus-deep");
  assert.ok((await card(gm, drive, errors, "venus")) < 0.08, "the front is the view");
  assert.deepEqual(errors, []);
}

/** The base set's card of a ship at a station in Saturn's air, opened where neither has ever been. */
async function opened(browser) {
  const { gm, errors } = await diveStart(browser, server.base, "Saturn");
  await go(gm, "postcards");
  await gm.locator("[data-postcard-tile]", { hasText: "Filling up at Long Fall, Saturn" }).first().click({ timeout: 60000 });
  await gm.locator("[data-postcard-turn]").click({ timeout: 60000 });
  await shot(gm, "base-set-card");
  await gm.locator("[data-postcard-back] .foot").getByRole("button", { name: "Go there" }).click();
  // They are not in this campaign: it offers to put them there.
  await gm.getByRole("button", { name: "Put them there and go" }).click({ timeout: 60000 });
  const canvas = gm.locator("[data-godown-canvas]");
  await canvas.waitFor({ timeout: 90000 }).catch(async () => (await shot(gm, "not-there"), assert.fail(`${(await gm.locator("main").innerText()).slice(0, 1500)}\n${errors.join("\n")}`)));
  await gm.waitForFunction(() => Number(document.querySelector("[data-godown-canvas]")?.getAttribute("data-afloat-pixels")) > 500, null, { timeout: 60000 });
  await gm.waitForTimeout(1500);
  await shot(gm, "base-set-there");
  step("the base set's Saturn card opens beside its station");
  assert.deepEqual(errors, []);
}

try {
  const browser = await chromium.launch();
  await Promise.all([jupiter, venus, opened].filter((f) => !process.env.ONLY || f.name === process.env.ONLY).map((f) => f(browser)));
  await browser.close();
  step("ok");
} finally {
  server.kill();
}
