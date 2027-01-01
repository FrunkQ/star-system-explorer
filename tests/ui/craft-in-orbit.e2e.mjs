// A station and a ship in orbit seen in True beside their planet (UR8), against the built shell (scripts/build-shell.sh
// first). Usage: node tests/ui/craft-in-orbit.e2e.mjs [--screens <dir>]. At Jupiter the game master puts a gas station
// and a ship, goes to each from its card, and comes back to the planet. Two ships docked on a tether (the Hail Mary fan
// pack's) are drawn in the state they are put in, and turn while the clock runs.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { desk, go, more } from "./nav.mjs";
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

  /** How many different shades the middle of the picture holds: black sky is one, a craft is dozens. The picture fills
   *  the frame and its subject is framed in the room the card leaves (UF7), so the middle is that room's. */
  const shades = async () => {
    const box = await view.locator("canvas").first().boundingBox();
    const card = await gm.locator(".area-card").boundingBox();
    if (card && card.x > box.x + box.width / 2) box.width = card.x - box.x;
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
    assert.ok((await shades()) >= 25, `${name} is drawn in the middle of the picture's free room`);
    assert.equal((await view.locator("canvas").first().boundingBox()).x, 0, "the page has not slid sideways");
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
  // OB2: turned by hand, then asked for again: the view stays as it was turned.
  const yaw = () => view.getAttribute("data-yaw");
  const first = await yaw();
  const pic = await view.locator("canvas").first().boundingBox();
  await gm.mouse.move(pic.x + pic.width / 2, pic.y + pic.height / 2);
  await gm.mouse.down();
  await gm.mouse.move(pic.x + pic.width / 2 - 90, pic.y + pic.height / 2, { steps: 5 });
  await gm.mouse.up();
  await gm.waitForFunction((was) => document.querySelector(".s3d")?.getAttribute("data-yaw") !== was, first);
  const turned = await yaw();
  await gm.locator("[data-go-beside]").click({ timeout: 60000 });
  await gm.waitForTimeout(1500);
  assert.equal(await yaw(), turned, "asked for again, a turned view stays turned");

  // Two ships side by side, set turning: the picture is of that state, and it moves only while the clock runs.
  await more(gm, "Campaign…");
  const od = gm.getByRole("dialog", { name: "Campaign" });
  await od.getByLabel("File", { exact: true }).setInputFiles("store-packs/hail-mary/pack.json");
  await od.locator("[data-pack-check]").waitFor({ timeout: 60000 });
  await od.getByRole("button", { name: "Add it to this campaign" }).click();
  await od.getByText(/^Added\./).waitFor({ timeout: 60000 });
  await od.getByRole("button", { name: "Close", exact: true }).click();
  assert.equal((await drive("add_construct", { at: address })).status, "done");
  await form.locator('[data-construct-design="fan.hail-mary.side-by-side"]').click({ timeout: 60000 });
  await form.locator("[data-construct-name]").fill("The Pair");
  await form.locator("[data-construct-add]").click();
  await form.waitFor({ state: "hidden", timeout: 30000 }).catch(async () => assert.fail(await form.innerText()));
  await visit("The Pair", "3-side-by-side");
  assert.equal(await view.getAttribute("data-visiting-spin"), null, "before they turn, it hangs still");
  await desk(gm, "Edit");
  await gm.locator('[data-craft-state] [data-to-state="turning"]').click({ timeout: 30000 });
  await gm.waitForSelector(".s3d[data-visiting-spin]", { timeout: 60000 });
  await shot(gm, "4-turning");
  await desk(gm, "Explore");
  await gm.waitForSelector(".s3d[data-visiting-spin]", { timeout: 60000 });
  const turn = () => view.getAttribute("data-visiting-turn").then(Number);
  const still = await turn();
  await gm.waitForTimeout(600);
  assert.equal(await turn(), still, "stopped, it holds where it is");
  await gm.locator('button[aria-label="Play"]').click();
  await gm.waitForFunction((t) => Number(document.querySelector(".s3d")?.getAttribute("data-visiting-turn")) > t, still, { timeout: 20000 });
  // Held for filming, a step of a quarter of a second turns it by exactly that.
  await gm.evaluate(() => globalThis.ssePictureTime.hold());
  // Longer than any frame: a picture sooner than that after the last is skipped, and on a quick screen what was left over
  // (10.5 ms on the PC, 31 Dec 2026) went into the first measured step.
  await gm.evaluate(() => globalThis.ssePictureTime.step(100));
  // On a busy machine the last live frame can still be on its way to the page.
  let held = await turn();
  for (let was = NaN; was !== held; held = await turn()) {
    was = held;
    await gm.waitForTimeout(400);
  }
  for (let i = 0; i < 4; i++) await gm.evaluate(() => globalThis.ssePictureTime.step(250));
  await gm.waitForFunction((t) => Math.abs(Number(document.querySelector(".s3d")?.getAttribute("data-visiting-turn")) - t - 1) < 0.01, held, { timeout: 10000 }).catch(async () => assert.fail(`${held} to ${await turn()}`));
  await shot(gm, "5-a-second-on");
  await gm.evaluate(() => globalThis.ssePictureTime.release());

  assert.deepEqual(errors, [], `page errors: ${errors.join("; ")}`);
  await browser.close();
  console.log("craft-in-orbit.e2e: ok");
} finally {
  server.kill();
}
