// A postcard of a ship beside its world, sent as copied words and opened in a campaign that has never seen it, against the
// built shell (scripts/build-shell.sh first). Usage: node tests/ui/ship-postcard.e2e.mjs [--screens <dir>].
// The Hail Mary fan pack's two ships are put in orbit of Mars together; the card is taken beside one of them. Opened
// where the pack is, the picture has the ships; where it is not, the card says which pack they need.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { desk, go, more } from "./nav.mjs";
import { trueOnly } from "./true.mjs";
import { chromium, cli, collectErrors, serve, shooter, startAt } from "./harness.mjs";

trueOnly();
const { screens } = cli();
const server = await serve();
const shot = shooter(screens, { settle: 1500 });

const open = async (browser, at) => {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: screens ? 2 : 1 })).newPage();
  const errors = collectErrors(page);
  await startAt(page, at);
  await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 60000 });
  return { page, errors };
};
const addPack = async (page) => {
  await more(page, "Campaign…");
  const od = page.getByRole("dialog", { name: "Campaign" });
  await od.getByLabel("File", { exact: true }).setInputFiles("store-packs/hail-mary/pack.json");
  await od.locator("[data-pack-check]").waitFor({ timeout: 120000 });
  await od.getByRole("button", { name: "Add it to this campaign" }).click();
  await od.getByText(/^Added\./).waitFor({ timeout: 120000 });
  await od.getByRole("button", { name: "Close", exact: true }).click();
};
const drive = (page, c, a) => page.evaluate(([x, y]) => globalThis.sse.drive(x, y), [c, a]);
/** A picture as 32 by 32 greys, 0 to 1. */
const thumb = (c) => {
  const g = Object.assign(document.createElement("canvas"), { width: 32, height: 32 }).getContext("2d");
  g.drawImage(c, 0, 0, 32, 32);
  const d = g.getImageData(0, 0, 32, 32).data;
  return Array.from({ length: 1024 }, (_, i) => (d[4 * i] + d[4 * i + 1] + d[4 * i + 2]) / 765);
};
const picture = (c) => c.locator("[data-postcard-drawn]").evaluate(thumb);
const apart = (a, b) => a.reduce((t, v, i) => t + Math.abs(v - b[i]), 0) / a.length;

try {
  const browser = await chromium.launch();
  const maker = await open(browser, server.base);
  const gm = maker.page;
  await go(gm, "system");
  await more(gm, "Start sheet");
  await gm.locator('[data-door="sol"]').click();
  const mars = gm.locator('.area-chart .body[aria-label^="Mars"]').first();
  await mars.waitFor({ timeout: 30000 });
  await addPack(gm);
  await mars.locator(".hit").click({ timeout: 30000 });
  const address = `${decodeURIComponent(gm.url()).match(/u:[^/]+\/sys:[\w@-]+/)?.[0]}/body:mars`;
  await desk(gm, "Edit");
  assert.equal((await drive(gm, "add_construct", { at: address })).status, "done");
  const form = gm.locator("[data-add-construct]");
  await form.locator('[data-construct-group="fan.hail-mary.meeting"]').click({ timeout: 60000 });
  await form.locator("[data-construct-add]").click();
  await form.waitFor({ state: "hidden", timeout: 60000 }).catch(async () => assert.fail(await form.innerText()));
  // The world it is over is read while the ship's card is open, so Mars has its face on arrival: it stood there as a
  // plain grey-blue ball in every run on the PC (28 Dec 2026), its postcard right and nothing here looking at it.
  // An order, not a time: a busy machine may take as long as it likes, but the first picture beside the ship has the face.
  await gm.locator("[data-go-beside][data-world-read]").waitFor({ timeout: 60000 });
  await gm.evaluate(() => {
    const look = new MutationObserver(() => {
      if (!document.querySelector(".s3d[data-visiting]")) return;
      look.disconnect();
      requestAnimationFrame(() => (globalThis.__faceOnArrival = !!document.querySelector(".s3d[data-visiting][data-centre-face]")));
    });
    look.observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-visiting"] });
  });
  await gm.locator("[data-go-beside]").click({ timeout: 60000 });
  await gm.waitForSelector(".s3d[data-visiting]", { timeout: 90000 });
  await gm.waitForFunction(() => globalThis.__faceOnArrival !== undefined);
  assert.ok(await gm.evaluate(() => globalThis.__faceOnArrival), "the first picture beside the ship had no face on Mars: a plain ball");
  await shot(gm, "1-beside");
  // Mars below and left of the ship, clear of every panel: rust, so redder than it is blue; the plain ball was bluer than red.
  const [r, b] = await gm.evaluate(async (png) => {
    const g = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d");
    const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
    g.drawImage(img, 0, 0, 1, 1);
    const d = g.getImageData(0, 0, 1, 1).data;
    return [d[0], d[2]];
  }, (await gm.screenshot({ clip: { x: 120, y: 500, width: 160, height: 100 } })).toString("base64"));
  assert.ok(r > 20 && r > 1.2 * b, `Mars beside the ship in its own colour (red ${r}, blue ${b})`);
  const took = await drive(gm, "take_postcard", {});
  assert.equal(took.status, "done", JSON.stringify(took));
  await shot(gm, "2-taken");
  console.log("ship postcard e2e: taken beside a ship");

  // Sent: what goes names both ships.
  const card = gm.locator("[data-postcard]").first();
  await card.waitFor({ timeout: 30000 });
  await card.locator("[data-postcard-drawn]").waitFor({ timeout: 180000 }).catch(async () => assert.fail(await card.innerText()));
  await shot(gm, "3-card");
  const home = await picture(card);
  // The ship fills the middle of it, lit.
  const middle = home.filter((_, i) => i % 32 > 8 && i % 32 < 24 && i >= 8 * 32 && i < 24 * 32);
  assert.ok(middle.filter((v) => v > 0.35).length >= 8, `the ship is lit in the middle: ${middle.map((v) => v.toFixed(2)).join(" ")}`);
  await card.locator("[data-postcard-send]").first().click();
  const box = card.locator("[data-postcard-sendbox]");
  // What a game master places is theirs alone until they show it, so it is left out unless they say otherwise, and a card
  // that is of such a ship does not go. Told that, they untick the box and it goes, ship and all.
  await box.locator("[data-postcard-refused]").waitFor({ timeout: 60000 }).catch(async () => assert.fail(await box.innerText()));
  assert.match(await box.locator("[data-postcard-refused]").innerText(), /^Players do not know of /);
  assert.equal(await box.locator("[data-postcard-copy]").isDisabled(), true, "nothing to copy while it would give the ship away");
  await shot(gm, "3b-left-out");
  await box.locator("[data-postcard-leave]").uncheck();
  await box.locator("[data-postcard-whatgoes]").waitFor({ timeout: 60000 }).catch(async () => assert.fail(await box.innerText()));
  assert.match(await box.locator("[data-postcard-only-you]").innerText(), /Only you know of .*Hail Mary.*it goes with this card/);
  assert.match(await box.locator("[data-postcard-whatgoes]").innerText(), /2 ships .*Hail Mary/);
  await gm.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await box.locator("[data-postcard-copy]").click({ timeout: 10000 });
  await box.locator("[data-postcard-sent]").waitFor();
  const sent = await gm.evaluate(() => navigator.clipboard.readText());
  console.log(`ship postcard e2e: ${sent.length} letters to send, stamp and all`);

  // Opened where the pack is: the ships are there. Where it is not: the card says what they need.
  for (const pack of [true, false]) {
    const guest = await open(browser, server.base);
    if (pack) await addPack(guest.page);
    await guest.page.keyboard.press("Escape");
    await guest.page.evaluate((text) => {
      const dt = new DataTransfer();
      dt.setData("text/plain", text);
      document.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    }, sent);
    const c = guest.page.locator("[data-postcard]").first();
    await c.waitFor({ timeout: 60000 });
    if (pack) {
      await c.locator("[data-postcard-drawn]").waitFor({ timeout: 180000 }).catch(async () => assert.fail(await c.innerText()));
      await shot(guest.page, "4-visit");
      const d = apart(home, await picture(c));
      assert.ok(d < 0.03, `the visit draws the sender's picture (mean difference ${d.toFixed(3)})`);
    } else {
      await c.locator("[data-postcard-why]").waitFor({ timeout: 180000 });
      assert.match(await c.locator("[data-postcard-why]").innerText(), /Add the pack fan\.hail-mary/);
    }
    if (!pack) await shot(guest.page, "5-no-pack");
    assert.deepEqual(guest.errors, []);
    await guest.page.close();
  }
  assert.deepEqual(maker.errors, []);
  await browser.close();
  console.log("ship-postcard.e2e: ok");
} finally {
  server.kill();
}
