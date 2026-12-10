// Publish to Explorers in the browser (push to the store, PS4): the Campaign dialog's door opens the sheet on the
// campaign, filled in; Save the file gives exactly what would be sent, built from the goes list (the undo history and
// the seat plan never in it, GM notes only when ticked); a pick of things asks the kernel's walker (plan_push) and the
// sheet says what stays and why. Nothing is sent: the store is never called. The door press is pressed; the publish
// commands after it are pressed on the sheet too, except publish_set for the handle (a field, typed).
import assert from "node:assert/strict";
import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { cli, collectErrors, launch, serve, shooter, startAt } from "./harness.mjs";
import { desk as chooseDesk, go } from "./nav.mjs";

const { screens, engines } = cli();
const server = await serve();
try {
  for (const engine of engines) {
    const browser = await launch(engine);
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
    const errors = collectErrors(page, [], engine);
    const shot = shooter(screens);
    await startAt(page, server.base, "chart");
    await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 30000 });
    await page.waitForFunction(() => typeof globalThis.sse?.drive === "function", null, { timeout: 30000 });
    // The Campaign dialog, then its Publish door.
    await page.evaluate(() => globalThis.sse.drive("campaign", {}));
    await page.locator("[data-publish-campaign]").click();
    const sheet = page.locator("[data-publish]");
    await sheet.waitFor({ timeout: 20000 });
    await page.waitForFunction(() => !document.querySelector("[data-publish-checks]")?.textContent?.includes("Working out"), null, { timeout: 20000 });
    assert.ok(await page.locator("[data-publish-title]").inputValue(), "the title is filled in");
    assert.equal(await page.locator('[data-publish-tick="gm-notes"]').isChecked(), false, "GM notes are off by default");
    assert.ok(await page.locator("[data-publish-connect]").isVisible(), "not connected: Connect is offered");
    assert.equal(await page.locator("dialog[aria-label='Campaign']").evaluate((d) => d.open), false, "the Campaign dialog hands over to the sheet");
    // Pictures: none chosen, so the store's diagram card is the cover. A postcard of the view (the one camera, framed
    // and in its look) is taken from the sheet and chosen, drawn by the postcard's own still.
    assert.match(await page.locator("[data-publish-picture-words]").textContent(), /^0 pictures; cover: Explorers' own diagram card/);
    await page.locator("[data-publish-postcard]").click();
    await page.waitForFunction(() => /^1 picture/.test(document.querySelector("[data-publish-picture-words]")?.textContent ?? ""), null, { timeout: 60000 });
    const card = page.locator('[data-publish-picture^="postcard:"]');
    assert.equal(await card.count(), 1, "the postcard is on the sheet");
    assert.match(await card.textContent(), /\((real|vector)\)/, "it says its look");
    // Add your own: a picture file, kept as the campaign's art, shrunk to the store's limits, chosen.
    const png = await page.evaluate(async () => {
      const c = document.createElement("canvas");
      c.width = 2400;
      c.height = 1600;
      const g = c.getContext("2d");
      g.fillStyle = "#2B5FA8";
      g.fillRect(0, 0, 2400, 1600);
      g.fillStyle = "#E0A030";
      g.fillRect(600, 400, 1200, 800);
      const b = await new Promise((r) => c.toBlob(r, "image/png"));
      return Array.from(new Uint8Array(await b.arrayBuffer()));
    });
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.locator("[data-publish-add-pictures]").click()]);
    await chooser.setFiles({ name: "my-ship.png", mimeType: "image/png", buffer: Buffer.from(png) });
    await page.waitForFunction(() => /^2 pictures/.test(document.querySelector("[data-publish-picture-words]")?.textContent ?? ""), null, { timeout: 20000 });
    // The photo on a green screen (the store's palette, applied by the store), and the postcard as the cover.
    const photo = page.locator('[data-publish-picture]:not([data-publish-picture^="postcard:"]):not([data-publish-picture="card"])');
    await photo.locator("select").selectOption("green");
    await card.locator('input[type="radio"]').check();
    await page.waitForFunction(() => /cover: (?!Explorers)/.test(document.querySelector("[data-publish-picture-words]")?.textContent ?? ""), null, { timeout: 10000 });
    await page.waitForTimeout(400);
    await shot(page, `${engine}-publish-campaign`);
    // Save the file: what would be sent.
    const [dl] = await Promise.all([page.waitForEvent("download"), page.locator("[data-publish-save]").click()]);
    const doc = JSON.parse(gunzipSync(readFileSync(await dl.path())).toString("utf8"));
    assert.match(dl.suggestedFilename(), /\.sse-campaign\.json\.gz$/);
    assert.equal(doc.schema, "sse.campaign-save/2");
    assert.equal(doc.licence, "CC-BY-4.0");
    assert.ok(doc.export?.events, "the universe goes");
    assert.equal(doc.export.record, undefined, "GM notes stay unless ticked");
    assert.equal(doc.workspace.undo, undefined, "the undo history never goes");
    assert.equal(doc.seats, undefined, "the seat plan never goes");
    // A pick of things: the kernel's walker answers, and what cannot travel is said.
    await page.evaluate(() => globalThis.sse.drive("publish", { pick: "designs/no-such-ship" }));
    await page.evaluate(() => globalThis.sse.drive("publish_set", { field: "handle", value: "tester" }));
    await page.locator("[data-publish-stays]").waitFor({ timeout: 20000 });
    assert.match(await page.locator("[data-publish-stays]").textContent(), /no-such-ship/);
    assert.match(await page.locator("[data-publish-checks]").textContent(), /nothing to send/);
    assert.equal(await page.locator("[data-publish-title]").inputValue(), "no such ship", "a new pick starts its own listing");
    await page.waitForTimeout(400);
    await shot(page, `${engine}-publish-pick`);
    await page.locator("[data-publish] button", { hasText: "Close" }).click();
    assert.equal(await sheet.count(), 0, "Close closes the sheet");
    // Sending, against a stand-in store (never the live one): the files and the pictures ride together, the cover first,
    // their looks and screens kept, the card's screen in the listing, what the campaign holds and its sketch beside.
    let sent = null;
    await page.route("https://explorers.starsystemx.com/api/v4/push", (route) => {
      sent = JSON.parse(route.request().postData() ?? "{}");
      return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ ok: true, push: { id: "push-1", expiresAt: "2026-12-16T00:00:00Z", state: "staged" }, items: [{ kind: "campaign", slug: "c", listing: "c", title: "t", problems: [], warnings: [] }], problems: [] }) });
    });
    await page.evaluate(() => localStorage.setItem("sse.explorers.device", JSON.stringify({ token: "test-token", handle: "tester" })));
    await page.evaluate(() => globalThis.sse.drive("publish", { pick: "campaign" }));
    await page.locator("[data-publish-agree]").waitFor({ timeout: 20000 });
    await page.waitForFunction(() => document.querySelectorAll("[data-publish-picture]").length === 3, null, { timeout: 20000 });
    // A new pick started its own listing, so nothing is chosen: choose the postcard and the photo again.
    await page.locator('[data-publish-picture^="postcard:"] input[type="checkbox"]').check();
    await page.waitForFunction(() => /^1 picture/.test(document.querySelector("[data-publish-picture-words]")?.textContent ?? ""), null, { timeout: 60000 });
    await page.locator('[data-publish-picture]:not([data-publish-picture^="postcard:"]):not([data-publish-picture="card"]) input[type="checkbox"]').check();
    await page.locator('[data-publish-picture]:not([data-publish-picture^="postcard:"]):not([data-publish-picture="card"]) select').selectOption("green");
    await page.locator('[data-publish-picture="card"] select').selectOption("amber");
    await page.waitForFunction(() => /^2 pictures/.test(document.querySelector("[data-publish-picture-words]")?.textContent ?? ""), null, { timeout: 10000 });
    await page.locator("[data-publish-agree]").check();
    await page.locator("[data-publish] button", { hasText: "Look first, privately" }).click();
    await page.locator("[data-publish-note]", { hasText: "Staged privately" }).waitFor({ timeout: 20000 });
    assert.ok(sent, "the push went to the stand-in store");
    assert.equal(sent.attest, true);
    assert.equal(sent.release, undefined, "a private look is not released");
    assert.equal(sent.files.length, 1);
    assert.equal(sent.pictures.length, 2);
    assert.equal(sent.pictures.some((p) => p.cover), false, "no cover chosen: the store's diagram card");
    assert.ok(["real", "vector"].includes(sent.pictures[0].look), "the postcard carries its look");
    assert.equal(sent.pictures[1].screen, "green", "the photo carries its screen, for the store to apply");
    assert.equal(sent.listing.screen, "amber", "the card's screen goes with the listing");
    assert.ok(sent.files[0].holds?.star_systems >= 1 && sent.files[0].holds?.stars >= 1, "the campaign says what it holds");
    assert.ok(sent.files[0].sketch?.star?.name, "and sketches its system for the store's diagram");
    for (const p of sent.pictures) assert.ok(Buffer.from(p.base64, "base64").length <= 512 * 1024 && ["image/webp", "image/jpeg", "image/png"].includes(p.mime), "within the store's limits");
    await page.evaluate(() => globalThis.sse.drive("publish_close", {}));
    await page.unroute("https://explorers.starsystemx.com/api/v4/push");
    // The Shipyard's door (PS7): a ship kept as a design publishes from the builder, under the maker's name.
    await chooseDesk(page, "Edit");
    await go(page, "ship-builder");
    const builder = page.locator("[data-builder-screen] [data-builder]");
    await builder.locator("[data-totals]").waitFor({ timeout: 30000 });
    await page.waitForFunction(() => Number(document.querySelector("[data-builder] canvas[data-ship-model]")?.dataset.parts) >= 3, null, { timeout: 60000 });
    await builder.locator("[data-keep-build]").click();
    const door = page.locator("[data-builder-publish]");
    await door.waitFor({ timeout: 20000 });
    const designId = await door.getAttribute("data-builder-publish");
    await door.click();
    await sheet.waitFor({ timeout: 20000 });
    await page.waitForFunction(() => !document.querySelector("[data-publish-checks]")?.textContent?.includes("Working out"), null, { timeout: 20000 });
    await page.locator("[data-publish-goes]").waitFor({ timeout: 20000 });
    assert.match(await page.locator("[data-publish-goes]").textContent(), new RegExp(designId.replace(/[-.]/g, "."), "i"), "the kept design is what goes");
    await page.waitForTimeout(400);
    await shot(page, `${engine}-publish-shipyard`);
    await page.evaluate(() => globalThis.sse.drive("publish_close", {}));
    assert.deepEqual(errors, []);
    await browser.close();
  }
  console.log("publish: the sheet opens filled in, saves only what may leave, says what stays, and sends postcards and pictures with their looks and screens");
} finally {
  server.kill();
}
