// A station and a ship in orbit seen in True beside their planet (UR8), against the built shell (scripts/build-shell.sh
// first). Usage: node tests/ui/craft-in-orbit.e2e.mjs [--screens <dir>]. At Jupiter the game master puts a gas station
// and a ship, goes to each from its card, and comes back to the planet.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { go, more } from "./nav.mjs";
import { trueOnly } from "./true.mjs";
import { chromium, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";

trueOnly();
const { screens } = cli();
const server = await serve();
const shot = shooter(screens, { settle: 3000 });

try {
  const browser = await chromium.launch();
  const gm = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: screens ? 2 : 1 })).newPage();
  const errors = collectErrors(gm);
  await startAt(gm, server.base);
  await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 30000 });
  await go(gm, "system");
  await more(gm, "Start sheet");
  await gm.locator('[data-door="sol"]').click();
  const jupiter = gm.locator('.area-chart .body[aria-label^="Jupiter"]').first();
  await jupiter.waitFor({ timeout: 30000 });
  await jupiter.locator(".hit").click({ timeout: 30000 });
  const address = `${decodeURIComponent(gm.url()).match(/u:[^/]+\/sys:[\w@-]+/)?.[0]}/body:jupiter`;
  const drive = (c, a) => gm.evaluate(([x, y]) => globalThis.sse.drive(x, y), [c, a]);
  const view = gm.locator(".s3d");

  /** How many different shades the middle of the picture holds: black sky is one, a craft is dozens. */
  const shades = async () => {
    const box = await view.locator("canvas").first().boundingBox();
    const [w, h] = [260, 200];
    const png = await gm.screenshot({ clip: { x: box.x + box.width / 2 - w / 2, y: box.y + box.height / 2 - h / 2, width: w, height: h } });
    return gm.evaluate(async (b64) => {
      const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
      const c = new OffscreenCanvas(img.width, img.height).getContext("2d");
      c.drawImage(img, 0, 0);
      const d = c.getImageData(0, 0, img.width, img.height).data;
      const seen = new Set();
      for (let i = 0; i < d.length; i += 4) seen.add(((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4));
      return seen.size;
    }, png.toString("base64"));
  };
  const visit = async (name, file) => {
    await gm.locator("[data-go-beside]").click({ timeout: 60000 });
    await gm.waitForSelector(".s3d[data-visiting]", { timeout: 90000 });
    assert.match(await view.locator(".bar").innerText(), new RegExp(`Jupiter[\\s\\S]*Beside ${name}`));
    for (let i = 0; i < 60 && (await shades()) < 25; i++) await gm.waitForTimeout(500);
    assert.ok((await shades()) >= 25, `${name} is drawn in the middle of the picture`);
    await shot(gm, file);
  };

  // A gas station laid out by the maker.
  assert.equal((await drive("add_construct", { at: address })).status, "done");
  await gm.locator("[data-construct-make]").click();
  const maker = gm.locator("[data-base-maker]");
  await maker.locator("[data-base-orbit]").click({ timeout: 60000 });
  await maker.locator("[data-base-purpose]").selectOption("gas");
  await maker.locator("[data-base-name]").fill("Tank Row");
  await maker.locator("[data-base-put]").click({ timeout: 60000 });
  await maker.waitFor({ state: "hidden", timeout: 60000 }).catch(async () => assert.fail(await maker.innerText()));
  await visit("Tank Row", "1-station");

  // Back to the planet: the station is a named mark there, and a press on it goes beside it again.
  await view.locator(".bar button").first().click();
  await gm.waitForFunction(() => !document.querySelector(".s3d")?.hasAttribute("data-visiting"));
  const pin = view.locator(".ship-pin", { hasText: "Tank Row" });
  await pin.waitFor({ timeout: 30000 });

  // A ship built to a design is seen the same way.
  assert.equal((await drive("add_construct", { at: address })).status, "done");
  const form = gm.locator("[data-add-construct]");
  await form.locator('[data-construct-design="kittiwake"]').click({ timeout: 60000 });
  await form.locator("[data-construct-name]").fill("Long Haul");
  await form.locator("[data-construct-add]").click();
  await form.waitFor({ state: "hidden", timeout: 30000 }).catch(async () => assert.fail(await form.innerText()));
  await visit("Long Haul", "2-ship");

  assert.deepEqual(errors, [], `page errors: ${errors.join("; ")}`);
  await browser.close();
  console.log("craft-in-orbit.e2e: ok");
} finally {
  server.kill();
}
