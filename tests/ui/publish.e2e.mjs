// Publish to Explorers in the browser (push to the store, PS4): the Campaign dialog's door opens the sheet on the
// campaign, filled in; Save the file gives exactly what would be sent, built from the goes list (the undo history and
// the seat plan never in it, GM notes only when ticked); a pick of things asks the kernel's walker (plan_push) and the
// sheet says what stays and why. Nothing is sent: the store is never called. The door press is pressed; the publish
// commands after it are pressed on the sheet too, except publish_set for the handle (a field, typed).
import assert from "node:assert/strict";
import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { cli, collectErrors, launch, serve, shooter, startAt } from "./harness.mjs";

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
    assert.deepEqual(errors, []);
    await browser.close();
  }
  console.log("publish: the sheet opens filled in, saves only what may leave, and says what stays");
} finally {
  server.kill();
}
